/**
 * CanvasViewProvider — 右侧插件视口中的画布宿主
 *
 * 职责：
 * - 在 Mermaid2AIChat 视口内渲染画布 webview（替换原编辑器标签页面板）
 * - 桥接 WebSocket ↔ Webview
 * - 缓存最近一次服务端状态，webview 重建后通过 reconnect_sync 恢复
 *
 * 数据流：
 * - 服务端 → WebSocket → onMessage → webview.postMessage
 * - Webview → onDidReceiveMessage → WebSocket send
 *
 * 生命周期：
 * - resolveWebviewView：确保服务端运行 → 设置 HTML → 连接 WebSocket
 * - onDidDispose：注销监听、断开 WebSocket
 */
import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { WsClient, type WsServerMessage, type WsClientMessage, type ConnectionStatus, type ViewportPayload, type ActiveViewPayload, type ViewsUpdatePayload, type ReconnectSyncPayload } from './ws-client.js';
import type { CanvasState, CanvasSource, FlowchartDirection, MermaidEdge, MermaidNode, Viewport, ViewSummary, ViewsStateUpdatePayload } from '@mermaid2aichat/serializer';
import { isGraphCanvasState, migrateCanvasState } from '@mermaid2aichat/serializer';
import { buildWsUrl } from './constants.js';
import type { ServerManager } from './server-manager.js';

// === Webview ↔ Extension 消息类型 ===

/** Webview → Extension */
interface WebviewMessage {
  type: 'canvas_change' | 'reset_consumed' | 'viewport_edit' | 'switch_view' | 'create_view' | 'close_view' | 'rename_view' | 'reorder_views' | 'ready';
  payload?: unknown;
  viewId?: string;
  title?: string;
  orderedIds?: string[];
}

/** Extension → Webview */
interface ExtensionMessage {
  type: 'canvas_update' | 'consumed_update' | 'viewport_update' | 'views_update' | 'active_view_update' | 'views_state_update' | 'reconnect_sync' | 'connection_status';
  payload: unknown;
}

// === 状态（用于 webview 重建时恢复） ===

interface ViewState {
  // 视图列表
  views: ViewSummary[];
  activeViewId: string | null;
  // 活动视图内容（activeCanvas 为唯一真相源）
  activeCanvas: CanvasState;
  // 图结构类型派生字段（仅当 activeCanvas 为 GraphCanvasState 时有效）
  nodes: MermaidNode[];
  edges: MermaidEdge[];
  direction: FlowchartDirection;
  viewport: Viewport | null;
  consumed: boolean;
  lastConsumedAt: number | null;
  canvasSource: CanvasSource;
  title: string | null;
  connectionStatus: ConnectionStatus;
}

/** 从 CanvasState 派生图结构字段 */
function deriveGraphFields(canvas: CanvasState): {
  nodes: MermaidNode[];
  edges: MermaidEdge[];
  direction: FlowchartDirection;
} {
  if (isGraphCanvasState(canvas)) {
    return {
      nodes: canvas.nodes,
      edges: canvas.edges,
      direction: canvas.direction ?? 'TB',
    };
  }
  return { nodes: [], edges: [], direction: 'TB' };
}

function createDefaultCanvas(): CanvasState {
  return { diagramType: 'flowchart', nodes: [], edges: [], direction: 'TB' };
}

const initialState: ViewState = {
  views: [],
  activeViewId: null,
  activeCanvas: createDefaultCanvas(),
  nodes: [],
  edges: [],
  direction: 'TB',
  viewport: null,
  consumed: false,
  lastConsumedAt: null,
  canvasSource: null,
  title: null,
  connectionStatus: 'disconnected',
};

export class CanvasViewProvider implements vscode.WebviewViewProvider, vscode.Disposable {
  private view: vscode.WebviewView | null = null;
  private wsClient: WsClient | null = null;
  private workspaceRoot: string | null = null;
  private state: ViewState = { ...initialState };
  private viewDisposables: vscode.Disposable[] = [];
  /** 服务端是否已就绪（失败时下次视图可见会重试） */
  private serverReady = false;
  /** 防止并发重复启动 */
  private loading = false;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly serverManager: ServerManager
  ) {}

  async resolveWebviewView(view: vscode.WebviewView): Promise<void> {
    this.disposeViewListeners();
    this.view = view;

    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview')],
    };

    this.viewDisposables.push(
      view.webview.onDidReceiveMessage((msg: WebviewMessage) => {
        this.handleWebviewMessage(msg);
      }),
      view.onDidDispose(() => {
        this.disposeViewListeners();
        this.view = null;
        this.wsClient?.disconnect();
      }),
      view.onDidChangeVisibility(() => {
        if (view.visible && !this.serverReady) {
          void this.ensureServerAndLoad(view);
        }
      })
    );

    await this.ensureServerAndLoad(view);
  }

  /** 工作区变化时重建连接并重新加载视口 */
  handleWorkspaceChange(): void {
    this.wsClient?.disconnect();
    this.wsClient = null;
    this.workspaceRoot = null;
    this.state = { ...initialState };
    this.serverReady = false;
    if (this.view) {
      void this.ensureServerAndLoad(this.view);
    }
  }

  /** 确保服务端运行后加载画布；无工作区 / 服务端失败时在视口内显示对应提示页 */
  private async ensureServerAndLoad(view: vscode.WebviewView): Promise<void> {
    if (this.loading) return;
    this.loading = true;
    try {
      const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? null;
      if (!workspaceRoot) {
        this.serverReady = false;
        if (this.view === view) {
          view.webview.html = this.getNoWorkspaceHtml();
        }
        return;
      }

      this.ensureWsClient(workspaceRoot);
      await this.serverManager.ensureRunning();
      if (this.view !== view) return;
      this.serverReady = true;
      view.webview.html = this.getWebviewHtml(view.webview);
      if (this.wsClient?.getStatus() === 'disconnected') {
        this.wsClient.connect();
      }
    } catch (e) {
      if (this.view !== view) return;
      this.serverReady = false;
      const message = e instanceof Error ? e.message : String(e);
      this.serverManager.showOutput();
      view.webview.html = this.getErrorHtml(message);
    } finally {
      this.loading = false;
    }
  }

  /** 工作区变化时重建 WebSocket 客户端（URL 携带 workspaceRoot） */
  private ensureWsClient(workspaceRoot: string): void {
    if (this.wsClient && this.workspaceRoot === workspaceRoot) return;
    this.wsClient?.disconnect();
    this.workspaceRoot = workspaceRoot;
    this.wsClient = new WsClient(buildWsUrl(workspaceRoot));
    this.setupWebSocket(this.wsClient);
  }

  private setupWebSocket(client: WsClient): void {
    // 服务端消息 → 转发给 Webview
    client.onMessage((msg: WsServerMessage) => {
      this.handleServerMessage(msg);
    });

    // 连接状态 → 转发给 Webview
    client.onStatusChange((status: ConnectionStatus) => {
      this.state.connectionStatus = status;
      this.postMessage({ type: 'connection_status', payload: status });
    });
  }

  private handleServerMessage(msg: WsServerMessage): void {
    switch (msg.type) {
      case 'canvas_update': {
        // 服务端画布更新（联合类型 CanvasState）
        const canvas = migrateCanvasState(msg.payload);
        this.state.activeCanvas = canvas;
        const derived = deriveGraphFields(canvas);
        this.state.nodes = derived.nodes;
        this.state.edges = derived.edges;
        this.state.direction = derived.direction;
        this.postMessage({ type: 'canvas_update', payload: canvas });
        break;
      }
      case 'consumed_update': {
        const payload = msg.payload;
        this.state.consumed = payload.consumed;
        this.state.lastConsumedAt = payload.lastConsumedAt;
        this.state.canvasSource = payload.canvasSource;
        this.postMessage({ type: 'consumed_update', payload });
        break;
      }
      case 'viewport_update': {
        const payload = msg.payload;
        this.state.viewport = payload.viewport;
        this.postMessage({ type: 'viewport_update', payload });
        break;
      }
      case 'views_update': {
        const payload: ViewsUpdatePayload = msg.payload;
        this.state.views = payload.views;
        this.state.activeViewId = payload.activeViewId;
        this.postMessage({ type: 'views_update', payload });
        break;
      }
      case 'active_view_update': {
        const payload: ActiveViewPayload = msg.payload;
        this.state.activeViewId = payload.viewId;
        const migrated = migrateCanvasState(payload.canvas);
        this.state.activeCanvas = migrated;
        const derived = deriveGraphFields(migrated);
        this.state.nodes = derived.nodes;
        this.state.edges = derived.edges;
        this.state.direction = derived.direction;
        this.state.consumed = payload.consumed.consumed;
        this.state.lastConsumedAt = payload.consumed.lastConsumedAt;
        this.state.canvasSource = payload.consumed.canvasSource;
        this.state.viewport = payload.viewport;
        this.state.title = payload.title;
        this.postMessage({ type: 'active_view_update', payload });
        // 自动展开视口（AI 创建新视图时）
        this.view?.show(true);
        break;
      }
      case 'views_state_update': {
        // 视图列表 + 活动视图内容原子同步
        const payload: ViewsStateUpdatePayload = msg.payload;
        this.state.views = payload.views;
        this.state.activeViewId = payload.activeViewId;
        if (payload.activeView) {
          const av = payload.activeView;
          const migrated = migrateCanvasState(av.canvas);
          this.state.activeCanvas = migrated;
          const derived = deriveGraphFields(migrated);
          this.state.nodes = derived.nodes;
          this.state.edges = derived.edges;
          this.state.direction = derived.direction;
          this.state.consumed = av.consumed.consumed;
          this.state.lastConsumedAt = av.consumed.lastConsumedAt;
          this.state.canvasSource = av.consumed.canvasSource;
          this.state.viewport = av.viewport;
          this.state.title = av.title;
        }
        this.postMessage({ type: 'views_state_update', payload });
        break;
      }
      case 'reconnect_sync': {
        const payload: ReconnectSyncPayload = msg.payload;
        this.state.views = payload.views;
        this.state.activeViewId = payload.activeViewId;
        if (payload.activeView) {
          const av = payload.activeView;
          const migrated = migrateCanvasState(av.canvas);
          this.state.activeCanvas = migrated;
          const derived = deriveGraphFields(migrated);
          this.state.nodes = derived.nodes;
          this.state.edges = derived.edges;
          this.state.direction = derived.direction;
          this.state.consumed = av.consumed.consumed;
          this.state.lastConsumedAt = av.consumed.lastConsumedAt;
          this.state.canvasSource = av.consumed.canvasSource;
          this.state.viewport = av.viewport;
          this.state.title = av.title;
        }
        this.postMessage({ type: 'reconnect_sync', payload });
        break;
      }
    }
  }

  private handleWebviewMessage(msg: WebviewMessage): void {
    // webview 挂载完成通知 → 发送初始状态
    // 解决竞态条件：resolve 时 webview 还没挂载，消息会丢失
    if (msg.type === 'ready') {
      this.sendCurrentState();
      return;
    }

    let wsMsg: WsClientMessage;
    switch (msg.type) {
      case 'canvas_change':
        // canvas_change 携带完整 CanvasState（图结构类型 + 数据图表类型统一出口）
        wsMsg = { type: 'canvas_edit', payload: msg.payload as CanvasState };
        break;
      case 'reset_consumed':
        wsMsg = { type: 'reset_consumed' };
        break;
      case 'viewport_edit': {
        const payload = msg.payload as ViewportPayload;
        // 乐观更新本地视口，避免重连同步时把旧视口覆盖给 webview
        this.state.viewport = payload.viewport;
        wsMsg = { type: 'viewport_edit', payload };
        break;
      }
      case 'switch_view':
        wsMsg = { type: 'switch_view', viewId: msg.viewId! };
        break;
      case 'create_view':
        wsMsg = { type: 'create_view', payload: { title: msg.title ?? null } };
        break;
      case 'close_view':
        wsMsg = { type: 'close_view', viewId: msg.viewId! };
        break;
      case 'rename_view':
        wsMsg = { type: 'rename_view', viewId: msg.viewId!, title: msg.title! };
        break;
      case 'reorder_views':
        wsMsg = { type: 'reorder_views', orderedIds: msg.orderedIds! };
        break;
    }
    this.wsClient?.send(wsMsg);
  }

  /** 发送当前完整状态给 Webview（webview 挂载完成时） */
  private sendCurrentState(): void {
    this.postMessage({
      type: 'reconnect_sync',
      payload: {
        views: this.state.views,
        activeViewId: this.state.activeViewId,
        activeView: this.state.activeViewId ? {
          viewId: this.state.activeViewId,
          canvas: this.state.activeCanvas,
          consumed: {
            consumed: this.state.consumed,
            lastConsumedAt: this.state.lastConsumedAt,
            canvasSource: this.state.canvasSource,
          },
          viewport: this.state.viewport ?? { x: 0, y: 0, zoom: 1 },
          title: this.state.title,
        } : null,
      },
    });
    this.postMessage({
      type: 'connection_status',
      payload: this.state.connectionStatus,
    });
  }

  private postMessage(msg: ExtensionMessage): void {
    void this.view?.webview.postMessage(msg);
  }

  /** 生成 Webview HTML（nonce + CSP + 资源 URI 改写） */
  private getWebviewHtml(webview: vscode.Webview): string {
    const webviewDir = path.join(this.context.extensionUri.fsPath, 'dist', 'webview');
    const indexHtmlPath = path.join(webviewDir, 'index.html');

    if (!fs.existsSync(indexHtmlPath)) {
      return this.getErrorHtml('Webview 未构建。请先运行 pnpm --filter @mermaid2aichat/vscode-extension build:webview');
    }

    let html = fs.readFileSync(indexHtmlPath, 'utf-8');

    const nonce = this.getNonce();
    const cspSource = webview.cspSource;
    const csp = [
      `default-src 'none'`,
      `img-src ${cspSource} https: data:`,
      `style-src ${cspSource} 'unsafe-inline'`,
      `script-src 'nonce-${nonce}' ${cspSource}`,
      `font-src ${cspSource}`,
    ].join('; ');

    html = html.replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="${csp}">`);

    // 替换相对路径为 webview URI
    const assetsDir = vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview', 'assets');
    html = html.replace(/href="\.\/assets\//g, `href="${webview.asWebviewUri(assetsDir).toString()}/`);
    html = html.replace(/src="\.\/assets\//g, `src="${webview.asWebviewUri(assetsDir).toString()}/`);

    // 注入 nonce 到所有 script 标签
    html = html.replace(/<script /g, `<script nonce="${nonce}" `);

    // 注入 vscode API
    const vscodeApiScript = `<script nonce="${nonce}">window.vscode = acquireVsCodeApi();</script>`;
    html = html.replace('</head>', `${vscodeApiScript}</head>`);

    return html;
  }

  private getNoWorkspaceHtml(): string {
    return `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"><title>Mermaid2AIChat</title></head>
<body style="padding: 20px; font-family: sans-serif; color: #333;">
<h2>Mermaid2AIChat</h2>
<p>当前窗口没有打开工作区。</p>
<p>请在编辑器中打开一个文件夹（工作区）后，画布会自动加载。</p>
</body>
</html>`;
  }

  private getErrorHtml(message: string): string {
    return `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"><title>Mermaid2AIChat</title></head>
<body style="padding: 20px; font-family: sans-serif; color: #333;">
<h2>Mermaid2AIChat</h2>
<p style="color: #d32f2f;">${message}</p>
<p>请查看「Mermaid2AIChat Server」输出面板后重试。</p>
</body>
</html>`;
  }

  private getNonce(): string {
    let text = '';
    const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    for (let i = 0; i < 32; i++) {
      text += possible.charAt(Math.floor(Math.random() * possible.length));
    }
    return text;
  }

  private disposeViewListeners(): void {
    this.viewDisposables.forEach((d) => d.dispose());
    this.viewDisposables = [];
  }

  dispose(): void {
    this.disposeViewListeners();
    this.wsClient?.disconnect();
    this.view = null;
  }
}
