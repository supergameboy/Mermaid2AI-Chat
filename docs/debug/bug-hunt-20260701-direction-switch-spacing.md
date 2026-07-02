# 分形式问题排查 - 切换图方向后节点连线异常长 - 20260701

## 任务信息
- 开始时间：2026-07-01T03:41:49+08:00
- 问题描述：切换图方向（TB/BT/LR/RL 任意切换）后，节点之间距离过远，连线异常长
- 排查目标：定位根因，输出修复方案，等用户确认后执行

---

# L0 - 现象描述

## 用户反馈信息

| 信息类别 | 具体内容 |
|----------|----------|
| 出现时间 | 2026-07-01 |
| 复现频率 | 每次必现 |
| 复现条件 | 任意方向切换都出现（TB↔BT、TB↔LR、TB↔RL 等全部组合） |
| 操作步骤 | 在 toolbar 方向下拉框中切换方向 |
| 预期行为 | 切换方向后，节点按新方向重新布局，间距正常（ranksep=120, nodesep=60） |
| 实际行为 | 节点之间距离过远，连线异常长 |
| 影响范围 | 两个端都有（web-editor + vscode-extension，共用 @mermaid2aichat/editor） |

## 决策记录
- 已通过 AskUserQuestion 收集四项关键信息（任意方向切换 / 距离过远 / 两端都有 / 每次必现）
- 因「两个端都有」，定位领域为前端（共享 editor 包），非单端问题

---

# L1 - 领域判断

| 领域 | 判断 | 依据 |
|------|------|------|
| **前端** | ✅ 确定 | 用户可见的画布布局问题，两端共用 editor 包，问题在共享层 |
| 后端 | ✗ | MCP/WebSocket 不参与布局计算 |
| 数据库 | ✗ | 无数据持久化 |
| 网络 | ✗ | 非通信问题 |
| 其他 | ✗ | 非环境/配置问题 |

**结论**：前端领域，具体在 `@mermaid2aichat/editor` 包。

---

# L2 - 模块定位

方向切换涉及的功能模块：

| 模块 | 文件 | 关注点 | 可疑度 |
|------|------|--------|--------|
| **布局算法** | `dagre-layout.ts` | `layoutWithDagre` 计算节点位置 | ⭐⭐⭐ 最高 |
| 画布变更入口 | `graph-canvas.tsx` | `applyCanvasChange` 调用 layoutFn | ⭐⭐ |
| 节点标准化 | `graph-canvas-helpers.ts` | `mapNodeTypeForFlowchart` 处理节点 type/size | ⭐⭐ |
| 工具栏 UI | `toolbar.tsx` | 方向下拉框触发 `onDirectionChange` | ⭐ |

**排查顺序**：布局算法 → 画布变更入口 → 节点标准化 → 工具栏 UI

**结论**：核心可疑模块为布局算法（`dagre-layout.ts`），方向切换最终都走 `layoutWithDagre` 重算位置。

---

# L3 - 文件定位

## 关键文件

| 文件 | 行号 | 职责 | 关注点 |
|------|------|------|--------|
| `packages/editor/src/layouts/dagre-layout.ts` | 59-270 | `layoutWithDagre` 主函数 | 节点尺寸获取、dagre 初始尺寸、输出尺寸 |
| `packages/editor/src/layouts/dagre-layout.ts` | 304-317 | `getNodeSize` | subgraph vs 非 subgraph 的尺寸计算差异 |
| `packages/editor/src/graph-canvas.tsx` | 371-418 | `applyCanvasChange` | 方向切换时如何准备 nodes 传入 layoutFn |
| `packages/editor/src/graph-canvas.tsx` | 1511-1519 | `onDirectionChange` 回调 | 方向切换触发重布局的入口 |
| `packages/editor/src/graph-canvas-helpers.ts` | 87-95 | `mapNodeTypeForFlowchart` | subgraph 节点是否清理旧尺寸 |

## 方向切换数据流（已验证）

```
toolbar.tsx <select onChange>
  → graph-canvas.tsx onDirectionChange(dir)
    → setLocalDirection(dir)              // 更新 state
    → directionRef.current = dir           // 更新 ref（layoutFn 读此值）
    → onDirectionChange(dir)               // 通知外部
    → applyCanvasChange({
        nodes: nodesRef.current,           // ⚠️ 携带旧布局的 width/height
        edges: edgesRef.current,
        recalculate: { layout: true }
      })
      → mapNodeTypeForFlowchart(newNodes)  // subgraph 仅设 type，保留旧 width/height
      → sortNodesByParentOrder(newNodes)
      → layoutWithDagre(newNodes, edges, dir, metadata)
        → getNodeSize(node)                // ⚠️ subgraph 返回旧 width/height
        → g.setNode(id, { width, height }) // ⚠️ 旧尺寸作为 dagre 初始尺寸
        → dagre.layout(g)                  // dagre compound 只扩张不收缩
        → 输出位置/尺寸
```

---

# L4 - 代码定位

## 可疑代码 1：`getNodeSize`（根因所在）

`packages/editor/src/layouts/dagre-layout.ts:304-317`

```typescript
function getNodeSize(node: MermaidNode): { width: number; height: number } {
  // subgraph 节点需要更大尺寸以容纳子节点
  if (node.data.isSubgraph === true) {
    return {
      width: node.width ?? SUBGRAPH_DEFAULT_WIDTH,   // ⚠️ 使用旧布局的 width
      height: node.height ?? SUBGRAPH_DEFAULT_HEIGHT, // ⚠️ 使用旧布局的 height
    };
  }
  // 非 subgraph 节点：始终用 computeNodeSize 重新计算
  return computeNodeSize(node.data.shape ?? 'rect', node.data.label ?? node.id);
}
```

**问题**：subgraph 节点返回 `node.width`/`node.height`（上一次布局的输出值），而非 subgraph 节点始终重新计算。

## 可疑代码 2：`mapNodeTypeForFlowchart`

`packages/editor/src/graph-canvas-helpers.ts:87-95`

```typescript
export function mapNodeTypeForFlowchart(node: MermaidNode): MermaidNode {
  if (node.data.isSubgraph) {
    return { ...node, type: 'subgraph' };  // ⚠️ 保留旧 width/height
  }
  const { width, height } = computeNodeSize(node.data.shape ?? 'rect', node.data.label ?? node.id);
  return { ...node, type: 'default', width, height };  // 非 subgraph 重算
}
```

**问题**：subgraph 节点仅设置 `type`，保留 `node.width`/`node.height` 旧值。非 subgraph 节点重新计算。

## 可疑代码 3：dagre 节点设置（初始尺寸输入）

`packages/editor/src/layouts/dagre-layout.ts:83-90`

```typescript
for (const node of nodes) {
  const { width, height } = getNodeSize(node);  // subgraph 返回旧值
  g.setNode(node.id, { width, height });        // ⚠️ 旧值作为 dagre 初始尺寸
  if (node.parentId && nodeIds.has(node.parentId)) {
    g.setParent(node.id, node.parentId);
  }
}
```

## 可疑代码 4：dagre 输出尺寸读取

`packages/editor/src/layouts/dagre-layout.ts:112-125`

```typescript
for (const node of nodes) {
  const dagreNode = g.node(node.id);
  if (!dagreNode) continue;
  const nodeIsSubgraph = isSubgraph(node);
  const width = nodeIsSubgraph ? dagreNode.width : getNodeSize(node).width;
  const height = nodeIsSubgraph ? dagreNode.height : getNodeSize(node).height;
  // dagreNode.width/height 是 dagre 扩张后的尺寸（max(初始, 子节点包围盒)）
}
```

## 可疑代码 5：子节点居中分布（注释自证）

`packages/editor/src/layouts/dagre-layout.ts:210-213`

```typescript
// 调整子图位置和子节点相对位置（与 recalculateSubgraphSizes 统一）
// dagre 算的子节点位置基于 dagreNode.height 居中分布，
// 与 calculateSubgraphSize 算出的子图尺寸不匹配
```

**关键证据**：源码注释明确指出「dagre 算的子节点位置基于 dagreNode.height 居中分布」。当 `dagreNode.height` 被旧尺寸抬高时，子节点在过高的 subgraph 内居中分布，导致节点间距过大。

---

# L5 - 根因分析（五问法）

## 五问链

### Q1：为什么切换方向后节点距离过远？

**直接原因**：dagre 为 subgraph 计算的位置/尺寸过大，导致 subgraph 内的子节点在过大的空间内居中分布，视觉上节点间距远超 `nodesep=60`/`ranksep=120` 的正常值。

### Q2：为什么 subgraph 尺寸过大？

**因为** dagre compound 模式对父节点尺寸「只扩张不收缩」—— 父节点输出尺寸 = `max(初始尺寸, 子节点包围盒 + padding)`。当初始尺寸（旧方向的 subgraph 尺寸）大于新方向所需的子节点包围盒时，subgraph 输出尺寸被锁定在旧值，无法收缩。

### Q3：为什么初始尺寸是旧值？

**因为** `getNodeSize(node)` 对 subgraph 节点返回 `node.width ?? SUBGRAPH_DEFAULT_WIDTH`（第 308 行），而 `node.width` 是上一次 `layoutWithDagre` 的输出值（第 257 行 `width: size.width` 写回节点）。

方向切换时，`applyCanvasChange` 传入 `nodesRef.current`（携带旧布局的 width/height），`mapNodeTypeForFlowchart` 对 subgraph 仅设 `type` 不清理 width/height（第 88-89 行），`getNodeSize` 读取旧 width/height 作为 dagre 初始尺寸。

### Q4：为什么非 subgraph 节点不受影响？

**因为** `getNodeSize` 对非 subgraph 节点始终调用 `computeNodeSize(shape, label)` 重新计算（第 316 行），`mapNodeTypeForFlowchart` 也对非 subgraph 重新计算 width/height（第 93 行）。非 subgraph 节点尺寸由形状/标签决定，与方向无关，每次都是干净值。

subgraph 节点尺寸由子节点排列决定，与方向强相关（TB 方向 subgraph 窄高，LR 方向 subgraph 宽矮），但 `getNodeSize` 复用了旧方向的尺寸，导致新方向布局被旧尺寸污染。

### Q5：如何避免类似问题？

**根本原因**：`getNodeSize` 对 subgraph 节点复用旧布局产物（`node.width`/`node.height`）作为 dagre 初始尺寸，违反了「重布局应从干净状态开始」的原则。dagre compound 模式的「只扩张不收缩」特性将这一污染放大为可见的布局缺陷。

**预防措施**：
1. 重布局（`layoutWithDagre`）的输入尺寸应与方向无关，始终用默认值作为 dagre 初始尺寸，让 dagre 根据新方向的子节点排列自由扩张
2. subgraph 输出尺寸由 `calculateSubgraphSize` 基于子节点包围盒独立计算，不依赖 dagre 输出，确保两条路径（layoutWithDagre / recalculateSubgraphSizes）一致

---

# 根因总结

## 一句话根因

`getNodeSize` 对 subgraph 节点返回上一次布局的 `node.width`/`node.height` 作为 dagre 初始尺寸；dagre compound 模式「只扩张不收缩」导致方向切换时旧方向的大尺寸成为新方向的下限，subgraph 被迫保持过大尺寸，子节点在过大空间内居中分布，节点间距异常。

## 污染传播链

```
首次布局(TB): subgraph 输出 width=320, height=500（窄高，适合 TB）
  → 写回 node.width=320, node.height=500
方向切换(TB→LR):
  → nodesRef.current 携带 width=320, height=500
  → mapNodeTypeForFlowchart 保留旧值（subgraph 不重算）
  → getNodeSize 返回 width=320, height=500
  → g.setNode(subgraph, { width:320, height:500 })  ← 旧尺寸作为初始
  → dagre.layout:
      子节点在 LR 方向排列，包围盒 = 500(宽) x 200(高)
      subgraph 输出 = max(初始, 子节点包围盒+padding)
                    = max(320x500, 500x200+padding)
                    = max(320,500) x max(500,200+padding)
                    = 500 x 500  ← height 被旧值 500 锁定！
  → 子节点在 500 高的 subgraph 内居中分布
  → 视觉效果：节点垂直间距远超 nodesep=60，连线异常长
```

## 为什么 TB→LR 和 LR→TB 都出现

- TB→LR：旧 subgraph 窄高（height 大），LR 方向需要宽矮 → height 被旧值锁定，subgraph 过高
- LR→TB：旧 subgraph 宽矮（width 大），TB 方向需要窄高 → width 被旧值锁定，subgraph 过宽
- 任意切换：旧方向的「长边」成为新方向的「下限」，subgraph 在新方向上至少有一维过大

---

# 修复方案

## 核心思路

`getNodeSize` 对 subgraph 节点不再复用 `node.width`/`node.height`（旧布局产物），而是始终返回 `SUBGRAPH_DEFAULT_WIDTH`/`SUBGRAPH_DEFAULT_HEIGHT` 作为 dagre 初始尺寸。

这与非 subgraph 节点的处理方式对齐（非 subgraph 始终用 `computeNodeSize` 重算，不复用旧值），让 dagre 从干净的最小尺寸开始，根据新方向的子节点排列自由扩张。

subgraph 的最终输出尺寸仍由 `calculateSubgraphSize`（第 339-353 行）基于子节点包围盒独立计算，不依赖 dagre 输出，确保正确。

## 方案对比

| 方案 | 可行性 | 优点 | 缺点 |
|------|--------|------|------|
| **A. `getNodeSize` 对 subgraph 始终返回默认值**（推荐） | ✓ | 修复根因，对齐非 subgraph 行为，改动最小（1 处函数体），不影响 drag 路径 | 无 |
| B. `applyCanvasChange` 中清除 subgraph 旧 width/height | ✓ | 在调用入口清理 | 治标不治本，layoutWithDagre 仍依赖外部清理才能正确工作，违反单一职责 |
| C. `mapNodeTypeForFlowchart` 中清除 subgraph 旧 width/height | ✓ | 在节点标准化阶段清理 | 同 B，且 mapNodeTypeForFlowchart 职责是 type 映射，不应承担尺寸清理 |
| D. 在 dagre-layout 开头预处理清除所有 subgraph 的 width/height | ✓ | 集中处理 | 多一次遍历，且 `getNodeSize` 仍保留「复用旧值」的隐患逻辑 |

**选择方案 A**：直接修复 `getNodeSize` 的根因逻辑，让布局函数自身对脏输入鲁棒，而非依赖调用方清理。

## 修复细节

### 改动 1（核心）：`getNodeSize` — subgraph 始终用默认值

`packages/editor/src/layouts/dagre-layout.ts:304-317`

```typescript
function getNodeSize(node: MermaidNode): { width: number; height: number } {
  // subgraph 节点：始终用默认尺寸作为 dagre 初始尺寸
  // dagre compound 模式会自动扩张父节点以包含子节点，初始值仅作为最小下限
  // 不使用 node.width/height 旧值 —— 旧值是上一次布局的产物，与方向强相关
  // （TB 方向 subgraph 窄高，LR 方向宽矮），复用旧值会导致方向切换时旧尺寸
  // 成为新方向的下限（dagre 只扩张不收缩），subgraph 被迫保持过大尺寸，
  // 子节点在过大空间内居中分布，节点间距异常
  if (node.data.isSubgraph === true) {
    return {
      width: SUBGRAPH_DEFAULT_WIDTH,
      height: SUBGRAPH_DEFAULT_HEIGHT,
    };
  }

  // 非 subgraph 节点：始终用 computeNodeSize 重新计算
  // 确保 node.width/height 与 ShapeRenderer 的渲染尺寸一致
  // shape/label 为 optional（边规则节点不携带），用默认值 resolve（与 shape-boundary.ts / 序列化层一致）
  return computeNodeSize(node.data.shape ?? 'rect', node.data.label ?? node.id);
}
```

**变更点**：第 308-309 行 `node.width ?? SUBGRAPH_DEFAULT_WIDTH` → `SUBGRAPH_DEFAULT_WIDTH`，`node.height ?? SUBGRAPH_DEFAULT_HEIGHT` → `SUBGRAPH_DEFAULT_HEIGHT`。

### 改动 2（一致性）：空 subgraph 输出尺寸用默认值

`packages/editor/src/layouts/dagre-layout.ts:173-180`

```typescript
if (directChildren.length === 0) {
  // 空子图使用默认尺寸（不复用旧布局产物，与 getNodeSize 保持一致）
  subgraphSizeMap.set(node.id, {
    width: SUBGRAPH_DEFAULT_WIDTH,
    height: SUBGRAPH_DEFAULT_HEIGHT,
  });
  continue;
}
```

**变更点**：第 176-177 行 `node.width ?? SUBGRAPH_DEFAULT_WIDTH` → `SUBGRAPH_DEFAULT_WIDTH`，`node.height ?? SUBGRAPH_DEFAULT_HEIGHT` → `SUBGRAPH_DEFAULT_HEIGHT`。

**理由**：空 subgraph 无子节点，不会触发「节点间距过大」，但旧尺寸会作为该 subgraph 的渲染尺寸，可能挤压同级节点。统一用默认值，与 `getNodeSize` 一致。

### 不改动的部分

| 代码位置 | 原因 |
|----------|------|
| `getChildSize`（第 365-379 行）fallback `child.width ?? DEFAULT` | 被 `recalculateSubgraphSizes`（drag 路径）复用，drag 时需要读取子图当前实际尺寸计算父图包围盒，不能改为默认值 |
| `mapNodeTypeForFlowchart`（第 88-89 行）subgraph 保留旧 width/height | 改为方案 A 后，`getNodeSize` 不再读 `node.width`，`mapNodeTypeForFlowchart` 保留与否不影响布局正确性；且 React Flow 需要 width/height 进行渲染，清除会导致渲染前尺寸为 undefined |
| `calculateSubgraphSize`（第 339-353 行） | 输出尺寸算法正确，基于子节点包围盒独立计算，不依赖旧值 |
| 第 116-118 行 subgraph 输出用 `dagreNode.width/height` | dagre 扩张后的尺寸 = max(默认值, 子节点包围盒)，方案 A 后默认值不再被旧值污染，dagre 输出正确 |

## 修复后的数据流

```
首次布局(TB): subgraph 输出 width=320, height=500
  → 写回 node.width=320, node.height=500
方向切换(TB→LR):
  → nodesRef.current 携带 width=320, height=500
  → mapNodeTypeForFlowchart 保留旧值（不影响，getNodeSize 不再读）
  → getNodeSize 返回 width=300, height=200（默认值）  ← 修复：干净初始
  → g.setNode(subgraph, { width:300, height:200 })    ← 默认值作为初始
  → dagre.layout:
      子节点在 LR 方向排列，包围盒 = 500(宽) x 200(高)
      subgraph 输出 = max(300x200, 500x200+padding)
                    = 500 x (200+padding)  ← 正确：按新方向子节点排列扩张
  → calculateSubgraphSize 基于子节点包围盒计算最终尺寸 = 500 x (200+2*padding+title)
  → 子节点在正确尺寸的 subgraph 内分布，间距正常 ✓
```

---

# 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/layouts/dagre-layout.ts` | 修改 | `getNodeSize` subgraph 返回默认值；空 subgraph 输出默认值 | editor/layouts |

---

# 验证计划

## 1. 单元测试（新增）

新增 `packages/editor/test/layouts/dagre-layout.test.ts`：

| 测试用例 | 验证点 |
|----------|--------|
| TB → LR 切换后 subgraph 高度不大于 TB 方向 | 旧 height 不作为新方向下限 |
| LR → TB 切换后 subgraph 宽度不大于 LR 方向 | 旧 width 不作为新方向下限 |
| 多 subgraph 嵌套方向切换 | 嵌套 subgraph 尺寸正确 |
| 无 subgraph 图方向切换 | 回归保护，间距不变 |
| 空子图方向切换 | 空子图用默认尺寸 |
| 子节点间距 ≤ nodesep + 容差 | 节点不过远 |

## 2. 回归测试

```bash
# 全量类型检查
pnpm --filter @mermaid2aichat/editor typecheck
pnpm --filter @mermaid2aichat/web-editor typecheck
pnpm --filter @mermaid2aichat/vscode-extension typecheck

# 全量测试
pnpm test
```

## 3. 人工验证（双端）

- web-editor：打开含 subgraph 的图，在 toolbar 切换 TB↔LR↔BT↔RL，观察节点间距正常
- vscode-extension：同样验证

## 4. 子 Agent 验证

使用 graph-theory-fractal 技能验证：
- 数据流无断裂：方向切换 → applyCanvasChange → layoutWithDagre → getNodeSize（默认值）→ dagre 扩张 → calculateSubgraphSize 输出
- 无循环依赖
- 单一数据源：subgraph 输出尺寸唯一由 calculateSubgraphSize 计算

---

# 评审检查点

- [x] 设计符合「做最对的，不做最简单的」— 修复 `getNodeSize` 根因逻辑，而非在调用方清理
- [x] 设计不引入 fallback 掩盖缺陷 — 直接修复初始尺寸来源，无 fallback
- [x] 设计不破坏单一数据源 — subgraph 输出尺寸仍由 `calculateSubgraphSize` 唯一计算
- [x] 设计不保留过渡期代码 — 直接到位，无过渡逻辑
- [x] 设计与现有架构无冲突 — 仅修改 `getNodeSize` 函数体 + 空子图尺寸，不影响 drag 路径（`getChildSize` 不变）
- [x] 覆盖所有方向切换组合 — 任意方向切换的根因相同（旧尺寸作为 dagre 下限），方案 A 统一修复
- [x] 不影响非 subgraph 节点 — 非 subgraph 路径不变
- [x] 不影响 drag 路径 — `recalculateSubgraphSizes` 使用 `getChildSize`（读 `child.width`），未修改

---

# 风险与豁免

## 风险

1. **drag 路径**：`recalculateSubgraphSizes` 通过 `getChildSize` 读取 `child.width`（未修改），drag 时子图尺寸仍为当前渲染尺寸，不受影响。
2. **React Flow 渲染**：`mapNodeTypeForFlowchart` 保留 subgraph 旧 width/height，React Flow 在布局完成前用旧值渲染，布局完成后用新值渲染，可能有一帧闪烁。但这是现有行为，非本次引入。
3. **嵌套 subgraph**：`getChildSize` 在 `layoutWithDagre` 中传入 `subgraphSizeMap`，优先读已计算值；fallback 读 `child.width`（仅 orphan 边界情况）。方案 A 后 `getNodeSize` 不再读 `node.width`，但 `getChildSize` 的 fallback 仍读 `child.width` —— 这是 drag/shared 逻辑，保持不变。

## 豁免

无豁免。本次修改在 `@mermaid2aichat/editor` 共享层，两端自动同步，符合 client-sync-standards。

---

# 实施记录

## 状态
[已执行]

## 实施结果

- [x] `dagre-layout.ts` getNodeSize（第 309-322 行）：subgraph 分支返回 `SUBGRAPH_DEFAULT_WIDTH/HEIGHT`，不再读 `node.width`/`node.height`
- [x] `dagre-layout.ts` 空 subgraph（第 173-180 行）：使用 `SUBGRAPH_DEFAULT_WIDTH/HEIGHT`，不再读 `node.width`/`node.height`
- [x] `dagre-layout.ts` 文件头 JSDoc（第 13 行）：更新「动态节点尺寸」描述，反映修复后的尺寸来源
- [x] `dagre-layout.ts` getNodeSize JSDoc（第 293-308 行）：更新 subgraph 分支说明，记录不复用旧值的原因
- [x] `test/layouts/dagre-layout.test.ts` 新增 9 个单元测试
- [x] editor typecheck 通过
- [x] serializer typecheck 通过
- [x] web-editor typecheck 通过
- [x] vscode-extension typecheck 通过
- [x] editor 全量测试通过（119 tests：9 新增 + 79 edit + 31 render）
- [x] serializer 全量测试通过（947 tests，无回归）

## 测试覆盖详情（9 用例）

1. subgraph 携带极端旧 width/height 时，LR 布局输出不应被旧值锁定 ✓
2. subgraph 携带极端旧 width/height 时，TB 布局输出不应被旧值锁定 ✓
3. TB → LR 方向切换：LR 的 subgraph 高度小于 TB 的 subgraph 高度（旧 height 不作为下限）✓
4. LR → TB 方向切换：TB 的 subgraph 宽度小于 LR 的 subgraph 宽度（旧 width 不作为下限）✓
5. TB → LR → TB 往返切换：subgraph 尺寸稳定不增长 ✓
6. 空 subgraph 方向切换：使用默认尺寸 300x200，不携带旧值 ✓
7. 嵌套 subgraph 方向切换：内层旧尺寸不污染外层布局 ✓
8. 无 subgraph 的图方向切换：节点尺寸不受影响（回归保护）✓
9. subgraph 子节点间距：LR 方向不应因旧 TB 尺寸导致垂直间距过大 ✓

## 子 Agent 验证结论

使用图论分析方法独立验证，结论：**实现正确，可以确认完成**。

- 数据流无断裂：方向切换 → applyCanvasChange → layoutWithDagre → getNodeSize（默认值）→ dagre 扩张 → calculateSubgraphSize 输出，全链路畅通
- 单一数据源保持：subgraph 输出尺寸唯一由 calculateSubgraphSize → subgraphSizeMap 计算
- 未修改路径安全：drag 路径（getChildSize）、mapNodeTypeForFlowchart、recalculateSubgraphSizes 均未受影响
- 设计文档完全一致：两处改动与设计逐字对应，无多余/遗漏改动
- 无 fallback 掩盖缺陷，无过渡期代码
- 嵌套 subgraph 正确：自底向上计算 + subgraphSizeMap 优先读取机制保证
