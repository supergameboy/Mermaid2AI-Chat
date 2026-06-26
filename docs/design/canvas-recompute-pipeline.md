# 画布重排分类与统一管线 设计文档

## 状态
[已执行]

## 背景

当前 `graph-canvas.tsx` 中 `applyCanvasChange` 按**操作类型**分类（structural/position/deletion/addition），导致：

1. **画布重排被滥用** — 编辑节点标签、拖拽连线、切换形状等不该重布局的操作都使用 `structural`（调用 `layoutFn` 全量重布局），破坏用户手动调整的位置
2. **绕过统一管线** — architecture/mindmap 等大量操作直接 `setNodes + setTimeout(onCanvasEdit)`，散落 20+ 处，无法统一追踪
3. **分类粒度不合理** — `position`/`deletion`/`addition` 三个分支都做同一件事（`recalculateSubgraphSizes`），却写成三种类型
4. **缺少"重算连线"能力** — 节点位置变化后，边的回路边状态（`isBackEdge`/`sourcePosition`/`targetPosition`）不会自动更新，导致边路径错误

本次重构按**计算类别**重新分类，提供可组合的重算选项，统一所有 flowchart 操作到 `applyCanvasChange` 管线。

> 范围说明：仅重构 flowchart 相关操作。architecture 和 mindmap 准备单独重构，本次保持现状。

## 当前所有触发画布重排的操作清单

### A. 当前使用 `structural`（调用 layoutFn 全量重布局）的操作

| # | 操作 | 位置 | 是否应重布局 | 原因 |
|---|------|------|------------|------|
| 1 | 拖拽连线创建新边 | `onConnect` L518 | ❌ 否 | 新增边不应重排已有节点位置 |
| 2 | 编辑节点标签 | `confirmNodeEdit` L793 | ❌ 否 | 仅节点尺寸变化，重算子图即可 |
| 3 | 代码编辑器解析 | `handleCodeChange` L850 | ✅ 是 | 结构性变更，需全量布局 |
| 4 | 属性面板更新节点属性/形状 | `handleUpdateNode` L895 | ❌ 否 | 仅节点尺寸变化，重算子图即可 |
| 5 | 创建空 subgraph | `handleCreateSubgraph` L1370 | ❌ 否 | 新增子图，重算子图即可 |
| 6 | 创建 subgraph 包含选中节点 | `handleCreateSubgraphWithSelected` L1429 | ❌ 否 | parentId 变更，重算子图+重算连线 |
| 7 | 右键菜单切换形状 | `handleSwitchShapeFromMenu` L1442 | ❌ 否 | 仅节点尺寸变化，重算子图即可 |
| 8 | 节点移入/移出子图 | `handleMoveToSubgraph` L1508 | ❌ 否 | parentId 变更，重算子图+重算连线 |
| 9 | 方向变更 | `Toolbar.onDirectionChange` L1656 | ✅ 是 | 方向变了，需全量重布局 |
| 10 | 服务端同步 needsLayout | effect L378 | ✅ 是 | 显式标记需要布局 |
| 11 | 图类型切换回 flowchart | effect L394 | ✅ 是 | 坐标系可能不同 |

### B. 当前使用 `position`/`deletion`/`addition`（仅 recalculateSubgraphSizes）的操作

| # | 操作 | 位置 | 当前类型 | 目标类型 |
|---|------|------|---------|---------|
| 12 | 拖拽节点结束 | `handleNodeDragStop` L414 | position | subgraph + edges |
| 13 | Delete 键删除 | keydown L1324 | deletion | subgraph + edges |
| 14 | 删除 subgraph | `handleDeleteSubgraph` L1552 | deletion | subgraph + edges |
| 15 | 右键菜单删除节点 | `handleDeleteNodeFromMenu` L1573 | deletion | subgraph + edges |
| 16 | 节点库添加节点 | `addNodeFromLibrary` L667 | addition | subgraph + edges |
| 17 | 拖放添加节点 | `onDrop` L703 | addition | subgraph + edges |
| 18 | 双击画布添加节点 | `onCanvasDoubleClick` L773 | addition | subgraph + edges |

### C. 完全绕过 applyCanvasChange 的 flowchart 操作（需纳入管线）

| # | 操作 | 位置 | 目标 recalculate |
|---|------|------|-----------------|
| 19 | 编辑边标签 | `confirmEdgeEdit` L796 | 无（仅 edges 变更，无需重算） |
| 20 | 属性面板更新边 | `handleUpdateEdge` L898 | 无（仅 edges 变更，无需重算） |

> architecture/mindmap 操作（21-38）本次不纳入，保持现状。

## 设计方案

### 1. 按计算类别重新定义 CanvasChangeOptions

```typescript
interface CanvasChangeOptions {
  /** 新的节点数组（已包含本次变更） */
  nodes: MermaidNode[];
  /** 新的边数组（如果边也变了；不传则使用 edgesRef.current） */
  edges?: MermaidEdge[];
  /** 计算类别（可组合，互不冲突） */
  recalculate?: {
    /** 重布局：调用 layoutFn 重新计算所有节点位置（最重，包含子图和边） */
    layout?: boolean;
    /** 重算子图：根据子节点位置重算 subgraph 尺寸和位置（仅 flowchart 生效） */
    subgraph?: boolean;
    /** 重算连线：根据节点位置重新计算边的回路边状态和自环标记（仅 flowchart 生效） */
    edges?: boolean;
  };
}
```

**执行逻辑**：
- `recalculate.layout === true` → 调用 `layoutFn`（已包含子图和边计算，其他标志忽略）
- 否则按标志独立执行：
  - `recalculate.subgraph === true` → 调用 `recalculateSubgraphSizes`
  - `recalculate.edges === true` → 调用 `recalculateEdgePaths`（新增）
- `recalculate` 全为 false/undefined → 仅 `sortNodesByParentOrder` + 通知外部

### 2. 各操作的 recalculate 归类

| 操作 | layout | subgraph | edges | 说明 |
|------|--------|----------|-------|------|
| 代码编辑器解析 | ✅ | - | - | 结构性变更 |
| 方向变更 | ✅ | - | - | 方向影响布局 |
| 图类型切换回 flowchart | ✅ | - | - | 坐标系可能不同 |
| 服务端同步 needsLayout | ✅ | - | - | 显式标记 |
| 拖拽节点结束 | ❌ | ✅ | ✅ | 位置变 → 子图+回路边 |
| 拖拽连线创建新边 | ❌ | ❌ | ✅ | 新边需计算回路边状态 |
| 节点库/拖放/双击添加节点 | ❌ | ✅ | ✅ | 新节点影响子图和回路边 |
| 编辑节点标签 | ❌ | ✅ | ❌ | 尺寸变 → 子图；位置不变 → 边不变 |
| 属性面板更新节点属性/形状 | ❌ | ✅ | ❌ | 同上 |
| 创建空 subgraph | ❌ | ✅ | ❌ | 新子图需计算尺寸 |
| 创建 subgraph 包含选中节点 | ❌ | ✅ | ✅ | parentId 变 → 子图+边 |
| 节点移入/移出子图 | ❌ | ✅ | ✅ | parentId 变 → 子图+边 |
| 右键菜单切换形状 | ❌ | ✅ | ❌ | 尺寸变 → 子图 |
| 删除节点/边/subgraph | ❌ | ✅ | ✅ | 结构变 → 子图+边 |
| 编辑边标签 | ❌ | ❌ | ❌ | 仅边数据，无需重算 |
| 属性面板更新边 | ❌ | ❌ | ❌ | 同上 |

### 3. 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/graph-canvas-helpers.ts` | 新增 | 提取 graph-canvas.tsx 中的纯函数（sortNodesByParentOrder/getSubgraphAbsolutePosition/isSubgraphNode/mapNodeTypeForFlowchart/readField/centerNodeAt/getViewportCenterFlowPosition） | packages/editor |
| `packages/editor/src/layouts/dagre-layout.ts` | 修改 | 新增 `recalculateEdgePaths` 函数（从 layoutWithDagre 提取回路边计算逻辑） | packages/editor |
| `packages/editor/src/graph-canvas.tsx` | 修改 | 重构 `applyCanvasChange` 参数为计算类别；重构所有 flowchart 操作走统一管线；引用 graph-canvas-helpers | packages/editor |

### 4. 调用路径

#### 4.1 统一管线数据流

```
用户操作（拖拽/编辑/删除等）
  ↓ 构造 CanvasChangeOptions { nodes, edges?, recalculate? }
applyCanvasChange(options)
  ↓ 1. sortNodesByParentOrder(newNodes)
  ↓ 2. 判断 recalculate.layout
  ├─ layout=true → layoutFn(newNodes, edges, direction, metadata)
  │               → 返回 { nodes, edges }（已含子图尺寸和回路边标记）
  └─ layout=false/undefined
     ├─ recalculate.subgraph=true && flowchart → recalculateSubgraphSizes(newNodes)
     └─ recalculate.edges=true && flowchart    → recalculateEdgePaths(newNodes, edges, direction)
                                                  → 返回更新了 isBackEdge/sourcePosition/targetPosition/isSelfLoop 的 edges
  ↓ 3. setNodes(newNodes) / setEdges(newEdges)
  ↓ 4. setTimeout(() => onCanvasEdit(getCanvasSnapshot()), 0)
```

#### 4.2 recalculateEdgePaths 数据流

```
recalculateEdgePaths(nodes, edges, direction)
  ↓ 1. 计算所有节点的绝对位置（累加祖先 position）
  ↓ 2. 遍历 edges：
     ├─ source === target → 标记 isSelfLoop=true
     └─ 否则：
        ├─ 根据 direction 判断是否回路边（source/target 绝对坐标比较）
        ├─ 回路边 → 计算 sourcePosition/targetPosition（calculateBackEdgePositions）
        └─ 非回路边 → 清除 isBackEdge/sourcePosition/targetPosition 标记
  ↓ 返回更新后的 edges
```

### 5. 接口签名

#### 5.1 graph-canvas-helpers.ts

```typescript
/** 按 parentId 拓扑排序节点数组，确保父节点排在子节点之前 */
export function sortNodesByParentOrder<T extends { id: string; parentId?: string | null }>(nodes: T[]): T[];

/** 计算 subgraph 节点的绝对坐标（累加所有祖先 position） */
export function getSubgraphAbsolutePosition(node: MermaidNode, allNodes: MermaidNode[]): { x: number; y: number };

/** 判断节点是否为 subgraph 类型 */
export function isSubgraphNode(node: MermaidNode): boolean;

/** 将 CanvasState 中的 subgraph 节点映射为 React Flow 'subgraph' 类型 */
export function mapNodeTypeForFlowchart(node: MermaidNode): MermaidNode;

/** 安全读取 MermaidNodeData 的扩展字段 */
export function readField<T>(data: MermaidNode['data'], key: string): T | undefined;

/** 计算新节点左上角位置，使其中心对齐给定 flow 坐标 */
export function centerNodeAt(shape: MermaidShapeType, label: string, center: { x: number; y: number }): { x: number; y: number };

/** 计算当前 viewport 中心对应的 flow 坐标 */
export function getViewportCenterFlowPosition(reactFlow: {
  getViewport: () => { x: number; y: number; zoom: number };
  screenToFlowPosition: (pos: { x: number; y: number }) => { x: number; y: number };
}): { x: number; y: number };
```

#### 5.2 dagre-layout.ts 新增

```typescript
/**
 * 根据当前节点位置重新计算边的布局相关字段
 *
 * 重新计算：
 * - isSelfLoop：source === target 的自环边标记
 * - isBackEdge：根据 direction 和节点绝对坐标判断回路边
 * - sourcePosition/targetPosition：回路边连接方向（calculateBackEdgePositions）
 *
 * 非回路边清除上述字段，避免旧标记干扰渲染
 *
 * @param nodes 当前节点数组（含 position）
 * @param edges 当前边数组
 * @param direction 布局方向
 * @returns 更新了 data 的边数组（仅变化的边会生成新对象引用）
 */
export function recalculateEdgePaths(
  nodes: MermaidNode[],
  edges: MermaidEdge[],
  direction: FlowchartDirection,
): MermaidEdge[];
```

#### 5.3 graph-canvas.tsx 重构后的 applyCanvasChange

```typescript
interface CanvasChangeOptions {
  nodes: MermaidNode[];
  edges?: MermaidEdge[];
  recalculate?: {
    layout?: boolean;
    subgraph?: boolean;
    edges?: boolean;
  };
}

const applyCanvasChange = useCallback((options: CanvasChangeOptions) => {
  let { nodes: newNodes, edges: newEdges, recalculate } = options;
  newNodes = sortNodesByParentOrder(newNodes);
  const currentEdges = newEdges ?? edgesRef.current;
  const rec = recalculate ?? {};

  if (rec.layout) {
    const layouted = layoutFn(newNodes, currentEdges, directionRef.current, metadataRef.current);
    newNodes = layouted.nodes;
    newEdges = layouted.edges;
  } else {
    if (rec.subgraph && diagramType === 'flowchart') {
      newNodes = recalculateSubgraphSizes(newNodes);
    }
    if (rec.edges && diagramType === 'flowchart') {
      newEdges = recalculateEdgePaths(newNodes, currentEdges, directionRef.current);
    }
  }

  setNodes(newNodes);
  if (newEdges !== undefined) setEdges(newEdges);
  setTimeout(() => onCanvasEdit(getCanvasSnapshot()), 0);
}, [diagramType, layoutFn, setNodes, setEdges, onCanvasEdit, getCanvasSnapshot]);
```

### 6. 重构后各操作的调用示例

```typescript
// 编辑节点标签 — 仅重算子图
const confirmNodeEdit = useCallback((nodeId: string, newLabel: string) => {
  const newNodes = nodesRef.current.map((n) =>
    n.id === nodeId ? { ...n, data: { ...n.data, label: newLabel } } : n
  );
  setEditingNodeId(null);
  applyCanvasChange({ nodes: newNodes, recalculate: { subgraph: true } });
}, [applyCanvasChange]);

// 拖拽连线创建新边 — 仅重算连线
const onConnect = useCallback((connection: Connection) => {
  // ... architecture 分支保持现状 ...
  const newEdge: MermaidEdge = { ...connection, id: `edge_${Date.now()}`, type: '...', data: { edgeStyle: 'arrow' } };
  const newEdges = addEdge(newEdge, edgesRef.current);
  applyCanvasChange({ nodes: nodesRef.current, edges: newEdges, recalculate: { edges: true } });
}, [...]);

// 编辑边标签 — 无需重算
const confirmEdgeEdit = useCallback((edgeId: string, newLabel: string) => {
  const newEdges = edgesRef.current.map((e) =>
    e.id === edgeId ? { ...e, data: { ...e.data, label: newLabel || undefined } } : e
  );
  setEditingEdgeId(null);
  applyCanvasChange({ nodes: nodesRef.current, edges: newEdges });
}, [applyCanvasChange]);

// 删除节点 — 重算子图 + 重算连线
applyCanvasChange({ nodes: newNodes, edges: nextEdges, recalculate: { subgraph: true, edges: true } });
```

## 评审记录
- 评审时间：2026-06-25
- 评审结论：待评审
