/**
 * EditCanvasHandler — 编辑画布操作处理
 *
 * 职责：更新 Store 画布 + 重置 consumed + 广播 canvas_update/consumed_update/views_update
 *
 * 来源：从 ws-server.ts handleMessage canvas_edit 分支提取
 */
import type { IOperationHandler, OperationResult, OperationContext } from '../types.js';
import type { EditCanvasOperation } from '../types.js';
import { migrateCanvasState, isGraphCanvasState } from '@mermaid2aichat/serializer';
import { consumedReducer } from '../../consumed-state-machine.js';

export class EditCanvasHandler implements IOperationHandler<EditCanvasOperation> {
  async handle(op: EditCanvasOperation, context: OperationContext): Promise<OperationResult> {
    const { store, broadcastEmitter, workspaceRoot } = context;

    // 迁移画布状态（兼容旧格式）
    const payload = migrateCanvasState(op.canvas);
    const state = store.getState();
    const oldDiagramType = state.getActiveCanvas().diagramType;
    const typeChanged = payload.diagramType !== oldDiagramType;

    // 图结构类型且类型未变：部分更新；否则全量替换
    if (isGraphCanvasState(payload) && !typeChanged) {
      state.updateActiveCanvas({
        nodes: payload.nodes,
        edges: payload.edges,
        direction: payload.direction,
        metadata: payload.metadata,
        rawCode: payload.rawCode,
        needsLayout: payload.needsLayout,
      });
    } else {
      state.updateActiveCanvasState(payload);
    }

    // CANVAS_EDIT 事件重置 consumed
    const currentState = store.getState().getActiveConsumed();
    const newState = consumedReducer(currentState, { type: 'CANVAS_EDIT' });
    store.getState().updateActiveConsumed(newState);

    // 广播（排除发送方）
    broadcastEmitter.broadcastCanvasUpdate(workspaceRoot, store.getState().getActiveCanvas(), op.excludeClientId);
    broadcastEmitter.broadcastConsumedUpdate(workspaceRoot, store.getState().getActiveConsumed());
    if (typeChanged) {
      broadcastEmitter.broadcastViewsUpdate(workspaceRoot);
    }

    return { success: true };
  }
}
