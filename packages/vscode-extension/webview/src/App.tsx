/**
 * Mermaid2AIChat — VSCode Webview 应用
 *
 * 职责：接收 Extension 转发的服务端状态，渲染 Canvas + TabBar，将用户编辑转发给 Extension
 *
 * 数据流（Stage 7 统一出口）：
 * - 服务端 → Extension → postMessage → Canvas/TabBar 同步
 * - Canvas/TabBar 操作 → postMessage → Extension → WebSocket → 服务端
 * - 画布变更：Canvas → onCanvasChange(payload) → postMessage canvas_change → Extension → WebSocket canvas_edit → 服务端
 *   - payload.fullState 是完整 CanvasState（由 editor 包 CanvasEmitter 组装）
 *   - 数据图表类型（snapshot=undefined）同步本地 state；图结构类型等 server 广播
 * - 图表类型切换：Toolbar/CodeEditor → onDiagramTypeChange → 弹窗确认 → 构造新 CanvasState → postMessage canvas_change
 *
 * 多图表类型：
 * - activeCanvas 为唯一真相源（CanvasState 联合类型）
 * - nodes/edges/direction 为图结构类型的派生字段
 */
import { useCallback, useEffect, useState } from 'react';
import { Canvas, TabBar, TypeSwitchDialog, ToastContainer } from '@mermaid2aichat/editor';
import type { CanvasChangePayload, ConnectionStatusType } from '@mermaid2aichat/editor';
import '@mermaid2aichat/editor/styles.css';
import type {
  CanvasSource,
  CanvasState,
  DiagramType,
  FlowchartDirection,
  GraphMetadata,
  MermaidEdge,
  MermaidNode,
  Viewport,
  ViewSummary,
  ViewsStateUpdatePayload,
  // WebSocket 消息 payload 类型（单一数据源：从 serializer import，禁止本地重定义）
  // client-sync-standards.md §1 + code-standards.md §4
  ConsumedPayload,
  ViewportPayload,
  ViewsUpdatePayload,
  ActiveViewPayload,
  ReconnectSyncPayload,
} from '@mermaid2aichat/serializer';
import {
  isGraphCanvasState,
  migrateCanvasState,
  createEmptyCanvasState,
} from '@mermaid2aichat/serializer';

// === VSCode API（由 Extension 注入到 window.vscode） ===
declare global {
  interface Window {
    vscode?: {
      postMessage: (msg: unknown) => void;
    };
  }
}

// === Extension → Webview 消息类型 ===
interface ExtensionMessage {
  type: 'canvas_update' | 'consumed_update' | 'viewport_update' | 'views_update' | 'active_view_update' | 'views_state_update' | 'reconnect_sync' | 'connection_status';
  payload: unknown;
}

/** 从 CanvasState 派生图结构字段 */
function deriveGraphFields(canvas: CanvasState): {
  nodes: MermaidNode[];
  edges: MermaidEdge[];
  direction: FlowchartDirection;
  metadata: GraphMetadata | undefined;
} {
  if (isGraphCanvasState(canvas)) {
    return {
      nodes: canvas.nodes,
      edges: canvas.edges,
      direction: canvas.direction ?? 'TB',
      metadata: canvas.metadata,
    };
  }
  return { nodes: [], edges: [], direction: 'TB', metadata: undefined };
}

function createDefaultCanvas(): CanvasState {
  return { diagramType: 'flowchart', nodes: [], edges: [], direction: 'TB' };
}

export default function App() {
  // 视图列表
  const [views, setViews] = useState<ViewSummary[]>([]);
  const [activeViewId, setActiveViewId] = useState<string | null>(null);
  // 活动视图内容（activeCanvas 为唯一真相源）
  const [activeCanvas, setActiveCanvas] = useState<CanvasState>(createDefaultCanvas());
  // 图结构类型派生字段
  const [nodes, setNodes] = useState<MermaidNode[]>([]);
  const [edges, setEdges] = useState<MermaidEdge[]>([]);
  const [direction, setDirection] = useState<FlowchartDirection>('TB');
  const [metadata, setMetadata] = useState<GraphMetadata | undefined>(undefined);
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const [consumed, setConsumed] = useState(false);
  const [lastConsumedAt, setLastConsumedAt] = useState<number | null>(null);
  const [canvasSource, setCanvasSource] = useState<CanvasSource>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatusType>('disconnected');
  // 图表类型切换弹窗状态
  const [pendingTypeSwitch, setPendingTypeSwitch] = useState<DiagramType | null>(null);

  // 暗色模式状态（持久化到 localStorage）
  const [darkMode, setDarkMode] = useState(() => {
    return localStorage.getItem('mermaid-editor-dark-mode') === 'true';
  });

  // 同步 .dark class 到 document.documentElement
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('mermaid-editor-dark-mode', String(darkMode));
  }, [darkMode]);

  /** 更新活动画布并派生图结构字段 */
  const updateActiveCanvas = useCallback((canvas: CanvasState) => {
    const migrated = migrateCanvasState(canvas);
    setActiveCanvas(migrated);
    const derived = deriveGraphFields(migrated);
    setNodes(derived.nodes);
    setEdges(derived.edges);
    setDirection(derived.direction);
    setMetadata(derived.metadata);
  }, []);

  // 接收 Extension 消息
  useEffect(() => {
    // 通知 extension：webview 已挂载，可以发送初始状态
    // 解决竞态条件：sendCurrentState 在 webview 挂载前调用会导致消息丢失
    window.vscode?.postMessage({ type: 'ready' });

    const handler = (event: MessageEvent) => {
      const msg = event.data as ExtensionMessage;
      if (!msg || !msg.type) return;

      switch (msg.type) {
        case 'canvas_update': {
          // 服务端画布更新（联合类型 CanvasState）
          updateActiveCanvas(msg.payload as CanvasState);
          break;
        }
        case 'consumed_update': {
          const payload = msg.payload as ConsumedPayload;
          setConsumed(payload.consumed);
          setLastConsumedAt(payload.lastConsumedAt);
          setCanvasSource(payload.canvasSource);
          break;
        }
        case 'viewport_update': {
          const payload = msg.payload as ViewportPayload;
          setViewport(payload.viewport);
          break;
        }
        case 'views_update': {
          const payload = msg.payload as ViewsUpdatePayload;
          setViews(payload.views);
          setActiveViewId(payload.activeViewId);
          break;
        }
        case 'active_view_update': {
          const payload = msg.payload as ActiveViewPayload;
          setActiveViewId(payload.viewId);
          updateActiveCanvas(payload.canvas);
          setConsumed(payload.consumed.consumed);
          setLastConsumedAt(payload.consumed.lastConsumedAt);
          setCanvasSource(payload.consumed.canvasSource);
          setViewport(payload.viewport);
          break;
        }
        case 'views_state_update': {
          // 视图列表 + 活动视图内容原子同步
          const payload = msg.payload as ViewsStateUpdatePayload;
          setViews(payload.views);
          setActiveViewId(payload.activeViewId);
          if (payload.activeView) {
            const av = payload.activeView;
            setActiveViewId(av.viewId);
            updateActiveCanvas(av.canvas);
            setConsumed(av.consumed.consumed);
            setLastConsumedAt(av.consumed.lastConsumedAt);
            setCanvasSource(av.consumed.canvasSource);
            setViewport(av.viewport);
          }
          break;
        }
        case 'reconnect_sync': {
          const payload = msg.payload as ReconnectSyncPayload;
          setViews(payload.views);
          setActiveViewId(payload.activeViewId);
          if (payload.activeView) {
            const av = payload.activeView;
            setActiveViewId(av.viewId);
            updateActiveCanvas(av.canvas);
            setConsumed(av.consumed.consumed);
            setLastConsumedAt(av.consumed.lastConsumedAt);
            setCanvasSource(av.consumed.canvasSource);
            setViewport(av.viewport);
          }
          break;
        }
        case 'connection_status': {
          setConnectionStatus(msg.payload as ConnectionStatusType);
          break;
        }
      }
    };

    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [updateActiveCanvas]);

  // === 画布变更统一回调（Stage 7 合并 handleCanvasEdit + handleCanvasUpdate）===
  // payload 由 editor 包 CanvasEmitter 内部组装（snapshot?/fullState/mermaid）
  //
  // 三种场景的本地 state 更新策略：
  //   1. 类型切换（diagramType 变更）：必须立即更新本地 state —— 服务端广播排除发送方，
  //      若不立即更新，发送方画布会卡在旧类型（如 sequence→flowchart 切换失败根因）
  //   2. 数据图表类型/sequence（snapshot=undefined）：立即更新本地 state（renderer 无内部 state）
  //   3. 图结构同类型编辑（snapshot 存在且类型不变）：不更新本地 state — GraphCanvas/SequenceCanvas
  //      内部管理 state，等 server 广播回 canvas_update 后通过 updateActiveCanvas 更新
  const handleCanvasChange = useCallback(
    (payload: CanvasChangePayload) => {
      const isTypeSwitch = payload.fullState.diagramType !== activeCanvas.diagramType;
      if (isTypeSwitch || payload.snapshot === undefined) {
        updateActiveCanvas(payload.fullState);
      }
      window.vscode?.postMessage({
        type: 'canvas_change',
        payload: payload.fullState,
      });
    },
    [updateActiveCanvas, activeCanvas.diagramType]
  );

  // 方向变更由 GraphCanvas 内部处理（setLocalDirection + applyCanvasChange），
  // App 仅在 onCanvasChange → canvas_change → 服务端 canvas_update 后通过 updateActiveCanvas 更新。
  // 若在此处调用 setDirection，会触发 syncDirection 变化 → syncCanvas.direction 不同步，
  // 导致 GraphCanvas useEffect 用旧 syncCanvas.direction 干扰内部 localDirection（code 闪回风险）。
  // 与 web-editor handleDirectionChange 保持一致（client-sync-standards.md §3 乐观更新陷阱）。
  const handleDirectionChange = useCallback(
    (_dir: FlowchartDirection) => {
      // no-op: 方向变更完全由 GraphCanvas 内部管理
    },
    []
  );

  const handleResetConsumed = useCallback(() => {
    setConsumed(false);
    window.vscode?.postMessage({
      type: 'reset_consumed',
    });
  }, []);

  const handleViewportChange = useCallback(
    (vp: Viewport) => {
      // 乐观更新本地视口（服务端会排除发送方广播，因此本地需先更新）
      setViewport(vp);
      window.vscode?.postMessage({
        type: 'viewport_edit',
        payload: { viewport: vp },
      });
    },
    []
  );

  // === 图表类型切换回调 → 弹出确认弹窗 ===
  const handleDiagramTypeChange = useCallback((newType: DiagramType) => {
    setPendingTypeSwitch(newType);
  }, []);

  // 弹窗确认 → 清空画布并切换到新类型
  const handleTypeSwitchConfirm = useCallback(() => {
    if (!pendingTypeSwitch) return;
    const newCanvas = createEmptyCanvasState(pendingTypeSwitch);
    // 同步本地 state + 发送到 Extension
    updateActiveCanvas(newCanvas);
    // 类型切换统一走 canvas_change 消息（payload 为完整 CanvasState）
    window.vscode?.postMessage({
      type: 'canvas_change',
      payload: newCanvas,
    });
    setPendingTypeSwitch(null);
  }, [pendingTypeSwitch, updateActiveCanvas]);

  // 弹窗取消
  const handleTypeSwitchCancel = useCallback(() => {
    setPendingTypeSwitch(null);
  }, []);

  // === TabBar 视图操作 → 发送给 Extension ===
  const handleSwitchView = useCallback((viewId: string) => {
    window.vscode?.postMessage({
      type: 'switch_view',
      viewId,
    });
  }, []);

  const handleCreateView = useCallback(() => {
    window.vscode?.postMessage({
      type: 'create_view',
    });
  }, []);

  const handleCloseView = useCallback((viewId: string) => {
    window.vscode?.postMessage({
      type: 'close_view',
      viewId,
    });
  }, []);

  const handleRenameView = useCallback((viewId: string, title: string) => {
    window.vscode?.postMessage({
      type: 'rename_view',
      viewId,
      title,
    });
  }, []);

  const handleReorderViews = useCallback((orderedIds: string[]) => {
    window.vscode?.postMessage({
      type: 'reorder_views',
      orderedIds,
    });
  }, []);

  return (
    <div className="app-container">
      <TabBar
        views={views}
        activeViewId={activeViewId}
        onSwitchView={handleSwitchView}
        onCreateView={handleCreateView}
        onCloseView={handleCloseView}
        onRenameView={handleRenameView}
        onReorderViews={handleReorderViews}
      />
      <Canvas
        syncCanvas={activeCanvas}
        syncNodes={nodes}
        syncEdges={edges}
        syncDirection={direction}
        syncViewport={viewport}
        syncMetadata={metadata}
        consumed={consumed}
        canvasSource={canvasSource}
        lastConsumedAt={lastConsumedAt}
        connectionStatus={connectionStatus}
        onCanvasChange={handleCanvasChange}
        onDirectionChange={handleDirectionChange}
        onResetConsumed={handleResetConsumed}
        onViewportChange={handleViewportChange}
        onDiagramTypeChange={handleDiagramTypeChange}
        darkMode={darkMode}
        onDarkModeToggle={() => setDarkMode((prev) => !prev)}
      />
      {pendingTypeSwitch && (
        <TypeSwitchDialog
          currentType={activeCanvas.diagramType}
          newType={pendingTypeSwitch}
          onConfirm={handleTypeSwitchConfirm}
          onCancel={handleTypeSwitchCancel}
        />
      )}
      <ToastContainer />
    </div>
  );
}
