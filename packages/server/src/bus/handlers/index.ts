/**
 * Handler 注册入口 — 将所有 Handler 注册到 MessageBus
 *
 * 模块边界：仅依赖 bus/types.ts + 各 Handler，不引用 React
 */
import type { MessageBus } from '../message-bus.js';
import { EditCanvasHandler } from './edit-canvas-handler.js';
import { ResetConsumedHandler } from './reset-consumed-handler.js';
import { EditViewportHandler } from './edit-viewport-handler.js';
import { CreateViewHandler } from './create-view-handler.js';
import { SwitchViewHandler } from './switch-view-handler.js';
import { CloseViewHandler } from './close-view-handler.js';
import { RenameViewHandler } from './rename-view-handler.js';
import { ReorderViewsHandler } from './reorder-views-handler.js';
import { GetInputHandler } from './get-input-handler.js';
import { ListViewsHandler } from './list-views-handler.js';

/**
 * 注册所有 Handler 到 MessageBus
 * @param bus MessageBus 实例
 */
export function registerHandlers(bus: MessageBus): void {
  bus.register('edit_canvas', new EditCanvasHandler());
  bus.register('reset_consumed', new ResetConsumedHandler());
  bus.register('edit_viewport', new EditViewportHandler());
  bus.register('create_view', new CreateViewHandler());
  bus.register('switch_view', new SwitchViewHandler());
  bus.register('close_view', new CloseViewHandler());
  bus.register('rename_view', new RenameViewHandler());
  bus.register('reorder_views', new ReorderViewsHandler());
  bus.register('get_input', new GetInputHandler());
  bus.register('list_views', new ListViewsHandler());
}
