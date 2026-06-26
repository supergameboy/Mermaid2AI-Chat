# 模块E：客户端 TabBar UI 与交互设计

> **职责**: TabBar 组件、分组展开/折叠、手动管理交互、历史回溯时间线、客户端 Store 扩展、WebSocket hook 扩展

---

## 1. L1 设计分析

### 1.1 现有客户端架构

**Web 编辑器**（[App.tsx](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/web-editor/src/App.tsx)）：
```
App
  ├── useEditorStore (客户端 Store，镜像服务端状态)
  ├── useWebSocket (WebSocket hook，消息同步)
  └── Canvas (画布组件，接收 sync* props + on* 回调)
```

**客户端 Store**（[store.ts](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/web-editor/src/store.ts)）：
- 单视图状态：nodes/edges/direction/viewport/consumed/title
- 本地操作（setNodes 等）+ 服务端同步操作（setCanvasSync 等）

**WebSocket hook**（[use-websocket.ts](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/web-editor/src/hooks/use-websocket.ts)）：
- 处理 canvas_update/consumed_update/create_view/reconnect_sync/viewport_update
- 发送 canvas_edit/reset_consumed/viewport_edit

### 1.2 设计目标

1. TabBar 组件显示所有视图（标签页列表）
2. 按 AI 会话（sessionId）分组，支持展开/折叠
3. 手动管理：新建/关闭/重命名/拖拽排序
4. 历史回溯：按时间倒序浏览
5. 客户端 Store 扩展：views 列表 + activeViewId
6. WebSocket hook 扩展：处理新消息类型
7. Canvas 仅显示活动视图内容（无需改造 Canvas 组件）
8. UI 组件共享：VSCode 插件 webview 与 Web 编辑器共享 TabBar 组件

---

## 2. 三套设计方案

### 方案A：保守稳健型 — "简单横向标签页列表"

#### UI 布局
```
┌─────────────────────────────────────────────────┐
│ [Tab1] [Tab2] [Tab3] [+]                        │ ← TabBar（横向）
├─────────────────────────────────────────────────┤
│                                                 │
│              Canvas（活动视图）                  │
│                                                 │
└─────────────────────────────────────────────────┘
```

#### 特点
- 横向标签页列表，无分组
- 每个标签页：标题 + 关闭按钮
- 新建按钮（+）
- 点击标签页切换活动视图
- 双击标签页重命名

#### 优势
- 实现简单，类似浏览器标签
- 用户熟悉度高
- 占用空间小

#### 劣势
- 无 AI 会话分组，标签页多时混乱
- 无历史回溯时间线
- 手动管理功能有限

---

### 方案B：平衡优化型 — "横向标签页 + 会话分组 + 手动管理"（推荐）

#### UI 布局
```
┌─────────────────────────────────────────────────┐
│ [Tab1] [Tab2] | ▼ AI会话A (3) | ▼ 手动 (2)  [+]│ ← TabBar（分组）
├─────────────────────────────────────────────────┤
│                                                 │
│              Canvas（活动视图）                  │
│                                                 │
└─────────────────────────────────────────────────┘
```

#### 分组规则
- **AI 会话分组**：相同 sessionId 的视图归为一组，可折叠
- **手动创建分组**：source='user' 的视图归为"手动"组
- **未分组**：sessionId=null 且 source='ai' 的视图（异常情况）

#### 标签页交互
| 操作 | 触发方式 | 说明 |
|------|----------|------|
| 切换 | 单击标签页 | 切换活动视图 |
| 重命名 | 双击标签页 | 进入编辑模式 |
| 关闭 | 点击 × 按钮 | 关闭视图（活动视图关闭则切换相邻） |
| 排序 | 拖拽标签页 | 同组内重排序 |
| 新建 | 点击 + 按钮 | 新建空白视图 |
| 分组折叠 | 点击组标题 | 展开/折叠组内标签页 |

#### 历史回溯
- 标签页按 createdAt 倒序排列（最新在左）
- 鼠标悬停显示完整信息（创建时间、来源、sessionId）

#### 优势
- AI 会话分组清晰
- 手动管理功能完整
- 历史回溯直观
- 与模块A-D 设计一致

#### 劣势
- 实现复杂度中等
- 分组折叠需额外 UI 状态管理

---

### 方案C：前沿创新型 — "双栏布局 + 时间线 + 高级管理"

#### UI 布局
```
┌─────────────────┬───────────────────────────────┐
│ 历史时间线      │ [Tab1] [Tab2] [+]            │ ← 顶部标签页
├─────────────────┼───────────────────────────────┤
│ ▼ 今天          │                               │
│   • AI输出 14:30│       Canvas（活动视图）       │
│   • 用户流程 13:│                               │
│ ▼ 昨天          │                               │
│   • AI输出 18:20│                               │
│   • AI输出 15:10│                               │
└─────────────────┴───────────────────────────────┘
```

#### 特点
- 左侧时间线（按日期分组的历史列表）
- 右侧顶部标签页（当前打开的视图）
- 时间线点击 → 切换到该视图
- 高级搜索/过滤

#### 优势
- 历史回溯能力最强
- 视觉化时间线
- 支持大量历史视图

#### 劣势
- 占用画布空间（左侧栏）
- 实现复杂度高
- 对 <50 视图场景过度设计

---

## 3. 方案对比

| 维度 | 方案A（简单列表） | 方案B（分组+管理） | 方案C（双栏+时间线） |
|------|----------------|-----------------|-------------------|
| AI会话分组 | 无 | 有 | 有 |
| 手动管理 | 基础 | 完整 | 完整 |
| 历史回溯 | 弱 | 中（悬停提示） | 强（时间线） |
| 实现复杂度 | 低 | 中 | 高 |
| 画布空间占用 | 小 | 小 | 中（左侧栏） |
| 适用视图数 | <10 | <50 | 100+ |

---

## 4. 推荐方案

**推荐方案B**，理由：
1. AI 会话分组满足"按会话分组"需求
2. 手动管理完整（新建/关闭/重命名/排序）
3. 历史回溯通过悬停提示 + 倒序排列满足
4. 画布空间占用小
5. 与模块A-D 设计一致

---

## 5. 详细设计（基于方案B）

### 5.1 客户端 Store 扩展

```typescript
// packages/web-editor/src/store.ts 扩展

import type { ViewSummary, ViewSource } from '@mermaid-editor/serializer';

interface ClientEditorStore {
  // === 现有字段（活动视图内容） ===
  nodes: MermaidNode[];
  edges: MermaidEdge[];
  direction: FlowchartDirection;
  viewport: Viewport | null;
  consumed: boolean;
  lastConsumedAt: number | null;
  canvasSource: CanvasSource;
  title: string | null;

  // === 新增：视图列表 ===
  views: ViewSummary[];
  activeViewId: string | null;

  // === 现有操作（保持不变） ===
  // setNodes, setEdges, addNode, ... (本地操作)
  // setCanvasSync, setConsumedSync, ... (服务端同步)

  // === 新增：视图列表同步（服务端→客户端） ===
  setViewsSync: (views: ViewSummary[], activeViewId: string | null) => void;

  // === 新增：活动视图内容同步（switch_view 响应） ===
  setActiveViewContentSync: (payload: {
    viewId: string;
    canvas: { nodes: MermaidNode[]; edges: MermaidEdge[]; direction: FlowchartDirection };
    consumed: { consumed: boolean; lastConsumedAt: number | null; canvasSource: CanvasSource };
    viewport: Viewport;
    title: string | null;
  }) => void;

  // === 新增：视图操作（客户端→服务端，通过 WebSocket） ===
  // 这些方法仅发送 WebSocket 消息，不直接修改本地状态
  // 本地状态由服务端广播的 views_update / active_view_update 同步
}
```

### 5.2 WebSocket hook 扩展

```typescript
// packages/web-editor/src/hooks/use-websocket.ts 扩展

// 新增消息类型
type WsServerMessage =
  // === 现有（活动视图内容同步） ===
  | { type: 'canvas_update'; payload: CanvasPayload; timestamp: number }
  | { type: 'consumed_update'; payload: ConsumedPayload; timestamp: number }
  | { type: 'viewport_update'; payload: ViewportPayload; timestamp: number }
  // === 新增 ===
  | { type: 'views_update'; payload: { views: ViewSummary[]; activeViewId: string | null }; timestamp: number }
  | { type: 'active_view_update'; payload: ActiveViewPayload; timestamp: number }
  // === 扩展 ===
  | { type: 'reconnect_sync'; payload: ReconnectSyncPayload; timestamp: number };

// 移除的消息
// - create_view（被 views_update + active_view_update 替代）

interface ActiveViewPayload {
  viewId: string;
  canvas: CanvasPayload;
  consumed: ConsumedPayload;
  viewport: Viewport;
  title: string | null;
}

interface ReconnectSyncPayload {
  views: ViewSummary[];
  activeView: ActiveViewPayload | null;
}

// 新增客户端→服务端消息
type WsClientMessage =
  | { type: 'canvas_edit'; payload: CanvasPayload }
  | { type: 'viewport_edit'; payload: ViewportPayload }
  | { type: 'reset_consumed' }
  | { type: 'switch_view'; viewId: string }       // 新增
  | { type: 'create_view'; payload?: { title?: string } }  // 新增
  | { type: 'close_view'; viewId: string }        // 新增
  | { type: 'rename_view'; viewId: string; title: string } // 新增
  | { type: 'reorder_views'; orderedIds: string[] };       // 新增

// hook 返回新增方法
export function useWebSocket(url: string) {
  // ... 现有逻辑

  // 新增：发送视图操作消息
  const sendSwitchView = useCallback((viewId: string) => {
    wsRef.current?.send(JSON.stringify({ type: 'switch_view', viewId }));
  }, []);

  const sendCreateView = useCallback((title?: string) => {
    wsRef.current?.send(JSON.stringify({ type: 'create_view', payload: { title } }));
  }, []);

  const sendCloseView = useCallback((viewId: string) => {
    wsRef.current?.send(JSON.stringify({ type: 'close_view', viewId }));
  }, []);

  const sendRenameView = useCallback((viewId: string, title: string) => {
    wsRef.current?.send(JSON.stringify({ type: 'rename_view', viewId, title }));
  }, []);

  const sendReorderViews = useCallback((orderedIds: string[]) => {
    wsRef.current?.send(JSON.stringify({ type: 'reorder_views', orderedIds }));
  }, []);

  // 新增：处理服务端消息
  ws.onmessage = (event) => {
    switch (msg.type) {
      // ... 现有 case

      case 'views_update': {
        s.setViewsSync(msg.payload.views, msg.payload.activeViewId);
        break;
      }

      case 'active_view_update': {
        s.setActiveViewContentSync(msg.payload);
        break;
      }

      case 'reconnect_sync': {
        // 扩展：同步视图列表 + 活动视图内容
        s.setViewsSync(msg.payload.views, msg.payload.activeView?.viewId ?? null);
        if (msg.payload.activeView) {
          const av = msg.payload.activeView;
          s.setCanvasSync(av.canvas.nodes, av.canvas.edges, av.canvas.direction);
          s.setConsumedSync(av.consumed.consumed, av.consumed.lastConsumedAt, av.consumed.canvasSource);
          s.setTitleSync(av.title);
          s.setViewportSync(av.viewport);
        }
        break;
      }
    }
  };

  return {
    status,
    sendCanvasEdit, sendResetConsumed, sendViewportEdit,
    // 新增
    sendSwitchView, sendCreateView, sendCloseView, sendRenameView, sendReorderViews,
  };
}
```

### 5.3 TabBar 组件设计

```typescript
// packages/editor/src/components/tab-bar.tsx

import { useState, useCallback } from 'react';
import type { ViewSummary } from '@mermaid-editor/serializer';

export interface TabBarProps {
  views: ViewSummary[];
  activeViewId: string | null;
  onSwitchView: (viewId: string) => void;
  onCreateView: () => void;
  onCloseView: (viewId: string) => void;
  onRenameView: (viewId: string, title: string) => void;
  onReorderViews: (orderedIds: string[]) => void;
}

interface ViewGroup {
  key: string;           // sessionId 或 'manual' 或 'ungrouped'
  label: string;         // 显示名称
  views: ViewSummary[];  // 组内视图
  collapsed: boolean;    // 是否折叠
}

export function TabBar(props: TabBarProps) {
  const { views, activeViewId, onSwitchView, onCreateView, onCloseView, onRenameView, onReorderViews } = props;
  const [editingViewId, setEditingViewId] = useState<string | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());

  // 按 sessionId 分组
  const groups = groupViewsBySession(views);

  // 标题格式化
  const formatTitle = (view: ViewSummary): string => {
    if (view.title) return view.title;
    const date = new Date(view.createdAt);
    const timeStr = `${date.getMonth()+1}-${date.getDate()} ${date.getHours()}:${String(date.getMinutes()).padStart(2,'0')}`;
    return view.source === 'ai' ? `AI输出 ${timeStr}` : `新建视图 ${timeStr}`;
  };

  return (
    <div className="tab-bar">
      {groups.map(group => (
        <div key={group.key} className="tab-group">
          {group.key !== 'ungrouped' && (
            <div
              className="tab-group-header"
              onClick={() => toggleGroup(group.key)}
            >
              <span className="tab-group-toggle">{group.collapsed ? '▶' : '▼'}</span>
              <span className="tab-group-label">{group.label}</span>
              <span className="tab-group-count">({group.views.length})</span>
            </div>
          )}
          {!group.collapsed && group.views.map(view => (
            <TabItem
              key={view.id}
              view={view}
              isActive={view.id === activeViewId}
              isEditing={view.id === editingViewId}
              title={formatTitle(view)}
              onClick={() => onSwitchView(view.id)}
              onClose={() => onCloseView(view.id)}
              onDoubleClick={() => setEditingViewId(view.id)}
              onRename={(title) => { onRenameView(view.id, title); setEditingViewId(null); }}
              draggable
              onDragStart={(e) => handleDragStart(e, view.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => handleDrop(e, view.id)}
            />
          ))}
        </div>
      ))}
      <button className="tab-new" onClick={onCreateView} title="新建视图">+</button>
    </div>
  );
}

function groupViewsBySession(views: ViewSummary[]): ViewGroup[] {
  const groupMap = new Map<string, ViewSummary[]>();

  for (const view of views) {
    let key: string;
    if (view.source === 'user') {
      key = 'manual';
    } else if (view.sessionId) {
      key = view.sessionId;
    } else {
      key = 'ungrouped';
    }

    if (!groupMap.has(key)) groupMap.set(key, []);
    groupMap.get(key)!.push(view);
  }

  return Array.from(groupMap.entries()).map(([key, groupViews]) => ({
    key,
    label: key === 'manual' ? '手动创建' : key === 'ungrouped' ? '' : `AI会话 ${key.slice(0, 8)}`,
    views: groupViews.sort((a, b) => b.createdAt - a.createdAt),  // 倒序
    collapsed: false,
  }));
}
```

### 5.4 App.tsx 集成

```typescript
// packages/web-editor/src/App.tsx 改造

export default function App() {
  const store = useEditorStore();
  const {
    status, sendCanvasEdit, sendResetConsumed, sendViewportEdit,
    sendSwitchView, sendCreateView, sendCloseView, sendRenameView, sendReorderViews,
  } = useWebSocket();

  return (
    <div className="app-container">
      <TabBar
        views={store.views}
        activeViewId={store.activeViewId}
        onSwitchView={sendSwitchView}
        onCreateView={() => sendCreateView()}
        onCloseView={sendCloseView}
        onRenameView={sendRenameView}
        onReorderViews={sendReorderViews}
      />
      <Canvas
        syncNodes={store.nodes}
        syncEdges={store.edges}
        syncDirection={store.direction}
        syncViewport={store.viewport}
        consumed={store.consumed}
        canvasSource={store.canvasSource}
        lastConsumedAt={store.lastConsumedAt}
        connectionStatus={status as ConnectionStatusType}
        onCanvasEdit={handleCanvasEdit}
        onDirectionChange={handleDirectionChange}
        onResetConsumed={handleResetConsumed}
        onViewportChange={handleViewportChange}
      />
    </div>
  );
}
```

### 5.5 UI 组件共享

**共享位置**：`packages/editor/src/components/tab-bar.tsx`

**共享方式**：
- Web 编辑器（packages/web-editor）通过 `@mermaid-editor/editor` 引入
- VSCode 插件 webview（packages/vscode-extension/webview）通过 `@mermaid-editor/editor` 引入

**导出**：
```typescript
// packages/editor/src/index.ts
export { TabBar } from './components/tab-bar.js';
export type { TabBarProps } from './components/tab-bar.js';
```

---

## 6. 用户交互设计

### 6.1 标签页状态

| 状态 | 视觉表现 | 说明 |
|------|----------|------|
| 活动标签页 | 高亮背景 + 底部边框 | 当前显示的视图 |
| 非活动标签页 | 默认背景 | 可点击切换 |
| 悬停标签页 | 浅色背景 + 工具提示 | 显示完整信息 |
| 编辑中标签页 | 输入框 | 双击进入重命名 |
| 拖拽中标签页 | 半透明 | 拖拽排序 |

### 6.2 交互流程

#### 切换标签页
```
用户单击 viewB 标签页
  ↓
TabBar 调用 onSwitchView(viewB)
  ↓
App 调用 sendSwitchView(viewB)
  ↓
WebSocket 发送 switch_view 消息
  ↓
服务端处理 → 广播 active_view_update
  ↓
客户端收到 active_view_update → setActiveViewContentSync
  ↓
Canvas 更新为 viewB 内容
```

#### 新建标签页
```
用户点击 + 按钮
  ↓
TabBar 调用 onCreateView()
  ↓
App 调用 sendCreateView()
  ↓
WebSocket 发送 create_view 消息
  ↓
服务端处理 → 广播 views_update + active_view_update
  ↓
客户端收到 → TabBar 新增标签页 + Canvas 切换
```

#### 关闭标签页
```
用户点击 viewC 的 × 按钮
  ↓
TabBar 调用 onCloseView(viewC)
  ↓
App 调用 sendCloseView(viewC)
  ↓
WebSocket 发送 close_view 消息
  ↓
服务端处理 → 广播 views_update (+ active_view_update 若活动视图切换)
  ↓
客户端收到 → TabBar 移除标签页 (+ Canvas 更新若活动视图切换)
```

#### 重命名标签页
```
用户双击 viewA 标签页
  ↓
TabBar 进入编辑模式（显示输入框）
  ↓
用户输入新标题 + 按回车
  ↓
TabBar 调用 onRenameView(viewA, newTitle)
  ↓
App 调用 sendRenameView(viewA, newTitle)
  ↓
WebSocket 发送 rename_view 消息
  ↓
服务端处理 → 广播 views_update
  ↓
客户端收到 → TabBar 更新标题
```

#### 拖拽排序
```
用户拖拽 viewA 到 viewB 位置
  ↓
TabBar 计算新顺序 [viewB, viewA, viewC, ...]
  ↓
TabBar 调用 onReorderViews([viewB, viewA, viewC, ...])
  ↓
App 调用 sendReorderViews([viewB, viewA, viewC, ...])
  ↓
WebSocket 发送 reorder_views 消息
  ↓
服务端处理 → 广播 views_update
  ↓
客户端收到 → TabBar 更新顺序
```

---

## 7. 历史回溯设计

### 7.1 标签页排列
- 同组内按 `createdAt` 倒序排列（最新在左）
- 组间按组内最新视图时间排列

### 7.2 悬停提示
```
┌─────────────────────────┐
│ AI输出 6-20 14:30       │ ← 标签页标题
└─────────────────────────┘
         ↓ 悬停
┌─────────────────────────────┐
│ 标题: AI输出 6-20 14:30     │
│ 创建: 2026-06-20 14:30:25   │
│ 更新: 2026-06-20 14:35:10   │
│ 来源: AI                    │
│ 会话: session_abc12345      │
└─────────────────────────────┘
```

### 7.3 分组折叠
- AI 会话组默认展开（最新会话）
- 历史 AI 会话组默认折叠
- 手动创建组始终展开

---

## 8. 多工作区适配

### 8.1 WebSocket 连接 URL
```typescript
// Web 编辑器（必传，无 fallback）
const workspaceRoot = import.meta.env.VITE_MERMAID_WORKSPACE_ROOT;
if (!workspaceRoot) {
  throw new Error('VITE_MERMAID_WORKSPACE_ROOT 环境变量未设置');
}
const wsUrl = `ws://localhost:14514/ws?workspaceRoot=${encodeURIComponent(workspaceRoot)}`;

// VSCode 插件 webview（通过面板上下文获取对应工作区，支持多工作区）
const workspaceRoot = panelContext.workspaceRoot;  // 由 PanelManager 在创建 webview 时注入
const wsUrl = `ws://localhost:14514/ws?workspaceRoot=${encodeURIComponent(workspaceRoot)}`;
```

### 8.2 多工作区 UI
- MVP 阶段：每个 webview 面板对应一个工作区
- 用户可在 VSCode 中为不同工作区打开不同面板

---

## 9. L2 子功能划分

| 子功能 | 职责 | 优先级 |
|--------|------|--------|
| L2-1: 客户端 Store 扩展 | views/activeViewId + 同步方法 | P0 |
| L2-2: WebSocket hook 扩展 | 新消息处理 + 视图操作发送方法 | P0 |
| L2-3: TabBar 组件 | 标签页列表 + 分组 + 交互 | P0 |
| L2-4: TabItem 组件 | 单标签页（标题/关闭/重命名/拖拽） | P0 |
| L2-5: 分组逻辑 | groupViewsBySession + 折叠状态 | P0 |
| L2-6: 标题格式化 | formatViewTitle（AI输出+时间） | P1 |
| L2-7: 悬停提示 | 完整视图信息 tooltip | P1 |
| L2-8: App.tsx 集成 | TabBar + Canvas 布局 | P0 |
| L2-9: 组件共享导出 | editor 包 index.ts 导出 TabBar | P0 |

---

## 10. 用户决策记录

| 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|--------|-------|-------|-------|----------|----------|
| 模块E方案 | 简单列表 | 分组+管理 | 双栏+时间线 | 方案B | 与模块A-D一致，AI会话分组清晰 |
| 分组折叠 | 历史默认折叠 | 全部展开 | — | 历史默认折叠 | 减少视觉干扰 |
| 关闭确认 | 直接关闭 | 弹出确认框 | — | 弹出确认框 | 避免误操作 |
| 拖拽范围 | 仅同组内 | 跨组拖拽 | — | 仅同组内 | 逻辑简单，不改变分组 |

**决策时间**: 2026-06-20 07:40:00

### 10.1 关闭确认框设计

```typescript
// 关闭标签页时弹出确认框
const handleCloseView = (viewId: string) => {
  const view = views.find(v => v.id === viewId);
  const title = formatTitle(view);
  if (window.confirm(`确定关闭标签页「${title}」？关闭后无法恢复。`)) {
    sendCloseView(viewId);
  }
};
```

### 10.2 历史会话折叠逻辑

```typescript
// 判断是否为历史会话（非最新会话）
function isHistoricalSession(sessionId: string, views: ViewSummary[]): boolean {
  const sessionViews = views.filter(v => v.sessionId === sessionId);
  if (sessionViews.length === 0) return true;

  // 获取所有 AI 会话，按最新视图时间排序
  const aiSessions = new Map<string, number>();
  for (const v of views) {
    if (v.sessionId && v.source === 'ai') {
      const existing = aiSessions.get(v.sessionId) ?? 0;
      aiSessions.set(v.sessionId, Math.max(existing, v.createdAt));
    }
  }

  // 最新的会话 ID
  const latestSession = Array.from(aiSessions.entries())
    .sort(([, a], [, b]) => b - a)[0]?.[0];

  return sessionId !== latestSession;
}

// 初始折叠状态
const initialCollapsed = new Set<string>();
for (const [sessionId] of aiSessions) {
  if (isHistoricalSession(sessionId, views)) {
    initialCollapsed.add(sessionId);
  }
}
```

---

## 11. 更新后的 L2 子功能划分

| 子功能 | 职责 | 优先级 |
|--------|------|--------|
| L2-1: 客户端 Store 扩展 | views/activeViewId + 同步方法 | P0 |
| L2-2: WebSocket hook 扩展 | 新消息处理 + 视图操作发送方法 | P0 |
| L2-3: TabBar 组件 | 标签页列表 + 分组 + 交互 | P0 |
| L2-4: TabItem 组件 | 单标签页（标题/关闭/重命名/拖拽） | P0 |
| L2-5: 分组逻辑 | groupViewsBySession + 历史会话折叠 | P0 |
| L2-6: 关闭确认框 | window.confirm 确认 | P0 |
| L2-7: 标题格式化 | formatViewTitle（AI输出+时间） | P1 |
| L2-8: 悬停提示 | 完整视图信息 tooltip | P1 |
| L2-9: App.tsx 集成 | TabBar + Canvas 布局 | P0 |
| L2-10: 组件共享导出 | editor 包 index.ts 导出 TabBar | P0 |

---

## 12. 总结检验

### 设计原则检查
- [x] **单一数据源**：客户端 Store 为服务端镜像，TabBar 仅渲染
- [x] **逻辑清晰**：视图操作通过 WebSocket 发送，状态由服务端广播同步
- [x] **数据畅通**：用户操作 → WebSocket → 服务端 → 广播 → 客户端更新
- [x] **无 fallback**：WebSocket 断开时显示断连状态，不本地猜测
- [x] **组件共享**：TabBar 在 editor 包，Web 编辑器与 VSCode 插件共享
- [x] **防误操作**：关闭确认框避免误关标签页

### 视图数量限制设计

为防止视图无限增长导致内存和 UI 性能问题，设计如下限制策略：

| 限制项 | 值 | 说明 |
|--------|-----|------|
| 最大视图数 | 100 | 超过时提示用户关闭旧视图 |
| 历史会话折叠 | 默认折叠非最新会话 | 减少 TabBar 视觉干扰 |
| 内存占用 | 仅活动视图内容在内存 | 非活动视图仅元数据（<1KB/视图） |

**超限处理**：
- 服务端 `createView` 时检查 `views.length >= 100`，返回错误提示
- 客户端 TabBar 显示视图计数（如 "45/100"），接近上限时高亮提示
- 不自动关闭旧视图（用户主导），仅提示

```typescript
// 服务端 createView 检查
const MAX_VIEWS = 100;
if (store.getViews().length >= MAX_VIEWS) {
  return {
    success: false,
    message: `已达到最大视图数限制（${MAX_VIEWS}），请先关闭旧视图`,
  };
}
```