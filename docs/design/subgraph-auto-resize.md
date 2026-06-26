# 子图外框自动跟随节点调整大小

## 状态

\[未执行]

## 背景

当前子图节点渲染使用固定尺寸（`SUBGRAPH_DEFAULT_WIDTH=300`、`SUBGRAPH_DEFAULT_HEIGHT=200`），导致子节点较多或较大时超出子图外框，或子节点较少时外框过大。用户反馈：子图外框应跟随内部节点自动计算改变大小。

## 文件清单

| 文件路径                                                    | 操作     | 职责                                          | 模块     |
| ------------------------------------------------------- | ------ | ------------------------------------------- | ------ |
| `packages/editor/src/layouts/dagre-layout.ts`           | 修改     | 布局后计算子图真实尺寸并更新节点                            | editor |
| `packages/editor/src/nodes/flowchart/subgraph-node.tsx` | 修改     | 移除 minWidth/minHeight 硬编码，使用节点 width/height | editor |
| `packages/editor/src/graph-canvas.tsx`                  | 修改     | 子节点移入/移出子图后重新触发布局或尺寸计算                      | editor |
| `packages/editor/src/styles.css`                        | 修改（可选） | 子图标题/内容区域样式适配动态尺寸                           | editor |

## 调用路径

```
用户触发布局（代码变更/方向切换/子图创建/子节点拖拽）
  ↓
graph-canvas.tsx 调用 layoutFn(nodes, edges, direction, metadata)
  ↓
dagre-layout.ts
  ├─ 构建 compound graph（subgraph 作为 cluster）
  ├─ dagre.layout(g) 计算所有节点绝对位置
  ├─ 将子节点位置转换为相对 parent subgraph 的坐标
  ├─ computeSubgraphSizes(nodes) 计算每个 subgraph 的包围盒
  └─ 更新 subgraph 节点 width/height
  ↓
返回 layoutedNodes（含相对坐标 + 真实尺寸的 subgraph）
  ↓
React Flow 渲染：subgraph 节点尺寸由 node.width/height 决定
```

## 接口签名

```typescript
// packages/editor/src/layouts/dagre-layout.ts

/**
 * 根据子节点包围盒计算 subgraph 尺寸
 *
 * @param nodes - 布局后的节点数组（子节点 position 已是相对父 subgraph 的坐标）
 * @returns 更新了 width/height 的节点数组
 */
function computeSubgraphSizes(nodes: MermaidNode[]): MermaidNode[];

/**
 * 将子节点绝对位置转换为相对父 subgraph 的坐标
 *
 * @param nodes - dagre 输出的绝对位置节点
 * @returns 相对位置节点数组
 */
function convertToRelativePositions(nodes: MermaidNode[]): MermaidNode[];
```

## 设计决策

### 决策 1：尺寸计算时机

**方案**: 在 dagre 布局完成后计算，不提前预设。
**理由**:

* dagre 需要节点尺寸参与布局，但子图内部子节点位置由 dagre 计算；计算完成后再根据子节点包围盒反推子图尺寸，结果最准确。

* 子图尺寸改变不影响子节点相对位置，只影响外框大小和边路由。

### 决策 2：是否二次布局

**方案**: 先计算尺寸更新节点，然后可选择再跑一次 dagre 以优化边路由和子图间距。
**理由**:

* 第一次布局后子节点位置已确定，第二次布局使用真实子图尺寸可得到更紧凑/准确的图结构。

* 保持简单：先实现一次布局 + 尺寸更新，若效果不佳再引入二次布局。

### 决策 3：子节点相对坐标

**方案**: dagre 输出绝对坐标，在返回前转换为相对父 subgraph 的坐标。
**理由**:

* React Flow 中 parentId 节点的 position 约定为相对父节点左上角。

* 当前代码直接返回 dagre 绝对坐标，对 subgraph 子节点是错误约定，需一并修正。

### 决策 4：padding 取值

**方案**: 水平方向 padding 24px，垂直方向 padding = TITLE\_HEIGHT + 16px（标题栏 + 底部留白）。
**理由**:

* 保留标题栏空间；子节点不应紧贴边框。

* 最小宽度/高度保持 200x100，防止空子图坍缩。

## 验收标准

* [ ] 子图宽度 = 子节点最大 x + 子节点宽度 + 水平 padding，且不小于 200

* [ ] 子图高度 = 子节点最大 y + 子节点高度 + 垂直 padding，且不小于 100

* [ ] 子节点位置以相对父 subgraph 左上角存储

* [ ] 浏览器验证：子节点增减、大小变化时子图外框自动调整

* [ ] 序列化器测试通过

