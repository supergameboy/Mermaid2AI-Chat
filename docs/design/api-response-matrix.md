# API 响应矩阵（API Response Matrix）

> **单一数据源**：MCP 工具与 WebSocket 消息的响应格式权威。新增/修改 API 必须先修订本文件。

---

## 1. MCP 工具响应矩阵

### 1.1 `create_view` 工具

**用途**：AI → 用户方向，将 mermaid 代码渲染为可视化画布并展示。

**参数**：

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `mermaid` | string | 是 | Mermaid 代码 |
| `title` | string | 否 | 图表标题 |
| `diagramType` | enum | 否 | 图表类型，省略则自动检测 |
| `workspaceRoot` | string | 否 | 工作区根目录，省略则从 header 读取 |

**`diagramType` 枚举值**：
`flowchart` / `sequenceDiagram` / `classDiagram` / `erDiagram` / `mindmap` / `stateDiagram` / `architecture` / `gantt` / `pie` / `timeline` / `quadrantChart` / `xychart`

#### 1.1.1 成功响应

```json
{
  "success": true,
  "message": "已创建新标签页并展示给用户",
  "viewId": "26336142-e645-4127-89c8-81d3b06ed689",
  "title": "示例流程图",
  "diagramType": "flowchart",
  "nodeCount": 5,
  "edgeCount": 4,
  "sessionId": "abc-123-def",
  "warnings": ["可选：解析警告数组"]
}
```

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `success` | boolean | 是 | `true` |
| `message` | string | 是 | 固定为"已创建新标签页并展示给用户" |
| `viewId` | string | 是 | 新创建视图的 UUID |
| `title` | string \| null | 是 | 视图标题（用户未传则为 null） |
| `diagramType` | enum | 是 | 实际图表类型（自动检测或用户指定） |
| `nodeCount` | number | 是 | 节点数（图结构类型） |
| `edgeCount` | number | 是 | 边数（图结构类型） |
| `sessionId` | string | 是 | MCP 会话 ID |
| `warnings` | string[] | 否 | 解析警告（仅在有警告时出现） |

#### 1.1.2 失败响应

```json
{
  "success": false,
  "message": "Mermaid 代码解析失败",
  "errors": ["第 3 行：语法错误"]
}
```

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `success` | boolean | 是 | `false` |
| `message` | string | 是 | 错误描述 |
| `errors` | string[] | 否 | 解析错误列表（仅解析失败时出现） |

#### 1.1.3 常见场景

| 场景 | HTTP 状态 | 响应 |
|------|----------|------|
| 成功创建 | 200 | success=true + viewId |
| Mermaid 解析失败 | 200 | success=false + errors |
| 图表类型不支持 | 200 | success=false + message |
| 工作区根目录无效 | 400 | HTTP 400 错误 |
| 会话不存在 | 404 | `{ "error": "Session not found" }` |
| 服务内部错误 | 500 | `{ "error": "Internal server error", "detail": "..." }` |

---

### 1.2 `get_input` 工具

**用途**：用户 → AI 方向，读取画布内容并标记已消费。

**参数**：

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `workspaceRoot` | string | 否 | 工作区根目录 |
| `viewId` | string | 否 | 目标视图 ID，省略则读取活动视图 |

#### 1.2.1 成功读取响应（status: success）

```json
{
  "status": "success",
  "mermaid": "flowchart TD\n  A[开始] --> B[结束]",
  "viewId": "26336142-e645-4127-89c8-81d3b06ed689",
  "title": "示例流程图",
  "diagramType": "flowchart",
  "nodeCount": 2,
  "edgeCount": 1,
  "participantCount": 0,
  "messageCount": 0,
  "direction": "TD",
  "canvasSource": "user"
}
```

#### 1.2.2 已消费响应（status: already_consumed）

```json
{
  "status": "already_consumed",
  "viewId": "26336142-e645-4127-89c8-81d3b06ed689",
  "title": "示例流程图",
  "lastConsumedAt": 1737500000000,
  "canvasSource": "user",
  "message": "画布已消费，用户需点击重新启用或编辑画布后再次询问"
}
```

#### 1.2.3 空画布响应（status: empty）

```json
{
  "status": "empty",
  "viewId": "",
  "title": null,
  "message": "无活动视图"
}
```

或：

```json
{
  "status": "empty",
  "viewId": "26336142-e645-4127-89c8-81d3b06ed689",
  "title": "示例流程图",
  "message": "画布为空，请先在编辑器中绘制内容"
}
```

#### 1.2.4 AI 内容响应（status: ai_content）

```json
{
  "status": "ai_content",
  "viewId": "26336142-e645-4127-89c8-81d3b06ed689",
  "title": "AI输出 7-26 14:30",
  "lastConsumedAt": 1737500000000,
  "message": "画布当前内容为AI生成，如需分析请先编辑画布"
}
```

#### 1.2.5 错误响应（status: error）

```json
{
  "status": "error",
  "viewId": "26336142-e645-4127-89c8-81d3b06ed689",
  "title": "示例流程图",
  "message": "不支持的图表类型: gantt"
}
```

#### 1.2.6 非活动视图响应

非活动视图读取成功时，**不修改消费状态**，附加 `note` 字段：

```json
{
  "status": "success",
  "mermaid": "flowchart TD\n  A --> B",
  "viewId": "...",
  "title": "...",
  "diagramType": "flowchart",
  "nodeCount": 2,
  "edgeCount": 1,
  "canvasSource": "user",
  "note": "读取非活动视图，未标记已消费"
}
```

#### 1.2.7 status 枚举

| status | 含义 | 是否标记已消费 | 是否广播 |
|--------|------|--------------|---------|
| `success` | 成功读取画布内容 | 活动视图：是；非活动视图：否 | 活动视图：是；非活动视图：否 |
| `already_consumed` | 画布已被消费过 | 否 | 否 |
| `empty` | 画布为空或无活动视图 | 否 | 否 |
| `ai_content` | 画布内容为 AI 生成 | 否 | 否 |
| `error` | 不支持的图表类型或视图不存在 | 否 | 否 |

---

### 1.3 `list_views` 工具

**用途**：列出所有视图（只读查询，不修改状态）。

**参数**：

| 参数 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `workspaceRoot` | string | 否 | 工作区根目录 |

#### 1.3.1 成功响应

```json
{
  "views": [
    {
      "id": "26336142-e645-4127-89c8-81d3b06ed689",
      "title": "流程图示例",
      "displayTitle": "流程图示例",
      "diagramType": "flowchart",
      "createdAt": 1737500000000,
      "updatedAt": 1737500000000,
      "sessionId": "abc-123",
      "source": "ai",
      "isActive": true
    },
    {
      "id": "5b960c65-9444-4d32-92a1-bce48deafe3e",
      "title": null,
      "displayTitle": "新建视图 7-26 14:30",
      "diagramType": "flowchart",
      "createdAt": 1737500000000,
      "updatedAt": 1737500000000,
      "sessionId": null,
      "source": "user",
      "isActive": false
    }
  ],
  "activeViewId": "26336142-e645-4127-89c8-81d3b06ed689",
  "totalCount": 2
}
```

#### 1.3.2 空列表响应

```json
{
  "views": [],
  "activeViewId": null,
  "totalCount": 0
}
```

#### 1.3.3 displayTitle 生成规则

| source | 有 title | displayTitle |
|--------|---------|--------------|
| `ai` | 是 | title 原值 |
| `ai` | 否 | `AI输出 {M-D H:mm}` |
| `user` | 是 | title 原值 |
| `user` | 否 | `新建视图 {M-D H:mm}` |

---

## 2. HTTP 端点响应矩阵

### 2.1 `POST /mcp`

JSON-RPC 请求入口。

| 场景 | HTTP 状态 | 响应体 |
|------|----------|--------|
| 新建会话（initialize） | 200 | MCP initialize 响应 + `mcp-session-id` header |
| 复用会话处理请求 | 200 | MCP JSON-RPC 响应 |
| 会话不存在 | 404 | `{ "error": "Session not found" }` |
| 内部错误 | 500 | `{ "error": "Internal server error", "detail": "..." }` |

### 2.2 `GET /mcp`

SSE 流（服务端推送通知）。

| 场景 | HTTP 状态 | 响应体 |
|------|----------|--------|
| 建立 SSE 流 | 200 | `text/event-stream` |
| 缺少 session id | 400 | `{ "error": "Invalid or missing mcp-session-id" }` |
| 内部错误 | 500 | `{ "error": "Internal server error" }` |

### 2.3 `DELETE /mcp`

终止会话。

| 场景 | HTTP 状态 | 响应体 |
|------|----------|--------|
| 会话已终止 | 200 | MCP JSON-RPC 响应 |
| 会话不存在 | 404 | `{ "error": "Session not found" }` |

### 2.4 `GET /health`

健康检查。

```json
{
  "status": "ok",
  "service": "mermaid2aichat",
  "sessions": 2
}
```

---

## 3. WebSocket 消息响应矩阵

### 3.1 客户端 → 服务端消息

#### 3.1.1 `create_view`

```json
{
  "type": "create_view",
  "title": "新视图",
  "diagramType": "flowchart"
}
```

#### 3.1.2 `switch_view`

```json
{
  "type": "switch_view",
  "viewId": "26336142-e645-4127-89c8-81d3b06ed689"
}
```

#### 3.1.3 `close_view`

```json
{
  "type": "close_view",
  "viewId": "26336142-e645-4127-89c8-81d3b06ed689"
}
```

#### 3.1.4 `edit_canvas`

```json
{
  "type": "edit_canvas",
  "canvas": { "diagramType": "flowchart", "nodes": [...], "edges": [...] }
}
```

#### 3.1.5 `edit_viewport`

```json
{
  "type": "edit_viewport",
  "viewport": { "x": 100, "y": 50, "zoom": 1.2 }
}
```

#### 3.1.6 `rename_view`

```json
{
  "type": "rename_view",
  "viewId": "26336142-e645-4127-89c8-81d3b06ed689",
  "title": "新标题"
}
```

#### 3.1.7 `reorder_views`

```json
{
  "type": "reorder_views",
  "orderedIds": ["view-1", "view-2", "view-3"]
}
```

#### 3.1.8 `reset_consumed`

```json
{
  "type": "reset_consumed"
}
```

### 3.2 服务端 → 客户端广播消息

#### 3.2.1 `views_state_update`

视图列表变更（创建/关闭/重命名/重排序/切换）。

```json
{
  "type": "views_state_update",
  "views": [...],
  "activeViewId": "26336142-e645-4127-89c8-81d3b06ed689"
}
```

#### 3.2.2 `canvas_update`

画布内容变更（节点/边/方向）。

```json
{
  "type": "canvas_update",
  "viewId": "26336142-e645-4127-89c8-81d3b06ed689",
  "canvas": { "diagramType": "flowchart", "nodes": [...], "edges": [...] }
}
```

#### 3.2.3 `viewport_update`

视口变更（平移/缩放）。

```json
{
  "type": "viewport_update",
  "viewId": "26336142-e645-4127-89c8-81d3b06ed689",
  "viewport": { "x": 100, "y": 50, "zoom": 1.2 }
}
```

#### 3.2.4 `consumed_update`

消费状态变更。

```json
{
  "type": "consumed_update",
  "viewId": "26336142-e645-4127-89c8-81d3b06ed689",
  "consumed": true,
  "lastConsumedAt": 1737500000000,
  "canvasSource": "user"
}
```

---

## 4. 错误响应统一规范

### 4.1 HTTP 错误响应格式

```json
{
  "error": "错误类型",
  "detail": "详细描述（可选）"
}
```

### 4.2 WebSocket 错误响应

WebSocket 消息处理错误通过 `error` 消息类型返回：

```json
{
  "type": "error",
  "message": "错误描述",
  "code": "ERROR_CODE"
}
```

### 4.3 错误码约定

| 错误码 | 含义 |
|--------|------|
| `INVALID_MESSAGE` | 消息格式无效 |
| `VIEW_NOT_FOUND` | 视图不存在 |
| `WORKSPACE_NOT_FOUND` | 工作区不存在 |
| `INVALID_CANVAS` | 画布数据无效 |
| `INTERNAL_ERROR` | 内部错误 |

---

## 5. 维护规则

1. **新增 MCP 工具**：必须在本文件添加完整的响应矩阵
2. **新增 WebSocket 消息类型**：必须在本文件添加消息格式定义
3. **修改响应字段**：必须同步更新 `packages/server/src/bus/types.ts` 和客户端消息处理代码
4. **三源同步**：定义（本文件） + 实现（server） + 客户端处理（web-editor / vscode-extension）必须一致

参见 [sync-standards.md](../../.trae/rules/sync-standards.md) 「接口同步规范」。

---

## 6. 修订记录

| 日期 | 修订内容 | 修订人 |
|------|---------|--------|
| 2026-07-26 | 初始创建，覆盖 3 个 MCP 工具 + 4 个 HTTP 端点 + 12 个 WS 消息类型 | project-rules-setup |
