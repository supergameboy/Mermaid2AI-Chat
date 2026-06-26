# 统一代码编辑路径到画布渲染管线 设计文档

## 状态

[已执行]

## 背景

在先前的 [统一画布渲染管线设计文档](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/unified-canvas-rendering-pipeline.md) 中，`handleCodeChange` 被标注为「不走 applyCanvasChange」的权威路径。该决策导致：

1. 用户通过代码编辑器修改 Mermaid 代码后，解析得到的节点/边直接调用 `layoutFn` 并内联构造 `onCanvasEdit` 快照，不经过 `applyCanvasChange`。
2. 拖拽子节点后的子图尺寸/位置重算、样式合并、回路边标记等统一逻辑位于 `applyCanvasChange` 中，代码编辑路径无法复用。
3. 用户观察到「修改 Mermaid 代码后的重渲染」与「拖拽/属性编辑后的渲染」在子图边界、回路边、安全距离等方面表现不一致。

本次设计将 `handleCodeChange` 纳入统一管线，并同步清理解析层死代码，彻底消除路径分裂。

## 设计目标

1. **单一入口**：代码编辑器修改后的解析结果也必须通过 `applyCanvasChange` 应用到画布。
2. **无重复 layoutFn 调用**：避免 `handleCodeChange` 和 `applyCanvasChange` 中各调用一次 `layoutFn`。
3. **清理死代码**：删除无引用的 `packages/serializer/src/mermaid-dispatcher.ts`，统一解析入口。
4. **向后兼容**：保持现有 `rawCodeRef` / `previousCanvasRef` 增量序列化逻辑不变。

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/graph-canvas.tsx` | 修改 | `handleCodeChange` 改为调用 `applyCanvasChange`；移除内部冗余 layout 调用 | editor |
| `packages/serializer/src/mermaid-dispatcher.ts` | 删除 | 移除无引用的旧解析调度器 | serializer |

## 调用路径

### 当前（代码编辑路径分裂）

```
用户修改代码
  → CodeEditor.onChange
    → graph-canvas.handleCodeChange(code)
      → parseMermaid(code)
      → layoutFn(mappedNodes, edges, direction, metadata)   // 第一次布局
      → setNodes(layoutedNodes)
      → setEdges(layouted.edges)
      → setTimeout(onCanvasEdit({ nodes: layoutedNodes, edges, direction, metadata }))  // 内联快照
```

### 目标（统一管线）

```
用户修改代码
  → CodeEditor.onChange
    → graph-canvas.handleCodeChange(code)
      → parseMermaid(code)
      → rawCodeRef / previousCanvasRef 更新
      → applyCanvasChange({ nodes: mappedNodes, edges, changeType: 'structural' })
        → layoutFn(nodes, edges, localDirection, metadataRef.current)   // 唯一布局入口
        → setNodes(layouted.nodes)
        → setEdges(layouted.edges)
        → setTimeout(onCanvasEdit(getCanvasSnapshot()))
```

## 接口签名

### 1. `handleCodeChange` 新签名（内部函数，类型不变）

```typescript
const handleCodeChange = useCallback((code: string) => {
  const result = parseMermaid(code);
  if (!result.success) { ... }

  const newCanvas = result.canvas;

  // 图类型变更仍走 onCanvasUpdate（切换画布）
  if (newCanvas.diagramType !== diagramType) { ... }

  if (isGraphCanvasState(newCanvas)) {
    const { nodes, edges, direction, metadata: newMetadata } = newCanvas;
    const safeDirection = direction ?? 'TD';

    // 保留原始代码用于增量序列化
    rawCodeRef.current = newCanvas.rawCode;
    previousCanvasRef.current = undefined;

    // flowchart 映射 subgraph 节点类型
    const mappedNodes = diagramType === 'flowchart'
      ? nodes.map(mapNodeTypeForFlowchart)
      : nodes;

    // 更新 direction / metadata
    setLocalDirection(safeDirection);
    directionRef.current = safeDirection;
    if (newMetadata) {
      setMetadata(newMetadata);
    }
    setCodeError(null);

    // 统一走 applyCanvasChange（ structural 会重新布局）
    applyCanvasChange({ nodes: mappedNodes, edges, changeType: 'structural' });
  }
}, [parseMermaid, diagramType, onCanvasUpdate, setLocalDirection, setMetadata, setCodeError, applyCanvasChange]);
```

### 2. `applyCanvasChange` 微调

```typescript
type CanvasChangeType = 'structural' | 'position';

interface CanvasChangeOptions {
  nodes: MermaidNode[];
  edges?: MermaidEdge[];
  changeType: CanvasChangeType;
}

const applyCanvasChange = useCallback((options: CanvasChangeOptions) => {
  let { nodes: newNodes, edges: newEdges, changeType } = options;
  const currentEdges = newEdges ?? edgesRef.current;

  if (changeType === 'structural') {
    // 实现调整：使用 directionRef.current 替代 localDirection，避免 setLocalDirection 后闭包仍读到旧方向
    const layouted = layoutFn(newNodes, currentEdges, directionRef.current, metadataRef.current);
    newNodes = layouted.nodes;
    newEdges = layouted.edges;
  } else if (changeType === 'position' && diagramType === 'flowchart') {
    newNodes = recalculateSubgraphSizes(newNodes);
  }

  setNodes(newNodes);
  if (newEdges !== undefined) setEdges(newEdges);
  setTimeout(() => onCanvasEdit(getCanvasSnapshot()), 0);
}, [diagramType, layoutFn, setNodes, setEdges, onCanvasEdit, getCanvasSnapshot]);
```

## 关键决策

### 决策 1：代码编辑是否允许再次布局？

- **选项 A**：代码编辑后直接 `setNodes/setEdges`，不重新布局（保留解析器输出的位置）。
- **选项 B**：代码编辑后走 `applyCanvasChange` 的 structural 路径，由 `layoutFn` 重新计算位置。
- **选择 B（推荐）**：当前 `handleCodeChange` 已经在调用 `layoutFn`，说明解析器输出的位置不可靠，必须重新布局。纳入统一管线后，`layoutFn` 仍会被调用，但只调用一次，且所有副作用（子图尺寸、回路边标记）统一。

### 决策 2：原始代码引用 `rawCodeRef` 由谁更新？

- **选项 A**：移到 `applyCanvasChange` 内部统一更新。
- **选项 B**：保留在 `handleCodeChange` 中更新，因为 `applyCanvasChange` 还会被拖拽、属性编辑等触发，这些操作不应覆盖 `rawCodeRef`。
- **选择 B（推荐）**：`rawCodeRef` 只在「从代码解析」时更新，保持现状。

### 决策 3：`applyCanvasChange` 使用 `directionRef.current` 还是 `localDirection`？

- **选项 A**：保持使用 `localDirection` state。
- **选项 B**：改用 `directionRef.current`。
- **选择 B（推荐）**：`handleCodeChange` 需要在 `setLocalDirection(safeDirection)` 后立即调用 `applyCanvasChange`；若使用 `localDirection`，闭包仍捕获旧方向，导致布局使用旧方向。`directionRef.current` 同步更新，可确保读到最新方向。

### 决策 4：mermaid-dispatcher.ts 如何处理？

- **选项 A**：保留并标记 `@deprecated`。
- **选项 B**：直接删除。
- **选择 B（推荐）**：该文件无任何引用，IDE/构建也不会用到；保留只会增加维护成本。Git 历史已保存其内容。

## 改造后的操作函数表

| 函数 | changeType | 是否走 applyCanvasChange | 说明 |
|------|------------|--------------------------|------|
| `handleCodeChange` | structural | 是 | 本次改造核心 |
| 方向变更回调 | structural | 是 | 已走统一管线 |
| `handleNodeDragStop` | position | 是 | 已走统一管线 |
| `handleCreateSubgraph` | structural | 是 | 已走统一管线 |
| `handleCreateSubgraphWithSelected` | structural | 是 | 已走统一管线 |
| `handleMoveToSubgraph` | structural | 是 | 已走统一管线 |
| `handleDeleteSubgraph` | structural | 是 | 已走统一管线 |
| `handleSwitchShapeFromMenu` | structural | 是 | 已走统一管线 |
| `confirmNodeEdit` | structural | 是 | 已走统一管线 |
| `handleUpdateNode` | structural | 是 | 已走统一管线 |
| `addNodeFromLibrary`（非 mindmap/architecture） | structural | 是 | 已走统一管线 |
| `onCanvasDoubleClick`（非 mindmap/architecture） | structural | 是 | 已走统一管线 |
| `onConnect`（flowchart） | structural | 是 | 已走统一管线 |

> 注：mindmap 与 architecture 因数据结构特殊（mindmap edges 由 parentId 派生，architecture 依赖 metadata），本次不强制纳入统一管线；可作为后续独立设计。

## 测试策略

1. **回归测试**：运行 `pnpm test`，确保 flowchart 相关测试通过。
2. **新增集成测试**：在 `packages/editor/test/integration` 中新增测试：
   - 通过代码编辑器修改 Mermaid 代码后，子图尺寸/位置与拖拽后一致。
   - 代码编辑后回路边 `isBackEdge` / `sourcePosition` / `targetPosition` 字段存在。
3. **构建验证**：`pnpm build` 与 `pnpm typecheck`。
4. **死代码验证**：确认删除 `mermaid-dispatcher.ts` 后全包无引用错误。

## 风险与回退

| 风险 | 影响 | 缓解措施 |
|------|------|----------|
| `handleCodeChange` 不再内联快照，可能改变 `onCanvasEdit` 触发时机 | 低 | `applyCanvasChange` 同样使用 `setTimeout(onCanvasEdit(getCanvasSnapshot()), 0)`，语义一致 |
| `layoutFn` 对解析器输出调用两次（如果改错） | 中 | 改造时确保移除 `handleCodeChange` 内部的 `layoutFn` 调用 |
| mindmap/architecture 路径未纳入 | 低 | 本次聚焦 flowchart，不影响其他类型 |

## 评审记录

- 2026-06-24：基于 graph-theory-fractal 分析结果生成设计文档，待用户确认后进入实现。
