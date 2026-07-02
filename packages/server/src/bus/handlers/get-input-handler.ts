/**
 * GetInputHandler — 获取用户输入操作处理（合并原 ConsumeCanvas 职责）
 *
 * 职责：
 * 1. 确定目标视图（活动视图 vs 非活动视图）
 * 2. 活动视图：内存读取 + 序列化 + 标记已消费 + 广播 consumed_update
 * 3. 非活动视图：磁盘加载 + 序列化 + 不修改消费状态
 *
 * 来源：从 tools/get-input.ts 提取
 */
import type { IOperationHandler, OperationResult, OperationContext } from '../types.js';
import type { GetInputOperation } from '../types.js';
import type { DiagramType, FlowchartDirection, CanvasSource } from '@mermaid2aichat/serializer';
import { serializeMermaid, isGraphCanvasState, isSequenceCanvasState } from '@mermaid2aichat/serializer';
import { consumedReducer } from '../../consumed-state-machine.js';

/** GetInput Handler 返回数据 */
export interface GetInputResult {
  status: 'success' | 'already_consumed' | 'empty' | 'ai_content' | 'error';
  mermaid?: string;
  viewId: string;
  title: string | null;
  diagramType?: DiagramType;
  /** 图结构类型：节点数 */
  nodeCount?: number;
  /** 图结构类型：边数 */
  edgeCount?: number;
  /** 时序图：参与者数 */
  participantCount?: number;
  /** 时序图：消息数 */
  messageCount?: number;
  direction?: FlowchartDirection;
  canvasSource?: CanvasSource;
  lastConsumedAt?: number | null;
  message?: string;
  note?: string;
}

export class GetInputHandler implements IOperationHandler<GetInputOperation> {
  async handle(op: GetInputOperation, context: OperationContext): Promise<OperationResult<GetInputResult>> {
    const { store, broadcastEmitter, workspaceRoot, loader } = context;
    const state = store.getState();

    // 1. 确定目标视图
    const targetViewId = op.viewId ?? state.getActiveViewId();
    if (!targetViewId) {
      return { success: true, data: { status: 'empty', viewId: '', title: null, message: '无活动视图' } };
    }

    const viewSummary = state.getViewSummary(targetViewId);
    if (!viewSummary) {
      return { success: true, data: { status: 'error', viewId: targetViewId, title: null, message: `视图 ${op.viewId} 不存在` } };
    }

    // 2. 判断是否为活动视图
    const isActiveView = targetViewId === state.getActiveViewId();

    if (isActiveView) {
      return this.handleActiveView(targetViewId, viewSummary.title, store, broadcastEmitter, workspaceRoot, context);
    } else {
      return this.handleInactiveView(targetViewId, viewSummary.title, loader);
    }
  }

  /** 处理活动视图：内存读取 + 标记已消费 + 广播 */
  private handleActiveView(
    targetViewId: string,
    title: string | null,
    store: OperationContext['store'],
    broadcastEmitter: OperationContext['broadcastEmitter'],
    workspaceRoot: string,
    _context: OperationContext,
  ): OperationResult<GetInputResult> {
    const state = store.getState();
    const activeCanvas = state.getActiveCanvas();

    // 支持图结构类型和时序图，其他类型（数据图表/甘特图）不支持 get_input
    if (!isGraphCanvasState(activeCanvas) && !isSequenceCanvasState(activeCanvas)) {
      return { success: true, data: { status: 'error', viewId: targetViewId, title, message: `不支持的图表类型: ${activeCanvas.diagramType}` } };
    }

    const graphCanvas = isGraphCanvasState(activeCanvas) ? activeCanvas : null;
    const sequenceCanvas = isSequenceCanvasState(activeCanvas) ? activeCanvas : null;

    const consumedState = state.getActiveConsumed();

    // 空画布：图结构类型检查 nodes，时序图检查 participants
    const isEmpty = (graphCanvas?.nodes.length ?? 0) === 0
      && (sequenceCanvas?.participants.length ?? 0) === 0;
    if (isEmpty) {
      return { success: true, data: { status: 'empty', viewId: targetViewId, title, message: '画布为空，请先在编辑器中绘制内容' } };
    }

    // 已消费
    if (consumedState.consumed) {
      return { success: true, data: { status: 'already_consumed', viewId: targetViewId, title, lastConsumedAt: consumedState.lastConsumedAt, canvasSource: consumedState.canvasSource, message: '画布已消费，用户需点击重新启用或编辑画布后再次询问' } };
    }

    // AI 生成内容（异常情况）
    if (consumedState.canvasSource === 'ai') {
      return { success: true, data: { status: 'ai_content', viewId: targetViewId, title, lastConsumedAt: consumedState.lastConsumedAt, message: '画布当前内容为AI生成，如需分析请先编辑画布' } };
    }

    // 成功读取：序列化 + 标记已消费 + 广播
    const serializeResult = serializeMermaid(activeCanvas);
    const newState = consumedReducer(consumedState, { type: 'CONSUME' });
    store.getState().updateActiveConsumed(newState);
    broadcastEmitter.broadcastConsumedUpdate(workspaceRoot, store.getState().getActiveConsumed());

    return {
      success: true,
      data: {
        status: 'success',
        mermaid: serializeResult.mermaid,
        viewId: targetViewId,
        title,
        diagramType: activeCanvas.diagramType,
        nodeCount: graphCanvas?.nodes.length ?? 0,
        edgeCount: graphCanvas?.edges.length ?? 0,
        participantCount: sequenceCanvas?.participants.length ?? 0,
        messageCount: sequenceCanvas?.messages.length ?? 0,
        direction: graphCanvas?.direction,
        canvasSource: consumedState.canvasSource,
      },
    };
  }

  /** 处理非活动视图：磁盘加载 + 不修改消费状态 */
  private async handleInactiveView(
    targetViewId: string,
    title: string | null,
    loader: OperationContext['loader'],
  ): Promise<OperationResult<GetInputResult>> {
    const content = await loader.loadViewContent(targetViewId);
    if (!content) {
      return { success: true, data: { status: 'error', viewId: targetViewId, title, message: `视图内容加载失败` } };
    }

    // 检查消费状态（仅查询，不修改）
    if (content.consumed.consumed) {
      return { success: true, data: { status: 'already_consumed', viewId: targetViewId, title, lastConsumedAt: content.consumed.lastConsumedAt, canvasSource: content.consumed.canvasSource, message: `视图 ${title ?? targetViewId} 已消费` } };
    }

    // AI 生成内容：提示用户先编辑
    if (content.consumed.canvasSource === 'ai') {
      return { success: true, data: { status: 'ai_content', viewId: targetViewId, title, lastConsumedAt: content.consumed.lastConsumedAt, canvasSource: 'ai', message: `视图 ${title ?? targetViewId} 内容为AI生成，如需分析请先编辑` } };
    }

    // 成功读取（不标记已消费，不广播）
    const serializeResult = serializeMermaid(content.canvas);
    const graphCanvas = isGraphCanvasState(content.canvas) ? content.canvas : null;
    const sequenceCanvas = isSequenceCanvasState(content.canvas) ? content.canvas : null;
    return {
      success: true,
      data: {
        status: 'success',
        mermaid: serializeResult.mermaid,
        viewId: targetViewId,
        title,
        diagramType: content.canvas.diagramType,
        nodeCount: graphCanvas?.nodes.length ?? 0,
        edgeCount: graphCanvas?.edges.length ?? 0,
        participantCount: sequenceCanvas?.participants.length ?? 0,
        messageCount: sequenceCanvas?.messages.length ?? 0,
        direction: graphCanvas?.direction,
        canvasSource: content.consumed.canvasSource,
        note: '读取非活动视图，未标记已消费',
      },
    };
  }
}
