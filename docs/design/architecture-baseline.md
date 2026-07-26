# 架构基线（Architecture Baseline）

> **单一数据源**：本项目架构的权威描述。任何架构变更必须先修订本文件，再修改代码。

---

## 1. 架构概览

### 1.1 系统拓扑

```
┌─────────────────────────────────────────────────────────────────┐
│  AI Chat Client（Claude/ChatGPT 等）                            │
│             │                                                    │
│             │ MCP Protocol（JSON-RPC over HTTP + SSE）           │
│             ▼                                                    │
└─────────────────────────────────────────────────────────────────┘
              │
              ▼
┌─────────────────────────────────────────────────────────────────┐
│  packages/server  (MCP Server + WebSocket + Store)              │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │  HTTP /mcp  (JSON-RPC)                                   │   │
│  │  ├── create_view  (AI → 用户：渲染 mermaid)              │   │
│  │  ├── get_input    (用户 → AI：读取画布并标记已消费)       │   │
│  │  └── list_views   (查询所有视图)                         │   │
│  └──────────────────────────────────────────────────────────┘   │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │  WS /ws  (实时同步)                                      │   │
│  │  ├── create_view / switch_view / close_view              │   │
│  │  ├── edit_canvas / edit_viewport                         │   │
│  │  ├── rename_view / reorder_views                         │   │
│  │  ├── reset_consumed                                      │   │
│  │  └── 广播：views_state_update / canvas_update / ...       │   │
│  └──────────────────────────────────────────────────────────┘   │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │  Store（每工作区独立实例）                                │   │
│  │  ├── views[]（多标签页）                                  │   │
│  │  ├── activeViewId                                        │   │
│  │  └── persistence → .mermaid2aichat/views/{id}.json       │   │
│  └──────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────┘
              │
              ▼
┌─────────────────────────────────────────────────────────────────┐
│  packages/editor  (React Flow 画布组件库)                       │
│  共享组件：Canvas / TabBar / Toolbar / PropertyPanel             │
│  图表类型：flowchart / sequence / class / er / state / ...       │
└─────────────────────────────────────────────────────────────────┘
              ▲                              ▲
              │ WebSocket                    │ WebSocket
              │                              │
┌─────────────┴──────────┐    ┌──────────────┴───────────────┐
│  packages/vscode-extension │    │  packages/web-editor           │
│  ┌─────────────────────┐  │    │  ┌─────────────────────────┐    │
│  │  extension.ts       │  │    │  │  App.tsx                │    │
│  │  panel-manager.ts   │◄─┼────┼──┤  store.ts (乐观更新)    │    │
│  │  ws-client.ts       │  │    │  │  hooks/use-websocket.ts │    │
│  │  server-manager.ts  │  │    │  └─────────────────────────┘    │
│  └─────────────────────┘  │    └────────────────────────────────┘
│  ┌─────────────────────┐  │
│  │  webview/App.tsx    │  │  共用 @mermaid2aichat/editor 组件
│  └─────────────────────┘  │
└────────────────────────────┘
              ▲
              │
              ▼
┌─────────────────────────────────────────────────────────────────┐
│  packages/serializer  (核心库：解析 + 序列化)                    │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │  types.ts 【单一数据源】MermaidNode/MermaidEdge/CanvasState│  │
│  └──────────────────────────────────────────────────────────┘   │
│  parser (Jison) → recognizer → converter → assembler            │
│  serializer (反向：数据模型 → Mermaid 代码)                      │
└─────────────────────────────────────────────────────────────────┘
```

### 1.2 数据流路径

**AI → 用户**（create_view）：
```
AI Client → HTTP POST /mcp (create_view 工具)
  → mcp-server.ts → MessageBus.dispatch(create_view)
  → CreateViewHandler
    → serializer.parseMermaid(mermaid) → CanvasState
    → store.createView(canvasState)
    → persistence.saveView(viewId, canvasState)
    → broadcastEmitter.broadcastViewsStateUpdate + broadcastCanvasUpdate
  → 返回 viewId/diagramType/nodeCount/edgeCount
  → 客户端通过 WS 接收 views_state_update + canvas_update
  → UI 渲染新标签页 + 画布
```

**用户 → AI**（get_input）：
```
AI Client → HTTP POST /mcp (get_input 工具)
  → mcp-server.ts → MessageBus.dispatch(get_input)
  → GetInputHandler
    → 检查 consumed 状态
    → serializeMermaid(activeCanvas) → mermaid 代码
    → consumedReducer(CONSUME) → 新状态
    → store.updateActiveConsumed(newState)
    → broadcastEmitter.broadcastConsumedUpdate
  → 返回 mermaid 代码 + 视图元数据
```

**用户编辑画布**（edit_canvas）：
```
用户拖动节点 → React Flow onNodesChange
  → web-editor/store.ts 或 vscode-extension/panel-manager.ts
    → 本地乐观更新（更新 UI 立即响应）
    → WS 发送 edit_canvas 消息（含 excludeClientId）
  → ws-server.ts → MessageBus.dispatch(edit_canvas)
  → EditCanvasHandler
    → store.updateActiveCanvas(canvas)
    → persistence.saveView(viewId, canvas)
    → broadcastEmitter.broadcastCanvasUpdate（排除发送方）
  → 其他客户端通过 WS 接收 canvas_update → 更新 UI
```

---

## 2. 目录责任摘要

参见 [directory-specification.md](./directory-specification.md)。

**关键放置规则**：
1. 核心类型（MermaidNode/MermaidEdge/CanvasState）只在 `packages/serializer/src/types.ts`
2. WebSocket 消息类型只在 `packages/server/src/bus/types.ts`
3. Store 接口只在 `packages/server/src/store.ts`
4. 客户端不直接访问 Store，通过 WebSocket 同步
5. Jison 文件不可手改，由 `scripts/compile-jison.mts` 生成

---

## 3. API 响应格式矩阵

参见 [api-response-matrix.md](./api-response-matrix.md) 获取完整的 HTTP/WS 响应格式与示例。

**MCP 工具列表**：

| 工具 | 方向 | 用途 |
|------|------|------|
| `create_view` | AI → 用户 | 将 mermaid 代码渲染为可视化画布并展示 |
| `get_input` | 用户 → AI | 读取画布内容并标记已消费 |
| `list_views` | 双向 | 列出所有视图（只读） |

---

## 4. 启动和配置证据包

### 4.1 安装与启动

| 项 | 命令 / 值 |
|----|----------|
| 包管理器 | `pnpm@9.15.4` |
| Node 版本 | `>= 20.0.0` |
| 安装 | `pnpm install` |
| 开发启动 | `pnpm dev` |
| 构建 | `pnpm build` |
| 测试 | `pnpm test` |
| 类型检查 | `pnpm typecheck` |
| E2E 测试 | `pnpm test:e2e` |

### 4.2 端口与服务

| 服务 | 端口 | 路径 |
|------|------|------|
| MCP Server | 14514 | `http://localhost:14514/mcp` |
| WebSocket | 14514 | `ws://localhost:14514/ws` |
| 健康检查 | 14514 | `http://localhost:14514/health` |
| Web Editor（dev） | 5173 (Vite 默认) | `http://localhost:5173/` |

### 4.3 配置源

| 配置项 | 来源 | 默认值 |
|--------|------|--------|
| MCP 端口 | `ServerOptions.port` | 14514 |
| MCP host | `ServerOptions.host` | `localhost` |
| 工作区根目录 | HTTP header `x-workspace-root` | 进程 CWD |
| 持久化目录 | `{workspaceRoot}/.mermaid2aichat/` | 自动创建 |
| 视图文件 | `.mermaid2aichat/views/{viewId}.json` | 自动创建 |
| 视图索引 | `.mermaid2aichat/views.json` | 自动维护 |

### 4.4 环境变量

| 变量 | 包 | 用途 |
|------|----|------|
| `VITE_WS_URL` | web-editor | WebSocket 服务地址 |

### 4.5 启动日志示例

```
[MCP] Mermaid2AIChat 服务已启动
[MCP] HTTP:  http://localhost:14514/mcp
[MCP] WS:    ws://localhost:14514/ws
[MCP] 健康检查: http://localhost:14514/health
[MCP] 会话已建立: {sessionId}, 当前 1 个会话
```

---

## 5. 核心系统架构

### 5.1 多工作区架构

- **WorkspaceRegistry**：管理多个工作区的 Store 实例
- 路由依据：HTTP header `x-workspace-root` 或 MCP 工具参数 `workspaceRoot`
- 每个工作区独立 Store + Persistence + 视图列表

### 5.2 消息总线（MessageBus）

- **统一抽象**：MCP 工具和 WS 消息共用 10 种 Operation 类型
- **Handler 模式**：每种 Operation 对应一个 Handler，通过 `registerHandlers(bus)` 注册
- **OperationContext**：Handler 执行时的依赖上下文（store/persistence/broadcastEmitter/loader）

### 5.3 WebSocket 广播

- **BroadcastEmitter**：将 Store 变更广播到所有连接的客户端
- **excludeClientId 机制**：广播时排除发送方客户端，避免回传
- **广播消息类型**：
  - `views_state_update` — 视图列表变更
  - `canvas_update` — 画布内容变更
  - `consumed_update` — 消费状态变更
  - `viewport_update` — 视口变更

### 5.4 持久化

- **PersistenceService**：将 Store 状态写入磁盘
- 视图文件：`.mermaid2aichat/views/{viewId}.json`
- 视图索引：`.mermaid2aichat/views.json`
- 写入时机：createView / editCanvas / renameView / closeView / reorderViews

### 5.5 已消费状态机

- **状态**：`{ consumed: boolean, lastConsumedAt: number | null, canvasSource: 'user' | 'ai' }`
- **状态转换**：
  - `CREATE`（创建视图）：consumed = (source === 'ai')
  - `CONSUME`（get_input 读取）：consumed = true
  - `EDIT`（用户编辑画布）：consumed = false, canvasSource = 'user'
  - `RESET`（用户点击重新启用）：consumed = false

---

## 6. 关键架构决策

| 决策 | 理由 |
|------|------|
| MCP 工具与 WS 消息共用 Operation 抽象 | 统一业务逻辑入口，避免双份代码 |
| Store 仅在 server 端，客户端通过 WS 同步 | 单一数据源，避免状态分裂 |
| 客户端乐观更新 + 服务端排除发送方广播 | 即时响应 + 避免回环 |
| 工作区隔离（每工作区独立 Store） | 多项目并行不冲突 |
| 序列化器独立成包（不依赖 React/DOM） | 可在 Node 与浏览器环境通用 |
| Jison 文法 + 手写解析器混合 | 平衡开发效率与可维护性 |
| 已消费状态机 | 防止 AI 反复读取相同画布 |

---

## 7. 验证规则引用

参见 [审查方法论「证据驱动验收」](../../.trae/rules/review-methodology.md) 。

**架构基线相关验证项**：
- 模块边界：使用 grep 验证无跨层引用（如 `packages/serializer/src/` 内不出现 `import ... from 'react'`）
- 单一数据源：核心类型只在 `packages/serializer/src/types.ts` 定义
- WebSocket 消息类型：所有消息类型在 `packages/server/src/bus/types.ts` 集中定义
- 端口配置：服务默认端口 14514，可通过 `ServerOptions.port` 覆盖

---

## 8. 修订记录

| 日期 | 修订内容 | 修订人 |
|------|---------|--------|
| 2026-07-26 | 初始创建 | project-rules-setup |
