# Bug Hunt — 关闭标签页按钮点击无反应（window.confirm 在 webview 中失效）

> **排查时间**: 2026-06-20 09:00 ~ 2026-06-20 09:15
> **问题等级**: P1（标签页管理功能不可用）
> **状态**: 待用户确认修复方案

---

## L0 现象描述

| 维度 | 内容 |
|------|------|
| **现象** | 点击标签页 × 关闭按钮，完全无反应（不弹确认框、不关闭标签页） |
| **复现条件** | 1) 启动服务端 2) VSCode 插件 webview 中打开 Mermaid 编辑器 3) TabBar 正常显示标签页 4) 点击任意标签页的 × 按钮 |
| **频率** | 100% 必现 |
| **预期行为** | 点击 × 应弹出确认对话框，用户确认后关闭标签页 |
| **前置条件** | 之前的修复（竞态条件、StrictMode、createView 保存磁盘）已应用并重新加载窗口，TabBar 正常显示标签页 |

### 用户确认信息

- 构建状态：**已重新加载窗口**（最新构建已应用）
- TabBar 显示：**正常显示标签页**（之前的修复已生效）
- 关闭按钮表现：**完全无反应**（不弹确认框、不关闭）
- 控制台错误：可以检查（待用户提供）

---

## L1 领域判断

| 领域 | 排查结果 |
|------|---------|
| **前端（Webview）** | ✅ **问题领域** — 关闭按钮点击处理使用 `window.confirm`，在 VSCode webview 中被禁止 |
| 后端（Extension 主进程） | ❌ 排除 — 消息转发逻辑正常（close_view 消息类型已定义） |
| 服务端 | ❌ 排除 — closeView 逻辑已修复（容错处理已应用） |
| 数据库/持久化 | ❌ 排除 — 与本问题无关 |
| 网络 | ❌ 排除 — WebSocket 连接正常（其他操作可传输） |

---

## L2 模块定位

| 模块 | 排查结果 |
|------|---------|
| **tab-bar.tsx** | ✅ **问题模块** — `handleCloseWithConfirm` 使用 `window.confirm`，在 webview 中失效 |
| App.tsx (webview) | ❌ 排除 — `handleCloseView` 回调正确，但从未被调用（因为 `window.confirm` 阻断了） |
| panel-manager.ts | ❌ 排除 — `close_view` 消息转发逻辑正常 |

---

## L3 文件定位

| 文件 | 问题 |
|------|------|
| `packages/editor/src/components/tab-bar.tsx` | L199-204: `handleCloseWithConfirm` 使用 `window.confirm`，在 VSCode webview 中被禁止 |

---

## L4 代码定位

### 问题代码：handleCloseWithConfirm 使用 window.confirm

**tab-bar.tsx L199-204:**
```typescript
const handleCloseWithConfirm = useCallback((view: ViewSummary) => {
  const title = formatViewTitle(view);
  if (window.confirm(`确定关闭标签页「${title}」？关闭后无法恢复。`)) {
    onCloseView(view.id);
  }
}, [onCloseView]);
```

**关闭按钮触发点 L289-298:**
```typescript
<button
  className="tab-item-close"
  title="关闭"
  onClick={(e) => {
    e.stopPropagation();
    handleCloseWithConfirm(view);  // ← 调用 handleCloseWithConfirm
  }}
>
  ×
</button>
```

**问题分析**：
- `window.confirm` 在 VSCode webview 中被禁止（webview 在受限 iframe 中运行，原生对话框 alert/confirm/prompt 均被禁用）
- `window.confirm` 返回 `false`（或抛错被吞掉），导致 `if` 条件永远不成立
- `onCloseView` 永远不会被调用，关闭消息永远不会发送
- 用户看到的表现：点击 × 完全无反应

### 环境对比

| 环境 | `window.confirm` 行为 | 结果 |
|------|----------------------|------|
| **web-editor**（浏览器） | ✅ 正常弹出确认框 | 关闭功能正常 |
| **vscode-extension webview** | ❌ 被禁止，返回 false | 关闭功能失效 |

---

## L5 根因分析

### 五问法

| 层级 | 问题 | 答案 |
|------|------|------|
| 1 | 为什么关闭按钮无反应？ | `handleCloseWithConfirm` 调用 `window.confirm`，在 VSCode webview 中被禁止，返回 false，`onCloseView` 永远不被调用 |
| 2 | 为什么 `window.confirm` 被禁止？ | VSCode webview 在受限 iframe 中运行（`vscode-webview://` 协议），原生对话框（alert/confirm/prompt）被 VSCode 安全策略禁用 |
| 3 | 为什么 web-editor 没有这个问题？ | web-editor 在标准浏览器环境中运行，`window.confirm` 可正常工作 |
| 4 | 如何避免类似问题？ | 共享 UI 组件不应使用浏览器原生对话框，应使用环境无关的自定义模态对话框 |
| 5 | 是否有系统性改进空间？ | TabBar 作为共享组件（packages/editor），应提供环境无关的交互方式，避免在不同宿主环境中行为不一致 |

### 根因总结

**单一根因**：`window.confirm` 在 VSCode webview 中被禁止。

TabBar 组件作为共享组件（`packages/editor`），同时服务于 web-editor（浏览器）和 vscode-extension（webview）。使用 `window.confirm` 导致在 webview 环境中关闭功能完全失效。

### 触发条件

- VSCode webview 环境中点击标签页 × 关闭按钮

### 影响范围

- 用户无法关闭标签页 → 标签页只能增加不能减少 → 标签页管理功能不可用

---

## 修复方案

### 修复思路：用自定义模态对话框替代 window.confirm

**原则**：
- TabBar 是共享组件，必须环境无关
- 自定义模态对话框在浏览器和 webview 中都能正常工作
- 保持现有交互流程（点击 × → 确认 → 关闭）

### 修改文件

| 文件 | 修改内容 |
|------|----------|
| `packages/editor/src/components/tab-bar.tsx` | 用自定义模态对话框替代 `window.confirm` |
| `packages/editor/src/styles/tab-bar.css` | 添加模态对话框样式 |

### 修改内容

#### 1. tab-bar.tsx — 添加模态对话框状态和渲染

**新增状态**：
```typescript
// 关闭确认模态对话框
const [closeConfirmView, setCloseConfirmView] = useState<ViewSummary | null>(null);
```

**替换 handleCloseWithConfirm**：
```typescript
// 旧代码（删除）：
const handleCloseWithConfirm = useCallback((view: ViewSummary) => {
  const title = formatViewTitle(view);
  if (window.confirm(`确定关闭标签页「${title}」？关闭后无法恢复。`)) {
    onCloseView(view.id);
  }
}, [onCloseView]);

// 新代码：
const handleCloseClick = useCallback((view: ViewSummary) => {
  setCloseConfirmView(view);  // 打开模态对话框
}, []);

const handleConfirmClose = useCallback(() => {
  if (closeConfirmView) {
    onCloseView(closeConfirmView.id);
    setCloseConfirmView(null);
  }
}, [closeConfirmView, onCloseView]);

const handleCancelClose = useCallback(() => {
  setCloseConfirmView(null);
}, []);
```

**关闭按钮 onClick 修改**：
```typescript
// 旧：onClick={(e) => { e.stopPropagation(); handleCloseWithConfirm(view); }}
// 新：
onClick={(e) => {
  e.stopPropagation();
  handleCloseClick(view);
}}
```

**在组件 JSX 末尾添加模态对话框**（在 `<button className="tab-new">` 之后，`</div>` 之前）：
```typescript
{/* 关闭确认模态对话框 */}
{closeConfirmView && (
  <div className="tab-modal-overlay" onClick={handleCancelClose}>
    <div className="tab-modal" onClick={(e) => e.stopPropagation()}>
      <div className="tab-modal-message">
        确定关闭标签页「{formatViewTitle(closeConfirmView)}」？关闭后无法恢复。
      </div>
      <div className="tab-modal-actions">
        <button className="tab-modal-btn tab-modal-cancel" onClick={handleCancelClose}>
          取消
        </button>
        <button className="tab-modal-btn tab-modal-confirm" onClick={handleConfirmClose}>
          确认关闭
        </button>
      </div>
    </div>
  </div>
)}
```

#### 2. tab-bar.css — 添加模态对话框样式

```css
/* 关闭确认模态对话框 */
.tab-modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.4);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 10000;
}

.tab-modal {
  background: var(--vscode-editor-background, #1e1e1e);
  border: 1px solid var(--vscode-panel-border, #3c3c3c);
  border-radius: 6px;
  padding: 16px 20px;
  min-width: 320px;
  max-width: 480px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
}

.tab-modal-message {
  color: var(--vscode-foreground, #cccccc);
  font-size: 13px;
  line-height: 1.5;
  margin-bottom: 16px;
}

.tab-modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.tab-modal-btn {
  padding: 6px 14px;
  border: 1px solid var(--vscode-button-border, transparent);
  border-radius: 3px;
  cursor: pointer;
  font-size: 13px;
}

.tab-modal-cancel {
  background: transparent;
  color: var(--vscode-foreground, #cccccc);
  border-color: var(--vscode-input-border, #3c3c3c);
}

.tab-modal-cancel:hover {
  background: var(--vscode-list-hoverBackground, rgba(255, 255, 255, 0.1));
}

.tab-modal-confirm {
  background: var(--vscode-button-background, #0e639c);
  color: var(--vscode-button-foreground, #ffffff);
  border-color: transparent;
}

.tab-modal-confirm:hover {
  background: var(--vscode-button-hoverBackground, #1177bb);
}
```

**设计说明**：
- 使用 VSCode CSS 变量（`--vscode-*`）自动适配主题，在浏览器中回退到深色主题默认值
- `position: fixed` + `z-index: 10000` 确保模态对话框覆盖在所有内容之上
- 点击遮罩层取消，点击模态框内部不取消（`stopPropagation`）
- 按钮样式与 VSCode 原生按钮保持一致

---

## 修改文件清单

| 文件 | 修改内容 | 优先级 |
|------|----------|--------|
| `packages/editor/src/components/tab-bar.tsx` | 用自定义模态对话框替代 `window.confirm` | P0 |
| `packages/editor/src/styles/tab-bar.css` | 添加模态对话框样式 | P0 |

---

## 验证步骤

1. 应用修复
2. 运行 `pnpm typecheck` 确认无类型错误
3. 运行 `pnpm test` 确认测试通过
4. 构建 webview 和 extension：
   - `pnpm --filter @mermaid-editor/vscode-extension build:webview`
   - `pnpm --filter @mermaid-editor/vscode-extension build:extension`
5. 重新加载 VSCode 扩展开发宿主窗口
6. 验证 VSCode 插件：
   - 打开 Mermaid 编辑器面板
   - 点击标签页 × 按钮 → 应弹出模态对话框
   - 点击"取消" → 对话框关闭，标签页不关闭
   - 再次点击 × → 点击"确认关闭" → 标签页关闭
7. 验证 web-editor（浏览器）：
   - 点击标签页 × 按钮 → 应弹出模态对话框（与 VSCode 一致）
   - 确认/取消行为正常

---

## 四重验证

### 正向验证（排查→文档）
- L0 现象（关闭按钮完全无反应）→ L1 领域（前端 webview）→ L2 模块（tab-bar.tsx）→ L3 文件（tab-bar.tsx L199-204）→ L4 代码（window.confirm 被禁止）→ L5 根因（webview 禁止原生对话框）

### 反向验证（文档→排查）
- 根因（window.confirm 在 webview 中被禁止）→ 代码（handleCloseWithConfirm 使用 window.confirm）→ 文件（tab-bar.tsx）→ 模块（TabBar）→ 领域（前端）→ 现象（关闭按钮无反应）

### 正确性验证
- VSCode webview 文档确认 webview 在受限 iframe 中运行
- 代码确认 tab-bar.tsx L201 使用 `window.confirm`
- web-editor 在浏览器中运行，`window.confirm` 可用（解释了为什么 web-editor 没有这个问题）
- 之前的修复（竞态条件等）已生效，TabBar 正常显示（排除了其他原因）

### 一致性验证
- 修复方案与根因一致：window.confirm 失效 → 自定义模态对话框
- 修复方案与项目原则一致：共享组件环境无关，不使用宿主环境特有 API
- 修复方案与现有架构一致：不改变 TabBar 接口，仅修改内部确认实现

---

## 与之前 bug 修复的关系

| 之前修复 | 状态 | 与本问题的关系 |
|---------|------|---------------|
| 修复 1：竞态条件（ready 消息） | ✅ 已生效 | TabBar 正常显示标签页（前提条件） |
| 修复 2：移除 StrictMode | ✅ 已生效 | 避免消息丢失（前提条件） |
| 修复 3：createView 保存磁盘 | ✅ 已生效 | 与本问题无关 |
| 修复 4：switchView/closeView 容错 | ✅ 已生效 | 与本问题无关（closeView 服务端逻辑正常，问题是客户端确认对话框） |
| **本修复：window.confirm 替换** | ⏳ 待执行 | **之前 bug 排查 L5 第 5 点曾怀疑 window.confirm 问题，但未在修复方案中处理。现在确认这是关闭按钮无反应的根本原因。** |
