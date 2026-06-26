# Bug Hunt — dagre `Cannot set properties of undefined (setting 'rank')` 崩溃

## 时间
2026-06-25 10:45 (Asia/Shanghai)

## L0 现象

- **错误**: `TypeError: Cannot set properties of undefined (setting 'rank')`
- **位置**: dagre.js `dfs` 函数 (line 5910)
- **组件**: `<GraphCanvasInner>` → `dagre.layout(g)` 调用
- **触发条件**: 当画布中存在 subgraph（compound graph）且节点数据包含**孤儿 parentId**（parentId 引用的父节点不存在于 nodes 数组）时触发
- **影响**: 画布完全崩溃，白屏

## L1 领域

前端 — dagre 布局算法（compound graph 模式）

## L2 模块

- `packages/editor/src/layouts/dagre-layout.ts` — dagre 布局函数（直接崩溃点）
- `packages/editor/src/graph-canvas.tsx` — 画布交互（孤儿 parentId 产生源）

## L3 文件定位

| 文件 | 行号 | 问题 |
|------|------|------|
| `dagre-layout.ts` | 86-88 | `g.setParent` 不校验父节点是否存在 |
| `graph-canvas.tsx` | 1216-1228 | 键盘 Delete flowchart 模式不清理子节点 parentId |
| `graph-canvas.tsx` | 1398 | `handleMoveToSubgraph` 目标不存在时仍设置 parentId |

## L4 代码定位

### 4.1 直接崩溃点 — `dagre-layout.ts:82-89`

```typescript
// 添加节点（含 subgraph 容器节点）
for (const node of nodes) {
    const { width, height } = getNodeSize(node);
    g.setNode(node.id, { width, height });
    // subgraph 父子关系（compound graph）
    if (node.parentId) {
        g.setParent(node.id, node.parentId);  // ← 不校验 parent 是否在图中
    }
}
```

dagre 的 `setParent(v, w)` 要求 `w` 必须已通过 `setNode` 添加到图中。如果 `w` 不存在，dagre 内部 `dfs` 遍历时 `g.node(w)` 返回 `undefined`，然后 `undefined.rank = ...` 抛出 TypeError。

### 4.2 孤儿 parentId 产生源 #1 — 键盘 Delete（`graph-canvas.tsx:1191-1234`）

```typescript
// flowchart 模式下，键盘 Delete 走 reactFlow.deleteElements
// 不检查选中节点是否为 subgraph，也不清理子节点 parentId
const deletedNodeIds = new Set(selectedNodes.map((n) => n.id));
reactFlow.deleteElements({
    nodes: selectedNodes.map((n) => ({ id: n.id })),
    edges: selectedEdges.map((e) => ({ id: e.id })),
});
setTimeout(() => {
    const nextEdges = edgesRef.current.filter(
        (e) => !deletedNodeIds.has(e.source) && !deletedNodeIds.has(e.target),
    );
    // ← 缺失：未清理 parentId 指向 deletedNodeIds 的子节点
    applyCanvasChange({ nodes: nodesRef.current, edges: nextEdges, recalculate: { subgraph: true, edges: true } });
}, 0);
```

对比：architecture 模式走 `handleDeleteNodeRecursive`，正确清理了子节点 parentId。flowchart 模式的右键菜单走 `handleDeleteSubgraph`，也正确清理了。唯独 flowchart 键盘 Delete 遗漏了。

### 4.3 孤儿 parentId 产生源 #2 — `handleMoveToSubgraph`（`graph-canvas.tsx:1398`）

```typescript
const subgraph = nodesRef.current.find((p) => p.id === subgraphId);
if (!subgraph) return { ...n, parentId: subgraphId };  // ← 目标不存在仍设置 parentId
```

---

## L5 根因分析（五问法）

1. **为什么报错？** dagre `dfs` 函数尝试设置 `undefined.rank`，因为 `g.node(parentId)` 返回 undefined
2. **为什么 `g.node(parentId)` 返回 undefined？** 因为 parentId 引用的父节点从未通过 `g.setNode` 添加到 dagre 图中
3. **为什么父节点不在 dagre 图中？** 因为父节点不在 `nodes` 数组中（已被删除或从未存在）
4. **为什么节点的 parentId 引用了不存在的父节点？** 因为删除 subgraph 时未清理子节点的 parentId（键盘 Delete），或移动节点到不存在的 subgraph 时仍设置 parentId
5. **为什么删除 subgraph 时未清理子节点 parentId？** 因为 flowchart 模式的键盘 Delete 处理器直接调用 `reactFlow.deleteElements`，未像 `handleDeleteSubgraph` 那样清理子节点关系

---

## 修复方案

### 设计原则

- **边界校验在入口处完成**（code-standards.md 第5章）：`layoutWithDagre` 是纯函数，应在入口校验 parentId 有效性
- **架构缺陷必须解决**：键盘 Delete 和 `handleMoveToSubgraph` 产生孤儿 parentId 是数据完整性缺陷，必须修复
- **不做 fallback 掩盖缺陷**：布局层的校验是边界校验，不是 fallback；产生源的修复是根因修复

### 修复 1：布局层边界校验（`dagre-layout.ts`）

**文件**: `packages/editor/src/layouts/dagre-layout.ts`
**行号**: 82-89

在 `g.setParent` 之前校验父节点存在于 nodes 数组中。这是函数入口的边界校验，防止任何来源的孤儿 parentId 导致 dagre 崩溃。

```typescript
// 修改前
for (const node of nodes) {
    const { width, height } = getNodeSize(node);
    g.setNode(node.id, { width, height });
    if (node.parentId) {
        g.setParent(node.id, node.parentId);
    }
}

// 修改后
const nodeIds = new Set(nodes.map((n) => n.id));
for (const node of nodes) {
    const { width, height } = getNodeSize(node);
    g.setNode(node.id, { width, height });
    // compound graph 父子关系：仅当父节点存在于图中时才设置
    if (node.parentId && nodeIds.has(node.parentId)) {
        g.setParent(node.id, node.parentId);
    }
}
```

### 修复 2：键盘 Delete 清理孤儿 parentId（`graph-canvas.tsx`）

**文件**: `packages/editor/src/graph-canvas.tsx`
**行号**: 1216-1228

在 `reactFlow.deleteElements` 之后的 `setTimeout` 回调中，清理 `parentId` 指向已删除节点的子节点，并做坐标转换（相对坐标 → 绝对坐标）。

```typescript
// 修改前
const deletedNodeIds = new Set(selectedNodes.map((n) => n.id));
reactFlow.deleteElements({
    nodes: selectedNodes.map((n) => ({ id: n.id })),
    edges: selectedEdges.map((e) => ({ id: e.id })),
});
setTimeout(() => {
    const nextEdges = edgesRef.current.filter(
        (e) => !deletedNodeIds.has(e.source) && !deletedNodeIds.has(e.target),
    );
    applyCanvasChange({ nodes: nodesRef.current, edges: nextEdges, recalculate: { subgraph: true, edges: true } });
}, 0);

// 修改后
// 删除前捕获被删 subgraph 的绝对位置，用于子节点坐标转换
const deletedSubgraphAbsPos = new Map<string, { x: number; y: number }>();
for (const node of selectedNodes) {
    if (isSubgraphNode(node)) {
        deletedSubgraphAbsPos.set(node.id, getSubgraphAbsolutePosition(node, nodesRef.current));
    }
}
const deletedNodeIds = new Set(selectedNodes.map((n) => n.id));
reactFlow.deleteElements({
    nodes: selectedNodes.map((n) => ({ id: n.id })),
    edges: selectedEdges.map((e) => ({ id: e.id })),
});
setTimeout(() => {
    const nextEdges = edgesRef.current.filter(
        (e) => !deletedNodeIds.has(e.source) && !deletedNodeIds.has(e.target),
    );
    // 清理孤儿 parentId：将被删 subgraph 的子节点提升为顶层，并做坐标转换
    const nextNodes = nodesRef.current.map((n) => {
        if (!n.parentId || !deletedNodeIds.has(n.parentId)) return n;
        const subgraphAbsPos = deletedSubgraphAbsPos.get(n.parentId);
        const { parentId: _p, extent: _e, ...rest } = n;
        void _p;
        void _e;
        return {
            ...rest,
            position: subgraphAbsPos
                ? {
                    x: n.position.x + subgraphAbsPos.x,
                    y: n.position.y + subgraphAbsPos.y - SUBGRAPH_TITLE_HEIGHT,
                }
                : n.position,
        };
    });
    applyCanvasChange({ nodes: nextNodes, edges: nextEdges, recalculate: { subgraph: true, edges: true } });
}, 0);
```

需要在文件顶部 import 中添加 `isSubgraphNode` 和 `getSubgraphAbsolutePosition`（从 `graph-canvas-helpers.js`）。

### 修复 3：`handleMoveToSubgraph` 目标不存在时不设置 parentId（`graph-canvas.tsx`）

**文件**: `packages/editor/src/graph-canvas.tsx`
**行号**: 1398

```typescript
// 修改前
const subgraph = nodesRef.current.find((p) => p.id === subgraphId);
if (!subgraph) return { ...n, parentId: subgraphId };

// 修改后
const subgraph = nodesRef.current.find((p) => p.id === subgraphId);
if (!subgraph) return n;  // 目标 subgraph 不存在，保持原状态
```

---

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/layouts/dagre-layout.ts` | 修改 | 布局层边界校验，防止孤儿 parentId 崩溃 | editor |
| `packages/editor/src/graph-canvas.tsx` | 修改 | 键盘 Delete 清理孤儿 parentId + handleMoveToSubgraph 目标校验 | editor |

## 验证方式

1. 创建含 subgraph 的 flowchart，选中 subgraph 节点按 Delete，子节点应提升为顶层且画布不崩溃
2. 创建含嵌套 subgraph 的 flowchart，删除外层 subgraph，内层 subgraph 应提升为顶层
3. 修改方向触发重布局，画布不崩溃
4. 运行 `pnpm --filter @mermaid2aichat/editor typecheck` 类型检查通过
