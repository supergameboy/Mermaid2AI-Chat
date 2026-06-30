/**
 * list_views 工具 — 列出当前所有视图（标签页）
 *
 * 包括 AI 输出历史和用户手动创建的视图
 *
 * 改造后职责：解析参数 + 构造 ListViewsOperation 委托 MessageBus + 格式化返回
 * 业务逻辑（读取 Store + 格式化标题）由 ListViewsHandler 完成
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { MessageBus } from '../bus/index.js';
import type { ListViewsResult } from '../bus/index.js';
import { resolveWorkspaceRoot, type RequestInfoLike } from './workspace-root.js';

export function registerListViewsTool(
  server: McpServer,
  messageBus: MessageBus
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

      // 构造 Operation 委托 MessageBus 处理（业务逻辑由 ListViewsHandler 完成）
      const result = await messageBus.dispatch({
        type: 'list_views',
        workspaceRoot,
      });

      if (!result.success) {
        return {
          content: [{
            type: 'text' as const,
            text: JSON.stringify({
              success: false,
              message: result.error,
            }),
          }],
        };
      }

      // Handler 返回的 ListViewsResult 已是完整的响应结构，直接透传
      const data = result.data as ListViewsResult;
      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify(data),
        }],
      };
    }
  );
}
