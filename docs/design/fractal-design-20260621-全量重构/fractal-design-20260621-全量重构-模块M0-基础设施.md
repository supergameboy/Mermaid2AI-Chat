# M0 基础设施模块 设计文档

## 状态
[已执行]

## 背景

M0 是全量重构的基础设施模块，为 M1-M12 的所有图表类型模块提供：
1. jison 编译流程（10 种 jison 图表类型的解析器）
2. 手写解析器基础（pie 和 architecture 两种图表类型）
3. 完整类型系统（对齐官方标准，70+ 形状、12+ 边样式、26+ sequence 箭头）
4. 测试框架（行为验证测试）
5. 删除旧实现和旧测试（用户明确要求）

M0 不实现任何具体图表类型的解析/序列化/渲染逻辑，只搭建基础设施。

### 修订历史

- **v2 (2026-06-21)**：根据子 Agent 验证报告修订，解决以下架构冲突：
  1. **移除 Langium 集成** — pie/architecture 改用手写解析器（消除 Langium 与手写解析器的方案冲突）
  2. **完整定义核心类型** — MermaidShapeType 扩展到 70+ 种、MermaidEdgeStyle 扩展到 12+ 种、SequenceArrowType 扩展到 26+ 种
  3. **统一 GraphMetadata 联合类型** — 按 diagramType 区分有效字段，禁止各模块重新定义
  4. **统一 MermaidNodeData/MermaidEdgeData** — 所有模块引用 M0 类型，禁止重新定义
  5. **扩展 ChartCanvasState** — 所有数据图表类型添加 accTitle/accDescription 字段
  6. **完善 migrateCanvasState** — 支持所有图表类型迁移

## 文件清单

### 新增文件

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/jison/flow.jison` | 新增 | 官方 flowchart jison 语法（从 mermaid-develop 复制） | serializer |
| `packages/serializer/jison/sequence.jison` | 新增 | 官方 sequence jison 语法（重命名自 sequenceDiagram.jison） | serializer |
| `packages/serializer/jison/class.jison` | 新增 | 官方 class jison 语法（重命名自 classDiagram.jison） | serializer |
| `packages/serializer/jison/er.jison` | 新增 | 官方 er jison 语法（重命名自 erDiagram.jison） | serializer |
| `packages/serializer/jison/state.jison` | 新增 | 官方 state jison 语法（重命名自 stateDiagram.jison） | serializer |
| `packages/serializer/jison/mindmap.jison` | 新增 | 官方 mindmap jison 语法 | serializer |
| `packages/serializer/jison/gantt.jison` | 新增 | 官方 gantt jison 语法 | serializer |
| `packages/serializer/jison/timeline.jison` | 新增 | 官方 timeline jison 语法 | serializer |
| `packages/serializer/jison/quadrant.jison` | 新增 | 官方 quadrant jison 语法（重命名自 quadrant.jison） | serializer |
| `packages/serializer/jison/xychart.jison` | 新增 | 官方 xychart jison 语法 | serializer |
| `packages/serializer/scripts/compile-jison.mts` | 新增 | jison 编译脚本，将 .jison 编译为 .js 解析器 | serializer |
| `packages/serializer/src/parser/jison/` | 新增目录 | jison 生成的 JS 解析器输出目录 | serializer |
| `packages/serializer/src/parser/jison-parser.ts` | 新增 | jison 解析器统一封装，提供类型安全的 parse 接口 | serializer |
| `packages/serializer/src/parser/handwritten/` | 新增目录 | 手写解析器目录（pie + architecture） | serializer |
| `packages/serializer/src/parser/handwritten/pie-tokenizer.ts` | 新增 | pie 手写解析器 tokenizer | serializer |
| `packages/serializer/src/parser/handwritten/pie-parser-impl.ts` | 新增 | pie 手写解析器实现（M9 实现） | serializer |
| `packages/serializer/src/parser/handwritten/architecture-tokenizer.ts` | 新增 | architecture 手写解析器 tokenizer | serializer |
| `packages/serializer/src/parser/handwritten/architecture-parser-impl.ts` | 新增 | architecture 手写解析器实现（M7 实现） | serializer |
| `packages/serializer/src/types.ts` | 修改 | **完整类型系统**（扩展形状/边/箭头类型，对齐官方 70+ 形状） | serializer |
| `packages/serializer/src/ast/` | 新增目录 | 官方 AST 类型定义（从 jison 输出转换） | serializer |
| `packages/serializer/src/ast/flowchart-ast.ts` | 新增 | flowchart AST 类型定义 | serializer |
| `packages/serializer/src/ast/sequence-ast.ts` | 新增 | sequence AST 类型定义 | serializer |
| `packages/serializer/src/ast/class-ast.ts` | 新增 | class AST 类型定义 | serializer |
| `packages/serializer/src/ast/er-ast.ts` | 新增 | er AST 类型定义 | serializer |
| `packages/serializer/src/ast/state-ast.ts` | 新增 | state AST 类型定义 | serializer |
| `packages/serializer/src/ast/mindmap-ast.ts` | 新增 | mindmap AST 类型定义 | serializer |
| `packages/serializer/src/ast/gantt-ast.ts` | 新增 | gantt AST 类型定义 | serializer |
| `packages/serializer/src/ast/timeline-ast.ts` | 新增 | timeline AST 类型定义 | serializer |
| `packages/serializer/src/ast/quadrant-ast.ts` | 新增 | quadrant AST 类型定义 | serializer |
| `packages/serializer/src/ast/xychart-ast.ts` | 新增 | xychart AST 类型定义 | serializer |
| `packages/serializer/src/ast/pie-ast.ts` | 新增 | pie AST 类型定义 | serializer |
| `packages/serializer/src/ast/architecture-ast.ts` | 新增 | architecture AST 类型定义 | serializer |
| `packages/serializer/test/fixtures/` | 新增目录 | 官方示例测试数据 | serializer |
| `packages/serializer/test/helpers/round-trip.ts` | 新增 | Round-trip 等价测试辅助函数 | serializer |
| `packages/serializer/test/helpers/official-examples.ts` | 新增 | 官方示例加载辅助 | serializer |

### 修改文件

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/package.json` | 修改 | 移除 @crafter/mermaid-parser，新增 jison 依赖 | serializer |
| `packages/serializer/tsup.config.ts` | 新增 | tsup 构建配置（含 jison 生成文件） | serializer |
| `packages/serializer/.gitignore` | 新增 | 忽略 parser/jison/ 生成文件 | serializer |
| `packages/serializer/src/index.ts` | 修改 | 导出新类型系统和解析器入口 | serializer |
| `package.json` | 修改 | 根 package.json 新增 compile:jison 脚本 | 根 |

### 删除文件（用户明确要求"先删除旧实现、旧测试"）

| 文件路径 | 操作 | 原因 |
|---------|------|------|
| `packages/serializer/src/parser/flowchart-parser.ts` | 删除 | 旧实现，依赖 @crafter/mermaid-parser |
| `packages/serializer/src/parser/sequence-parser.ts` | 删除 | 旧实现，箭头类型不全 |
| `packages/serializer/src/parser/class-parser.ts` | 删除 | 旧实现，关系映射简化 |
| `packages/serializer/src/parser/er-parser.ts` | 删除 | 旧实现，基数不全 |
| `packages/serializer/src/parser/mindmap-parser.ts` | 删除 | 旧实现，形状不全 |
| `packages/serializer/src/parser/state-parser.ts` | 删除 | 旧实现，缺 fork/join |
| `packages/serializer/src/parser/architecture-parser.ts` | 删除 | 旧实现，正则解析 |
| `packages/serializer/src/parser/gantt-parser.ts` | 删除 | 旧实现，配置不全 |
| `packages/serializer/src/parser/pie-parser.ts` | 删除 | 旧实现 |
| `packages/serializer/src/parser/timeline-parser.ts` | 删除 | 旧实现，正则解析 |
| `packages/serializer/src/parser/quadrant-parser.ts` | 删除 | 旧实现，正则解析 |
| `packages/serializer/src/parser/xychart-parser.ts` | 删除 | 旧实现，正则解析 |
| `packages/serializer/src/parser/index.ts` | 删除 | 旧注册表，将被新实现替换 |
| `packages/serializer/src/parser/parser-registry.ts` | 删除 | 旧注册表 |
| `packages/serializer/src/parser/types.ts` | 删除 | 旧类型，合并到 types.ts |
| `packages/serializer/src/ast-mapper.ts` | 删除 | @crafter/mermaid-parser 专用，不再需要 |
| `packages/serializer/src/parser.ts` | 删除 | 旧入口代理 |
| `packages/serializer/src/serializer/flowchart-serializer.ts` | 删除 | 旧实现 |
| `packages/serializer/src/serializer/sequence-serializer.ts` | 删除 | 旧实现，缺 blocks/notes |
| `packages/serializer/src/serializer/class-serializer.ts` | 删除 | 旧实现，缺 namespace |
| `packages/serializer/src/serializer/er-serializer.ts` | 删除 | 旧实现 |
| `packages/serializer/src/serializer/mindmap-serializer.ts` | 删除 | 旧实现 |
| `packages/serializer/src/serializer/state-serializer.ts` | 删除 | 旧实现 |
| `packages/serializer/src/serializer/architecture-serializer.ts` | 删除 | 旧实现 |
| `packages/serializer/src/serializer/gantt-serializer.ts` | 删除 | 旧实现 |
| `packages/serializer/src/serializer/pie-serializer.ts` | 删除 | 旧实现 |
| `packages/serializer/src/serializer/timeline-serializer.ts` | 删除 | 旧实现 |
| `packages/serializer/src/serializer/quadrant-serializer.ts` | 删除 | 旧实现 |
| `packages/serializer/src/serializer/xychart-serializer.ts` | 删除 | 旧实现 |
| `packages/serializer/src/serializer/index.ts` | 删除 | 旧注册表 |
| `packages/serializer/src/serializer/serializer-registry.ts` | 删除 | 旧注册表 |
| `packages/serializer/src/serializer/types.ts` | 删除 | 旧类型 |
| `packages/serializer/src/serializer.ts` | 删除 | 旧入口代理 |
| `packages/serializer/src/node-serializer.ts` | 删除 | 旧节点序列化，将被新实现替换 |
| `packages/serializer/src/edge-serializer.ts` | 删除 | 旧边序列化，将被新实现替换 |
| `packages/serializer/src/layout.ts` | 删除 | 旧布局，将被新布局系统替换 |
| `packages/serializer/src/id-generator.ts` | 保留 | ID 生成器仍可用 |
| `packages/serializer/src/error-collector.ts` | 保留 | 错误收集器仍可用 |
| `packages/serializer/src/parser.test.ts` | 删除 | 旧测试，覆盖范围窄 |
| `packages/serializer/src/serializer.test.ts` | 删除 | 旧测试，仅覆盖 flowchart |
| `packages/serializer/src/layout.test.ts` | 删除 | 旧测试 |
| `packages/serializer/src/node-serializer.test.ts` | 删除 | 旧测试 |
| `packages/serializer/src/edge-serializer.test.ts` | 删除 | 旧测试 |
| `packages/serializer/src/id-generator.test.ts` | 保留 | ID 生成器测试仍可用 |
| `packages/serializer/src/error-collector.test.ts` | 保留 | 错误收集器测试仍可用 |
| `packages/editor/src/nodes/mermaid-nodes.tsx` | 删除 | 旧 14 形状，将被 70+ 形状替换 |
| `packages/editor/src/edges/mermaid-edge.tsx` | 删除 | 旧 8 边样式，将被 12+ 替换 |
| `packages/editor/src/edges/edge-markers.ts` | 删除 | 旧 marker 实现 |
| `packages/editor/src/edges/edge-markers.test.ts` | 删除 | 旧测试 |

**说明**：M0 阶段仅删除 serializer 层的旧实现和旧测试。editor 层的旧节点/边组件在 M1 flowchart 模块实现时再删除（因为删除后画布会无法渲染，需要 M1 提供新实现）。

## 调用路径

### jison 编译流程

```
.jison 文件 (packages/serializer/jison/*.jison)
    ↓ pnpm compile:jison (scripts/compile-jison.mts)
jison 编译器 (jison ^0.4.18)
    ↓ 生成
JS 解析器 (packages/serializer/src/parser/jison/*.js)
    ↓ 类型声明
.d.ts 文件 (packages/serializer/src/parser/jison/*.d.ts)
    ↓ import
jison-parser.ts (统一封装)
    ↓ 导出
parseFlowchart(source) / parseSequence(source) / ... 函数
```

### 手写解析器流程（pie + architecture）

```
源代码字符串
    ↓ tokenizer (handwritten/*-tokenizer.ts)
Token 数组
    ↓ parser (handwritten/*-parser-impl.ts)
AST 对象 (ast/pie-ast.ts / ast/architecture-ast.ts)
    ↓ 导出
parsePie(source) / parseArchitecture(source) 函数
```

### 类型系统数据流

```
jison/手写解析器输出 (官方 AST)
    ↓ ast/*.ts 类型定义约束
官方 AST 对象
    ↓ 各图表类型的 Parser 实现（M1-M12）
CanvasState (types.ts)
    ↓ 各图表类型的 Serializer 实现（M1-M12）
Mermaid 代码字符串
```

## 接口签名

### jison-parser.ts

```typescript
/**
 * jison 解析器统一封装
 * 单一职责：加载 jison 生成的 JS 解析器，提供类型安全的 parse 接口
 */

import type {
  FlowchartAST,
  SequenceAST,
  ClassAST,
  ERAST,
  StateAST,
  MindmapAST,
  GanttAST,
  TimelineAST,
  QuadrantAST,
  XYChartAST,
} from '../ast/index.js';
import type { ParseError } from '../types.js';

/** 解析 flowchart 代码为 FlowchartAST */
export function parseFlowchart(source: string): { ast: FlowchartAST; errors: ParseError[] };

/** 解析 sequenceDiagram 代码为 SequenceAST */
export function parseSequence(source: string): { ast: SequenceAST; errors: ParseError[] };

/** 解析 classDiagram 代码为 ClassAST */
export function parseClass(source: string): { ast: ClassAST; errors: ParseError[] };

/** 解析 erDiagram 代码为 ERAST */
export function parseER(source: string): { ast: ERAST; errors: ParseError[] };

/** 解析 stateDiagram 代码为 StateAST */
export function parseState(source: string): { ast: StateAST; errors: ParseError[] };

/** 解析 mindmap 代码为 MindmapAST */
export function parseMindmap(source: string): { ast: MindmapAST; errors: ParseError[] };

/** 解析 gantt 代码为 GanttAST */
export function parseGantt(source: string): { ast: GanttAST; errors: ParseError[] };

/** 解析 timeline 代码为 TimelineAST */
export function parseTimeline(source: string): { ast: TimelineAST; errors: ParseError[] };

/** 解析 quadrantChart 代码为 QuadrantAST */
export function parseQuadrant(source: string): { ast: QuadrantAST; errors: ParseError[] };

/** 解析 xychart 代码为 XYChartAST */
export function parseXYChart(source: string): { ast: XYChartAST; errors: ParseError[] };
```

### 手写解析器（pie + architecture）

```typescript
/**
 * 手写解析器封装（pie + architecture）
 * 单一职责：调用 tokenizer + parser，返回类型安全的 AST
 */
import type { PieAST, ArchitectureAST } from '../ast/index.js';
import type { ParseError } from '../types.js';

export function parsePie(source: string): { ast: PieAST; errors: ParseError[] };
export function parseArchitecture(source: string): { ast: ArchitectureAST; errors: ParseError[] };
```

### types.ts（完整类型系统 — 对齐官方 mermaid 标准）

```typescript
/**
 * 完整类型系统 — 对齐官方 mermaid v11 标准
 * 单一数据源：所有包通过 import 引用，禁止重新定义
 */

// ============================================================
// 1. 节点形状类型（对齐官方 shapes.ts，70+ 种）
// ============================================================

/**
 * Mermaid 节点形状类型
 * - flowchart 标准形状（16 种 jison 语法）
 * - flowchart 扩展形状（通过 @{shape: xxx} 元数据，47 种）
 * - 各图表类型专用形状
 */
export type MermaidShapeType =
  // === flowchart jison 语法形状（16 种）===
  | 'rect'                    // id[文本] 标准矩形
  | 'rounded'                 // id(文本) 圆角矩形
  | 'stadium'                 // id([文本]) 体育场形
  | 'ellipse'                 // id(-文本-) 椭圆
  | 'subroutine'              // id[[文本]] 子程序
  | 'cylinder'                // id[(文本)] 圆柱体
  | 'circle'                  // id((文本)) 圆形
  | 'doublecircle'            // id(((文本))) 双圆
  | 'diamond'                 // id{文本} 菱形
  | 'hexagon'                 // id{{文本}} 六边形
  | 'odd'                     // id>文本] 奇形
  | 'trapezoid'               // id[/文本/] 梯形
  | 'trapezoid-reverse'       // id[\文本\] 倒梯形
  | 'lean-right'              // id[/文本\] 右倾斜
  | 'lean-left'               // id[\文本/] 左倾斜
  | 'rect-with-prop'          // id[|field:value|文本] 带属性矩形
  // === flowchart 扩展形状（shapeData，31 种常用）===
  | 'datastore'               // 数据存储
  | 'document'                // 文档
  | 'note'                    // 便签
  | 'triangle'                // 三角形
  | 'fork-join'               // Fork/Join
  | 'hourglass'               // 沙漏
  | 'lightning-bolt'          // 闪电
  | 'cloud'                   // 云形
  | 'bang'                    // 爆炸形
  | 'text'                    // 文本块
  | 'card'                    // 卡片
  | 'lined-rectangle'         // 带线矩形
  | 'small-circle'            // 小起点圆
  | 'framed-circle'           // 带框圆（停止点）
  | 'brace-left'              // 左花括号
  | 'brace-right'             // 右花括号
  | 'braces'                  // 双花括号
  | 'delay'                   // 延迟（半圆角矩形）
  | 'horizontal-cylinder'     // 水平圆柱
  | 'lined-cylinder'          // 带线圆柱（磁盘）
  | 'curved-trapezoid'        // 曲边梯形（显示器）
  | 'divided-rectangle'       // 分割矩形
  | 'window-pane'             // 窗格（内部存储）
  | 'filled-circle'           // 实心圆（连接点）
  | 'notched-pentagon'        // 凹五边形（循环限制）
  | 'flipped-triangle'        // 倒三角
  | 'sloped-rectangle'        // 斜矩形（手动输入）
  | 'stacked-document'        // 堆叠文档
  | 'stacked-rectangle'       // 堆叠矩形
  | 'bow-tie-rectangle'       // 蝴蝶结矩形
  | 'crossed-circle'          // 交叉圆
  | 'tagged-document'         // 标签文档
  | 'tagged-rectangle'        // 标签矩形
  | 'flag'                    // 旗帜（纸带）
  | 'lined-document'          // 带线文档
  // === state 专用形状（8 种）===
  | 'state-default'           // 默认状态
  | 'state-with-desc'         // 带描述状态
  | 'state-start'             // 起始状态（小圆）
  | 'state-end'               // 结束状态（带框圆）
  | 'state-divider'           // 分隔线
  | 'state-group'             // 状态组
  | 'state-note'              // 便签
  | 'state-note-group'        // 便签组
  // === class/er 专用形状（2 种）===
  | 'class-box'               // 类图盒子
  | 'er-box'                  // ER 图盒子
  // === mindmap 专用形状（7 种）===
  | 'mindmap-default'         // 默认（无边界）
  | 'mindmap-rounded'         // 圆角矩形
  | 'mindmap-rect'            // 矩形
  | 'mindmap-circle'          // 圆形
  | 'mindmap-cloud'           // 云形
  | 'mindmap-bang'            // 爆炸形
  | 'mindmap-hexagon'         // 六边形
  // === architecture 专用形状（3 种）===
  | 'arch-service'            // 架构服务
  | 'arch-junction'           // 架构连接点
  | 'arch-group'              // 架构分组
  // === sequence 专用形状（2 种）===
  | 'seq-participant'         // 参与者
  | 'seq-actor'               // 演员
  // === 内部未文档化形状（按需扩展）===
  | 'composite'               // 复合形状
  | 'label-rect'              // 标签矩形
  | 'block-arrow'             // 块箭头
  | 'icon-square'             // 方形图标
  | 'icon-circle'             // 圆形图标
  | 'icon'                    // 图标
  | 'icon-rounded'            // 圆角图标
  | 'image-square'            // 方形图片
  | 'anchor'                  // 锚点
  | 'kanban-item'             // 看板项
  | 'requirement-box';        // 需求图盒子

// ============================================================
// 2. 边样式类型（对齐官方 flow.jison，12+ 种）
// ============================================================

/**
 * Mermaid 边样式
 * 线型（4 种）× 箭头头类型（4 种）的组合
 */
export type MermaidEdgeStyle =
  // === 单端箭头（线型 × 箭头头）===
  | 'line'              // --- 普通实线无箭头
  | 'arrow'             // --> 实线带箭头
  | 'cross'             // --x 实线带十字
  | 'circle'            // --o 实线带圆圈
  | 'thick-line'        // === 粗实线无箭头
  | 'thick-arrow'       // ==> 粗实线带箭头
  | 'thick-cross'       // ==x 粗实线带十字
  | 'thick-circle'      // ==o 粗实线带圆圈
  | 'dotted'            // -.- 点线无箭头
  | 'dotted-arrow'      // -.-> 点线带箭头
  | 'dotted-cross'      // -.x 点线带十字
  | 'dotted-circle'     // -.o 点线带圆圈
  // === 双端箭头 ===
  | 'bidirectional-arrow'   // <--> 双向箭头
  | 'bidirectional-cross'   // x--x 双向十字
  | 'bidirectional-circle'  // o--o 双向圆圈
  // === 特殊 ===
  | 'invisible';            // ~~~ 不可见线（仅布局占位）

// ============================================================
// 3. Sequence 箭头类型（对齐官方 sequenceDiagram.jison，26+ 种）
// ============================================================

/**
 * Sequence Diagram 箭头类型
 * 线型（solid/dashed）× 箭头头类型（filled/open/cross/point/async）的组合
 */
export type SequenceArrowType =
  // === 基本箭头（8 种）===
  | 'solid-arrow'           // ->> 实线实心三角
  | 'dotted-arrow'          // -->> 点线实心三角
  | 'solid-open'            // -> 实线开放
  | 'dotted-open'           // --> 点线开放
  | 'solid-cross'           // -x 实线十字
  | 'dotted-cross'          // --x 点线十字
  | 'solid-point'           // -) 实线圆点
  | 'dotted-point'          // --) 点线圆点
  // === 双向箭头（2 种）===
  | 'bidirectional-solid'   // <<->> 双向实线实心
  | 'bidirectional-dotted'  // <<-->> 双向点线实心
  // === 异步箭头实线（4 种）===
  | 'solid-top'             // -|\ 实线顶部
  | 'solid-bottom'          // -|/ 实线底部
  | 'stick-top'             // -\\ 实线顶部细线
  | 'stick-bottom'          // -/\ 实线底部细线
  // === 异步箭头点线（4 种）===
  | 'solid-top-dotted'      // --|\ 点线顶部
  | 'solid-bottom-dotted'   // --|/ 点线底部
  | 'stick-top-dotted'      // --\\ 点线顶部细线
  | 'stick-bottom-dotted'   // --/\ 点线底部细线
  // === 反向异步箭头实线（4 种）===
  | 'solid-arrow-top-reverse'    // /|- 反向顶部实心
  | 'solid-arrow-bottom-reverse' // \|- 反向底部实心
  | 'stick-arrow-top-reverse'    // /\- 反向顶部细线
  | 'stick-arrow-bottom-reverse' // \\- 反向底部细线
  // === 反向异步箭头点线（4 种）===
  | 'solid-arrow-top-reverse-dotted'    // /|-- 反向顶部实心点线
  | 'solid-arrow-bottom-reverse-dotted' // \|-- 反向底部实心点线
  | 'stick-arrow-top-reverse-dotted'    // /\-- 反向顶部细线点线
  | 'stick-arrow-bottom-reverse-dotted' // \\-- 反向底部细线点线
  // === 中心连接（3 种）===
  | 'central-connection'          // 中心连接
  | 'central-connection-reverse'  // 中心反向连接
  | 'central-connection-dual';    // 中心双向连接

// ============================================================
// 4. Sequence 块类型（alt/opt/loop 等）
// ============================================================

export type SequenceBlockType =
  | 'alt'
  | 'opt'
  | 'loop'
  | 'par'
  | 'par-over'
  | 'critical'
  | 'break'
  | 'rect'
  | 'autonumber';

// ============================================================
// 5. Class Diagram 关系类型（对齐官方 classDiagram.jison）
// ============================================================

/**
 * Class Diagram 关系类型
 */
export type ClassRelationType =
  | 'aggregation'    // o-- 空心菱形
  | 'extension'      // <|-- 空心三角箭头（继承）
  | 'composition'    // *-- 实心菱形
  | 'dependency'     // <-- 开放箭头
  | 'lollipop';      // o-- 棒棒糖（接口实现）

/** Class Diagram 线型 */
export type ClassLineType = 'line' | 'dotted';

/** Class Diagram 成员可见性 */
export type ClassVisibility = '+' | '-' | '#' | '~' | '';

/** Class Diagram 成员分类符 */
export type ClassClassifier = '*' | '$' | '';

// ============================================================
// 6. ER Diagram 基数类型（对齐官方 erDiagram.jison）
// ============================================================

/**
 * ER Diagram 基数类型
 */
export type ERCardinality =
  | 'zero-or-one'    // |o 零或一
  | 'zero-or-more'   // }o 零或多
  | 'one-or-more'    // }| 一或多
  | 'only-one'       // || 仅一
  | 'md-parent';     // u 多对多父节点

/** ER Diagram 关系类型（标识/非标识） */
export type ERIdentification = 'identifying' | 'non-identifying';

/** ER Diagram 属性键类型 */
export type ERAttributeKey = 'PK' | 'FK' | 'UK';

// ============================================================
// 7. State Diagram 状态类型（对齐官方 stateCommon.ts）
// ============================================================

/**
 * State Diagram 状态类型
 */
export type StateNodeType =
  | 'default'    // 默认状态
  | 'fork'       // Fork 状态
  | 'join'       // Join 状态
  | 'choice'     // 选择状态
  | 'divider'    // 分隔符
  | 'start'      // 起始状态
  | 'end';       // 结束状态

/** State Diagram 语句类型 */
export type StateStmtType =
  | 'state'
  | 'relation'
  | 'classDef'
  | 'styleDef'
  | 'applyClass'
  | 'direction'
  | 'root';

/** State Diagram Note 位置 */
export type StateNotePosition = 'left of' | 'right of';

// ============================================================
// 8. Mindmap 节点类型（对齐官方 mindmapDb.ts）
// ============================================================

/**
 * Mindmap 节点类型
 */
export type MindmapNodeType =
  | 'default'        // 默认（无边界）
  | 'rounded'        // (文本) 圆角矩形
  | 'rect'           // [文本] 矩形
  | 'circle'         // ((文本)) 圆形
  | 'cloud'          // (文本) 云形
  | 'bang'           // ))文本)) 爆炸形
  | 'hexagon';       // {{文本}} 六边形

// ============================================================
// 9. Architecture 类型（对齐官方 architectureTypes.ts）
// ============================================================

/** Architecture 方向 */
export type ArchitectureDirection = 'L' | 'R' | 'T' | 'B';

/** Architecture 对齐方式 */
export type ArchitectureAlignment = 'vertical' | 'horizontal' | 'bend';

// ============================================================
// 10. 通用基础类型
// ============================================================

/** 流程图方向 */
export type FlowchartDirection = 'TB' | 'TD' | 'BT' | 'RL' | 'LR';

/** 节点样式 */
export interface NodeStyle {
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  color?: string;
}

/** 边标记（与 React Flow EdgeMarker 兼容） */
export interface EdgeMarker {
  type: 'arrow' | 'arrowclosed';
  width?: number;
  height?: number;
  color?: string;
}

// ============================================================
// 11. 图表类型枚举
// ============================================================

/**
 * 12 种 Mermaid 图表类型
 * - 图结构类型（7种）：使用 GraphCanvasState，由 React Flow 渲染
 * - 数据图表类型（5种）：使用专用 CanvasState，由专用渲染器渲染
 */
export type DiagramType =
  // 图结构类型（7种）— 使用 GraphCanvasState
  | 'flowchart'
  | 'sequenceDiagram'
  | 'classDiagram'
  | 'erDiagram'
  | 'mindmap'
  | 'stateDiagram'
  | 'architecture'
  // 数据图表类型（5种）— 使用专用 CanvasState
  | 'gantt'
  | 'pie'
  | 'timeline'
  | 'quadrantChart'
  | 'xychart';

/** 图结构类型集合（7种）— 共用 GraphCanvasState */
export type GraphDiagramType =
  | 'flowchart'
  | 'sequenceDiagram'
  | 'classDiagram'
  | 'erDiagram'
  | 'mindmap'
  | 'stateDiagram'
  | 'architecture';

/** 数据图表类型集合（5种）— 各有专用 CanvasState */
export type ChartDiagramType =
  | 'gantt'
  | 'pie'
  | 'timeline'
  | 'quadrantChart'
  | 'xychart';

// ============================================================
// 12. 类型专用子类型定义
// ============================================================

/** classDiagram 类成员 */
export interface NodeMember {
  name: string;
  type?: string;
  visibility: ClassVisibility;
  isStatic: boolean;
  isAbstract: boolean;
  returnType?: string;
  isMethod: boolean;
}

/** erDiagram 实体属性 */
export interface NodeAttribute {
  name: string;
  type: string;
  keys: ERAttributeKey[];
  comment?: string;
}

/** sequenceDiagram 参与者信息 */
export interface SequenceParticipantInfo {
  id: string;
  label: string;
  participantType: 'participant' | 'actor';
}

/** sequenceDiagram 块信息（alt/opt/loop 等） */
export interface SequenceBlockInfo {
  type: SequenceBlockType;
  label?: string;
  startMessage: number;
  endMessage?: number;
}

/** sequenceDiagram 注释信息 */
export interface SequenceNoteInfo {
  participantId: string;
  position: 'left' | 'right' | 'over';
  label: string;
  messageIndex: number;
}

/** classDiagram 命名空间信息 */
export interface ClassNamespaceInfo {
  name: string;
  classIds: string[];
}

/** classDiagram 注释信息 */
export interface ClassNoteInfo {
  classId: string;
  position: 'left' | 'right' | 'top' | 'bottom';
  label: string;
}

/** architecture 分组信息 */
export interface ArchitectureGroupInfo {
  id: string;
  label: string;
  icon?: string;
  nodeIds: string[];
}

/** architecture 边方向信息 */
export interface ArchitectureEdgeInfo {
  lhsId: string;
  lhsDir: ArchitectureDirection;
  lhsInto: boolean;
  lhsGroup?: string;
  rhsId: string;
  rhsDir: ArchitectureDirection;
  rhsInto: boolean;
  rhsGroup?: string;
  title?: string;
}

/** stateDiagram 复合状态信息 */
export interface StateCompositeInfo {
  stateId: string;
  childStateIds: string[];
  direction?: FlowchartDirection;
}

/** stateDiagram Note 信息 */
export interface StateNoteInfo {
  stateId: string;
  position: StateNotePosition;
  label: string;
}

/** stateDiagram classDef 信息 */
export interface StateClassDefInfo {
  name: string;
  style: string;
}

/** mindmap 节点装饰信息 */
export interface MindmapDecorationInfo {
  nodeId: string;
  icon?: string;
  className?: string;
}

// ============================================================
// 13. 节点数据（统一类型，禁止各模块重新定义）
// ============================================================

/**
 * Mermaid 节点数据
 * 统一类型定义，所有模块引用此类型，禁止重新定义
 * 索引签名满足 React Flow Record<string, unknown> 约束
 */
export interface MermaidNodeData {
  label: string;
  shape: MermaidShapeType;
  style?: NodeStyle;
  // === 类型专用字段（可选，通过 diagramType 约束）===
  /** classDiagram: 类成员列表 */
  members?: NodeMember[];
  /** erDiagram: 实体属性列表 */
  attributes?: NodeAttribute[];
  /** stateDiagram: 特殊状态类型 */
  stateType?: StateNodeType;
  /** stateDiagram: 状态描述（带描述状态） */
  stateDescription?: string;
  /** sequenceDiagram: 参与者类型 */
  participantType?: 'participant' | 'actor';
  /** mindmap: 节点形状 */
  mindmapType?: MindmapNodeType;
  /** mindmap: 节点图标 */
  mindmapIcon?: string;
  /** mindmap: 节点 CSS 类 */
  mindmapClass?: string;
  /** architecture: 服务图标 */
  archIcon?: string;
  /** architecture: 服务图标文本 */
  archIconText?: string;
  /** architecture: 是否为 junction */
  archIsJunction?: boolean;
  /** classDiagram: 类可见性（用于命名空间内） */
  classNamespace?: string;
  /** classDiagram: 注释列表 */
  classNotes?: ClassNoteInfo[];
  /** 通用: classDef 应用的 CSS 类名列表 */
  classNames?: string[];
  /** 通用: 点击事件 URL */
  clickUrl?: string;
  /** 通用: 点击事件回调名 */
  clickCallback?: string;
  /** 通用: tooltip */
  tooltip?: string;
  [key: string]: unknown;
}

// ============================================================
// 14. 边数据（统一类型，禁止各模块重新定义）
// ============================================================

/**
 * Mermaid 边数据
 * 统一类型定义，所有模块引用此类型，禁止重新定义
 * 索引签名满足 React Flow Record<string, unknown> 约束
 */
export interface MermaidEdgeData {
  edgeStyle: MermaidEdgeStyle;
  label?: string;
  // === 类型专用字段（可选，通过 diagramType 约束）===
  /** classDiagram: 关系类型 */
  relationType?: ClassRelationType;
  /** classDiagram: 线型 */
  lineType?: ClassLineType;
  /** classDiagram: 起始端关系类型（双端关系） */
  startRelationType?: ClassRelationType;
  /** classDiagram: 结束端关系类型（双端关系） */
  endRelationType?: ClassRelationType;
  /** classDiagram: 关系标签 */
  relationLabel?: string;
  /** erDiagram: 基数 */
  cardinality?: { from: ERCardinality; to: ERCardinality };
  /** erDiagram: 关系类型（标识/非标识） */
  erIdentification?: ERIdentification;
  /** erDiagram: 角色标签 */
  erRole?: string;
  /** sequenceDiagram: 消息箭头类型 */
  messageType?: SequenceArrowType;
  /** sequenceDiagram: 消息顺序（时间轴位置） */
  sequence?: number;
  /** sequenceDiagram: 是否激活参与者 */
  activate?: boolean;
  /** stateDiagram: 转换标签 */
  transitionLabel?: string;
  /** architecture: 边方向信息 */
  archEdge?: ArchitectureEdgeInfo;
  /** 通用: classDef 应用的 CSS 类名列表 */
  classNames?: string[];
  [key: string]: unknown;
}

// ============================================================
// 15. 画布节点和边（与 React Flow 兼容）
// ============================================================

/**
 * 画布节点（与 React Flow Node 结构兼容）
 * 顶层不加索引签名，否则 NodeProps 的 Pick 会将 width/height 等视为 required
 */
export interface MermaidNode {
  id: string;
  type: MermaidShapeType;
  position: { x: number; y: number };
  data: MermaidNodeData;
  parentId?: string;
  extent?: 'parent' | [[number, number], [number, number]];
  selected?: boolean;
  dragging?: boolean;
  width?: number;
  height?: number;
  zIndex?: number;
}

/**
 * 画布边（与 React Flow Edge 结构兼容）
 */
export interface MermaidEdge {
  id: string;
  source: string;
  target: string;
  type?: string;
  data: MermaidEdgeData;
  markerStart?: EdgeMarker;
  markerEnd?: EdgeMarker;
  selected?: boolean;
  animated?: boolean;
  zIndex?: number;
}

/** 画布视口 */
export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

// ============================================================
// 16. GraphMetadata 联合类型（按 diagramType 区分有效字段）
// ============================================================

/**
 * 图结构类型元数据
 * 按 diagramType 区分有效字段，所有图结构类型共用此接口
 * 各字段都是可选的，由各图表类型的解析器/序列化器负责填充和读取
 */
export interface GraphMetadata {
  /** sequenceDiagram 专用: 参与者信息 */
  participants?: SequenceParticipantInfo[];
  /** sequenceDiagram 专用: 块信息（alt/opt/loop 等） */
  blocks?: SequenceBlockInfo[];
  /** sequenceDiagram 专用: 注释信息 */
  notes?: SequenceNoteInfo[];
  /** sequenceDiagram 专用: autonumber 状态 */
  autonumber?: boolean;
  /** classDiagram 专用: 命名空间信息 */
  namespaces?: ClassNamespaceInfo[];
  /** classDiagram 专用: classDef 定义 */
  classDefs?: StateClassDefInfo[];
  /** stateDiagram 专用: 复合状态信息 */
  composites?: StateCompositeInfo[];
  /** stateDiagram 专用: Note 信息 */
  stateNotes?: StateNoteInfo[];
  /** stateDiagram 专用: classDef 定义 */
  stateClassDefs?: StateClassDefInfo[];
  /** stateDiagram 专用: 方向 */
  stateDirection?: FlowchartDirection;
  /** architecture 专用: 分组信息 */
  groups?: ArchitectureGroupInfo[];
  /** architecture 专用: 边方向信息 */
  archEdges?: ArchitectureEdgeInfo[];
  /** mindmap 专用: 节点装饰信息 */
  mindmapDecorations?: MindmapDecorationInfo[];
  /** 通用: classDef 定义（flowchart 等） */
  flowClassDefs?: StateClassDefInfo[];
  /** 通用: title */
  title?: string;
  /** 通用: accessibility 标题 */
  accTitle?: string;
  /** 通用: accessibility 描述 */
  accDescription?: string;
  [key: string]: unknown;
}

// ============================================================
// 17. 画布状态（判别联合类型）
// ============================================================

/**
 * 图结构类型共用状态（7种图结构类型使用）
 * nodes/edges 为权威数据源，其他字段为派生或元数据
 */
export interface GraphCanvasState {
  diagramType: GraphDiagramType;
  nodes: MermaidNode[];
  edges: MermaidEdge[];
  /** flowchart 专用方向 */
  direction?: FlowchartDirection;
  /** 各类型特有元数据（按 diagramType 区分有效字段） */
  metadata?: GraphMetadata;
}

/**
 * Gantt 甘特图状态
 * 扩展 accTitle/accDescription 字段
 */
export interface GanttCanvasState {
  diagramType: 'gantt';
  title?: string;
  accTitle?: string;
  accDescription?: string;
  dateFormat?: string;
  axisFormat?: string;
  tickInterval?: string;
  todayMarker?: string;
  excludes?: string[];
  includes?: string[];
  weekday?: 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday';
  weekend?: 'friday' | 'saturday';
  inclusiveEndDates?: boolean;
  topAxis?: boolean;
  displayMode?: 'compact' | 'regular';
  sections: GanttSection[];
}

/** Gantt 任务区段 */
export interface GanttSection {
  name: string;
  tasks: GanttTask[];
}

/**
 * Gantt 任务
 * 统一定义，禁止各模块重新定义
 */
export interface GanttTask {
  id?: string;
  label: string;
  status?: 'done' | 'active' | 'crit' | 'milestone';
  startDate?: string;
  afterId?: string;
  duration?: string;
  endDate?: string;
  tags?: string[];
  dependencies?: string[];
  priority?: 'high' | 'medium' | 'low';
}

/**
 * Pie 饼图状态
 * 扩展 accTitle/accDescription 字段
 */
export interface PieCanvasState {
  diagramType: 'pie';
  title?: string;
  accTitle?: string;
  accDescription?: string;
  showData?: boolean;
  slices: PieSlice[];
}

/** Pie 饼图切片 */
export interface PieSlice {
  label: string;
  value: number;
}

/**
 * Timeline 时间线状态
 * 扩展 accTitle/accDescription 字段
 */
export interface TimelineCanvasState {
  diagramType: 'timeline';
  title?: string;
  accTitle?: string;
  accDescription?: string;
  direction?: 'LR' | 'TB';
  sections: TimelineSection[];
}

/** Timeline 区段 */
export interface TimelineSection {
  name?: string;
  periods: TimelinePeriod[];
}

/** Timeline 时间段 */
export interface TimelinePeriod {
  label: string;
  events: TimelineEvent[];
}

/** Timeline 事件 */
export interface TimelineEvent {
  label: string;
  time?: string;
}

/**
 * QuadrantChart 四象限图状态
 * 扩展 accTitle/accDescription 字段
 * 坐标归一化到 0-1 范围
 */
export interface QuadrantCanvasState {
  diagramType: 'quadrantChart';
  title?: string;
  accTitle?: string;
  accDescription?: string;
  quadrants: {
    '1': string;  // 右上象限标题
    '2': string;  // 左上象限标题
    '3': string;  // 左下象限标题
    '4': string;  // 右下象限标题
  };
  xAxis: { leftText: string; rightText: string };
  yAxis: { topText: string; bottomText: string };
  points: QuadrantPoint[];
  classDefs?: StateClassDefInfo[];
}

/** QuadrantChart 数据点（坐标归一化 0-1） */
export interface QuadrantPoint {
  label: string;
  x: number;  // 0-1
  y: number;  // 0-1
  className?: string;
  style?: NodeStyle;
}

/**
 * XYChart 坐标图状态
 * 扩展 accTitle/accDescription 字段
 */
export interface XYChartCanvasState {
  diagramType: 'xychart';
  title?: string;
  accTitle?: string;
  accDescription?: string;
  orientation?: 'horizontal' | 'vertical';
  showDataLabel?: boolean;
  plotColorPalette?: string;
  xAxis: XYAxis;
  yAxis: XYAxis;
  series: XYSeries[];
  classDefs?: StateClassDefInfo[];
}

/** XYChart 坐标轴 */
export interface XYAxis {
  type: 'band' | 'linear';  // x: band/linear, y: linear only
  title?: string;
  min?: number;
  max?: number;
  categories?: string[];  // type='band' 时
  data?: number[];        // type='linear' 时
}

/** XYChart 数据系列 */
export interface XYSeries {
  name?: string;
  type: 'line' | 'bar';
  data: number[];
  color?: string;
  className?: string;
}

/**
 * 画布状态 — 判别联合类型
 * 通过 diagramType 字段区分具体类型
 */
export type CanvasState =
  | GraphCanvasState
  | GanttCanvasState
  | PieCanvasState
  | TimelineCanvasState
  | QuadrantCanvasState
  | XYChartCanvasState;

/**
 * 图结构画布更新（部分字段）
 * 用于 updateActiveCanvas 等 API，仅支持图结构类型的部分更新
 */
export interface GraphCanvasUpdate {
  nodes?: MermaidNode[];
  edges?: MermaidEdge[];
  direction?: FlowchartDirection;
  metadata?: GraphMetadata;
}

// ============================================================
// 18. 类型守卫
// ============================================================

/** 判断图表类型是否为图结构类型 */
export function isGraphDiagramType(type: DiagramType): type is GraphDiagramType;

/** 判断图表类型是否为数据图表类型 */
export function isChartDiagramType(type: DiagramType): type is ChartDiagramType;

/** 判断画布状态是否为图结构类型 */
export function isGraphCanvasState(state: CanvasState): state is GraphCanvasState;

/** 判断画布状态是否为 Gantt 甘特图 */
export function isGanttCanvasState(state: CanvasState): state is GanttCanvasState;

/** 判断画布状态是否为 Pie 饼图 */
export function isPieCanvasState(state: CanvasState): state is PieCanvasState;

/** 判断画布状态是否为 Timeline 时间线 */
export function isTimelineCanvasState(state: CanvasState): state is TimelineCanvasState;

/** 判断画布状态是否为 QuadrantChart 四象限图 */
export function isQuadrantCanvasState(state: CanvasState): state is QuadrantCanvasState;

/** 判断画布状态是否为 XYChart 坐标图 */
export function isXYChartCanvasState(state: CanvasState): state is XYChartCanvasState;

// ============================================================
// 19. 迁移函数和工厂函数
// ============================================================

/**
 * 迁移旧版 CanvasState 到新版
 * 支持所有图表类型的迁移
 *
 * 唯一权威实现，其他模块直接调用此函数
 */
export function migrateCanvasState(state: unknown): CanvasState;

/**
 * 创建指定类型的空画布状态
 * 用于图表类型切换时初始化新类型的空白画布
 */
export function createEmptyCanvasState(diagramType: DiagramType): CanvasState;

// ============================================================
// 20. 画布内容来源和消费状态
// ============================================================

export type CanvasSource = 'user' | 'ai' | null;

export interface ConsumedState {
  consumed: boolean;
  lastConsumedAt: number | null;
  canvasSource: CanvasSource;
}

// ============================================================
// 21. 解析结果和序列化结果
// ============================================================

export interface ParseSuccessResult {
  success: true;
  canvas: CanvasState;
  errors: ParseError[];
}

export interface ParseFailureResult {
  success: false;
  canvas: CanvasState;
  errors: ParseError[];
}

export type ParseResult = ParseSuccessResult | ParseFailureResult;

export interface ParseError {
  line: number;
  column: number;
  message: string;
  severity: 'error' | 'warning';
  context?: string;
}

export interface SerializeResult {
  mermaid: string;
  errors: ParseError[];
}

// ============================================================
// 22. 多标签页视图类型
// ============================================================

export type ViewSource = 'user' | 'ai';

export interface ViewSummary {
  id: string;
  title: string | null;
  createdAt: number;
  updatedAt: number;
  sessionId: string | null;
  source: ViewSource;
  diagramType: DiagramType;
}

export interface ViewContent {
  canvas: CanvasState;
  consumed: ConsumedState;
  viewport: Viewport;
}

export interface View extends ViewSummary, ViewContent {}

export interface ActiveViewPayload {
  viewId: string;
  canvas: CanvasState;
  consumed: ConsumedState;
  viewport: Viewport;
  title: string | null;
}
```

### compile-jison.mts

```typescript
/**
 * jison 编译脚本
 * 单一职责：将 packages/serializer/jison/*.jison 编译为 JS 解析器
 *
 * 用法：pnpm compile:jison
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import jison from 'jison';

const __dirname = dirname(fileURLToPath(import.meta.url));
const JISON_DIR = join(__dirname, '../jison');
const OUTPUT_DIR = join(__dirname, '../src/parser/jison');

const JISON_FILES = [
  'flow.jison',
  'sequence.jison',
  'class.jison',
  'er.jison',
  'state.jison',
  'mindmap.jison',
  'gantt.jison',
  'timeline.jison',
  'quadrant.jison',
  'xychart.jison',
];

function compileJison(filename: string): void {
  const jisonPath = join(JISON_DIR, filename);
  const grammar = readFileSync(jisonPath, 'utf-8');
  const parser = new jison.Parser(grammar);
  const parserName = filename.replace('.jison', '');
  const outputName = `${parserName}-parser.js`;
  const outputPath = join(OUTPUT_DIR, outputName);

  // 生成 ESM 模块
  const source = parser.generate({ moduleType: 'es', moduleName: parserName });
  writeFileSync(outputPath, source);

  // 生成类型声明
  const dtsPath = join(OUTPUT_DIR, `${parserName}-parser.d.ts`);
  writeFileSync(dtsPath, `export const ${parserName}Parser: { parse(input: string): unknown };\n`);
}

mkdirSync(OUTPUT_DIR, { recursive: true });
for (const file of JISON_FILES) {
  compileJison(file);
  console.log(`✓ Compiled ${file}`);
}
```

## 评审记录

### v2 修订记录（2026-06-21）

根据子 Agent 验证报告，本次修订解决以下架构冲突：

1. **移除 Langium 集成** — 原 M0 设计使用 Langium 解析 pie 和 architecture，但 M7/M9 设计中又决定使用手写解析器，造成方案冲突。本次修订统一为手写解析器，移除所有 Langium 相关文件和依赖。
   - 删除：`packages/serializer/langium/` 目录及所有子文件
   - 删除：`packages/serializer/scripts/compile-langium.mts`
   - 删除：`packages/serializer/src/parser/langium/` 目录
   - 新增：`packages/serializer/src/parser/handwritten/` 目录
   - 影响：M7 architecture 和 M9 pie 模块直接使用手写解析器，无方案冲突

2. **完整定义核心类型** — 原 M0 类型系统不完整，导致各模块重新定义类型。
   - MermaidShapeType：从 14 种扩展到 70+ 种（对齐官方 shapes.ts）
   - MermaidEdgeStyle：从 8 种扩展到 16 种（含双端箭头和不可见线）
   - SequenceArrowType：从接口类型改为字符串字面量联合类型，扩展到 26+ 种
   - ClassRelationType：扩展到 5 种（含 lollipop）
   - ERCardinality：扩展到 5 种（含 md-parent）
   - MindmapNodeType：新增 7 种
   - StateNodeType：新增 7 种
   - ArchitectureDirection/ArchitectureAlignment：新增

3. **统一 GraphMetadata 联合类型** — 原 M0 GraphMetadata 字段不全，各模块自行扩展。
   - 新增字段：autonumber、classDefs、composites、stateNotes、stateClassDefs、stateDirection、archEdges、mindmapDecorations、flowClassDefs、title、accTitle、accDescription
   - 所有图结构类型的元数据统一存储在 GraphMetadata 中，按 diagramType 区分有效字段
   - 禁止各模块重新定义 GraphMetadata

4. **统一 MermaidNodeData/MermaidEdgeData** — 原 M0 类型字段不全，各模块自行扩展。
   - MermaidNodeData 新增字段：stateType、stateDescription、mindmapType、mindmapIcon、mindmapClass、archIcon、archIconText、archIsJunction、classNamespace、classNotes、classNames、clickUrl、clickCallback、tooltip
   - MermaidEdgeData 新增字段：lineType、startRelationType、endRelationType、relationLabel、erIdentification、erRole、activate、transitionLabel、archEdge、classNames
   - 所有模块引用 M0 类型，禁止重新定义

5. **扩展 ChartCanvasState** — 原 M0 数据图表类型缺少 accTitle/accDescription 字段。
   - GanttCanvasState 新增：accTitle、accDescription、tickInterval、todayMarker、excludes、includes、weekday、weekend、inclusiveEndDates、topAxis、displayMode
   - PieCanvasState 新增：accTitle、accDescription
   - TimelineCanvasState 新增：accTitle、accDescription、direction、sections（替代 periods）
   - QuadrantCanvasState 新增：accTitle、accDescription、classDefs，坐标改为 0-1 归一化
   - XYChartCanvasState 新增：accTitle、accDescription、orientation、showDataLabel、plotColorPalette、classDefs
   - GanttTask 新增：tags、dependencies、priority
   - TimelineSection 新增（替代 periods 顶层字段）
   - QuadrantPoint 新增：className、style
   - XYSeries 新增：color、className
   - XYAxis 类型改为 'band' | 'linear'（原 'category' 改为 'band'）

6. **完善 migrateCanvasState** — 支持所有图表类型的迁移，包括旧版数据格式转换。

### 评审结论

- [x] 文件清单已明确，模块边界无违反
- [x] 调用路径已画出，数据流转无断裂
- [x] 接口签名已定义，类型严格无 `any`
- [x] 无架构缺陷（移除 Langium 解决方案冲突，统一类型系统解决碎片化）
- [x] 设计符合「做最对的，不做最简单的」
- [x] 设计未引入 fallback 掩盖缺陷
- [x] 设计未破坏单一数据源（types.ts 为类型系统唯一权威）
- [x] 设计未保留过渡期代码
- [x] 设计与现有架构无冲突

## 关键设计决策

### 决策1：jison 文件来源
- **决策**：从官方 `mermaid-develop/packages/mermaid/src/diagrams/*/parser/*.jison` 复制到本项目 `packages/serializer/jison/`
- **理由**：用户选择"自研 jison 移植"（L0 决策1 方案A），需要本地维护 jison 文件
- **注意**：复制后需检查 jison 文件中的 `require` 语句，适配为本项目路径

### 决策2：pie 和 architecture 解析器方案
- **决策**：使用手写解析器（tokenizer + parser），不使用 Langium
- **理由**：
  1. 原 M0 设计使用 Langium，但 M7/M9 设计中又决定使用手写解析器，造成方案冲突
  2. Langium 引入大量依赖（chevrotain、langium-cli），增加构建复杂度
  3. 手写解析器对编辑功能更友好（可精确控制 token 类型和 AST 结构）
  4. pie 和 architecture 语法相对简单，手写解析器可行
- **实现**：
  - M0 提供 `handwritten/` 目录和 tokenizer 基础
  - M7 实现 architecture-tokenizer.ts 和 architecture-parser-impl.ts
  - M9 实现 pie-tokenizer.ts 和 pie-parser-impl.ts

### 决策3：类型系统扩展策略
- **决策**：完整定义所有核心类型在 types.ts 中，所有模块引用 M0 类型
- **理由**：
  1. 用户选择"保留 CanvasState 联合类型"（L0 决策5 方案A）
  2. 子 Agent 验证发现类型系统碎片化问题（S1），各模块重新定义类型
  3. 统一类型定义确保单一数据源，禁止各模块重新定义
- **影响**：M1-M12 各模块在解析时将官方 AST 映射到扩展后的 CanvasState，引用 M0 类型

### 决策4：GraphMetadata 联合类型策略
- **决策**：所有图结构类型的元数据统一存储在 GraphMetadata 中，按 diagramType 区分有效字段
- **理由**：
  1. 子 Agent 验证发现 GraphCanvasState 扩展策略不一致（S1）
  2. 统一 GraphMetadata 避免类型碎片化
  3. 各图表类型的解析器/序列化器负责填充和读取对应字段
- **实现**：GraphMetadata 包含所有图表类型的元数据字段，所有字段可选

### 决策5：删除策略
- **决策**：M0 阶段删除 serializer 层所有旧实现和旧测试，保留 editor 层旧组件（在 M1 时替换）
- **理由**：用户要求"先删除旧实现、旧测试"（用户明确要求），但 editor 层删除后画布无法渲染，需 M1 提供新实现
- **风险**：M0 完成后到 M1 完成前，项目处于"无法构建"状态，这是预期的

### 决策6：测试框架
- **决策**：保留 vitest，新增行为验证测试辅助函数
- **理由**：用户否定 TDD（L0 决策6 方案D），要求"测试能真正发现问题"
- **辅助函数**：
  - `round-trip.ts`：代码→画布→代码等价验证
  - `official-examples.ts`：加载官方示例验证

### 决策7：SequenceArrowType 类型定义
- **决策**：使用字符串字面量联合类型，不使用接口类型
- **理由**：
  1. 原 types.ts 使用 `interface SequenceArrowType { line: ...; head: ... }`，但子 Agent 验证发现定义混乱（S5）
  2. 字符串字面量联合类型更简洁，便于序列化和类型推断
  3. 对齐官方 sequenceDiagram.jison 的 LINETYPE 常量命名
- **影响**：MermaidEdgeData.messageType 类型从 SequenceArrowType 接口改为字符串字面量联合类型

### 决策8：QuadrantCanvasState 坐标归一化
- **决策**：QuadrantPoint 的 x/y 坐标归一化到 0-1 范围
- **理由**：
  1. 官方 QuadrantDB 使用 0-1 归一化坐标
  2. 原 types.ts 使用 0-100 范围，与官方不一致
  3. 归一化坐标便于渲染时按实际像素尺寸缩放
- **影响**：M11 quadrant 模块需要破坏性重构 CanvasState，migrateCanvasState 提供迁移函数

### 决策9：XYChartCanvasState 轴类型
- **决策**：XYAxis.type 改为 'band' | 'linear'，y 轴仅允许 'linear'
- **理由**：
  1. 官方 XYChartDB 使用 band/linear 类型
  2. 原 types.ts 使用 'linear' | 'category'，与官方不一致
  3. 'category' 改为 'band' 对齐官方命名
- **影响**：M12 xychart 模块需要破坏性重构 CanvasState，migrateCanvasState 提供迁移函数
