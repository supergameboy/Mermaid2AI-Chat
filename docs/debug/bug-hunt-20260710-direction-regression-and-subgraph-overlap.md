# BUG 修复方案：方向回退 + 子图重叠

## 状态
[已执行]

## 背景

用户报告两个 BUG：

1. **方向回退**：flowchart 切换为 LR/RL/BT 等方向后，拖动或编辑画布时，Mermaid 代码框显示的方向回退为 TB。默认图即可复现。
2. **子图重叠**：画布布局的子图边界检测有问题，一些情况下 sibling 子图之间有重叠。默认图即可复现。

---

## BUG 1：方向回退为 TB

### 根因

**数据流断点**：`emitCanvasChange` 生成最新的 mermaid 代码（含新方向 LR），但未将 `rawCode` 写入 `CanvasState`，导致服务端 `updateActiveCanvas` 保留旧 `rawCode`（含旧方向 TB），广播回客户端后覆盖本地代码。

**完整链路**：

```
用户切换方向 LR
  → applyCanvasChange (graph-canvas.tsx:340)
    → buildCanvasState (graph-canvas.tsx:288-295)
      → 构造 canvas：{ diagramType, nodes, edges, direction: 'LR', needsLayout: false }
      → ❌ 未包含 rawCode 字段
    → emitCanvasChange(canvas) (canvas-emitter.ts:127)
      → codeConverter.canvasToCode(canvas) → mermaid = "flowchart LR\n  ..."
      → extractSnapshot(canvas) (canvas-emitter.ts:164)
        → canvas.rawCode === undefined → ❌ snapshot 不含 rawCode
      → payload = { snapshot, fullState: canvas, mermaid }
      → 返回 mermaid
    → setMermaidCode(mermaid) → ✅ 本地代码框显示 LR
  → sendCanvasChange(payload) (use-websocket.ts:152)
    → msg = { type: 'canvas_edit', payload: payload.fullState }
    → ❌ fullState.rawCode === undefined，发送的 canvas 不含 rawCode

服务端收到 canvas_edit
  → updateActiveCanvas (store.ts:357-367)
    → direction: canvas.direction ?? currentCanvas.direction → ✅ 更新为 LR
    → rawCode: canvas.rawCode !== undefined ? ... : {} → ❌ rawCode 未更新，保留旧值 (TB)
  → 广播 canvas_update（排除发送方）
    → ❌ 广播的 rawCode 仍为旧值 (TB)

客户端收到 canvas_update
  → useSyncedMermaidCode (use-synced-mermaid-code.ts:54-61)
    → syncedRawCode = syncCanvas.rawCode → 旧值 (TB)
    → nextCode = syncedRawCode ?? canvasToCode → 使用旧值 (TB)
    → nextCode (TB) !== lastLocalCodeRef.current (LR) → ❌ 更新为 TB
    → setMermaidCodeState(TB) → ❌ 代码框显示 TB
```

### 修复方案

在 `emitCanvasChange` 中，将序列化生成的 mermaid 代码写入 `canvas.rawCode`，使服务端同步更新 `rawCode`。

#### 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/services/canvas-emitter.ts` | 修改 | emitCanvasChange 写入 rawCode | editor |

#### 接口签名变更

无接口签名变更。`CanvasEmitter.emitCanvasChange` 的签名不变，内部行为调整。

#### 修改详情

**文件**：`packages/editor/src/services/canvas-emitter.ts`
**函数**：`emitCanvasChange`（第 127-145 行）

**当前代码**：
```typescript
emitCanvasChange(canvas: CanvasState): string {
  const serializeResult = codeConverter.canvasToCode(canvas);
  const mermaid = serializeResult.mermaid;
  const snapshot = extractSnapshot(canvas);
  const payload: CanvasChangePayload = {
    snapshot,
    fullState: canvas,
    mermaid,
  };
  onCanvasChange(payload);
  return mermaid;
}
```

**修改后**：
```typescript
emitCanvasChange(canvas: CanvasState): string {
  const serializeResult = codeConverter.canvasToCode(canvas);
  const mermaid = serializeResult.mermaid;

  // 将序列化代码写入 canvas.rawCode，使服务端同步更新 rawCode
  // 不写入则服务端保留旧 rawCode（含旧方向），广播回客户端覆盖本地新代码
  const canvasWithCode: CanvasState = isGraphCanvasState(canvas)
    ? { ...canvas, rawCode: mermaid }
    : canvas;

  const snapshot = extractSnapshot(canvasWithCode);
  const payload: CanvasChangePayload = {
    snapshot,
    fullState: canvasWithCode,
    mermaid,
  };
  onCanvasChange(payload);
  return mermaid;
}
```

**修复效果**：
1. `fullState.rawCode = mermaid`（含新方向 LR）
2. `extractSnapshot` 检测到 `canvas.rawCode` 已定义 → snapshot 包含 `rawCode`
3. 服务端 `updateActiveCanvas` 更新 `rawCode` 为新值
4. 广播的 `rawCode` 含新方向 LR
5. 客户端 `useSyncedMermaidCode` 收到 `syncedRawCode`（LR）
6. `nextCode` (LR) == `lastLocalCodeRef.current` (LR) → 跳过更新 → ✅ 无回退

#### 附带修复：统一默认方向值

**问题**：Serializer 层默认 `'TB'`，其他层默认 `'TD'`，`normalizeDirection` 将 `'TD'` → `'TB'`。

**决策**：统一为 `'TB'`（对齐 Mermaid 官方内部行为和 `normalizeDirection`）。

| 文件路径 | 行号 | 当前值 | 修改为 |
|---------|------|--------|--------|
| `packages/server/src/store.ts` | 137 | `'TD'` | `'TB'` |
| `packages/server/src/persistence.ts` | 240 | `'TD'` | `'TB'` |
| `packages/server/src/bus/handlers/create-view-handler.ts` | 36 | `'TD'` | `'TB'` |
| `packages/web-editor/src/store.ts` | 45, 49, 115, 127 | `'TD'` | `'TB'` |
| `packages/editor/src/services/canvas-emitter.ts` | 173 | `'TD'` | `'TB'` |
| `packages/editor/src/graph-canvas.tsx` | 951 | `'TD'` | `'TB'` |
| `packages/editor/src/layouts/dagre-layout.ts` | 65 | `'TD'` | `'TB'` |
| `packages/editor/src/layouts/index.ts` | 47 | `'TD'` | `'TB'` |
| `packages/vscode-extension/src/panel-manager.ts` | 71, 74, 78, 87 | `'TD'` | `'TB'` |
| `packages/vscode-extension/webview/src/App.tsx` | 73, 77, 81, 93 | `'TD'` | `'TB'` |

---

## BUG 2：子图重叠

### 根因

**两个独立问题叠加**：

1. **偏移调整移动子图位置**（dagre-layout.ts:220-244）：布局后对每个子图独立计算偏移量，移动子图位置以对齐内容包围盒。不同子图的偏移量不同，破坏了 dagre compound 布局的 sibling 非重叠保证。
2. **实际尺寸大于 dagre 输入尺寸**：dagre 使用默认 300×200 定位 sibling 子图，但 `calculateSubgraphSize` 算出的实际尺寸可能远大于 300×200，导致子图超出 dagre 分配的空间与相邻子图重叠。

**偏移逻辑分析**（dagre-layout.ts:220-244）：

```typescript
// 子节点在子图内的相对坐标
const offsetX = minX - SUBGRAPH_HORIZONTAL_PADDING;
const offsetY = minY - SUBGRAPH_TITLE_HEIGHT - SUBGRAPH_VERTICAL_PADDING;

// 移动子图位置（破坏 dagre 非重叠布局）
relativePositions.set(node.id, {
  ...subgraphPos,
  x: subgraphPos.x + offsetX,  // ← 子图位置漂移
  y: subgraphPos.y + offsetY,
});

// 反向移动子节点（保持绝对位置不变）
for (const child of directChildren) {
  relativePositions.set(child.id, {
    ...childPos,
    x: childPos.x - offsetX,
    y: childPos.y - offsetY,
  });
}
```

**问题**：子图位置按各自子节点包围盒独立偏移，不同 sibling 子图的偏移量不同 → 位置漂移各异 → 破坏非重叠。

`recalculateSubgraphSizes`（dagre-layout.ts:541-548）有完全相同的偏移逻辑，拖拽路径同样存在重叠风险。

### 修复方案

**策略**：分两步修复。

**第一步**（核心修复）：移除子图位置偏移，改为只调整子节点相对坐标使内容居中。子图保持在 dagre 分配的位置，不再独立漂移。

**第二步**（尺寸修正）：将实际子图尺寸回传 dagre 重新布局，使 sibling 间距匹配实际尺寸。

#### 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/layouts/dagre-layout.ts` | 修改 | 移除子图位置偏移 + 两阶段布局 | editor |

#### 修改详情

##### 第一步：移除子图位置偏移

**文件**：`packages/editor/src/layouts/dagre-layout.ts`
**函数**：`layoutWithDagre`（第 149-245 行的子图尺寸计算循环）

**修改前**（第 220-244 行）：
```typescript
if (!Number.isFinite(minX) || !Number.isFinite(minY)) continue;

const offsetX = minX - SUBGRAPH_HORIZONTAL_PADDING;
const offsetY = minY - SUBGRAPH_TITLE_HEIGHT - SUBGRAPH_VERTICAL_PADDING;

// 移动子图位置
const subgraphPos = relativePositions.get(node.id);
if (subgraphPos) {
  relativePositions.set(node.id, {
    ...subgraphPos,
    x: subgraphPos.x + offsetX,
    y: subgraphPos.y + offsetY,
  });
}

// 反向移动子节点
for (const child of directChildren) {
  const childPos = relativePositions.get(child.id);
  if (!childPos) continue;
  relativePositions.set(child.id, {
    ...childPos,
    x: childPos.x - offsetX,
    y: childPos.y - offsetY,
  });
}
```

**修改后**：
```typescript
if (!Number.isFinite(minX) || !Number.isFinite(minY)) continue;

// 子图位置保持 dagre 分配值，不独立偏移
// 仅调整子节点相对坐标，使内容在子图内按 padding 居中
const adjustX = SUBGRAPH_HORIZONTAL_PADDING - minX;
const adjustY = SUBGRAPH_TITLE_HEIGHT + SUBGRAPH_VERTICAL_PADDING - minY;

for (const child of directChildren) {
  const childPos = relativePositions.get(child.id);
  if (!childPos) continue;
  relativePositions.set(child.id, {
    ...childPos,
    x: childPos.x + adjustX,
    y: childPos.y + adjustY,
  });
}
```

**效果**：子图不再漂移，dagre 的 sibling 非重叠布局保持不变。子节点在子图内按 padding 居中。

**注意**：此修改改变了子节点的绝对位置（子图不动 + 子节点相对坐标变了）。这是正确的——dagre 的初始子节点位置基于 300×200 默认尺寸，实际子图更大，子节点需要重新定位到正确的 padding 位置。

##### 同步修改 recalculateSubgraphSizes

**文件**：`packages/editor/src/layouts/dagre-layout.ts`
**函数**：`recalculateSubgraphSizes`（第 539-558 行）

**修改前**：
```typescript
const offsetX = minX - SUBGRAPH_HORIZONTAL_PADDING;
const offsetY = minY - SUBGRAPH_TITLE_HEIGHT - SUBGRAPH_VERTICAL_PADDING;

// 移动子图位置
subgraph.position = {
  x: subgraph.position.x + offsetX,
  y: subgraph.position.y + offsetY,
};

// 反向移动子节点
for (const childId of childIds) {
  const child = nodeMap.get(childId);
  if (!child) continue;
  child.position = {
    x: child.position.x - offsetX,
    y: child.position.y - offsetY,
  };
}
```

**修改后**：
```typescript
// 子图位置不变，仅调整子节点相对坐标使内容居中
const adjustX = SUBGRAPH_HORIZONTAL_PADDING - minX;
const adjustY = SUBGRAPH_TITLE_HEIGHT + SUBGRAPH_VERTICAL_PADDING - minY;

for (const childId of childIds) {
  const child = nodeMap.get(childId);
  if (!child) continue;
  child.position = {
    x: child.position.x + adjustX,
    y: child.position.y + adjustY,
  };
}
```

##### 第二步：两阶段布局 — 扁平图重跑（解决尺寸大于默认导致的重叠）

**问题**：即使子图不漂移，如果实际尺寸远大于 300×200，dagre 分配的 sibling 间距不足以容纳实际尺寸，仍会重叠。

**根因深化（实现时发现）**：最初方案是在原 compound 图上用 `setNode` 设置实际尺寸后重跑 dagre。但 **dagre compound 模式会根据子节点包围盒重新计算父节点尺寸，忽略通过 `setNode` 设置的 width/height**。重跑后 dagre 会重新排列子节点并计算出比我们更小的父节点尺寸，sibling 间距基于 dagre 的较小尺寸，而渲染用较大尺寸 → 仍然重叠。

实测数据（RL 方向，3 个 sibling subgraph 各含 5 子节点）：
- 我们计算的尺寸：606×484
- dagre compound 重跑后实际尺寸：636×416（高度 416 < 484）
- dagre 按 416 高度做 sibling 间距 → 渲染用 484 → 48px 重叠

**修正方案**：第二阶段构建**扁平图**（`compound: false`），只包含根级节点（无 parentId），用第一阶段计算的实际尺寸。dagre 对扁平节点直接使用我们设置的尺寸做 sibling 间距，无 compound 重新计算。

**文件**：`packages/editor/src/layouts/dagre-layout.ts`
**函数**：`layoutWithDagre`

**实现逻辑**（在第一阶段子图尺寸计算完成后）：

```typescript
// 第二阶段：用实际子图尺寸构建扁平图（无 compound 关系）重跑 dagre
const needsRerun = [...subgraphSizeMap.entries()].some(([id, size]) => {
  const dagreNode = g.node(id);
  if (!dagreNode) return false;
  return size.width > dagreNode.width || size.height > dagreNode.height;
});

if (needsRerun) {
  // 构建 childId → rootId 映射（沿 parentId 链回溯到根）
  const rootOf = new Map<string, string>();
  for (const node of nodes) {
    let current: MermaidNode | undefined = node;
    while (current?.parentId) {
      const parent = nodes.find((n) => n.id === current!.parentId);
      if (!parent) break;
      current = parent;
    }
    if (current) rootOf.set(node.id, current.id);
  }

  // 扁平图：只含根级节点，用实际尺寸
  const flatGraph = new dagre.graphlib.Graph({ compound: false });
  flatGraph.setGraph({ rankdir, ranksep, nodesep, marginx, marginy, edgesep, acyclicer });
  flatGraph.setDefaultEdgeLabel(() => ({}));

  const rootNodes = nodes.filter((n) => !n.parentId);
  for (const node of rootNodes) {
    const size = isContainerNode(node)
      ? (subgraphSizeMap.get(node.id) ?? getNodeSize(node))
      : getNodeSize(node);
    flatGraph.setNode(node.id, { width: size.width, height: size.height });
  }

  // 跨根边：child → root 映射，跳过同根边
  for (const edge of edges) {
    if (edge.source === edge.target) continue;
    const sourceRoot = rootOf.get(edge.source);
    const targetRoot = rootOf.get(edge.target);
    if (!sourceRoot || !targetRoot || sourceRoot === targetRoot) continue;
    if (flatGraph.hasNode(sourceRoot) && flatGraph.hasNode(targetRoot)) {
      flatGraph.setEdge(sourceRoot, targetRoot, {});
    }
  }

  dagre.layout(flatGraph);

  // 只更新根级节点位置，子节点相对位置保持第一阶段值
  for (const node of rootNodes) {
    const dn = flatGraph.node(node.id);
    if (!dn) continue;
    const size = isContainerNode(node)
      ? (subgraphSizeMap.get(node.id) ?? getNodeSize(node))
      : getNodeSize(node);
    relativePositions.set(node.id, {
      x: dn.x - size.width / 2,
      y: dn.y - size.height / 2,
    });
  }
}
```

**正确性**：子节点的相对位置是相对于父 subgraph 左上角的偏移，不随父 subgraph 绝对位置变化而变化。父 subgraph 在第二阶段获得正确的 sibling 间距，子节点保持第一阶段的居中位置。

**关键修正（实现时发现）**：最初方案仅在 `needsRerun`（实际尺寸 > dagre 尺寸）时触发第二阶段。但实测发现 **dagre compound 模式的 sibling 间距在所有情况下都不可靠**——即使 dagre 尺寸 ≥ 我们的尺寸，仍可能出现重叠（默认图 4 个 sibling subgraph 全部重叠）。

修正为：**只要根级节点 ≥2 个就始终运行第二阶段**。dagre compound 模式仅用于获取子节点相对位置（第一阶段），sibling 间距完全由扁平图决定（第二阶段）。

---

## 验证结果

### BUG 1 验证（方向回退）— ✅ 通过

浏览器实测（http://localhost:5173/Mermaid2AI-Chat/ 默认图）：

| 方向 | 拖动前代码 | 拖动后代码 | 结果 |
|------|-----------|-----------|------|
| LR | `flowchart LR` | `flowchart LR` | ✅ 不回退 |
| RL | `flowchart RL` | `flowchart RL` | ✅ 不回退 |
| BT | `flowchart BT` | `flowchart BT` | ✅ 不回退 |

### BUG 2 验证（子图重叠）— ✅ 通过

浏览器实测根级 subgraph 边界（4 个 sibling subgraph）：

| 方向 | 相邻 subgraph 间距 | 结果 |
|------|-------------------|------|
| TB | GAME_TOOLS→SKILL_GAME: 60px, SKILL_GAME→TEMPLATE_TOOLS: 60px, TEMPLATE_TOOLS→PATH_DISTINCT: 60px | ✅ 无重叠 |
| LR | 60px / 60px / 60px | ✅ 无重叠 |
| RL | 60px / 60px / 60px | ✅ 无重叠 |
| BT | 60px / 60px / 60px | ✅ 无重叠 |

所有方向 sibling 间距均为 60px（= NODE_SEP），无重叠。

### 单元测试 — ✅ 通过

```
pnpm --filter @mermaid2aichat/editor test
Test Files  17 passed (17)
     Tests  448 passed (448)
```

含 14 个 dagre-layout 测试（方向切换尺寸稳定性 + sibling 非重叠，覆盖 TB/LR/BT/RL + 嵌套场景）。

### 类型检查 — ✅ 通过

```
pnpm --filter @mermaid2aichat/editor typecheck     # 通过（含预先存在错误修复）
pnpm --filter @mermaid2aichat/web-editor typecheck  # 通过
pnpm --filter @mermaid2aichat/vscode-extension typecheck  # 通过
pnpm --filter @mermaid2aichat/vscode-extension build  # 构建成功
```

预先存在的 TSC 错误（`flowchart-node.tsx`、`nodes/index.ts`、`mindmap-nodes.tsx`、`architecture-nodes.tsx` 的 `selected: boolean` 与 React Flow `NodeProps.selected?: boolean | undefined` 不匹配）已修复：
- `architecture-nodes.tsx`：`selected: boolean` → `selected?: boolean`
- `flowchart-node.tsx` / `mindmap-nodes.tsx`：解构添加 `selected = false` 默认值

---

## 双端同步检查

BUG 1 的默认方向统一涉及 `vscode-extension`，必须同步修改：

- [ ] `packages/vscode-extension/src/panel-manager.ts` 的 'TD' → 'TB'
- [ ] `packages/vscode-extension/webview/src/App.tsx` 的 'TD' → 'TB'
- [ ] 运行 `pnpm --filter @mermaid2aichat/vscode-extension typecheck`
- [ ] 运行 `pnpm --filter @mermaid2aichat/vscode-extension build`

---

## 评审记录

- 评审时间：待评审
- 评审结论：待评审
