# 切换标签代码框同步修复设计文档

## 状态
[已执行]

## 背景

### 问题描述
用户反馈：切换标签页时，Mermaid 代码框没有显示对应标签页存储的代码。所有 12 种图表类型双端（web-editor + vscode-extension）受影响。

### 根因分析
commit `357dc07`（Stage 7 重构，2026-06-30）删除了 `syncedRawCode` useEffect + `mermaidCode` useMemo 的"rawCode 直接返回分支"，替换为 `useState<string>('')`，但新 state 没有任何 effect 从 `syncCanvas.rawCode` 同步。

**断裂的数据流路径**：
```
[通]  store.activeCanvas.rawCode  ←  setActiveViewContentSync / setViewsStateSync
[通]  App.tsx: store.activeCanvas  →  Canvas syncCanvas prop
[通]  Canvas dispatcher  →  GraphCanvas/SequenceCanvas/SpecializedShell syncCanvas prop
[通]  syncCanvas.nodes/edges  →  useEffect  →  setNodes/setEdges  →  画布更新
[断]  syncCanvas.rawCode  ✗  →  mermaidCode state  （无 effect 连接）
[断]  mermaidCode state（保持旧值）  →  CodeEditor code prop  →  代码框显示旧代码
```

### 证据
- `graph-canvas.tsx:1494` 注释自述："原 mermaidCode useMemo 已删除（含增量序列化分支 + rawCode 直接返回分支 + 全量序列化分支）"
- 三个组件（GraphCanvas/SequenceCanvas/SpecializedShell）中 grep `syncCanvas.rawCode` 返回 0 处匹配
- 所有 `setMermaidCode` 调用都在本地操作（applyCanvasChange/handleCodeChange/handleCanvasChange）中，无服务端同步路径

## 修复方案

### 核心思路
抽取共用 hook `useSyncedMermaidCode`，封装"服务端同步 + 本地操作"的双向逻辑：
- 服务端同步：`syncCanvas` 变化 → 生成 nextCode → `setMermaidCode`（切 tab / 其他客户端编辑 / 刷新重连）
  - `syncCanvas.rawCode` 存在：使用 rawCode（保留用户格式，用户编辑过的代码）
  - `syncCanvas.rawCode` 为 undefined：从 canvas 序列化生成代码（新建空视图 / 仅有拖拽操作的视图）
- 本地操作：调用 `setMermaidCode(code)` 同时记录 ref（避免回环）

### rawCode=undefined 处理（修订 2026-07-01）

**问题**：初次实现只处理 rawCode 存在的情况，导致 rawCode=undefined 时代码框显示空。
- `createEmptyCanvasState` 不初始化 rawCode（新建视图 rawCode=undefined）
- 用户仅拖拽节点时 `buildCanvasState` 不带 rawCode，服务端保留旧值
- Stage 7 之前的 `mermaidCode` useMemo 有"全量序列化"分支处理此情况，hook 初版遗漏

**修复**：hook 接受 `codeConverter` 参数，rawCode=undefined 时调用 `codeConverter.canvasToCode(syncCanvas)` 从 canvas 序列化生成代码。

**canvasToCode 副作用分析**：
- `canvasToCode` 会更新 CodeConverter 的 rawCode/previousCanvas 缓存
- 后续本地操作（codeToCanvas/canvasToCode）会覆盖缓存，无持久影响
- 更新缓存为 syncCanvas（最新同步的 canvas）符合 CodeConverter"最近一次处理的 canvas"设计

### 回环避免策略

本地操作后服务端广播回来的 `syncCanvas.rawCode` 可能与本地设置的 `mermaidCode` 不同：
- 本地 `setMermaidCode` 设置的是 `emitCanvasChange` 返回的序列化代码
- 服务端 `rawCode` 是原始代码（保留注释/空行/缩进）

用 `lastLocalCodeRef` 记录本地最近设置的值：
- 如果 `nextCode == lastLocalCodeRef`：跳过（本地回环）
- 如果 `nextCode != lastLocalCodeRef`：更新 `mermaidCode`（服务端同步，显示原始代码保留格式）

这保证了：
- 切 tab → 显示新 tab 的 rawCode（或序列化代码，若 rawCode=undefined）✓
- 本地编辑代码 → 先显示序列化代码，服务端广播后显示原始代码（保留用户格式）✓
- 拖拽节点 → 显示序列化代码，syncCanvas 不变（图结构类型不乐观更新），hook 不触发 ✓
- 刷新重连 → 显示当前 tab 的代码（rawCode 或序列化代码）✓

### 方案选型

| 方案 | 优点 | 缺点 |
|------|------|------|
| **A. 抽取共用 hook** | DRY，封装回环逻辑，职责清晰 | 需新建 hook 文件 |
| B. 三个组件各自添加 effect | 不新建文件 | 重复代码，回环逻辑分散 |

**选方案 A**：符合 DRY 原则和"有架构提升空间就应用架构提升"规则。

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/hooks/use-synced-mermaid-code.ts` | 新增 | 共用 hook：服务端同步 rawCode + 本地操作 setMermaidCode | editor/hooks |
| `packages/editor/src/graph-canvas.tsx` | 修改 | 替换 useState 为 hook，import hook | editor |
| `packages/editor/src/sequence/sequence-canvas.tsx` | 修改 | 替换 useState 为 hook，import hook | editor |
| `packages/editor/src/specialized/shared/specialized-shell.tsx` | 修改 | 替换 useState 为 hook，import hook | editor |

## 调用路径

### 服务端同步路径（切 tab）
```
TabBar.onSwitchView(viewId)
  → WebSocket/postMessage → 服务端
  → 广播 active_view_update / views_state_update
  → store.setActiveViewContentSync → activeCanvas.rawCode 更新
  → App.tsx → Canvas syncCanvas prop 更新
  → GraphCanvas/SequenceCanvas/SpecializedShell
  → useSyncedMermaidCode(syncCanvas) 内部 effect 触发
  → syncCanvas.rawCode !== lastLocalCodeRef → setMermaidCode(rawCode)
  → CodeEditor code prop 更新 → 代码框显示新 tab 代码 ✓
```

### 本地操作路径（用户编辑代码）
```
用户编辑代码 → CodeEditor onCodeChange
  → handleCodeChange(code) → codeConverter.codeToCanvas(code)
  → emitCanvasChange(canvas) → canvasToCode → serializeResult.mermaid
  → setMermaidCode(mermaid) [hook 返回的 setLocalMermaidCode]
    → lastLocalCodeRef.current = mermaid
    → setMermaidCode(mermaid) → 代码框显示序列化代码
  → onCanvasChange(payload) → App.tsx → 服务端 → 广播
  → syncCanvas.rawCode 更新（= canvas.rawCode = 用户输入 code）
  → hook effect 触发
    → syncCanvas.rawCode !== lastLocalCodeRef（用户输入 ≠ 序列化代码）
    → setMermaidCode(syncCanvas.rawCode) → 代码框显示用户原始代码 ✓
```

## 接口签名

### `use-synced-mermaid-code.ts`

```typescript
import { useState, useEffect, useRef, useCallback } from 'react';
import type { CanvasState } from '@mermaid2aichat/serializer';

/**
 * useSyncedMermaidCode — 统一管理 mermaidCode 的服务端同步与本地操作
 *
 * 数据流：
 *   服务端同步：syncCanvas.rawCode 变化 → setMermaidCode（切 tab / 其他客户端编辑）
 *   本地操作：调用 setMermaidCode(code) → setMermaidCode + 记录 ref（避免回环）
 *
 * 回环避免：
 *   本地操作设置 mermaidCode 后，服务端广播回来的 syncCanvas.rawCode 可能与本地设置的值不同
 *   （本地设置的是序列化代码，服务端 rawCode 是原始代码）。
 *   用 lastLocalCodeRef 记录本地最近设置的值：
 *     - syncCanvas.rawCode == lastLocalCodeRef → 跳过（本地回环）
 *     - syncCanvas.rawCode != lastLocalCodeRef → 更新（服务端同步，显示原始代码）
 *
 * @param syncCanvas - 当前同步的画布状态（含 rawCode 字段）
 * @returns { mermaidCode, setMermaidCode } - mermaidCode state 和本地设置函数
 */
export function useSyncedMermaidCode(
  syncCanvas: CanvasState,
  codeConverter: CodeConverter,
): {
  mermaidCode: string;
  setMermaidCode: (code: string) => void;
} {
  const [mermaidCode, setMermaidCodeState] = useState<string>('');
  const lastLocalCodeRef = useRef<string>('');

  // 服务端同步：syncCanvas 变化时更新 mermaidCode
  // - rawCode 存在：使用 rawCode（保留用户格式）
  // - rawCode 为 undefined：从 canvas 序列化生成代码（新建空视图 / 仅有拖拽操作的视图）
  useEffect(() => {
    const syncedRawCode = syncCanvas.rawCode;
    const nextCode = syncedRawCode ?? codeConverter.canvasToCode(syncCanvas).mermaid;
    if (nextCode !== lastLocalCodeRef.current) {
      setMermaidCodeState(nextCode);
      lastLocalCodeRef.current = nextCode;
    }
  }, [syncCanvas, codeConverter]);

  // 本地操作设置 mermaidCode 时，同步更新 ref（避免回环）
  const setMermaidCode = useCallback((code: string) => {
    lastLocalCodeRef.current = code;
    setMermaidCodeState(code);
  }, []);

  return { mermaidCode, setMermaidCode };
}
```

### 三个组件的修改

每个组件替换一行：
```typescript
// 修改前
const [mermaidCode, setMermaidCode] = useState<string>('');

// 修改后
const { mermaidCode, setMermaidCode } = useSyncedMermaidCode(syncCanvas, codeConverter);
```

三个组件（GraphCanvas/SequenceCanvas/SpecializedShell）在 hook 调用前都已通过 `useRef` 持有 `codeConverter` 实例（Stage 7 引入），直接传入即可。

由于 hook 返回的 `setMermaidCode` 签名与原 `setMermaidCode` 兼容（都是 `(code: string) => void`），三个组件中所有 `setMermaidCode(newMermaid)` 调用无需修改。

## 评审检查点

- [x] 设计符合「做最对的，不做最简单的」— 抽取共用 hook，非重复 effect
- [x] 设计不引入 fallback 掩盖缺陷 — 直接修复根因（恢复服务端同步路径）
- [x] 设计不破坏单一数据源 — mermaidCode 仍由 hook 统一管理
- [x] 设计不保留过渡期代码 — 直接到位
- [x] 设计与现有架构无冲突 — 仅扩展 hook，不修改 CanvasEmitter/CodeConverter 接口
- [x] 回环处理干净 — ref 区分本地操作和服务端同步，无无限循环
- [x] 双端同步 — editor 包共用，web-editor 和 vscode-extension 自动同步

## 验证计划

1. **切换 tab 验证**：创建多个视图（不同图表类型/不同代码），切换 tab 时代码框显示对应代码
2. **本地编辑验证**：编辑代码后代码框显示用户输入（服务端广播后保留原始格式）
3. **拖拽节点验证**：拖拽节点后代码框显示序列化代码（round-trip 一致，无回环闪烁）
4. **类型检查**：`pnpm --filter @mermaid2aichat/editor typecheck`
5. **双端构建**：`pnpm --filter @mermaid2aichat/web-editor typecheck && pnpm --filter @mermaid2aichat/vscode-extension typecheck`
6. **现有测试**：`pnpm --filter @mermaid2aichat/editor test`（如有）

## 实施记录

### 实施结果（初版 2026-06-30）
- [x] 新建 `packages/editor/src/hooks/use-synced-mermaid-code.ts`
- [x] `graph-canvas.tsx` 替换 useState 为 hook 调用
- [x] `sequence-canvas.tsx` 替换 useState 为 hook 调用
- [x] `specialized-shell.tsx` 替换 useState 为 hook 调用
- [x] editor 类型检查通过
- [x] web-editor 类型检查通过
- [x] vscode-extension 类型检查通过
- [x] editor 测试 110 个全部通过，无回归

### 修订（2026-07-01）：修复 rawCode=undefined regression

**用户反馈**：刷新后代码框不显示任何代码，切换标签也不更新代码。

**根因**：初版 hook 只处理 rawCode 存在的情况（`if (syncedRawCode !== undefined)`），导致 rawCode=undefined 时代码框显示空。
- `createEmptyCanvasState` 不初始化 rawCode（新建视图 rawCode=undefined）
- 用户仅拖拽节点时 `buildCanvasState` 不带 rawCode，服务端保留旧值
- Stage 7 之前的 `mermaidCode` useMemo 有"全量序列化"分支处理此情况，hook 初版遗漏
- **关键遗漏**：editor 包使用 dist（`package.json` main 指向 `./dist/index.js`），初版修改源码后未运行 `pnpm --filter @mermaid2aichat/editor build`，导致 dist 仍是旧代码

**修复**：
- hook 接受 `codeConverter` 参数，rawCode=undefined 时调用 `codeConverter.canvasToCode(syncCanvas)` 从 canvas 序列化生成代码
- 三个调用方传入 `codeConverter`（组件内已有的 useRef 实例）
- 重新构建 editor 包使修复生效

**验证**：
- [x] editor 类型检查通过
- [x] web-editor 类型检查通过
- [x] vscode-extension 类型检查通过
- [x] editor 测试 110 个全部通过，无回归
- [x] editor 包已重新构建（dist 含最新 hook 代码）

### 子 Agent 审查与验证

fractal-analyzer 子 Agent 独立审查后提出 P0 regression 疑虑：本地操作后服务端广播回传可能导致代码框闪回旧代码。

经主 Agent 验证，该分析基于**错误假设**（本地客户端收到自己的 canvas_update 广播）。实际数据流：

1. **服务端排除发送方**（`edit-canvas-handler.ts:43`）：`broadcastCanvasUpdate(..., op.excludeClientId)` — 本地客户端不会收到自己的 canvas_update 广播
2. **图结构类型不做乐观更新**（`App.tsx:75-77`）：`if (payload.snapshot === undefined)` — 图结构类型（snapshot 存在）不调用 `store.setActiveCanvas`

因此各场景行为：
- **图结构类型本地操作**：store.activeCanvas 不变 + 不收到自己的广播 → syncCanvas 不变 → hook effect 不触发 → 不会闪回 ✓
- **数据图表类型本地操作**：store.activeCanvas 更新（rawCode = 用户输入）→ hook effect 触发 → 显示用户输入代码（保留格式）✓
- **切换 tab**：active_view_update → syncCanvas 更新 → hook effect 触发 → 显示新 tab 代码（rawCode 或序列化代码）✓
- **其他客户端编辑**：canvas_update 广播 → syncCanvas 更新 → hook effect 触发 → 显示最新代码 ✓
- **刷新重连**：reconnect_sync → syncCanvas 更新 → hook effect 触发 → 显示当前 tab 代码（rawCode 或序列化代码）✓

### 既有问题（本次未处理，记录待后续）

子 Agent 审查中发现的 valid 问题：**拖拽节点后 rawCode 不更新**。

- `buildCanvasState`（`graph-canvas.tsx:319-327`）构造的 canvas 不带 rawCode
- 服务端 `updateActiveCanvas`（`store.ts:363-373`）对 rawCode=undefined 保留旧值
- 因此拖拽节点后服务端 store.activeCanvas.rawCode 仍是拖拽前的代码（或 undefined）
- 切换 tab 再切回时：
  - 若 rawCode 存在（过期）→ 代码框显示拖拽前的代码（rawCode）
  - 若 rawCode=undefined → 代码框显示从服务端 canvas 序列化的代码（不含拖拽后的最新位置）

这是 **既有问题**（Stage 7 之前也存在，因为 Stage 7 之前的 mermaidCode useMemo 也依赖 syncedRawCode），非本次修复引入。修复方向：让 buildCanvasState 或 sendCanvasChange 在本地操作时填充最新序列化代码作为 rawCode，但这改变 rawCode"保留原始格式"的语义，需单独设计。
