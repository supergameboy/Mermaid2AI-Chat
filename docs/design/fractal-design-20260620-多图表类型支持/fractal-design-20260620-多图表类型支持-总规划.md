# 分形设计 — 多图表类型支持

## 任务信息

- **开始时间**: 2026-06-20 15:05:15 (Asia/Shanghai)
- **项目名称**: Mermaid2AIChat 多图表类型支持
- **设计目标**: 在现有 flowchart 流程图基础上，扩展支持其余 11 种 Mermaid 图表类型（共 12 种），并移除导出按钮

## 用户原始需求

> 当前只有 flowchart 流程图，还需要 sequenceDiagram 时序图、classDiagram 类图、gantt 甘特图、pie 饼图、erDiagram ER图、mindmap 思维导图、stateDiagram 状态图、timeline 时间线、quadrantChart 四象限图，以及不常用的 xychart、architecture 架构图。清除导出按钮。

## 需求翻译（产品经理视角）

### 核心诉求
1. **多图表类型支持**: 从单一 flowchart 扩展到 11 种图表类型，覆盖 Mermaid 主流图表
2. **移除导出按钮**: 工具栏的"导出"按钮不再需要（产品定位是 AI 协作编辑，非导出工具）

### 隐藏需求识别
1. **保持反向编辑能力**: 所有图表类型都必须支持"代码→画布→代码"双向同步
2. **AI 协作兼容**: AI 生成的任何图表类型代码都能被正确解析和可视化
3. **统一编辑体验**: 不同图表类型在画布上的编辑体验应保持一致（拖拽、双击、属性面板）
4. **多标签页兼容**: 现有的多标签页机制需要支持不同标签页使用不同图表类型

### 图表类型分类（按数据结构特征）

> **说明**: 下表按"视觉结构"分类（用于布局算法选择）。L0 决策1按"数据模型"分类（用于 CanvasState 选择）：图结构类型(7种)使用 GraphCanvasState，数据图表类型(5种)使用专用 State。两者维度不同，sequenceDiagram 视觉上是时序结构，但数据模型上归入 GraphCanvasState。

| 分类 | 图表类型 | 数据结构特征 | React Flow 适配性 |
|------|----------|-------------|------------------|
| **图结构** | flowchart, classDiagram, erDiagram, stateDiagram, architecture | 节点 + 边 + 关系 | ★★★ 完美适配 |
| **树结构** | mindmap | 层级节点 + 父子关系 | ★★★ 适配（dagre 树布局） |
| **时序结构** | sequenceDiagram | 参与者 + 消息流（时间轴） | ★★ 需定制（参与者列 + 消息行），数据模型归入 GraphCanvasState |
| **时间结构** | gantt, timeline | 任务/事件 + 时间轴 | ★★ 需定制（时间轴布局），数据模型用专用 State |
| **数据结构** | pie, quadrantChart, xychart | 数据点 + 图表区域 | ★ 需专门渲染（非节点/边模型），数据模型用专用 State |

## L0 决策记录表

| 序号 | 时间戳 | 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|------|--------|--------|-------|-------|-------|----------|----------|
| 1 | 15:05:15 | 数据模型架构 | 统一节点/边模型 | 混合模型 | 类型专用模型 | **方案B** | 图结构用节点/边，数据图表用专用模型，最准确 |
| 2 | 15:05:15 | 渲染策略 | 专用渲染器+可视化编辑 | 仅渲染不可视化编辑 | 部分可视化编辑 | **方案A** | 5种数据图表用专用渲染器，支持可视化编辑，体验最好 |
| 3 | 15:05:15 | 实施范围优先级 | 分两批实施 | 全部一次实施 | 按常用度分批 | **方案A** | 第一批图结构7种，第二批数据图表5种，每批验证 |
| 4 | 15:05:15 | 图表类型切换 | 视图绑定类型 | 工具栏下拉切换 | 两者结合 | **方案A** | 每个视图绑定一种类型，避免切换导致数据丢失 |

## L0 决策详情

### 决策1：数据模型架构 — 方案B 混合模型

**设计理念**: 
- 图结构类型(7种): flowchart, sequenceDiagram, classDiagram, erDiagram, mindmap, stateDiagram, architecture → 使用节点/边模型
- 数据图表类型(5种): gantt, pie, timeline, quadrantChart, xychart → 使用专用数据模型
- `CanvasState` 重构为判别联合类型（discriminated union），通过 `diagramType` 字段区分

**数据模型结构**:
```typescript
type DiagramType = 
  | 'flowchart' | 'sequenceDiagram' | 'classDiagram' 
  | 'erDiagram' | 'mindmap' | 'stateDiagram' | 'architecture'
  | 'gantt' | 'pie' | 'timeline' | 'quadrantChart' | 'xychart';

// 图结构状态（7种图表共用）
interface GraphCanvasState {
  diagramType: DiagramType;
  nodes: MermaidNode[];
  edges: MermaidEdge[];
  direction?: FlowchartDirection;  // flowchart 专用
  layout?: LayoutConfig;           // 其他图类型的布局配置
}

// 数据图表状态（5种图表各自专用）
interface GanttCanvasState { diagramType: 'gantt'; tasks: GanttTask[]; ... }
interface PieCanvasState { diagramType: 'pie'; slices: PieSlice[]; ... }
// ...

type CanvasState = GraphCanvasState | GanttCanvasState | PieCanvasState | ...;
```

### 决策2：渲染策略 — 方案A 专用渲染器+可视化编辑

**设计理念**:
- 图结构类型: React Flow + 自定义节点/边组件（每种图表类型有专属节点组件）
- 数据图表类型: 专用 SVG/HTML 渲染器，支持可视化编辑
  - gantt: 任务条可拖拽、可调整时间范围
  - pie: 扇形可点击编辑、可调整百分比
  - timeline: 事件可拖拽、可调整时间区间
  - quadrantChart: 数据点可拖拽到不同象限
  - xychart: 数据点可拖拽调整数值

### 决策3：实施优先级 — 方案A 分两批实施

**第一批（图结构7种）**:
1. flowchart（已有，需重构适配新架构）
2. sequenceDiagram
3. classDiagram
4. erDiagram
5. mindmap
6. stateDiagram
7. architecture

**第二批（数据图表5种）**:
1. gantt
2. pie
3. timeline
4. quadrantChart
5. xychart

### 决策4：图表类型切换 — 方案A 视图绑定类型

**设计理念**:
- 每个 View 在创建时绑定一个 `diagramType`，创建后不可更改
- 工具栏显示当前图表类型（只读标识）
- 切换图表类型需要新建视图
- MCP `create_view` 工具增加 `diagramType` 参数
- AI 生成代码时根据代码内容自动识别图表类型

## 模块划分方案（已确认）

> **模块边界说明**: 模块B/C/D 的设计文档包含全量 12 种图表类型的文件清单，目的是展示完整架构。**第一批仅实施图结构 7 种类型相关的解析器/序列化器/渲染器**，数据图表 5 种类型的解析器/序列化器/渲染器属于第二批（模块G/H）。实施时按批次裁剪文件范围。

| 模块 | 职责 | 关键文件 | 批次 |
|------|------|----------|------|
| **模块A** | 数据模型与类型系统 | `packages/serializer/src/types.ts` | 第一批 |
| **模块B** | 解析器架构（多类型解析） | `packages/serializer/src/parser/` | 第一批（7种）+ 第二批（5种） |
| **模块C** | 序列化器架构（多类型序列化） | `packages/serializer/src/serializer/` | 第一批（7种）+ 第二批（5种） |
| **模块D** | 画布渲染与布局 | `packages/editor/src/canvas.tsx`, `nodes/`, `edges/` | 第一批（7种）+ 第二批（5种） |
| **模块E** | UI 适配（工具栏/节点库/属性面板） | `packages/editor/src/components/` | 第一批 |
| **模块F** | 状态管理与协议扩展 | `packages/server/src/store.ts`, WebSocket | 第一批 |
| **模块G** | 数据图表专用渲染器 | `packages/editor/src/specialized/` | 第二批 |
| **模块H** | 数据图表解析/序列化 | `packages/serializer/src/specialized/` | 第二批 |

## 设计总览

### 第一批模块（图结构7种）— 设计完成

| 模块 | 文档 | 状态 | 核心设计 |
|------|------|------|----------|
| 模块A | [数据模型与类型系统](fractal-design-20260620-多图表类型支持-模块A-数据模型与类型系统.md) | ✓ 已设计 | CanvasState 判别联合 + 12种 DiagramType |
| 模块B | [解析器架构](fractal-design-20260620-多图表类型支持-模块B-解析器架构.md) | ✓ 已设计 | 策略模式 + ParserRegistry + 12个解析器 |
| 模块C | [序列化器架构](fractal-design-20260620-多图表类型支持-模块C-序列化器架构.md) | ✓ 已设计 | 策略模式 + SerializerRegistry + 12个序列化器 |
| 模块D | [画布渲染与布局](fractal-design-20260620-多图表类型支持-模块D-画布渲染与布局.md) | ✓ 已设计 | 渲染器分发 + 类型专用节点/边组件 + 专用渲染器 |
| 模块E | [UI适配](fractal-design-20260620-多图表类型支持-模块E-UI适配.md) | ✓ 已设计 | 移除导出按钮 + diagramType 动态渲染 |
| 模块F | [状态管理与协议扩展](fractal-design-20260620-多图表类型支持-模块F-状态管理与协议扩展.md) | ✓ 已设计 | View绑定diagramType + WebSocket/MCP扩展 |

### 第二批模块（数据图表5种）— 待第一批完成后设计

| 模块 | 职责 | 状态 |
|------|------|------|
| 模块G | 数据图表专用渲染器（gantt/pie/timeline/quadrant/xychart） | 待设计 |
| 模块H | 数据图表解析/序列化（自定义解析器） | 待设计 |

### 架构关键决策汇总

1. **数据模型**: CanvasState 重构为判别联合类型，图结构类型共用 GraphCanvasState，数据图表类型各有专用 State
2. **解析器**: 策略模式 + 注册表，7种库支持 + 5种自定义解析器
3. **序列化器**: 策略模式 + 注册表，12种序列化器
4. **渲染**: 图结构用 React Flow（类型专用节点/边），数据图表用专用 SVG/HTML 渲染器
5. **UI**: 工具栏移除导出按钮，按 diagramType 动态显示控件
6. **状态管理**: View 绑定 diagramType（创建后不可更改），WebSocket/MCP 扩展
7. **向后兼容**: 旧数据自动迁移（默认 flowchart），detectDiagramType 自动检测类型

### 文件影响范围

| 包 | 影响文件 | 变更类型 |
|----|----------|----------|
| `packages/serializer` | types.ts, parser/*, serializer/*, index.ts | 重构 |
| `packages/editor` | canvas.tsx, components/*, nodes/*, edges/*, layouts/* | 重构 + 新增 |
| `packages/server` | store.ts, ws-server.ts, persistence.ts, tools/* | 扩展 |
| `packages/web-editor` | store.ts, App.tsx | 扩展 |
| `packages/vscode-extension` | panel-manager.ts | 扩展 |

### 实施路径

```
第一批（图结构7种）:
  模块A（数据模型）→ 模块B（解析器）→ 模块C（序列化器）
  → 模块D（画布渲染）→ 模块E（UI适配）→ 模块F（状态管理）
  → 验证 → 第一批完成

第二批（数据图表5种）:
  模块G（专用渲染器）→ 模块H（解析/序列化）
  → 验证 → 第二批完成
```

## 现有架构分析

### 当前数据模型（仅支持 flowchart）

```typescript
// CanvasState 是 flowchart 专用
interface CanvasState {
  nodes: MermaidNode[];      // 14种形状
  edges: MermaidEdge[];      // 8种样式
  direction: FlowchartDirection;  // TB/TD/BT/RL/LR
}
```

### 当前解析器（仅支持 flowchart）

```typescript
// parser.ts 第 68 行：非 flowchart 直接返回失败
if (!isFlowchartAST(result.ast)) {
  errors.addError(0, 0, '解析结果不是 flowchart 类型');
  return { success: false, ... };
}
```

### 当前序列化器（硬编码 flowchart）

```typescript
// serializer.ts 第 16 行：硬编码 flowchart
lines.push(`flowchart ${canvas.direction}`);
```

### 当前画布（flowchart 专用 UI）

- 工具栏：方向选择（TB/TD/BT/RL/LR）+ 连线模式 + 导出按钮
- 节点库：14 种 flowchart 形状
- 属性面板：节点形状/样式 + 边样式
- 画布：dagre 布局（专为 flowchart 设计）

### 架构缺陷

1. **数据模型耦合**: `CanvasState` 与 flowchart 强绑定，无法表达其他图表类型
2. **解析器单一**: 只识别 flowchart AST，其他类型直接失败
3. **序列化器硬编码**: 输出固定 `flowchart` 前缀
4. **UI 固化**: 工具栏/节点库/属性面板均为 flowchart 专用
5. **布局算法单一**: dagre 仅适合 flowchart，不适合时序/时间轴/数据图表
