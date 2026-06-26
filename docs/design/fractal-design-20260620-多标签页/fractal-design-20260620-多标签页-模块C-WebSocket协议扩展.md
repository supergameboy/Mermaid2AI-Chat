# 模块C：WebSocket 协议扩展设计

> **职责**: viewId 字段注入、多视图同步语义、reconnect_sync 扩展、视图操作消息、多工作区路由

---

## 1. L1 设计分析

### 1.1 现有 WebSocket 协议分析

**现有消息类型**（[ws-server.ts](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/server/src/ws-server.ts)）：

```
服务器→客户端:
  - canvas_update      画布更新（nodes/edges/direction）
  - consumed_update    消费状态更新
  - create_view        AI 创建视图通知（含 mermaid + title）
  - reconnect_sync     重连全量同步
  - viewport_update    视口更新

客户端→服务器:
  - canvas_edit        画布编辑
  - reset_consumed     重置消费状态
  - subscribe          订阅
  - viewport_edit      视口编辑
```

**问题**：
1. 无视图概念，所有操作针对单一画布
2. create_view 消息与 canvas_update 重复（先发 canvas_update 再发 create_view）
3. reconnect_sync 仅同步单视图状态，无视图列表
4. 无视图操作消息（创建/切换/关闭/重命名）

### 1.2 设计目标

1. 扩展协议支持多视图（viewId 字段）
2. 新增视图操作消息（view_created/view_switched/view_closed/view_renamed）
3. reconnect_sync 扩展为全量视图列表 + 活动视图内容
4. 多工作区路由（workspaceRoot query 参数）
5. 保持与现有协议的兼容性（渐进式升级）
6. 多客户端视图操作冲突处理（Last Write Wins）

---

## 2. 三套设计方案

### 方案A：保守稳健型 — "viewId 注入现有消息 + 新增视图操作消息"

#### 协议扩展
- 现有消息（canvas_update/consumed_update/viewport_update）新增可选 `viewId` 字段
- 新增视图操作消息：view_created/view_switched/view_closed/view_renamed
- reconnect_sync 扩展为含 views 列表

#### 消息类型
```typescript
// 服务器→客户端
type WsServerMessage =
  | { type: 'canvas_update'; payload: CanvasPayload; viewId: string; timestamp: number }
  | { type: 'consumed_update'; payload: ConsumedPayload; viewId: string; timestamp: number }
  | { type: 'viewport_update'; payload: ViewportPayload; viewId: string; timestamp: number }
  | { type: 'view_created'; payload: ViewSummary; timestamp: number }
  | { type: 'view_switched'; payload: { viewId: string; canvas: CanvasPayload; consumed: ConsumedPayload; viewport: Viewport; title: string | null }; timestamp: number }
  | { type: 'view_closed'; payload: { viewId: string; fallbackActiveViewId: string | null }; timestamp: number }
  | { type: 'view_renamed'; payload: { viewId: string; title: string }; timestamp: number }
  | { type: 'view_reordered'; payload: { orderedIds: string[] }; timestamp: number }
  | { type: 'reconnect_sync'; payload: ReconnectSyncPayload; timestamp: number };

// 客户端→服务器
type WsClientMessage =
  | { type: 'canvas_edit'; payload: CanvasPayload; viewId: string }
  | { type: 'viewport_edit'; payload: ViewportPayload; viewId: string }
  | { type: 'switch_view'; viewId: string }
  | { type: 'create_view'; payload?: { title?: string } }
  | { type: 'close_view'; viewId: string }
  | { type: 'rename_view'; viewId: string; title: string }
  | { type: 'reorder_views'; orderedIds: string[] }
  | { type: 'reset_consumed' };
```

#### reconnect_sync 扩展
```typescript
interface ReconnectSyncPayload {
  views: ViewSummary[];           // 所有视图元数据
  activeViewId: string | null;    // 活动视图 ID
  canvas: CanvasPayload;          // 活动视图画布
  consumed: ConsumedPayload;      // 活动视图消费状态
  viewport: Viewport;             // 活动视图视口
  title: string | null;           // 活动视图标题
}
```

#### 优势
- 语义清晰，每种操作独立消息
- 客户端易于处理（事件驱动）
- 与现有协议自然扩展

#### 劣势
- 消息类型多（10+ 种）
- view_switched 携带完整内容，消息体较大
- 客户端需维护视图状态机

---

### 方案B：平衡优化型 — "状态同步 + 操作事件混合"（推荐）

#### 协议扩展
- **状态同步消息**：views_update（全量视图列表）、active_view_update（活动视图切换）
- **操作事件消息**：view_created/view_closed/view_renamed（增量通知）
- **内容同步消息**：canvas_update/consumed_update/viewport_update（仅活动视图，无需 viewId）

#### 核心思想
- 画布内容操作（canvas/consumed/viewport）仅针对活动视图，无需 viewId
- 视图列表变化通过 views_update 全量同步（视图数量 <50，全量同步开销可接受）
- 活动视图切换通过 active_view_update 携带完整内容（避免客户端二次请求）

#### 消息类型
```typescript
// 服务器→客户端
type WsServerMessage =
  // === 活动视图内容同步（无需 viewId，隐式针对活动视图） ===
  | { type: 'canvas_update'; payload: CanvasPayload; timestamp: number }
  | { type: 'consumed_update'; payload: ConsumedPayload; timestamp: number }
  | { type: 'viewport_update'; payload: ViewportPayload; timestamp: number }
  // === 视图列表同步 ===
  | { type: 'views_update'; payload: { views: ViewSummary[]; activeViewId: string | null }; timestamp: number }
  // === 活动视图切换（携带完整内容，客户端直接渲染） ===
  | { type: 'active_view_update'; payload: ActiveViewPayload; timestamp: number }
  // === 重连全量同步 ===
  | { type: 'reconnect_sync'; payload: ReconnectSyncPayload; timestamp: number };

interface ActiveViewPayload {
  viewId: string;
  canvas: CanvasPayload;
  consumed: ConsumedPayload;
  viewport: Viewport;
  title: string | null;
}

interface ReconnectSyncPayload {
  views: ViewSummary[];
  activeView: ActiveViewPayload | null;  // null 表示无活动视图
}

// 客户端→服务器
type WsClientMessage =
  // === 活动视图内容编辑（隐式针对活动视图） ===
  | { type: 'canvas_edit'; payload: CanvasPayload }
  | { type: 'viewport_edit'; payload: ViewportPayload }
  | { type: 'reset_consumed' }
  // === 视图操作 ===
  | { type: 'switch_view'; viewId: string }
  | { type: 'create_view'; payload?: { title?: string } }
  | { type: 'close_view'; viewId: string }
  | { type: 'rename_view'; viewId: string; title: string }
  | { type: 'reorder_views'; orderedIds: string[] };
```

#### 优势
- 消息类型精简（7 种）
- 画布内容操作无需 viewId，与现有协议兼容
- views_update 全量同步，客户端无需维护视图状态机
- active_view_update 携带完整内容，切换流畅

#### 劣势
- views_update 全量同步，视图多时消息体较大（但 <50 视图可接受）
- 活动视图切换消息体较大（含完整画布内容）

---

### 方案C：前沿创新型 — "CRDT 协同 + 操作日志"

#### 协议扩展
- 基于 CRDT（Conflict-free Replicated Data Type）实现多客户端协同
- 操作日志同步（op-based）而非状态同步
- 每个操作携带 lamport 时间戳，自动解决冲突

#### 消息类型
```typescript
type WsServerMessage =
  | { type: 'op_log'; payload: { ops: ViewOp[] }; timestamp: number }
  | { type: 'sync_state'; payload: { views: View[]; lamport: number }; timestamp: number };

type ViewOp =
  | { op: 'create_view'; viewId: string; summary: ViewSummary; lamport: number }
  | { op: 'close_view'; viewId: string; lamport: number }
  | { op: 'switch_view'; viewId: string; lamport: number }
  | { op: 'update_canvas'; viewId: string; canvas: CanvasPayload; lamport: number }
  | { op: 'update_viewport'; viewId: string; viewport: Viewport; lamport: number }
  | ...;
```

#### 优势
- 多客户端协同无冲突
- 支持离线编辑 + 在线合并
- 操作可回溯（撤销/重做）

#### 办势
- 实现复杂度极高（CRDT 算法）
- 对单用户场景过度设计
- 与现有架构完全不兼容

---

## 3. 方案对比

| 维度 | 方案A（viewId注入） | 方案B（状态+事件混合） | 方案C（CRDT） |
|------|-------------------|---------------------|--------------|
| 消息类型数 | 10+ | 7 | 2+op |
| 与现有协议兼容 | 中（需加 viewId） | 高（画布操作不变） | 低（完全重构） |
| 客户端复杂度 | 中（状态机） | 低（状态同步） | 高（CRDT） |
| 多客户端冲突 | Last Write Wins | Last Write Wins | 自动合并 |
| 实现复杂度 | 中 | 低 | 极高 |
| 适用场景 | 多客户端协同 | 单用户多客户端 | 离线协同 |

---

## 4. 多工作区路由设计

### 4.1 WebSocket 连接路由

```typescript
// WebSocket 连接 URL 携带 workspaceRoot
// ws://localhost:14514/ws?workspaceRoot=/path/to/workspace

wss.on('connection', (ws, req) => {
  const url = new URL(req.url ?? '', 'http://localhost');
  const workspaceRoot = url.searchParams.get('workspaceRoot');

  if (!workspaceRoot) {
    ws.close(4000, 'Missing workspaceRoot parameter');
    return;
  }

  // 获取或创建该工作区的 Store
  const { store, persistence } = workspaceRegistry.getOrCreate(workspaceRoot);

  // 为该连接创建绑定工作区的 WebSocket 客户端管理器
  // 传入 wsServer 引用以便显式调用广播方法
  const client = new WsClientConnection(ws, store, persistence, workspaceRoot, this);
  this.clients.add(client);

  ws.on('close', () => {
    this.clients.delete(client);
  });
});
```

### 4.2 WsServer 类接口定义

> **广播责任说明**：广播由 WsServer 在操作完成后显式调用（不同操作需不同广播组合）。WsClientConnection 不通过 Store 订阅自动广播，避免重复广播和广播时机不可控。

```typescript
// packages/server/src/ws-server.ts

/** WsServer 类接口 — 管理多工作区 WebSocket 连接 + 显式广播 */
export class WsServer {
  /** 启动 WebSocket 服务 */
  start(port: number): void;
  /** 停止服务 */
  stop(): void;

  // === 显式广播方法（由 MCP 工具 / WS 消息处理器调用） ===

  /**
   * 广播视图列表更新（views_update）给指定工作区所有客户端
   * 触发时机：createView / closeView / renameView / reorderViews / switchView 后
   */
  broadcastViewsUpdate(workspaceRoot: string): void;

  /**
   * 广播活动视图切换（active_view_update，携带完整内容）给指定工作区所有客户端
   * 触发时机：createView / switchView / closeView（活动视图切换）后
   */
  broadcastActiveViewUpdate(workspaceRoot: string): void;

  /**
   * 广播画布更新（canvas_update）给指定工作区除发送方外所有客户端
   * 触发时机：canvas_edit 后
   */
  broadcastCanvasUpdate(workspaceRoot: string, payload: CanvasPayload, excludeClient?: WsClientConnection): void;

  /**
   * 广播消费状态更新（consumed_update）给指定工作区所有客户端
   * 触发时机：CANVAS_EDIT 重置 consumed / get_input 标记已消费 后
   */
  broadcastConsumedUpdate(workspaceRoot: string, payload: ConsumedPayload): void;

  /**
   * 广播视口更新（viewport_update）给指定工作区除发送方外所有客户端
   * 触发时机：viewport_edit 后
   */
  broadcastViewportUpdate(workspaceRoot: string, payload: ViewportPayload, excludeClient?: WsClientConnection): void;

  /** 发送重连全量同步给指定客户端 */
  sendReconnectSync(client: WsClientConnection): void;
}
```

### 4.3 WsClientConnection 设计

```typescript
/** 单个 WebSocket 连接，绑定特定工作区 */
class WsClientConnection {
  constructor(
    private ws: WebSocket,
    private store: EditorStore,
    private persistence: PersistenceService,
    private workspaceRoot: string,
    private wsServer: WsServer
  ) {
    // 发送全量同步
    this.sendReconnectSync();
    // 监听消息
    this.ws.on('message', (data) => this.handleMessage(data));
    // 注意：不通过 Store 订阅自动广播，广播由 WsServer 显式调用
  }

  private handleMessage(data: Buffer): void {
    const msg = JSON.parse(data.toString()) as WsClientMessage;
    switch (msg.type) {
      case 'canvas_edit':
        this.store.updateActiveCanvas(msg.payload);
        // 显式广播给其他客户端
        this.wsServer.broadcastCanvasUpdate(this.workspaceRoot, msg.payload, this);
        // CANVAS_EDIT 重置 consumed，广播 consumed_update
        this.wsServer.broadcastConsumedUpdate(this.workspaceRoot, this.store.getActiveConsumed());
        break;
      case 'switch_view':
        this.store.switchView(msg.viewId).then(() => {
          // 显式广播 views_update + active_view_update
          this.wsServer.broadcastViewsUpdate(this.workspaceRoot);
          this.wsServer.broadcastActiveViewUpdate(this.workspaceRoot);
        });
        break;
      case 'create_view':
        this.store.createView({ source: 'user', title: msg.payload?.title ?? null });
        this.wsServer.broadcastViewsUpdate(this.workspaceRoot);
        this.wsServer.broadcastActiveViewUpdate(this.workspaceRoot);
        break;
      case 'close_view': {
        // 记录关闭前的活动视图 ID，用于判断是否需要广播 active_view_update
        const prevActiveViewId = this.store.getActiveViewId();
        this.store.closeView(msg.viewId);
        const currActiveViewId = this.store.getActiveViewId();
        this.wsServer.broadcastViewsUpdate(this.workspaceRoot);
        // 若活动视图切换（关闭的是活动视图），广播 active_view_update
        if (prevActiveViewId !== currActiveViewId) {
          this.wsServer.broadcastActiveViewUpdate(this.workspaceRoot);
        }
        break;
      }
      case 'rename_view':
        this.store.renameView(msg.viewId, msg.title);
        this.wsServer.broadcastViewsUpdate(this.workspaceRoot);
        break;
      case 'reorder_views':
        this.store.reorderViews(msg.orderedIds);
        this.wsServer.broadcastViewsUpdate(this.workspaceRoot);
        break;
      case 'viewport_edit':
        this.store.updateActiveViewport(msg.payload.viewport);
        this.wsServer.broadcastViewportUpdate(this.workspaceRoot, msg.payload, this);
        break;
      case 'reset_consumed':
        this.store.updateActiveConsumed({ consumed: false });
        this.wsServer.broadcastConsumedUpdate(this.workspaceRoot, this.store.getActiveConsumed());
        break;
    }
  }

  private sendReconnectSync(): void {
    const payload: ReconnectSyncPayload = {
      views: this.store.getViews(),
      activeView: this.store.getActiveViewId() ? {
        viewId: this.store.getActiveViewId()!,
        canvas: this.store.getActiveCanvas(),
        consumed: this.store.getActiveConsumed(),
        viewport: this.store.getActiveViewport(),
        title: this.store.getActiveTitle(),
      } : null,
    };
    this.send({ type: 'reconnect_sync', payload, timestamp: Date.now() });
  }

  private send(message: WsServerMessage): void {
    if (this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    }
  }
}
```

**广播责任总结**：
- **WsServer 显式广播**：所有视图操作（create/switch/close/rename/reorder）和画布操作（canvas_edit/viewport_edit/reset_consumed）完成后，由 WS 消息处理器或 MCP 工具显式调用 WsServer.broadcast* 方法。
- **WsClientConnection 不自动广播**：移除 Store 订阅回调中的自动广播，避免与显式广播重复。
- **MCP 工具广播**：MCP 工具（如 create_view）操作 Store 后，显式调用 WsServer.broadcastViewsUpdate + broadcastActiveViewUpdate。

---

## 5. 详细消息设计（基于方案B）

### 5.1 服务器→客户端消息

#### canvas_update（活动视图画布更新）
```typescript
{
  type: 'canvas_update',
  payload: { nodes: MermaidNode[], edges: MermaidEdge[], direction: FlowchartDirection },
  timestamp: number
}
```
**语义**：活动视图的画布内容更新。客户端收到后更新 Canvas。

#### consumed_update（活动视图消费状态更新）
```typescript
{
  type: 'consumed_update',
  payload: { consumed: boolean, lastConsumedAt: number | null, canvasSource: CanvasSource },
  timestamp: number
}
```

#### viewport_update（活动视图视口更新）
```typescript
{
  type: 'viewport_update',
  payload: { viewport: Viewport },
  timestamp: number
}
```

#### views_update（视图列表更新）
```typescript
{
  type: 'views_update',
  payload: {
    views: ViewSummary[],
    activeViewId: string | null
  },
  timestamp: number
}
```
**语义**：视图列表变化（新建/关闭/重命名/重排序）。客户端收到后更新 TabBar。
**触发时机**：createView/closeView/renameView/reorderViews 后广播。

#### active_view_update（活动视图切换）
```typescript
{
  type: 'active_view_update',
  payload: {
    viewId: string,
    canvas: CanvasPayload,
    consumed: ConsumedPayload,
    viewport: Viewport,
    title: string | null
  },
  timestamp: number
}
```
**语义**：活动视图切换，携带完整内容。客户端收到后更新 Canvas + TabBar 活动状态。
**触发时机**：switchView 完成后广播。

#### reconnect_sync（重连全量同步）
```typescript
{
  type: 'reconnect_sync',
  payload: {
    views: ViewSummary[],
    activeView: ActiveViewPayload | null
  },
  timestamp: number
}
```
**语义**：客户端连接/重连时发送全量状态。

### 5.2 客户端→服务器消息

#### canvas_edit（画布编辑）
```typescript
{
  type: 'canvas_edit',
  payload: { nodes: MermaidNode[], edges: MermaidEdge[], direction: FlowchartDirection }
}
```
**语义**：用户编辑画布，更新活动视图。

#### viewport_edit（视口编辑）
```typescript
{
  type: 'viewport_edit',
  payload: { viewport: Viewport }
}
```

#### switch_view（切换视图）
```typescript
{
  type: 'switch_view',
  viewId: string
}
```

#### create_view（新建视图）
```typescript
{
  type: 'create_view',
  payload?: { title?: string }
}
```
**语义**：用户手动新建空白视图。

#### close_view（关闭视图）
```typescript
{
  type: 'close_view',
  viewId: string
}
```

#### rename_view（重命名视图）
```typescript
{
  type: 'rename_view',
  viewId: string,
  title: string
}
```

#### reorder_views（重排序视图）
```typescript
{
  type: 'reorder_views',
  orderedIds: string[]
}
```

#### reset_consumed（重置消费状态）
```typescript
{
  type: 'reset_consumed'
}
```

---

## 6. 数据流转设计

### 6.1 AI 创建视图（create_view MCP 工具）

```
AI 调用 create_view MCP 工具
  ↓
MCP 工具获取 sessionId（按 MCP 连接）
  ↓
store.createView({ source: 'ai', sessionId, canvas, title })
  ↓
Store 订阅回调触发 → persistence.schedulePersist
  ↓
WsServer 广播给该工作区所有客户端：
  1. views_update（新视图加入列表）
  2. active_view_update（新视图成为活动视图，携带完整内容）
  ↓
客户端：
  1. views_update → TabBar 新增标签页
  2. active_view_update → Canvas 切换到新视图内容
```

### 6.2 用户切换标签页

```
用户点击 TabBar 上的 viewB
  ↓
客户端发送 switch_view 消息（viewId: viewB）
  ↓
WsServer 接收
  ↓
store.switchView(viewB)
  ↓
1. 保存当前活动视图内容到磁盘
2. 从磁盘加载 viewB 内容到内存
3. 更新 activeViewId = viewB
  ↓
WsServer 广播给该工作区所有客户端：
  1. views_update（activeViewId 变化）
  2. active_view_update（携带 viewB 完整内容）
  ↓
客户端：
  1. views_update → TabBar 更新活动状态
  2. active_view_update → Canvas 切换到 viewB 内容
```

### 6.3 用户编辑画布

```
用户在 Canvas 上拖拽节点
  ↓
客户端发送 canvas_edit 消息
  ↓
WsServer 接收
  ↓
store.updateActiveCanvas({ nodes, edges, direction })
  ↓
1. 更新 activeCanvas
2. 触发 CANVAS_EDIT 事件 → 重置 activeConsumed.consumed = false
  ↓
WsServer 广播给其他客户端（broadcastExcept）：
  1. canvas_update（活动视图画布更新）
  2. consumed_update（消费状态重置）
  ↓
其他客户端：Canvas 更新 + ConsumedBadge 更新
```

### 6.4 用户关闭标签页

```
用户点击 TabBar 上 viewC 的关闭按钮
  ↓
客户端发送 close_view 消息（viewId: viewC）
  ↓
WsServer 接收
  ↓
store.closeView(viewC)
  ↓
1. 从 views 数组移除 viewC
2. 若 viewC 是活动视图 → 切换到相邻视图
3. 从磁盘删除 viewC 内容
  ↓
WsServer 广播：
  1. views_update（视图列表更新，activeViewId 可能变化）
  2. 若活动视图切换 → active_view_update（携带新活动视图内容）
  ↓
客户端：TabBar 移除标签页 + (若活动视图切换) Canvas 更新
```

### 6.5 客户端重连

```
客户端 WebSocket 连接（携带 workspaceRoot）
  ↓
WsServer 接收连接
  ↓
workspaceRegistry.getOrCreate(workspaceRoot) → 获取该工作区 Store
  ↓
发送 reconnect_sync：
  1. views: 所有视图元数据
  2. activeView: 活动视图完整内容（或 null）
  ↓
客户端：
  1. 渲染 TabBar（所有标签页）
  2. 渲染 Canvas（活动视图内容）
```

---

## 7. 多客户端冲突处理

### 7.1 策略：Last Write Wins（与现有架构一致）

| 操作 | 冲突场景 | 处理方式 |
|------|----------|----------|
| canvas_edit | 两客户端同时编辑同一活动视图 | 后到达的覆盖先到达的 |
| switch_view | 两客户端同时切换到不同视图 | 后到达的 switch 胜出，广播 active_view_update |
| create_view | 两客户端同时新建视图 | 两个视图都创建，按时间顺序广播 |
| close_view | 两客户端同时关闭同一视图 | 后到达的发现视图已不存在，忽略 |
| rename_view | 两客户端同时重命名同一视图 | 后到达的覆盖先到达的 |

### 7.2 广播规则

| 消息类型 | 广播方式 | 理由 |
|----------|----------|------|
| canvas_update | broadcastExcept | 避免回传给编辑发起方 |
| consumed_update | broadcast | 需回传给发起方（CANVAS_EDIT 重置 consumed 后通知） |
| viewport_update | broadcastExcept | 避免回传给视口编辑发起方 |
| views_update | broadcast | 所有客户端需同步视图列表 |
| active_view_update | broadcast | 所有客户端需同步活动视图 |

---

## 8. 与现有协议的兼容性

### 8.1 移除的消息
- `create_view`（服务器→客户端）：被 `views_update` + `active_view_update` 替代
- `subscribe`（客户端→服务器）：现有 subscribe 为空操作，多视图架构下无意义，直接移除（不保留兼容）

### 8.2 保留的消息（语义不变）
- `canvas_update`、`consumed_update`、`viewport_update`：仍针对活动视图
- `canvas_edit`、`viewport_edit`、`reset_consumed`：仍针对活动视图

### 8.3 新增的消息
- `views_update`：视图列表同步
- `active_view_update`：活动视图切换
- `switch_view`、`create_view`、`close_view`、`rename_view`、`reorder_views`：客户端视图操作

### 8.4 扩展的消息
- `reconnect_sync`：从单视图扩展为多视图（views 列表 + activeView）

---

## 9. 用户决策记录

| 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|--------|-------|-------|-------|----------|----------|
| 模块C方案 | viewId注入现有消息 | 状态+事件混合 | CRDT协同 | 方案B | 消息类型精简，与现有协议兼容 |
| create_view消息处理 | 保留 | 移除，用新消息替代 | — | 移除，用新消息替代 | 被 views_update + active_view_update 替代 |
| subscribe消息处理 | 保留 | 移除 | — | 移除 | 现有 subscribe 为空操作，多视图架构下无意义 |

**决策时间**: 2026-06-20 07:20:00

---

## 10. L2 子功能划分

| 子功能 | 职责 | 优先级 |
|--------|------|--------|
| L2-1: 消息类型定义 | WsServerMessage/WsClientMessage 联合类型 | P0 |
| L2-2: WsClientConnection | 单连接管理，绑定工作区 Store | P0 |
| L2-3: 消息处理 | handleMessage 分发 + Store 操作 | P0 |
| L2-4: 广播逻辑 | views_update/active_view_update 广播 | P0 |
| L2-5: reconnect_sync | 全量视图列表 + 活动视图内容 | P0 |
| L2-6: 多工作区路由 | workspaceRoot query 参数路由 | P0（多工作区） |

---

## 11. 待用户决策

> 已在用户决策记录表（第9节）中确认，本节保留作为决策点索引。

1. **方案选择**：方案B（状态+事件混合）— 已确认
2. **create_view 消息移除**：已确认移除，由 views_update + active_view_update 替代
3. **subscribe 消息保留**：已确认移除（现有 subscribe 为空操作，多视图架构下无意义）

---

## 12. 总结检验

### 设计原则检查
- [x] **单一数据源**：Store 为唯一真相源，WebSocket 为同步通道
- [x] **逻辑清晰**：消息类型精简，语义明确
- [x] **数据畅通**：所有操作路径可追溯，无断裂
- [x] **无 fallback**：消息处理失败直接报错
- [x] **与现有协议兼容**：画布操作消息语义不变

### 架构影响
- **WsServer**：重构为 WsClientConnection 多连接管理
- **客户端 use-websocket.ts**：新增视图操作消息处理
- **多工作区**：WebSocket 连接需携带 workspaceRoot
