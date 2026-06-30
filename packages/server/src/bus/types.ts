/**
 * MessageBus 类型定义 — Operation 联合类型 + Handler 接口 + OperationContext
 *
 * 架构：
 * - Operation：MCP 工具和 WS 消息的统一抽象（10 种操作）
 * - IOperationHandler：处理特定 Operation 的处理器
 * - OperationContext：Handler 执行时的依赖上下文（store/persistence/broadcastEmitter/loader）
 * - OperationResult：Handler 执行结果
 *
 * 模块边界：仅依赖 serializer + store + persistence + broadcast-emitter，不引用 React
 */
import type { CanvasState, DiagramType, Viewport } from '@mermaid2aichat/serializer';
import type { EditorStoreInstance, ViewContentLoader } from '../store.js';
import type { PersistenceService } from '../persistence.js';
import type { BroadcastEmitter } from './broadcast-emitter.js';

// === Operation 联合类型（10 种操作） ===

export type Operation =
  | CreateViewOperation
  | SwitchViewOperation
  | CloseViewOperation
  | EditCanvasOperation
  | ResetConsumedOperation
  | EditViewportOperation
  | RenameViewOperation
  | ReorderViewsOperation
  | GetInputOperation
  | ListViewsOperation;

// === Operation 类型定义 ===

/** 创建视图（统一 MCP create_view 工具 + WS create_view 消息） */
export interface CreateViewOperation {
  readonly type: 'create_view';
  /** Mermaid 代码（MCP 工具必传；WS 消息为空字符串，使用默认空画布） */
  readonly mermaid: string;
  /** 视图标题 */
  readonly title: string | null;
  /** 图表类型（MCP 工具可能指定；WS 消息为 undefined，使用默认 flowchart） */
  readonly diagramType: DiagramType | undefined;
  readonly workspaceRoot: string;
  /** MCP 会话 ID（source='ai' 时必传；WS 消息为空字符串） */
  readonly sessionId: string;
  /** 视图来源：'ai'（MCP 工具创建）或 'user'（WS 消息创建） */
  readonly source: 'ai' | 'user';
}

/** 切换活动视图 */
export interface SwitchViewOperation {
  readonly type: 'switch_view';
  readonly viewId: string;
  readonly workspaceRoot: string;
}

/** 关闭视图（若关闭活动视图，自动切换到相邻视图） */
export interface CloseViewOperation {
  readonly type: 'close_view';
  readonly viewId: string;
  readonly workspaceRoot: string;
}

/** 编辑画布（用户拖动节点/改 label/增删节点/类型切换） */
export interface EditCanvasOperation {
  readonly type: 'edit_canvas';
  readonly canvas: CanvasState;
  readonly workspaceRoot: string;
  /** 排除发送方客户端（避免回传）；MCP 工具无此字段 */
  readonly excludeClientId?: string;
}

/** 重置消费状态（用户点击"重新启用"） */
export interface ResetConsumedOperation {
  readonly type: 'reset_consumed';
  readonly workspaceRoot: string;
}

/** 编辑视口（用户平移/缩放画布） */
export interface EditViewportOperation {
  readonly type: 'edit_viewport';
  readonly viewport: Viewport;
  readonly workspaceRoot: string;
  /** 排除发送方客户端 */
  readonly excludeClientId?: string;
}

/** 重命名视图 */
export interface RenameViewOperation {
  readonly type: 'rename_view';
  readonly viewId: string;
  readonly title: string;
  readonly workspaceRoot: string;
}

/** 重排序视图 */
export interface ReorderViewsOperation {
  readonly type: 'reorder_views';
  readonly orderedIds: string[];
  readonly workspaceRoot: string;
}

/** 获取用户输入（读取画布 + 标记已消费 + 广播，合并原 ConsumeCanvas 职责） */
export interface GetInputOperation {
  readonly type: 'get_input';
  /** 目标视图 ID；不传则读取活动视图 */
  readonly viewId?: string;
  readonly workspaceRoot: string;
}

/** 列出所有视图（只读查询，不修改状态） */
export interface ListViewsOperation {
  readonly type: 'list_views';
  readonly workspaceRoot: string;
}

// === Handler 接口 ===

/** Handler 执行结果 */
export interface OperationResult<T = unknown> {
  readonly success: boolean;
  readonly data?: T;
  readonly error?: string;
}

/** Operation 处理器接口 */
export interface IOperationHandler<TOp extends Operation = Operation> {
  handle(op: TOp, context: OperationContext): Promise<OperationResult>;
}

/** Handler 执行时的依赖上下文 */
export interface OperationContext {
  /** 工作区 Store 实例 */
  readonly store: EditorStoreInstance;
  /** 持久化服务 */
  readonly persistence: PersistenceService;
  /** 广播发射器 */
  readonly broadcastEmitter: BroadcastEmitter;
  /** 工作区根目录 */
  readonly workspaceRoot: string;
  /** 视图内容加载器（从 WorkspaceContext 获取，Store 和 Handler 共享同一份） */
  readonly loader: ViewContentLoader;
}
