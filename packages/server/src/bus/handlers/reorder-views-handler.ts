/**
 * ReorderViewsHandler — 重排序视图操作处理
 *
 * 职责：重排序视图 + 广播 views_update
 *
 * 来源：从 ws-server.ts handleMessage reorder_views 分支提取
 */
import type { IOperationHandler, OperationResult, OperationContext } from '../types.js';
import type { ReorderViewsOperation } from '../types.js';

export class ReorderViewsHandler implements IOperationHandler<ReorderViewsOperation> {
  async handle(op: ReorderViewsOperation, context: OperationContext): Promise<OperationResult> {
    const { store, broadcastEmitter, workspaceRoot } = context;

    store.getState().reorderViews(op.orderedIds);
    broadcastEmitter.broadcastViewsUpdate(workspaceRoot);

    return { success: true };
  }
}
