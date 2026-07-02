# 嵌套子图样式渲染修复（nested-subgraph-style-fix）

## 状态
[已执行]

## 背景

前一修复（[subgraph-render-fix.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/subgraph-render-fix.md)）移除了 styles.css 中破坏 React Flow 12 EdgeWrapper 机制的容器 z-index，解决了子图内边视觉不可见问题。但用户反馈：**多层嵌套子图的内层子图 fill 颜色仍未渲染**。

经子 Agent 隔离测试验证：数据层（mergeNodeStyles 对所有节点调用）、布局层（layoutWithDagre 自底向上计算）、组件层（SubgraphNodeComponent 读取 data.style）均正确。根因在更上游——**subgraph 节点在未携带 width/height 的情况下被 setNodes 写入 React Flow**。

## 根因

### 缺陷链路

| 步骤 | 代码位置 | 问题 |
|------|---------|------|
| 1. 解析 | [subgraph-converter.ts:76-84](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/serializer/src/converter/flowchart/subgraph-converter.ts#L76-L84) | parseMermaid 产出的 subgraph 节点不设置 width/height（设计意图，尺寸依赖 layout） |
| 2. 归一化 | [graph-canvas-helpers.ts:89-97](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/graph-canvas-helpers.ts#L89-L97) | mapNodeTypeForFlowchart 对 subgraph 仅标记 type，**不兜底默认尺寸**（普通节点通过 computeNodeSize 始终有尺寸） |
| 3. 写入 | [graph-canvas.tsx:449](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/graph-canvas.tsx#L449) | syncNodes useEffect **直接 setNodes(syncNodes)**，不归一化（applyCanvasChange 内部才归一化，但仅在 needsLayout=true 时触发） |

### 触发条件

当 `syncCanvas.needsLayout !== true`（已布局过，或服务端/persistence 透传的未布局状态被标记为已布局）时：
- syncNodes useEffect 只执行 `setNodes(syncNodes)`，不触发 applyCanvasChange（layout）
- syncNodes 中的 subgraph 节点没有 width/height（来源于 parseMermaid 直出）
- React Flow 12 的 NodeWrapper 对无尺寸节点设置 `visibility: hidden` 且不写入 inline width/height
- SubgraphNodeComponent 的 `.mermaid-subgraph` div（`width:100%; height:100%`）坍缩为 0×0
- 背景色不可见

### 为何"外层正常、内层不渲染"

外层 subgraph 在多数已布局过的画布快照中保留了 width/height；内层 subgraph 在某些 sync 路径中更容易丢失 width/height（例如 `buildCanvasState` 硬编码 `needsLayout:false`，而 `extractSnapshot` 直接引用 `graphCanvas.nodes`，若 emit 时机早于 layout 完成，snapshot 内 nodes 即无 width/height）。

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/layouts/dagre-layout.ts` | 修改 | 导出 `SUBGRAPH_DEFAULT_WIDTH` 和 `SUBGRAPH_DEFAULT_HEIGHT` 常量（第 35-36 行） | packages/editor |
| `packages/editor/src/graph-canvas-helpers.ts` | 修改 | mapNodeTypeForFlowchart 为 subgraph 兜底默认尺寸（第 89-97 行） | packages/editor |
| `packages/editor/src/graph-canvas.tsx` | 修改 | syncNodes useEffect 归一化后再 setNodes（第 448-455 行） | packages/editor |

## 调用路径

### 数据流（修复前 — 缺陷路径）
```
parseMermaid → subgraph 节点（无 width/height）
  → syncNodes useEffect
  → setNodes(syncNodes)  ← 直接写入，不归一化
  → React Flow NodeWrapper 检测无 width/height
  → visibility: hidden + 无 inline 尺寸
  → .mermaid-subgraph div 坍缩为 0×0
  → 背景色不可见
```

### 数据流（修复后 — 双点防御）
```
parseMermaid → subgraph 节点（无 width/height）
  → syncNodes useEffect
  → syncNodes.map(mapNodeTypeForFlowchart)  ← 归一化（防御点1）
    → subgraph 兜底 SUBGRAPH_DEFAULT_WIDTH/HEIGHT（防御点2）
  → setNodes(normalized)  ← 写入带尺寸的节点
  → React Flow NodeWrapper 检测有 width/height
  → visibility: visible + inline 尺寸
  → .mermaid-subgraph div 正常渲染
  → 背景色可见
  → (若 needsLayout=true) applyCanvasChange 触发 layout，真实尺寸覆盖默认尺寸
```

## 接口签名

### 修改1：dagre-layout.ts 导出常量
```typescript
// 修改前（第 35-36 行）
const SUBGRAPH_DEFAULT_WIDTH = 300;
const SUBGRAPH_DEFAULT_HEIGHT = 200;

// 修改后
export const SUBGRAPH_DEFAULT_WIDTH = 300;
export const SUBGRAPH_DEFAULT_HEIGHT = 200;
```

### 修改2：graph-canvas-helpers.ts mapNodeTypeForFlowchart 兜底尺寸
```typescript
import { SUBGRAPH_DEFAULT_WIDTH, SUBGRAPH_DEFAULT_HEIGHT } from '../layouts/dagre-layout.js';

export function mapNodeTypeForFlowchart(node: MermaidNode): MermaidNode {
  if (node.data.isSubgraph) {
    return {
      ...node,
      type: 'subgraph',
      ...(node.width === undefined ? { width: SUBGRAPH_DEFAULT_WIDTH } : {}),
      ...(node.height === undefined ? { height: SUBGRAPH_DEFAULT_HEIGHT } : {}),
    };
  }
  const { width, height } = computeNodeSize(node.data.shape ?? 'rect', node.data.label ?? node.id);
  return { ...node, type: 'default', width, height };
}
```

### 修改3：graph-canvas.tsx syncNodes useEffect 归一化
```typescript
useEffect(() => {
  const normalized = diagramType === 'flowchart' ? syncNodes.map(mapNodeTypeForFlowchart) : syncNodes;
  setNodes(normalized);

  if (isGraphCanvasState(syncCanvasRef.current) && syncCanvasRef.current.needsLayout === true) {
    applyCanvasChange({ nodes: syncNodes, edges: syncEdges, recalculate: { layout: true } });
  }
}, [syncNodes, setNodes, syncEdges, applyCanvasChange, diagramType]);
```

**注意**：applyCanvasChange 仍传原始 `syncNodes`（其内部会再次 mapNodeTypeForFlowchart），避免双重归一化。

## 评审检查点

- [x] 设计符合「做最对的，不做最简单的」：双点防御保证节点始终可渲染，而非用"检测无尺寸即触发 layout"引入额外重布局抖动
- [x] 设计不引入 fallback 掩盖缺陷：兜底默认尺寸是"保证可渲染"的合理默认值，layout 触发后会用真实尺寸覆盖，不是 fallback
- [x] 设计不破坏单一数据源：dagre-layout.ts 仍是 SUBGRAPH_DEFAULT_WIDTH/HEIGHT 的单一数据源（导出供 mapNodeTypeForFlowchart 引用）
- [x] 设计不保留过渡期代码：直接到位
- [x] 设计与现有架构无冲突：mapNodeTypeForFlowchart 本就是归一化函数，syncNodes useEffect 本就应归一化（与 applyCanvasChange 内部一致）

## 子 Agent 验证结论

子 Agent 通过 6 层隔离测试（数据层/布局层/组件层/RF集成/双setNodes时序/E2E）确认：
- 在"节点携带 width/height"的前提下，整条渲染链路正确无误
- 问题根因在于存在一条数据流路径，使 subgraph 节点在未携带 width/height 的情况下被 setNodes 写入 React Flow
- 修复方案（双点防御）有效

## 验证计划

1. 类型检查：`pnpm --filter @mermaid2aichat/editor typecheck`
2. 单元测试：`pnpm --filter @mermaid2aichat/editor exec vitest run`
3. 手动验证（用户）：
   - 测试多层嵌套 subgraph，确认内层 subgraph fill 颜色渲染
   - 回归：普通节点、单层 subgraph、子图内边（前一修复的问题1）

## 评审记录

- 评审时间：2026-07-02
- 评审结论：用户确认通过
- 子 Agent 验证：已完成（6 层隔离测试 + 根因定位）

## 实施结果（2026-07-03 00:39）

- 修改文件1：`packages/editor/src/layouts/dagre-layout.ts`（第 35-36 行 `SUBGRAPH_DEFAULT_WIDTH/HEIGHT` 改为 `export const`）
- 修改文件2：`packages/editor/src/graph-canvas-helpers.ts`（新增 import + mapNodeTypeForFlowchart 为 subgraph 兜底默认尺寸）
- 修改文件3：`packages/editor/src/graph-canvas.tsx`（第 448-462 行 syncNodes useEffect 归一化后再 setNodes）
- 验证结果：
  - typecheck ✓ 通过
  - 单元测试 ✓ 443/443 通过（17 test files）
- 待用户手动验证：多层嵌套 subgraph 内层 fill 颜色渲染
