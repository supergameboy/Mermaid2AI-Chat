# packages/web-editor/src

## 用途

Web 编辑器前端应用，通过 WebSocket 与服务端同步，共用 `@mermaid2aichat/editor` 组件。

## 文件命名规则

- 主应用：`App.tsx`
- 入口：`main.tsx`
- 本地状态：`store.ts`（乐观更新）
- 自定义 Hooks：`hooks/use-{name}.ts`（如 `hooks/use-websocket.ts`）
- 类型声明：`vite-env.d.ts`

## 禁止放置

- 直接操作 Store 的代码（必须通过 WebSocket 同步）
- Mermaid 解析/序列化逻辑（属于 `packages/serializer`）
- 服务端逻辑（属于 `packages/server`）
- 重新定义 WebSocket 消息类型（从 `@mermaid2aichat/server` 引用 `bus/types.ts`）
- 乐观更新逻辑只改一端（必须同步到 `packages/vscode-extension`，参见 `sync-standards.md` 第七章）
