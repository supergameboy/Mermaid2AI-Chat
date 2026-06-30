/**
 * ListViewsHandler — 列出所有视图操作处理（只读查询）
 *
 * 职责：读取 Store 视图列表 + 格式化标题
 *
 * 来源：从 tools/list-views.ts 提取
 */
import type { IOperationHandler, OperationResult, OperationContext } from '../types.js';
import type { ListViewsOperation } from '../types.js';
import type { DiagramType, ViewSource, ViewSummary } from '@mermaid2aichat/serializer';

/** ListViews Handler 返回的视图项 */
export interface ListViewsResultView {
  id: string;
  title: string | null;
  displayTitle: string;
  diagramType: DiagramType;
  createdAt: number;
  updatedAt: number;
  sessionId: string | null;
  source: ViewSource;
  isActive: boolean;
}

/** ListViews Handler 返回数据 */
export interface ListViewsResult {
  views: ListViewsResultView[];
  activeViewId: string | null;
  totalCount: number;
}

/** 格式化视图标题（无标题时生成默认标题，与 TabBar 保持一致） */
function formatViewTitle(view: ViewSummary): string {
  if (view.title) return view.title;
  const date = new Date(view.createdAt);
  const timeStr = `${date.getMonth() + 1}-${date.getDate()} ${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
  return view.source === 'ai' ? `AI输出 ${timeStr}` : `新建视图 ${timeStr}`;
}

export class ListViewsHandler implements IOperationHandler<ListViewsOperation> {
  async handle(op: ListViewsOperation, context: OperationContext): Promise<OperationResult<ListViewsResult>> {
    const { store } = context;
    const state = store.getState();
    const views = state.getViews();
    const activeViewId = state.getActiveViewId();

    return {
      success: true,
      data: {
        views: views.map((v) => ({
          id: v.id,
          title: v.title,
          displayTitle: formatViewTitle(v),
          diagramType: v.diagramType,
          createdAt: v.createdAt,
          updatedAt: v.updatedAt,
          sessionId: v.sessionId,
          source: v.source,
          isActive: v.id === activeViewId,
        })),
        activeViewId,
        totalCount: views.length,
      },
    };
  }
}
