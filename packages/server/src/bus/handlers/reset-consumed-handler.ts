/**
 * ResetConsumedHandler — 重置消费状态操作处理
 *
 * 职责：触发 RESET 事件 + 广播 consumed_update
 *
 * 来源：从 ws-server.ts handleMessage reset_consumed 分支提取
 */
import type { IOperationHandler, OperationResult, OperationContext } from '../types.js';
import type { ResetConsumedOperation } from '../types.js';
import { consumedReducer } from '../../consumed-state-machine.js';

export class ResetConsumedHandler implements IOperationHandler<ResetConsumedOperation> {
  async handle(op: ResetConsumedOperation, context: OperationContext): Promise<OperationResult> {
    const { store, broadcastEmitter, workspaceRoot } = context;

    const currentState = store.getState().getActiveConsumed();
    const newState = consumedReducer(currentState, { type: 'RESET' });
    store.getState().updateActiveConsumed(newState);

    broadcastEmitter.broadcastConsumedUpdate(workspaceRoot, store.getState().getActiveConsumed());

    return { success: true };
  }
}
