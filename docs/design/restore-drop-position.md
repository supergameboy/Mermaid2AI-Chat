# 恢复拖拽/双击节点自由位置设计文档

## 状态

[有冲突]

> 本文档中 `position.x -= 70; position.y -= 25;` 的硬编码偏移已被 [可复用节点库设计文档](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/reusable-node-library.md) 的 `centerNodeAt` 函数取代，使用 `computeNodeSize` 动态计算节点尺寸实现精确居中。

## 背景

在 [统一画布渲染管线设计文档](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/unified-canvas-rendering-pipeline.md) 中，`onDrop`（从节点库拖拽节点到画布）和 `onCanvasDoubleClick`（双击画布空白处创建节点）被归类为 `changeType: 'structural'`，意图是"新增节点需重新布局"。

实现后发现：
1. `structural` 会调用 `layoutWithDagre` 对全图重新布局，完全覆盖用户通过拖拽/双击指定的位置。
2. 用户拖拽节点到画布特定区域时，节点最终出现在 dagre 计算的固定位置，导致"自由放置"特性丢失。
3. `addNodeFromLibrary`（点击节点库按钮）与 `onDrop`/`onCanvasDoubleClick` 有本质区别：前者没有用户指定位置，需要自动布局；后者有明确的用户输入位置，应被保留。

## 设计目标

1. **拖拽创建节点**：保留鼠标拖放位置，不触发全图 dagre 重布局。
2. **双击创建节点**：保留鼠标双击位置，不触发全图 dagre 重布局。
3. **按钮添加节点**：保持现有行为，走 `structural` 自动布局。
4. **统一入口**：仍通过 `applyCanvasChange` 入口处理，新增 `addition` 变更类型。
5. **子图一致性**：flowchart 下新增节点后仍调用 `recalculateSubgraphSizes`，确保子图尺寸/位置正确。

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/graph-canvas.tsx` | 修改 | 扩展 `CanvasChangeType`，`applyCanvasChange` 支持 `addition`，`onDrop`/`onCanvasDoubleClick` 改用 `addition` | editor |
| `docs/design/unified-canvas-rendering-pipeline.md` | 修改 | 状态改为 `[有冲突]`，补充本设计文档链接 | design |

## 调用路径

### 当前（有缺陷）

```
用户拖拽节点到画布
  → onDrop
    → screenToFlowPosition 计算位置
    → applyCanvasChange({ nodes: [newNode, ...], changeType: 'structural' })
      → layoutWithDagre(nodes, edges, direction)
        → 覆盖所有节点位置
      → setNodes(layoutedNodes)
      → onCanvasEdit(getCanvasSnapshot())
```

### 目标

```
用户拖拽节点到画布
  → onDrop
    → screenToFlowPosition 计算位置
    → applyCanvasChange({ nodes: [newNode, ...], changeType: 'addition' })
      → 直接保留所有节点位置
      → if (flowchart) recalculateSubgraphSizes(nodes)
      → setNodes(nodes)
      → onCanvasEdit(getCanvasSnapshot())
```

`onCanvasDoubleClick` 与 `onDrop` 路径一致。

`addNodeFromLibrary` 保持：

```
点击节点库按钮
  → addNodeFromLibrary
    → applyCanvasChange({ nodes: [newNode, ...], changeType: 'structural' })
      → layoutWithDagre 自动布局
```

## 接口签名

### 1. `CanvasChangeType` 扩展

```typescript
type CanvasChangeType = 'structural' | 'position' | 'deletion' | 'addition';
```

### 2. `CanvasChangeOptions` 语义更新

```typescript
interface CanvasChangeOptions {
  /** 新的节点数组（已包含本次变更） */
  nodes: MermaidNode[];
  /** 新的边数组（如果边也变了） */
  edges?: MermaidEdge[];
  /**
   * 变更类型：
   * - 'structural': 结构变更（增删节点/边、子图操作、形状变更、方向变更）
   *   → 调用 layoutFn 重新布局
   * - 'position': 位置变更（拖拽节点）
   *   → 调用 recalculateSubgraphSizes 重算子图尺寸
   * - 'deletion': 删除节点/边
   *   → 保留剩余节点当前位置，仅重算子图尺寸
   * - 'addition': 新增节点（用户已指定位置，如拖拽/双击）
   *   → 保留所有节点当前位置，仅对 flowchart 重算子图尺寸
   */
  changeType: CanvasChangeType;
}
```

### 3. `applyCanvasChange` 逻辑扩展

```typescript
const applyCanvasChange = useCallback((options: CanvasChangeOptions) => {
  let { nodes: newNodes, edges: newEdges, changeType } = options;
  newNodes = sortNodesByParentOrder(newNodes);
  const currentEdges = newEdges ?? edgesRef.current;

  if (changeType === 'structural') {
    const layouted = layoutFn(newNodes, currentEdges, directionRef.current, metadataRef.current);
    newNodes = layouted.nodes;
    newEdges = layouted.edges;
  } else if (changeType === 'position' && diagramType === 'flowchart') {
    newNodes = recalculateSubgraphSizes(newNodes);
  } else if (changeType === 'deletion' && diagramType === 'flowchart') {
    newNodes = recalculateSubgraphSizes(newNodes);
  } else if (changeType === 'addition' && diagramType === 'flowchart') {
    newNodes = recalculateSubgraphSizes(newNodes);
  }

  setNodes(newNodes);
  if (newEdges !== undefined) setEdges(newEdges);
  setTimeout(() => onCanvasEdit(getCanvasSnapshot()), 0);
}, [diagramType, layoutFn, setNodes, setEdges, onCanvasEdit, getCanvasSnapshot]);
```

### 4. `onDrop` / `onCanvasDoubleClick` 变更

两者调用 `applyCanvasChange` 时 `changeType` 由 `'structural'` 改为 `'addition'`。

同时统一交互体验：拖拽和双击创建节点时，节点中心应对齐鼠标位置（与 `onDrop` 现有的 `position.x -= 70; position.y -= 25;` 偏移一致）。`onCanvasDoubleClick` 需要补充相同偏移。

`addNodeFromLibrary` 保持 `'structural'` 不变。

## 关键决策

### 决策 1：新增节点是否统一走 `structural`？

- **选项 A**：所有新增节点都走 `structural`（当前设计）。
  - 优点：统一，自动布局。
  - 缺点：覆盖用户拖放/双击位置。
- **选项 B**：区分"用户指定位置"与"系统自动放置"。
  - 优点：保留用户交互意图。
  - 缺点：需要新增 `addition` 类型。
- **选择 B（推荐）**：拖拽/双击是用户明确输入位置的场景，应尊重用户位置；节点库按钮没有用户位置，可自动布局。

### 决策 2：新增 `addition` 类型是否仍调用 `recalculateSubgraphSizes`？

- **选项 A**：不调用，完全不做任何布局相关计算。
  - 优点：最简单。
  - 缺点：若用户把节点拖进 subgraph 区域，子图不会自动扩展。
- **选项 B**：对 flowchart 调用 `recalculateSubgraphSizes`。
  - 优点：保持子图尺寸/位置一致性。
  - 缺点：无（recalculateSubgraphSizes 对顶层节点无影响）。
- **选择 B（推荐）**：与 `position` 类型保持一致，维护子图状态正确。

### 决策 3：是否对 `onDrop` 进入 subgraph 内部做特殊处理？

- **选项 A**：检测拖放目标是否在 subgraph 内部，自动设置 `parentId`。
  - 优点：增强交互。
  - 缺点：超出本次修复范围，且需要设计子图归属判定规则。
- **选项 B**：保持当前行为，拖放仅创建顶层节点。
  - 优点：聚焦修复位置丢失问题。
  - 缺点：用户拖进 subgraph 时只是视觉重叠。
- **选择 B（推荐）**：本次只修复位置丢失，不引入新的交互语义。

## 测试策略

1. **回归测试**：运行 `pnpm test`，确保现有测试通过。
2. **类型检查**：运行 `pnpm typecheck`。
3. **手动验证**：
   - 从节点库拖拽节点到画布不同位置，节点出现在拖放位置。
   - 双击画布不同位置，节点出现在双击位置。
   - 点击节点库按钮添加节点，仍自动布局。
   - 在包含 subgraph 的画布中拖拽新增节点，subgraph 尺寸/位置保持正确。

## 风险与回退

| 风险 | 影响 | 缓解措施 |
|------|------|----------|
| `addition` 类型与现有 `structural` 行为差异导致理解成本 | 低 | 注释说明使用场景 |
| 新增节点无边连接时位置可能过于靠近其他节点 | 低 | 用户可通过拖拽调整，这是自由放置的预期行为 |
| `recalculateSubgraphSizes` 对新增顶层节点无尺寸计算 | 低 | 节点尺寸由 React Flow 运行时测量，不影响序列化 |

## 评审记录

- 2026-06-25：用户确认设计后进入实现。
- 2026-06-25：实现完成并通过 `pnpm typecheck` 与 `pnpm test`（1135 tests passed）。
- 2026-06-25：通过浏览器手动验证拖拽/双击创建节点保留用户指定位置；补充修复 `onCanvasDoubleClick` 节点中心对齐鼠标位置，用户确认已修复。
