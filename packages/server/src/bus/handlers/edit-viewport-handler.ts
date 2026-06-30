/**
 * EditViewportHandler — 编辑视口操作处理
 *
 * 职责：更新 Store 视口 + 广播 viewport_update（排除发送方）
 *
 * 来源：从 ws-server.ts handleMessage viewport_edit 分支提取
 */
import type { IOperationHandler, OperationResult, OperationContext } from '../types.js';
import type { EditViewportOperation } from '../types.js';

export class EditViewportHandler implements IOperationHandler<EditViewportOperation> {
  async handle(op: EditViewportOperation, context: OperationContext): Promise<OperationResult> {
    const { store, broadcastEmitter, workspaceRoot } = context;

    store.getState().updateActiveViewport(op.viewport);

    broadcastEmitter.broadcastViewportUpdate(workspaceRoot, { viewport: op.viewport }, op.excludeClientId);

    return { success: true };
  }
}
