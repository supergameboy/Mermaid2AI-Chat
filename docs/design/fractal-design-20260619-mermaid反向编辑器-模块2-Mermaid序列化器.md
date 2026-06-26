# 模块2：Mermaid序列化器 - 详细设计

## 模块信息

| 项目 | 内容 |
|------|------|
| 模块名称 | Mermaid序列化器 |
| 模块职责 | 画布状态↔mermaid代码双向转换 |
| 关键技术 | Mermaid解析器、自定义序列化 |
| 设计开始时间 | 2026-06-19 03:00:00 |
| 当前层级 | L1 功能模块级 |

## L1 设计分析

### 核心设计问题

1. **解析方向（代码→画布）**：如何将 mermaid 代码解析为 React Flow 的 nodes/edges 结构？
2. **序列化方向（画布→代码）**：如何将 React Flow 的 nodes/edges 序列化为规范的 mermaid 代码？
3. **形状映射**：14种节点形状如何与 mermaid 语法双向映射？
4. **边样式映射**：8种边样式如何与 mermaid 语法双向映射？
5. **子图处理**：subgraph 如何与 React Flow 的 parentId 嵌套双向映射？
6. **错误处理**：解析失败时如何反馈？序列化时如何保证语法正确？

### 技术调研结论（2026-06-19）

#### 解析器方案对比

| 方案 | 依赖 | AST结构 | 错误恢复 | 包体积 | 适用性 |
|------|------|---------|----------|--------|--------|
| Mermaid.js官方parse | mermaid | 仅diagramType | 否 | 114MB | 仅验证，不返回结构 |
| @crafter/mermaid-parser | 零依赖 | 完整AST(nodes/edges/subgraphs) | 是 | 小 | 解析方向最佳 |
| mermaid-parser-bundle | 零依赖 | FlowDB(vertices/edges/subgraphs) | 是 | 1.1MB | 兼容性好但结构复杂 |
| @statelyai/graph | 零依赖 | Graph结构 | 否 | 小 | 双向但需适配 |

#### @crafter/mermaid-parser AST 结构

```typescript
interface FlowchartAST {
  type: "flowchart";
  direction: Direction;
  nodes: Map<string, FlowchartNode>;
  edges: FlowchartEdge[];
  subgraphs: FlowchartSubgraph[];
  classDefs: Map<string, Record<string, string>>;
  classAssignments: Map<string, string>;
  nodeStyles: Map<string, Record<string, string>>;
}

interface FlowchartNode {
  id: string;
  label: string;
  shape: NodeShape;
  span: SourceSpan;
}

interface FlowchartEdge {
  source: string;
  target: string;
  label?: string;
  style: EdgeStyle;
  hasArrowStart: boolean;
  hasArrowEnd: boolean;
}
```

## L1 设计决策

| 序号 | 时间戳 | 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|------|--------|--------|-------|-------|-------|----------|----------|
| 2.1 | 03:05:00 | 解析器选择 | @crafter/mermaid-parser | mermaid-parser-bundle | @statelyai/graph | @crafter/mermaid-parser | 零依赖、完整AST、支持错误恢复、包体积小 |
| 2.2 | 03:05:00 | 序列化策略 | 自定义序列化器 | @statelyai/graph序列化 | 模板引擎生成 | 自定义序列化器 | 完全可控，输出格式精确，支持所有形状和边样式 |
| 2.3 | 03:05:00 | 错误处理模式 | 宽容模式+错误收集 | 严格模式 | 自动修复模式 | 宽容模式+错误收集 | 体验最好，用户可看到具体错误位置和原因 |
| 2.4 | 03:05:00 | ID生成策略 | 自动短ID | UUID | 基于文本生成ID | 自动短ID | 保证唯一性和可读性，mermaid代码中ID简洁 |

## 用户交互设计

### 场景清单

| 场景 | 触发方式 | 操作流程 | 预期结果 |
|------|----------|----------|----------|
| 实时序列化 | 画布状态变化 | 1.用户编辑画布 2.状态变化触发序列化 3.生成mermaid代码 | 底部状态栏实时显示mermaid代码预览 |
| 代码导入 | 粘贴mermaid代码 / 文件导入 | 1.用户输入mermaid代码 2.解析器解析 3.映射到画布状态 4.渲染画布 | 画布显示导入的流程图 |
| 解析错误反馈 | 解析失败 | 1.解析器收集错误 2.错误列表显示 3.高亮错误位置 | 用户看到错误详情，可修正后重试 |
| 代码导出 | 工具栏导出按钮 | 1.序列化画布状态 2.生成mermaid代码 3.复制到剪贴板/下载文件 | 用户获得mermaid代码 |

### 错误反馈机制

```
┌─────────────────────────────────────────┐
│ 解析错误提示                              │
├─────────────────────────────────────────┤
│ ⚠ 第3行: 节点形状语法错误                │
│   A[文本                                │
│         ^ 缺少闭合括号 ']'              │
│                                         │
│ ⚠ 第5行: 未知的连线样式                  │
│   A == B                                │
│         ^ 应为 '==>' 或 '---'           │
│                                         │
│ [已解析节点: 3/5] [已解析边: 2/4]        │
│ [仅显示已解析部分] [重试]                │
└─────────────────────────────────────────┘
```

## 数据流转设计

### 双向转换架构

```
┌─────────────────────────────────────────────────────────────┐
│                  Mermaid序列化器架构                          │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  【序列化方向：画布 → 代码】                                 │
│                                                             │
│  [React Flow nodes/edges]                                   │
│      │                                                      │
│      ▼                                                      │
│  [CanvasStateAdapter] ── 适配React Flow数据结构             │
│      │                                                      │
│      ▼                                                      │
│  [NodeSerializer] ── 遍历节点，形状映射                      │
│      │                  rect → A[label]                     │
│      │                  rounded → A(label)                  │
│      │                  diamond → A{label}                  │
│      │                  ...                                 │
│      ▼                                                      │
│  [EdgeSerializer] ── 遍历边，样式映射                        │
│      │                 arrow → -->                          │
│      │                 dotted-arrow → -.->                  │
│      │                 thick → ==>                          │
│      │                 ...                                  │
│      ▼                                                      │
│  [SubgraphSerializer] ── 处理子图嵌套                        │
│      │                                                      │
│      ▼                                                      │
│  [MermaidCodeGenerator] ── 生成规范mermaid代码              │
│      │                                                      │
│      ▼                                                      │
│  [Mermaid代码输出]                                          │
│                                                             │
│  【解析方向：代码 → 画布】                                   │
│                                                             │
│  [Mermaid代码输入]                                          │
│      │                                                      │
│      ▼                                                      │
│  [@crafter/mermaid-parser] ── 解析为AST                    │
│      │                                                      │
│      ▼                                                      │
│  [ErrorCollector] ── 收集解析错误                           │
│      │                                                      │
│      ▼                                                      │
│  [ASTToCanvasMapper] ── AST映射到画布状态                   │
│      │                      FlowchartNode → MermaidNode    │
│      │                      FlowchartEdge → MermaidEdge    │
│      │                      FlowchartSubgraph → parentId   │
│      ▼                                                      │
│  [IDGenerator] ── 生成短ID（如已存在则保留）                │
│      │                                                      │
│      ▼                                                      │
│  [React Flow nodes/edges] ── 更新画布状态                   │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

### 形状映射表（双向，14种）

| MermaidShapeType | Mermaid语法 | 序列化方向 | 解析方向 |
|------------------|-------------|------------|----------|
| rect | `A[label]` | shape→语法 | 语法→shape |
| rounded | `A(label)` | shape→语法 | 语法→shape |
| stadium | `A([label])` | shape→语法 | 语法→shape |
| diamond | `A{label}` | shape→语法 | 语法→shape |
| circle | `A((label))` | shape→语法 | 语法→shape |
| cylinder | `A[(label)]` | shape→语法 | 语法→shape |
| hexagon | `A{{label}}` | shape→语法 | 语法→shape |
| parallelogram | `A[/label/]` | shape→语法 | 语法→shape |
| subroutine | `A[[label]]` | shape→语法 | 语法→shape |
| doublecircle | `A(((label)))` | shape→语法 | 语法→shape |
| asymmetric | `A>label]` | shape→语法 | 语法→shape |
| parallelogram-reverse | `A[\label\]` | shape→语法 | 语法→shape |
| trapezoid | `A[/label\]` | shape→语法 | 语法→shape |
| trapezoid-reverse | `A[\label/]` | shape→语法 | 语法→shape |

### 边样式映射表（双向）

| MermaidEdgeStyle | Mermaid语法 | 序列化方向 | 解析方向 |
|------------------|-------------|------------|----------|
| arrow | `A --> B` | style→语法 | 语法→style |
| line | `A --- B` | style→语法 | 语法→style |
| dotted | `A -.- B` | style→语法 | 语法→style |
| dotted-arrow | `A -.-> B` | style→语法 | 语法→style |
| thick | `A ==> B` | style→语法 | 语法→style |
| circle | `A ---o B` | style→语法 | 语法→style |
| cross | `A ---x B` | style→语法 | 语法→style |
| bidirectional | `A <---> B` | style→语法 | 语法→style |

### 核心数据结构

```typescript
// 序列化结果（实现于 packages/serializer/src/types.ts）
interface SerializeResult {
  mermaid: string;         // 生成的mermaid代码
  errors: ParseError[];    // 错误列表
}

// 解析结果（联合类型，通过 success 字段区分）
type ParseResult = ParseSuccessResult | ParseFailureResult;

interface ParseSuccessResult {
  success: true;
  canvas: CanvasState;     // 解析出的画布状态（nodes/edges/direction）
  errors: ParseError[];    // 错误列表（宽容模式，可能含 warning）
}

interface ParseFailureResult {
  success: false;
  canvas: CanvasState;     // 失败时为空画布状态
  errors: ParseError[];    // 错误列表
}

// 画布状态（与模块1数据模型一致）
interface CanvasState {
  nodes: MermaidNode[];
  edges: MermaidEdge[];
  direction: 'TB' | 'TD' | 'BT' | 'RL' | 'LR';
}

interface ParseError {
  line: number;           // 错误行号
  column: number;         // 错误列号
  message: string;        // 错误描述
  severity: 'error' | 'warning'; // 严重程度
  context?: string;       // 错误上下文
}

// ID生成器
class IdGenerator {
  private usedIds: Set<string>;
  private counter: number = 0;

  generate(): string {
    // 生成 A, B, C, ... Z, AA, AB, ...
    let id = this.indexToId(this.counter);
    while (this.usedIds.has(id)) {
      this.counter++;
      id = this.indexToId(this.counter);
    }
    this.counter++;
    this.usedIds.add(id);
    return id;
  }

  private indexToId(index: number): string {
    // 0→A, 1→B, ... 25→Z, 26→AA, 27→AB, ...
    let result = '';
    index += 1; // 从1开始，0→A
    while (index > 0) {
      index -= 1;
      result = String.fromCharCode(65 + (index % 26)) + result;
      index = Math.floor(index / 26);
    }
    return result;
  }

  register(id: string): void {
    this.usedIds.add(id);
  }
}
```

### 序列化流程伪代码

```typescript
// 画布状态 → Mermaid代码
function serializeCanvas(nodes: MermaidNode[], edges: MermaidEdge[], direction: Direction): SerializeResult {
  const lines: string[] = [];
  lines.push(`flowchart ${direction}`);

  // 1. 序列化子图（按parentId分组）
  const subgraphs = groupBySubgraph(nodes);
  for (const [subgraphId, subgraphNodes] of subgraphs) {
    lines.push(`  subgraph ${subgraphId}`);
    for (const node of subgraphNodes) {
      lines.push(`    ${serializeNode(node)}`);
    }
    lines.push('  end');
  }

  // 2. 序列化独立节点（无parentId）
  const standaloneNodes = nodes.filter(n => !n.parentId);
  for (const node of standaloneNodes) {
    lines.push(`  ${serializeNode(node)}`);
  }

  // 3. 序列化边
  for (const edge of edges) {
    lines.push(`  ${serializeEdge(edge)}`);
  }

  return {
    mermaid: lines.join('\n'),
    errors: []
  };
}

function serializeNode(node: MermaidNode): string {
  const shapeSyntax = SHAPE_MAP[node.data.shape];
  return `${node.id}${shapeSyntax.replace('label', node.data.label)}`;
}

function serializeEdge(edge: MermaidEdge): string {
  const edgeSyntax = EDGE_MAP[edge.data.edgeStyle];
  const label = edge.data.label ? `|${edge.data.label}|` : '';
  return `${edge.source} ${edgeSyntax} ${label} ${edge.target}`;
}
```

## L2 子功能划分

### 推荐 L2 子功能划分方案

| 子功能 | 职责 | 优先级 |
|--------|------|--------|
| L2-2.1 解析器适配 | @crafter/mermaid-parser 集成、AST提取 | P0 |
| L2-2.2 AST映射器 | AST→React Flow nodes/edges 映射 | P0 |
| L2-2.3 节点序列化 | 画布节点→mermaid节点语法（14种形状） | P0 |
| L2-2.4 边序列化 | 画布边→mermaid边语法（8种样式） | P0 |
| L2-2.5 子图序列化 | 子图嵌套→subgraph语法 | P1 |
| L2-2.6 ID生成器 | 自动短ID生成、唯一性保证 | P0 |
| L2-2.7 错误收集器 | 解析错误收集、定位、反馈 | P0 |
| L2-2.8 代码格式化 | mermaid代码格式化、规范输出 | P1 |

## L2 详细设计

### L2-2.1 解析器适配

**职责**：@crafter/mermaid-parser 集成、AST提取，为解析方向（代码→画布）提供基础能力

**接口定义**：
```typescript
// 解析入口：mermaid代码 → ParseResult
function parseMermaid(code: string): ParseResult;

// 解析结果（与L1设计一致，联合类型）
type ParseResult = ParseSuccessResult | ParseFailureResult;

interface ParseSuccessResult {
  success: true;
  canvas: CanvasState;     // 解析出的画布状态（nodes/edges/direction）
  errors: ParseError[];    // 错误列表（宽容模式，可能含 warning）
}

interface ParseFailureResult {
  success: false;
  canvas: CanvasState;     // 失败时为空画布状态
  errors: ParseError[];    // 错误列表
}

// 画布状态
interface CanvasState {
  nodes: MermaidNode[];
  edges: MermaidEdge[];
  direction: 'TB' | 'TD' | 'BT' | 'RL' | 'LR';
}

// 解析错误（与L1设计一致）
interface ParseError {
  line: number;             // 错误行号
  column: number;           // 错误列号
  message: string;          // 错误描述
  severity: 'error' | 'warning';
  context?: string;         // 错误上下文（错误行文本）
}

// @crafter/mermaid-parser 暴露的AST类型（适配层封装）
interface FlowchartAST {
  type: "flowchart";
  direction: Direction;
  nodes: Map<string, FlowchartNode>;
  edges: FlowchartEdge[];
  subgraphs: FlowchartSubgraph[];
  classDefs: Map<string, Record<string, string>>;
  classAssignments: Map<string, string>;
  nodeStyles: Map<string, Record<string, string>>;
}

interface FlowchartNode {
  id: string;
  label: string;
  shape: NodeShape;         // 解析器内部形状枚举
  span: SourceSpan;         // 源码位置信息
}

interface FlowchartEdge {
  source: string;
  target: string;
  label?: string;
  style: EdgeStyle;         // 解析器内部边样式枚举
  hasArrowStart: boolean;
  hasArrowEnd: boolean;
}

interface FlowchartSubgraph {
  id: string;
  label: string;
  nodes: string[];          // 子图包含的节点ID列表
}

interface SourceSpan {
  start: { line: number; column: number };
  end: { line: number; column: number };
}
```

**处理流程**：
```
1. 接收 mermaid 代码字符串
2. 调用 @crafter/mermaid-parser 解析：
   - parser.parse(code) → { ast, errors } | { ast: null, errors }
3. 初始化 L2-2.7 错误收集器，将解析器错误转换为 ParseError：
   - 提取 line/column/message
   - 截取错误行文本作为 context
4. 若 ast 为 null（致命错误）：
   → 返回 ParseFailureResult { success: false, canvas: 空画布, errors }
5. 若 ast 存在（可能含部分错误）：
   a. 调用 L2-2.2 AST映射器：mapAstToCanvas(ast) → { nodes, edges, direction }
   b. 调用 L2-2.6 ID生成器：对无ID节点分配短ID
   c. 判断 success：errorCollector.hasErrors() === false（仅 error 级别影响 success）
   d. 返回 ParseSuccessResult { success: true, canvas: { nodes, edges, direction }, errors }
```

**依赖关系**：
- 依赖 `@crafter/mermaid-parser`（零依赖、完整AST、支持错误恢复）
- 依赖 L2-2.2（AST映射器，转换AST为画布状态）
- 依赖 L2-2.6（ID生成器，为无ID节点分配短ID）
- 依赖 L2-2.7（错误收集器，收集和格式化解析错误）
- 被模块3 L2-3.2（create_view工具）调用

**关键代码结构**：
```typescript
import { parse } from "@crafter/mermaid-parser";
import { mapAstToCanvas } from "./ast-mapper";
import { IdGenerator } from "./id-generator";
import { ErrorCollector } from "./error-collector";

// 形状枚举映射：解析器内部 NodeShape → MermaidShapeType（14种）
const SHAPE_ENUM_MAP: Record<string, MermaidShapeType> = {
  // 基础10种形状
  "square": "rect",
  "rounded": "rounded",
  "stadium": "stadium",
  "diamond": "diamond",
  "circle": "circle",
  "cylinder": "cylinder",
  "hexagon": "hexagon",
  "parallelogram": "parallelogram",
  "subroutine": "subroutine",
  "double-circle": "doublecircle",
  // 扩展4种形状
  "asymmetric": "asymmetric",
  "parallelogram-reverse": "parallelogram-reverse",
  "trapezoid": "trapezoid",
  "trapezoid-reverse": "trapezoid-reverse",
};

export function parseMermaid(code: string): ParseResult {
  const errorCollector = new ErrorCollector();
  const idGenerator = new IdGenerator();

  // 1. 调用解析器（支持错误恢复）
  const { ast, errors } = parse(code);

  // 2. 收集解析错误
  if (errors && errors.length > 0) {
    errorCollector.collectFromParser(errors, code);
  }

  // 3. 致命错误：AST为null
  if (!ast) {
    return {
      success: false,
      canvas: { nodes: [], edges: [], direction: "TD" },
      errors: errorCollector.getErrors(),
    };
  }

  // 4. AST → 画布状态
  const { nodes, edges, direction } = mapAstToCanvas(ast, idGenerator, SHAPE_ENUM_MAP);

  // 5. 返回结果（宽容模式：即使有错误也返回已解析部分）
  //    success 仅由 error 级别错误决定（hasErrors 仅检查 error，不含 warning）
  return {
    success: !errorCollector.hasErrors(),
    canvas: { nodes, edges, direction },
    errors: errorCollector.getErrors(),
  };
}
```

**关键设计**：
- **宽容模式**：解析器支持错误恢复，即使部分代码有语法错误，也返回已成功解析的节点和边，让用户看到部分结果并定位错误
- **AST适配层**：解析器内部的形状/边样式枚举与模块1的 MermaidShapeType/MermaidEdgeStyle 之间通过映射表转换，隔离解析器实现细节
- **错误上下文**：从源码中截取错误行文本作为 context，方便用户定位问题

---

### L2-2.2 AST映射器

**职责**：将 @crafter/mermaid-parser 的 AST 映射为 React Flow 的 nodes/edges 结构（与模块1数据模型一致）

**接口定义**：
```typescript
// 映射入口：AST → 画布状态
function mapAstToCanvas(
  ast: FlowchartAST,
  idGenerator: IdGenerator,
  shapeEnumMap: Record<string, MermaidShapeType>
): {
  nodes: MermaidNode[];
  edges: MermaidEdge[];
  direction: Direction;
};

// AST边样式 → MermaidEdgeStyle 映射函数
function mapEdgeStyle(
  astEdge: FlowchartEdge
): MermaidEdgeStyle;

// AST节点形状 → MermaidShapeType 映射函数
function mapNodeShape(
  astShape: NodeShape,
  shapeEnumMap: Record<string, MermaidShapeType>
): MermaidShapeType;
```

**处理流程**：
```
1. 接收 FlowchartAST、IdGenerator、形状枚举映射表
2. 预处理：注册AST中已有的节点ID到IdGenerator（避免生成重复ID）
3. 映射节点（遍历 ast.nodes Map）：
   a. 对每个 FlowchartNode：
      - id：保留AST中的id（若为数字或空，调用 idGenerator.generate() 生成短ID）
      - type：mapNodeShape(astNode.shape, shapeEnumMap) → MermaidShapeType
      - position：调用布局算法生成初始位置（AST无位置信息）
      - data.label：astNode.label
      - data.shape：与 type 一同映射结果
      - data.style：从 ast.nodeStyles 中提取（若有）
      - parentId：根据 ast.subgraphs 确定父子图ID
      - extent：'parent'（若 parentId 存在）
4. 映射子图（遍历 ast.subgraphs）：
   a. 子图本身作为 MermaidNode（type: 'rect'，作为容器）
   b. 子图内节点的 parentId 设为子图ID
5. 映射边（遍历 ast.edges）：
   a. 对每个 FlowchartEdge：
      - id：调用 idGenerator.generate() 生成 'e1', 'e2'... 或保留源码顺序
      - source：astEdge.source
      - target：astEdge.target
      - type：'smoothstep'（默认，符合流程图风格）
      - data.edgeStyle：mapEdgeStyle(astEdge) → MermaidEdgeStyle
      - data.label：astEdge.label（若有）
      - markerStart：若 edgeStyle === 'bidirectional' 设置箭头标记
      - markerEnd：根据 edgeStyle 设置（arrow/dotted-arrow/thick/circle/cross/bidirectional 有箭头）
6. 返回 { nodes, edges, direction: ast.direction }
```

**AST边样式映射逻辑**：
```typescript
// AST边样式 → MermaidEdgeStyle 映射规则
// 解析器AST提供：style（基础样式）+ hasArrowStart + hasArrowEnd
function mapEdgeStyle(astEdge: FlowchartEdge): MermaidEdgeStyle {
  // 1. 双向箭头优先判断
  if (astEdge.hasArrowStart && astEdge.hasArrowEnd) {
    return 'bidirectional';
  }

  // 2. 根据基础style + hasArrowEnd 映射
  switch (astEdge.style) {
    case 'thick':
      return 'thick';              // ==> 粗线箭头
    case 'dotted':
      return astEdge.hasArrowEnd ? 'dotted-arrow' : 'dotted';  // -.-> / -.-
    case 'arrow':
      return 'arrow';              // --> 实线箭头
    case 'line':
      return 'line';               // --- 实线
    case 'circle':
      return 'circle';             // ---o 圆形端
    case 'cross':
      return 'cross';              // ---x 交叉端
    default:
      return astEdge.hasArrowEnd ? 'arrow' : 'line';
  }
}
```

**依赖关系**：
- 依赖 L2-2.1（提供AST输入和形状枚举映射表）
- 依赖 L2-2.6（ID生成器，为无ID节点和所有边生成短ID）
- 依赖模块1（MermaidNode/MermaidEdge 数据模型定义）
- 依赖布局算法（dagre，为无位置信息的AST节点生成初始坐标，实现于 `packages/serializer/src/layout.ts`）

**关键代码结构**：
```typescript
import type { MermaidNode, MermaidEdge, MermaidShapeType, MermaidEdgeStyle } from "@/types/canvas";
import { layoutNodes } from "./layout";

export function mapAstToCanvas(
  ast: FlowchartAST,
  idGenerator: IdGenerator,
  shapeEnumMap: Record<string, MermaidShapeType>
): { nodes: MermaidNode[]; edges: MermaidEdge[]; direction: Direction } {

  // 1. 预注册已有节点ID
  for (const nodeId of ast.nodes.keys()) {
    idGenerator.register(nodeId);
  }

  // 2. 构建子图父节点映射：nodeId → subgraphId
  const nodeToSubgraph = new Map<string, string>();
  for (const subgraph of ast.subgraphs) {
    for (const nodeId of subgraph.nodes) {
      nodeToSubgraph.set(nodeId, subgraph.id);
    }
  }

  // 3. 映射节点
  const nodes: MermaidNode[] = [];
  for (const [astId, astNode] of ast.nodes) {
    const shape = mapNodeShape(astNode.shape, shapeEnumMap);
    const parentId = nodeToSubgraph.get(astId);

    nodes.push({
      id: astId,
      type: shape,
      position: { x: 0, y: 0 },  // 占位，后续由布局算法填充
      data: {
        label: astNode.label,
        shape: shape,
        style: ast.nodeStyles.get(astId),  // 可选自定义样式
      },
      parentId: parentId,
      extent: parentId ? 'parent' : undefined,
    });
  }

  // 4. 应用布局算法生成节点位置（AST无位置信息）
  const positionedNodes = layoutNodes(nodes, ast.edges, ast.direction);

  // 5. 映射边
  const edges: MermaidEdge[] = ast.edges.map((astEdge, index) => {
    const edgeStyle = mapEdgeStyle(astEdge);
    return {
      id: `e${index + 1}`,
      source: astEdge.source,
      target: astEdge.target,
      type: 'smoothstep',
      data: {
        edgeStyle: edgeStyle,
        label: astEdge.label,
      },
      markerStart: edgeStyle === 'bidirectional'
        ? { type: 'arrowclosed' }
        : undefined,
      markerEnd: hasArrowEnd(edgeStyle)
        ? getMarkerEnd(edgeStyle)
        : undefined,
    };
  });

  return {
    nodes: positionedNodes,
    edges,
    direction: ast.direction,
  };
}

// 判断边样式是否有箭头终点
function hasArrowEnd(style: MermaidEdgeStyle): boolean {
  return ['arrow', 'dotted-arrow', 'thick', 'circle', 'cross', 'bidirectional'].includes(style);
}

// 根据边样式获取终点标记类型
function getMarkerEnd(style: MermaidEdgeStyle): EdgeMarker {
  switch (style) {
    case 'circle': return { type: 'arrowclosed', color: 'none' };  // 圆形端特殊处理
    case 'cross': return { type: 'arrowclosed' };                  // 交叉端特殊处理
    default: return { type: 'arrowclosed' };                       // 普通箭头
  }
}
```

**关键设计**：
- **位置生成**：Mermaid 是声明式语言，AST 不含位置信息，通过 dagre 布局算法生成 React Flow 所需的 position 坐标（实现于 `packages/serializer/src/layout.ts`，支持 TB/TD/BT/RL/LR 五个方向）
- **ID保留策略**：AST 中已有的节点ID（如 `A`、`B`）直接保留，确保序列化后输出与原代码ID一致；仅对无ID节点（如纯文本节点）调用 ID生成器
- **子图映射**：mermaid 的 `subgraph` 映射为 MermaidNode 的 `parentId` + `extent: 'parent'`，利用 React Flow 原生父子关系实现嵌套（L2-2.5 `[未执行]`）
- **边ID生成**：边在 mermaid 语法中无显式ID，按顺序生成 `edge-0`, `edge-1`, ...，与节点ID命名空间隔离

---

### L2-2.3 节点序列化

**职责**：将画布节点（MermaidNode）序列化为 mermaid 节点语法，支持14种形状双向映射

**接口定义**：
```typescript
// 序列化入口：MermaidNode → mermaid节点语法字符串
function serializeNode(node: MermaidNode): string;

// 形状 → 语法映射表（双向，与L1形状映射表一致）
const SHAPE_SYNTAX_MAP: Record<MermaidShapeType, {
  open: string;     // 起始定界符
  close: string;    // 结束定界符
}>;

// 反向解析：mermaid语法 → MermaidShapeType（供L2-2.1解析器适配层使用）
function parseShapeFromSyntax(syntax: string): MermaidShapeType;
```

**形状语法映射表**：
```typescript
// 14种形状的mermaid语法定界符（10种精选 + 4种扩展）
const SHAPE_SYNTAX_MAP: Record<MermaidShapeType, { open: string; close: string }> = {
  // 基础10种形状
  'rect':          { open: '[',    close: ']'    },   // A[label]
  'rounded':       { open: '(',    close: ')'    },   // A(label)
  'stadium':       { open: '([',   close: '])'   },   // A([label])
  'diamond':       { open: '{',    close: '}'    },   // A{label}
  'circle':        { open: '((',   close: '))'   },   // A((label))
  'cylinder':      { open: '[(',   close: ')]'   },   // A[(label)]
  'hexagon':       { open: '{{',   close: '}}'   },   // A{{label}}
  'parallelogram': { open: '[/',   close: '/]'   },   // A[/label/]
  'subroutine':    { open: '[[',   close: ']]'   },   // A[[label]]
  'doublecircle':  { open: '(((',  close: ')))'  },   // A(((label)))
  // 扩展4种形状
  'asymmetric':              { open: '>',   close: ']'   },   // A>label]
  'parallelogram-reverse':   { open: '[\\', close: '\\]' },   // A[\label\]
  'trapezoid':               { open: '[/',  close: '\\]' },   // A[/label\]
  'trapezoid-reverse':       { open: '[\\', close: '/]'  },   // A[\label/]
};
```

**处理流程**：
```
1. 接收 MermaidNode
2. 从 node.data.shape 读取形状类型（MermaidShapeType）
3. 查 SHAPE_SYNTAX_MAP 获取 open/close 定界符
4. 对 node.data.label 进行转义处理：
   - 特殊字符（如 ], ), }）需转义或用引号包裹
   - 含特殊字符的label使用 "双引号" 包裹：A["包含]的文本"]
   - 换行符替换为 <br/>
5. 生成节点语法：`${node.id}${open}${escapedLabel}${close}`
6. 若 node.data.style 存在，附加样式（通过 classDef 或 style 语句，由L2-2.8处理）
7. 返回序列化字符串
```

**依赖关系**：
- 依赖模块1（MermaidNode 数据模型、MermaidShapeType 类型定义）
- 被模块2序列化主流程调用（serializeCanvas）
- 纯函数，无外部状态依赖

**关键代码结构**：
```typescript
import type { MermaidNode, MermaidShapeType } from "@/types/canvas";

// 14种形状的mermaid语法定界符（10种精选 + 4种扩展）
const SHAPE_SYNTAX_MAP: Record<MermaidShapeType, { open: string; close: string }> = {
  // 基础10种形状
  'rect':          { open: '[',    close: ']'    },
  'rounded':       { open: '(',    close: ')'    },
  'stadium':       { open: '([',   close: '])'   },
  'diamond':       { open: '{',    close: '}'    },
  'circle':        { open: '((',   close: '))'   },
  'cylinder':      { open: '[(',   close: ')]'   },
  'hexagon':       { open: '{{',   close: '}}'   },
  'parallelogram': { open: '[/',   close: '/]'   },
  'subroutine':    { open: '[[',   close: ']]'   },
  'doublecircle':  { open: '(((',  close: ')))'  },
  // 扩展4种形状
  'asymmetric':              { open: '>',   close: ']'   },
  'parallelogram-reverse':   { open: '[\\', close: '\\]' },
  'trapezoid':               { open: '[/',  close: '\\]' },
  'trapezoid-reverse':       { open: '[\\', close: '/]'  },
};

// 需要引号包裹的特殊字符
const SPECIAL_CHARS = /[\]\)\}\[\(\{\/"<>]/;

export function serializeNode(node: MermaidNode): string {
  const shape = node.data.shape;
  const syntax = SHAPE_SYNTAX_MAP[shape];

  if (!syntax) {
    // 未知形状降级为矩形
    const fallback = SHAPE_SYNTAX_MAP['rect'];
    return `${node.id}${fallback.open}${escapeLabel(node.data.label)}${fallback.close}`;
  }

  const escapedLabel = escapeLabel(node.data.label);
  return `${node.id}${syntax.open}${escapedLabel}${syntax.close}`;
}

// label转义处理
function escapeLabel(label: string): string {
  if (!label) return '';

  // 换行符转 mermaid <br/>
  let escaped = label.replace(/\n/g, '<br/>');

  // 含特殊字符时用双引号包裹
  if (SPECIAL_CHARS.test(escaped) || escaped.includes(' ')) {
    // 转义内部双引号
    escaped = escaped.replace(/"/g, '\\"');
    escaped = `"${escaped}"`;
  }

  return escaped;
}

// 反向映射：语法定界符 → 形状类型（供解析方向使用）
export function parseShapeFromSyntax(open: string, close: string): MermaidShapeType {
  for (const [shape, syntax] of Object.entries(SHAPE_SYNTAX_MAP)) {
    if (syntax.open === open && syntax.close === close) {
      return shape as MermaidShapeType;
    }
  }
  return 'rect';  // 默认降级为矩形
}
```

**关键设计**：
- **定界符表驱动**：14种形状的语法通过映射表配置，新增形状只需扩展表，符合开闭原则
- **Label转义**：mermaid 语法中 `]`、`)`、`}` 等字符会与定界符冲突，必须用双引号包裹并转义内部引号
- **降级策略**：未知形状降级为矩形（`A[label]`），保证序列化输出始终是合法mermaid代码
- **双向映射**：`serializeNode`（画布→代码）和 `parseShapeFromSyntax`（代码→画布）共用同一张映射表，确保双向一致性

---

### L2-2.4 边序列化

**职责**：将画布边（MermaidEdge）序列化为 mermaid 边语法，支持8种样式双向映射

**接口定义**：
```typescript
// 序列化入口：MermaidEdge → mermaid边语法字符串
function serializeEdge(edge: MermaidEdge): string;

// 边样式 → 语法映射表（双向，与L1边样式映射表一致）
// 最终语法 = startMarker + line + endMarker
const EDGE_SYNTAX_MAP: Record<MermaidEdgeStyle, {
  line: string;          // 基础连接线
  startMarker: string;   // 起始箭头（双向边用）
  endMarker: string;     // 结束箭头/端点标记
}>;

// 反向解析：mermaid语法 → MermaidEdgeStyle（供L2-2.1解析器适配层使用）
function parseEdgeStyleFromSyntax(
  syntax: string,
  hasArrowStart: boolean,
  hasArrowEnd: boolean
): MermaidEdgeStyle;
```

**边样式语法映射表**（实现于 `packages/serializer/src/edge-serializer.ts`）：
```typescript
// 8种边样式的mermaid语法
// 注意：circle 和 cross 使用三个短横线 '---' 作为基础连接线（不是 '--'）
const EDGE_SYNTAX_MAP: Record<MermaidEdgeStyle, {
  line: string;
  startMarker: string;
  endMarker: string;
}> = {
  'arrow':         { line: '--',  startMarker: '',   endMarker: '>' },  // -->
  'line':          { line: '---', startMarker: '',   endMarker: ''  },  // ---
  'dotted':        { line: '-.-', startMarker: '',   endMarker: ''  },  // -.-
  'dotted-arrow':  { line: '-.-', startMarker: '',   endMarker: '>' },  // -.->（注意：line 是 '-.-' 不是 '-.'）
  'thick':         { line: '==',  startMarker: '',   endMarker: '>' },  // ==>
  'circle':        { line: '---', startMarker: '',   endMarker: 'o' },  // ---o（三个短横线 + o）
  'cross':         { line: '---', startMarker: '',   endMarker: 'x' },  // ---x（三个短横线 + x）
  'bidirectional': { line: '---', startMarker: '<',  endMarker: '>' },  // <--->
};
```

**处理流程**：
```
1. 接收 MermaidEdge
2. 从 edge.data.edgeStyle 读取边样式（MermaidEdgeStyle）
3. 查 EDGE_SYNTAX_MAP 获取语法结构（line + startMarker + endMarker）
4. 构建连接线字符串：
   - 基础连接线：line（'--' / '---' / '-.-' / '=='）
   - 起始箭头：startMarker 非空 → 前置（双向边的 '<'）
   - 结束标记：endMarker 非空 → 追加（'>' / 'o' / 'x'）
5. 处理边标签（edge.data.label）：
   - 有标签：`A -->|标签文本| B`
   - 无标签：`A --> B`
6. 生成完整边语法：`${source} ${connection} ${labelPart} ${target}`
7. 返回序列化字符串
```

**依赖关系**：
- 依赖模块1（MermaidEdge 数据模型、MermaidEdgeStyle 类型定义）
- 被模块2序列化主流程调用（serializeCanvas）
- 纯函数，无外部状态依赖

**关键代码结构**：
```typescript
import type { MermaidEdge, MermaidEdgeStyle } from "@/types/canvas";

// 边样式语法映射表（实现于 packages/serializer/src/edge-serializer.ts）
// 最终语法 = startMarker + line + endMarker
const EDGE_SYNTAX_MAP: Record<MermaidEdgeStyle, {
  line: string;
  startMarker: string;
  endMarker: string;
}> = {
  'arrow':         { line: '--',  startMarker: '',   endMarker: '>' },  // -->
  'line':          { line: '---', startMarker: '',   endMarker: ''  },  // ---
  'dotted':        { line: '-.-', startMarker: '',   endMarker: ''  },  // -.-
  'dotted-arrow':  { line: '-.-', startMarker: '',   endMarker: '>' },  // -.->（line 是 '-.-' 不是 '-.'）
  'thick':         { line: '==',  startMarker: '',   endMarker: '>' },  // ==>
  'circle':        { line: '---', startMarker: '',   endMarker: 'o' },  // ---o（三个短横线 + o）
  'cross':         { line: '---', startMarker: '',   endMarker: 'x' },  // ---x（三个短横线 + x）
  'bidirectional': { line: '---', startMarker: '<',  endMarker: '>' },  // <--->
};

export function serializeEdge(edge: MermaidEdge): string {
  const syntax = EDGE_SYNTAX_MAP[edge.data.edgeStyle] ?? EDGE_SYNTAX_MAP.arrow;
  const label = edge.data.label;

  // 构建连接线
  let connection = syntax.line;

  // 添加起始箭头（双向边）
  if (syntax.startMarker) {
    connection = syntax.startMarker + connection;
  }

  // 添加结束箭头/端点标记
  if (syntax.endMarker) {
    connection = connection + syntax.endMarker;
  }

  // 添加标签
  if (label && label.trim()) {
    // mermaid 边标签格式: -->|标签| 或 ---|标签|---
    connection = `${connection}|${escapeLabel(label)}|`;
  }

  return `${edge.source} ${connection} ${edge.target}`;
}

// 边标签转义
function escapeLabel(label: string): string {
  return label
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|');
}

// 反向映射：语法 → 边样式（供解析方向使用）
export function parseEdgeStyleFromSyntax(
  syntax: string,
  hasArrowStart: boolean,
  hasArrowEnd: boolean,
  endMarker?: 'arrow' | 'circle' | 'cross'
): MermaidEdgeStyle {
  // 双向箭头优先
  if (hasArrowStart && hasArrowEnd) {
    return 'bidirectional';
  }

  // 根据连接线类型 + 箭头 + 端点标记判断
  if (syntax === '==' && hasArrowEnd) return 'thick';
  if (syntax === '-.' && hasArrowEnd) return 'dotted-arrow';
  if (syntax === '-.' && !hasArrowEnd) return 'dotted';
  if (endMarker === 'circle') return 'circle';
  if (endMarker === 'cross') return 'cross';
  if (syntax === '--' && hasArrowEnd) return 'arrow';
  if (syntax === '--' && !hasArrowEnd) return 'line';

  return 'arrow';  // 默认降级
}
```

**关键设计**：
- **语法表驱动**：8种边样式通过映射表配置，新增样式只需扩展表
- **连接线组装**：mermaid 边语法由"基础连接线 + 起点箭头 + 终点标记"三部分组合，逻辑清晰
- **标签定界符**：边标签使用 `|...|` 包裹，内部 `|` 需转义
- **双向映射一致性**：`serializeEdge` 和 `parseEdgeStyleFromSyntax` 共用同一逻辑，确保8种样式双向映射无丢失
- **降级策略**：未知样式降级为 `arrow`（`A --> B`），保证输出合法

---

### L2-2.5 子图序列化 `[未执行]`

**职责**：subgraph 嵌套结构与 React Flow parentId 的双向映射

**当前状态**：V1 未实现。`packages/serializer/src/parser.ts` 解析时 `ast.subgraphs` 字段被忽略（仅遍历 nodes/edges）；`packages/serializer/src/serializer.ts` 序列化时不输出 subgraph 语句。`types.ts` 中 MermaidNode 已预留 `parentId?` 和 `extent?` 字段，待后续迭代启用。

**未实现原因**：
- V1 优先保证 14 种节点形状 + 8 种边样式的完整双向映射（已验证）
- subgraph 嵌套涉及布局算法（节点需相对父节点定位）、UI 容器渲染（React Flow 父子节点交互）、序列化分组逻辑，复杂度较高
- 当前需求场景（AI 生成流程图 → 用户查看编辑）不依赖 subgraph

**迭代计划**（V2）：
1. 解析方向：遍历 `ast.subgraphs`，子图作为 MermaidNode（type: 'rect'，作为容器），子图内节点的 `parentId` 设为子图 ID，`extent: 'parent'`
2. 序列化方向：按 `parentId` 分组节点，输出 `subgraph` 语句块
3. UI 层：React Flow 原生支持父子节点嵌套，需补充容器节点样式
4. 布局：子图内节点需相对父节点定位，可能需引入 ELK/dagre 处理嵌套布局

**接口预留**（types.ts 已定义，待实现）：
```typescript
interface MermaidNode {
  // ... 其他字段
  parentId?: string | null;  // 父子图 ID
  extent?: 'parent' | [[number, number], [number, number]];  // 限制范围
}
```

**依赖关系**：
- 依赖 L2-2.1（解析器适配）提供 `ast.subgraphs`
- 依赖 L2-2.3（节点序列化）处理子图作为容器节点的序列化
- 被模块1（可视化编辑器）调用，渲染嵌套画布

---

### L2-2.6 ID生成器

**职责**：自动生成短ID（A, B, C... Z, AA, AB...），保证全画布ID唯一性

**接口定义**：
```typescript
class IdGenerator {
  // 生成新的唯一短ID
  generate(): string;

  // 注册已存在的ID（避免生成重复）
  register(id: string): void;

  // 批量注册已存在的ID
  registerMany(ids: string[]): void;

  // 检查ID是否已被使用
  isUsed(id: string): boolean;

  // 重置生成器（清空已用ID集合和计数器）
  reset(): void;

  // 获取当前所有已注册ID
  getUsedIds(): Set<string>;
}
```

**ID生成规则**：
```
序号 → ID
  1  → A
  2  → B
  3  → C
 ...
 26  → Z
 27  → AA
 28  → AB
 ...
 52  → AZ
 53  → BA
 ...
702  → ZZ
703  → AAA
```

**处理流程**：
```
1. generate() 调用时：
   a. 从 counter 当前值转换为字母ID（indexToId）
   b. 检查该ID是否已在 usedIds 集合中
   c. 若已存在：counter++，重复步骤 a-b 直到找到未使用的ID
   d. 若不存在：counter++，将ID加入 usedIds，返回ID
2. register(id) 调用时：
   a. 将 id 加入 usedIds 集合
   b. 不修改 counter（避免与自动生成冲突）
3. reset() 调用时：
   a. 清空 usedIds 集合
   b. counter 重置为 0
```

**依赖关系**：
- 无外部依赖（纯工具类）
- 被 L2-2.1（解析器适配）调用，为无ID节点生成短ID
- 被 L2-2.2（AST映射器）调用，为边生成ID
- 被模块1（可视化编辑器）调用，为用户新建节点/边生成ID

**关键代码结构**：
```typescript
export class IdGenerator {
  private usedIds: Set<string> = new Set();
  private counter: number = 0;

  /**
   * 生成新的唯一短ID
   * 规则：A, B, C, ... Z, AA, AB, ... AZ, BA, ... ZZ, AAA, ...
   */
  generate(): string {
    let id = this.indexToId(this.counter);
    while (this.usedIds.has(id)) {
      this.counter++;
      id = this.indexToId(this.counter);
    }
    this.counter++;
    this.usedIds.add(id);
    return id;
  }

  /**
   * 注册已存在的ID，避免后续generate()生成重复
   */
  register(id: string): void {
    this.usedIds.add(id);
  }

  /**
   * 批量注册已存在的ID
   */
  registerMany(ids: string[]): void {
    for (const id of ids) {
      this.usedIds.add(id);
    }
  }

  /**
   * 检查ID是否已被使用
   */
  isUsed(id: string): boolean {
    return this.usedIds.has(id);
  }

  /**
   * 重置生成器
   */
  reset(): void {
    this.usedIds.clear();
    this.counter = 0;
  }

  /**
   * 获取所有已注册ID（只读视图）
   */
  getUsedIds(): Set<string> {
    return new Set(this.usedIds);
  }

  /**
   * 序号 → 字母ID
   * 0→A, 1→B, ... 25→Z, 26→AA, 27→AB, ...
   * 算法：26进制，但无"0"位，所以是双射计数（bijective base-26）
   */
  private indexToId(index: number): string {
    let result = '';
    let n = index + 1;  // 从1开始，使0→A
    while (n > 0) {
      n--;  // 调整为0-based
      result = String.fromCharCode(65 + (n % 26)) + result;
      n = Math.floor(n / 26);
    }
    return result;
  }
}
```

**关键设计**：
- **双射26进制**：ID生成采用双射计数法（bijective base-26），与 Excel 列名规则一致，无"0"位歧义（即没有 "A0"、"A1"，直接是 A-Z、AA-AZ）
- **唯一性保证**：通过 `usedIds` 集合跟踪所有已分配ID，`generate()` 自动跳过已用ID，即使 `register()` 注册了自定义ID也不冲突
- **预注册机制**：解析方向（代码→画布）时，先 `register()` AST中已有的节点ID（如用户写的 `A`、`B`、`Start`），再为无ID节点生成新ID，避免重复
- **counter 不回退**：`register()` 不修改 counter，仅扩展 usedIds，确保自动生成的ID序列稳定可预测
- **全局唯一**：单个 IdGenerator 实例管理整个画布的节点和边ID命名空间，避免节点和边ID冲突

---

### L2-2.7 错误收集器

**职责**：收集解析过程中的错误，定位错误位置（行号/列号），提供结构化错误反馈

**接口定义**（实现于 `packages/serializer/src/error-collector.ts`）：
```typescript
class ErrorCollector {
  // 收集单个错误
  add(error: ParseError): void;

  // 添加 error 级别错误（便捷方法）
  addError(line: number, column: number, message: string, context?: string): void;

  // 添加 warning 级别错误（便捷方法）
  addWarning(line: number, column: number, message: string, context?: string): void;

  // 获取所有已收集的错误（含 error 和 warning）
  getErrors(): ParseError[];

  // 是否存在 error 级别错误（不含 warning）
  // P1 决策确认：hasErrors 仅检查 error 级别，warning 不影响 success 判断
  hasErrors(): boolean;

  // 是否存在 warning 级别错误（不含 error）
  hasWarnings(): boolean;

  // 清空错误列表
  clear(): void;

  // 生成错误反馈摘要（供UI显示）
  getSummary(): { errors: number; warnings: number; total: number };
}

// @crafter/mermaid-parser 错误格式（适配）
interface ParserError {
  message: string;
  location?: {
    start: { line: number; column: number };
    end?: { line: number; column: number };
  };
  severity?: 'error' | 'warning';
}
```

**处理流程**：
```
1. addError(line, column, message, context) 调用时：
   a. 构造 ParseError（severity: 'error'），添加到内部 errors 数组
2. addWarning(line, column, message, context) 调用时：
   a. 构造 ParseError（severity: 'warning'），添加到内部 errors 数组
3. add(error) 调用时：
   a. 将 error 直接添加到内部 errors 数组
4. getErrors() 返回所有错误副本（含 error 和 warning）
5. hasErrors() 仅检查是否存在 severity === 'error' 的错误（不含 warning）
6. hasWarnings() 仅检查是否存在 severity === 'warning' 的错误（不含 error）
7. getSummary() 统计 error 和 warning 数量
8. UI层调用 getSummary() 显示错误反馈面板
```

**依赖关系**：
- 无外部依赖（纯工具类）
- 被 L2-2.1（解析器适配）调用，收集解析错误
- 被模块1/UI层调用，显示错误反馈

**关键代码结构**：
```typescript
import type { ParseError } from "@/types/serializer";

export class ErrorCollector {
  private errors: ParseError[] = [];

  /**
   * 收集单个错误
   */
  add(error: ParseError): void {
    this.errors.push(error);
  }

  /**
   * 添加 error 级别错误（便捷方法）
   */
  addError(line: number, column: number, message: string, context?: string): void {
    this.errors.push({ line, column, message, severity: 'error', context });
  }

  /**
   * 添加 warning 级别错误（便捷方法）
   */
  addWarning(line: number, column: number, message: string, context?: string): void {
    this.errors.push({ line, column, message, severity: 'warning', context });
  }

  /**
   * 获取所有错误副本
   */
  getErrors(): ParseError[] {
    return [...this.errors];
  }

  /**
   * 是否存在 error 级别错误（不含 warning）
   * P1 决策确认：hasErrors 仅检查 error 级别，warning 不影响 success 判断
   */
  hasErrors(): boolean {
    return this.errors.some((e) => e.severity === 'error');
  }

  /**
   * 是否存在 warning 级别错误（不含 error）
   */
  hasWarnings(): boolean {
    return this.errors.some((e) => e.severity === 'warning');
  }

  /**
   * 清空错误列表
   */
  clear(): void {
    this.errors = [];
  }

  /**
   * 生成错误摘要（供UI显示）
   */
  getSummary(): { errors: number; warnings: number; total: number } {
    const errors = this.errors.filter((e) => e.severity === 'error').length;
    const warnings = this.errors.filter((e) => e.severity === 'warning').length;
    return { errors, warnings, total: this.errors.length };
  }
}
```

**错误反馈UI格式**（与L1设计一致）：
```
┌─────────────────────────────────────────┐
│ 解析错误提示                              │
├─────────────────────────────────────────┤
│ ⚠ 第3行: 节点形状语法错误                │
│   A[文本                                │
│         ^ 缺少闭合括号 ']'              │
│                                         │
│ ⚠ 第5行: 未知的连线样式                  │
│   A == B                                │
│         ^ 应为 '==>' 或 '---'           │
│                                         │
│ [已解析节点: 3/5] [已解析边: 2/4]        │
│ [仅显示已解析部分] [重试]                │
└─────────────────────────────────────────┘
```

**关键设计**：
- **宽容模式核心**：错误收集器不中断解析流程，即使收集到 error 级别错误，仍返回已成功解析的部分结果（canvas），让用户看到部分画布并定位错误
- **错误上下文**：从源码中提取错误行文本作为 `context`，UI层可显示错误行并用 `^` 指示错误列位置
- **错误分级**：区分 `error`（语法错误，影响解析）和 `warning`（不规范但不影响解析），UI层用不同颜色/图标区分
- **hasErrors 与 hasWarnings 分离**（P1 决策确认）：`hasErrors()` 仅检查 error 级别（不含 warning），`hasWarnings()` 仅检查 warning 级别。ParseResult.success 由 `hasErrors()` 决定，warning 不影响 success 判断
- **错误摘要**：`getSummary()` 返回 `{ errors, warnings, total }`，UI层据此显示错误反馈面板

---

### L2-2.8 代码格式化 `[未执行]`

**职责**：mermaid 代码格式化、规范输出（缩进、空行、节点声明顺序）

**当前状态**：V1 未实现。`packages/serializer/src/serializer.ts` 仅按"方向声明 → 节点声明 → 边声明"顺序拼接，无缩进规范、无空行分组、无节点声明排序。输出代码可被 mermaid 渲染器正确解析，但可读性不如人工编写。

**未实现原因**：
- V1 优先保证序列化正确性（14 种形状 + 8 种样式双向幂等），格式化为锦上添花
- 格式化规则需明确：subgraph 缩进（依赖 L2-2.5）、节点声明排序（按 ID 字母序 or 拓扑序）、空行分组策略
- 当前消费者主要是 mermaid 渲染器（机器），非人类阅读

**迭代计划**（V2）：
1. 节点声明按 ID 字母序排序（A, B, C...）
2. 边声明按 source→target 字母序排序
3. 方向声明后空一行，节点块和边块之间空一行
4. subgraph 内部缩进 2 空格（依赖 L2-2.5 实现）
5. 长标签换行处理（可选）

**依赖关系**：
- 依赖 L2-2.3（节点序列化）和 L2-2.4（边序列化）提供基础输出
- 依赖 L2-2.5（子图序列化）处理嵌套缩进
- 被模块1（可视化编辑器）的导出功能调用，输出规范代码供用户复制
