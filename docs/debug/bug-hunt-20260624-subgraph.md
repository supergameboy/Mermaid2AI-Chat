# Bug Hunt — 子图渲染与交互异常

## 时间
2026-06-24 01:21 (Asia/Shanghai)

## L0 现象

用户在编辑复杂流程图时，子图（subgraph）出现以下异常：

1. **子图外框不跟随节点自动改变大小**：子图内节点被拖拽移动后，子图外框仍保持初始尺寸，无法包裹所有子节点。
2. **子图移动时内部节点不跟随**：拖动子图外框，内部节点位置未同步移动。
3. **子图内节点移动受限**：子节点被限制在子图矩形范围内（`extent: 'parent'`），无法自由移出。
4. **复杂图（多层嵌套）子图外框不渲染**：某些子图只显示标题栏或完全不显示外框。
5. **控制台警告**：`Warning: Encountered two children with the same key, '%s'... Start`，来源为 `MiniMapNodes`。

## L1 领域

前端（React Flow + 自定义 subgraph 节点组件 + dagre 布局）。

## L2 模块

- `packages/editor/src/nodes/flowchart/subgraph-node.tsx` — 子图视觉渲染
- `packages/editor/src/graph-canvas.tsx` — 节点状态管理、拖拽回调、parentId/extent 设置
- `packages/editor/src/layouts/dagre-layout.ts` — dagre compound 布局与初始尺寸计算
- `packages/editor/src/styles.css` — 子图样式

## L3 文件定位

| 文件 | 可疑点 |
|------|--------|
| `subgraph-node.tsx` | 仅根据 `width/height` props 渲染固定尺寸，无监听子节点并自动重算逻辑 |
| `graph-canvas.tsx` | `handleCreateSubgraphWithSelected` / `handleMoveToSubgraph` 给子节点设置 `extent: 'parent'`，限制移动；`onNodesChange` 未区分子图容器移动并对内部节点做跟随补偿 |
| `dagre-layout.ts` | 初始布局会计算子图尺寸，但用户拖拽后的增量更新未重新触发该计算 |

## L4 代码定位

### 4.1 子图组件固定尺寸
```tsx
// subgraph-node.tsx: