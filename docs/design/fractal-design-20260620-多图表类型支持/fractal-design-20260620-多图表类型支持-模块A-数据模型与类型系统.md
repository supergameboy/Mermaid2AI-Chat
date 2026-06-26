# 模块A — 数据模型与类型系统

## 模块信息

- **所属批次**: 第一批
- **开始时间**: 2026-06-20 15:10:00
- **职责**: 定义所有图表类型的数据模型，重构 CanvasState 为判别联合类型
- **关键文件**: `packages/serializer/src/types.ts`

## 技术调研

### @crafter/mermaid-parser 库支持情况

| 图表类型 | 库 AST 类型 | 支持状态 | 备注 |
|----------|-------------|----------|------|
| flowchart | FlowchartAST | ✓ 完整支持 | 已实现 |
| sequence | SequenceAST | ✓ 完整支持 | participants + messages + blocks + notes |
| class | ClassAST | ✓ 完整支持 | classes + relations + namespaces |
| er | ERAST | ✓ 完整支持 | entities + relations + cardinality |
| pie | PieAST | ✓ 完整支持 | slices + title |
| gantt | GanttAST | ✓ 完整支持 | sections + tasks |
| mindmap | MindmapAST | ✓ 完整支持 | root + tree nodes |
| state | - | ✗ 缺失 AST | DiagramType 列出但无 StateAST 接口 |
| timeline | - | ✗ 不支持 | 需自定义解析器 |
| quadrantChart | - | ✗ 不支持 | 需自定义解析器 |
| xychart | - | ✗ 不支持 | 需自定义解析器 |
| architecture | - | ✗ 不支持 | 需自定义解析器 |

**结论**: 7 种类型有库支持，5 种类型（state/timeline/quadrantChart/xychart/architecture）需自定义解析器。

## L1 设计分析

### 核心设计问题

1. **图结构类型如何统一**: 7 种图结构类型（flowchart/sequence/class/er/mindmap/state/architecture）的数据结构差异较大，如何在节点/边模型中统一表达？
2. **节点数据如何扩展**: class 图的类成员、er 图的属性、sequence 的参与者类型等，如何在不破坏现有 MermaidNodeData 的前提下扩展？
3. **边数据如何扩展**: class 图的关系类型、er 图的基数、sequence 的消息类型等，如何扩展？
4. **数据图表类型如何建模**: 5 种数据图表类型（gantt/pie/timeline/quadrant/xychart）各有不同数据结构，如何设计专用模型？
5. **向后兼容**: 现有 flowchart 数据（views.json 等）如何平滑迁移到新模型？

## 三套设计方案

### 方案A：扩展式统一模型

**设计理念**: 在现有 MermaidNodeData/MermaidEdgeData 上扩展可选字段，覆盖所有图结构类型的需求。

```typescript
// 扩展 MermaidNodeData
interface MermaidNodeData {
  label: string;
  shape: MermaidShapeType;
  style?: NodeStyle;
  // 新增：图结构类型扩展字段
  members?: ClassMember[];      // class/er 图的成员/属性
  nodeKind?: string;            // 特殊节点类型（state-start/state-end/participant等）
  [key: string]: unknown;
}

// 扩展 MermaidEdgeData
interface MermaidEdgeData {
  edgeStyle: MermaidEdgeStyle;
  label?: string;
  // 新增：图结构类型扩展字段
  relationType?: string;        // class/er 图的关系类型
  cardinality?: { from: string; to: string };  // er 图的基数
  messageType?: string;         // sequence 图的消息类型
  [key: string]: unknown;
}

// CanvasState 加 diagramType
interface CanvasState {
  diagramType: DiagramType;
  nodes: MermaidNode[];
  edges: MermaidEdge[];
  direction?: FlowchartDirection;
}
```

**优势**: 改动最小，现有代码大部分可复用
**劣势**: 节点/边数据膨胀，类型安全性弱（大量可选字段），难以约束每种图表类型的合法字段

### 方案B：判别联合 + 类型专用数据（推荐）

**设计理念**: CanvasState 重构为判别联合类型，图结构类型共用 GraphCanvasState，数据图表类型各有专用 State。

```typescript
// === 图表类型枚举 ===
type DiagramType =
  // 图结构类型（7种）
  | 'flowchart' | 'sequenceDiagram' | 'classDiagram'
  | 'erDiagram' | 'mindmap' | 'stateDiagram' | 'architecture'
  // 数据图表类型（5种）
  | 'gantt' | 'pie' | 'timeline' | 'quadrantChart' | 'xychart';

// === 图结构类型共用状态 ===
interface GraphCanvasState {
  diagramType: GraphDiagramType;
  nodes: MermaidNode[];
  edges: MermaidEdge[];
  direction?: FlowchartDirection;     // flowchart 专用
  metadata?: GraphMetadata;           // 各类型特有元数据
}

// === 数据图表类型专用状态 ===
interface GanttCanvasState {
  diagramType: 'gantt';
  title?: string;
  dateFormat?: string;
  sections: GanttSection[];
}

interface PieCanvasState {
  diagramType: 'pie';
  title?: string;
  showData?: boolean;
  slices: PieSlice[];
}

interface TimelineCanvasState {
  diagramType: 'timeline';
  title?: string;
  periods: TimelinePeriod[];
}

interface QuadrantCanvasState {
  diagramType: 'quadrantChart';
  title?: string;
  quadrants: QuadrantInfo;
  points: QuadrantPoint[];
}

interface XYChartCanvasState {
  diagramType: 'xychart';
  title?: string;
  xAxis: XYAxis;
  yAxis: XYAxis;
  series: XYSeries[];
}

// === 联合类型 ===
type CanvasState =
  | GraphCanvasState
  | GanttCanvasState
  | PieCanvasState
  | TimelineCanvasState
  | QuadrantCanvasState
  | XYChartCanvasState;
```

**节点/边数据按图表类型扩展**:
```typescript
// MermaidNodeData 保持基础字段，通过 diagramType 约束可选字段
interface MermaidNodeData {
  label: string;
  shape: MermaidShapeType;
  style?: NodeStyle;
  // 类型专用字段（通过类型守卫约束）
  members?: NodeMember[];        // classDiagram: 类成员
  attributes?: NodeAttribute[];  // erDiagram: 实体属性
  nodeKind?: string;             // stateDiagram: start/end/fork/join
  [key: string]: unknown;
}

interface MermaidEdgeData {
  edgeStyle: MermaidEdgeStyle;
  label?: string;
  // 类型专用字段
  relationType?: ClassRelationType;    // classDiagram
  cardinality?: ERCardinality;         // erDiagram
  messageType?: SequenceMessageType;   // sequenceDiagram
  [key: string]: unknown;
}
```

**优势**: 类型安全，每种图表类型有明确的数据契约，易于扩展
**劣势**: 需要类型守卫函数，现有代码需适配联合类型

### 方案C：完全类型专用模型

**设计理念**: 每种图表类型都有完全独立的数据模型，不共用节点/边结构。

```typescript
interface FlowchartCanvasState { diagramType: 'flowchart'; nodes: MermaidNode[]; edges: MermaidEdge[]; direction: FlowchartDirection; }
interface SequenceCanvasState { diagramType: 'sequenceDiagram'; participants: SequenceParticipant[]; messages: SequenceMessage[]; }
interface ClassCanvasState { diagramType: 'classDiagram'; classes: ClassDefinition[]; relations: ClassRelation[]; }
// ... 每种类型完全独立
```

**优势**: 每种类型语义最准确，无冗余字段
**劣势**: 重构量最大，React Flow 需要为每种类型单独适配，代码复用率低

## 用户决策

**已确认**：
- **数据模型方案**: 方案B — 判别联合 + 类型专用数据
- **缺失解析器方案**: 方案A — 为 5 种缺失类型（state/timeline/quadrant/xychart/architecture）编写自定义解析器

## 详细数据模型定义（L2 细化）

### 现有类型复用说明

以下类型在现有代码中已定义，本次重构保持不变，直接复用：
- `ParseError` — 解析错误（types.ts 第 143-149 行）
- `SerializeResult` — 序列化结果（types.ts 第 152-155 行）
- `ErrorCollector` — 错误收集器接口（error-collector.ts）
- `MermaidShapeType` — 节点形状类型（14种，types.ts 第 7-22 行）
- `MermaidEdgeStyle` — 边样式类型（8种，types.ts 第 25-33 行）
- `FlowchartDirection` — 流程图方向（types.ts 第 36 行）
- `NodeStyle` — 节点样式（types.ts 第 39-44 行）
- `EdgeMarker` — 边标记（types.ts 第 47-52 行）
- `Viewport` — 画布视口（types.ts 第 104-108 行）
- `ConsumedState` — 消费状态（types.ts 第 121-125 行）
- `CanvasSource` — 画布内容来源（types.ts 第 118 行）
- `ViewSource` — 视图来源（types.ts 第 160 行）

### View 接口关系

```typescript
// View = ViewSummary & ViewContent（现有定义，types.ts 第 189 行）
// 重构后 ViewSummary 和 ViewContent 各增加 diagramType/canvas 联合类型
// View 通过交叉类型自动获得所有字段
export interface View extends ViewSummary, ViewContent {}
```

### DiagramType 类型定义

```typescript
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

// 图结构类型集合
export type GraphDiagramType = 
  | 'flowchart' | 'sequenceDiagram' | 'classDiagram'
  | 'erDiagram' | 'mindmap' | 'stateDiagram' | 'architecture';

// 数据图表类型集合
export type ChartDiagramType =
  | 'gantt' | 'pie' | 'timeline' | 'quadrantChart' | 'xychart';
```

### 图结构类型共用状态

```typescript
export interface GraphCanvasState {
  diagramType: GraphDiagramType;
  nodes: MermaidNode[];
  edges: MermaidEdge[];
  direction?: FlowchartDirection;     // flowchart 专用
  metadata?: GraphMetadata;           // 各类型特有元数据
}

// 图结构类型元数据（按 diagramType 区分有效字段）
export interface GraphMetadata {
  // sequenceDiagram 专用
  participants?: SequenceParticipantInfo[];
  blocks?: SequenceBlockInfo[];
  notes?: SequenceNoteInfo[];
  // classDiagram 专用
  namespaces?: ClassNamespaceInfo[];
  // erDiagram 专用
  // (er 属性在 node.data.attributes 中)
  // stateDiagram 专用
  // (特殊状态在 node.data.nodeKind 中)
  // mindmap 专用
  // (树结构通过 node.parentId 表达)
  // architecture 专用
  groups?: ArchitectureGroupInfo[];
  [key: string]: unknown;
}
```

### 节点/边数据扩展

```typescript
// 节点数据扩展（保持向后兼容）
export interface MermaidNodeData {
  label: string;
  shape: MermaidShapeType;
  style?: NodeStyle;
  // === 类型专用字段（可选，通过 diagramType 约束）===
  /** classDiagram: 类成员列表 */
  members?: NodeMember[];
  /** erDiagram: 实体属性列表 */
  attributes?: NodeAttribute[];
  /** stateDiagram: 特殊状态类型 (start/end/fork/join/choice) */
  nodeKind?: string;
  /** sequenceDiagram: 参与者类型 (participant/actor) */
  participantType?: 'participant' | 'actor';
  /** mindmap: 节点形状 (default/rounded/circle/bang/cloud/hexagon) */
  mindmapShape?: string;
  [key: string]: unknown;
}

// 边数据扩展（保持向后兼容）
export interface MermaidEdgeData {
  edgeStyle: MermaidEdgeStyle;
  label?: string;
  // === 类型专用字段（可选，通过 diagramType 约束）===
  /** classDiagram: 关系类型 */
  relationType?: ClassRelationType;
  /** erDiagram: 基数 */
  cardinality?: { from: ERCardinality; to: ERCardinality };
  /** sequenceDiagram: 消息箭头类型 */
  messageType?: SequenceArrowType;
  /** sequenceDiagram: 消息顺序（时间轴位置） */
  sequence?: number;
  [key: string]: unknown;
}

// 类型定义
export type ClassRelationType = 
  | 'inheritance' | 'composition' | 'aggregation' 
  | 'association' | 'dependency' | 'realization';

export type ERCardinality = 'one' | 'zero-one' | 'many' | 'zero-many';

export type SequenceArrowType = {
  line: 'solid' | 'dashed';
  head: 'filled' | 'open' | 'cross' | 'async';
};

export interface NodeMember {
  name: string;
  type?: string;
  visibility: '+' | '-' | '#' | '~' | '';
  isStatic: boolean;
  isAbstract: boolean;
  returnType?: string;
  isMethod: boolean;
}

export interface NodeAttribute {
  name: string;
  type: string;
  keys: string[];
  comment?: string;
}
```

### 数据图表类型专用状态

```typescript
// === Gantt 甘特图 ===
export interface GanttCanvasState {
  diagramType: 'gantt';
  title?: string;
  dateFormat?: string;
  axisFormat?: string;
  sections: GanttSection[];
}

export interface GanttSection {
  name: string;
  tasks: GanttTask[];
}

export interface GanttTask {
  id?: string;
  label: string;
  status?: 'done' | 'active' | 'crit' | 'milestone';
  startDate?: string;
  afterId?: string;
  duration?: string;
  endDate?: string;
}

// === Pie 饼图 ===
export interface PieCanvasState {
  diagramType: 'pie';
  title?: string;
  showData?: boolean;
  slices: PieSlice[];
}

export interface PieSlice {
  label: string;
  value: number;
}

// === Timeline 时间线 ===
export interface TimelineCanvasState {
  diagramType: 'timeline';
  title?: string;
  periods: TimelinePeriod[];
}

export interface TimelinePeriod {
  label: string;        // 时间段标题
  events: TimelineEvent[];
}

export interface TimelineEvent {
  label: string;        // 事件描述
  time?: string;        // 时间点（可选）
}

// === QuadrantChart 四象限图 ===
export interface QuadrantCanvasState {
  diagramType: 'quadrantChart';
  title?: string;
  quadrants: {
    '1': string;  // 右上象限标题
    '2': string;  // 左上象限标题
    '3': string;  // 左下象限标题
    '4': string;  // 右下象限标题
  };
  xAxis: { label: string; min: number; max: number };
  yAxis: { label: string; min: number; max: number };
  points: QuadrantPoint[];
}

export interface QuadrantPoint {
  label: string;
  x: number;  // 0-100
  y: number;  // 0-100
}

// === XYChart 坐标图 ===
export interface XYChartCanvasState {
  diagramType: 'xychart';
  title?: string;
  xAxis: XYAxis;
  yAxis: XYAxis;
  series: XYSeries[];
}

export interface XYAxis {
  label?: string;
  min?: number;
  max?: number;
  type?: 'linear' | 'category';
  categories?: string[];  // type='category' 时
}

export interface XYSeries {
  name: string;
  type: 'line' | 'bar';
  data: number[];
}
```

### 联合类型与类型守卫

```typescript
export type CanvasState =
  | GraphCanvasState
  | GanttCanvasState
  | PieCanvasState
  | TimelineCanvasState
  | QuadrantCanvasState
  | XYChartCanvasState;

// === 类型守卫 ===
export function isGraphCanvasState(state: CanvasState): state is GraphCanvasState {
  return isGraphDiagramType(state.diagramType);
}

export function isGanttCanvasState(state: CanvasState): state is GanttCanvasState {
  return state.diagramType === 'gantt';
}

export function isPieCanvasState(state: CanvasState): state is PieCanvasState {
  return state.diagramType === 'pie';
}

export function isTimelineCanvasState(state: CanvasState): state is TimelineCanvasState {
  return state.diagramType === 'timeline';
}

export function isQuadrantCanvasState(state: CanvasState): state is QuadrantCanvasState {
  return state.diagramType === 'quadrantChart';
}

export function isXYChartCanvasState(state: CanvasState): state is XYChartCanvasState {
  return state.diagramType === 'xychart';
}

// 图结构类型守卫
export function isGraphDiagramType(type: DiagramType): type is GraphDiagramType {
  return ['flowchart', 'sequenceDiagram', 'classDiagram', 'erDiagram', 'mindmap', 'stateDiagram', 'architecture'].includes(type);
}

// 数据图表类型守卫
export function isChartDiagramType(type: DiagramType): type is ChartDiagramType {
  return ['gantt', 'pie', 'timeline', 'quadrantChart', 'xychart'].includes(type);
}
```

### View 扩展

```typescript
export interface ViewSummary {
  id: string;
  title: string | null;
  createdAt: number;
  updatedAt: number;
  sessionId: string | null;
  source: ViewSource;
  diagramType: DiagramType;  // 新增：视图绑定的图表类型
}

export interface ViewContent {
  canvas: CanvasState;       // 类型从具体变为联合类型
  consumed: ConsumedState;
  viewport: Viewport;
}

export interface ActiveViewPayload {
  viewId: string;
  canvas: CanvasState;       // 联合类型，diagramType 从 canvas.diagramType 获取
  consumed: ConsumedState;
  viewport: Viewport;
  title: string | null;
}
```

### 向后兼容迁移

```typescript
/**
 * 迁移旧版 CanvasState（无 diagramType 字段）到新版
 * 旧版数据默认为 flowchart
 */
export function migrateCanvasState(state: unknown): CanvasState {
  if (!state || typeof state !== 'object') {
    return { diagramType: 'flowchart', nodes: [], edges: [], direction: 'TD' };
  }
  const obj = state as Record<string, unknown>;
  if (!('diagramType' in obj)) {
    // 旧版 flowchart 数据，补全 diagramType
    return {
      diagramType: 'flowchart',
      nodes: (obj.nodes as MermaidNode[]) ?? [],
      edges: (obj.edges as MermaidEdge[]) ?? [],
      direction: (obj.direction as FlowchartDirection) ?? 'TD',
    };
  }
  return obj as CanvasState;
}
```

## L2 子功能划分（待方案确认后细化）

1. **DiagramType 类型定义**: 12 种图表类型枚举
2. **GraphCanvasState 定义**: 图结构类型共用状态
3. **数据图表 State 定义**: 5 种数据图表专用状态
4. **节点/边数据扩展**: MermaidNodeData/MermaidEdgeData 类型专用字段
5. **类型守卫函数**: isGraphCanvasState, isGanttCanvasState 等
6. **View/ViewContent 扩展**: 增加 diagramType 字段
7. **向后兼容迁移**: 现有 flowchart 数据自动迁移

## 数据流转设计

### 代码 → 画布（解析）

```
Mermaid 代码 → detectDiagramType() → DiagramType
→ 根据 DiagramType 选择对应 Parser
→ Parser 返回对应 CanvasState 子类型
→ 画布根据 diagramType 选择对应渲染器
```

### 画布 → 代码（序列化）

```
用户编辑画布 → 更新 CanvasState（保持 diagramType 不变）
→ 根据 diagramType 选择对应 Serializer
→ Serializer 输出 Mermaid 代码
```

### WebSocket 同步

```
客户端编辑 → canvas_update 消息（包含 diagramType）
→ 服务端 Store 更新（按 diagramType 存储）
→ 广播给其他客户端（包含 diagramType）
→ 其他客户端根据 diagramType 选择渲染器
```

## 向后兼容设计

### 现有数据迁移

现有 `views.json` 和 `views/{viewId}.json` 中的 CanvasState 没有 `diagramType` 字段。

**迁移策略**: 读取时如果缺少 `diagramType`，自动补全为 `'flowchart'`。实现见上方 `migrateCanvasState` 函数（唯一权威实现，不再重复定义）。

### View 扩展

ViewSummary/ViewContent/ActiveViewPayload 的 diagramType 扩展定义见上方"View 扩展"章节，此处不再重复。

## 总结检验

- [ ] DiagramType 覆盖所有 12 种图表类型
- [ ] CanvasState 联合类型完整
- [ ] 节点/边数据可表达所有图结构类型
- [ ] 数据图表类型有专用模型
- [ ] 类型守卫函数完整
- [ ] 向后兼容迁移方案明确
- [ ] View 扩展包含 diagramType
