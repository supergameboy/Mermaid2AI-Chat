# M1 流程图全量重构设计文档

## 状态
[未执行]

## 背景

M0 基础设施已完成（detector、CodeEditor、ShapePreview、IconRegistry、right-panel 布局）。M1 对流程图进行全量重构，解决以下问题：

| 问题 # | 描述 | 根因 |
|--------|------|------|
| 5 | 流程图节点图形出现多余外框 | flowchart-node.tsx 的 div 容器有 selected box-shadow，对非矩形形状显示为矩形外框 |
| 6 | 流程图重叠连线没有躲避，且循环连线出现8字交叉 | dagre 布局无边路由、无自环处理、固定节点尺寸、ranksep/nodesep 偏小 |
| 7 | 树形结构缺少样式 | subgraph 节点无样式渲染（边框、背景、标题栏） |
| 18（流程图） | 代码序列化不应该改原来的代码，应该保持原来的代码格式 | 序列化器全量重生成，未使用 rawCode 增量序列化；跨 subgraph 边丢失；多个字段未序列化 |

### 官方参考

- 解析器：`mermaid-develop/packages/mermaid/src/diagrams/flowchart/parser/flow.jison`（16 种形状 + 3 种 stroke × 4 种箭头 + 双向箭头）
- 渲染器：`mermaid-develop/packages/mermaid/src/rendering-util/rendering-elements/shapes.ts`（50+ 形状 SVG path）
- 布局：`mermaid-develop/packages/mermaid/src/rendering-util/layout-algorithms/dagre/index.js`（dagre + 自环处理 + cluster 嵌套）
- 边渲染：`mermaid-develop/packages/mermaid/src/rendering-util/rendering-elements/edges.js`（13 种曲线 + marker 系统 + dash array）

## 文件清单

### 序列化器（全量重构）

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/serializer/flowchart/flowchart-serializer.ts` | 修改 | 全量重构：修复跨 subgraph 边丢失、title 序列化、linkStyle default、rawCode 增量序列化 | serializer |
| `packages/serializer/src/serializer/flowchart/incremental-serializer.ts` | 新增 | rawCode 增量序列化逻辑：记录代码段映射，仅修改变更段 | serializer |
| `packages/serializer/src/serializer/flowchart/edge-serializer.ts` | 修改 | 修复：序列化边 length、animate、curve（interpolate）字段 | serializer |
| `packages/serializer/src/serializer/flowchart/vertex-serializer.ts` | 修改 | 修复：labelType 引号语法、shapeData label 转义、dir 字段 | serializer |
| `packages/serializer/src/serializer/flowchart/subgraph-serializer.ts` | 修改 | 修复：跨 subgraph 边在顶层序列化、subgraph classDef 应用 | serializer |
| `packages/serializer/src/serializer/flowchart/style-serializer.ts` | 修改 | 修复：linkStyle default 序列化、classDef textStyles 不重复输出 | serializer |

### 渲染器（修复多余外框 + 曲线 + 动画）

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/nodes/flowchart/flowchart-node.tsx` | 修改 | 修复多余外框：div 保留 position:relative 但移除视觉样式，selected 样式应用到 SVG | editor |
| `packages/editor/src/nodes/flowchart/shapes/shape-component.tsx` | 修改 | selected 样式应用到 SVG 形状（stroke 而非 box-shadow） | editor |
| `packages/editor/src/nodes/flowchart/shapes/shape-boundary.ts` | 新增 | 形状边界计算纯函数：根据形状类型返回 Handle 偏移量 | editor |
| `packages/editor/src/edges/flowchart/flowchart-edge.tsx` | 修改 | 支持 13 种曲线类型、边动画、marker 颜色跟随 linkStyle | editor |
| `packages/editor/src/edges/flowchart/edge-markers.tsx` | 修改 | marker 颜色参数化，支持 linkStyle stroke 颜色 | editor |
| `packages/editor/src/nodes/flowchart/subgraph-node.tsx` | 修改 | 添加 subgraph 样式（边框、背景、标题栏），参考官方 cluster 渲染 | editor |
| `packages/editor/src/styles.css` | 修改 | 移除 .mermaid-node 的 box-shadow，调整 subgraph 样式 | editor |

### 布局（修复 8字交叉 + subgraph 布局 + 自环）

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/layouts/dagre-layout.ts` | 修改 | 修复：动态节点尺寸、subgraph compound 布局、边 minlen、自环处理、增大间距 | editor |
| `packages/editor/src/layouts/index.ts` | 修改 | 调整布局函数签名支持 metadata 参数 | editor |

### 画布编辑功能完善

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/graph-canvas.tsx` | 修改 | 集成 subgraph 创建/成员管理、边样式编辑入口、节点形状切换入口、右键菜单 | editor |
| `packages/editor/src/components/flowchart/context-menu.tsx` | 新增 | 右键菜单组件（创建 Subgraph、创建 Subgraph 包含选中节点、切换形状等） | editor |
| `packages/editor/src/components/flowchart/subgraph-editor.tsx` | 修改 | 增强：subgraph 创建 UI、成员管理（移入/移出） | editor |
| `packages/editor/src/components/flowchart/edge-style-editor.tsx` | 新增 | 边样式编辑器（箭头类型、线型、曲线类型、动画） | editor |
| `packages/editor/src/components/flowchart/shape-switcher.tsx` | 新增 | 节点形状切换器（选中节点后切换形状） | editor |
| `packages/editor/src/components/flowchart/style-editor.tsx` | 修改 | 集成到 PropertyPanel | editor |
| `packages/editor/src/components/flowchart/classdef-manager.tsx` | 修改 | 集成到 PropertyPanel | editor |
| `packages/editor/src/components/flowchart/click-editor.tsx` | 修改 | 集成到 PropertyPanel | editor |
| `packages/editor/src/components/flowchart/acc-editor.tsx` | 修改 | 集成到 PropertyPanel，增加 title 编辑 | editor |
| `packages/editor/src/components/property-panel.tsx` | 修改 | flowchart 类型集成所有编辑器（shape-switcher、edge-style-editor、style-editor、classdef-manager、click-editor、acc-editor） | editor |

### 测试

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/test/flowchart/flowchart-serializer-fix.test.ts` | 新增 | 序列化器修复验证测试（跨 subgraph 边、title、linkStyle default、rawCode） | serializer |
| `packages/serializer/test/flowchart/flowchart-round-trip-fix.test.ts` | 新增 | 往返测试（保留原始代码格式） | serializer |
| `packages/serializer/test/flowchart/incremental-serializer.test.ts` | 新增 | 增量序列化判断逻辑测试（增量 vs 结构性） | serializer |

## 调用路径

### 1. 序列化数据流（rawCode 增量序列化）

```
画布状态变更（nodes/edges/metadata）
  ↓
serializeMermaid(canvas)
  ↓
flowchartSerializer.serialize(canvas)
  ↓
判断变更类型：
  - 若 canvas.rawCode 存在 且 变更为属性级（仅 label/style/shape 等属性修改）
    → applyIncrementalChanges(canvas.rawCode, canvas)
    → 保留原始格式（注释、空行、缩进、顺序）
  - 若变更为结构级（节点/边/subgraph 增删）或无 rawCode
    → generateFullCode(canvas)
    → 按官方标准顺序全量生成
  ↓
返回 SerializeResult { mermaid, errors }
```

**增量变更精确定义**：
- 节点 label 修改 → 增量
- 节点 shape 修改 → 增量
- 节点 style 修改 → 增量
- 边 label 修改 → 增量
- 边 style 修改 → 增量
- 节点添加/删除 → 结构性（全量）
- 边添加/删除 → 结构性（全量）
- subgraph 添加/删除 → 结构性（全量）
- 图类型变更 → 结构性（全量）

**行映射机制**：
- 解析阶段：`flowchart-parser.ts` 在 `addVertex`/`addLink`/`addSubGraph` 时记录 `lineNumber` 到 `MermaidNode.data._sourceLine` / `MermaidEdge.data._sourceLine`
- 增量序列化：基于 `_sourceLine` 定位 rawCode 中对应行，替换该行内容
- 无 `_sourceLine` 的节点/边（用户新增的）→ 全量序列化

### 2. 跨 subgraph 边序列化数据流

```
serializeEdges(edges, nodes, subgraphs)
  ↓
将 edges 分为三类：
  1. 顶层边（source 和 target 都无 parentId）→ 顶层输出
  2. subgraph 内部边（source 和 target 都在同一 subgraph 内）→ subgraph 内部输出
  3. 跨 subgraph 边（source 和 target 在不同 subgraph，或一端在 subgraph 一端在顶层）→ 顶层输出
  ↓
顶层边和跨 subgraph 边在 flowchart-serializer.ts 顶层输出
subgraph 内部边在 subgraph-serializer.ts 的 subgraph 块内输出
  ↓
返回边代码行数组
```

**注意**：Mermaid 语法本身支持跨 subgraph 边，解析器会自动路由。跨 subgraph 边在顶层输出是官方标准做法。

### 3. 节点渲染数据流（修复多余外框）

```
React Flow 渲染节点
  ↓
FlowchartNodeComponent
  ↓
div 容器（保留 position:relative，移除视觉样式：无 border、无 background、无 box-shadow）
  ↓
Handle 定位：
  - position 属性使用 Position 枚举（Left/Right/Top/Bottom）
  - style 属性通过 transform 偏移 Handle 到形状边界
  - 偏移量由 getShapeBoundary(shape, width, height) 计算
  ↓
ShapeRenderer 渲染 SVG 形状
  - selected 样式应用到 SVG（stroke 而非 box-shadow）
  - SVG 形状填满 div（width:100%, height:100%）
```

### 4. 布局数据流（修复 8字交叉 + subgraph）

```
nodes/edges/direction/metadata
  ↓
layoutWithDagre(nodes, edges, direction, metadata)
  ↓
构建 graphlib.Graph（compound: true 支持 subgraph 嵌套）
  ↓
设置节点真实尺寸（通过 node.width/height 或 measured dimensions）
  ↓
subgraph 节点作为 cluster 节点注册到 dagre
  ↓
设置边 minlen（来自 edge.data.length）
  ↓
自环边特殊处理（绕节点一圈，不参与 dagre 排名）
  ↓
执行 dagre 布局（ranksep=120, nodesep=60）
  ↓
返回带位置的 nodes
```

### 5. subgraph 创建数据流

```
用户右键画布 → onContextMenu → 显示 ContextMenu
  ↓
菜单项：
  - "创建 Subgraph"（无选中节点）→ 弹出 SubgraphCreateDialog
  - "创建 Subgraph 包含选中节点"（有选中节点）→ 弹出 SubgraphCreateDialog
  ↓
输入标题 → 创建 subgraph 节点（type='subgraph', parentId=null）
  ↓
若有选中节点 → 设置选中节点的 parentId 为新 subgraph id
  ↓
onCanvasEdit 通知外部
  ↓
序列化输出 subgraph 语法
```

**与现有交互的关系**：
- `onCanvasDoubleClick`（双击空白处添加 rect 节点）保留不变
- `onContextMenu`（右键画布）新增，显示 ContextMenu
- 拖拽节点到 subgraph 上 → 自动设置 parentId（移入 subgraph）
- 拖拽节点到画布空白处 → 清除 parentId（移出 subgraph）

## 接口签名

### 1. 增量序列化器接口（新增）

```typescript
// packages/serializer/src/serializer/flowchart/incremental-serializer.ts

/**
 * 判断变更是否为属性级（增量）还是结构级（全量）
 *
 * 属性级：仅 label/shape/style 等属性修改，节点/边/subgraph 数量不变
 * 结构级：节点/边/subgraph 增删，或图类型变更
 */
export function isIncrementalChange(
  canvas: GraphCanvasState,
  previousCanvas: GraphCanvasState | undefined
): boolean;

/**
 * 基于 rawCode 应用增量变更
 *
 * 通过 _sourceLine 定位 rawCode 中对应行，替换该行内容
 * 保留原始格式（注释、空行、缩进、顺序）
 *
 * @returns 增量序列化后的代码，若无法增量则返回 null（调用方应回退到全量）
 */
export function applyIncrementalChanges(
  rawCode: string,
  canvas: GraphCanvasState,
  previousCanvas: GraphCanvasState | undefined
): string | null;
```

### 2. 序列化器接口（修改）

```typescript
// packages/serializer/src/serializer/flowchart/flowchart-serializer.ts

export const flowchartSerializer: {
  serialize(canvas: GraphCanvasState): SerializeResult;
};

// 内部函数
function serializeVertices(nodes: MermaidNode[], subgraphs: MermaidNode[]): string[];
function serializeEdges(edges: MermaidEdge[], nodes: MermaidNode[]): string[];
function serializeSubgraphs(subgraphs: MermaidNode[], nodes: MermaidNode[], edges: MermaidEdge[], depth: number): string[];
function serializeStyles(metadata: GraphMetadata): string[];
function serializeClasses(metadata: GraphMetadata): string[];
function serializeClicks(metadata: GraphMetadata): string[];
function serializeTitle(metadata: GraphMetadata): string | null;
function serializeAccTitle(metadata: GraphMetadata): string | null;
function serializeAccDescription(metadata: GraphMetadata): string | null;
```

### 3. 边序列化器接口（修改）

```typescript
// packages/serializer/src/serializer/flowchart/edge-serializer.ts

export function serializeEdge(edge: MermaidEdge, nodes: MermaidNode[]): string;

// 内部函数
function getEdgeSyntax(edge: MermaidEdge): string;
function getEdgeLabel(edge: MermaidEdge): string;
function getEdgeShapeData(edge: MermaidEdge): string | null;
```

### 4. 形状边界计算接口（新增）

```typescript
// packages/editor/src/nodes/flowchart/shapes/shape-boundary.ts

/** 形状边界信息 */
export interface ShapeBoundary {
  /** Handle 在各方向的偏移量（相对于节点左上角，单位 px） */
  handleOffsets: {
    top: { x: number; y: number };
    bottom: { x: number; y: number };
    left: { x: number; y: number };
    right: { x: number; y: number };
  };
}

/**
 * 根据形状类型和节点尺寸计算 Handle 偏移量
 *
 * 对于非矩形形状（circle/diamond/hexagon 等），Handle 需偏移到形状几何边界
 * 对于矩形形状（rect/rounded 等），Handle 在节点边缘（偏移量为 0）
 */
export function getShapeBoundary(
  shape: MermaidShapeType,
  width: number,
  height: number
): ShapeBoundary;
```

### 5. 节点渲染接口（修改）

```typescript
// packages/editor/src/nodes/flowchart/flowchart-node.tsx

export const FlowchartNodeComponent: memo(NodeProps<FlowchartFlowNode>);

// 内部变更：
// - div 保留 position:relative，移除 className="mermaid-node"（避免 box-shadow）
// - Handle 的 style 增加 transform 偏移（来自 getShapeBoundary）
// - selected 样式通过 ShapeRenderer 的 selected prop 应用到 SVG
```

### 6. 边渲染接口（修改）

```typescript
// packages/editor/src/edges/flowchart/flowchart-edge.tsx

export function FlowchartEdgeComponent(props: EdgeProps): ReactElement;

// 曲线类型联合类型（对齐官方 13 种）
export type EdgeCurveType =
  | 'basis' | 'cardinal' | 'step' | 'stepAfter' | 'stepBefore'
  | 'monotoneX' | 'monotoneY' | 'natural' | 'linear'
  | 'bumpX' | 'bumpY' | 'catmullRom' | 'rounded';

// 内部函数
function getCurveFunction(curveType: EdgeCurveType): (points: Point[]) => string;
function getEdgeAnimation(edge: MermaidEdge): string | null;
function getEdgeMarkerColor(edge: MermaidEdge, metadata: GraphMetadata): string;
```

### 7. 布局接口（修改）

```typescript
// packages/editor/src/layouts/dagre-layout.ts

export function layoutWithDagre(
  nodes: MermaidNode[],
  edges: MermaidEdge[],
  direction: FlowchartDirection,
  metadata?: GraphMetadata
): { nodes: MermaidNode[]; edges: MermaidEdge[] };

// 内部变更：
// - compound: true 支持 subgraph 嵌套
// - 动态节点尺寸（node.width/height 或默认值）
// - 边 minlen 支持（edge.data.length）
// - 自环边特殊处理（绕节点一圈）
// - ranksep=120, nodesep=60（增大间距减少交叉）
```

### 8. 画布编辑接口（新增）

```typescript
// packages/editor/src/components/flowchart/context-menu.tsx（新增）

export interface ContextMenuProps {
  /** 菜单显示位置 */
  position: { x: number; y: number };
  /** 当前选中的节点 ID 列表 */
  selectedNodeIds: string[];
  /** 创建 Subgraph（无选中节点） */
  onCreateSubgraph: () => void;
  /** 创建 Subgraph 包含选中节点 */
  onCreateSubgraphWithSelected: () => void;
  /** 关闭菜单 */
  onClose: () => void;
}

export function ContextMenu(props: ContextMenuProps): ReactElement;

// packages/editor/src/components/flowchart/edge-style-editor.tsx（新增）

export interface EdgeStyleEditorProps {
  edge: MermaidEdge;
  onChange: (updates: Partial<MermaidEdge>) => void;
}

export function EdgeStyleEditor({ edge, onChange }: EdgeStyleEditorProps): ReactElement;

// packages/editor/src/components/flowchart/shape-switcher.tsx（新增）

export interface ShapeSwitcherProps {
  currentShape: MermaidShapeType;
  onChange: (shape: MermaidShapeType) => void;
}

export function ShapeSwitcher({ currentShape, onChange }: ShapeSwitcherProps): ReactElement;

// packages/editor/src/components/flowchart/subgraph-editor.tsx（修改）

export interface SubgraphEditorProps {
  subgraph: MermaidNode;
  nodes: MermaidNode[];
  onChange: (updates: Partial<MermaidNode>) => void;
  onDelete: () => void;
  onCreateSubgraph?: (title: string, selectedNodeIds: string[]) => void;
  onMoveToSubgraph?: (nodeId: string, subgraphId: string | null) => void;
}

export function SubgraphEditor(props: SubgraphEditorProps): ReactElement;
```

## 设计决策

### 决策 1: rawCode 增量序列化策略（修订）

**方案**: 基于 _sourceLine 的行级增量序列化

- 解析阶段：`flowchart-parser.ts` 在 `addVertex`/`addLink`/`addSubGraph` 时记录 `lineNumber` 到 `MermaidNode.data._sourceLine` / `MermaidEdge.data._sourceLine`
- 序列化阶段：
  - 若 `canvas.rawCode` 存在且变更为属性级（仅 label/shape/style 修改，节点/边数量不变）→ 基于 `_sourceLine` 定位 rawCode 中对应行，替换该行内容
  - 若变更为结构级（节点/边/subgraph 增删）或无 rawCode → 全量序列化
- 画布编辑后：rawCode 保留不变，下次序列化时重新判断

**增量变更精确定义**：
- 属性级（增量）：节点 label/shape/style 修改、边 label/style 修改
- 结构级（全量）：节点/边/subgraph 增删、图类型变更

**行映射机制**：
- `_sourceLine` 在解析阶段记录，表示该节点/边在原始代码中的行号（0-based）
- 增量序列化时，通过 `_sourceLine` 定位 rawCode 的对应行，用新序列化的行替换
- 无 `_sourceLine` 的节点/边（用户新增的）→ 无法增量，回退到全量

**理由**: 用户要求"代码序列化不应该改原来的代码，应该保持原来的代码格式"。行级增量序列化是最直接的方案，通过 _sourceLine 精确定位修改行，保留其他所有内容。

### 决策 2: 多余外框修复策略（修订）

**方案**: 保留 div 容器但移除视觉样式，selected 样式应用到 SVG

- `flowchart-node.tsx` 的 div 保留 `position: relative`（React Flow Handle 定位需要）
- 移除 div 的 `className="mermaid-node"`（避免 `.mermaid-node.selected` 的 box-shadow）
- div 设置 `display: inline-block`，无 border、无 background、无 padding
- selected 样式通过 `ShapeRenderer` 的 `selected` prop 应用到 SVG（stroke 而非 box-shadow）
- Handle 通过 `style.transform` 偏移到形状边界（非矩形形状）

**Handle 偏移实现**：
- React Flow 的 `Handle` 组件 `position` 属性只接受 `Position` 枚举
- 通过 `style={{ transform: 'translate(x, y)' }}` 实现偏移
- 偏移量由 `getShapeBoundary(shape, width, height)` 计算
- 例如圆形：top Handle 的 y 偏移 = (height - height*√2/2) / 2，使 Handle 位于圆弧上

**理由**: 完全移除 div 会破坏 React Flow 的 Handle 定位和节点交互。保留 div 但移除视觉样式，既解决多余外框问题，又保持 React Flow 兼容性。

### 决策 3: 8字交叉修复策略（修订）

**方案**: 仅优化 dagre 参数，不集成 ELK

1. **增大布局间距**: `ranksep` 从 80 增大到 120，`nodesep` 从 40 增大到 60
2. **动态节点尺寸**: 使用 `node.width`/`node.height` 或 React Flow measured dimensions，而非固定 180×60
3. **自环边特殊处理**: 自环边绕节点一圈，不参与 dagre 排名
4. **边路径优化**: `getSmoothStepPath` 的 `borderRadius` 参数设为 8，减少直角交叉的视觉突兀

**不集成 ELK 的理由**:
- ELK 是异步布局（返回 Promise），与现有同步 `LayoutFn` 接口冲突
- ELK 包体积大（Java 移植），增加构建负担
- dagre 优化已能解决大部分交叉问题
- ELK 可作为后续迭代的可选增强

**理由**: 8字交叉的主要原因是固定节点尺寸和偏小的间距。优化 dagre 参数 + 动态尺寸 + 自环处理，是成本最低、风险最小的正确方案。

### 决策 4: subgraph 布局策略

**方案**: dagre compound graph + React Flow parentId

- dagre 使用 `compound: true` 的 graphlib.Graph
- subgraph 节点作为 cluster 节点，子节点通过 `parentId` 关联
- dagre 自动计算 cluster 尺寸（包含所有子节点）
- React Flow 通过 `parentId` + `extent: 'parent'` 实现层级渲染

**理由**: 官方 Mermaid 使用 dagre compound graph 支持 subgraph 嵌套，这是成熟方案。

### 决策 5: 曲线类型支持策略

**方案**: 支持 13 种曲线类型，通过 `interpolate` 字段配置

- 边的 `data.interpolate` 字段存储曲线类型（`EdgeCurveType` 联合类型）
- `flowchart-edge.tsx` 根据 `interpolate` 选择对应的 d3-curve 或 React Flow path 函数
- 默认 `basis`（与官方一致）
- `linkStyle N interpolate xxx` 语法设置曲线类型

**理由**: 官方 Mermaid 支持 13 种曲线，当前实现固定 smoothstep 是简化实现。

### 决策 6: subgraph 创建 UI 策略

**方案**: 右键菜单 + 拖拽

- 右键画布 → `onContextMenu` → 显示 `ContextMenu` 组件
- 菜单项：
  - "创建 Subgraph"（无选中节点时）→ 弹出对话框输入标题
  - "创建 Subgraph 包含选中节点"（有选中节点时）→ 弹出对话框输入标题，创建后自动将选中节点移入
- 拖拽节点到 subgraph 节点上 → 自动设置 parentId（移入 subgraph）
- 拖拽节点到画布空白处 → 清除 parentId（移出 subgraph）
- `onCanvasDoubleClick`（双击空白处添加 rect 节点）保留不变

**理由**: 参考官方 live-editor 和主流图形编辑器的 subgraph 创建交互。右键菜单与双击创建不冲突。

### 决策 7: 边样式编辑策略

**方案**: PropertyPanel 中集成 EdgeStyleEditor

- 选中边后，PropertyPanel 显示 EdgeStyleEditor
- 提供箭头类型选择（open/point/circle/cross/bidirectional）
- 提供线型选择（normal/thick/dotted/invisible）
- 提供曲线类型选择（basis/cardinal/step 等 13 种）
- 提供动画开关

**理由**: 当前边样式只能通过代码修改，UI 编辑是画布编辑功能完善的必要部分。

## 评审记录

- 评审时间：2026-06-23
- 评审结论：待用户确认
- 子 Agent 独立审查：发现 5 个阻塞问题，全部在 v2 修订中解决

### v2 审查问题修复记录

| 问题 # | 描述 | 修复方案 |
|--------|------|---------|
| 阻塞1 | ELK 异步布局与同步接口冲突 | 决策3 修订：不集成 ELK，仅优化 dagre 参数 |
| 阻塞2 | 跨 subgraph 边序列化路径不完整 | 调用路径第2节补充：跨 subgraph 边在顶层输出 |
| 阻塞3 | rawCode 增量判断逻辑缺失 | 决策1 修订：明确增量 vs 结构性定义，补充 _sourceLine 行映射机制，新增 incremental-serializer.ts |
| 阻塞4 | Handle 定位与 React Flow 兼容 | 决策2 修订：通过 style.transform 偏移 Handle，新增 shape-boundary.ts |
| 阻塞5 | 移除 div 可能破坏交互 | 决策2 修订：保留 div 但移除视觉样式，selected 应用到 SVG |
