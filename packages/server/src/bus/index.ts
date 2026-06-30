/**
 * bus 目录入口 — 导出 MessageBus 公共 API
 *
 * 模块边界：bus 目录是 server 内部的 Command Bus，不对外暴露
 */
export type {
  Operation,
  CreateViewOperation,
  SwitchViewOperation,
  CloseViewOperation,
  EditCanvasOperation,
  ResetConsumedOperation,
  EditViewportOperation,
  RenameViewOperation,
  ReorderViewsOperation,
  GetInputOperation,
  ListViewsOperation,
  OperationResult,
  IOperationHandler,
  OperationContext,
} from './types.js';

export type { BroadcastEmitter, WsBroadcastPort } from './broadcast-emitter.js';
export { BroadcastEmitterImpl, createBroadcastEmitter } from './broadcast-emitter.js';

export type { MessageBus } from './message-bus.js';
export { MessageBusImpl, createMessageBus } from './message-bus.js';

export { registerHandlers } from './handlers/index.js';

// === Handler 返回数据类型（tools 改造后需要消费这些类型） ===
export type { CreateViewResult } from './handlers/create-view-handler.js';
export type { GetInputResult } from './handlers/get-input-handler.js';
export type { ListViewsResult, ListViewsResultView } from './handlers/list-views-handler.js';
