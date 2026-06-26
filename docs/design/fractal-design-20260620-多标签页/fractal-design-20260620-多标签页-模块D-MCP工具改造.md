# 模块D：MCP 工具 create_view 改造设计

> **职责**: create_view 从"覆盖画布"改为"新建视图"、sessionId 传递、视图标题生成、MCP 工具集扩展评估

---

## 1. L1 设计分析

### 1.1 现有 MCP 工具分析

**现有工具**：
1. `create_view`（AI → 用户）：解析 mermaid → 覆盖当前画布 → 广播
2. `get_input`（用户 → AI）：读取活动画布 → 序列化 mermaid → 标记已消费

**现有 create_view 问题**：
- 直接 `store.setCanvas()` 覆盖当前画布，无视图概念
- AI 多次调用会覆盖之前的输出，无法保留历史
- 无 sessionId 分组

**现有 get_input 问题**：
- 仅读取活动视图画布
- 多视图场景下，AI 无法知道有多个视图
- AI 无法指定读取哪个视图

### 1.2 设计目标

1. create_view 改为新建视图（不覆盖）
2. sessionId 自动注入（服务端按 MCP 会话，模块A已确认）
3. 视图标题策略（AI 传递 vs 服务端生成）
4. 评估是否新增 list_views/close_view 等工具
5. get_input 改造评估（读取活动视图 vs 指定视图）

---

## 2. 三套设计方案

### 方案A：保守稳健型 — "仅改造 create_view"

#### 工具集
- `create_view`（改造）：新建视图，不覆盖
- `get_input`（不变）：读取活动视图

#### create_view 改造
```typescript
server.tool('create_view', '将mermaid流程图渲染为可视化画布并展示给用户', {
  mermaid: z.string(),
  title: z.string().optional(),
}, async ({ mermaid, title }) => {
  const sessionId = getOrCreateSessionId(server);  // 服务端按 MCP 会话
  const viewId = store.createView({
    title: title ?? null,
    source: 'ai',
    sessionId,
    canvas: parseResult.canvas,
    consumed: { consumed: true, canvasSource: 'ai', lastConsumedAt: Date.now() },
    viewport: { x: 0, y: 0, zoom: 1 },
  });
  // 广播 views_update + active_view_update
  return { success: true, viewId, ... };
});
```

#### 优势
- 改动最小，仅 create_view 语义变化
- AI 无需学习新工具
- get_input 保持兼容

#### 劣势
- AI 无法知道有哪些视图（可能重复创建）
- AI 无法关闭/切换视图
- 多视图管理能力弱

---

### 方案B：平衡优化型 — "create_view + list_views"（推荐）

#### 工具集
- `create_view`（改造）：新建视图
- `list_views`（新增）：列出所有视图元数据
- `get_input`（小改）：返回活动视图 ID + 元数据

#### 新增 list_views 工具
```typescript
server.tool('list_views', '列出当前所有视图（标签页）', {}, async () => {
  const views = store.getViews();
  return {
    content: [{
      type: 'text' as const,
      text: JSON.stringify({
        views: views.map(v => ({
          id: v.id,
          title: v.title,
          createdAt: v.createdAt,
          updatedAt: v.updatedAt,
          sessionId: v.sessionId,
          source: v.source,
          isActive: v.id === store.getActiveViewId(),
        })),
        activeViewId: store.getActiveViewId(),
      }),
    }],
  };
});
```

#### get_input 小改
```typescript
// 返回中新增 viewId + title，让 AI 知道读取的是哪个视图
return {
  status: 'success',
  mermaid: serializeResult.mermaid,
  viewId: store.getActiveViewId(),    // 新增
  title: store.getActiveTitle(),       // 新增
  ...
};
```

#### 优势
- AI 可查询现有视图，避免重复创建
- AI 知道 get_input 读取的是哪个视图
- 工具集精简（3 个）

#### 劣势
- AI 仍无法关闭/切换视图
- 多视图管理仍需用户手动操作

---

### 方案C：前沿创新型 — "完整视图管理工具集"

#### 工具集
- `create_view`（改造）：新建视图
- `list_views`（新增）：列出所有视图
- `close_view`（新增）：关闭指定视图
- `switch_view`（新增）：切换活动视图
- `get_input`（改造）：支持指定 viewId 读取

#### 新增工具
```typescript
server.tool('close_view', '关闭指定视图', {
  viewId: z.string(),
}, async ({ viewId }) => {
  store.closeView(viewId);
  return { success: true };
});

server.tool('switch_view', '切换活动视图', {
  viewId: z.string(),
}, async ({ viewId }) => {
  await store.switchView(viewId);
  return { success: true, viewId };
});

server.tool('get_input', '获取指定视图的流程图', {
  viewId: z.string().optional().describe('视图ID，不传则读取活动视图'),
}, async ({ viewId }) => {
  const targetViewId = viewId ?? store.getActiveViewId();
  // 读取指定视图内容...
});
```

#### 优势
- AI 完整管理视图（创建/列出/关闭/切换/读取）
- 多视图协作能力强

#### 劣势
- 工具集庞大（5 个），AI 认知负担
- AI 可能误操作（关闭用户正在编辑的视图）
- 与"用户主导画布"理念冲突

---

## 3. 方案对比

| 维度 | 方案A（仅create_view） | 方案B（+list_views） | 方案C（完整工具集） |
|------|---------------------|-------------------|------------------|
| 工具数 | 2 | 3 | 5 |
| AI 视图感知 | 无 | 可查询 | 可查询+管理 |
| 用户主导性 | 强 | 强 | 弱（AI 可干预） |
| 实现复杂度 | 低 | 中 | 高 |
| 误操作风险 | 无 | 无 | 中（AI 关闭视图） |

---

## 4. 推荐方案

**推荐方案B**，理由：
1. AI 可查询视图避免重复创建
2. 保持用户主导画布操作（关闭/切换由用户控制）
3. 工具集精简，AI 认知负担低
4. get_input 小改即可，兼容性好

---

## 5. 详细设计（基于方案B）

### 5.1 create_view 工具改造

```typescript
// packages/server/src/tools/create-view.ts

export function registerCreateViewTool(
  server: McpServer,
  wsServer: WsServer,
  workspaceRegistry: WorkspaceRegistry  // 多工作区支持
): void {
  server.tool(
    'create_view',
    '将mermaid流程图代码渲染为可视化画布并展示给用户。每次调用创建新标签页，不覆盖已有视图。',
    {
      mermaid: z.string().describe('Mermaid flowchart代码'),
      title: z.string().optional().describe('可选的图表标题'),
    },
    async ({ mermaid, title }, extra) => {
      try {
        // 1. 获取工作区 Store（多工作区路由，严格校验，无 fallback）
        const workspaceRoot = extra.headers?.['x-workspace-root'];
        if (!workspaceRoot) {
          throw new Error('Missing x-workspace-root header');
        }
        const { store } = workspaceRegistry.getOrCreate(workspaceRoot);

        // 2. 解析 mermaid
        const parseResult = parseMermaid(mermaid);
        if (!parseResult.success && parseResult.canvas.nodes.length === 0) {
          return {
            content: [{
              type: 'text' as const,
              text: JSON.stringify({
                success: false,
                message: 'Mermaid代码解析失败',
                errors: parseResult.errors,
              }),
            }],
          };
        }

        // 3. 获取 sessionId（服务端按 MCP 会话）
        const sessionId = getOrCreateSessionId(server);

        // 4. 创建新视图（不覆盖）
        // Store 操作方法内部处理磁盘保存旧活动视图内容（通过 persistence.updateViewContent）
        const viewId = store.createView({
          title: title ?? null,
          source: 'ai',
          sessionId,
          canvas: parseResult.canvas,
          consumed: {
            consumed: true,
            canvasSource: 'ai',
            lastConsumedAt: Date.now(),
          },
          viewport: { x: 0, y: 0, zoom: 1 },
        });

        // 5. 持久化由 Store 订阅回调自动触发（防抖），无需显式调用
        // 6. 显式广播（views_update + active_view_update）
        wsServer.broadcastViewsUpdate(workspaceRoot);
        wsServer.broadcastActiveViewUpdate(workspaceRoot);

        return {
          content: [{
            type: 'text' as const,
            text: JSON.stringify({
              success: true,
              message: '已创建新标签页并展示给用户',
              viewId,
              title: title ?? null,
              nodeCount: parseResult.canvas.nodes.length,
              edgeCount: parseResult.canvas.edges.length,
              sessionId,
              ...(parseResult.errors.length > 0 ? { warnings: parseResult.errors } : {}),
            }),
          }],
        };
      } catch (err) {
        console.error('[create_view] 工具执行错误:', err);
        throw err;
      }
    }
  );
}
```

### 5.2 list_views 工具（新增）

```typescript
// packages/server/src/tools/list-views.ts

export function registerListViewsTool(
  server: McpServer,
  workspaceRegistry: WorkspaceRegistry
): void {
  server.tool(
    'list_views',
    '列出当前所有视图（标签页），包括AI输出历史和用户手动创建的视图。',
    {},
    async (_, extra) => {
      // 严格校验，无 fallback
      const workspaceRoot = extra.headers?.['x-workspace-root'];
      if (!workspaceRoot) {
        throw new Error('Missing x-workspace-root header');
      }
      const { store } = workspaceRegistry.getOrCreate(workspaceRoot);

      const views = store.getViews();
      const activeViewId = store.getActiveViewId();

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify({
            views: views.map(v => ({
              id: v.id,
              title: v.title,
              createdAt: v.createdAt,
              updatedAt: v.updatedAt,
              sessionId: v.sessionId,
              source: v.source,
              isActive: v.id === activeViewId,
            })),
            activeViewId,
            totalCount: views.length,
          }),
        }],
      };
    }
  );
}
```

### 5.3 get_input 工具小改

```typescript
// packages/server/src/tools/get-input.ts

export function registerGetInputTool(
  server: McpServer,
  wsServer: WsServer,
  workspaceRegistry: WorkspaceRegistry
): void {
  server.tool(
    'get_input',
    '获取用户在可视化编辑器中绘制的流程图（当前活动视图），返回mermaid代码。',
    {},
    async (_, extra) => {
      // 严格校验，无 fallback
      const workspaceRoot = extra.headers?.['x-workspace-root'];
      if (!workspaceRoot) {
        throw new Error('Missing x-workspace-root header');
      }
      const { store } = workspaceRegistry.getOrCreate(workspaceRoot);

      const { nodes, edges, direction } = store.getActiveCanvas();
      const consumedState = store.getActiveConsumed();
      const activeViewId = store.getActiveViewId();
      const title = store.getActiveTitle();

      // ... 现有逻辑（空画布/已消费/ai_content/success）

      // 成功读取时，返回中新增 viewId + title
      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify({
            status: 'success',
            mermaid: serializeResult.mermaid,
            viewId: activeViewId,      // 新增
            title: title,               // 新增
            nodeCount: nodes.length,
            edgeCount: edges.length,
            direction,
            canvasSource: 'user',
          }),
        }],
      };
    }
  );
}
```

### 5.4 sessionId 生成机制

```typescript
// packages/server/src/mcp-server.ts

import { randomUUID } from 'crypto';

// 每个 MCP 会话（McpServer 实例）维护一个 sessionId
const mcpSessionRegistry = new WeakMap<McpServer, string>();

export function getOrCreateSessionId(server: McpServer): string {
  let sessionId = mcpSessionRegistry.get(server);
  if (!sessionId) {
    sessionId = `session_${randomUUID()}`;
    mcpSessionRegistry.set(server, sessionId);
    console.log(`[MCP] 新建会话分组: ${sessionId}`);
  }
  return sessionId;
}

// createSession 时注册
function createSession(): Session {
  const mcpServer = new McpServer({ name: 'mermaid-editor', version: '1.0.0' });

  // 初始化 sessionId（懒加载，首次 create_view 时生成）
  // 或在 onsessioninitialized 时生成

  registerCreateViewTool(mcpServer, wsServer, workspaceRegistry);
  registerListViewsTool(mcpServer, workspaceRegistry);
  registerGetInputTool(mcpServer, wsServer, workspaceRegistry);

  // ...
}
```

**sessionId 生命周期**：
- MCP 客户端建立连接 → onsessioninitialized → 关联 McpServer 实例
- AI 首次调用 create_view → getOrCreateSessionId 生成 sessionId
- AI 同一连接再次调用 create_view → 复用同一 sessionId → 同一分组
- AI 断开重连（新对话）→ 新 McpServer 实例 → 新 sessionId → 新分组

### 5.5 视图标题策略

| 来源 | 标题策略 |
|------|----------|
| AI create_view | AI 传递 `title` 参数；未传则为 `null`（客户端显示"未命名 YYYY-MM-DD HH:mm"） |
| 用户手动新建 | `null`（客户端显示"新建视图"） |
| 用户重命名 | 用户输入的标题 |

**AI 未传 title 时的默认显示**：
```typescript
function formatViewTitle(view: ViewSummary): string {
  if (view.title) return view.title;
  const date = new Date(view.createdAt);
  const timeStr = `${date.getMonth()+1}-${date.getDate()} ${date.getHours()}:${String(date.getMinutes()).padStart(2,'0')}`;
  return view.source === 'ai' ? `AI输出 ${timeStr}` : `新建视图 ${timeStr}`;
}
```

---

## 6. 数据流转设计

### 6.1 AI 创建视图流程

```
AI 调用 create_view（mermaid, title）
  ↓
MCP 工具接收
  ↓
1. 获取工作区 Store（workspaceRoot header，严格校验）
2. 解析 mermaid → CanvasState
3. 获取 sessionId（getOrCreateSessionId）
4. store.createView({ source: 'ai', sessionId, canvas, title, ... })
   → 生成 viewId (UUID v4)
   → 追加 ViewSummary 到 views 数组
   → 保存当前活动视图内容到磁盘（通过 persistence.updateViewContent）
   → 设置新视图为活动视图
5. 持久化由 Store 订阅回调自动触发（防抖），无需显式调用
6. wsServer.broadcastViewsUpdate() + broadcastActiveViewUpdate()（显式广播）
  ↓
返回给 AI: { success: true, viewId, title, sessionId, ... }
  ↓
客户端收到 views_update → TabBar 新增标签页
客户端收到 active_view_update → Canvas 切换到新视图
```

### 6.2 AI 查询视图流程

```
AI 调用 list_views
  ↓
MCP 工具接收
  ↓
1. 获取工作区 Store
2. store.getViews() → ViewSummary[]
3. 标记活动视图 isActive
  ↓
返回给 AI: { views: [...], activeViewId, totalCount }
  ↓
AI 决策：是否需要创建新视图（避免重复）
```

### 6.3 AI 读取用户输入流程

```
AI 调用 get_input
  ↓
MCP 工具接收
  ↓
1. 获取工作区 Store
2. store.getActiveCanvas() → 活动视图画布
3. store.getActiveConsumed() → 消费状态
4. 检查：空画布 / 已消费 / ai_content / success
5. 若 success：序列化 mermaid + 标记已消费 + 广播
  ↓
返回给 AI: { status: 'success', mermaid, viewId, title, ... }
```

---

## 7. MCP 工具注册适配（多工作区）

### 7.1 工具注册签名变更

```typescript
// 现有（单 Store）
export function registerCreateViewTool(server: McpServer, wsServer: WsServer): void

// 改造后（多工作区）
export function registerCreateViewTool(
  server: McpServer,
  wsServer: WsServer,
  workspaceRegistry: WorkspaceRegistry
): void
```

### 7.2 工具内获取工作区 Store

```typescript
async ({ mermaid, title }, extra) => {
  // MCP SDK 的 extra 参数包含 headers
  // 严格校验，无 fallback（违反"无 fallback"原则）
  const workspaceRoot = extra.headers?.['x-workspace-root'];
  if (!workspaceRoot) {
    throw new Error('Missing x-workspace-root header');
  }
  const { store } = workspaceRegistry.getOrCreate(workspaceRoot);
  // ...
}
```

**注意**：MCP 客户端需在请求 header 中携带 `x-workspace-root`。VSCode 插件的 MCP 客户端配置需适配（见 7.3 节）。

### 7.3 MCP 客户端 header 传递机制

VSCode 插件通过 MCP 客户端配置传递 workspaceRoot header：

```typescript
// packages/vscode-extension/src/mcp-client.ts（新增）

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

export function createMcpClient(workspaceRoot: string): Client {
  const transport = new StreamClientTransport({
    url: new URL('http://localhost:14514/mcp'),
    requestInit: {
      headers: {
        'x-workspace-root': workspaceRoot,
      },
    },
  });

  return new Client(
    { name: 'vscode-mermaid-editor', version: '1.0.0' },
    { capabilities: {} }
  );
}
```

**验证点**：
- MCP SDK 的 `StreamClientTransport` 支持 `requestInit.headers` 配置
- 服务端通过 `extra.headers?.['x-workspace-root']` 读取
- 每个 VSCode 工作区创建独立的 MCP Client 实例，绑定该工作区的 workspaceRoot

---

## 8. L2 子功能划分

| 子功能 | 职责 | 优先级 |
|--------|------|--------|
| L2-1: create_view 改造 | 新建视图语义、sessionId 注入、多工作区路由 | P0 |
| L2-2: list_views 新增 | 列出所有视图元数据 | P0 |
| L2-3: get_input 小改 | 返回 viewId + title | P0 |
| L2-4: sessionId 注册表 | WeakMap<McpServer, string> | P0 |
| L2-5: 工具注册适配 | workspaceRegistry 参数注入 | P0（多工作区） |
| L2-6: 标题格式化 | formatViewTitle 工具函数 | P1 |

---

## 9. 用户决策记录

| 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|--------|-------|-------|-------|----------|----------|
| 模块D方案 | 仅create_view | +list_views | 完整工具集 | 方案B | AI可查询避免重复，用户主导 |
| get_input改造 | 小改(返回viewId) | 大改(支持viewId) | — | 大改 | AI可读取历史视图 |
| 默认标题 | AI输出+时间 | 未命名+时间 | 仅时间 | AI输出+时间 | 明确标识来源和时间 |

**决策时间**: 2026-06-20 07:25:00

---

## 10. get_input 大改详细设计（支持指定 viewId）

### 10.1 工具签名

```typescript
server.tool(
  'get_input',
  '获取用户在可视化编辑器中绘制的流程图，返回mermaid代码。可指定viewId读取特定视图，不传则读取活动视图。',
  {
    viewId: z.string().optional().describe('视图ID，不传则读取活动视图'),
  },
  async ({ viewId }, extra) => {
    // ...
  }
);
```

### 10.2 读取逻辑

```typescript
async ({ viewId }, extra) => {
  // 严格校验，无 fallback
  const workspaceRoot = extra.headers?.['x-workspace-root'];
  if (!workspaceRoot) {
    throw new Error('Missing x-workspace-root header');
  }
  const { store, persistence } = workspaceRegistry.getOrCreate(workspaceRoot);

  // 1. 确定目标视图
  const targetViewId = viewId ?? store.getActiveViewId();
  if (!targetViewId) {
    return { status: 'empty', message: '无活动视图' };
  }

  const viewSummary = store.getViewSummary(targetViewId);
  if (!viewSummary) {
    return { status: 'error', message: `视图 ${viewId} 不存在` };
  }

  // 2. 判断是否为活动视图
  const isActiveView = targetViewId === store.getActiveViewId();

  if (isActiveView) {
    // === 活动视图：走现有逻辑（内存读取 + 标记已消费） ===
    const { nodes, edges, direction } = store.getActiveCanvas();
    const consumedState = store.getActiveConsumed();

    // 空画布 / 已消费 / ai_content / success 检查...
    // success 时：标记已消费 + 广播 consumed_update

  } else {
    // === 非活动视图：从磁盘加载 + 不修改消费状态 ===
    const content = await persistence.loadViewContent(targetViewId);
    if (!content) {
      return { status: 'error', message: `视图 ${viewId} 内容加载失败` };
    }

    // 检查消费状态（仅查询，不修改）
    if (content.consumed.consumed) {
      return {
        status: 'already_consumed',
        message: `视图 ${viewSummary.title ?? viewId} 已消费`,
        viewId: targetViewId,
        title: viewSummary.title,
      };
    }

    if (content.consumed.canvasSource === 'ai') {
      return {
        status: 'ai_content',
        message: `视图 ${viewSummary.title ?? viewId} 内容为AI生成`,
        viewId: targetViewId,
        title: viewSummary.title,
      };
    }

    // 成功读取（不标记已消费，不广播）
    const serializeResult = serializeMermaid(content.canvas);
    return {
      status: 'success',
      mermaid: serializeResult.mermaid,
      viewId: targetViewId,
      title: viewSummary.title,
      nodeCount: content.canvas.nodes.length,
      edgeCount: content.canvas.edges.length,
      direction: content.canvas.direction,
      canvasSource: 'user',
      note: '读取非活动视图，未标记已消费',
    };
  }
};
```

### 10.3 消费状态处理策略

| 场景 | 消费状态处理 | 广播 | 理由 |
|------|------------|------|------|
| 读取活动视图（success） | 标记已消费 | consumed_update | 现有行为，避免重复读取 |
| 读取非活动视图（success） | 不修改 | 无广播 | 不干扰活动视图，AI 可重复读取历史 |

**设计理由**：
- 活动视图：用户当前正在编辑，AI 读取后标记已消费，避免重复读取
- 非活动视图：历史视图，AI 读取仅用于参考，不修改消费状态，避免干扰用户

### 10.4 AI 使用场景示例

```
AI: 我先看看用户之前画了什么
  ↓
AI 调用 list_views → 获取所有视图列表
  ↓
AI 发现 viewB 是用户绘制的（source='user'），未消费
  ↓
AI 调用 get_input({ viewId: 'viewB' }) → 读取 viewB 内容
  ↓
AI 分析后，决定创建新视图展示分析结果
  ↓
AI 调用 create_view({ mermaid: '...', title: '分析结果' })
```

---

## 11. 更新后的 L2 子功能划分

| 子功能 | 职责 | 优先级 |
|--------|------|--------|
| L2-1: create_view 改造 | 新建视图语义、sessionId 注入、多工作区路由 | P0 |
| L2-2: list_views 新增 | 列出所有视图元数据 | P0 |
| L2-3: get_input 大改 | 支持 viewId 参数、活动/非活动视图分支处理 | P0 |
| L2-4: sessionId 注册表 | WeakMap<McpServer, string> | P0 |
| L2-5: 工具注册适配 | workspaceRegistry 参数注入 | P0（多工作区） |
| L2-6: 标题格式化 | formatViewTitle（AI输出+时间） | P1 |

---

## 12. 总结检验

### 设计原则检查
- [x] **单一数据源**：MCP 工具操作 Store，Store 为唯一真相源
- [x] **逻辑清晰**：create_view 新建、list_views 查询、get_input 读取（活动/非活动分支）
- [x] **数据畅通**：AI → MCP → Store → WebSocket → 客户端，路径完整
- [x] **无 fallback**：解析失败、视图不存在直接返回错误
- [x] **用户主导**：AI 仅创建/查询/读取，关闭/切换由用户控制

### 架构影响
- **create-view.ts**：从覆盖画布改为新建视图
- **get-input.ts**：支持 viewId 参数，活动/非活动视图分支处理
- **list-views.ts**：新增工具
- **mcp-server.ts**：sessionId 注册表 + workspaceRegistry 注入
