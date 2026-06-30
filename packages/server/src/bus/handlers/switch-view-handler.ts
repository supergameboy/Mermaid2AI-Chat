/**
 * SwitchViewHandler — 切换活动视图操作处理
 *
 * 职责：异步加载目标视图内容 + 广播 views_state_update
 *
 * 来源：从 ws-server.ts handleMessage switch_view 分支提取
 */
import type { IOperationHandler, OperationResult, OperationContext } from '../types.js';
import type { SwitchViewOperation } from '../types.js';

export class SwitchViewHandler implements IOperationHandler<SwitchViewOperation> {
  async handle(op: SwitchViewOperation, context: OperationContext): Promise<OperationResult> {
    const { store, broadcastEmitter, workspaceRoot, loader } = context;

    const switched = await store.getState().switchView(op.viewId, loader);
    if (!switched) {
      // 未切换（无效的 viewId 或已是活动视图）
      return { success: false, error: '视图切换失败（无效的 viewId 或已是活动视图）' };
    }

    broadcastEmitter.broadcastViewsStateUpdate(workspaceRoot);
    return { success: true };
  }
}
