# SequenceCanvas 与 GraphCanvas 统一化重构设计文档

## 状态

[已执行] — 11 步实现 + 2 处设计偏差修订全部完成并通过验证。

修订历程：
- 初版 11 步实现完成（步骤 0-10），双端 typecheck + 全量测试通过
- 用户验收发现 2 处设计偏差（SequenceBackground 不跟随缩放、SequenceMiniMap 简化线框图），回设计阶段修订（决策 7/8）
- 修订实现完成：背景移到 transform group 内部跟随缩放、minimap 改为节点 rect + viewport mask
- 验证：editor/web-editor/vscode-extension typecheck PASS、vscode-extension build SUCCESS、全量测试 1483 passed（serializer 1004 + server 36 + editor 443）

## 背景

SequenceCanvas（时序图画布）与 GraphCanvas（流程图画布）存在架构不一致和 4 个特性缺失：

### 1. 架构不一致：部分同步化过渡态

SequenceCanvas 的 13 处 handler 仍用 `setTimeout(() => notifyUpdate(), 0)` 延迟通知模式，而 GraphCanvas 已在 Stage 7 全部同步化（删除 22 处 setTimeout，引入统一 `applyCanvasChange` 入口）。SequenceCanvas 处于"部分同步化"过渡态（handleCodeChange 已同步，其他 13 处未同步），违反 institution.md 第 1.10 条"禁止过渡期代码"原则。

**证据**：grep `setTimeout\s*\(\s*\(\s*\)\s*=>\s*notifyUpdate` 命中 13 行（L433/441/452/461/470/479/486/493/500/519/565/706/725）。

### 2. 4 个特性缺失

| 特性 | SequenceCanvas 现状 | GraphCanvas 现状 |
|------|---------------------|------------------|
| 画布斑点背景 | `background: '#fafafa'` 纯色硬编码（L828） | `<Background />` Dots variant，CSS 变量控制暗色 |
| MiniMap 缩略图 | 无 | `<MiniMap />` React Flow 内置 |
| 切换代码/类型重置视图 | `resetViewport` 定义但从未调用，无 fitView | 重布局后 `setCenter` 居中起点节点 |
| 暗色模式 | 三重缺失：Toolbar 未透传 darkMode + 8 个渲染组件全部硬编码颜色 + 时序图专属语义色变量未定义 | Toolbar 透传 + `.dark .react-flow__*` CSS 规则 |

**目标**：对齐 GraphCanvas 架构模式 + 补齐 4 个特性，消除过渡期代码，实现双端体验一致。

## 用户决策（已通过 AskUserQuestion 确认）

1. **重构范围**：纳入 setTimeout 同步化改造（13 处 + 4 个特性同 PR）
2. **视图重置策略**：fitView 整体可见（根据 layout.bounds 自适应缩放，使整图居中可见）— 与 GraphCanvas 的 setCenter 居中起点节点模式不同，是用户明确选择的差异化方案
3. **MiniMap 交互**：仅展示（缩略图 + viewport 框，不响应点击/拖拽）— 自研 SVG 实现，天然 display-only

> 注：用户提到"GraphCanvas的minimap当前也是仅展示"。实际 GraphCanvas 的 `<MiniMap />` 无 props，按 React Flow v12 默认是交互式（panOnDrag/zoomable/pannable=true）。这是用户认知偏差，但不影响本重构决策——SequenceMiniMap 是自研 SVG 组件，"仅展示"是用户明确选择，无需依赖 React Flow 默认行为。GraphCanvas MiniMap 的交互性差异不在本次重构范围内。

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/styles.css` | 修改 | :root 新增时序图专属 CSS 变量（背景/元素/块类型 7 色）；.dark 段对应覆盖；新增 .seq-minimap-container 类 | packages/editor/src |
| `packages/editor/src/sequence/background.tsx` | 修改 | SequenceBackground 组件：SVG pattern 斑点背景，**放置在 transform group 内部跟随 viewport 平移缩放**（对齐 React Flow `<Background/>` Dots variant 行为），CSS 变量适配暗色 | packages/editor/src/sequence |
| `packages/editor/src/sequence/minimap.tsx` | 修改 | SequenceMiniMap 组件：自研 SVG minimap，**渲染元素缩略 rect + viewport mask**（对齐 React Flow `<MiniMap/>` 视觉），仅展示 | packages/editor/src/sequence |
| `packages/editor/src/sequence/index.ts` | 修改 | 导出 SequenceBackground / SequenceMiniMap | packages/editor/src/sequence |
| `packages/editor/src/sequence/use-sequence-viewport.ts` | 修改 | 新增 fitView(bounds, viewBoxSize) 函数 | packages/editor/src/sequence |
| `packages/editor/src/sequence/sequence-canvas.tsx` | 修改 | 引入 applySequenceCanvasChange 统一入口；删除 notifyUpdate + 13 处 setTimeout；解构 darkMode/onDarkModeToggle 透传 Toolbar；解构 fitView；接入 SequenceBackground/SequenceMiniMap；内联颜色改 CSS 变量；fitView 触发 useEffect | packages/editor/src/sequence |
| `packages/editor/src/sequence/participant-row.tsx` | 修改 | 硬编码颜色改 CSS 变量（inline style 形式） | packages/editor/src/sequence |
| `packages/editor/src/sequence/message-row.tsx` | 修改 | 硬编码颜色改 CSS 变量 | packages/editor/src/sequence |
| `packages/editor/src/sequence/note-row.tsx` | 修改 | 硬编码颜色改 CSS 变量 | packages/editor/src/sequence |
| `packages/editor/src/sequence/block-frame.tsx` | 修改 | BLOCK_COLORS 9 色改 CSS 变量引用 | packages/editor/src/sequence |
| `packages/editor/src/sequence/box-frame.tsx` | 修改 | 硬编码颜色改 CSS 变量 | packages/editor/src/sequence |
| `packages/editor/src/sequence/lifeline.tsx` | 修改 | 硬编码颜色改 CSS 变量 | packages/editor/src/sequence |
| `packages/editor/src/sequence/activation-bar.tsx` | 修改 | 硬编码颜色改 CSS 变量 | packages/editor/src/sequence |
| `packages/editor/src/sequence/central-connection-render.tsx` | 修改 | DEFAULT_CIRCLE_FILL/SELECTED_CIRCLE_FILL 改 CSS 变量 | packages/editor/src/sequence |
| `packages/editor/src/sequence/arrow-markers.tsx` | 修改 | DEFAULT_COLOR + stroke="black" 改 CSS 变量 | packages/editor/src/sequence |

**模块边界**：所有改动在 `packages/editor/src` 内，不跨包。新增组件为纯 SVG React 组件，不引用 server/MCP/WebSocket。

## 调用路径

### 1. 同步化改造后的变更通知路径

```
handler 同步计算 nextXxx（从 ref 读取最新 state + 本次变更）
  ↓
applySequenceCanvasChange({ participants?, messages?, ... })
  ├─ 用 ref 兜底未变更字段，合并成完整 SequenceCanvasState
  ├─ 同步 setParticipants/setMessages/...（React state 更新）
  └─ canvasEmitter.emitCanvasChange(nextCanvas)
       ├─ codeConverter.canvasToCode(canvas) → mermaid
       └─ onCanvasChange({ snapshot: undefined, fullState: canvas, mermaid })
            → App.tsx 乐观更新 + 发送 WsClientMessage → 服务端广播（排除发送方）
  ↓ 返回 mermaid
setMermaidCode(newMermaid) → CodeEditor/Toolbar 重渲染
```

对比原路径：`handler → setXxx → setTimeout(0) → notifyUpdate → 从 ref 读 state → emitCanvasChange`，新路径同步构造 nextCanvas，无 setTimeout，无跨事件循环时序依赖。

### 2. fitView 触发路径

```
触发源 A：SequenceCanvas 挂载（diagramType 切换到 sequenceDiagram）→ hasInitialFitViewRef 标记
触发源 B：代码编辑 onSameTypeUpdate（pendingFitViewRef 标记）
  ↓
useEffect[layout.bounds, layout.canvasWidth, layout.canvasHeight] 检测标记
  ↓
fitView(layout.bounds, { width: layout.canvasWidth, height: layout.canvasHeight })
  ├─ boundsW = (bounds.stopx ?? 0) - (bounds.startx ?? 0)
  ├─ boundsH = (bounds.stopy ?? 0) - (bounds.starty ?? 0)
  ├─ 空图场景（boundsW<=0 || boundsH<=0）退化为 resetViewport
  ├─ zoom = min(vbW*0.9/boundsW, vbH*0.9/boundsH)
  ├─ x = vbCenterX - boundsCenterX * zoom
  ├─ y = vbCenterY - boundsCenterY * zoom
  └─ applyViewport({ x, y, zoom }, notify=true)
       → onViewportChange → App.tsx 发送 viewport_edit → 服务端广播（排除发送方，无循环）
```

防冲突：fitView 是本地主动操作，syncViewport 是远端被动同步，互不干扰。本地操作（拖拽/属性编辑）不 fitView，保留用户 viewport。

### 3. 暗色模式切换路径

```
Toolbar 暗色按钮点击 → onDarkModeToggle()
  → App.tsx 切换 darkMode state + document.documentElement.classList.toggle('dark')
  → CSS 变量自动切换（:root ↔ .dark）
  → 所有时序图渲染组件 style={{ fill: 'var(--seq-xxx)' }} 自动跟随
```

## 接口签名

### 新增组件

```typescript
// packages/editor/src/sequence/background.tsx
export function SequenceBackground(): JSX.Element;
// 无 props，颜色全部通过 CSS 变量控制
// 放置位置：transform group 内部第一个子元素（跟随 viewport 平移缩放，对齐 React Flow Background Dots）

// packages/editor/src/sequence/minimap.tsx

/** 元素缩略矩形（聚合 participants/blocks/boxes/notes 的 bounds） */
export interface SequenceMiniMapRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SequenceMiniMapProps {
  bounds: BoundsData;                                    // layout.bounds
  viewport: Viewport;                                    // 当前 viewport
  viewBoxSize: { width: number; height: number };        // layout.canvasWidth/canvasHeight
  /**
   * 元素缩略 rect 数组（调用方按渲染顺序聚合：box → block → participant → note）
   * 渲染顺序保证大容器（box/block）在下层，小元素（participant/note）在上层，避免遮挡
   * 对齐 React Flow <MiniMap/> 只接收 nodes 数组、不区分语义的设计
   */
  rects: SequenceMiniMapRect[];
}
export function SequenceMiniMap(props: SequenceMiniMapProps): JSX.Element;
```

### 修改的 hook

```typescript
// packages/editor/src/sequence/use-sequence-viewport.ts
import type { BoundsData } from './sequence-bounds.js';

export interface UseSequenceViewportResult {
  viewport: Viewport;
  isPanning: boolean;
  startPan: (clientX: number, clientY: number) => void;
  updatePan: (clientX: number, clientY: number) => void;
  endPan: () => void;
  resetViewport: () => void;
  /** 新增：根据 layout.bounds 自适应缩放，使整个时序图居中可见 */
  fitView: (bounds: BoundsData, viewBoxSize: { width: number; height: number }) => void;
}
```

### 新增统一变更入口（sequence-canvas.tsx 内部）

```typescript
/**
 * 统一时序画布变更入口（对齐 GraphCanvas 的 applyCanvasChange 模式）
 * 接收 Partial<SequenceCanvasState>，与 ref 镜像合并成完整 canvas，
 * 同步 setXxx + emitCanvasChange + setMermaidCode。
 */
const applySequenceCanvasChange: (changes: Partial<SequenceCanvasState>) => void;
```

### 新增 CSS 变量（styles.css）

亮色 `:root` 新增（按元素语义分组）：
- `--seq-canvas-bg` / `--seq-canvas-dot`（画布背景 + 斑点色）
- `--seq-participant-fill/stroke/text/selected-fill/selected-stroke`（参与者）
- `--seq-connection-point-fill/stroke`（连接点）
- `--seq-message-stroke/selected-stroke/text/selected-text`（消息）
- `--seq-grip-fill/selected-fill`（拖拽手柄）
- `--seq-lifeline-stroke/selected-stroke`（生命线）
- `--seq-activation-fill/selected-fill/stroke`（激活条）
- `--seq-note-fill/fold-fill/stroke/selected-stroke/text`（注释框）
- `--seq-box-default-fill/stroke/label-fill/selected-stroke/label-text`（Box 分组）
- `--seq-block-{alt|opt|loop|par|critical|rect|autonumber}-fill/stroke`（块类型 7 色，critical/break 共用，par/par-over 共用）
- `--seq-block-label-text/selected-stroke`（块通用）
- `--seq-arrow-color`（箭头 marker 颜色，替代 #333 + black）
- `--seq-drag-indicator-stroke`（拖拽指示线）
- `--seq-inline-editor-bg/shadow`（内联编辑器）
- `--seq-minimap-bg/border/node-fill/mask/bounds-stroke/bounds-fill`（MiniMap：背景/边框/节点 rect 填充/viewport 外遮罩/bounds 外框）

暗色 `.dark` 段对应覆盖上述全部变量。

## 关键设计决策

### 1. ref 镜像：8 个 ref 按 A/B 类区分保留

ref 有两类用途：
- **A 类（setTimeout 导致）**：notifyUpdate 内部读取，删除 notifyUpdate 后消除
- **B 类（useCallback 闭包过期）**：handleDeleteParticipant/handleUpdateMessage/handleReorderMessage 等 useCallback 依赖最小化，必须用 ref 读取最新值

删除 ref 会强制把 state 加入 useCallback 依赖，导致频繁重建。保留 B 类 ref 对齐 GraphCanvas 的 nodesRef/edgesRef 模式。

**ref 保留判断**（按调用点分析）：
- `participantsRef`：B 类保留（handleDeleteParticipant/handleCreateMessage 等闭包读取）
- `messagesRef`：B 类保留（handleUpdateMessage/handleReorderMessage 等闭包读取）
- `notesRef`：B 类保留（handleDeleteParticipant 读取）
- `blocksRef`/`boxesRef`：评估是否 B 类（handleUpdateBlock 等若用 ref 读取则保留）
- `autonumberRef`/`accTitleRef`/`accDescriptionRef`：A 类（仅 notifyUpdate 读取），删除 notifyUpdate 后消除

### 2. applySequenceCanvasChange：引入统一入口

- 接收 `Partial<SequenceCanvasState>`，内部用 ref 兜底未变更字段
- 同步执行：setXxx + emitCanvasChange + setMermaidCode
- 删除 notifyUpdate 函数（被取代）
- 13 处 setTimeout 改为同步 applySequenceCanvasChange
- handleCodeChange.onSameTypeUpdate 也改走此入口（传入完整 canvas）

不强行与 GraphCanvas 共享代码：两画布数据模型不同（GraphCanvasState vs SequenceCanvasState），共享会引入不必要抽象。

### 3. fitView 实现策略

- 接收 bounds + viewBoxSize 两个参数（不依赖 svgRef.current 状态，避免 null 风险）
- bounds 字段为 `number | undefined`，用 `?? 0` 收敛（与 sequence-canvas.tsx 顶部 `bottomY = layout.bounds.stopy ?? 0` 策略一致）
- 触发时机：挂载首次（hasInitialFitViewRef）+ onSameTypeUpdate 后（pendingFitViewRef）
- 本地操作不 fitView，syncViewport 推送不 fitView
- 空图场景（bounds 字段 undefined 或尺寸 0）退化为 resetViewport

### 4. 块类型 9 色命名

按语义定义变量（critical/break 共用 critical，par/par-over 共用 par）。**实际颜色从 block-frame.tsx BLOCK_COLORS 提取**（非设计假设）：

| 类型 | fill | stroke |
|------|------|--------|
| alt | rgba(24, 144, 255, 0.06) | #1890ff |
| opt | rgba(82, 196, 26, 0.06) | #52c41a |
| loop | rgba(250, 173, 20, 0.06) | #faad14 |
| par / par-over | rgba(114, 46, 209, 0.06) | #722ed1 |
| critical / break | rgba(245, 34, 45, 0.06) | #f5222d |
| rect | rgba(19, 194, 194, 0.06) | #13c2c2 |
| autonumber | rgba(0, 0, 0, 0.04) | #999 |

### 5. SVG 颜色替换统一方案

SVG fill/stroke 属性形式不支持 `var()`，统一用 `style={{ fill: 'var(--xxx)' }}` inline style。selected 态用条件表达式。非颜色属性（strokeWidth/strokeDasharray 等）保持属性形式。

**arrow-markers.tsx 特殊处理**：marker 子元素（path/circle）的 fill/stroke 改用 inline style + `var(--seq-arrow-color)`。CSS 变量通过 DOM 树继承（marker 在 `<defs>` 内仍是 DOM 节点，继承 `:root`/`.dark` 的变量定义）。

### 6. BoundsData 字段为 number | undefined

`BoundsData` 定义在 `sequence-bounds.ts:22-27`，4 个字段（startx/stopx/starty/stopy）均为 `number | undefined`。fitView 实现必须用 `?? 0` 收敛，空图场景（字段 undefined 或尺寸 ≤ 0）退化为 resetViewport。

### 7. SequenceBackground 跟随 viewport 缩放（修订：对齐 React Flow Background Dots）

**偏差**：初版实现将 SequenceBackground 放在 transform group 外部（固定背景），注释写明"不随 viewport 平移缩放"。但设计目标是对齐 GraphCanvas `<Background/>` Dots variant 视觉——React Flow Background 跟随 viewport 平移和缩放（pan 时 dots 跟着移动，zoom 时 dots 间距和大小跟着变化）。

**修订方案**：将 SequenceBackground 移到 `<g transform={translate(viewport.x, viewport.y) scale(viewport.zoom)}>` 内部，作为第一个子元素（最底层，不遮挡画布内容）。

**技术细节**：
- pattern 用 `patternUnits="userSpaceOnUse"`，放在 transform group 内后，整个 pattern 会随 transform 缩放
- zoom in（zoom > 1）：dots 间距和半径视觉变大
- zoom out（zoom < 1）：dots 间距和半径视觉变小
- pan：dots 跟随移动
- 与 React Flow Background Dots variant 行为完全一致
- `<defs>` 也在组件内，跟随 transform 不影响渲染（defs 本身不渲染）
- 覆盖区域 COVERAGE=99999 足够大，缩小时仍覆盖 viewBox

**底色保留在 SVG 元素层**：`<svg style={{ background: 'var(--seq-canvas-bg)' }}>`，底色不跟随缩放（固定底色），只有斑点 pattern 跟随缩放。这与 React Flow 一致（React Flow 容器底色固定，Background dots 跟随）。

### 8. SequenceMiniMap 节点 rect + viewport mask 渲染（修订：对齐 React Flow MiniMap 视觉）

**偏差**：初版实现渲染 bounds 外框 + 参与者竖线 + 消息横线 + viewport 框（简化线框图）。但设计目标是对齐 GraphCanvas `<MiniMap/>` 视觉——React Flow MiniMap 渲染每个节点的缩略 rect（`react-flow__minimap-node`）+ viewport mask（`react-flow__minimap-mask`，evenodd path 挖空 viewport 区域，viewport 外半透明遮罩）。

**修订方案**：

1. **props 改为聚合 rects 数组**：调用方（sequence-canvas.tsx）聚合 participants/blocks/boxes/notes 的 bounds 为 `SequenceMiniMapRect[]`，按渲染顺序传入（box → block → participant → note，大容器在下层避免遮挡）。组件不关心 rect 语义来源，只负责渲染矩形，对齐 React Flow MiniMap 只接收 nodes 数组的设计。

2. **渲染节点 rect**：每个 rect 缩略渲染为 `<rect>`，fill 用 `var(--seq-minimap-node-fill)`，对齐 `react-flow__minimap-node` 视觉（shape-rendering="crispEdges"）。

3. **viewport mask（evenodd path）**：对齐 React Flow `react-flow__minimap-mask` 实现——一个 path，外层大矩形覆盖整个 minimap 区域 + 内层 viewport 矩形，`fillRule="evenodd"` 让 viewport 区域挖空（不填充），viewport 外区域填充 `var(--seq-minimap-mask)` 半透明遮罩。视觉效果：viewport 内节点清晰可见，viewport 外节点被遮罩半透明覆盖。

4. **保留 bounds 外框**：最外层 bounds rect 仍渲染（`var(--seq-minimap-bounds-fill/stroke)`），作为 minimap 的整体边界。

**渲染层次（从底到顶）**：
1. bounds 外框（整体边界）
2. 节点 rects（按传入顺序，大容器在前）
3. viewport mask（最顶层，遮罩 viewport 外区域）

**空图场景**（boundsW<=0 || boundsH<=0）：渲染空 minimap，仅显示外框（与初版一致）。

**mask path 构造**（对齐 React Flow `react-flow__minimap-mask`）：
```
M0,0 h{W} v{H} h-{W} z M{vpX},{vpY} h{vpW} v{vpH} h-{vpW} z
```
外层从 (0,0) 覆盖整个 minimap，内层为 viewport 区域，evenodd 规则挖空 viewport。

## 实现顺序

| 步骤 | 内容 | 依赖 |
|------|------|------|
| 0 | 创建正式设计文档（本文件） | 无 |
| 1 | styles.css 新增 CSS 变量（:root + .dark） | 无 |
| 2 | 9 个渲染组件颜色改 CSS 变量 | 步骤1 |
| 3 | 新建 background.tsx + minimap.tsx | 步骤1 |
| 4 | sequence/index.ts 导出新组件 | 步骤3 |
| 5 | use-sequence-viewport.ts 新增 fitView | 无 |
| 6 | sequence-canvas.tsx 引入 applySequenceCanvasChange + 删除 notifyUpdate + 13 处 setTimeout | 无 |
| 7 | sequence-canvas.tsx 解构 darkMode/onDarkModeToggle 透传 Toolbar + 解构 fitView | 步骤5 |
| 8 | sequence-canvas.tsx 接入 SequenceBackground/SequenceMiniMap + 删除内联 background | 步骤3/4 |
| 9 | sequence-canvas.tsx 内联颜色改 CSS 变量 + fitView 触发 useEffect | 步骤5/7 |
| 10 | 类型检查 + 全量测试 + 双端验证 | 全部 |

## 验证清单

实现完成后需验证：

- [ ] `pnpm --filter @mermaid2aichat/editor typecheck` 通过
- [ ] `pnpm --filter @mermaid2aichat/web-editor typecheck` 通过
- [ ] `pnpm --filter @mermaid2aichat/vscode-extension typecheck` 通过
- [ ] `pnpm --filter @mermaid2aichat/vscode-extension build` 成功
- [ ] `pnpm test` 全量测试通过
- [ ] grep `setTimeout.*notifyUpdate` 在 sequence-canvas.tsx 0 命中
- [ ] grep `notifyUpdate` 在 sequence-canvas.tsx 0 命中（函数已删除）
- [ ] grep `#1890ff|#333|#fff|#fafafa|#999|#e6f7ff|#fffbe6|#faad14|#ffe58f|#13c2c2|#722ed1|#f5222d|#52c41a` 在 sequence/ 目录 0 命中（颜色已改 CSS 变量）
- [ ] grep `var(--seq-` 在 sequence/ 目录有命中
- [ ] 切换 diagramType 到 sequenceDiagram 时，时序图整体居中可见（fitView 生效）
- [ ] 代码编辑导致重解析后，时序图重新 fitView
- [ ] 暗色模式切换后，时序图所有元素颜色跟随变化
- [ ] SequenceMiniMap 渲染节点 rect + viewport mask（对齐 React Flow MiniMap 视觉），不响应点击/拖拽
- [ ] SequenceBackground 斑点跟随 viewport 平移缩放（对齐 React Flow Background Dots），暗色模式斑点颜色变化
- [ ] 本地操作（拖拽/属性编辑）后 viewport 不被 fitView 覆盖

## 评审记录

- **评审时间**：2026-07-03
- **评审结论**：用户已通过 NotifyUser 批准实施计划（`.trae/documents/sequence-canvas-unification-impl.md`）
- **修订历史**：
  - 2026-07-03：基于探查验证修正 setTimeout 数量（16 → 13）；修正块类型 rect 颜色（设计假设 #f5f5f5/#333 → 实际 #13c2c2/rgba(19,194,194,0.06)）；补充 BoundsData 字段为 `number | undefined` 的收敛策略
  - 2026-07-03（修订2）：用户验收发现 2 处设计偏差——SequenceBackground 应跟随 viewport 缩放（修订决策7）、SequenceMiniMap 应渲染节点 rect + viewport mask（修订决策8）。状态 [已执行] → [有冲突]，待用户评审修订方案后进入实现
  - 2026-07-03（修订2实现完成）：用户评审通过修订方案，实现 SequenceBackground 跟随 viewport 缩放（移到 transform group 内部）+ SequenceMiniMap 节点 rect + viewport mask（重写 minimap.tsx，props 改为聚合 rects 数组）。状态 [有冲突] → [已执行]，全量测试 1483 passed

## 参考文件（不修改，仅参考模式）

- `packages/editor/src/graph-canvas.tsx` — applyCanvasChange 统一入口模式（L331-390）、setCenter 视图重置模式（L357-364，差异化参考）
- `packages/editor/src/hooks/use-synced-viewport.ts` — viewport 防循环模式
- `packages/editor/src/components/toolbar.tsx` — darkMode/onDarkModeToggle props 透传（L137-145 渲染逻辑）
- `packages/editor/src/styles.css` — `.dark .react-flow__*` CSS 规则模式（L1809-1847）
- `packages/editor/src/sequence/sequence-bounds.ts` — BoundsData 类型定义（L22-27）
- `packages/editor/src/sequence/sequence-layout.ts` — LayoutResult/ActorLayout/MessageLayoutItem 类型定义
