# 模块B：持久化与项目隔离设计

> **职责**: views.json 文件格式、工作区根目录识别、防抖写入 + 关闭 flush、懒加载机制

---

## 1. L1 设计分析

### 1.1 现有架构分析

**服务端启动链路**：
```
VSCode 插件 activate()
  ↓
vscode.workspace.workspaceFolders?.[0]?.uri.fsPath  ← 获取工作区根目录
  ↓
ServerManager(workspaceRoot)
  ↓
cp.spawn('pnpm', ['--filter', '@mermaid-editor/server', 'start'], { cwd: workspaceRoot })
  ↓
服务端进程启动，process.cwd() = workspaceRoot
```

**关键发现**：
- VSCode 插件已将工作区根目录作为 cwd 传递给服务端
- 服务端可通过 `process.cwd()` 获取工作区根目录
- 现有 `.mermaid-editor/views.json` 位于 `packages/server/.mermaid-editor/`（开发环境），生产环境应位于工作区根目录

**现有持久化**：无（store.ts 仅内存状态，views.json 为空结构）

### 1.2 设计目标

1. **物理隔离**：每个工作区独立 `.mermaid-editor/views.json`
2. **原子写入**：避免写入过程中崩溃导致文件损坏
3. **防抖写入**：高频编辑时合并写入，减少 I/O
4. **关闭 flush**：进程关闭时强制写入最新状态
5. **懒加载**：非活动视图内容仅在切换时从磁盘加载
6. **启动恢复**：插件/服务端重启后从 views.json 恢复所有视图

### 1.3 技术调研结论

| 调研项 | 结论 |
|--------|------|
| Node.js 原子写入 | 写入临时文件 + `fs.renameSync` 原子替换，避免部分写入 |
| 防抖延迟 | 500ms 平衡响应性与 I/O 压力（VSCode 自身文件保存也用类似策略） |
| 进程退出钩子 | `process.on('SIGINT'/'SIGTERM')` + `beforeExit` 确保关闭时 flush |

---

## 2. 三套设计方案

### 方案A：保守稳健型 — "单文件直接写入 + 防抖"

#### 持久化策略
- 单个 `views.json` 存储所有视图（元数据 + 内容）
- 防抖 500ms 写入
- 直接 `fs.writeFile`（非原子）
- 进程退出时强制 flush

#### 文件结构
```
{workspaceRoot}/.mermaid-editor/
  └── views.json    ← 单文件，包含所有视图
```

#### 优势
- 实现简单，单文件管理
- 与现有 views.json 结构兼容
- 序列化/反序列化直接

#### 劣势
- 非原子写入，崩溃时可能损坏
- 单文件并发写入需加锁
- 文件变大时（100+ 视图）读写性能下降

---

### 方案B：平衡优化型 — "原子写入 + 防抖 + 增量索引"（推荐）

#### 持久化策略
- 单个 `views.json` 存储所有视图（元数据 + 内容）
- **原子写入**：写入临时文件 `.views.json.tmp` → `fs.renameSync` 原子替换
- 防抖 500ms 写入
- 进程退出时强制 flush（同步写入）

#### 文件结构
```
{workspaceRoot}/.mermaid-editor/
  ├── views.json         ← 主文件（原子写入）
  └── .views.json.tmp    ← 临时文件（写入中）
```

#### 写入流程
```typescript
async function atomicWriteJson(filePath: string, data: unknown): Promise<void> {
  const tmpPath = `${filePath}.tmp`;
  const content = JSON.stringify(data, null, 2);
  await fs.promises.writeFile(tmpPath, content, 'utf-8');
  await fs.promises.rename(tmpPath, filePath);  // 原子替换
}
```

#### 防抖机制
```typescript
const DEBOUNCE_MS = 500;
let writeTimer: NodeJS.Timeout | null = null;
let pendingFlush: (() => void) | null = null;

function schedulePersist(): void {
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = setTimeout(() => {
    writeTimer = null;
    persistToDisk();  // 实际写入
  }, DEBOUNCE_MS);
}

// 进程退出时强制 flush
function flushOnExit(): void {
  if (writeTimer) {
    clearTimeout(writeTimer);
    writeTimer = null;
  }
  persistToDiskSync();  // 同步写入
}

process.on('SIGINT', flushOnExit);
process.on('SIGTERM', flushOnExit);
process.on('beforeExit', flushOnExit);
```

#### 优势
- 原子写入，崩溃安全
- 防抖减少 I/O
- 关闭 flush 保证不丢数据
- 与模块A方案B（元数据/内容分离）兼容

#### 劣势
- 实现复杂度中等
- 临时文件需清理（异常退出后可能残留）
- 单文件仍需全量读写

---

### 方案C：前沿创新型 — "分片存储 + 增量写入 + WAL"

#### 持久化策略
- 元数据索引文件 `views-index.json`（轻量，所有视图元数据）
- 每个视图内容独立文件 `views/{viewId}.json`（重量，按需读写）
- Write-Ahead Log (WAL) 保证一致性
- 增量写入：仅修改的视图内容文件更新

#### 文件结构
```
{workspaceRoot}/.mermaid-editor/
  ├── views-index.json       ← 元数据索引（所有 ViewSummary）
  ├── views/
  │   ├── {viewId1}.json     ← 视图1内容（ViewContent）
  │   ├── {viewId2}.json     ← 视图2内容
  │   └── ...
  └── .wal.log               ← Write-Ahead Log
```

#### 优势
- 增量写入，性能最优
- 单视图损坏不影响其他视图
- 懒加载天然支持（按需读取视图文件）

#### 劣势
- 实现复杂度高（WAL + 分片 + 索引同步）
- 文件数量多，管理复杂
- 与现有单文件 views.json 不兼容
- 对 <50 视图场景过度设计

---

## 3. 方案对比

| 维度 | 方案A（直接写入） | 方案B（原子+防抖） | 方案C（分片+WAL） |
|------|-----------------|------------------|-----------------|
| 崩溃安全 | 差（可能损坏） | 好（原子替换） | 优（WAL 保证） |
| 写入性能 | 中（全量写） | 中（全量写） | 优（增量写） |
| 读取性能 | 中（全量读） | 中（全量读） | 优（按需读） |
| 实现复杂度 | 低 | 中 | 高 |
| 与模块A兼容 | 高 | 高 | 中 |
| 适用视图数 | <50 | <200 | 500+ |

---

## 4. 工作区根目录识别

### 4.1 VSCode 插件场景（主场景）

```typescript
// 服务端通过 process.cwd() 获取（VSCode 插件已设置 cwd）
const workspaceRoot = process.cwd();
const viewsDir = path.join(workspaceRoot, '.mermaid-editor');
const viewsFile = path.join(viewsDir, 'views.json');
```

### 4.2 Web 编辑器场景（独立运行）

```typescript
// 通过环境变量 MERMAID_WORKSPACE_ROOT 指定（必传，无 fallback）
const workspaceRoot = process.env.MERMAID_WORKSPACE_ROOT;
if (!workspaceRoot) {
  throw new Error('Web 编辑器场景必须设置 MERMAID_WORKSPACE_ROOT 环境变量');
}
```

### 4.3 工作区根目录解析器

```typescript
// packages/server/src/workspace-resolver.ts

export interface WorkspaceResolver {
  getWorkspaceRoot(): string;
  getViewsDir(): string;
  getViewsFile(): string;
  ensureViewsDir(): Promise<void>;
}

/**
 * 创建工作区解析器
 * @param workspaceRoot 工作区根目录（必传，无 fallback）
 * @throws Error 若 workspaceRoot 为空
 */
export function createWorkspaceResolver(workspaceRoot: string): WorkspaceResolver {
  if (!workspaceRoot) {
    throw new Error('workspaceRoot 不能为空');
  }
  const viewsDir = path.join(workspaceRoot, '.mermaid-editor');
  const viewsFile = path.join(viewsDir, 'views.json');

  return {
    getWorkspaceRoot: () => workspaceRoot,
    getViewsDir: () => viewsDir,
    getViewsFile: () => viewsFile,
    ensureViewsDir: async () => {
      await fs.promises.mkdir(viewsDir, { recursive: true });
    },
  };
}
```

**注意**：`createWorkspaceResolver` 必须传入 `workspaceRoot` 参数，不使用 `process.cwd()` 作为 fallback。调用方（WorkspaceRegistry）负责解析 workspaceRoot。

---

## 5. 持久化服务设计（基于方案B）

### 5.1 持久化服务接口

```typescript
// packages/server/src/persistence.ts

export interface PersistenceService {
  /** 从磁盘加载所有视图（启动时调用） */
  loadAll(): Promise<{
    views: View[];
    activeViewId: string | null;
  }>;
  /** 持久化所有视图到磁盘（防抖，由 Store 订阅回调触发） */
  schedulePersist(state: {
    views: ViewSummary[];
    activeViewId: string | null;
    activeContent: ViewContent;
  }): void;
  /** 强制同步写入（进程退出时，原子同步写入） */
  flushSync(state: {
    views: ViewSummary[];
    activeViewId: string | null;
    activeContent: ViewContent;
  }): void;
  /** 加载指定视图内容（懒加载，切换时调用） */
  loadViewContent(viewId: string): Promise<ViewContent | null>;
  /** 更新指定视图内容到磁盘（切换视图时保存旧活动视图内容） */
  updateViewContent(viewId: string, content: ViewContent): Promise<void>;
  /** 删除指定视图内容（关闭视图时调用） */
  deleteViewContent(viewId: string): Promise<void>;
  /** 销毁（清理定时器、退出钩子、残留临时文件） */
  dispose(): void;
}
```

**flushSync 原子同步写入实现**：
```typescript
function flushSync(state: PersistState): void {
  const content = JSON.stringify(serializeState(state), null, 2);
  const tmpPath = `${viewsFile}.tmp`;
  try {
    fs.writeFileSync(tmpPath, content, 'utf-8');
    fs.renameSync(tmpPath, viewsFile);  // 原子替换（同步）
  } catch (err) {
    // 清理残留临时文件
    try { fs.unlinkSync(tmpPath); } catch {}
    throw err;
  }
}
```

**临时文件清理机制**：
- 启动时：检查并删除残留的 `.views.json.tmp` 文件（异常退出后可能残留）
- 每次原子写入后：临时文件已被 rename 消费，无需额外清理
- flushSync 失败时：catch 块中清理临时文件

### 5.2 持久化文件格式（views.json）

```json
{
  "version": 1,
  "activeViewId": "view-uuid-xxx",
  "views": [
    {
      "id": "view-uuid-xxx",
      "title": "用户流程图",
      "createdAt": 1718860000000,
      "updatedAt": 1718860005000,
      "sessionId": "session-uuid-yyy",
      "source": "ai",
      "canvas": {
        "nodes": [...],
        "edges": [...],
        "direction": "TD"
      },
      "consumed": {
        "consumed": true,
        "canvasSource": "ai",
        "lastConsumedAt": 1718860005000
      },
      "viewport": { "x": 0, "y": 0, "zoom": 1 }
    }
  ]
}
```

**说明**：
- `version`: 文件格式版本号，未来升级兼容
- `activeViewId`: 当前活动视图 ID（重启后恢复）
- `views`: 所有视图完整数据（元数据 + 内容）
- 非活动视图的内容也存储在文件中（懒加载指内存层面，磁盘层面全量存储）

### 5.3 懒加载机制

```typescript
// 启动时：仅加载元数据 + 活动视图内容
async function loadOnStartup(): Promise<void> {
  const data = await persistence.loadAll();
  
  // 1. 加载所有视图元数据到内存
  store.views = data.views.map(v => ({
    id: v.id, title: v.title, createdAt: v.createdAt,
    updatedAt: v.updatedAt, sessionId: v.sessionId, source: v.source
  }));
  
  // 2. 仅加载活动视图内容到内存
  store.activeViewId = data.activeViewId;
  const activeView = data.views.find(v => v.id === data.activeViewId);
  if (activeView) {
    store.activeCanvas = activeView.canvas;
    store.activeConsumed = activeView.consumed;
    store.activeViewport = activeView.viewport;
    store.activeTitle = activeView.title;
  }
}

// 切换时：从磁盘加载目标视图内容
async function switchView(viewId: string): Promise<void> {
  // 1. 保存当前活动视图内容到磁盘
  await persistActiveViewContent();
  
  // 2. 从磁盘加载目标视图内容
  const content = await persistence.loadViewContent(viewId);
  if (!content) throw new Error(`View ${viewId} not found`);
  
  // 3. 更新内存状态
  store.activeViewId = viewId;
  store.activeCanvas = content.canvas;
  store.activeConsumed = content.consumed;
  store.activeViewport = content.viewport;
}
```

### 5.4 持久化触发时机

> **统一责任**：所有持久化由 Store 订阅回调自动触发，操作方法（createView/switchView/closeView/renameView/reorderViews/updateActiveCanvas 等）内部不显式调用 persistence。
> Store 订阅在 Store 创建时注册一次（见 6.2 节），所有状态变化自动触发 `schedulePersist`（防抖 500ms 合并多次变化）。

| 事件 | 触发方式 | 说明 |
|------|----------|------|
| 视图创建 | Store 订阅 → `schedulePersist` | 防抖 500ms |
| 视图切换 | Store 订阅 → `schedulePersist` | 防抖 500ms（切换前通过 `updateViewContent` 保存旧活动视图内容） |
| 视图关闭 | Store 订阅 → `schedulePersist` | 防抖 500ms（关闭前通过 `deleteViewContent` 删除磁盘内容） |
| 视图重命名 | Store 订阅 → `schedulePersist` | 防抖 500ms |
| 视图重排序 | Store 订阅 → `schedulePersist` | 防抖 500ms |
| 画布编辑 | Store 订阅 → `schedulePersist` | 防抖 500ms |
| 进程退出 | `flushSync` | 同步强制写入（不经过 Store 订阅） |

**特例说明**：
- `updateViewContent`（切换时保存旧活动视图内容）和 `deleteViewContent`（关闭时删除磁盘内容）是直接操作磁盘的辅助方法，由 Store 操作方法内部调用，不经过 Store 订阅。
- `schedulePersist` 由 Store 订阅触发，负责将内存状态（views 元数据 + 活动视图内容）原子写入 views.json。

---

## 6. 数据流转设计

### 6.1 启动恢复流程

```
服务端启动
  ↓
workspaceResolver.ensureViewsDir()
  ↓
persistence.loadAll()
  ↓
├── views.json 存在 → 解析 JSON，加载所有视图
│   ├── views 数组 → store.views（仅元数据）
│   ├── activeViewId → store.activeViewId
│   └── 活动视图内容 → store.activeCanvas/Consumed/Viewport/Title
│
└── views.json 不存在 → 创建默认空白视图
    ├── store.createView({ source: 'user', canvas: emptyCanvas })
    └── persistence.schedulePersist(...)
  ↓
WebSocket 客户端连接 → reconnect_sync（含 views 列表 + 活动视图内容）
```

### 6.2 持久化写入流程

> **触发源**：Store 订阅回调（在 Store 创建时注册一次）。任何 Store 状态变化（views/activeViewId/activeCanvas/activeConsumed/activeViewport/activeTitle）都会触发订阅回调。

```
Store 状态变化（如 updateActiveCanvas、createView、switchView 等）
  ↓
Store 订阅回调触发
  ↓
persistence.schedulePersist({
  views: store.views,
  activeViewId: store.activeViewId,
  activeContent: {
    canvas: store.activeCanvas,
    consumed: store.activeConsumed,
    viewport: store.activeViewport
  }
})
  ↓
防抖 500ms（合并多次变化，如 switchView 的多次 set）
  ↓
原子写入：
1. 序列化完整状态（views 元数据 + 活动视图内容合并）
2. 写入 .views.json.tmp
3. fs.renameSync(.views.json.tmp, views.json)
```

**Store 订阅注册时机**：
```typescript
// WorkspaceRegistry.getOrCreate 中
function bindPersistence(store: EditorStore, persistence: PersistenceService): () => void {
  return store.subscribe((state) => {
    persistence.schedulePersist({
      views: state.views,
      activeViewId: state.activeViewId,
      activeContent: {
        canvas: state.activeCanvas,
        consumed: state.activeConsumed,
        viewport: state.activeViewport,
      },
    });
  });
}
```

### 6.3 视图切换持久化流程

```
store.switchView(viewB)
  ↓
1. 将当前活动视图内容保存到磁盘（直接调用，不经过 Store 订阅）
   - await persistence.updateViewContent(activeViewId, {
       canvas: store.activeCanvas,
       consumed: store.activeConsumed,
       viewport: store.activeViewport
     })
2. 从磁盘加载 viewB 内容
   - const content = await persistence.loadViewContent(viewB)
3. 更新内存活动视图状态（触发 Store 订阅）
   - store.activeViewId = viewB
   - store.activeCanvas = content.canvas
   - ...
4. Store 订阅回调自动触发 persistence.schedulePersist（防抖）
   - 将 views 元数据 + 新活动视图内容原子写入 views.json
```

---

## 7. 项目隔离实现

### 7.1 物理隔离边界

```
工作区A/
  └── .mermaid-editor/
      └── views.json    ← 工作区A的视图（独立）

工作区B/
  └── .mermaid-editor/
      └── views.json    ← 工作区B的视图（独立）
```

### 7.2 隔离机制

- **VSCode 插件**：每个工作区打开时，服务端子进程的 `cwd` = 工作区根目录
- **服务端**：通过 `process.cwd()` 定位 `.mermaid-editor/views.json`
- **Web 编辑器**：通过 `MERMAID_WORKSPACE_ROOT` 环境变量指定

### 7.3 多工作区场景

**场景**：用户在 VSCode 中打开多个工作区（Multi-root Workspace）

**当前架构限制**：VSCode 插件仅取 `workspaceFolders[0]` 作为工作区根目录。

**建议**：
- MVP 阶段：仅支持单工作区（`workspaceFolders[0]`）
- 未来扩展：每个工作区独立服务端实例，或服务端支持多工作区路由

---

## 8. L2 子功能划分

| 子功能 | 职责 | 优先级 |
|--------|------|--------|
| L2-1: WorkspaceResolver | 工作区根目录识别、views.json 路径解析 | P0 |
| L2-2: PersistenceService | 原子写入、防抖、关闭 flush、懒加载 | P0 |
| L2-3: 启动恢复 | 读取 views.json、加载元数据 + 活动视图内容 | P0 |
| L2-4: 持久化订阅 | Store 订阅回调 → schedulePersist | P0 |
| L2-5: 进程退出钩子 | SIGINT/SIGTERM/beforeExit → flushSync | P0 |

---

## 9. 用户决策记录

| 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|--------|-------|-------|-------|----------|----------|
| 模块B方案 | 直接写入 | 原子+防抖 | 分片+WAL | 方案B | 崩溃安全，与模块A兼容 |
| 防抖延迟 | 500ms | 1000ms | 200ms | 500ms | 平衡响应性与I/O |
| Web编辑器工作区 | 环境变量 | 命令行参数 | MVP仅VSCode | 环境变量 | 灵活，MERMAID_WORKSPACE_ROOT |
| 多工作区支持 | MVP单工作区 | 立即多工作区 | — | 立即多工作区 | 满足Multi-root场景 |

**决策时间**: 2026-06-20 07:10:00

---

## 10. 多工作区支持设计（用户确认"立即支持多工作区"）

### 10.1 架构挑战

现有架构为**单服务端 + 单 Store**，多工作区支持需解决：
1. 服务端如何区分不同工作区的请求？
2. Store 如何支持多工作区隔离？
3. WebSocket 如何路由到正确工作区？

### 10.2 多工作区架构方案

**采用：单服务端 + 多工作区 Store 注册表**

```typescript
// packages/server/src/workspace-registry.ts

/** 工作区 Store 注册表 — 每个工作区独立 Store 实例 */
export class WorkspaceRegistry {
  private stores = new Map<string, EditorStore>();
  private persistenceServices = new Map<string, PersistenceService>();

  /** 获取或创建工作区 Store */
  getOrCreate(workspaceRoot: string): {
    store: EditorStore;
    persistence: PersistenceService;
  } {
    let store = this.stores.get(workspaceRoot);
    if (!store) {
      const resolver = createWorkspaceResolver(workspaceRoot);
      const persistence = createPersistenceService(resolver);
      store = createEditorStore(persistence);
      this.stores.set(workspaceRoot, store);
      this.persistenceServices.set(workspaceRoot, persistence);
      // 启动时加载该工作区的持久化数据
      persistence.loadOnStartup(store);
    }
    return { store, persistence };
  }

  /** 获取所有活跃工作区 */
  getActiveWorkspaces(): string[] {
    return Array.from(this.stores.keys());
  }

  /** 销毁工作区（持久化 + 清理） */
  async dispose(workspaceRoot: string): Promise<void> {
    const persistence = this.persistenceServices.get(workspaceRoot);
    if (persistence) {
      persistence.flushSync(/* ... */);
      persistence.dispose();
    }
    this.stores.delete(workspaceRoot);
    this.persistenceServices.delete(workspaceRoot);
  }
}
```

### 10.3 请求路由策略

#### HTTP 请求（MCP 工具调用）
```typescript
// MCP 工具调用时，通过 header 携带 workspace-root
app.post('/mcp', async (req, res) => {
  const workspaceRoot = req.headers['x-workspace-root'] as string;
  const { store, persistence } = workspaceRegistry.getOrCreate(workspaceRoot);
  // 工具调用使用对应工作区的 store
});
```

#### WebSocket 连接
```typescript
// WebSocket 连接时，通过 URL query 携带 workspaceRoot
wss.on('connection', (ws, req) => {
  const url = new URL(req.url ?? '', 'http://localhost');
  const workspaceRoot = url.searchParams.get('workspaceRoot');
  if (!workspaceRoot) {
    ws.close(4000, 'Missing workspaceRoot');
    return;
  }
  const { store } = workspaceRegistry.getOrCreate(workspaceRoot);
  // 为该连接绑定对应工作区的 store
});
```

### 10.4 VSCode 插件适配

```typescript
// packages/vscode-extension/src/extension.ts

export function activate(context: vscode.ExtensionContext): void {
  // 支持多工作区：每个 workspaceFolder 独立管理
  const folders = vscode.workspace.workspaceFolders ?? [];

  if (folders.length === 0) {
    vscode.window.showErrorMessage('Mermaid 编辑器需要在工作区中运行');
    return;
  }

  // MVP：所有工作区共享一个服务端进程，通过 workspaceRoot 路由
  // 服务端进程的 cwd 设为第一个工作区（兼容性），但通过 header/query 传递实际 workspaceRoot
  serverManager = new ServerManager(folders[0].uri.fsPath);
  context.subscriptions.push(serverManager);

  panelManager = new PanelManager(context);

  // 打开面板时，传入当前活动工作区
  const openPanelCommand = vscode.commands.registerCommand(
    'mermaid-editor.openPanel',
    async (folderIndex?: number) => {
      await serverManager.ensureRunning();
      const targetFolder = folderIndex !== undefined
        ? folders[folderIndex]
        : vscode.workspace.workspaceFolders?.find(
            f => f.uri === vscode.workspace.workspaceFolders?.[0]?.uri
          ) ?? folders[0];
      panelManager.openPanel(targetFolder.uri.fsPath);
    }
  );
}
```

### 10.5 Web 编辑器适配

```typescript
// Web 编辑器通过环境变量 VITE_MERMAID_WORKSPACE_ROOT 指定工作区（必传，无 fallback）
// WebSocket 连接时携带 workspaceRoot query 参数
const workspaceRoot = import.meta.env.VITE_MERMAID_WORKSPACE_ROOT;
if (!workspaceRoot) {
  throw new Error('VITE_MERMAID_WORKSPACE_ROOT 环境变量未设置');
}
const wsUrl = `ws://localhost:14514/ws?workspaceRoot=${encodeURIComponent(workspaceRoot)}`;
```

### 10.6 多工作区数据隔离

```
工作区A (~/projects/project-a/)
  └── .mermaid-editor/
      └── views.json    ← 工作区A的视图（Store 实例 A）

工作区B (~/projects/project-b/)
  └── .mermaid-editor/
      └── views.json    ← 工作区B的视图（Store 实例 B）

服务端进程（单实例）
  └── WorkspaceRegistry
      ├── Map<"/path/to/A", StoreA>
      └── Map<"/path/to/B", StoreB>
```

### 10.7 多工作区对模块A Store 的影响

模块A的 EditorStore 设计**无需修改**，因为：
- 每个工作区有独立的 EditorStore 实例
- Store 内部仍是单工作区的 views 数组
- 多工作区隔离在 WorkspaceRegistry 层实现

**关键变更**：Store 工厂函数化
```typescript
// 从单例改为工厂
export function createEditorStore(persistence: PersistenceService): EditorStore {
  return create<EditorStore>((set, get, store) => ({
    // ... 与模块A设计一致，但每个实例独立
  }));
}

// 移除单例导出
// export const useEditorStore = create<EditorStore>(...)  ← 删除
```

---

## 11. 更新后的 L2 子功能划分

| 子功能 | 职责 | 优先级 |
|--------|------|--------|
| L2-1: WorkspaceResolver | 工作区根目录识别、views.json 路径解析 | P0 |
| L2-2: PersistenceService | 原子写入、防抖500ms、关闭 flush、懒加载 | P0 |
| L2-3: 启动恢复 | 读取 views.json、加载元数据 + 活动视图内容 | P0 |
| L2-4: 持久化订阅 | Store 订阅回调 → schedulePersist | P0 |
| L2-5: 进程退出钩子 | SIGINT/SIGTERM/beforeExit → flushSync | P0 |
| L2-6: WorkspaceRegistry | 多工作区 Store 注册表、请求路由 | P0（多工作区） |
| L2-7: Store 工厂化 | createEditorStore() 工厂函数，移除单例 | P0（多工作区） |
| L2-8: HTTP/WS 路由 | workspace-root header / query 参数路由 | P0（多工作区） |

---

## 12. 总结检验

### 设计原则检查
- [x] **单一数据源**：每个工作区独立 Store + views.json，Store 为内存真相源
- [x] **逻辑清晰**：启动恢复、防抖写入、关闭 flush、多工作区路由路径明确
- [x] **数据畅通**：内存 ↔ 磁盘双向同步无断裂，多工作区隔离无串扰
- [x] **无 fallback**：文件损坏直接报错，工作区不存在直接报错
- [x] **物理隔离**：每个工作区独立 views.json + 独立 Store 实例

### 架构影响
- **模块A Store**：从单例改为工厂函数（createEditorStore）
- **模块C WebSocket**：连接时需携带 workspaceRoot，路由到对应 Store
- **模块D MCP 工具**：调用时需携带 workspaceRoot header
- **VSCode 插件**：openPanel 命令支持指定工作区
