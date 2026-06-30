/**
 * CloseViewHandler — 关闭视图操作处理
 *
 * 职责：关闭视图 + 根据活动视图是否切换选择广播方式
 *
 * 来源：从 ws-server.ts handleMessage close_view 分支提取
 */
import type { IOperationHandler, OperationResult, OperationContext } from '../types.js';
import type { CloseViewOperation } from '../types.js';

export class CloseViewHandler implements IOperationHandler<CloseViewOperation> {
  async handle(op: CloseViewOperation, context: OperationContext): Promise<OperationResult> {
    const { store, broadcastEmitter, workspaceRoot, loader } = context;

    const prevActiveViewId = store.getState().getActiveViewId();
    await store.getState().closeView(op.viewId, loader);
    const currActiveViewId = store.getState().getActiveViewId();

    // 若活动视图切换（关闭的是活动视图），使用原子广播同步完整状态
    if (prevActiveViewId !== currActiveViewId) {
      broadcastEmitter.broadcastViewsStateUpdate(workspaceRoot);
    } else {
      broadcastEmitter.broadcastViewsUpdate(workspaceRoot);
    }

    return { success: true };
  }
}
