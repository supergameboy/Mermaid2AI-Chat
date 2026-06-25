/**
 * list_views 工具 — 列出当前所有视图（标签页）
 *
 * 包括 AI 输出历史和用户手动创建的视图
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { ViewSummary } from '@mermaid2aichat/serializer';
import type { WorkspaceRegistry } from '../workspace-registry.js';
import { resolveWorkspaceRoot, type RequestInfoLike } from './workspace-root.js';

/** 格式化视图标题（无标题时生成默认标题，与 TabBar 保持一致） */
function formatViewTitle(view: ViewSummary): string {
  if (view.title) return view.title;
  const date = new Date(view.createdAt);
  const timeStr = `${date.getMonth() + 1}-${date.getDate()} ${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
  return view.source === 'ai' ? `AI输出 ${timeStr}` : `新建视图 ${timeStr}`;
}

export function registerListViewsTool(
  server: McpServer,
  registry: WorkspaceRegistry
): void {
  server.tool(
    'list_views',
    '列出当前所有视图（标签页），包括AI输出历史和用户手动创建的视图。',
    {
      workspaceRoot: z.string().optional().describe(
        '工作区根目录。支持 Unicode；若省略，则从 x-workspace-root header 读取'
      ),
    },
    async ({ workspaceRoot: workspaceRootArg }, extra) => {
      const workspaceRoot = resolveWorkspaceRoot(
        { workspaceRoot: workspaceRootArg },
        extra.requestInfo as RequestInfoLike | undefined
      );

      const { store } = await registry.getOrCreate(workspaceRoot);
      const storeState = store.getState();

      const views = storeState.getViews();
      const activeViewId = storeState.getActiveViewId();

      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify({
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
          }),
        }],
      };
    }
  );
}
