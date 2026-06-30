/**
 * BroadcastEmitter — 广播发射器
 *
 * 架构：
 * - emitBroadcast：通用广播方法（调用方传入已构造的 payload）
 * - 6 个便捷方法：内部读 store + 构造 payload + 调用 emitBroadcast
 * - 依赖 WsBroadcastPort 接口（底层广播端口），不依赖 WsServer 具体类
 *
 * 依赖方向（打破循环依赖）：
 *   WsServer → MessageBus → Handler → BroadcastEmitter → WsBroadcastPort（接口）
 *   WsServer 实现 WsBroadcastPort，但不依赖 BroadcastEmitter
 *
 * 模块边界：依赖 serializer + workspace-registry，不引用 React
 */
import type {
  CanvasState,
  ConsumedState,
  ConsumedPayload,
  ViewportPayload,
  ActiveViewPayload,
  ViewsUpdatePayload,
  ViewsStateUpdatePayload,
  WsServerMessage,
} from '@mermaid2aichat/serializer';
import type { WorkspaceRegistry } from '../workspace-registry.js';

// === 底层广播端口接口 ===

/** WsServer 实现的底层广播端口，BroadcastEmitter 依赖此接口（打破与 WsServer 的循环依赖） */
export interface WsBroadcastPort {
  /** 发送已构造的消息到指定工作区的客户端（可选排除发送方） */
  sendToWorkspace(workspaceRoot: string, message: WsServerMessage, excludeClientId?: string): void;
}

// === BroadcastEmitter 接口 ===

export interface BroadcastEmitter {
  // 通用广播（调用方传入已构造的 payload，用于 reconnect_sync 等特殊场景）
  emitBroadcast(
    type: WsServerMessage['type'],
    workspaceRoot: string,
    payload: unknown,
    excludeClientId?: string,
  ): void;

  // 便捷方法（内部读 store + 构造 payload + 调用 emitBroadcast）

  /** 广播画布更新（canvas_update，携带完整 CanvasState） */
  broadcastCanvasUpdate(workspaceRoot: string, canvas: CanvasState, excludeClientId?: string): void;
  /** 广播消费状态更新（consumed_update） */
  broadcastConsumedUpdate(workspaceRoot: string, consumed: ConsumedState): void;
  /** 广播视口更新（viewport_update） */
  broadcastViewportUpdate(workspaceRoot: string, payload: ViewportPayload, excludeClientId?: string): void;
  /** 广播视图列表更新（views_update） */
  broadcastViewsUpdate(workspaceRoot: string): void;
  /** 广播活动视图切换（active_view_update，携带完整内容） */
  broadcastActiveViewUpdate(workspaceRoot: string): void;
  /** 原子广播视图列表 + 活动视图完整内容（views_state_update） */
  broadcastViewsStateUpdate(workspaceRoot: string): void;
}

// === BroadcastEmitter 实现 ===

export class BroadcastEmitterImpl implements BroadcastEmitter {
  constructor(
    private port: WsBroadcastPort,
    private registry: WorkspaceRegistry,
  ) {}

  emitBroadcast(
    type: WsServerMessage['type'],
    workspaceRoot: string,
    payload: unknown,
    excludeClientId?: string,
  ): void {
    const message = { type, payload, timestamp: Date.now() } as WsServerMessage;
    this.port.sendToWorkspace(workspaceRoot, message, excludeClientId);
  }

  broadcastCanvasUpdate(workspaceRoot: string, canvas: CanvasState, excludeClientId?: string): void {
    this.emitBroadcast('canvas_update', workspaceRoot, canvas, excludeClientId);
  }

  broadcastConsumedUpdate(workspaceRoot: string, consumed: ConsumedState): void {
    const payload: ConsumedPayload = {
      consumed: consumed.consumed,
      lastConsumedAt: consumed.lastConsumedAt,
      canvasSource: consumed.canvasSource,
    };
    this.emitBroadcast('consumed_update', workspaceRoot, payload);
  }

  broadcastViewportUpdate(workspaceRoot: string, payload: ViewportPayload, excludeClientId?: string): void {
    this.emitBroadcast('viewport_update', workspaceRoot, payload, excludeClientId);
  }

  broadcastViewsUpdate(workspaceRoot: string): void {
    const ctx = this.registry.get(workspaceRoot);
    if (!ctx) return;
    const state = ctx.store.getState();
    const payload: ViewsUpdatePayload = {
      views: state.views,
      activeViewId: state.activeViewId,
    };
    this.emitBroadcast('views_update', workspaceRoot, payload);
  }

  broadcastActiveViewUpdate(workspaceRoot: string): void {
    const ctx = this.registry.get(workspaceRoot);
    if (!ctx) return;
    const state = ctx.store.getState();
    if (!state.activeViewId) return;
    const payload: ActiveViewPayload = {
      viewId: state.activeViewId,
      canvas: state.activeCanvas,
      consumed: state.activeConsumed,
      viewport: state.activeViewport,
      title: state.activeTitle,
    };
    this.emitBroadcast('active_view_update', workspaceRoot, payload);
  }

  broadcastViewsStateUpdate(workspaceRoot: string): void {
    const ctx = this.registry.get(workspaceRoot);
    if (!ctx) return;
    const state = ctx.store.getState();
    const activeViewId = state.activeViewId;
    let activeView: ActiveViewPayload | null = null;
    if (activeViewId) {
      activeView = {
        viewId: activeViewId,
        canvas: state.activeCanvas,
        consumed: state.activeConsumed,
        viewport: state.activeViewport,
        title: state.activeTitle,
      };
    }
    const payload: ViewsStateUpdatePayload = {
      views: state.views,
      activeViewId,
      activeView,
    };
    this.emitBroadcast('views_state_update', workspaceRoot, payload);
  }
}

export function createBroadcastEmitter(port: WsBroadcastPort, registry: WorkspaceRegistry): BroadcastEmitter {
  return new BroadcastEmitterImpl(port, registry);
}
