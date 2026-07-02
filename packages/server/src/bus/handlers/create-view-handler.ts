/**
 * CreateViewHandler — 创建视图操作处理（统一 MCP create_view 工具 + WS create_view 消息）
 *
 * 职责：
 * 1. 解析 mermaid 代码（source='ai' 时；source='user' 时使用默认空画布）
 * 2. 保存旧活动视图内容到磁盘
 * 3. 创建新视图
 * 4. 保存新视图内容到磁盘
 * 5. 广播 views_state_update
 *
 * 来源：从 ws-server.ts handleMessage create_view 分支 + tools/create-view.ts 统一提取
 */
import type { IOperationHandler, OperationResult, OperationContext } from '../types.js';
import type { CreateViewOperation } from '../types.js';
import type { CanvasState, DiagramType, ParseError } from '@mermaid2aichat/serializer';
import { parseMermaid, detectDiagramType, isGraphCanvasState, isSequenceCanvasState } from '@mermaid2aichat/serializer';

/** CreateView Handler 返回数据（解析失败时仅含 parseErrors） */
export interface CreateViewResult {
  viewId?: string;
  diagramType?: DiagramType;
  /** 图结构类型：节点数 */
  nodeCount?: number;
  /** 图结构类型：边数 */
  edgeCount?: number;
  /** 时序图：参与者数 */
  participantCount?: number;
  /** 时序图：消息数 */
  messageCount?: number;
  /** 解析警告（非致命错误） */
  parseErrors: ParseError[];
}

/** 默认空画布（flowchart 类型，WS create_view 消息使用） */
function createEmptyCanvas(): CanvasState {
  return { diagramType: 'flowchart', nodes: [], edges: [], direction: 'TD' };
}

export class CreateViewHandler implements IOperationHandler<CreateViewOperation> {
  async handle(op: CreateViewOperation, context: OperationContext): Promise<OperationResult<CreateViewResult>> {
    const { store, broadcastEmitter, workspaceRoot, loader } = context;
    const state = store.getState();

    // 1. 解析 mermaid 代码
    // source='ai' 且 mermaid 非空：解析 MCP 工具传入的代码
    // source='user' 或 mermaid 为空：使用默认空画布（WS 消息创建空视图）
    let canvas: CanvasState;
    let parseErrors: ParseError[] = [];

    if (op.source === 'ai' && op.mermaid) {
      const detectedType = op.diagramType ?? detectDiagramType(op.mermaid) ?? 'flowchart';
      const parseResult = parseMermaid(op.mermaid, { diagramType: detectedType });
      canvas = parseResult.canvas;
      parseErrors = parseResult.errors;

      // 解析失败且无有效数据 → 返回错误
      // 图结构类型检查 nodes.length，时序图检查 participants.length
      const graphCanvas = isGraphCanvasState(canvas) ? canvas : null;
      const sequenceCanvas = isSequenceCanvasState(canvas) ? canvas : null;
      const hasValidData = (graphCanvas?.nodes.length ?? 0) > 0
        || (sequenceCanvas?.participants.length ?? 0) > 0;
      if (!parseResult.success && !hasValidData && canvas.diagramType === detectedType) {
        return { success: false, error: 'Mermaid代码解析失败', data: { parseErrors } };
      }
    } else {
      canvas = createEmptyCanvas();
    }

    // 2. 保存旧活动视图内容到磁盘（防止内容丢失）
    if (state.activeViewId) {
      await loader.saveViewContent(state.activeViewId, {
        canvas: state.activeCanvas,
        consumed: state.activeConsumed,
        viewport: state.activeViewport,
      });
    }

    // 3. 创建新视图
    // source='ai'：consumed=true（AI 生成内容已消费）；source='user'：consumed=false（用户创建空画布）
    const consumed = op.source === 'ai'
      ? { consumed: true, canvasSource: 'ai' as 'ai', lastConsumedAt: Date.now() }
      : { consumed: false, canvasSource: null as null, lastConsumedAt: null };

    let viewId: string;
    try {
      viewId = state.createView({
        title: op.title,
        source: op.source,
        sessionId: op.source === 'ai' ? op.sessionId : null,
        canvas,
        consumed,
        viewport: { x: 0, y: 0, zoom: 1 },
      });
    } catch (err) {
      // createView 超限（MAX_VIEWS）会抛异常
      return { success: false, error: (err as Error).message };
    }

    // 4. 保存新视图内容到磁盘
    await loader.saveViewContent(viewId, {
      canvas,
      consumed,
      viewport: { x: 0, y: 0, zoom: 1 },
    });

    // 5. 广播视图列表 + 活动视图完整内容
    broadcastEmitter.broadcastViewsStateUpdate(workspaceRoot);

    // 统计节点/边数（图结构类型）或参与者/消息数（时序图）
    const graphCanvas = isGraphCanvasState(canvas) ? canvas : null;
    const sequenceCanvas = isSequenceCanvasState(canvas) ? canvas : null;
    return {
      success: true,
      data: {
        viewId,
        diagramType: canvas.diagramType,
        nodeCount: graphCanvas?.nodes.length ?? 0,
        edgeCount: graphCanvas?.edges.length ?? 0,
        participantCount: sequenceCanvas?.participants.length ?? 0,
        messageCount: sequenceCanvas?.messages.length ?? 0,
        parseErrors,
      },
    };
  }
}
