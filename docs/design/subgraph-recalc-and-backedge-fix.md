# 子图尺寸重算修复 + 回路边8字线消除 设计文档

## 状态
[已执行]

## 背景

两个独立但相关的问题：

1. **子节点拖拽后子图尺寸重算不正确**：`recalculateSubgraphSizes` 缺少 dagre 尺寸兜底，导致子图比 `layoutFn` 计算的小
2. **回路边8字线**：当前只检测双向边（A→B 且 B→A），不检测回路边（back edge），导致 S→O 这种回路边与正向边交叉形成8字形

## 问题1：子图尺寸重算差异

### 根因

`layoutFn`（第202-211行）使用三路 `Math.max`：
```typescript
const width = Math.max(SUBGRAPH_MIN_WIDTH, contentWidth + PADDING * 2, dagreNode.width);
const height = Math.max(SUBGRAPH_MIN_HEIGHT, contentHeight + PADDING + TITLE, dagreNode.height + TITLE);
```

`recalculateSubgraphSizes`（第410-417行）只有二路：
```typescript
const width = Math.max(SUBGRAPH_MIN_WIDTH, contentWidth + PADDING * 2);
const height = Math.max(SUBGRAPH_MIN_HEIGHT, contentHeight + PADDING + TITLE);
```

缺少 `dagreNode.width/height` 兜底。dagre compound 模式在布局后自动扩展父节点尺寸以包含所有子节点（含 ranksep/nodesep 间距），这个值比手动包围盒计算更准确。

### 修复方案

在 `recalculateSubgraphSizes` 中，基于 dagre 间距参数（ranksep=120, nodesep=60）计算理论最小尺寸作为第三路兜底：

- 对于每个子图，根据其子节点的行列分布，计算 dagre 理论最小尺寸
- 具体方法：使用子节点的实际位置范围 + dagre 间距参数推算 dagre 会给出的最小尺寸

但更简洁的方案是：**缓存 dagre 输出的子图尺寸到节点 data 中**，`recalculateSubgraphSizes` 读取作为兜底。

**最终选择**：在 `layoutWithDagre` 中将 dagre 计算的子图尺寸存入 `node.data.dagreSize`，`recalculateSubgraphSizes` 读取 `dagreSize` 作为 `Math.max` 第三路。

## 问题2：回路边8字线

### 根因

当前8字线检测只处理双向边（A→B 且 B→A），不处理回路边（back edge）。

回路边定义：source 节点在 target 节点下方（TD 方向 Y 坐标更大），即 source 的 rank 低于 target。

示例中 S→O：S 在 O 下方，S→O 从 S 的 Bottom 出发到 O 的 Top，与 N→O 路径交叉。

### 修复方案

**回路边检测 + Position 翻转**：

1. 在 `layoutWithDagre` 中，检测回路边（source rank > target rank），在 edge.data 中标记 `isBackEdge: true`
2. 在 `FlowchartEdgeComponent` 中，对 `isBackEdge` 边翻转 sourcePosition/targetPosition，使回路边从节点侧面绕行

但用户要求的是**检测线中重叠位置，进行寻路绕过重叠点和节点**，这比简单的 Position 翻转更高级。

**最终方案**：对回路边使用 `getSmoothStepPath`（阶梯线）+ 翻转 Position，使回路边绕节点外侧走，避免与正向边交叉。同时保留同源/同目标偏移机制。

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/layouts/dagre-layout.ts` | 修改 | layoutFn 输出 dagreSize 到 node.data；标记回路边 isBackEdge | editor |
| `packages/editor/src/edges/flowchart/flowchart-edge.tsx` | 修改 | 回路边检测 + Position 翻转 + 阶梯线路径 | editor |
| `packages/serializer/src/types.ts` | 修改 | MermaidEdgeData 新增 isBackEdge 字段 | serializer |

## 调用路径

### 子图尺寸重算

```
拖拽结束 → handleNodeDragStop → recalculateSubgraphSizes
  → 读取 node.data.dagreSize 作为兜底
  → Math.max(最小尺寸, 包围盒+padding, dagreSize)
  → 更新子图 width/height
```

### 回路边8字线消除

```
layoutWithDagre → dagre.layout(g)
  → 检测回路边（source.y > target.y in TD）
  → edge.data.isBackEdge = true
  → 返回标记后的边

FlowchartEdgeComponent → useMemo
  → 读取 edge.data.isBackEdge
  → isBackEdge 时翻转 sourcePosition/targetPosition
  → isBackEdge 时使用 step/rounded 曲线（阶梯线绕行）
  → 保留同源/同目标偏移
```

## 接口签名

### 1. MermaidEdgeData 新增字段

```typescript
// packages/serializer/src/types.ts
interface MermaidEdgeData {
  // ... 现有字段
  /** 是否为回路边（source rank > target rank，需要绕行） */
  isBackEdge?: boolean;
}
```

### 2. layoutWithDagre 新增回路边标记

```typescript
// packages/editor/src/layouts/dagre-layout.ts
// 在返回 newEdges 时，检测回路边并标记 isBackEdge
// 判断逻辑：dagre 布局后 source 节点 y > target 节点 y（TD 方向）
```

### 3. layoutWithDagre 输出 dagreSize

```typescript
// packages/editor/src/layouts/dagre-layout.ts
// 在 newNodes 映射中，对 subgraph 节点存入 dagre 尺寸
// node.data.dagreSize = { width: dagreNode.width, height: dagreNode.height }
```

### 4. recalculateSubgraphSizes 读取 dagreSize 兜底

```typescript
// packages/editor/src/layouts/dagre-layout.ts
// recalculateSubgraphSizes 中：
// const dagreSize = readNodeDataField<{width: number; height: number}>(subgraphNode, 'dagreSize');
// const width = Math.max(SUBGRAPH_MIN_WIDTH, contentWidth + PADDING * 2, dagreSize?.width ?? 0);
// const height = Math.max(SUBGRAPH_MIN_HEIGHT, contentHeight + PADDING + TITLE, (dagreSize?.height ?? 0) + TITLE);
```

### 5. FlowchartEdgeComponent 回路边处理

```typescript
// packages/editor/src/edges/flowchart/flowchart-edge.tsx
// useMemo 中新增回路边检测：
// const isBackEdge = edgeData?.isBackEdge === true;
// if (isBackEdge) {
//   finalSourcePosition = flipPosition(sourcePosition);
//   finalTargetPosition = flipPosition(targetPosition);
// }
// 回路边强制使用 rounded 曲线（阶梯线绕行）
```

## 评审记录

- 待评审
