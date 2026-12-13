# 编辑器响应式紧凑模式设计文档

## 状态
[已执行]

## 背景

插件画布已经挂进 TRAE 右侧视口，视口常态宽度在 300~700px。编辑器左右面板固定宽（左 220 + 右 280），窄视口下会把画布挤到接近 0，无法绘图。

参考版本 `C:\Users\super\Documents\trae_projects\AGG-DSH-GLM\mermaid2aichat-dsh` 已有该能力（commit `ad97726`，后续调整为 420px）：

| 参考实现 | 位置 | 做法 |
|---------|------|------|
| 宽度检测 | `src/client/Panel.tsx` | `ResizeObserver` 量面板宽度，`effectiveCompact = manual || width < 阈值`，根节点挂 `data-compact` |
| 隐藏侧面板 | `src/client/Panel.module.css` | `.panel[data-compact] .left-panel/.right-panel { display: none; }` |
| 手动开关 | `src/client/Panel.tsx` + `state.ts` | 标题栏「▥ 紧凑 / ▤ 展开」按钮，状态持久化 |

本仓库的编辑器外壳（`graph-canvas.tsx` / `sequence/sequence-canvas.tsx` / `specialized/shared/specialized-shell.tsx`）与参考版本同源，同样使用 `.app-container` + `.left-panel` + `.right-panel` 结构。

与参考版本的差异（已与用户确认）：

- 阈值取 **600px**（参考版 420px；600 可覆盖插件右侧视口常见宽度）
- **保留手动切换按钮**，放在编辑器 Toolbar 右侧操作区
- 实现放在 **editor 包内核**，VS Code 插件 webview 与 web editor 同时生效（参考版本放在 DSH 宿主面板层）

## 实现效果描述（核心产物）

### 状态模型

紧凑模式由「手动覆盖（持久化）+ 自动宽度」共同决定：

| 手动覆盖 | 容器宽度 | 结果 |
|---------|---------|------|
| 未设置（auto） | ≥ 600px | 正常显示左右面板 |
| 未设置（auto） | < 600px | 紧凑：隐藏左右面板，只显示画布 |
| 强制紧凑 | 任意 | 紧凑 |
| 强制展开 | 任意 | 显示左右面板（窄视口下由用户自行承担画布变窄） |

手动覆盖写入 `localStorage`（键 `mermaid-editor-compact-override`，值 `compact` / `expanded`，缺省 `auto`），重载 webview 后保持。

### 场景效果

| 场景 | 输入 | 期望效果 |
|------|------|---------|
| 宽视口 | 容器 ≥ 600px，auto | 左右面板照常显示，Toolbar 按钮显示「紧凑」 |
| 窄视口 | 容器 < 600px，auto | 左右面板隐藏，画布占满可用区域；Toolbar 允许换行，紧凑/展开与其它控件均保持可点；按钮显示「展开侧面板」 |
| 手动紧凑 | 宽视口点击「紧凑」 | 面板隐藏，按钮变为「展开侧面板」，刷新后仍保持紧凑 |
| 手动展开 | 窄视口点击「展开侧面板」 | 面板显示（可能很窄），按钮变为「紧凑」，刷新后仍保持展开 |
| 拖宽/缩窄宿主 | 跨过 600px 阈值且为 auto | 自动切换紧凑状态，无需刷新 |
| 切换图表类型 | 流程图 / 时序图 / 甘特图 / 数据图表互切 | 三个外壳行为一致；手动覆盖状态延续 |
| 面板原本折叠 | 左/右面板处于 collapsed | 紧凑时 `display:none` 覆盖；退出紧凑后恢复原折叠状态 |

### 约束

- 只做布局隐藏，不改变面板内部状态、不卸载组件、不发网络消息。
- 紧凑状态不隐藏 Toolbar / TabBar；Toolbar 在紧凑状态允许换行，保证所有控件（含紧凑/展开按钮）可点。
- 不引入 `matchMedia`（量的是容器而非窗口，视口与窗口宽度不等）。
- 参考版本 420px 的阈值不采纳（420~500px 区间左右面板总宽超过容器，画布会被挤成 0）。

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/hooks/compact-mode.ts` | 新增 | 紧凑模式判定纯函数 + `ResizeObserver` hook + 手动覆盖持久化 | editor |
| `packages/editor/test/unit/compact-mode.test.tsx` | 新增 | 判定真值表 + hook 行为测试（宽度跨阈值、手动覆盖、持久化） | editor |
| `packages/editor/src/components/toolbar.tsx` | 修改 | 新增紧凑切换按钮与 props | editor |
| `packages/editor/src/graph-canvas.tsx` | 修改 | `.app-container` 挂 ref 与 `data-compact`，Toolbar 传入紧凑状态 | editor |
| `packages/editor/src/sequence/sequence-canvas.tsx` | 修改 | 同上 | editor |
| `packages/editor/src/specialized/shared/specialized-shell.tsx` | 修改 | 同上 | editor |
| `packages/editor/src/styles.css` | 修改 | `[data-compact]` 下隐藏左右面板 | editor |
| `docs/design/design-20261213-editor-responsive-compact.md` | 新增 | 本设计文档 | docs |
| `docs/参考文档索引.md` | 修改 | 登记本设计文档 | docs |

模块边界：只改 `packages/editor` 与文档；`vscode-extension` 只重新构建 webview 产物，不改源码。

## 调用路径

```
宿主（vscode webview / web-editor）渲染 <Canvas>
  └─ 分发给 GraphCanvas / SequenceCanvas / SpecializedShell
       ├─ useCompactMode(containerRef)
       │    ├─ ResizeObserver(app-container) → 宽度
       │    ├─ 判定：override==='compact' || (override==='auto' && width < 600)
       │    ├─ override 变化 → localStorage
       │    └─ 返回 { compact, toggleCompact }
       ├─ <div className="app-container" ref data-compact={compact || undefined}>
       └─ <Toolbar compactMode onCompactModeToggle={toggleCompact} />
            └─ 按钮点击 → toggleCompact → 重新判定 → data-compact 属性切换
```

CSS：`.app-container[data-compact] .left-panel, .app-container[data-compact] .right-panel { display: none; }`

## 接口签名（效果契约）

```typescript
/** 紧凑模式阈值（px）：容器宽度低于该值自动隐藏左右面板 */
export const COMPACT_WIDTH = 600;

/** 手动覆盖状态：auto=跟随宽度；compact=强制紧凑；expanded=强制展开 */
export type CompactOverride = 'auto' | 'compact' | 'expanded';

/** 纯判定：给定手动覆盖与容器宽度，返回是否紧凑（width<=0 视为未知，auto 下不紧凑） */
export function resolveCompactMode(override: CompactOverride, width: number): boolean;

export interface CompactModeState {
  /** 当前是否紧凑（手动覆盖优先，否则跟随宽度） */
  compact: boolean;
  /** 切换手动覆盖：当前紧凑 → expanded；否则 → compact */
  toggleCompact: () => void;
}

/** 监听容器宽度并返回紧凑状态；手动覆盖持久化到 localStorage */
export function useCompactMode(ref: RefObject<HTMLElement | null>): CompactModeState;
```

Toolbar 新增可选 props（不传则按钮不渲染，保持既有调用方兼容）：

```typescript
interface ToolbarProps {
  /** 当前是否紧凑（控制按钮文案与 title） */
  compactMode?: boolean;
  /** 切换紧凑模式 */
  onCompactModeToggle?: () => void;
}
```

## 评审记录

- 评审时间：2026-12-13
- 评审方式：用户确认阈值 600px、保留手动切换按钮；设计确认后进入实现
- 评审结论：确认，开始实现
- 修订历史：初版；实现中补充「紧凑状态 Toolbar 允许换行，保证按钮可点」

## 落地验证记录

**验证时间**：2026-12-13
**验证人**：TraeCode Agent

### 实现效果逐项核对

| 场景 | 结论 | 证据 |
|------|------|------|
| 窄视口自动紧凑 | 已落地 | `useCompactMode` 单元测试：宽度 500 → `data-compact` 存在；700 → 移除 |
| 宽视口正常显示 | 已落地 | 同一测试的反向断言；`resolveCompactMode('auto', 600) === false` |
| 宽度未知不闪隐藏 | 已落地 | `resolveCompactMode('auto', 0) === false` 测试通过 |
| 手动紧凑 | 已落地 | 测试：宽视口点击后 `data-compact` 存在，`localStorage['mermaid-editor-compact-override'] === 'compact'` |
| 手动展开（窄视口） | 已落地 | 测试：宽度 200 时紧凑，点击后移除 `data-compact`，存储为 `expanded` |
| 三外壳行为一致 | 已落地（代码路径） | `graph-canvas.tsx` / `sequence-canvas.tsx` / `specialized-shell.tsx` 均挂 ref、`data-compact` 并向 Toolbar 传紧凑状态；切换图表复用同一 hook |
| 面板折叠状态不受影响 | 已落地（静态） | 仅新增 `display:none` 规则，未触碰 `leftCollapsed/rightCollapsed` 状态与内联宽度 |
| 工具栏按钮可达 | 已落地 | 紧凑状态 `.toolbar { flex-wrap: wrap; height: auto; min-height }`，窄视口下按钮换行不裁切 |

### 测试与构建证据

- `pnpm --filter @mermaid2aichat/editor test`：26 个测试文件、551 个用例全部通过（含新增 `test/unit/compact-mode.test.tsx` 6 个用例）
- `pnpm --filter @mermaid2aichat/vscode-extension build`：webview 构建成功；产物 CSS 中 `data-compact` 规则 3 处；JS 包含 `mermaid-editor-compact-override`
- `pnpm --filter @mermaid2aichat/vscode-extension typecheck`：通过
- `pnpm --filter @mermaid2aichat/editor typecheck` / `build`：被**既有** stateDiagram 相关改动阻断（`node-templates.ts`、`edges/index.ts`、`graph-canvas-helpers.ts` 共 9 个类型错误），错误列表不含本次新增/修改文件；该问题属于工作区未完成的 state 图改动，未在本任务范围内处理
- VSIX 1.2 MB 重新打包并覆盖安装；安装目录 `dist/webview/assets/index-Byn-CP5H.css` 含 `data-compact` 规则（3 处），`index-BBqj_d80.js` 为对应构建产物

### 文件清单核对

| 文件 | 结论 |
|------|------|
| `packages/editor/src/hooks/compact-mode.ts` | 已落地 |
| `packages/editor/test/unit/compact-mode.test.tsx` | 已落地 |
| `packages/editor/src/components/toolbar.tsx` | 已落地（新增紧凑/展开按钮与两个可选 props） |
| `packages/editor/src/graph-canvas.tsx` | 已落地 |
| `packages/editor/src/sequence/sequence-canvas.tsx` | 已落地 |
| `packages/editor/src/specialized/shared/specialized-shell.tsx` | 已落地 |
| `packages/editor/src/styles.css` | 已落地（隐藏面板 + 紧凑工具栏换行） |
| `docs/design/design-20261213-editor-responsive-compact.md` | 已落地 |
| `docs/参考文档索引.md` | 已落地 |

### 接口签名核对

- `COMPACT_WIDTH` / `CompactOverride` / `resolveCompactMode` / `useCompactMode` / `CompactModeState` — 已落地
- `ToolbarProps.compactMode` / `onCompactModeToggle`（可选，未传则不渲染按钮）— 已落地

### 未覆盖项

- 真机 UI（右侧视口窄宽度下自动隐藏、按钮切换动画/布局）需重载 TRAE CN 后由用户确认
- web editor 真机未启动服务验证；其 Vite 配置同样 alias editor 源码，逻辑一致
- 既有 stateDiagram 类型错误导致 editor 包整体 `build` 失败，若需产出 editor dist 需先修复该批错误（非本任务引入）
