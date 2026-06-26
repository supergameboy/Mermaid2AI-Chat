# Bug Hunt — VSCode 插件一直显示"未连接"

> **排查时间**: 2026-06-19 23:30:43 ~ 2026-06-19 23:50:00
> **问题等级**: P0（核心功能不可用）
> **状态**: ✅ 已修复（待用户验证）

---

## L0 现象描述

| 维度 | 内容 |
|------|------|
| **现象** | VSCode 插件面板一直显示"已断开"（红色），WebSocket 连接无法建立 |
| **复现条件** | 1) 启动 Mermaid 编辑器服务端（14514 端口） 2) 在 VSCode 扩展开发宿主中执行"打开 Mermaid 编辑器"命令 3) 面板打开后显示"已断开" |
| **频率** | 100% 必现 |
| **预期行为** | 面板打开后应显示"已连接"（绿色），WebSocket 连接成功 |
| **实际行为** | 面板打开后一直显示"已断开"（红色） |

### 用户确认信息

- 显示文字：**"已断开"（红色）** — 说明 WebSocket 从未成功连接，或重连次数耗尽
- 服务器状态：**服务器在运行** — 排除服务端未启动的问题
- 工作区：**在项目本身调试** — 排除 workspaceRoot 错误的问题

---

## L1 领域判断

| 领域 | 排查结果 |
|------|---------|
| **前端（Webview）** | ❌ 排除 — Webview 只负责显示 connectionStatus 状态，不负责 WebSocket 连接 |
| **后端（Extension 主进程）** | ✅ **问题领域** — WsClient 在 Extension 主进程中运行，负责 WebSocket 连接 |
| **数据库** | ❌ 排除 — 无数据库 |
| **网络** | ❌ 排除 — Node.js 脚本测试 `ws://localhost:14514/ws` 连接成功 |
| **其他** | ❌ 排除 |

### 网络验证

```
node -e "const WebSocket = require('ws'); const ws = new WebSocket('ws://localhost:14514/ws'); ws.on('open', () => { console.log('WebSocket 连接成功'); ws.close(); process.exit(0); }); ws.on('error', (err) => { console.log('WebSocket 连接失败:', err.message); process.exit(1); }); setTimeout(() => { console.log('WebSocket 连接超时'); process.exit(1); }, 3000);"
```

结果：**WebSocket 连接成功** — 服务端 WebSocket 正常工作

---

## L2 模块定位

| 模块 | 排查结果 |
|------|---------|
| **server-manager.ts** | ❌ 排除 — 服务器在运行，健康检查通过 |
| **panel-manager.ts** | ❌ 排除 — openPanel() 正确调用了 wsClient.connect() |
| **ws-client.ts** | ✅ **问题模块** — WebSocket 连接逻辑在此模块 |

---

## L3 文件定位

| 文件 | 排查结果 |
|------|---------|
| **ws-client.ts** | ✅ **问题文件** — connect() 方法中的事件注册方式有误 |
| **dist/extension.js** | ✅ **问题证据** — esbuild 打包后 `ws` 库的 `onopen`/`onclose`/`onerror` 丢失 setter |

---

## L4 代码定位

### 问题代码：ws-client.ts L81-109

```typescript
ws.onopen = () => {           // ← 问题：使用属性赋值方式注册回调
  this.reconnectAttempt = 0;
  this.setStatus('connected');
  console.log('[VSCode-WS] 已连接到 Mermaid 服务端');
};

ws.on('message', (data: WebSocket.RawData) => {  // ← 正确：使用 EventEmitter 风格
  // ...
});

ws.onclose = () => {          // ← 问题：使用属性赋值方式注册回调
  this.ws = null;
  this.setStatus('disconnected');
  if (this.shouldReconnect) {
    this.scheduleReconnect();
  }
};

ws.onerror = (err: { message?: string }) => {  // ← 问题：使用属性赋值方式注册回调
  console.error('[VSCode-WS] 错误:', err.message ?? err);
};
```

### 打包后证据：dist/extension.js L2389-2413

```javascript
/* istanbul ignore next */
get onclose() {
  return null;              // ← 只有 getter，返回 null
}
/* istanbul ignore next */
get onerror() {
  return null;              // ← 只有 getter，返回 null
}
/* istanbul ignore next */
get onopen() {
  return null;              // ← 只有 getter，返回 null
}
/* istanbul ignore next */
get onmessage() {
  return null;              // ← 只有 getter，返回 null
}
```

**没有对应的 `set onopen`、`set onclose`、`set onerror`、`set onmessage`**（已通过 grep 验证）

### 严格模式证据：dist/extension.js L1

```javascript
"use strict";               // ← 严格模式
```

---

## L5 根因分析

### 五问法

| 层级 | 问题 | 答案 |
|------|------|------|
| 1 | 为什么显示"已断开"？ | WsClient 的 `connect()` 方法中，WebSocket 连接回调注册失败，`onopen` 回调从未被触发，状态保持 `'disconnected'` |
| 2 | 为什么回调注册失败？ | `ws.onopen = callback` 在严格模式下对只有 getter 的属性赋值，抛出 `TypeError: Cannot set property onopen of #<WebSocket> which has only a getter` |
| 3 | 为什么属性只有 getter？ | esbuild 打包 `ws` 库时，`Object.defineProperty(WebSocket.prototype, 'onopen', { get, set })` 被转换为类定义中的 `get onopen()`，**丢失了 setter** |
| 4 | 为什么 esbuild 丢失 setter？ | `ws` 库使用 `Object.defineProperty` 定义 `onopen`/`onclose`/`onerror`/`onmessage`，同时有 getter 和 setter。esbuild 在打包优化时，将这些属性定义转换为类语法中的 getter，但**未保留 setter**（可能是 esbuild 的 bug 或限制） |
| 5 | 为什么 `ws.on('message')` 正常工作？ | `on('message')` 使用 EventEmitter 的 `on` 方法，不是通过 `Object.defineProperty` 定义的属性，esbuild 打包不影响 EventEmitter 的方法 |

### 根因总结

**esbuild 打包 `ws` 库时丢失了 `onopen`/`onclose`/`onerror`/`onmessage` 属性的 setter，导致在严格模式下 `ws.onopen = callback` 抛出 `TypeError`，WebSocket 连接回调无法注册，连接状态永远保持 `disconnected`。**

### 触发条件

1. 使用 esbuild 打包含 `ws` 库的代码
2. 使用 `ws.onopen = callback` 属性赋值方式注册回调（而非 `ws.on('open', callback)` EventEmitter 风格）
3. 打包后的代码运行在严格模式下（esbuild 默认添加 `"use strict"`）

### 影响范围

- `ws.onopen = callback` — ❌ 失败（TypeError）
- `ws.onclose = callback` — ❌ 失败（TypeError）
- `ws.onerror = callback` — ❌ 失败（TypeError）
- `ws.on('open', callback)` — ✅ 正常（EventEmitter 方法）
- `ws.on('close', callback)` — ✅ 正常（EventEmitter 方法）
- `ws.on('error', callback)` — ✅ 正常（EventEmitter 方法）
- `ws.on('message', callback)` — ✅ 正常（EventEmitter 方法，WsClient 已正确使用）

---

## 修复方案

### 修改文件

**packages/vscode-extension/src/ws-client.ts**

### 修改内容

将 `connect()` 方法中的属性赋值方式改为 EventEmitter 风格：

```typescript
connect(): void {
  if (this.ws?.readyState === WebSocket.OPEN) return;
  this.shouldReconnect = true;

  try {
    const ws = new WebSocket(this.url);
    this.ws = ws;

    // 修复：使用 ws.on('open') 替代 ws.onopen
    // 原因：esbuild 打包 ws 库时丢失了 onopen/onclose/onerror 属性的 setter，
    //       在严格模式下 ws.onopen = callback 会抛出 TypeError
    ws.on('open', () => {
      this.reconnectAttempt = 0;
      this.setStatus('connected');
      console.log('[VSCode-WS] 已连接到 Mermaid 服务端');
    });

    ws.on('message', (data: WebSocket.RawData) => {
      let msg: WsServerMessage;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }
      for (const handler of this.messageHandlers) {
        handler(msg);
      }
    });

    // 修复：使用 ws.on('close') 替代 ws.onclose
    ws.on('close', () => {
      this.ws = null;
      this.setStatus('disconnected');
      if (this.shouldReconnect) {
        this.scheduleReconnect();
      }
    });

    // 修复：使用 ws.on('error') 替代 ws.onerror
    ws.on('error', (err: Error) => {
      console.error('[VSCode-WS] 错误:', err.message);
    });
  } catch (e) {
    console.error('[VSCode-WS] 连接失败:', e);
    this.scheduleReconnect();
  }
}
```

### 修改对比

| 原代码 | 修复后 | 说明 |
|--------|--------|------|
| `ws.onopen = () => { ... }` | `ws.on('open', () => { ... })` | EventEmitter 风格，不受 esbuild 打包影响 |
| `ws.onclose = () => { ... }` | `ws.on('close', () => { ... })` | EventEmitter 风格，不受 esbuild 打包影响 |
| `ws.onerror = (err) => { ... }` | `ws.on('error', (err: Error) => { ... })` | EventEmitter 风格，不受 esbuild 打包影响 |
| `ws.on('message', ...)` | `ws.on('message', ...)` | 保持不变（已正确使用 EventEmitter 风格） |

### 验证步骤

1. 修改 ws-client.ts
2. 运行 `pnpm --filter @mermaid-editor/vscode-extension build:extension` 重新构建
3. 在 VSCode 扩展开发宿主中重新加载窗口
4. 执行"打开 Mermaid 编辑器"命令
5. 确认面板显示"已连接"（绿色）
6. 在画布上添加节点，确认 AI 能通过 get_input 读取

### 预防措施

1. **代码规范**：在 Node.js 环境中使用 `ws` 库时，统一使用 `ws.on('event', callback)` EventEmitter 风格，不使用 `ws.onevent = callback` 属性赋值风格
2. **打包测试**：esbuild 打包后，验证 WebSocket 连接功能是否正常
3. **错误日志**：`catch (e)` 中的错误日志应输出到 VSCode OutputChannel，便于用户查看

---

## 四重验证

### 正向验证（排查→文档）
- L0 现象 → L1 领域 → L2 模块 → L3 文件 → L4 代码 → L5 根因，每层有证据支撑

### 反向验证（文档→排查）
- 根因（esbuild 丢失 setter）→ 代码（ws.onopen = callback）→ 文件（ws-client.ts）→ 模块（WsClient）→ 领域（Extension 主进程）→ 现象（显示"已断开"），逻辑链完整

### 正确性验证
- Node.js 脚本测试确认服务端 WebSocket 正常
- dist/extension.js 中确认 `onopen`/`onclose`/`onerror` 只有 getter 没有 setter
- dist/extension.js 第1行确认 `"use strict"` 严格模式
- `ws.on('message')` 已正确使用 EventEmitter 风格，证明该风格可用

### 一致性验证
- 修复方案与根因一致：将属性赋值改为 EventEmitter 风格
- 修复方案与现有代码一致：`ws.on('message')` 已使用 EventEmitter 风格
- 修复方案与 `ws` 库文档一致：`ws.on('open', callback)` 是推荐的用法
