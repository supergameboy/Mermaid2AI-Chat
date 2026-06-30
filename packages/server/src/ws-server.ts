/**
 * WebSocket 服务器 — 多工作区客户端管理、断线重连支持
 *
 * 架构：
 * - WsServer 管理 WebSocketServer，通过 WorkspaceRegistry 路由到对应工作区
 * - WsServer 实现 WsBroadcastPort 接口，供 BroadcastEmitter 调用（打破循环依赖）
 * - WsClientConnection 绑定特定工作区，构造 Operation 委托 MessageBus 处理
 * - 业务逻辑（状态修改 + 广播）由 Handler 完成，WsServer 只负责消息收发
 *
 * 依赖方向：WsServer → MessageBus（setMessageBus 注入），WsServer → bus/WsBroadcastPort（实现接口）
 *
 * 消息类型:
 * 服务器→客户端: canvas_update, consumed_update, viewport_update, views_update, active_view_update, views_state_update, reconnect_sync
 * 客户端→服务器: canvas_edit, reset_consumed, viewport_edit, switch_view, create_view, close_view, rename_view, reorder_views
 *
 * 多客户端冲突: Last Write Wins（最后写入胜出）
 * 断线重连: 客户端重连后发送 reconnect_sync 全量同步
 */
import { WebSocketServer, WebSocket } from 'ws';
import type { Server } from 'http';
import { randomUUID } from 'crypto';
import type {
  ActiveViewPayload,
  ReconnectSyncPayload,
  WsServerMessage,
  WsClientMessage,
} from '@mermaid2aichat/serializer';
import type { WorkspaceRegistry } from './workspace-registry.js';
import { createWorkspaceResolver } from './workspace-resolver.js';
import type { EditorStoreInstance } from './store.js';
import type { MessageBus, Operation, WsBroadcastPort } from './bus/index.js';

/** 单个 WebSocket 连接，绑定特定工作区 */
class WsClientConnection {
  /** 客户端唯一 ID（用于 excludeClientId 匹配，避免回传给发起方） */
  readonly clientId: string;

  constructor(
    private ws: WebSocket,
    private store: EditorStoreInstance,
    private workspaceRoot: string,
    private messageBus: MessageBus,
  ) {
    this.clientId = randomUUID();
    // 先设置消息监听，再发送全量同步，避免 reconnect_sync 在监听就绪前到达客户端
    this.ws.onmessage = (event: WebSocket.MessageEvent) => {
      void this.handleMessage(event.data as Buffer);
    };
    // 发送全量同步
    this.sendReconnectSync();
  }

  getWebSocket(): WebSocket {
    return this.ws;
  }

  getClientId(): string {
    return this.clientId;
  }

  getWorkspaceRoot(): string {
    return this.workspaceRoot;
  }

  private async handleMessage(data: Buffer): Promise<void> {
    let msg: WsClientMessage;
    try {
      msg = JSON.parse(data.toString());
    } catch {
      console.error('[WS] 消息解析失败');
      return;
    }

    console.log(`[WS] 收到消息: ${msg.type} (clientId=${this.clientId})`);

    // 构造 Operation 委托 MessageBus 处理（业务逻辑由 Handler 完成）
    const op = this.buildOperation(msg);
    const result = await this.messageBus.dispatch(op);
    if (!result.success) {
      console.error(`[WS] ${msg.type} 处理失败:`, result.error);
    }
  }

  /** 将 WsClientMessage 转换为 Operation（穷尽所有 WsClientMessage 类型） */
  private buildOperation(msg: WsClientMessage): Operation {
    switch (msg.type) {
      case 'canvas_edit':
        return {
          type: 'edit_canvas',
          canvas: msg.payload,
          workspaceRoot: this.workspaceRoot,
          excludeClientId: this.clientId,
        };
      case 'reset_consumed':
        return { type: 'reset_consumed', workspaceRoot: this.workspaceRoot };
      case 'viewport_edit':
        return {
          type: 'edit_viewport',
          viewport: msg.payload.viewport,
          workspaceRoot: this.workspaceRoot,
          excludeClientId: this.clientId,
        };
      case 'switch_view':
        return { type: 'switch_view', viewId: msg.viewId, workspaceRoot: this.workspaceRoot };
      case 'create_view':
        // WS 消息创建空画布：source='user'，mermaid 为空字符串，diagramType 为 undefined（Handler 用默认 flowchart）
        return {
          type: 'create_view',
          mermaid: '',
          title: msg.payload?.title ?? null,
          diagramType: undefined,
          workspaceRoot: this.workspaceRoot,
          sessionId: '',
          source: 'user',
        };
      case 'close_view':
        return { type: 'close_view', viewId: msg.viewId, workspaceRoot: this.workspaceRoot };
      case 'rename_view':
        return { type: 'rename_view', viewId: msg.viewId, title: msg.title, workspaceRoot: this.workspaceRoot };
      case 'reorder_views':
        return { type: 'reorder_views', orderedIds: msg.orderedIds, workspaceRoot: this.workspaceRoot };
    }
  }

  /** 发送全量状态给重连客户端 */
  sendReconnectSync(): void {
    const state = this.store.getState();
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

    const payload: ReconnectSyncPayload = {
      views: state.views,
      activeViewId,
      activeView,
    };

    this.send({
      type: 'reconnect_sync',
      payload,
      timestamp: Date.now(),
    });
  }

  /** 发送消息到客户端 */
  send(message: WsServerMessage): void {
    if (this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    }
  }
}

export class WsServer implements WsBroadcastPort {
  private wss: WebSocketServer;
  private registry: WorkspaceRegistry;
  /** MessageBus（循环依赖：WsServer 创建时 MessageBus 尚未创建，通过 setMessageBus 注入） */
  private messageBus: MessageBus | null = null;
  /** workspaceRoot → clientId → WsClientConnection（按 clientId 索引，便于 excludeClientId 匹配） */
  private workspaceClients = new Map<string, Map<string, WsClientConnection>>();

  constructor(server: Server, registry: WorkspaceRegistry) {
    this.registry = registry;
    this.wss = new WebSocketServer({ server, path: '/ws' });

    this.wss.on('connection', (ws: WebSocket, req) => {
      void this.handleConnection(ws, req);
    });
  }

  /** 注入 MessageBus（解决循环依赖：WsServer 创建时 MessageBus 尚未创建） */
  setMessageBus(bus: MessageBus): void {
    this.messageBus = bus;
  }

  /** 获取 MessageBus（类型守卫，未注入时抛异常——架构缺陷不可包容） */
  private getMessageBus(): MessageBus {
    if (!this.messageBus) {
      throw new Error('MessageBus 未注入，WsServer.setMessageBus 必须在客户端连接前调用');
    }
    return this.messageBus;
  }

  // === WsBroadcastPort 接口实现 ===

  /** 发送已构造的消息到指定工作区所有客户端（可选排除发送方 clientId） */
  sendToWorkspace(workspaceRoot: string, message: WsServerMessage, excludeClientId?: string): void {
    // 通过 registry 归一化 workspaceRoot，兼容 MCP 参数与 WS query 的格式差异
    const ctx = this.registry.get(workspaceRoot);
    if (!ctx) return;

    const clients = this.workspaceClients.get(ctx.resolver.getWorkspaceRoot());
    if (!clients) return;

    const data = JSON.stringify(message);
    for (const [clientId, client] of clients) {
      if (clientId === excludeClientId) continue;
      const ws = client.getWebSocket();
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(data);
      }
    }
  }

  private async handleConnection(ws: WebSocket, req: import('http').IncomingMessage): Promise<void> {
    // 从 URL query 解析 workspaceRoot（严格校验，无 fallback）
    const url = new URL(req.url ?? '', 'http://localhost');
    const rawWorkspaceRoot = url.searchParams.get('workspaceRoot');

    if (!rawWorkspaceRoot) {
      ws.close(4000, 'Missing workspaceRoot parameter');
      return;
    }

    try {
      // 归一化工作区根目录：消除大小写、斜杠差异，保证 c:/... 与 c:\... 指向同一工作区
      const resolver = createWorkspaceResolver(rawWorkspaceRoot);
      const workspaceRoot = resolver.getWorkspaceRoot();

      // 获取或创建工作区上下文（store + loader 已在 WorkspaceContext 中）
      const { store } = await this.registry.getOrCreate(workspaceRoot);

      // 创建客户端连接（注入 MessageBus，clientId 在构造时生成）
      const client = new WsClientConnection(ws, store, workspaceRoot, this.getMessageBus());

      // 加入工作区客户端集合（按 clientId 索引）
      let clients = this.workspaceClients.get(workspaceRoot);
      if (!clients) {
        clients = new Map();
        this.workspaceClients.set(workspaceRoot, clients);
      }
      clients.set(client.getClientId(), client);

      console.log(`[WS] 客户端连接 workspace=${workspaceRoot}, clientId=${client.getClientId()}, 当前 ${clients.size} 个客户端`);

      ws.on('close', () => {
        clients?.delete(client.getClientId());
        console.log(`[WS] 客户端断开, 当前 ${clients?.size ?? 0} 个客户端`);
      });

      ws.on('error', (err: Error) => {
        console.error('[WS] 客户端错误:', err.message);
        clients?.delete(client.getClientId());
      });
    } catch (err) {
      console.error('[WS] 工作区初始化失败:', err);
      ws.close(4001, 'Workspace initialization failed');
    }
  }

  /** 关闭 WebSocket 服务器 */
  close(): void {
    for (const clients of this.workspaceClients.values()) {
      for (const client of clients.values()) {
        client.getWebSocket().close();
      }
    }
    this.workspaceClients.clear();
    this.wss.close();
  }
}
