# 画布重画自动定位到首节点 设计文档

## 状态
[已执行]

## 背景

### 需求
用户反馈：画布重画（重布局）时，需要画布自动定位到第一个节点处，便于从起点开始浏览。

### 决策对齐（已通过 AskUserQuestion 确认）
| 决策点 | 用户选择 |
|--------|---------|
| 触发场景 | 所有重布局场景（方向切换、解析新代码、MCP 创建视图、结构编辑等） |
| 目标节点 | 流程图逻辑起点（无入边的顶层节点，fallback 到 nodes[0]） |
| 定位行为 | 居中到首节点（setCenter，保持当前 zoom） |

### 现状分析
- `ReactFlow` 组件有 `fitView` prop（graph-canvas.tsx:1677），仅在首次挂载生效，行为是"适配全部节点"
- 重布局（`applyCanvasChange` 中 `rec.layout===true`）后无任何自动视口控制
- 现有 4 处触发重布局：syncCanvas needsLayout（MCP/解析）、图表类型切换、结构编辑、方向切换

### 问题
- 重布局后视口保持旧位置，用户可能看不到新布局的节点
- `fitView` prop 仅首次生效，且行为是"适配全部节点"而非"居中到首节点"，与用户需求不符
- 保留 `fitView` + 新增 `setCenter` 会导致首次挂载闪烁（先 fitView 再 setCenter）

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/graph-canvas-helpers.ts` | 修改 | 新增 `findStartNode` 工具函数 | editor/helpers |
| `packages/editor/src/graph-canvas.tsx` | 修改 | applyCanvasChange 重布局后 setCenter；移除 fitView prop；新增 reactFlowRef | editor |

## 调用路径

### 重布局后自动定位数据流

```
任意重布局触发点（4处）
  → applyCanvasChange({ recalculate: { layout: true } })
    → layoutFn(newNodes, edges, direction, metadata)  // 计算位置
    → setNodes(layoutedNodes)                          // 更新节点 state
    → findStartNode(layoutedNodes, edges)              // 找逻辑起点
    → 计算 startNode 中心坐标 (cx, cy)
    → setTimeout(0):
        reactFlowRef.current.setCenter(cx, cy, { zoom })  // 居中到首节点
          → onMove → onViewportChange → sendViewportEdit   // 视口同步到服务端（正常流程）
```

### findStartNode 算法

```
输入: nodes[], edges[]
1. 顶层节点 = nodes.filter(n => !n.parentId)
2. 若顶层节点为空 → return nodes[0]（全嵌套 fallback）
3. 有入边的节点 ID 集合 = new Set(edges.map(e => e.target))
4. 无入边的顶层节点 = 顶层节点.filter(n => !有入边集合.has(n.id))
5. 若存在无入边顶层节点 → return 第一个（按 nodes 数组顺序）
6. 否则（循环图）→ return 第一个顶层节点
```

## 接口签名

### `graph-canvas-helpers.ts` — 新增 `findStartNode`

```typescript
/**
 * 查找流程图逻辑起点节点
 *
 * 算法：无入边的顶层节点（flowchart 起始节点）
 *   - 顶层节点 = 无 parentId 的节点
 *   - 无入边 = 不在任何 edge.target 中
 *   - 取第一个（按 nodes 数组顺序，保持解析顺序）
 *   - fallback：循环图（所有顶层节点都有入边）→ 第一个顶层节点
 *   - fallback：全嵌套（无顶层节点）→ nodes[0]
 *
 * @param nodes - 画布节点数组
 * @param edges - 画布边数组
 * @returns 逻辑起点节点，空画布返回 undefined
 */
export function findStartNode(
  nodes: MermaidNode[],
  edges: MermaidEdge[],
): MermaidNode | undefined;
```

### `graph-canvas.tsx` — applyCanvasChange 行为变更（签名不变）

在 `rec.layout` 分支中，布局完成后新增 setCenter 调用：

```typescript
if (rec.layout) {
  const layouted = layoutFn(newNodes, currentEdges, directionRef.current, effectiveMetadata);
  newNodes = layouted.nodes;
  newEdges = layouted.edges;

  // 重布局后居中到逻辑起点节点
  const startNode = findStartNode(newNodes, currentEdges);
  if (startNode) {
    const zoom = reactFlowRef.current.getViewport().zoom;
    const cx = startNode.position.x + (startNode.width ?? 0) / 2;
    const cy = startNode.position.y + (startNode.height ?? 0) / 2;
    // setTimeout(0)：等待 setNodes 渲染后再 setCenter，与 onDirectionChange 的 updateNodeInternals 时序模式一致
    setTimeout(() => {
      reactFlowRef.current.setCenter(cx, cy, { zoom });
    }, 0);
  }
}
```

### `graph-canvas.tsx` — 新增 reactFlowRef

```typescript
// reactFlowRef：持有 useReactFlow 实例，避免 applyCanvasChange useCallback 依赖 reactFlow 导致频繁重建
const reactFlowRef = useRef(reactFlow);
reactFlowRef.current = reactFlow;
```

### `graph-canvas.tsx` — 移除 fitView prop

```diff
  <ReactFlow
    ...
-   fitView
    ...
  >
```

**理由**：`fitView` 行为是"适配全部节点"，与用户需求"居中到首节点"冲突。保留会导致首次挂载闪烁（先 fitView 再 setCenter）。移除后，首次解析触发 `applyCanvasChange(layout)` → `setCenter`，统一行为。

## 评审检查点

- [x] 设计符合「做最对的，不做最简单的」— 用 findStartNode 识别逻辑起点，而非简单取 nodes[0]
- [x] 设计不引入 fallback 掩盖缺陷 — findStartNode 的 fallback 是算法的合理边界（循环图/全嵌套），非掩盖主逻辑缺陷
- [x] 设计不破坏单一数据源 — viewport 仍由 React Flow 管理，setCenter 是命令式控制，syncViewport 同步流程不变
- [x] 设计不保留过渡期代码 — 移除 fitView prop 直接到位，统一用 setCenter
- [x] 设计与现有架构无冲突 — setCenter 触发 onMove → sendViewportEdit 是正常同步流程；reactFlowRef 模式避免 useCallback 重建
- [x] 覆盖所有重布局场景 — setCenter 在 applyCanvasChange 的 rec.layout 分支，4 处触发点全覆盖
- [x] 时序可靠 — setTimeout(0) 与现有 onDirectionChange 的 updateNodeInternals 时序模式一致
- [x] 边界处理 — 空画布（findStartNode 返回 undefined，不调用 setCenter）、循环图、全嵌套 subgraph 均有 fallback

## 风险

1. **时序**：setNodes 后 setTimeout(0) 调用 setCenter。若 React 批处理延迟超过一个事件循环，setCenter 可能在节点渲染前执行。但 setCenter 只操作 viewport（不依赖节点 DOM），时序安全。若后续发现 onMove 回调读到旧节点位置，改为 useEffect 监听 nodes 变化。
2. **首次挂载空白**：移除 fitView 后，首次挂载到 syncNodes 到达之间，画布可能短暂空白（无 fitView 适配）。但 syncNodes 初始值通常非空（从服务端/代码解析得到），且 applyCanvasChange 会在 needsLayout 时立即 setCenter，用户感知极短。
3. **与 syncViewport 冲突**：若服务端在重布局同时下发 syncViewport，setCenter 与 setViewport 可能冲突。但重布局是本地触发，syncViewport 不会同时变化，实际不会冲突。

## 实现记录

### 实现完成时间
2026-07-01

### 实际实现文件清单

| 文件路径 | 操作 | 行号 | 说明 |
|---------|------|------|------|
| `packages/editor/src/graph-canvas-helpers.ts` | 修改 | 13, 16, 146-170 | 文件头 JSDoc 新增 findStartNode 条目；import 新增 `MermaidEdge`；文件末尾新增 `findStartNode` 函数 |
| `packages/editor/src/graph-canvas.tsx` | 修改 | 69, 128-130, 401-411, ~1693 | import 新增 `findStartNode`；新增 `reactFlowRef`；`applyCanvasChange` 的 `rec.layout` 分支新增 setCenter 逻辑；移除 `<ReactFlow>` 的 `fitView` prop |
| `packages/editor/test/helpers/find-start-node.test.ts` | 新增 | 1-149 | 13 个单元测试覆盖 findStartNode 全部分支 |

### 实现与设计一致性
- findStartNode 算法实现与设计文档「findStartNode 算法」章节完全一致
- setCenter 逻辑（坐标计算、zoom 保持、setTimeout(0) 时序）与设计文档「applyCanvasChange 行为变更」完全一致
- reactFlowRef 模式与设计文档「新增 reactFlowRef」完全一致
- fitView prop 已移除，与设计文档「移除 fitView prop」一致

## 验证记录

### 测试验证
- findStartNode 单元测试：13/13 通过
- editor 全套测试：132/132 通过（含原 dagre-layout 9 测试 + 集成测试 110 测试）
- serializer 全套测试：947/947 通过（回归验证）

### 类型检查
- `@mermaid2aichat/editor` typecheck：通过
- `@mermaid2aichat/web-editor` typecheck：通过
- `@mermaid2aichat/vscode-extension` typecheck：通过

### 子 Agent 独立验证
使用 general-purpose 子 Agent 执行图论分析与代码审查，结论：**通过**。

- 设计一致性：12 项检查全部一致
- 图论与数据流：setCenter 调用路径无循环依赖；reactFlowRef 时序安全
- 架构与边界：未违反模块边界；无 fallback 掩盖缺陷；无过渡期代码；未破坏单一数据源
- 测试覆盖：13 个测试覆盖全部分支与边界场景，无遗漏
- 潜在问题：无 P0/P1/P2 问题；3 个 P3 非阻塞观察点（mindmap 节点尺寸精度、设计文档算法描述补充、setTimeout 清理长期改进）

### 评审检查点验证
- [x] 设计符合「做最对的，不做最简单的」
- [x] 设计不引入 fallback 掩盖缺陷
- [x] 设计不破坏单一数据源
- [x] 设计不保留过渡期代码
- [x] 设计与现有架构无冲突
- [x] 覆盖所有重布局场景
- [x] 时序可靠
- [x] 边界处理完整
