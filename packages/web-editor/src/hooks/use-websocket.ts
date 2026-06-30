/**
 * WebSocket 客户端 — 连接服务端，同步画布状态
 * 支持断线重连（指数退避）
 *
 * 多标签页架构：
 * - 处理 views_update / active_view_update / reconnect_sync 消息
 * - 发送 switch_view / create_view / close_view / rename_view / reorder_views 消息
 *
 * Stage 7 修订（2026-06-30）：
 * - 合并 sendCanvasEdit + sendCanvasUpdate 为单一 sendCanvasChange(payload)
 * - canvas_edit 消息发送完整 CanvasState（payload.fullState，由 editor 包 CanvasEmitter 组装）
 * - 不再从 activeCanvas + snapshot 拼装 GraphCanvasState — CanvasEmitter 已在 editor 包内完成
 */
import { useEffect, useRef, useState, useCallback } from 'react';
import { useEditorStore } from '../store.js';
import type {
  Viewport,
  WsClientMessage,
  WsServerMessage,
} from '@mermaid2aichat/serializer';
import type { CanvasChangePayload } from '@mermaid2aichat/editor';

type ConnectionStatus = 'connected' | 'reconnecting' | 'disconnected';

const RECONNECT_DELAYS = [1000, 2000, 4000, 8000, 16000, 30000];

export function useWebSocket(url: string = 'ws://localhost:14514/ws') {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectAttemptRef = useRef(0);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('disconnected');

  const store = useEditorStore;

  const connect = useCallback(() => {
    // OPEN 或 CONNECTING 时不需要重连（避免 StrictMode 双次执行创建多个连接）
    const state = wsRef.current?.readyState;
    if (state === WebSocket.OPEN || state === WebSocket.CONNECTING) return;

    try {
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        reconnectAttemptRef.current = 0;
        setStatus('connected');
        console.log('[WS] 已连接');
      };

      ws.onmessage = (event) => {
        let msg: WsServerMessage;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        const s = store.getState();

        switch (msg.type) {
          case 'canvas_update': {
            // 服务端画布更新（联合类型 CanvasState）→ 同步到本地
            s.setCanvasSync(msg.payload);
            break;
          }

          case 'consumed_update': {
            const payload = msg.payload;
            s.setConsumedSync(payload.consumed, payload.lastConsumedAt, payload.canvasSource);
            break;
          }

          case 'viewport_update': {
            // 其他客户端的视口变化 → 同步到本地
            const payload = msg.payload;
            s.setViewportSync(payload.viewport);
            break;
          }

          case 'views_update': {
            // 视图列表更新（新建/关闭/重命名/排序）
            const payload = msg.payload;
            s.setViewsSync(payload.views, payload.activeViewId);
            break;
          }

          case 'active_view_update': {
            // 活动视图切换 → 同步完整内容
            const payload = msg.payload;
            s.setActiveViewContentSync(payload);
            break;
          }

          case 'views_state_update': {
            // 视图列表 + 活动视图内容原子同步
            const payload = msg.payload;
            s.setViewsStateSync(payload);
            break;
          }

          case 'reconnect_sync': {
            // 重连全量同步：视图列表 + 活动视图内容
            const payload = msg.payload;
            s.setViewsSync(payload.views, payload.activeViewId);
            if (payload.activeView) {
              s.setActiveViewContentSync(payload.activeView);
            }
            break;
          }
        }
      };

      ws.onclose = () => {
        // 只处理当前 wsRef 指向的连接，避免 StrictMode 双次执行时旧连接覆盖新连接
        if (wsRef.current !== ws) return;
        setStatus('disconnected');
        wsRef.current = null;
        scheduleReconnect();
      };

      ws.onerror = (err) => {
        console.error('[WS] 错误', err);
      };
    } catch (e) {
      console.error('[WS] 连接失败', e);
      scheduleReconnect();
    }
  }, [url, store]);

  const scheduleReconnect = useCallback(() => {
    if (reconnectAttemptRef.current >= RECONNECT_DELAYS.length) {
      console.log('[WS] 重连次数已达上限');
      return;
    }

    setStatus('reconnecting');
    const delay = RECONNECT_DELAYS[reconnectAttemptRef.current];
    reconnectAttemptRef.current++;

    console.log(`[WS] ${delay}ms 后重连（第 ${reconnectAttemptRef.current} 次）`);

    reconnectTimerRef.current = setTimeout(() => {
      connect();
    }, delay);
  }, [connect]);

  // === 发送消息方法 ===

  // 发送画布变更到服务端（统一出口，Stage 7 合并 sendCanvasEdit + sendCanvasUpdate）
  // payload.fullState 已经是完整 CanvasState（包括图结构类型的 GraphCanvasState），
  // 由 editor 包 CanvasEmitter 内部组装，App.tsx 不再需要从 activeCanvas + snapshot 拼装。
  const sendCanvasChange = useCallback((payload: CanvasChangePayload) => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    const msg: WsClientMessage = { type: 'canvas_edit', payload: payload.fullState };
    wsRef.current.send(JSON.stringify(msg));
  }, []);

  // 发送重置消费状态到服务端
  const sendResetConsumed = useCallback(() => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({
      type: 'reset_consumed',
    } satisfies WsClientMessage));
  }, []);

  // 发送视口变化到服务端（用户平移/缩放触发）
  const sendViewportEdit = useCallback((viewport: Viewport) => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    // 乐观更新本地视口（服务端会排除发送方广播，因此本地需先更新）
    store.getState().setViewportSync(viewport);
    const msg: WsClientMessage = { type: 'viewport_edit', payload: { viewport } };
    wsRef.current.send(JSON.stringify(msg));
  }, [store]);

  // === 视图操作（客户端→服务端） ===

  // 切换活动视图
  const sendSwitchView = useCallback((viewId: string) => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    const msg: WsClientMessage = { type: 'switch_view', viewId };
    wsRef.current.send(JSON.stringify(msg));
  }, []);

  // 新建空白视图
  const sendCreateView = useCallback((title?: string | null) => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    const msg: WsClientMessage = { type: 'create_view', payload: { title: title ?? null } };
    wsRef.current.send(JSON.stringify(msg));
  }, []);

  // 关闭视图
  const sendCloseView = useCallback((viewId: string) => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    const msg: WsClientMessage = { type: 'close_view', viewId };
    wsRef.current.send(JSON.stringify(msg));
  }, []);

  // 重命名视图
  const sendRenameView = useCallback((viewId: string, title: string) => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    const msg: WsClientMessage = { type: 'rename_view', viewId, title };
    wsRef.current.send(JSON.stringify(msg));
  }, []);

  // 重排序视图
  const sendReorderViews = useCallback((orderedIds: string[]) => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    const msg: WsClientMessage = { type: 'reorder_views', orderedIds };
    wsRef.current.send(JSON.stringify(msg));
  }, []);

  useEffect(() => {
    connect();
    return () => {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
    };
  }, [connect]);

  return {
    status,
    sendCanvasChange,
    sendResetConsumed,
    sendViewportEdit,
    // 视图操作
    sendSwitchView,
    sendCreateView,
    sendCloseView,
    sendRenameView,
    sendReorderViews,
  };
}
