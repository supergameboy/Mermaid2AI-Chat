# 模块A：数据模型与 Store 设计

> **职责**: View/ViewSummary 类型定义、EditorStore 扩展（views 数组、activeViewId、会话分组）、内存/磁盘两层状态管理

---

## 1. L1 设计分析

### 1.1 当前架构分析

**当前单视图 Store**（[store.ts](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/server/src/store.ts)）：
```typescript
interface EditorStore extends CanvasState, ConsumedState {
  title: string | null;
  viewport: Viewport;
  // 单视图：nodes/edges/direction/consumed/canvasSource 直接在 Store 顶层
}
```

**问题**：单视图架构下，AI 每次 create_view 覆盖当前画布，无法保留历史。

### 1.2 设计目标

1. 支持多视图（标签页）共存
2. 活动视图切换时，画布状态完整保存/恢复
3. 内存占用可控（非活动视图不占内存）
4. 支持 AI 会话分组（sessionId）
5. 支持手动管理（新建/关闭/重命名/排序）
6. 与现有 CanvasState/ConsumedState 类型兼容

### 1.3 技术调研结论

| 调研项 | 结论 | 来源 |
|--------|------|------|
| Zustand 数组 vs Map | 视图数 <50 时数组足够，序列化方便；>100 时 Map 更优 | [State Optimization Mastery](https://shapkarin.me/articles/state-optimization-guide/) |
| 懒加载模式 | 按需渲染 + LRU 缓存，数据与视图分离 | [Tab页切换优化](https://ask.csdn.net/questions/8834886) |
| 不可变性能陷阱 | 避免 selector 创建新对象，使用 `Object.freeze` 常量 | [Immutable performance killers](https://alexanderdanilov.dev/en/articles/immutable-performance-zustand-redux-react) |

**决策**：视图数量预期 <50（单项目内），采用数组结构；活动视图内容在内存，非活动视图内容在磁盘。

---

## 2. 三套设计方案

### 方案A：保守稳健型 — "完整快照数组 + 全内存"

#### 数据模型
```typescript
interface View {
  id: string;
  title: string | null;
  createdAt: number;
  updatedAt: number;
  sessionId: string | null;      // AI 会话分组
  source: 'ai' | 'user';          // 来源
  // 完整画布状态（每个视图独立保存）
  canvas: CanvasState;            // nodes/edges/direction
  consumed: ConsumedState;        // consumed/canvasSource/lastConsumedAt
  viewport: Viewport;
}

interface EditorStore extends View {
  views: View[];                  // 所有视图完整快照
  activeViewId: string | null;
}
```

#### 特点
- 所有视图完整状态在内存
- 切换无延迟（直接从内存读取）
- 实现简单，与现有 Store 模型自然扩展
- 内存占用 = 视图数 × 单视图大小

#### 优势
- 架构清晰，回滚简单
- 切换流畅，无 I/O 延迟
- 与现有 CanvasState 类型完全兼容

#### 劣势
- 50 个视图 × 每视图 100 节点 ≈ 5000 节点在内存
- 持久化需全量写入 views.json
- 无懒加载，启动时全量加载

---

### 方案B：平衡优化型 — "元数据/内容分离 + 活动视图内存"（推荐）

#### 数据模型
```typescript
/** 视图元数据（轻量，所有视图都在内存） */
interface ViewSummary {
  id: string;
  title: string | null;
  createdAt: number;
  updatedAt: number;
  sessionId: string | null;      // AI 会话分组
  source: 'ai' | 'user';          // 来源
}

/** 视图内容（重量，仅活动视图在内存） */
interface ViewContent {
  canvas: CanvasState;            // nodes/edges/direction
  consumed: ConsumedState;        // consumed/canvasSource/lastConsumedAt
  viewport: Viewport;
}

/** 完整视图（元数据 + 内容） */
interface View extends ViewSummary, ViewContent {}

interface EditorStore {
  // 视图列表（仅元数据，所有视图）
  views: ViewSummary[];
  // 活动视图 ID
  activeViewId: string | null;
  // 活动视图内容（仅活动视图在内存，非活动视图在磁盘）
  activeCanvas: CanvasState;
  activeConsumed: ConsumedState;
  activeViewport: Viewport;
  activeTitle: string | null;
  // 操作方法
  createView: (params) => string;
  switchView: (viewId: string) => Promise<void>;
  closeView: (viewId: string) => void;
  renameView: (viewId: string, title: string) => void;
  reorderViews: (viewIds: string[]) => void;
  updateActiveCanvas: (canvas: Partial<CanvasState>) => void;
  // ...
}
```

#### 内存/磁盘两层状态
```
内存（Store）:
  views: ViewSummary[]           ← 所有视图元数据（轻量）
  activeViewId: string           ← 当前活动视图 ID
  activeCanvas/Consumed/Viewport ← 仅活动视图内容（重量）

磁盘（views.json）:
  {
    version: 1,
    activeViewId: "view_xxx",
    views: [
      { id, title, createdAt, ..., content: { canvas, consumed, viewport } },
      ...
    ]
  }
```

#### 切换流程
```
用户切换到 viewB:
1. 保存当前活动视图内容到磁盘（activeCanvas → views[activeViewId].content）
2. 从磁盘加载 viewB 内容到内存（views[viewB].content → activeCanvas）
3. 更新 activeViewId = viewB
4. 广播 switch_view 消息
```

#### 特点
- 元数据全内存（标签页列表秒开）
- 内容按需加载（仅活动视图在内存）
- 内存占用 = 元数据 × N + 内容 × 1
- 切换有磁盘 I/O 延迟（<10ms，可接受）

#### 优势
- 内存占用低，支持 100+ 历史视图
- 标签页列表渲染快（仅元数据）
- 与方案B总体设计一致

#### 劣势
- 切换有轻微延迟（磁盘读取）
- 实现复杂度中等（需管理内存/磁盘同步）
- 并发写入需处理（防抖机制）

---

### 方案C：前沿创新型 — "Map 结构 + LRU 缓存 + 选择性加载"

#### 数据模型
```typescript
interface View {
  id: string;
  title: string | null;
  createdAt: number;
  updatedAt: number;
  sessionId: string | null;
  source: 'ai' | 'user';
  content?: ViewContent;          // 可选：在内存时有值，在磁盘时为 undefined
}

interface EditorStore {
  views: Map<string, View>;       // Map 结构，O(1) 查找
  activeViewId: string | null;
  lruCache: string[];             // LRU 缓存队列（最近访问的 N 个视图 ID）
  maxCacheSize: number;           // 最大缓存数（默认 5）
  // 操作方法
  getView: (viewId: string) => Promise<View>;
  evictView: (viewId: string) => void;  // 从内存淘汰到磁盘
  // ...
}
```

#### LRU 缓存策略
```
切换到 viewC:
1. 检查 viewC 是否在 LRU 缓存中
   - 是：直接从内存读取，更新 LRU 顺序
   - 否：从磁盘加载到内存，若缓存满则淘汰最久未用的视图到磁盘
2. 更新 activeViewId = viewC
3. 更新 LRU 顺序
```

#### 特点
- Map 结构，O(1) 查找/更新/删除
- LRU 缓存，最近访问的 N 个视图在内存
- 内存占用 = 元数据 × N + 内容 × maxCacheSize
- 性能最优，但实现复杂

#### 优势
- 大量视图（500+）时性能最优
- LRU 缓存平衡内存与延迟
- Map 结构适合频繁操作

#### 劣势
- 实现复杂度高（LRU + Map + 磁盘同步）
- Map 序列化需转换（JSON.stringify 不支持 Map）
- 与现有数组式 CanvasState 不一致
- 对 <50 视图场景过度设计

---

## 3. 方案对比

| 维度 | 方案A（全内存） | 方案B（分离+懒加载） | 方案C（Map+LRU） |
|------|----------------|-------------------|----------------|
| 内存占用 | 高（N × 内容） | 低（N × 元数据 + 1 × 内容） | 中（N × 元数据 + 5 × 内容） |
| 切换延迟 | 0ms | <10ms（磁盘） | 0ms（缓存命中）/ <10ms（未命中） |
| 实现复杂度 | 低 | 中 | 高 |
| 序列化便利性 | 高（数组） | 高（数组） | 低（Map 需转换） |
| 适用视图数 | <50 | <200 | 500+ |
| 与现有架构一致性 | 高 | 高 | 低 |
| 与总体方案B匹配度 | 中 | 高 | 中 |

---

## 4. 推荐方案

**推荐方案B**，理由：
1. 与 L0 总体方案B（平衡优化型）一致
2. 内存占用低，支持 100+ 历史视图
3. 元数据/内容分离，标签页列表渲染快
4. 切换延迟 <10ms 可接受（磁盘 I/O）
5. 序列化便利（数组结构，与现有 CanvasState 一致）
6. 实现复杂度中等，可控

---

## 5. 用户决策记录

| 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|--------|-------|-------|-------|----------|----------|
| 模块A方案 | 全内存快照 | 分离+懒加载 | Map+LRU | 方案B | 与总体方案B一致，内存占用低 |
| sessionId 生成 | AI主动传递 | 服务端按MCP会话 | 时间窗口推断 | 服务端按MCP会话 | AI无感，语义明确 |
| viewId 生成 | UUID v4 | 时间戳+序号 | nanoid | UUID v4 | 全局唯一，与现有 id-generator 兼容 |

**决策时间**: 2026-06-20 06:55:00

---

## 6. 详细设计（基于方案B + 服务端 sessionId + UUID v4）

### 6.1 类型定义

```typescript
// packages/serializer/src/types.ts 扩展

/** 视图来源 */
export type ViewSource = 'ai' | 'user';

/** 视图元数据（轻量，所有视图都在内存） */
export interface ViewSummary {
  /** 视图唯一 ID（UUID v4） */
  id: string;
  /** 视图标题 */
  title: string | null;
  /** 创建时间戳 */
  createdAt: number;
  /** 最后更新时间戳 */
  updatedAt: number;
  /** AI 会话 ID（服务端按 MCP 连接生成，user 创建的视图为 null） */
  sessionId: string | null;
  /** 视图来源 */
  source: ViewSource;
}

/** 视图内容（重量，仅活动视图在内存） */
export interface ViewContent {
  /** 画布状态 */
  canvas: CanvasState;
  /** 消费状态 */
  consumed: ConsumedState;
  /** 视口 */
  viewport: Viewport;
}

/** 完整视图（元数据 + 内容，用于持久化） */
export interface View extends ViewSummary, ViewContent {}

/** 视图摘要列表（用于标签页渲染） */
export type ViewSummaryList = ViewSummary[];
```

### 6.2 Store 接口设计

```typescript
// packages/server/src/store.ts 重构

export interface EditorStore {
  // === 视图列表（仅元数据，所有视图） ===
  views: ViewSummary[];
  // === 活动视图 ID ===
  activeViewId: string | null;
  // === 活动视图内容（仅活动视图在内存） ===
  activeCanvas: CanvasState;
  activeConsumed: ConsumedState;
  activeViewport: Viewport;
  activeTitle: string | null;

  // === 视图操作 ===
  /** 创建新视图（AI 或用户触发），返回新视图 ID */
  createView: (params: {
    title?: string | null;
    source: ViewSource;
    sessionId?: string | null;
    canvas?: CanvasState;
    consumed?: ConsumedState;
    viewport?: Viewport;
  }) => string;
  /** 切换到指定视图（异步，需从磁盘加载内容） */
  switchView: (viewId: string) => Promise<void>;
  /** 关闭指定视图 */
  closeView: (viewId: string) => void;
  /** 重命名视图 */
  renameView: (viewId: string, title: string) => void;
  /** 重排序视图（手动拖拽） */
  reorderViews: (orderedIds: string[]) => void;
  /** 获取指定视图元数据 */
  getViewSummary: (viewId: string) => ViewSummary | null;

  // === 活动视图内容操作（与现有 setCanvas 等兼容） ===
  /** 更新活动视图画布（用户编辑触发） */
  updateActiveCanvas: (canvas: Partial<CanvasState>) => void;
  /** 更新活动视图消费状态 */
  updateActiveConsumed: (consumed: Partial<ConsumedState>) => void;
  /** 更新活动视图视口 */
  updateActiveViewport: (viewport: Viewport) => void;
  /** 更新活动视图标题 */
  updateActiveTitle: (title: string | null) => void;

  // === 读取方法（供 WebSocket 同步） ===
  getViews: () => ViewSummary[];
  getActiveViewId: () => string | null;
  getActiveCanvas: () => CanvasState;
  getActiveConsumed: () => ConsumedState;
  getActiveViewport: () => Viewport;
  getActiveTitle: () => string | null;

  // === 订阅 ===
  subscribe: (listener: (state: EditorStore) => void) => () => void;
}
```

### 6.3 sessionId 生成机制（服务端按 MCP 会话）

```typescript
// packages/server/src/mcp-server.ts

// 每个 MCP 连接维护一个 sessionId
const mcpSessionRegistry = new WeakMap<McpServer, string>();

export function getOrCreateSessionId(server: McpServer): string {
  let sessionId = mcpSessionRegistry.get(server);
  if (!sessionId) {
    sessionId = `session_${uuidv4()}`;
    mcpSessionRegistry.set(server, sessionId);
  }
  return sessionId;
}

// create_view 工具调用时
const sessionId = getOrCreateSessionId(server);
store.createView({ title, source: 'ai', sessionId, canvas: parseResult.canvas, ... });
```

**语义**：
- 每个 MCP 客户端连接 = 一个 sessionId
- AI 在同一对话中多次调用 create_view → 同一 sessionId → 同一分组
- AI 重新连接（新对话）→ 新 sessionId → 新分组
- 用户手动新建视图 → sessionId = null → 不分组（或归入"手动"分组）

### 6.4 内存/磁盘两层状态管理

#### 内存状态（Store）
```
EditorStore {
  views: ViewSummary[]           ← 所有视图元数据（轻量，全内存）
  activeViewId: "view_xxx"       ← 当前活动视图 ID
  activeCanvas: CanvasState      ← 仅活动视图画布（重量）
  activeConsumed: ConsumedState  ← 仅活动视图消费状态
  activeViewport: Viewport       ← 仅活动视图视口
  activeTitle: string | null     ← 仅活动视图标题
}
```

#### 磁盘状态（views.json）
```json
{
  "version": 1,
  "activeViewId": "view_xxx",
  "views": [
    {
      "id": "view_xxx",
      "title": "用户流程图",
      "createdAt": 1718860000000,
      "updatedAt": 1718860005000,
      "sessionId": "session_yyy",
      "source": "ai",
      "canvas": { "nodes": [...], "edges": [...], "direction": "TD" },
      "consumed": { "consumed": true, "canvasSource": "ai", "lastConsumedAt": 1718860005000 },
      "viewport": { "x": 0, "y": 0, "zoom": 1 }
    }
  ]
}
```

### 6.5 数据流转设计

> **持久化责任说明**：所有持久化由 Store 订阅回调自动触发（防抖 500ms 合并），操作方法内部不显式调用 persistence。详见模块B 6.2 节。
> **广播责任说明**：广播由 WsServer 在操作完成后显式调用（不同操作需不同广播组合），详见模块C。

#### 场景1：AI 创建新视图（create_view）
```
AI 调用 create_view
  ↓
MCP 工具获取 sessionId（按 MCP 连接）
  ↓
store.createView({ source: 'ai', sessionId, canvas, ... })
  ↓
1. 生成 viewId = uuidv4()
2. 创建 ViewSummary，追加到 views 数组
3. 若当前有活动视图 → 保存当前活动视图内容到磁盘（通过 persistence.updateViewContent）
4. 设置新视图为活动视图：activeViewId = viewId, activeCanvas = canvas, ...
  ↓
Store 订阅回调自动触发 persistence.schedulePersist（防抖）
  ↓
WsServer 显式广播 views_update + active_view_update
  ↓
客户端更新 TabBar + Canvas
```

#### 场景2：用户切换标签页
```
用户点击 TabBar 上的标签页 viewB
  ↓
客户端发送 switch_view 消息（viewId: viewB）
  ↓
WebSocket 服务端接收
  ↓
store.switchView(viewB)
  ↓
1. 保存当前活动视图内容到磁盘（通过 persistence.updateViewContent）
2. 从磁盘加载 viewB 内容到内存（通过 persistence.loadViewContent）
3. 更新 activeViewId = viewB
  ↓
Store 订阅回调自动触发 persistence.schedulePersist（防抖）
  ↓
WsServer 显式广播 views_update + active_view_update（携带 viewB 完整内容）
  ↓
客户端更新 TabBar 活动状态 + Canvas 内容
```

#### 场景3：用户编辑画布
```
用户在 Canvas 上拖拽节点
  ↓
客户端发送 canvas_edit 消息
  ↓
WebSocket 服务端接收
  ↓
store.updateActiveCanvas({ nodes, edges, direction })
  ↓
1. 更新 activeCanvas
2. 更新 views[activeViewId].updatedAt = Date.now()
3. 触发 CANVAS_EDIT 事件 → 重置 activeConsumed.consumed = false
  ↓
Store 订阅回调自动触发 persistence.schedulePersist（防抖）
  ↓
WsServer 显式广播 canvas_update + consumed_update（其他客户端，broadcastExcept）
```

#### 场景4：用户关闭标签页
```
用户点击 TabBar 上的关闭按钮 viewC
  ↓
客户端发送 close_view 消息（viewId: viewC）
  ↓
store.closeView(viewC)
  ↓
1. 从 views 数组移除 viewC 元数据
2. 从磁盘删除 viewC 内容（通过 persistence.deleteViewContent）
3. 若 viewC 是活动视图：
   - 若 views 数组为空 → 创建默认空白视图（source='user'），设为活动视图
   - 否则 → 切换到相邻视图（优先前一个，无则后一个），加载其内容
4. 若 viewC 不是活动视图 → 仅移除，活动视图不变
  ↓
Store 订阅回调自动触发 persistence.schedulePersist（防抖）
  ↓
WsServer 显式广播：
  - views_update（视图列表更新）
  - 若活动视图切换 → active_view_update（携带新活动视图内容）
  ↓
客户端更新 TabBar + (若活动视图切换) Canvas
```

#### 场景5：插件关闭重开（持久化恢复）
```
插件启动
  ↓
Store 初始化
  ↓
1. 读取 views.json（通过 persistence.loadAll）
2. 加载所有 ViewSummary 到 views 数组
3. 加载 activeViewId 对应的 ViewContent 到 activeCanvas 等
4. 若 views.json 不存在或为空 → 创建默认空白视图
  ↓
WebSocket 客户端连接 → 发送 reconnect_sync（含 views 列表 + 活动视图内容）
  ↓
客户端渲染 TabBar + Canvas
```

### 6.6 与现有架构的兼容性

| 现有接口 | 多视图改造 | 兼容性 |
|----------|-----------|--------|
| `store.setCanvas(state)` | 改为 `store.updateActiveCanvas(state)` | 重命名，语义更清晰 |
| `store.setConsumed(consumed)` | 改为 `store.updateActiveConsumed({ consumed })` | 重命名 |
| `store.setViewport(viewport)` | 改为 `store.updateActiveViewport(viewport)` | 重命名 |
| `store.setTitle(title)` | 改为 `store.updateActiveTitle(title)` | 重命名 |
| `store.getCanvas()` | 改为 `store.getActiveCanvas()` | 重命名 |
| `store.getConsumedState()` | 改为 `store.getActiveConsumed()` | 重命名 |
| `store.getViewport()` | 改为 `store.getActiveViewport()` | 重命名 |
| `store.getTitle()` | 改为 `store.getActiveTitle()` | 重命名 |
| `store.resetConsumed()` | 改为 `store.updateActiveConsumed({ consumed: false })` | 合并 |

**改造原则**：所有现有接口重命名为 `active` 前缀，明确语义为"操作活动视图"。新增视图级操作（createView/switchView/closeView 等）。

---

## 7. L2 子功能划分

| 子功能 | 职责 | 优先级 |
|--------|------|--------|
| L2-1: 类型定义 | ViewSummary/ViewContent/View 类型，扩展到 serializer/types.ts | P0 |
| L2-2: Store 接口定义 | EditorStore 接口重构，active 前缀命名 | P0 |
| L2-3: Store 实现 | createView/switchView/closeView 等方法实现 | P0 |
| L2-4: sessionId 注册表 | WeakMap<McpServer, string> 维护 MCP 会话 ID | P1 |
| L2-5: 内存/磁盘同步 | 活动视图内容保存/加载逻辑（依赖模块B持久化） | P0 |

---

## 8. 总结检验

### 设计原则检查
- [x] **单一数据源**：Store 为唯一真相源，views.json 为持久化镜像
- [x] **逻辑清晰**：元数据/内容分离，活动视图语义明确
- [x] **数据畅通**：所有操作路径可追溯，无断裂
- [x] **无 fallback**：切换失败直接报错，不掩盖
- [x] **与现有架构兼容**：重命名而非破坏，渐进式改造

### 待确认问题
1. 模块B（持久化）需配合实现内存/磁盘同步的底层 I/O
2. 模块C（WebSocket）需扩展协议支持视图操作消息
3. 现有测试用例需更新（store.test.ts 等）
