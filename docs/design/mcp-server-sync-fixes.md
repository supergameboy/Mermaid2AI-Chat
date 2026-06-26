# MCP 服务端同步修复设计文档

## 状态

[已执行]

> 修复 6 的初始实现采用「所有节点 position 为 (0,0)」的启发式判断来触发自动布局，经子 Agent 审查存在理论风险：用户手动布局后仍可能意外回到 (0,0)，或合法场景下全零坐标被误判为需要布局。现升级为显式 `needsLayout` 标志方案，设计文档已更新，待评审后重新实现。
>
> 实现后经图论分析子 Agent 审查发现：`migrateGraphCanvasState` 未保留 `needsLayout`，导致标志在客户端 Store 同步和服务端 `canvas_edit` 处理时被丢弃，数据流断裂。已补充保留 `needsLayout`；同时在 `graph-canvas.tsx` 的 `syncEdges` effect 中增加保护，避免布局结果边被原始 `syncEdges` 覆盖。`pnpm typecheck` 与 `pnpm test` 全量通过。

## 背景

在服务端-编辑器数据流审查与实测中，发现以下 6 类问题，需统一修复：

1. **MCP `x-workspace-root` HTTP header 无法承载中文路径**，导致含中文工作区（如 `mermaid反向编辑器`）无法通过 MCP 工具调用。
2. **`rename_view` 后 `title` 字段未同步到 web-editor** 独立维护的 `title` 状态。
3. **`views_update` + `active_view_update` 两次广播非原子**，存在瞬态 ID-内容不一致。
4. **`canvas_update` / `viewport_update` 排除发送方且无乐观更新**，发送方 UI 可能滞后。
5. **客户端 `use-websocket.ts` 使用 `as` 类型断言**，协议变更时无编译期保护。
6. **create_view 后节点全部重叠在 (0,0)**：parseMermaid 输出的图结构类型节点默认 `position: { x: 0, y: 0 }`，服务端直接保存并广播；客户端 `GraphCanvas` 收到 `syncNodes` 后仅调用 `setNodes`，从未进入统一渲染管线 `applyCanvasChange`，导致布局算法未执行。初始实现使用全零坐标启发式触发布局，但该启发式不可靠，应改为在数据模型中显式携带 `needsLayout` 标志。

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/types.ts` | 修改 | 新增 `ViewsStateUpdatePayload` / `WorkspaceRootArgs`；新增 `needsLayout` 到 `GraphCanvasState` / `CanvasSnapshot` / `GraphCanvasUpdate`；`migrateGraphCanvasState` 保留 `needsLayout` | serializer |
| `packages/serializer/src/types.test.ts` | 修改 | 补充 `needsLayout` 迁移保留/不添加 undefined 字段的单元测试 | serializer |
| `packages/serializer/src/parse-dispatcher.ts` | 修改 | 图结构类型解析结果设置 `needsLayout: true` | serializer |
| `packages/server/src/tools/workspace-root.ts` | 新增 | 统一解析 `workspaceRoot`：支持 tool args + header（含 decodeURIComponent） | server |
| `packages/server/src/tools/create-view.ts` | 修改 | schema 增加 `workspaceRoot` 参数，使用统一解析器；保留 `parseMermaid` 输出的 `needsLayout` 标志 | server |
| `packages/server/src/tools/get-input.ts` | 修改 | schema 增加 `workspaceRoot` 参数，使用统一解析器 | server |
| `packages/server/src/tools/list-views.ts` | 修改 | schema 增加 `workspaceRoot` 参数，使用统一解析器 | server |
| `packages/server/src/store.ts` | 修改 | `updateActiveCanvas` / `updateActiveCanvasState` 透传 `needsLayout` 字段；`updateActiveCanvasState` 对 `CanvasState` 联合类型使用 `isGraphCanvasState` 守卫 | server |
| `packages/server/src/ws-server.ts` | 修改 | `rename_view` 活动视图时广播 `active_view_update`；新增 `broadcastViewsStateUpdate` 原子广播 | server |
| `packages/web-editor/src/hooks/use-websocket.ts` | 修改 | 处理 `views_state_update`；乐观更新 viewport；使用类型守卫替代 `as`；`sendCanvasEdit` 透传 `snapshot.needsLayout` | web-editor |
| `packages/web-editor/src/store.ts` | 修改 | 新增 `setViewsStateSync` 原子同步方法；透传 `activeCanvas.needsLayout`；`getCanvas()` 返回 `needsLayout: false` | web-editor |
| `packages/editor/src/graph-canvas.tsx` | 修改 | 移除全零坐标启发式；改为读取 `syncCanvas.needsLayout` 触发布局；`syncEdges` effect 在需要布局时跳过以避免覆盖布局结果；`getCanvasSnapshot` 回传 `needsLayout: false` | editor |

## 调用路径

### 修复 1：workspaceRoot 解析

```
MCP tool call
  ├── arguments.workspaceRoot (可选，支持 Unicode)
  └── extra.requestInfo.headers['x-workspace-root'] (可选，ASCII/percent-encoded)
        ↓
  resolveWorkspaceRoot(args, requestInfo)
        ↓
  registry.getOrCreate(normalizedRoot)
```

### 修复 2：title 同步

```
客户端 sendRenameView
  ↓
ws-server.handleMessage('rename_view')
  ↓
store.renameView(viewId, title)  // 活动视图会同步更新 activeTitle
  ↓
broadcastViewsUpdate(workspaceRoot)
broadcastActiveViewUpdate(workspaceRoot)  // 若重命名的是活动视图，补充此广播
  ↓
web-editor setViewsSync + setActiveViewContentSync
  ↓
title 字段同步更新
```

### 修复 3：视图结构变更原子广播

```
服务端结构变更（create_view / switch_view / close_view / rename_view 活动视图）
  ↓
broadcastViewsStateUpdate(workspaceRoot)
  ↓
发送单条消息 { type: 'views_state_update', payload: { views, activeViewId, activeView } }
  ↓
web-editor setViewsStateSync(payload)
  ↓
一次性更新 views + activeViewId + activeCanvas + title 等全部字段
```

### 修复 6：create_view 后自动布局（needsLayout 显式标志）

```
Mermaid 源码（无位置信息）
  ↓
parseMermaid → GraphCanvasState { nodes: [...position(0,0)...], needsLayout: true }
  ↓
create_view 保存到 Server Store，广播 views_state_update
  ↓
web-editor store.setViewsStateSync → activeCanvas.needsLayout === true
  ↓
App 将 syncCanvas / syncNodes / syncEdges / syncDirection 传入 Canvas
  ↓
GraphCanvas useEffect: syncCanvas 变化
  ↓
读取 syncCanvas.needsLayout
  ↓
若为 true → applyCanvasChange({ nodes, edges, changeType: 'structural' })
  ↓
layoutFn 计算位置 → setNodes / setEdges
  ↓
onCanvasEdit(getCanvasSnapshot()) 返回 CanvasSnapshot { ..., needsLayout: false }
  ↓
sendCanvasEdit → WebSocket canvas_edit → Server Store 保存 needsLayout: false
  ↓
广播 canvas_update（needsLayout: false）
  ↓
所有客户端收到 canvas_update，needsLayout 为 false，不再触发二次布局
```

## 接口签名

### 新增类型（serializer）

```typescript
/** 视图状态原子更新载荷 */
export interface ViewsStateUpdatePayload {
  views: ViewSummary[];
  activeViewId: string | null;
  activeView: ActiveViewPayload | null;
}

/** MCP 工具共享的 workspaceRoot 参数 */
export interface WorkspaceRootArgs {
  /** 工作区根目录。支持 Unicode；若省略，则从 x-workspace-root header 读取 */
  workspaceRoot?: string;
}

/** 图结构画布状态 —— 增加显式布局标志 */
export interface GraphCanvasState {
  diagramType: GraphDiagramType;
  nodes: MermaidNode[];
  edges: MermaidEdge[];
  direction?: FlowchartDirection;
  metadata?: GraphMetadata;
  rawCode?: string;
  /**
   * 是否需要自动布局。
   * - true：节点位置尚未由布局算法计算（如刚从 Mermaid 代码解析而来），
   *   GraphCanvas 应在同步后执行 structural 布局。
   * - false/undefined：位置已确定，禁止覆盖。
   *
   * 注意：sequenceDiagram 虽为 GraphDiagramType，但由 SequenceCanvas 专用渲染器处理，
   * 不消费此标志；设置后无实际副作用。
   */
  needsLayout?: boolean;
}

/** 画布快照 —— 携带布局标志，GraphCanvas 通过 onCanvasEdit 回传 */
export interface CanvasSnapshot {
  nodes: MermaidNode[];
  edges: MermaidEdge[];
  direction: FlowchartDirection;
  metadata?: GraphMetadata;
  rawCode?: string;
  /**
   * 是否需要自动布局。可选字段，默认 false/undefined 表示位置已确定。
   * GraphCanvas 布局完成后应回传 needsLayout: false，防止服务端/其他客户端再次布局。
   */
  needsLayout?: boolean;
}

/** 图结构画布部分更新 —— 支持服务端更新 needsLayout */
export interface GraphCanvasUpdate {
  nodes?: MermaidNode[];
  edges?: MermaidEdge[];
  direction?: FlowchartDirection;
  metadata?: GraphMetadata;
  rawCode?: string;
  /**
   * 是否需要自动布局。仅在 payload 显式携带时更新 Store；
   * 否则保留原值，避免误清空已有标志。
   */
  needsLayout?: boolean;
}
```

### WsServerMessage 扩展

```typescript
export type WsServerMessage =
  | ... // 现有消息
  | { type: 'views_state_update'; payload: ViewsStateUpdatePayload; timestamp: number };
```

### workspaceRoot 解析器

```typescript
export interface RequestInfoLike {
  headers?: Record<string, string | string[] | undefined>;
}

export function resolveWorkspaceRoot(
  args: { workspaceRoot?: string },
  requestInfo: RequestInfoLike
): string;
```

解析逻辑：
1. 若 `args.workspaceRoot` 存在且非空，直接返回。
2. 从 `requestInfo.headers['x-workspace-root']` 读取；若值包含 `%`，尝试 `decodeURIComponent`。
3. 若仍未解析到，抛出 `Error('Missing workspaceRoot: 请在参数或 x-workspace-root header 中提供')`。

### web-editor Store 新增方法

```typescript
interface ClientEditorStore {
  /** 原子同步视图列表 + 活动视图完整内容 */
  setViewsStateSync: (payload: ViewsStateUpdatePayload) => void;
}
```

## 实现细节

### 修复 1 实现

- 三个工具 schema 统一增加 `workspaceRoot: z.string().optional()`。
- 工具处理函数中删除直接读取 header 的逻辑，改为调用 `resolveWorkspaceRoot(args, extra.requestInfo)`。
- 为保持与现有 Trae IDE 集成兼容，`x-workspace-root` header 继续作为 fallback；同时支持 URL 解码。

### 修复 2 实现

- 在 `ws-server.ts` 的 `rename_view` case 中：
  ```typescript
  const state = this.store.getState();
  const prevActiveViewId = state.getActiveViewId();
  state.renameView(msg.viewId, msg.title);
  this.wsServer.broadcastViewsUpdate(this.workspaceRoot);
  if (msg.viewId === prevActiveViewId) {
    this.wsServer.broadcastActiveViewUpdate(this.workspaceRoot);
  }
  ```

### 修复 3 实现

- 在 `serializer` 中新增 `ViewsStateUpdatePayload` 和消息类型。
- 在 `ws-server.ts` 的 `WsServer` 类中新增 `broadcastViewsStateUpdate` 方法。
- 在 `create_view` / `switch_view` / `close_view` / `rename_view`（活动视图） 后调用新的原子广播，替代原来的两次广播。
- 保留旧广播方法用于 canvas/consumed/viewport 等增量更新。
- web-editor 增加 `views_state_update` 处理分支和 `setViewsStateSync`。

### 修复 4 实现

- `sendViewportEdit` 在发送前调用 `store.getState().setViewportSync(viewport)` 做乐观更新。
- `sendCanvasEdit` 本身由 editor 在本地 state 更新后调用，已是乐观更新，无需改动；但补充注释说明此设计。

### 修复 5 实现

- `use-websocket.ts` 中 `consumed_update` / `viewport_update` 分支改为使用基于 `msg.type` 的 discriminated union 收窄：
  ```typescript
  case 'consumed_update': {
    const payload = msg.payload; // TypeScript 自动narrow为 ConsumedPayload
    s.setConsumedSync(payload.consumed, payload.lastConsumedAt, payload.canvasSource);
    break;
  }
  ```

### 修复 6 实现（create_view 后自动布局 —— needsLayout 显式标志）

#### 6.1 解析器设置 needsLayout

- 在 `packages/serializer/src/parse-dispatcher.ts` 中，图结构类型解析成功后统一设置 `needsLayout: true`：
  - 空代码返回的空白 flowchart 不需要布局，不设置该标志。
  - 非图结构类型（gantt/pie/timeline/quadrantChart/xychart）不使用位置布局，不设置该标志。
  - 实现方式：在 `withRawCode` 或解析结果包装层中，对 `isGraphCanvasState(result.canvas)` 为真的结果附加 `needsLayout: true`。

#### 6.2 服务端透传 needsLayout

- `packages/server/src/tools/create-view.ts` 中，`parseMermaid` 返回的 canvas 已携带 `needsLayout: true`，直接作为 `createView` 的 `canvas` 参数即可，无需额外字段操作。
- `packages/server/src/store.ts` 中：
  - `updateActiveCanvas(canvas)` 透传 `canvas.needsLayout`：
    ```typescript
    const newCanvas = {
      diagramType: currentCanvas.diagramType,
      nodes: canvas.nodes ?? currentCanvas.nodes,
      edges: canvas.edges ?? currentCanvas.edges,
      direction: canvas.direction ?? currentCanvas.direction,
      metadata: canvas.metadata ?? currentCanvas.metadata,
      ...(canvas.rawCode !== undefined ? { rawCode: canvas.rawCode } : {}),
      // 显式透传 needsLayout：payload 携带则更新，否则保留原值
      ...(canvas.needsLayout !== undefined ? { needsLayout: canvas.needsLayout } : {}),
    };
    ```
  - `updateActiveCanvasState(canvas)` 透传 `canvas.needsLayout`（payload 显式携带时更新，否则保留原值）。
- `packages/server/src/ws-server.ts` 的 `canvas_edit` 处理分支中，将 `payload.needsLayout` 显式传入 `updateActiveCanvas`：
  ```typescript
  state.updateActiveCanvas({
    nodes: payload.nodes,
    edges: payload.edges,
    direction: payload.direction,
    metadata: payload.metadata,
    rawCode: payload.rawCode,
    needsLayout: payload.needsLayout,
  });
  ```

#### 6.3 客户端 GraphCanvas 消费 needsLayout

- 在 `packages/editor/src/graph-canvas.tsx` 中：
  1. 移除原 `syncNodes` useEffect 里的全零坐标启发式判断。
  2. **合并到单一 effect**：在现有 `syncNodes` useEffect 内，先 `setNodes(mappedNodes)`，再判断 `isGraphCanvasState(syncCanvas) && syncCanvas.needsLayout === true`。合并到同一 effect 可避免 `syncNodes` effect 与独立的 `syncCanvas` effect 竞态覆盖布局结果。
  3. 满足条件时，对节点做 flowchart subgraph 类型映射，调用：
     ```typescript
     applyCanvasChange({ nodes: mappedNodes, edges: syncEdges, changeType: 'structural' });
     ```
  4. `getCanvasSnapshot` 返回的 `CanvasSnapshot` 中始终包含 `needsLayout: false`，表示布局已完成，无需再次布局：
     ```typescript
     return {
       nodes: nodesRef.current,
       edges: edgesRef.current,
       direction: directionRef.current,
       ...(metadataRef.current ? { metadata: metadataRef.current } : {}),
       ...(rawCode !== undefined ? { rawCode } : {}),
       needsLayout: false,
     };
     ```

#### 6.4 web-editor 透传 needsLayout

- `packages/web-editor/src/store.ts` 的 `getCanvas()` 返回 `CanvasSnapshot` 时，显式返回 `needsLayout: false`：
  ```typescript
  return {
    nodes: s.nodes,
    edges: s.edges,
    direction: s.direction,
    ...(metadata !== undefined ? { metadata } : {}),
    ...(rawCode !== undefined ? { rawCode } : {}),
    needsLayout: false,
  };
  ```
- `packages/web-editor/src/hooks/use-websocket.ts` 的 `sendCanvasEdit` 构造 `fullCanvas` 时，显式使用快照中的 `needsLayout`，默认回退 `false`：
  ```typescript
  const fullCanvas: GraphCanvasState = {
    ...activeCanvas,
    nodes: snapshot.nodes,
    edges: snapshot.edges,
    direction: snapshot.direction,
    ...(snapshot.metadata !== undefined ? { metadata: snapshot.metadata } : {}),
    ...(snapshot.rawCode !== undefined
      ? { rawCode: snapshot.rawCode }
      : activeCanvas.rawCode !== undefined
        ? { rawCode: activeCanvas.rawCode }
        : {}),
    needsLayout: snapshot.needsLayout ?? false,
  };
  ```

#### 6.5 防止无限循环

- 首次同步：`syncCanvas.needsLayout === true` → GraphCanvas 布局 → `onCanvasEdit` 发送 `canvas_edit`（`needsLayout: false`）。
- 服务端保存并广播 `canvas_update`（`needsLayout: false`）。
- 发送方与其他客户端收到 `canvas_update` 后 `syncCanvas.needsLayout === false`，不再触发二次布局。

## 测试策略

1. **workspaceRoot 中文路径**：使用 `pnpm dev` 启动服务，通过自定义 MCP 客户端以 `workspaceRoot: 'c:/Users/super/Documents/trae_projects/mermaid反向编辑器'` 调用 `list_views`，验证不再因 header 编码失败。
2. **title 同步**：在 web-editor 中重命名活动视图，打开第二个 web-editor 窗口，验证第二个窗口标题同步更新。
3. **原子广播**：在 web-editor 中切换视图，抓包/日志确认只发送一条 `views_state_update`。
4. **乐观更新**：单客户端平移画布，确认 UI 无延迟。
5. **类型守卫**：`pnpm typecheck` 通过，无新类型错误。
6. **create_view 布局（needsLayout）**：通过 MCP `create_view` 创建 flowchart（如 `flowchart TD\n  A[开始] --> B[结束]`），验证：
   - `parseMermaid` 返回的 canvas 携带 `needsLayout: true`。
   - web-editor 中节点不重叠在 (0,0)。
   - 布局完成后服务端持久化的 canvas 为 `needsLayout: false`。
   - 切换视图/刷新后位置保持一致。
7. **needsLayout 不覆盖用户布局**：手动拖拽节点后，确认 `canvas_edit` 携带 `needsLayout: false`，服务端保存后不再触发自动布局。
8. **服务端 Store 透传**：单元测试覆盖 `updateActiveCanvas` 在 payload 显式携带 `needsLayout` 时更新、未携带时保留原值。
9. **sendCanvasEdit 透传**：确认 `sendCanvasEdit` 构造的 `fullCanvas` 使用快照中的 `needsLayout`（默认 false），防止 `activeCanvas` 中的旧 `true` 被错误传播。
10. **回归测试**：`pnpm test` 全量通过。

## 决策点

1. **workspaceRoot 传递方式**：是否保留 header fallback？
   - 推荐：保留 header fallback 并支持 decodeURIComponent，以保证现有 Trae IDE 集成不中断；同时通过 tool args 支持 Unicode 路径。
2. **原子广播实现方式**：新增 `views_state_update` 消息类型，还是合并到现有 `views_update`？
   - 推荐：新增独立消息类型，避免破坏现有 `views_update` 的消费者（如只关心列表的组件），并逐步替换结构变更触发点。
3. **乐观更新范围**：是否也对 `canvas_update` 做显式乐观更新？
   - 推荐：`canvas_update` 由 editor 本地 state 更新后触发，已是乐观更新，本次仅在 `sendViewportEdit` 中补显式更新；若后续发现仍有滞后，再扩展。
4. **自动布局触发位置**：服务端 create_view 时布局，还是客户端 GraphCanvas 收到同步后布局？
   - 推荐：客户端 GraphCanvas。布局算法（dagre/tree）依赖 editor 包的渲染尺寸与图类型组件上下文，server 包引用 editor 包会违反模块边界（server 禁止引用 React 组件/editor 实现）；在客户端触发也能保留用户后续手动拖拽的自定义布局。
5. **needsLayout 字段归属**：放在 `GraphCanvasState` 还是单独消息/协议层？
   - 推荐：放在 `GraphCanvasState` / `CanvasSnapshot` / `GraphCanvasUpdate` 中。布局需求是画布状态本身的属性，与节点、边并列；协议层无需新增消息类型，所有携带 `CanvasState` 的消息自动获得该标志。

## 评审记录

- **2026-06-25**：新增修复 6（create_view 后节点重叠在 (0,0)）的设计内容，包括根因、调用路径、实现细节、测试策略与决策点。待用户确认后进入实现。
- **2026-06-25（修订）**：修复 6 从「全零坐标启发式」升级为「显式 `needsLayout` 标志」。更新文件清单、调用路径、接口签名、实现细节、测试策略与决策点。待用户确认后重新实现。
