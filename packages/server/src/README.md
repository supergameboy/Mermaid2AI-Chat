# packages/server/src

## 用途

MCP 服务端 + WebSocket 服务 + Store，提供 AI 与用户之间的实时同步通道，是协议真相源。

## 文件命名规则

- MCP 入口：`mcp-server.ts`
- WebSocket 服务：`ws-server.ts`
- Store 接口：`store.ts`（Store 接口的**唯一权威**）
- 持久化：`persistence.ts`
- 工作区管理：`workspace-registry.ts`、`workspace-resolver.ts`
- 状态机：`consumed-state-machine.ts`
- 消息总线：`bus/message-bus.ts`、`bus/types.ts`（WebSocket 消息类型的**唯一权威**）、`bus/broadcast-emitter.ts`
- 消息处理器：`bus/handlers/{operation}.ts`
- MCP 工具：`tools/{tool-name}.ts`（如 `tools/create-view.ts`）
- 包入口：`index.ts`

## 禁止放置

- React 组件（违反模块边界）
- Mermaid 解析/序列化逻辑（属于 `packages/serializer`）
- 客户端状态管理（属于 `packages/web-editor` 或 `packages/vscode-extension`）
- 重新定义 MermaidNode/MermaidEdge（从 `@mermaid2aichat/serializer` 引用）
