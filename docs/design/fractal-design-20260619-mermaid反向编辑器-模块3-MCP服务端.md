# 模块3：MCP服务端 - 详细设计

## 模块信息

| 项目 | 内容 |
|------|------|
| 模块名称 | MCP服务端 |
| 模块职责 | 工具协议、HTTP接口、与编辑器状态同步 |
| 关键技术 | MCP SDK (@modelcontextprotocol/server)、Express、Streamable HTTP |
| 设计开始时间 | 2026-06-19 03:10:00 |
| 当前层级 | L1 功能模块级 |

## L1 设计分析

### 核心设计问题

1. **传输协议选择**：stdio vs Streamable HTTP vs 混合模式
2. **工具定义**：需要哪些MCP工具？每个工具的输入输出？
3. **状态同步机制**：MCP服务如何与Web编辑器状态同步？
4. **弹出机制**：create_view后如何通知前端弹出展示？
5. **消费状态管理**：get_input后如何标记画布"已消费"？
6. **会话管理**：无状态 vs 有状态会话？

### 技术调研结论（2026-06-19）

#### MCP传输协议演进

| 传输协议 | 状态 | 特点 | 适用场景 |
|----------|------|------|----------|
| stdio | 当前支持 | 本地、低延迟、单客户端 | CLI工具、IDE插件 |
| Streamable HTTP | 当前推荐 | 远程、多客户端、单端点 | Web服务、AI客户端 |
| HTTP+SSE | 已弃用(2026-04-01 EOL) | 双端点、粘性会话 | 旧项目兼容 |

#### MCP TypeScript SDK 关键特性

- **包结构**：@modelcontextprotocol/server（服务端）、@modelcontextprotocol/client（客户端）
- **中间件**：@modelcontextprotocol/express（Express集成）
- **工具注册**：server.tool() 或 server.registerTool()
- **Schema验证**：支持Zod v4、Valibot、ArkType
- **Streamable HTTP**：单端点处理POST/GET，可选SSE流式响应
- **有状态多会话模式**：`sessionIdGenerator: () => randomUUID()`，每个会话独立 transport + McpServer 实例，支持 SSE 推送通知（实际实现采用，因 Streamable HTTP 推荐有状态会话以支持服务端推送）

#### Streamable HTTP 架构

```
客户端                    MCP端点(/mcp)              服务器
  │                          │                        │
  │── POST JSON-RPC ────────►│                        │
  │                          │── 处理请求 ───────────►│
  │                          │◄── 返回结果 ───────────│
  │◄── JSON响应/SSE流 ───────│                        │
  │                          │                        │
```

## L1 设计决策

| 序号 | 时间戳 | 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|------|--------|--------|-------|-------|-------|----------|----------|
| 3.1 | 03:15:00 | 传输协议 | Streamable HTTP | stdio | 混合模式 | Streamable HTTP | 支持远程访问、多客户端、符合MCP当前推荐标准 |
| 3.2 | 03:15:00 | 工具集定义 | 双工具 | 四工具 | 六工具 | 双工具:create_view+get_input | 简洁明了，覆盖两个预设场景 |
| 3.3 | 03:15:00 | 状态同步机制 | 同进程共享Store | WebSocket实时同步 | HTTP API轮询 | 同进程共享Store | 状态同步零延迟，实现简单 |
| 3.4 | 03:15:00 | 弹出机制 | WebSocket通知+浏览器聚焦 | 自动打开浏览器 | 混合模式 | WebSocket通知+VScode插件集成 | 网页容易打断编程思路，VScode插件内展示更友好 |

### 用户补充说明（重要）

> "网页容易打断编程思路"

**设计影响**：
- VScode插件集成作为**主要弹出机制**，在VScode内展示画布
- WebSocket通知+浏览器聚焦作为**备选机制**（当VScode不可用时）
- 两种机制共存，根据客户端类型自动选择

## 用户交互设计

### 场景一：AI → 用户（create_view）

```
┌─────────────────────────────────────────────────────────────┐
│                  create_view 工具流程                         │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  [AI客户端] ──POST /mcp──► [MCP服务端]                      │
│   tools/call                   │                            │
│   name: create_view            ▼                            │
│   args: {mermaid}      [解析mermaid代码]                     │
│                              │                              │
│                              ▼                              │
│                      [更新Zustand Store]                    │
│                      (画布状态+consumed=false)               │
│                              │                              │
│                              ▼                              │
│                      [WebSocket广播通知]                    │
│                              │                              │
│              ┌───────────────┼───────────────┐              │
│              ▼                               ▼              │
│      [VScode插件]                    [Web编辑器]            │
│      (主要展示)                      (备选展示)             │
│      │                               │                      │
│      ▼                               ▼                      │
│  [Webview面板聚焦]              [浏览器标签页聚焦]          │
│  [渲染画布]                    [渲染画布]                   │
│  [高亮新内容]                  [高亮新内容]                 │
│                                                             │
│  [MCP服务端] ──返回结果──► [AI客户端]                       │
│   {success: true,                                            │
│    message: "已展示给用户"}                                  │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

### 场景二：用户 → AI（get_input）

```
┌─────────────────────────────────────────────────────────────┐
│                  get_input 工具流程                          │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  [AI客户端] ──POST /mcp──► [MCP服务端]                      │
│   tools/call                   │                            │
│   name: get_input              ▼                            │
│                              [检查consumed状态]             │
│                              │                              │
│              ┌───────────────┴───────────────┐              │
│              ▼                               ▼              │
│      [consumed=false]                 [consumed=true]       │
│              │                               │              │
│              ▼                               ▼              │
│      [序列化画布状态]               [返回已消费提示]        │
│      [标记consumed=true]            {consumed: true,         │
│      [WebSocket广播]                 message: "画布已消费"} │
│              │                               │              │
│              ▼                               │              │
│      [返回mermaid代码]             │              │
│      {mermaid: "flowchart TD...",           │              │
│       consumed: false}                       │              │
│              │                               │              │
│              └───────────────────────────────┘              │
│                              │                              │
│                              ▼                              │
│                      [AI客户端接收结果]                     │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

### VScode插件交互

```
┌─────────────────────────────────────────────────────────────┐
│                    VScode插件界面                            │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  ┌─ VScode ──────────────────────────────────────────────┐ │
│  │                                                       │ │
│  │  ┌─ 左侧面板 ────────┐  ┌─ Mermaid编辑器面板 ──────┐  │ │
│  │  │ (代码编辑器,辅助)  │  │  (UI核心，主要展示区域)   │  │ │
│  │  │                    │  │                            │  │ │
│  │  │ ┌─代码编辑器───┐  │  │  ┌─ 画布 ──────────────┐  │  │ │
│  │  │ │              │  │  │  │                      │  │  │ │
│  │  │ │  Mermaid代码 │  │  │  │  [React Flow 画布]  │  │  │ │
│  │  │ │  (实时同步)  │  │  │  │                      │  │  │ │
│  │  │ │              │  │  │  │  节点A ──► 节点B    │  │  │ │
│  │  │ └──────────────┘  │  │  │       └──► 节点C    │  │  │ │
│  │  │                    │  │  └──────────────────────┘  │  │ │
│  │  │ ┌─节点库───────┐  │  │                            │  │ │
│  │  │ │ - 矩形       │  │  │  ┌─ 工具栏 ──────────────┐  │  │ │
│  │  │ │ - 圆角       │  │  │  │ [添加] [形状] [布局]  │  │  │ │
│  │  │ │ - 菱形       │  │  │  └────────────────────────┘  │  │ │
│  │  │ │ - ...        │  │  │                            │  │ │
│  │  │ └──────────────┘  │  │  [状态: 待消费] [重新启用] │  │ │
│  │  └────────────────────┘  └────────────────────────────┘  │ │
│  └───────────────────────────────────────────────────────────┘ │
│                                                             │
│  布局原则（修复：与模块1 Web编辑器共享核心组件）:             │
│  - Mermaid编辑器面板是UI核心，占据主要位置（右侧/中央）       │
│  - 左侧面板：上为代码编辑器（辅助），下为节点库               │
│  - 画布、节点库、工具栏、消费状态UI 与 Web编辑器共享组件      │
│  - 移除了历史图列表功能（简化范围，避免需求蔓延）             │
│                                                             │
│  组件复用策略（新增，修复P1问题7）:                           │
│  - 共享组件：React Flow画布、10种节点组件、边组件、           │
│    工具栏、消费状态UI、节点库                                 │
│  - 环境特定：布局容器（VScode Webview vs 浏览器页面）         │
│  - 代码编辑器：VScode插件特有（辅助查看mermaid代码）          │
│                                                             │
│  触发方式:                                                   │
│  1. AI调用create_view → 自动聚焦Mermaid面板                  │
│  2. 用户点击侧边栏图标 → 手动打开Mermaid面板                  │
│  3. 用户在面板内编辑画布 → 自动序列化                        │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

## 数据流转设计

### 整体架构

```
┌─────────────────────────────────────────────────────────────┐
│                    系统整体架构                               │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  ┌─ AI客户端 ──┐         ┌─ Node.js服务进程 ──────────────┐ │
│  │             │         │                                │ │
│  │ Claude      │ HTTP    │  ┌─ MCP服务端 ──────────────┐  │ │
│  │ Cursor      │◄───────►│  │  /mcp端点               │  │ │
│  │ 其他AI      │         │  │  create_view工具         │  │ │
│  │             │         │  │  get_input工具           │  │ │
│  └─────────────┘         │  └──────────┬──────────────┘  │ │
│                          │             │                  │ │
│                          │             ▼                  │ │
│  ┌─ VScode插件 ─┐        │  ┌─ Zustand Store ─────────┐  │ │
│  │              │  WS    │  │  nodes/edges            │  │ │
│  │  Webview     │◄──────►│  │  viewport               │  │ │
│  │  (React Flow)│        │  │  direction              │  │ │
│  │              │        │  │  consumed               │  │ │
│  └──────────────┘        │  └──────────┬──────────────┘  │ │
│                          │             │                  │ │
│  ┌─ Web编辑器 ──┐        │             ▼                  │ │
│  │              │  WS    │  ┌─ WebSocket服务器 ───────┐  │ │
│  │  浏览器      │◄──────►│  │  状态变化广播           │  │ │
│  │  (React Flow)│        │  │  弹出通知               │  │ │
│  │              │        │  └────────────────────────┘  │ │
│  └──────────────┘        │                                │ │
│                          │  ┌─ 序列化器 ───────────────┐  │ │
│                          │  │  画布↔mermaid双向转换    │  │ │
│                          │  └────────────────────────┘  │ │
│                          └────────────────────────────────┘ │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

### MCP工具定义

```typescript
// create_view 工具：AI → 用户
{
  name: "create_view",
  description: "将mermaid流程图代码渲染为可视化画布并展示给用户。用于AI向用户展示关键流程。",
  inputSchema: {
    type: "object",
    properties: {
      mermaid: {
        type: "string",
        description: "Mermaid flowchart代码，例如: flowchart TD\n  A[开始] --> B[结束]"
      },
      title: {
        type: "string",
        description: "可选的图表标题"
      }
    },
    required: ["mermaid"]
  }
}

// get_input 工具：用户 → AI
{
  name: "get_input",
  description: "获取用户在可视化编辑器中绘制的流程图，返回mermaid代码。调用后画布标记为已消费，用户需点击重新启用或编辑画布后才能再次输入。",
  inputSchema: {
    type: "object",
    properties: {},
    required: []
  }
}
```

### 工具返回格式

```typescript
// create_view 返回
interface CreateViewResult {
  content: [{
    type: "text",
    text: string  // JSON字符串
  }]
}

// create_view 成功响应
{
  "success": true,
  "message": "已展示给用户",
  "nodeCount": 5,
  "edgeCount": 4
}

// create_view 失败响应（解析错误）
{
  "success": false,
  "message": "Mermaid代码解析失败",
  "errors": [
    { "line": 3, "message": "节点形状语法错误" }
  ]
}

// get_input 成功响应（修复：status字段替代consumed，消除语义歧义）
{
  "status": "success",
  "mermaid": "flowchart TD\n  A[开始] --> B[结束]",
  "nodeCount": 2,
  "edgeCount": 1,
  "direction": "TD",
  "canvasSource": "user"
}

// get_input 已消费响应
{
  "status": "already_consumed",
  "message": "画布已消费，用户需点击重新启用或编辑画布后再次询问",
  "lastConsumedAt": 1718765760000,
  "canvasSource": "user"
}

// get_input 空画布响应（新增）
{
  "status": "empty",
  "message": "画布为空，请先在编辑器中绘制流程图"
}

// get_input AI生成内容响应（新增，canvasSource='ai'时）
{
  "status": "ai_content",
  "message": "画布当前内容为AI生成，如需分析请先编辑画布",
  "lastConsumedAt": 1718765760000
}
```

### WebSocket消息格式

```typescript
// 服务器 → 客户端消息（修复：移除 reset_consumed，统一用 consumed_update；新增 reconnect_sync、viewport_update）
interface WsMessage {
  type: 'canvas_update' | 'consumed_update' | 'create_view' | 'reconnect_sync' | 'viewport_update';
  payload: any;
  timestamp: number;
}

// 画布更新通知
{
  type: 'canvas_update',
  payload: {
    nodes: MermaidNode[],
    edges: MermaidEdge[],
    direction: 'TD'
  },
  timestamp: 1718765760000
}

// create_view弹出通知
{
  type: 'create_view',
  payload: {
    title: '用户登录流程',
    mermaid: 'flowchart TD\n  A[开始] --> B[结束]'
  },
  timestamp: 1718765760000
}

// 消费状态变化通知（修复：新增 canvasSource 字段）
{
  type: 'consumed_update',
  payload: {
    consumed: true,
    lastConsumedAt: 1718765760000,
    canvasSource: 'user'
  },
  timestamp: 1718765760000
}

// 视口更新通知（新增：用户平移/缩放画布时广播给其他客户端）
{
  type: 'viewport_update',
  payload: {
    viewport: { x: 100, y: 50, zoom: 1.2 }
  },
  timestamp: 1718765760000
}

// 重连后全量同步（新增，包含 viewport 字段）
{
  type: 'reconnect_sync',
  payload: {
    canvas: { nodes: [], edges: [], direction: 'TD' },
    consumed: { consumed: false, lastConsumedAt: null, canvasSource: null },
    title: null,
    viewport: { x: 0, y: 0, zoom: 1 }
  },
  timestamp: 1718765760000
}

// 客户端 → 服务器消息（新增 viewport_edit）
interface WsClientMessage {
  type: 'canvas_edit' | 'reset_consumed' | 'subscribe' | 'viewport_edit';
  payload: any;
}

// 画布编辑（用户操作）
{
  type: 'canvas_edit',
  payload: {
    nodes: MermaidNode[],
    edges: MermaidEdge[],
    direction: 'TD'
  }
}

// 视口编辑（用户平移/缩放画布，新增）
// 注意：viewport_edit 使用 broadcastExcept（不回传给发起方），与 canvas_update 一致
// viewport 变化不重置 consumed（不是内容编辑）
{
  type: 'viewport_edit',
  payload: {
    viewport: { x: 100, y: 50, zoom: 1.2 }
  }
}

// 重置消费状态（用户点击重新启用）
{
  type: 'reset_consumed'
}
```

### 消费状态流转（完整，修复后）

```
                    ┌─────────────────────┐
                    │   初始状态           │
                    │   consumed: false    │
                    │   canvasSource: null │
                    └──────────┬──────────┘
                               │
                    ┌──────────▼──────────┐
                    │   用户编辑画布       │
                    │   CANVAS_EDIT事件    │
                    │   consumed: false    │
                    │   canvasSource:user  │
                    └──────────┬──────────┘
                               │
              ┌────────────────┼────────────────┐
              │                │                │
    ┌─────────▼─────────┐     │      ┌─────────▼─────────┐
    │  AI调用get_input  │     │      │  用户点击         │
    │  (CONSUME事件)    │     │      │  "重新启用"       │
    │  读取成功         │     │      │  (RESET事件)      │
    └─────────┬─────────┘     │      └─────────┬─────────┘
              │                │                │
              ▼                │                ▼
    ┌─────────────────┐        │      ┌─────────────────┐
    │  consumed:true  │        │      │  consumed:false │
    │  (已消费状态)   │        │      │  (恢复待消费)   │
    └─────────┬───────┘        │      └─────────────────┘
              │                │
              ▼                │
    ┌─────────────────┐        │
    │  AI调用get_input│        │
    │  返回已消费提示 │        │
    │  (不返回数据)   │        │
    └─────────┬───────┘        │
              │                │
    ┌─────────▼─────────┐     │
    │  用户编辑画布     │     │
    │  CANVAS_EDIT事件  │     │
    │  ✅ 重置consumed  │     │
    │  =false           │     │
    └─────────┬─────────┘     │
              │                │
              └────────────────┘
              (用户编辑后自动恢复待消费，AI可再次读取)

    ┌─────────────────────────────────────────┐
    │  AI调用create_view (CREATE_VIEW事件)    │
    │  consumed:true  canvasSource:'ai'       │
    │  (AI生成内容标记已消费，不会被get_input误读)│
    │  用户后续编辑 → CANVAS_EDIT → 重置      │
    └─────────────────────────────────────────┘
```

## L2 子功能划分

### 推荐 L2 子功能划分方案

| 子功能 | 职责 | 优先级 |
|--------|------|--------|
| L2-3.1 MCP服务端 | Streamable HTTP端点、工具注册、请求处理 | P0 |
| L2-3.2 create_view工具 | mermaid代码解析、画布更新、弹出通知 | P0 |
| L2-3.3 get_input工具 | 消费状态检查、序列化、标记已消费 | P0 |
| L2-3.4 WebSocket服务器 | 状态广播、弹出通知、客户端管理 | P0 |
| L2-3.5 状态同步层 | Zustand Store共享、变化监听 | P0 |
| L2-3.6 VScode插件 | Webview面板、WebSocket客户端、画布渲染 | P1 |
| L2-3.7 Web编辑器客户端 | 浏览器版WebSocket客户端、画布渲染 | P1 |
| L2-3.8 消费状态管理 | 状态机、重置机制、UI反馈 | P0 |

## L2 详细设计

### L2-3.1 MCP服务端

**职责**：Streamable HTTP端点、工具注册、请求处理

**接口定义**：
```typescript
// HTTP端点
POST /mcp
Content-Type: application/json
Accept: application/json, text/event-stream

// MCP请求格式（JSON-RPC 2.0）
interface McpRequest {
  jsonrpc: "2.0";
  id: string | number;
  method: "tools/list" | "tools/call" | "initialize";
  params?: {
    name?: string;
    arguments?: Record<string, unknown>;
  };
}

// MCP响应格式
interface McpResponse {
  jsonrpc: "2.0";
  id: string | number;
  result?: unknown;
  error?: { code: number; message: string };
}
```

**处理流程**：
```
1. 接收 POST /mcp 请求
2. 解析 JSON-RPC 请求
3. 路由到对应处理器：
   - initialize → 返回服务能力声明
   - tools/list → 返回 [create_view, get_input] 工具列表
   - tools/call → 路由到具体工具（L2-3.2 或 L2-3.3）
4. 返回 JSON-RPC 响应
```

**辅助端点**（P2-14 对齐代码实现）：
```
- GET /health → 健康检查，返回 { status: 'ok', service: 'mermaid-editor', sessions: <会话数> }
  用途：监控、负载均衡健康检查、VSCode 插件启动前确认服务可用
- POST /reset → 重置 Store 到初始状态（仅测试隔离用，广播 canvas_update + consumed_update）
```

**依赖关系**：
- 依赖 L2-3.2（create_view工具）
- 依赖 L2-3.3（get_input工具）
- 使用 @modelcontextprotocol/server SDK

**关键代码结构**：
```typescript
import { McpServer } from "@modelcontextprotocol/server";
import express from "express";

const app = express();
const server = new McpServer({
  name: "mermaid-editor",
  version: "1.0.0"
});

// 注册工具（L2-3.2, L2-3.3）
server.tool("create_view", createViewSchema, createViewHandler);
server.tool("get_input", getInputSchema, getInputHandler);

// Streamable HTTP端点（有状态多会话模式）
// 注意：不使用 express.json() 全局中间件——会消费请求流导致 transport 收到空 body
app.post("/mcp", async (req, res) => {
  const sessionId = req.headers["mcp-session-id"] as string | undefined;
  if (sessionId) {
    // 已有会话 → 复用 transport
    const session = sessions.get(sessionId);
    await session.transport.handleRequest(req, res);
  } else {
    // 新会话（initialize 请求）→ 创建 transport + connect + 处理
    const session = createSession();
    await session.server.connect(session.transport);
    await session.transport.handleRequest(req, res);
  }
});

// GET /mcp — SSE 流（服务端推送通知，需带 session id）
app.get("/mcp", async (req, res) => { ... });

// DELETE /mcp — 终止会话（需带 session id）
app.delete("/mcp", async (req, res) => { ... });
```

---

### L2-3.2 create_view工具

**职责**：mermaid代码解析、画布更新、弹出通知

**接口定义**：
```typescript
// 工具输入
interface CreateViewInput {
  mermaid: string;      // Mermaid flowchart代码
  title?: string;       // 可选标题
}

// 工具输出（MCP格式）
interface CreateViewResult {
  content: [{
    type: "text";
    text: string;       // JSON字符串
  }];
}

// 成功响应JSON
interface CreateViewSuccess {
  success: true;
  message: string;      // "已展示给用户"
  nodeCount: number;
  edgeCount: number;
  title: string | null;  // 标题（未提供时为 null）
  warnings?: Array<{     // 容错策略：部分解析成功时的警告（P2-11）
    line: number;
    column: number;
    message: string;
    severity: 'error' | 'warning';
  }>;
}

// 失败响应JSON
interface CreateViewFailure {
  success: false;
  message: string;      // 错误描述
  errors?: Array<{
    line: number;
    message: string;
  }>;
}
```

**处理流程**：
```
1. 接收 {mermaid, title?} 参数
2. 调用模块2序列化器解析 mermaid 代码：
   - parseMermaid(mermaid) → {success, canvas: {nodes, edges, direction}, errors}
3. 容错策略（P2-11 对齐代码实现）：
   - 若解析失败且 canvas.nodes 为空 → 返回 CreateViewFailure
   - 若解析失败但 canvas.nodes 非空 → 继续处理，errors 作为 warnings 返回
   - 若解析成功 → 正常处理
4. 若继续处理：
   a. 调用 L2-3.5 更新 Zustand Store：
      - store.setCanvas({nodes, edges, direction})
      - store.setConsumed(true)        // 修复：AI生成内容标记已消费，避免被get_input误读
      - store.setCanvasSource('ai')    // 修复：明确画布内容来源为AI生成
      - store.setTitle(title)
   b. 调用 L2-3.8 触发 CREATE_VIEW 事件（更新消费状态机）
   c. 调用 L2-3.4 WebSocket broadcastCreateView（P2-13 对齐代码实现）：
      - 先广播 canvas_update（携带最新画布数据，确保客户端画布同步）
      - 再广播 create_view（携带 mermaid 原始代码 + title，客户端用于显示标题）
   d. 广播 consumed_update（通知客户端消费状态变化）
   e. 返回 CreateViewSuccess（含 title: string | null，warnings 可选）
```

**关键设计（修复）**：create_view 后 consumed=true，因为 AI 生成的内容不需要再被 get_input 读取。如果用户随后编辑画布（CANVAS_EDIT 事件），consumed 会自动重置为 false，canvasSource 变为 'user'，此时 AI 可以通过 get_input 读取用户基于 AI 图修改后的内容。

**依赖关系**：
- 依赖模块2（Mermaid序列化器）
- 依赖 L2-3.5（状态同步层）
- 依赖 L2-3.4（WebSocket服务器）

---

### L2-3.3 get_input工具

**职责**：消费状态检查、序列化、标记已消费

**接口定义**：
```typescript
// 工具输入（无参数）
interface GetInputInput {}

// 工具输出（MCP格式）
interface GetInputResult {
  content: [{
    type: "text";
    text: string;       // JSON字符串
  }];
}

// 成功响应（返回mermaid代码）— 修复：consumed字段改为status，消除语义歧义
interface GetInputSuccess {
  status: 'success';           // 修复：明确表示调用成功，读取了未消费的画布
  mermaid: string;             // 序列化后的mermaid代码
  nodeCount: number;
  edgeCount: number;
  direction: string;
  canvasSource: 'user';        // 明确内容来源为用户绘制
}

// 已消费响应
interface GetInputConsumed {
  status: 'already_consumed';  // 修复：明确表示画布已消费，不要重复调用
  message: string;             // "画布已消费，用户需点击重新启用或编辑画布后再次询问"
  lastConsumedAt: number;
  canvasSource: 'user' | 'ai'; // 内容来源
}

// 空画布响应（新增）
interface GetInputEmpty {
  status: 'empty';             // 新增：明确表示画布为空
  message: string;             // "画布为空，请先在编辑器中绘制流程图"
}

// AI生成内容响应（新增，当canvasSource='ai'且用户未编辑时）
interface GetInputAiContent {
  status: 'ai_content';        // 新增：画布内容为AI生成，非用户绘制
  message: string;             // "画布当前内容为AI生成，如需分析请先编辑画布"
  lastConsumedAt: number;
}
```

**处理流程**：
```
1. 读取 L2-3.5 Store 的状态 {consumed, canvasSource, nodes}
2. 若 nodes 为空（画布无内容）：
   → 返回 GetInputEmpty
3. 若 consumed === false 且 canvasSource === 'user'：
   a. 读取 Store 的画布状态 {nodes, edges, direction}
   b. 调用模块2序列化器生成 mermaid 代码：
      - serializeMermaid({nodes, edges, direction}) → string
   c. 调用 L2-3.8 触发 CONSUME 事件：
      - store.setConsumed(true)
      - store.setLastConsumedAt(Date.now())
   d. 调用 L2-3.4 WebSocket广播 consumed_update 通知
   e. 返回 GetInputSuccess {status: 'success', mermaid, ...}
4. 若 consumed === true：
   → 返回 GetInputConsumed {status: 'already_consumed', ...}
5. 若 canvasSource === 'ai' 且 consumed === false（异常情况，理论上不会出现）：
   → 返回 GetInputAiContent {status: 'ai_content', ...}
```

**依赖关系**：
- 依赖模块2（Mermaid序列化器）
- 依赖 L2-3.5（状态同步层）
- 依赖 L2-3.8（消费状态管理）
- 依赖 L2-3.4（WebSocket服务器）

**关键设计**：get_input 是 SKILL 的核心功能（填补 AI 无法读图的空白）。
- **status 字段替代 consumed 字段**：消除语义歧义，AI 不会误解为"可以再次调用"
- **空画布响应**：明确返回 `status: 'empty'`，指导用户先绘制流程图
- **canvasSource 检查**：确保只读取用户绘制的内容，不误读 AI 生成的内容
- 调用后立即标记 consumed=true，避免 AI 重复消费同一画布
- 用户编辑画布（CANVAS_EDIT）后自动重置 consumed=false，AI 可再次读取

---

### L2-3.4 WebSocket服务器

**职责**：状态广播、弹出通知、客户端管理、断线重连支持

**接口定义**（实现于 `packages/server/src/ws-server.ts`）：
```typescript
// WebSocket端点
WS /ws

// 服务器 → 客户端消息（修复：移除语义混乱的 reset_consumed，统一用 consumed_update；新增 viewport_update）
type WsServerMessage =
  | { type: "canvas_update"; payload: CanvasPayload; timestamp: number }
  | { type: "consumed_update"; payload: ConsumedPayload; timestamp: number }
  | { type: "create_view"; payload: CreateViewPayload; timestamp: number }
  | { type: "reconnect_sync"; payload: ReconnectSyncPayload; timestamp: number }  // 重连后全量同步
  | { type: "viewport_update"; payload: ViewportPayload; timestamp: number };     // 新增：视口更新

interface CanvasPayload {
  nodes: MermaidNode[];
  edges: MermaidEdge[];
  direction: string;
}

interface ConsumedPayload {
  consumed: boolean;
  lastConsumedAt: number | null;
  canvasSource: 'user' | 'ai' | null;  // 内容来源
}

interface CreateViewPayload {
  title?: string;
  mermaid: string;
}

// 新增：视口负载
interface ViewportPayload {
  viewport: Viewport;
}

// 重连后全量同步负载（新增 viewport 字段）
interface ReconnectSyncPayload {
  canvas: CanvasPayload;
  consumed: ConsumedPayload;
  title: string | null;
  viewport: Viewport;  // 新增：视口状态
}

// 客户端 → 服务器消息（新增 viewport_edit）
type WsClientMessage =
  | { type: "canvas_edit"; payload: CanvasPayload }
  | { type: "reset_consumed" }    // 用户点击重新启用
  | { type: "subscribe" }
  | { type: "viewport_edit"; payload: ViewportPayload };  // 新增：视口编辑
```

**处理流程**：
```
1. 监听 WS /ws 连接
2. 客户端连接时：
   a. 添加到客户端列表
   b. 发送 reconnect_sync 消息（当前完整状态：画布+消费状态+标题+视口）
3. 接收客户端消息：
   - canvas_edit → 更新 Store（L2-3.5）→ 触发 CANVAS_EDIT 事件（L2-3.8）
     → 广播 canvas_update 给其他客户端 → 广播 consumed_update（因CANVAS_EDIT重置了consumed）
   - reset_consumed → 更新 Store（L2-3.8 触发 RESET 事件）→ 广播 consumed_update 给所有客户端
   - viewport_edit → 更新 Store.setViewport（不重置 consumed）→ 广播 viewport_update 给其他客户端
     （使用 broadcastExcept，不回传给发起方，与 canvas_update 一致）
   - subscribe → 标记客户端为订阅状态
4. 服务端事件触发广播：
   - Store 画布变化 → 广播 canvas_update
   - consumed 变化 → 广播 consumed_update（统一消息类型，不再使用 reset_consumed）
   - create_view 调用 → 广播 create_view
5. 客户端断开 → 从客户端列表移除
```

**多客户端冲突处理策略（新增）**：
```
采用 Last Write Wins（最后写入胜出）策略：
- 任何客户端的 canvas_edit 都立即更新 Store（Store 为唯一真相源）
- Store 变化广播给所有客户端（包括发起方确认）
- 客户端收到广播后覆盖本地状态
- 不实现锁定机制（避免复杂化，符合"画布状态为真相源"原则）
- 冲突场景：客户端A和客户端B同时编辑 → 后到达的编辑覆盖先到达的 → 两个客户端最终都会同步到最新状态
```

**断线重连机制（新增）**：
```
客户端重连策略：
1. 指数退避重连：1s, 2s, 4s, 8s, 16s, 最大30s
2. 重连成功后：
   a. 客户端发送 subscribe 消息
   b. 服务端发送 reconnect_sync 消息（当前完整状态）
   c. 客户端用 reconnect_sync 覆盖本地状态
3. 客户端UI显示连接状态：
   - 已连接（绿色）
   - 重连中...（黄色，显示重连次数）
   - 已断开（红色）

服务端处理：
1. 检测客户端断开（心跳超时或连接关闭）
2. 从客户端列表移除
3. 不保留断开客户端的状态（无状态连接，重连后全量同步）
```

**依赖关系**：
- 依赖 L2-3.5（状态同步层，监听Store变化）
- 被 L2-3.2（create_view）调用
- 被 L2-3.3（get_input）调用
- 被 L2-3.6（VScode插件）连接
- 被 L2-3.7（Web编辑器）连接

**客户端管理**：
```typescript
class WsClientManager {
  private clients: Set<WebSocket>;

  // 广播给所有客户端
  broadcast(message: WsServerMessage): void {
    this.clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(JSON.stringify(message));
      }
    });
  }

  // 广播给除发起方外的客户端（用于 canvas_edit/viewport_edit 同步）
  broadcastExcept(sender: WebSocket, message: WsServerMessage): void {
    this.clients.forEach(client => {
      if (client !== sender && client.readyState === WebSocket.OPEN) {
        client.send(JSON.stringify(message));
      }
    });
  }

  // 发送全量状态给重连客户端（包含 viewport）
  sendReconnectSync(client: WebSocket): void {
    const payload: ReconnectSyncPayload = {
      canvas: store.getCanvas(),
      consumed: store.getConsumedState(),
      title: store.getTitle(),
      viewport: store.getViewport()  // 新增：视口状态
    };
    client.send(JSON.stringify({
      type: 'reconnect_sync',
      payload,
      timestamp: Date.now()
    }));
  }

  addClient(ws: WebSocket): void { /* ... */ }
  removeClient(ws: WebSocket): void { /* ... */ }
}
```

---

### L2-3.5 状态同步层

**职责**：Zustand Store共享、变化监听

**接口定义**（实现于 `packages/server/src/store.ts`）：
```typescript
// Zustand Store（共享实例）
// P1 决策确认：保留所有细粒度方法（addNode/updateNode/removeEdge 等），
// 不合并为 setCanvas，因为细粒度方法便于未来扩展差异化的 consumed 重置逻辑
interface EditorStore extends CanvasState, ConsumedState {
  title: string | null;
  viewport: Viewport;  // 视口（平移/缩放），初始值 { x: 0, y: 0, zoom: 1 }

  // 画布操作（细粒度方法，P1 决策确认保留）
  setCanvas: (state: Partial<CanvasState>) => void;
  addNode: (node: MermaidNode) => void;
  updateNode: (id: string, data: Partial<MermaidNode>) => void;
  removeNode: (id: string) => void;
  addEdge: (edge: MermaidEdge) => void;
  updateEdge: (id: string, data: Partial<MermaidEdge>) => void;
  removeEdge: (id: string) => void;
  setDirection: (dir: FlowchartDirection) => void;

  // 视口操作（viewport 变化不重置 consumed，因为不是内容编辑）
  setViewport: (viewport: Viewport) => void;

  // 消费状态操作
  setConsumed: (consumed: boolean) => void;
  setCanvasSource: (source: 'user' | 'ai' | null) => void;
  setLastConsumedAt: (timestamp: number) => void;
  resetConsumed: () => void;

  // 标题操作
  setTitle: (title: string | null) => void;

  // 读取方法（供 WebSocket 重连同步使用）
  getCanvas: () => CanvasState;
  getConsumedState: () => ConsumedPayload;
  getTitle: () => string | null;
  getViewport: () => Viewport;

  // 订阅方法
  subscribe: (listener: (state: EditorStore) => void) => () => void;
}
```

**处理流程**：
```
1. 创建全局 Zustand Store 实例
2. MCP服务端和WebSocket服务器共享同一Store实例
3. 状态同步策略（P2-12 对齐代码实现：手动广播，非 Store.subscribe 自动监听）：
   - create_view 工具写入 Store 后，显式调用 wsServer.broadcastCreateView + broadcastConsumedUpdate
   - WebSocket canvas_edit 消息处理中，写入 Store 后显式调用 broadcastExcept(canvas_update) + broadcast(consumed_update)
   - WebSocket reset_consumed 消息处理中，写入 Store 后显式调用 broadcast(consumed_update)
   - WebSocket viewport_edit 消息处理中，写入 Store 后显式调用 broadcastExcept(viewport_update)
   - 客户端重连时，WsServer 连接处理中显式调用 sendReconnectSync
   - 设计理由：手动广播可精确控制广播时机、消息类型、广播范围（broadcast vs broadcastExcept），
     避免Store.subscribe自动监听导致的冗余广播和难以控制副作用
4. 提供API供其他子功能读写状态
5. canvasSource 字段流转：
   - 初始：null（空画布）
   - 用户编辑画布：'user'
   - AI调用create_view：'ai'
   - 用户在AI图基础上编辑：'user'（CANVAS_EDIT 事件覆盖）
6. viewport 字段流转：
   - 初始：{ x: 0, y: 0, zoom: 1 }
   - 用户平移/缩放画布 → WebSocket viewport_edit → setViewport（不重置 consumed）
   - 客户端重连 → reconnect_sync 包含 viewport 字段
```

**依赖关系**：
- 依赖模块1（CanvasState 数据结构）
- 被 L2-3.2（create_view）调用写入
- 被 L2-3.3（get_input）调用读取
- 被 L2-3.4（WebSocket）订阅监听
- 被 L2-3.8（消费状态管理）调用读写

**关键设计**：同进程共享 Store 实例，状态同步零延迟。Store 是整个系统的数据真相源。
- **canvasSource 字段**：明确画布内容来源，配合 consumed 状态机，确保 get_input 只读取用户绘制的内容，不误读 AI 生成的内容
- **viewport 与画布内容分离**：viewport 变化不重置 consumed（不是内容编辑），与画布内容编辑（nodes/edges）独立同步
- **细粒度方法保留**（P1 决策确认）：保留 addNode/updateNode/removeEdge 等细粒度方法，不合并为 setCanvas，便于未来扩展差异化的 consumed 重置逻辑

---

### L2-3.6 VScode插件

**职责**：Webview面板、WebSocket客户端、画布渲染

**接口定义**：
```typescript
// VScode Extension API
function activate(context: vscode.ExtensionContext): void;

// 命令注册
vscode.commands.registerCommand('mermaid-editor.openPanel', openPanel);

// Webview面板
function openPanel(): vscode.WebviewPanel {
  // 创建Webview面板，加载React Flow画布
}

// Webview ↔ Extension 通信（新增 viewport_edit）
interface WebviewMessage {
  type: 'canvas_edit' | 'reset_consumed' | 'request_state' | 'viewport_edit';
  payload?: unknown;
}

// Extension → Webview 通信（新增 viewport_update）
interface ExtensionMessage {
  type: 'canvas_update' | 'consumed_update' | 'create_view' | 'reconnect_sync' | 'viewport_update';
  payload: unknown;
}
```

**UI布局**（修复：移除历史图列表，与模块1共享核心组件）：
```
┌─ 左侧面板 ────────┐  ┌─ Mermaid编辑器面板 ──────────┐
│ ┌─代码编辑器───┐ │  │  (UI核心，主要展示区域)       │
│ │  Mermaid代码 │ │  │  ┌─ 画布 ────────────────┐  │
│ │  (实时同步)  │ │  │  │  [React Flow 画布]    │  │
│ └──────────────┘ │  │  └────────────────────────┘  │
│ ┌─节点库───────┐ │  │  ┌─ 工具栏 ────────────────┐  │
│ │ - 矩形       │ │  │  │ [添加] [形状] [布局]    │  │
│ │ - 圆角       │ │  │  └──────────────────────────┘  │
│ │ - 菱形       │ │  │  [状态: 待消费] [重新启用]   │
│ │ - ...        │ │  │                              │
│ └──────────────┘ │  │                              │
└──────────────────┘  └────────────────────────────────┘

组件复用（与模块1 Web编辑器共享）：
- 共享：React Flow画布、10种节点组件、边组件、工具栏、消费状态UI、节点库
- VScode特有：代码编辑器（辅助查看mermaid代码）
- 移除：历史图列表功能（简化范围，避免需求蔓延）
```

**处理流程**：
```
1. 用户打开VScode插件 → 创建Webview面板
2. Webview加载React应用（React Flow画布，与模块1共享组件）
3. Extension连接WebSocket服务器（L2-3.4）
4. 接收WebSocket消息 → 转发给Webview：
   - canvas_update → 更新画布
   - consumed_update → 更新状态显示（含 canvasSource）
   - create_view → 聚焦面板 + 高亮新内容
   - reconnect_sync → 全量同步状态（断线重连后）
5. Webview用户编辑 → 发送给Extension → 转发给WebSocket：
   - canvas_edit → 更新Store + 触发CANVAS_EDIT事件（重置consumed）
   - reset_consumed → 重置消费状态
```

**依赖关系**：
- 依赖 L2-3.4（WebSocket服务器）
- 依赖模块1（React Flow画布组件，共享核心组件）
- VScode Extension API

**触发方式**：
1. AI调用create_view → 自动聚焦Mermaid面板
2. 用户点击侧边栏图标 → 手动打开Mermaid面板
3. 用户在面板内编辑画布 → 自动序列化

---

### L2-3.7 Web编辑器客户端

**职责**：浏览器版WebSocket客户端、画布渲染

**接口定义**：
```typescript
// WebSocket客户端
class EditorWsClient {
  connect(url: string): void;
  disconnect(): void;
  send(message: WsClientMessage): void;
  onMessage(handler: (msg: WsServerMessage) => void): void;
}

// 浏览器端React应用
function EditorApp(): JSX.Element {
  // React Flow画布 + 工具栏 + 状态显示
}
```

**处理流程**：
```
1. 用户访问Web编辑器URL
2. React应用加载 → 连接WebSocket服务器（L2-3.4）
3. 接收 canvas_update → 渲染画布
4. 接收 consumed_update → 更新状态显示
5. 接收 create_view → 高亮新内容 + 浏览器标签页聚焦
6. 用户编辑画布 → 发送 canvas_edit
7. 用户点击"重新启用" → 发送 reset_consumed
```

**依赖关系**：
- 依赖 L2-3.4（WebSocket服务器）
- 依赖模块1（React Flow画布组件）

**与VScode插件的关系**：
- 功能相同，运行环境不同
- VScode插件是主要展示机制（用户反馈"网页容易打断编程思路"）
- Web编辑器是备选机制（当VScode不可用时）

---

### L2-3.8 消费状态管理

**职责**：状态机、重置机制、UI反馈

**接口定义**：
```typescript
// 消费状态
interface ConsumedState {
  consumed: boolean;
  lastConsumedAt: number | null;
  canvasSource: 'user' | 'ai' | null;  // 画布内容来源：用户绘制 / AI生成 / 空
}

// 状态机
type ConsumedEvent =
  | { type: "CONSUME" }               // AI调用get_input成功读取
  | { type: "RESET" }                 // 用户点击重新启用
  | { type: "CANVAS_EDIT" }           // 用户编辑画布（有新内容待消费）
  | { type: "CREATE_VIEW" };          // AI调用create_view写入画布

// 状态转换（修复：CANVAS_EDIT 重置 consumed，保证数据流转畅通）
function consumedReducer(state: ConsumedState, event: ConsumedEvent): ConsumedState {
  switch (event.type) {
    case "CONSUME":
      // AI 成功读取画布，标记为已消费
      return { ...state, consumed: true, lastConsumedAt: Date.now() };

    case "RESET":
      // 用户主动点击"重新启用"，恢复待消费
      return { ...state, consumed: false, lastConsumedAt: state.lastConsumedAt };

    case "CANVAS_EDIT":
      // 用户编辑画布 → 产生新内容 → 必须重置为待消费，否则AI无法读取用户新内容
      // 修复说明：原设计 return state 导致数据流转断裂（用户编辑后AI仍读到"已消费"）
      return { ...state, consumed: false, canvasSource: 'user', lastConsumedAt: state.lastConsumedAt };

    case "CREATE_VIEW":
      // AI 通过 create_view 写入画布 → 标记为已消费（AI生成内容无需再被get_input读取）
      // 修复说明：原设计 setConsumed(false) 导致AI生成的图被get_input误读为"用户画的图"
      return { ...state, consumed: true, canvasSource: 'ai', lastConsumedAt: Date.now() };
  }
}
```

**状态流转图（修复后）**：
```
                    ┌─────────────────────┐
                    │   初始状态           │
                    │   consumed: false    │
                    │   canvasSource: null │
                    └──────────┬──────────┘
                               │
                    ┌──────────▼──────────┐
                    │   用户编辑画布       │
                    │   CANVAS_EDIT事件    │
                    │   consumed: false    │
                    │   canvasSource:user  │
                    └──────────┬──────────┘
                               │
              ┌────────────────┼────────────────┐
              │                │                │
    ┌─────────▼─────────┐     │      ┌─────────▼─────────┐
    │  AI调用get_input  │     │      │  用户点击         │
    │  (CONSUME事件)    │     │      │  "重新启用"       │
    │  读取成功         │     │      │  (RESET事件)      │
    └─────────┬─────────┘     │      └─────────┬─────────┘
              │                │                │
              ▼                │                ▼
    ┌─────────────────┐        │      ┌─────────────────┐
    │  consumed:true  │        │      │  consumed:false │
    │  (已消费状态)   │        │      │  (恢复待消费)   │
    └─────────┬───────┘        │      └─────────────────┘
              │                │
              ▼                │
    ┌─────────────────┐        │
    │  AI调用get_input│        │
    │  返回已消费提示 │        │
    │  (不返回数据)   │        │
    └─────────┬───────┘        │
              │                │
    ┌─────────▼─────────┐     │
    │  用户编辑画布     │     │
    │  CANVAS_EDIT事件  │     │
    │  ✅ 重置consumed  │     │
    │  =false           │     │
    └─────────┬─────────┘     │
              │                │
              └────────────────┘
              (用户编辑后自动恢复待消费，AI可再次读取)

    ┌─────────────────────────────────────────┐
    │  AI调用create_view (CREATE_VIEW事件)    │
    │  consumed:true  canvasSource:'ai'       │
    │  (AI生成内容标记已消费，不会被get_input误读)│
    │  用户后续编辑 → CANVAS_EDIT → 重置      │
    └─────────────────────────────────────────┘
```

**UI反馈**：
- `consumed: false, canvasSource: 'user'` → 显示"状态: 待消费（用户绘制）"
- `consumed: false, canvasSource: null` → 显示"状态: 空画布"
- `consumed: true, canvasSource: 'user'` → 显示"状态: 已消费" + 高亮"重新启用"按钮
- `consumed: true, canvasSource: 'ai'` → 显示"状态: AI生成内容（已消费）"
- 用户点击"重新启用" → 触发 RESET 事件 → WebSocket广播 consumed_update
- 用户编辑画布 → 触发 CANVAS_EDIT 事件 → 自动重置为待消费 → WebSocket广播 consumed_update

**依赖关系**：
- 依赖 L2-3.5（状态同步层，读写Store）
- 被 L2-3.3（get_input）调用 CONSUME 事件
- 被 L2-3.2（create_view）调用 CREATE_VIEW 事件
- 被 L2-3.4（WebSocket）触发 RESET 事件和 CANVAS_EDIT 事件
- 被 L2-3.6/L2-3.7（客户端）显示状态UI

**关键设计**：消费状态是 get_input 工具的核心机制，避免 AI 重复消费同一画布。
- **CANVAS_EDIT 重置 consumed**：用户编辑画布后，画布有新内容，必须重置为待消费状态，保证数据流转畅通（修复原架构缺陷）
- **CREATE_VIEW 设置 consumed=true**：AI 生成的内容标记为已消费，避免被 get_input 误读为"用户画的图"
- **canvasSource 字段**：明确画布内容来源，区分"用户绘制"和"AI生成"，避免语义混淆
