/**
 * 消费状态机 — 状态转换逻辑（仅处理活动视图的状态转换）
 *
 * 状态转换事件:
 * - CONSUME: AI 调用 get_input 成功读取活动视图 → consumed=true
 * - RESET: 用户点击"重新启用" → consumed=false
 * - CANVAS_EDIT: 用户编辑画布 → consumed=false（修复：原设计不重置，导致数据流转断裂）
 *
 * 注意：CREATE_VIEW 不是状态转换，是新视图的初始 ConsumedState 构造，
 * 由 CreateViewHandler 根据源（ai/user）直接构造，不走 reducer。
 */
import type { ConsumedState, CanvasSource } from '@mermaid2aichat/serializer';

export type ConsumedEvent =
  | { type: 'CONSUME' }
  | { type: 'RESET' }
  | { type: 'CANVAS_EDIT' };

export function consumedReducer(state: ConsumedState, event: ConsumedEvent): ConsumedState {
  switch (event.type) {
    case 'CONSUME':
      // AI 成功读取画布，标记为已消费
      return { ...state, consumed: true, lastConsumedAt: Date.now() };

    case 'RESET':
      // 用户主动点击"重新启用"，恢复待消费
      return { ...state, consumed: false, lastConsumedAt: state.lastConsumedAt };

    case 'CANVAS_EDIT':
      // 用户编辑画布 → 产生新内容 → 必须重置为待消费
      // 修复说明：原设计 return state 导致数据流转断裂（用户编辑后AI仍读到"已消费"）
      return { ...state, consumed: false, canvasSource: 'user' as CanvasSource, lastConsumedAt: state.lastConsumedAt };
  }
}
