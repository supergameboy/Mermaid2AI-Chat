/**
 * RenameViewHandler — 重命名视图操作处理
 *
 * 职责：重命名视图 + 根据是否为活动视图选择广播方式
 *
 * 来源：从 ws-server.ts handleMessage rename_view 分支提取
 */
import type { IOperationHandler, OperationResult, OperationContext } from '../types.js';
import type { RenameViewOperation } from '../types.js';

export class RenameViewHandler implements IOperationHandler<RenameViewOperation> {
  async handle(op: RenameViewOperation, context: OperationContext): Promise<OperationResult> {
    const { store, broadcastEmitter, workspaceRoot } = context;

    const prevActiveViewId = store.getState().getActiveViewId();
    store.getState().renameView(op.viewId, op.title);

    // 若重命名的是活动视图，需要广播完整活动视图内容以同步 title
    if (op.viewId === prevActiveViewId) {
      broadcastEmitter.broadcastViewsStateUpdate(workspaceRoot);
    } else {
      broadcastEmitter.broadcastViewsUpdate(workspaceRoot);
    }

    return { success: true };
  }
}
