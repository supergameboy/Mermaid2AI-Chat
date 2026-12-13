# packages/vscode-extension/src

## 用途

VSCode 插件主进程代码，管理面板、WebSocket 客户端、内嵌 server。客户端通过 WebSocket 与服务端同步，不直接操作 Store。

## 文件命名规则

- 插件入口：`extension.ts`
- 画布视口：`canvas-view-provider.ts`（右侧视口宿主、本地状态、转发逻辑）
- 工作区自动配置：`project-config.ts`（项目级 MCP 与 skill）
- 地址常量：`constants.ts`（端口、健康检查、MCP、WS URL）
- WebSocket 客户端：`ws-client.ts`
- 内嵌 server 管理：`server-manager.ts`

## 禁止放置

- 直接操作 Store 的代码（必须通过 WebSocket 同步）
- React 组件（webview 前端代码放在 `packages/vscode-extension/webview/src/`）
- Mermaid 解析/序列化逻辑（属于 `packages/serializer`）
- 重新定义 WebSocket 消息类型（从 `@mermaid2aichat/server` 引用 `bus/types.ts`）
- 乐观更新逻辑只改一端（必须同步到 `packages/web-editor`，参见 `sync-standards.md` 第七章）
