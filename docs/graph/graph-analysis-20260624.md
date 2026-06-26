# 图论分析：服务端-编辑器数据流审查

> **分析时间**：2026-06-24
> **分析目标**：审查 server 服务端是否匹配 editor 更新，验证 MCP / 服务端 / editor 之间的数据传输是否通畅。
> **图类型**：数据流图 + 调用关系图
> **范围**：packages/server、packages/editor、packages/web-editor、packages/serializer

## L0 图主题定义

### 分析问题
1. 服务端 Store、持久化、WebSocket 广播是否与 editor/web-editor 的 CanvasSnapshot / WsMessage 类型保持一致？
2. MCP 工具（create_view / get_input / list_views）能否正确读取/写入服务端状态？
3. WebSocket 数据流是否存在断裂、循环依赖或单一数据源违反？

### 假设与边界
- 不审查 React Flow 内部渲染管线，仅审查与服务端交互的数据边界。
- 以 serializer 包类型为真源，校验两端是否统一引用。
- workspaceRoot 路径规范化已修复，本次分析验证其是否消除了工作区隔离问题。

## L1 功能模块拆分

| 模块 | 职责 | 待验证数据流 |
|------|------|--------------|
| editor 画布 | 用户交互、生成 CanvasSnapshot、调用 onCanvasEdit | editor → server |
| web-editor 前端 | 通过 WebSocket 与服务端同步、维护本地 Store | server ↔ web-editor |
| server WebSocket | 接收客户端消息、更新 Store、广播状态 | 客户端 → server → 客户端 |
| server Store | 视图、活动视图、canvas/consumed/viewport 状态 | Store 内部 + 持久化 |
| PersistenceService | views.json + views/*.json 读写 | Store → 磁盘 |
| MCP Tools | create_view / get_input / list_views 操作 Store | MCP → server Store → web-editor |

## L2 子模块级边定义

### 2.1 editor → server 数据流

```mermaid
flowchart LR
  UserOp[用户操作] --> apply[graph-canvas.applyCanvasChange]
  apply --> snapshot[graph-canvas.getCanvasSnapshot]
  snapshot --> onEdit[onCanvasEdit callback]
  onEdit --> send[use-websocket.sendCanvasEdit]
  send --> wsClient[WebSocket.send canvas_edit]
  wsClient --> handle[ws-server.handleMessage]
  handle --> migrate[migrateCanvasState]
  migrate --> update[store.updateActiveCanvas]
  update --> broadcast[ws-server.broadcastCanvasUpdate]
```

### 2.2 server → web-editor 广播流

```mermaid
flowchart LR
  Store[server Store] --> broadcast[WsServer.broadcast*]
  broadcast --> ws[WebSocket.send]
  ws --> useWS[web-editor/use-websocket]
  useWS --> setSync[web-editor/store.set*Sync]
  setSync --> UI[React 重新渲染]
```

### 2.3 MCP 工具数据流

```mermaid
flowchart LR
  MCP[MCP 调用] --> tools[server/tools/*]
  tools --> registry[WorkspaceRegistry.getOrCreate]
  registry --> store[server Store]
  store --> broadcast[WsServer.broadcastViewsUpdate]
  store --> active[WsServer.broadcastActiveViewUpdate]
  broadcast --> web[web-editor]
  active --> web
```

## L3 节点/边级图算法分析

### 3.1 连通性分析

- **整体图连通**：editor/web-editor ↔ server Store ↔ Persistence 形成单一连通分量。
- **真源唯一性**：每个 workspace 只有 1 个 server EditorStore 实例，通过 `WorkspaceRegistry` Map  keyed by `normalizedRoot` 保证。
- **客户端镜像**：web-editor 的 `useEditorStore` 是 server Store 的镜像，通过 WebSocket 消息同步。

### 3.2 路径分析（关键路径）

| 起点 | 终点 | 关键路径 | 状态 |
|------|------|----------|------|
| 用户拖拽节点 | 其他客户端看到移动 | applyCanvasChange → onCanvasEdit → sendCanvasEdit → ws-server → updateActiveCanvas → broadcastCanvasUpdate → 其他客户端 setCanvasSync | ✅ 通畅 |
| MCP create_view | web-editor 显示新视图 | create-view.ts → createView → broadcastViewsUpdate + broadcastActiveViewUpdate → web-editor setViewsSync + setActiveViewContentSync | ✅ 通畅 |
| MCP get_input | 返回当前活动视图 Mermaid 代码 | get-input.ts → getActiveCanvas → serializeMermaid → 返回 | ✅ 通畅 |
| MCP list_views | 返回视图列表 | list-views.ts → getViews / getActiveViewId → 返回 | ✅ 通畅 |

### 3.3 循环检测

- 未发现循环依赖。数据流均为单向 DAG。

### 3.4 度数分析（热点节点）

| 热点节点 | 度数 | 说明 |
|----------|------|------|
| `server/src/store.ts` | 高入度/出度 | 所有状态变更都经过 Store |
| `server/src/ws-server.ts` | 高入度/出度 | 所有客户端/WebSocket 交互中枢 |
| `web-editor/src/hooks/use-websocket.ts` | 高出度 | 所有服务端消息在此分发 |

## L4 优化建议

### 已确认的数据同步缺陷

1. **`title` 字段在 `rename_view` 后不同步**（server → web-editor）
   - `rename_view` 仅广播 `views_update`，而 `views_update` 不更新客户端独立维护的 `title`。
   - 建议：在 `views_update` 处理中同步更新 `title`，或将 `rename_view` 改为广播 `active_view_update`。

2. **两次广播非原子性**
   - `create_view` / `switch_view` 分两次发送 `views_update` + `active_view_update`。
   - 建议：合并为单条消息或增加事务 ID，避免中间态 ID-内容不匹配。

3. **`canvas_update` / `viewport_update` 排除发送方且无乐观更新**
   - 发送方在发送后无法收到自己的变更，若本地未先更新则 UI 滞后。
   - 建议：在 `sendCanvasEdit` / `sendViewportEdit` 中先更新本地 Store，或改为服务端回显。

4. **客户端 `as` 类型断言**
   - `use-websocket.ts` 中多处 `msg.payload as XxxPayload`。
   - 建议：使用类型守卫 narrow，增强协议变更时的编译保护。

## 实测验证

### 测试环境
- Server: `pnpm dev` 启动，端口 14514
- Web-editor (中文工作区): http://localhost:5174/
- Web-editor (ASCII 测试工作区): http://localhost:5175/
- MCP 客户端: 自定义 StreamableHTTP 测试脚本

### 测试结果

| 功能 | 结果 | 说明 |
|------|------|------|
| `list_views` | ✅ 通过 | 正确返回视图列表、activeViewId、totalCount |
| `create_view` | ✅ 通过 | 创建新标签页，web-editor 收到广播并切换到新视图 |
| `get_input` (非活动用户视图) | ✅ 通过 | 返回正确 Mermaid 代码 `flowchart TD\nnode_..._0[新节点]` |
| `get_input` (AI 生成活动视图) | ✅ 符合设计 | 返回 `already_consumed` / `ai_content`，与消费状态机一致 |
| WebSocket 同步 | ✅ 通过 | create_view 后 web-editor 标签页实时更新 |

### 发现的问题

1. **MCP `x-workspace-root` HTTP header 无法承载非 ASCII 工作区路径**
   - 当前项目路径包含中文 `mermaid反向编辑器`，SDK/fetch 拒绝在 header 中发送非 ASCII 字符。
   - 影响：通过 Trae MCP 客户端调用工具时，若工作区路径含中文会失败。
   - 建议：将 `x-workspace-root` 改为 percent-encoding，服务端解码；或改在 MCP 请求体/初始化阶段传递工作区信息。

2. **web-editor 代码编辑通过 MCP fill 未触发真实的 `canvas_edit`**
   - 通过自动化工具直接修改 `<textarea>` 值未触发 React onChange，导致服务端未收到更新。
   - 手动添加节点可正确触发 `canvas_edit`。

3. **`title` 在 `rename_view` 后未同步到 web-editor 独立维护的 `title` 状态**
   - 已在 L4 优化建议中列出。

## 验证结论

- 服务端与 editor/web-editor 类型已统一在 `@mermaid2aichat/serializer`。
- `workspaceRoot` 路径规范化后，MCP 与 web-editor 在 ASCII 路径下指向同一工作区；中文路径因 header 编码问题需进一步修复。
- 核心数据流（editor → server、MCP → server → web-editor）无断裂、无循环依赖。
- `create_view`、`list_views`、`get_input` 三大 MCP 功能在 ASCII 工作区下工作正常，web-editor 能实时显示新标签页。
- 存在局部同步缺陷（`title`、`as` 断言、广播原子性、中文 workspace header），需在后续迭代中修复。
