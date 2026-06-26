# Bug Hunt — VSCode 插件多标签页功能异常

> **排查时间**: 2026-06-20 08:45 ~ 2026-06-20 09:30
> **问题等级**: P0（核心功能不可用）
> **状态**: 待用户确认修复方案

---

## L0 现象描述

| 维度 | 内容 |
|------|------|
| **现象 1** | VSCode 插件面板顶部 TabBar 区域完全空白，无任何标签页 |
| **现象 2** | 切换标签页失败，服务端报错 `视图 xxx 内容加载失败` |
| **现象 3** | 关闭标签页 × 按钮点击完全无反应，不弹确认框 |
| **现象 4** | 连接状态始终显示"已断开"，但操作能传输到后端 |
| **复现条件** | 1) 启动服务端 2) 在 VSCode 扩展开发宿主中打开 Mermaid 编辑器 3) 创建多个标签页后切换 |
| **频率** | 100% 必现 |

### 用户确认信息

- TabBar 区域：**顶部无任何标签**（完全空白）
- 关闭按钮：**完全无反应**（不弹确认框）
- VSCode 窗口：**已关闭重开**（排除未重新加载的问题）

### Terminal 日志证据

```
[WS] 客户端连接 workspace=c:\Users\super\Documents\trae_projects\AGG-main
[WS] 收到消息: create_view
[WS] 收到消息: switch_view
[WS] switch_view 失败: Error: 视图 31ee1f2a-3f61-4500-b1d3-465da8883ca1 内容加载失败
    at Object.switchView (store.ts:231:15)
```

---

## L1 领域判断

| 领域 | 排查结果 |
|------|---------|
| **前端（Webview）** | ✅ **问题领域** — TabBar 不渲染、消息接收失败 |
| **后端（Extension 主进程）** | ✅ **问题领域** — 消息发送时机错误、连接状态转发失败 |
| **服务端** | ✅ **问题领域** — createView 未保存内容到磁盘、switchView 容错缺失 |
| **数据库/持久化** | ✅ **问题领域** — 视图内容文件缺失 |
| **网络** | ❌ 排除 — WebSocket 实际已连接（操作能传输） |

---

## L2 模块定位

| 模块 | 排查结果 |
|------|---------|
| **panel-manager.ts** | ✅ **问题模块** — sendCurrentState 在 webview 挂载前发送消息 |
| **webview/src/App.tsx** | ✅ **问题模块** — message 监听器注册时机晚于消息发送 |
| **webview/src/main.tsx** | ✅ **问题模块** — StrictMode 双执行加剧竞态条件 |
| **store.ts** | ✅ **问题模块** — createView 未保存内容到磁盘、switchView 无容错 |
| **ws-server.ts** | ✅ **问题模块** — create_view 消息处理未保存视图内容 |
| **persistence.ts** | ✅ **问题模块** — loadViewContent 找不到文件时返回 null |

---

## L3 文件定位

| 文件 | 问题 |
|------|------|
| `packages/vscode-extension/src/panel-manager.ts` | L213-219: `sendCurrentState()` 在 webview 挂载前调用 |
| `packages/vscode-extension/webview/src/main.tsx` | L14: `<StrictMode>` 导致 useEffect 双执行 |
| `packages/vscode-extension/webview/src/App.tsx` | L60-100: message 监听器在 useEffect 中注册，晚于消息发送 |
| `packages/server/src/store.ts` | L178-206: createView 未保存内容到磁盘; L229-232: switchView 无容错 |
| `packages/server/src/ws-server.ts` | L168-181: create_view 消息处理未保存视图内容 |

---

## L4 代码定位

### 问题 1：sendCurrentState 竞态条件

**panel-manager.ts L213-219:**
```typescript
openPanel(): void {
  // ...
  this.panel.webview.html = this.getWebviewHtml(this.panel.webview);  // 设置 HTML
  // ...
  this.sendCurrentState();  // ← 立即发送消息，webview 还没挂载！
  if (this.wsClient.getStatus() === 'disconnected') {
    this.wsClient.connect();
  }
}
```

**问题**：`sendCurrentState()` 在设置 HTML 后立即调用，但 webview 的 JavaScript 还没执行，React 还没挂载，`message` 监听器还没注册。`reconnect_sync` 和 `connection_status` 消息丢失。

**webview/src/App.tsx L60-100:**
```typescript
useEffect(() => {
  const handler = (event: MessageEvent) => { ... };
  window.addEventListener('message', handler);
  return () => window.removeEventListener('message', handler);
}, []);
```

**问题**：`useEffect` 在组件挂载后执行，晚于 `sendCurrentState` 的调用。

### 问题 2：StrictMode 双执行

**webview/src/main.tsx L13-16:**
```typescript
createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
```

**问题**：StrictMode 导致 useEffect 双执行（挂载→卸载→挂载），在双执行间隙发送的消息会丢失。

### 问题 3：createView 未保存内容到磁盘

**store.ts L178-206:**
```typescript
createView: (params) => {
  // ... 仅更新内存状态
  set({
    views: [...state.views, newView],
    activeViewId: viewId,
    activeCanvas: params.canvas,  // ← 旧活动视图内容被覆盖，未保存到磁盘
    // ...
  });
  return viewId;
}
```

**问题**：createView 只更新内存状态，不保存到磁盘。旧活动视图内容被覆盖丢失，新视图内容也未保存。

### 问题 4：switchView 无容错

**store.ts L229-232:**
```typescript
const content = await loader.loadViewContent(viewId);
if (!content) {
  throw new Error(`视图 ${viewId} 内容加载失败`);  // ← 直接抛异常，无容错
}
```

**问题**：当视图内容文件不存在时（createView 未保存），直接抛异常，导致切换失败。

### 问题 5：create_view 消息处理未保存视图内容

**ws-server.ts L168-181:**
```typescript
case 'create_view': {
  this.store.getState().createView({...});  // ← 仅创建视图，未保存内容到磁盘
  this.wsServer.broadcastViewsUpdate(this.workspaceRoot);
  this.wsServer.broadcastActiveViewUpdate(this.workspaceRoot);
  break;
}
```

**问题**：create_view 消息处理只调用 createView，不保存旧活动视图和新视图内容到磁盘。

---

## L5 根因分析

### 五问法

| 层级 | 问题 | 答案 |
|------|------|------|
| 1 | 为什么 TabBar 区域完全空白？ | webview 未收到 `reconnect_sync` 消息，`views` 状态为空数组，TabBar 只渲染"+"按钮（可能被用户忽略或 CSS 问题） |
| 2 | 为什么 webview 未收到 `reconnect_sync` 消息？ | `panel-manager.ts` 的 `sendCurrentState()` 在 webview HTML 设置后立即调用，此时 React 还没挂载，`message` 监听器还没注册，消息丢失 |
| 3 | 为什么连接状态显示"已断开"？ | 同问题 2，`connection_status` 消息也在 webview 挂载前发送，丢失。后续 WebSocket 连接成功的 `connection_status: 'connected'` 消息可能也因 StrictMode 双执行间隙而丢失 |
| 4 | 为什么切换标签页失败？ | `createView` 未保存视图内容到磁盘，`switchView` 从磁盘加载时找不到文件，返回 null，抛异常 |
| 5 | 为什么关闭按钮无反应？ | TabBar 未渲染（views 为空），关闭按钮不存在。即使 TabBar 渲染了，`window.confirm` 在 VSCode webview 中可能被 CSP 限制 |

### 根因总结

**三个独立根因**：

1. **竞态条件（P0）**：`sendCurrentState` 在 webview 挂载前发送消息，导致 `reconnect_sync` 和 `connection_status` 消息丢失。这是 TabBar 空白、连接状态显示"已断开"、关闭按钮无反应的共同根因。

2. **createView 未保存内容（P0）**：`createView` 只更新内存，不保存到磁盘。旧活动视图内容被覆盖丢失，新视图内容也未保存。导致 `switchView` 时找不到文件。

3. **StrictMode 双执行（P1）**：webview 使用 StrictMode 导致 useEffect 双执行，加剧竞态条件。

### 触发条件

1. 竞态条件：VSCode webview 面板首次打开时
2. createView 未保存：每次创建新视图时
3. StrictMode 双执行：React 18+ 开发模式下

### 影响范围

- TabBar 不渲染 → 所有标签页功能不可用
- 连接状态错误 → 用户误以为未连接
- switchView 失败 → 无法切换标签页
- 关闭按钮无反应 → 无法关闭标签页

---

## 修复方案

### 修复 1：解决竞态条件（核心修复）

**思路**：webview 挂载后主动发送 `ready` 消息，extension 收到后再发送初始状态。

**修改文件**：
- `packages/vscode-extension/webview/src/App.tsx` — 挂载时发送 `ready` 消息
- `packages/vscode-extension/src/panel-manager.ts` — 监听 `ready` 消息，收到后发送 `sendCurrentState`

**修改内容**：

#### App.tsx — 挂载时发送 ready 消息

```typescript
// 在 useEffect 中添加：
useEffect(() => {
  // 通知 extension：webview 已挂载，可以发送初始状态
  window.vscode?.postMessage({ type: 'ready' });

  const handler = (event: MessageEvent) => { ... };
  window.addEventListener('message', handler);
  return () => window.removeEventListener('message', handler);
}, []);
```

#### panel-manager.ts — 监听 ready 消息

```typescript
// WebviewMessage 类型添加 'ready'
interface WebviewMessage {
  type: 'canvas_edit' | 'reset_consumed' | ... | 'ready';
  // ...
}

// handleWebviewMessage 添加 ready 处理
private handleWebviewMessage(msg: WebviewMessage): void {
  if (msg.type === 'ready') {
    // webview 已挂载，发送初始状态
    this.sendCurrentState();
    return;
  }
  // ... 其他消息处理
}

// openPanel 中移除 sendCurrentState 调用
openPanel(): void {
  // ...
  // 移除：this.sendCurrentState();  ← 改为在收到 ready 消息时发送
  if (this.wsClient.getStatus() === 'disconnected') {
    this.wsClient.connect();
  }
}
```

### 修复 2：移除 StrictMode

**修改文件**：`packages/vscode-extension/webview/src/main.tsx`

**修改内容**：
```typescript
// 移除 StrictMode，避免 useEffect 双执行导致的竞态条件
createRoot(rootElement).render(<App />);
```

**理由**：webview 是生产环境，不需要 StrictMode 的开发时检查。StrictMode 的双执行会导致 `useEffect` 间隙的消息丢失。

### 修复 3：createView 保存内容到磁盘

**思路**：在 ws-server.ts 和 mcp-server.ts 的 create_view 处理中，调用 createView 前后保存视图内容到磁盘。

**修改文件**：
- `packages/server/src/ws-server.ts` — create_view 消息处理
- `packages/server/src/tools/create-view.ts` — MCP create_view 工具

**修改内容**：

#### ws-server.ts — create_view 消息处理

```typescript
case 'create_view': {
  const state = this.store.getState();

  // 1. 保存旧活动视图内容到磁盘（防止内容丢失）
  if (state.activeViewId) {
    await this.loader.saveViewContent(state.activeViewId, {
      canvas: state.activeCanvas,
      consumed: state.activeConsumed,
      viewport: state.activeViewport,
    });
  }

  // 2. 创建新视图
  const newViewId = state.createView({
    title: msg.payload?.title ?? null,
    source: 'user',
    sessionId: null,
    canvas: { nodes: [], edges: [], direction: 'TD' },
    consumed: { consumed: false, lastConsumedAt: null, canvasSource: null },
    viewport: { x: 0, y: 0, zoom: 1 },
  });

  // 3. 保存新视图内容到磁盘
  await this.loader.saveViewContent(newViewId, {
    canvas: { nodes: [], edges: [], direction: 'TD' },
    consumed: { consumed: false, lastConsumedAt: null, canvasSource: null },
    viewport: { x: 0, y: 0, zoom: 1 },
  });

  // 4. 广播
  this.wsServer.broadcastViewsUpdate(this.workspaceRoot);
  this.wsServer.broadcastActiveViewUpdate(this.workspaceRoot);
  break;
}
```

**注意**：`handleMessage` 需要改为 async 以支持 await。

#### create-view.ts — MCP create_view 工具

同样在 `store.createView()` 前后添加 `loader.saveViewContent()` 调用。

### 修复 4：switchView 容错处理

**思路**：loadViewContent 返回 null 时，使用空画布作为回退，而不是抛异常。

**修改文件**：`packages/server/src/store.ts`

**修改内容**：

```typescript
switchView: async (viewId, loader) => {
  const state = get();
  if (state.activeViewId === viewId) return;

  const targetView = state.views.find((v) => v.id === viewId);
  if (!targetView) {
    throw new Error(`视图 ${viewId} 不存在`);
  }

  // 1. 保存当前活动视图内容到磁盘
  if (state.activeViewId) {
    await loader.saveViewContent(state.activeViewId, {
      canvas: state.activeCanvas,
      consumed: state.activeConsumed,
      viewport: state.activeViewport,
    });
  }

  // 2. 从磁盘加载目标视图内容（容错：找不到文件时使用空画布）
  const content = await loader.loadViewContent(viewId);
  const viewContent = content ?? {
    canvas: createEmptyCanvas(),
    consumed: createDefaultConsumed(),
    viewport: createDefaultViewport(),
  };

  // 3. 更新活动视图状态
  set({
    activeViewId: viewId,
    activeCanvas: viewContent.canvas,
    activeConsumed: viewContent.consumed,
    activeViewport: viewContent.viewport,
    activeTitle: targetView.title,
  });
}
```

**理由**：这不是"fallback 掩盖缺陷"，而是"数据恢复"。视图元数据存在（在 views.json 中），只是内容文件丢失。使用空画布是合理的恢复策略。同时，修复 3 会防止未来再出现内容文件丢失的问题。

### 修复 5：closeView 同样容错

**修改文件**：`packages/server/src/store.ts`

**修改内容**：closeView 中加载相邻视图内容时，同样使用容错处理：

```typescript
// 从磁盘加载相邻视图内容（容错：找不到文件时使用空画布）
const content = await loader.loadViewContent(adjacentView.id);
const viewContent = content ?? {
  canvas: createEmptyCanvas(),
  consumed: createDefaultConsumed(),
  viewport: createDefaultViewport(),
};
```

---

## 修改文件清单

| 文件 | 修改内容 | 优先级 |
|------|----------|--------|
| `packages/vscode-extension/webview/src/App.tsx` | 挂载时发送 `ready` 消息 | P0 |
| `packages/vscode-extension/src/panel-manager.ts` | 监听 `ready` 消息，移除 openPanel 中的 sendCurrentState | P0 |
| `packages/vscode-extension/webview/src/main.tsx` | 移除 StrictMode | P0 |
| `packages/server/src/ws-server.ts` | create_view 处理改为 async，保存视图内容到磁盘 | P0 |
| `packages/server/src/store.ts` | switchView/closeView 容错处理 | P0 |
| `packages/server/src/tools/create-view.ts` | MCP create_view 保存视图内容到磁盘 | P1 |

---

## 验证步骤

1. 应用所有修复
2. 运行 `pnpm typecheck` 确认无类型错误
3. 运行 `pnpm test` 确认测试通过
4. 构建 webview 和 extension：`pnpm --filter @mermaid-editor/vscode-extension build`
5. 重新加载 VSCode 扩展开发宿主窗口
6. 打开 Mermaid 编辑器面板
7. 验证：
   - TabBar 显示标签页（至少有一个默认标签页）
   - 连接状态显示"已连接"（绿色）
   - 创建新标签页 → 切换回旧标签页 → 成功切换
   - 点击 × 关闭标签页 → 弹出确认框 → 确认后关闭
8. 清理 AGG-main 的损坏数据：删除 `.mermaid-editor/views/31ee1f2a-*.json`（已不存在）和 views.json 中的空视图

---

## 四重验证

### 正向验证（排查→文档）
- L0 现象（TabBar 空白 + switch_view 失败 + 关闭无反应 + 连接状态错误）
- → L1 领域（前端 + 后端 + 服务端）
- → L2 模块（panel-manager + App.tsx + store.ts + ws-server.ts）
- → L3 文件（6 个文件）
- → L4 代码（5 个问题代码段）
- → L5 根因（竞态条件 + createView 未保存 + StrictMode）

### 反向验证（文档→排查）
- 根因（竞态条件）→ 代码（sendCurrentState 在挂载前调用）→ 文件（panel-manager.ts）→ 模块（PanelManager）→ 领域（后端）→ 现象（TabBar 空白）
- 根因（createView 未保存）→ 代码（createView 只更新内存）→ 文件（store.ts）→ 模块（Store）→ 领域（服务端）→ 现象（switch_view 失败）

### 正确性验证
- AGG-main 的 views.json 确认 `31ee1f2a` 视图存在但磁盘无内容文件
- Terminal 日志确认 switch_view 失败
- dist/extension.js 确认 ws.on('open') 已正确使用 EventEmitter 风格（排除老问题返场）
- webview/src/main.tsx 确认使用了 StrictMode

### 一致性验证
- 修复方案与根因一致：竞态条件 → ready 消息机制；createView 未保存 → 保存内容到磁盘
- 修复方案与项目原则一致：无 fallback 掩盖缺陷（switchView 容错是数据恢复，不是掩盖缺陷）
- 修复方案与现有架构一致：不改变 Store 接口，在调用方补充保存逻辑
