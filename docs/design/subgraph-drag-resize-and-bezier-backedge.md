# 统一画布渲染管线 + 子图自适应 + 回路边贝塞尔绕行 设计文档

## 状态
[已执行]

## 背景

当前 `graph-canvas.tsx` 存在 17+ 个独立的渲染入口，各自决定是否调用 `layoutFn`、`recalculateSubgraphSizes`、`onCanvasEdit`，导致：
1. 修一个路径的 bug 时，其他路径不会自动受益
2. 不同路径的快照构造方式不一致
3. `recalculateSubgraphSizes` 只在 3 处调用，遗漏至少 6 个场景
4. `layoutFn` 只在 2 处调用，大多数节点增删不重新布局
5. 子节点向左/上拖拽时，子图位置不更新（只更新 width/height）

同时，回路边 8 字线问题源于 `FlowchartEdgeComponent` 中 `flipPosition` 与连接点坐标不一致，属于渲染层补丁式修复。

本方案以**统一画布渲染管线**为架构核心，将结构变更、位置变更、边渲染统一收敛到单一入口，并彻底解决子图拖拽自适应和回路边 8 字线问题。

---

## 架构层面改进

### 核心原则

1. **结构变更 → layoutFn**：增删节点/边、子图操作、形状变更、方向变更、标签变更等，统一调用 `layoutFn` 重新布局
2. **位置变更 → recalculateSubgraphSizes**：拖拽节点时，仅重算子图尺寸和位置（性能考虑）
3. **边渲染 → 几何正确**：回路边根据 source/target 实际几何关系计算连接点和方向，不再做符号翻转
4. **单一入口**：所有操作通过 `applyCanvasChange` 统一应用

### 统一管线数据流

```
所有操作 → applyCanvasChange({
  nodes,
  edges?,
  changeType: 'structural' | 'position',
}) → {
  if (structural) → layoutFn(nodes, edges, direction) → 布局后节点/边
  if (position)   → recalculateSubgraphSizes(nodes) → 自适应调整后的节点
  → setNodes + setEdges
  → onCanvasEdit(getCanvasSnapshot)
}
```

---

## 根因分析

### 子图拖拽后尺寸/位置不正确

| 根因 | 说明 |
|------|------|
| `dagreSize` 成为永久下界 | `layoutWithDagre` 缓存初始 dagre 尺寸，`recalculateSubgraphSizes` 用其作为 `Math.max` 下界，阻止子图收缩 |
| 尺寸公式假设错误 | `contentWidth + padding*2` 假设子节点从内容区 `(0,0)` 排布；拖拽后子节点位置任意，导致右边/下边溢出 |
| 不更新 position | `recalculateSubgraphSizes` 只更新 width/height，子节点在左/上时只能向右/下扩展 |
| 变更检测缺失 | `handleNodeDragStop` 只检测 size 变化，position 变化不会触发 `onCanvasEdit` |
| 入口碎片化 | 子图相关操作散落在 17+ 个函数中，部分场景遗漏 `recalculateSubgraphSizes` 调用 |

### 回路边 8 字线

| 根因 | 说明 |
|------|------|
| Position 与坐标不一致 | `flipPosition` 翻转方向，但 `sourceX/sourceY/targetX/targetY` 仍是原始坐标 |
| 强制 rounded 阶梯线 | 正交折线对 Position/坐标一致性要求极高，不一致时产生反常转弯 |
| 渲染层补丁 | 在组件内运行时做符号翻转，而非在布局阶段计算几何正确的连接点 |

---

## 修复方案

### 1. 统一画布渲染管线

新增 `applyCanvasChange`，所有结构变更和位置变更统一走此入口。

```typescript
type CanvasChangeType = 'structural' | 'position';

interface CanvasChangeOptions {
  nodes: MermaidNode[];
  edges?: MermaidEdge[];
  changeType: CanvasChangeType;
}

const applyCanvasChange = useCallback((options: CanvasChangeOptions) => {
  let { nodes, edges, changeType } = options;
  const currentEdges = edges ?? edgesRef.current;

  if (changeType === 'structural') {
    const layouted = layoutFn(nodes, currentEdges, localDirection, metadataRef.current);
    nodes = layouted.nodes;
    edges = layouted.edges;
  } else if (changeType === 'position' && diagramType === 'flowchart') {
    nodes = recalculateSubgraphSizes(nodes);
  }

  setNodes(nodes);
  if (edges !== undefined) setEdges(edges);
  setTimeout(() => onCanvasEdit(getCanvasSnapshot()), 0);
}, [diagramType, layoutFn, localDirection, setNodes, setEdges, onCanvasEdit, getCanvasSnapshot]);
```

### 2. 子图拖拽自适应重算

重写 `recalculateSubgraphSizes`：

1. 自底向上遍历所有 subgraph
2. 计算直接子节点包围盒 `(minX, minY, maxX, maxY)`
3. 计算内容区偏移：
   - `offsetX = minX - SUBGRAPH_HORIZONTAL_PADDING`
   - `offsetY = minY - SUBGRAPH_TITLE_HEIGHT - SUBGRAPH_VERTICAL_PADDING`
4. 如果 `offsetX > 0` 或 `offsetY > 0`：
   - 子图 `position.x += offsetX`，`position.y += offsetY`
   - 所有直接子节点 `position.x -= offsetX`，`position.y -= offsetY`
5. 重新计算 width/height：
   - `width = maxX - minX + SUBGRAPH_HORIZONTAL_PADDING * 2`
   - `height = maxY - minY + SUBGRAPH_VERTICAL_PADDING * 2 + SUBGRAPH_TITLE_HEIGHT`
   - 与 `SUBGRAPH_MIN_WIDTH` / `SUBGRAPH_MIN_HEIGHT` 取 `Math.max`
6. 外层 subgraph 使用更新后的子图继续计算

关键决策：
- **移除 `dagreSize` 兜底**：拖拽后子图大小完全由当前子节点位置决定
- **同时更新 position 和 size**：实现真正的"自动重新计算子图的位置和大小"
- **保持视觉绝对位置不变**：通过同步调整子节点相对坐标，避免拖拽后子节点跳动

### 3. 回路边贝塞尔曲线绕行

在 `layoutWithDagre` 中保留 `isBackEdge` 标记，但**在布局阶段为回路边计算几何正确的连接点和方向**，存入 `edge.data`。

```typescript
// layoutWithDagre 中
if (isBackEdge) {
  dataUpdates.isBackEdge = true;
  dataUpdates.sourcePosition = calculateBackEdgeSourcePosition(...);
  dataUpdates.targetPosition = calculateBackEdgeTargetPosition(...);
}
```

`FlowchartEdgeComponent` 中：
- 若 `edge.data.sourcePosition` / `edge.data.targetPosition` 存在，优先使用
- 回路边使用 `getBezierPath` 生成平滑曲线，不再强制 `rounded`
- 同源/同目标偏移基于真实 Position
- **双向边与回路边不冲突**：若反向边已被布局阶段标记为回路边并指定侧面绕行方向，当前正向边保持默认方向，不再做 `flipPosition` 翻转，避免两条边形成 8 字交叉

连接点计算逻辑（参考 `floating-edge.tsx`）：
- 垂直布局（TD/TB/BT）：回路边统一从右侧水平绕行（Right/Right），即使 x 坐标相同也禁止 fallback 到 Top/Bottom
- 水平布局（LR/RL）：回路边统一从底部垂直绕行（Bottom/Bottom），即使 y 坐标相同也禁止 fallback 到 Left/Right
- 坐标精确落到对应边的中心点

---

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/graph-canvas.tsx` | 修改 | 新增 `applyCanvasChange`，改造 17+ 个操作函数统一走管线 | editor |
| `packages/editor/src/layouts/dagre-layout.ts` | 修改 | 重写 `recalculateSubgraphSizes`：移除 `dagreSize` 兜底，同时重算 subgraph position 和 size | editor |
| `packages/editor/src/layouts/dagre-layout.ts` | 修改 | `layoutWithDagre` 为回路边输出几何正确的 `sourcePosition`/`targetPosition` | editor |
| `packages/editor/src/edges/flowchart/flowchart-edge.tsx` | 修改 | 优先使用 `edge.data` 中的连接点/方向，回路边使用贝塞尔曲线 | editor |
| `packages/serializer/src/types.ts` | 修改 | `MermaidEdgeData` 新增 `sourcePosition`/`targetPosition`；删除 `dagreSize` | serializer |

## 调用路径

### 统一管线

```
用户操作（增删节点/边、子图操作、形状变更、方向变更、拖拽等）
  → applyCanvasChange({ nodes, edges?, changeType })
    → structural: layoutFn(nodes, edges, direction, metadata) → 更新 nodes/edges
    → position: recalculateSubgraphSizes(nodes) → 更新 nodes
    → setNodes(nodes)
    → setEdges(edges)
    → onCanvasEdit(getCanvasSnapshot())
```

### 子图拖拽自适应

```
用户拖拽子节点 → handleNodesChange
  → onNodeDragStop → applyCanvasChange({ nodes, changeType: 'position' })
    → recalculateSubgraphSizes(nodes)
      → 自底向上计算每个 subgraph 的包围盒
      → 调整 subgraph position 和子节点相对坐标
      → 重新计算 width/height
    → setNodes + onCanvasEdit
```

### 回路边贝塞尔绕行

```
layoutWithDagre → dagre.layout(g)
  → 检测回路边
  → 计算几何正确的 sourcePosition/targetPosition
  → 写入 edge.data

FlowchartEdgeComponent
  → 读取 edge.data.sourcePosition/targetPosition
  → 计算对应边中心点坐标
  → getBezierPath 生成平滑曲线
```

## 接口签名

### 1. `applyCanvasChange`

```typescript
// packages/editor/src/graph-canvas.tsx
type CanvasChangeType = 'structural' | 'position';

interface CanvasChangeOptions {
  nodes: MermaidNode[];
  edges?: MermaidEdge[];
  changeType: CanvasChangeType;
}

const applyCanvasChange = useCallback((options: CanvasChangeOptions) => void, [...]);
```

### 2. `recalculateSubgraphSizes`

```typescript
// packages/editor/src/layouts/dagre-layout.ts
/**
 * 根据子节点当前位置实时重算所有 subgraph 的位置和尺寸
 * - 移除 dagreSize 兜底
 * - 同时更新 subgraph position 和 width/height
 * - 同步调整直接子节点相对坐标，保持视觉绝对位置不变
 */
export function recalculateSubgraphSizes(nodes: MermaidNode[]): MermaidNode[];
```

### 3. `layoutWithDagre` 回路边增强

```typescript
// packages/editor/src/layouts/dagre-layout.ts
// 回路边 edge.data 新增字段：
interface BackEdgeData {
  isBackEdge: true;
  sourcePosition: Position;
  targetPosition: Position;
}
```

### 4. `MermaidEdgeData` 扩展

```typescript
// packages/serializer/src/types.ts
interface MermaidEdgeData {
  // ... 现有字段
  sourcePosition?: Position;
  targetPosition?: Position;
}
```

### 5. `FlowchartEdgeComponent` 连接点优先级

```typescript
// packages/editor/src/edges/flowchart/flowchart-edge.tsx
const effectiveSourcePosition = edgeData?.sourcePosition ?? sourcePosition;
const effectiveTargetPosition = edgeData?.targetPosition ?? targetPosition;
```

## 各操作函数改造

| 函数 | changeType | 说明 |
|------|------------|------|
| 方向变更回调 | structural | 方向变更需重新布局 |
| handleNodesChange（子节点拖拽） | position | 子节点位置变化需重算子图尺寸 |
| handleCreateSubgraphWithSelected | structural | 创建子图是结构变更 |
| handleMoveToSubgraph | structural | 归属变更需重新布局 |
| handleDeleteSubgraph | structural | 删除子图需重新布局 |
| handleSwitchShapeFromMenu | structural | 形状变更影响节点尺寸 |
| confirmNodeEdit | structural | 标签变更影响节点尺寸 |
| handleUpdateNode | structural | 属性变更影响节点尺寸 |
| addNodeFromLibrary | structural | 新增节点需重新布局 |
| onCanvasDoubleClick | structural | 新增节点需重新布局 |
| onConnect | structural | 新增边需重新布局 |
| handleDeleteNodeRecursive | structural | 删除节点需重新布局 |
| handleDeleteEdge | structural | 删除边需重新布局 |

## 评审记录

- 2026-06-24：基于 bug-hunter-fractal 根因分析 + 统一画布渲染管线设计生成方案
- 待用户确认后进入实现
