/**
 * create_view 工具 — AI → 用户方向
 * 将 mermaid 代码渲染为可视化画布并展示给用户
 *
 * 多标签页架构：每次调用创建新标签页，不覆盖已有视图
 * 多图表类型：支持 12 种 Mermaid 图表类型，可通过 diagramType 参数显式指定
 *
 * 改造后职责：解析参数 + 构造 CreateViewOperation 委托 MessageBus + 格式化返回
 * 业务逻辑（解析 mermaid + 创建视图 + 持久化 + 广播）由 CreateViewHandler 完成
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { DiagramType } from '@mermaid2aichat/serializer';
import type { MessageBus } from '../bus/index.js';
import type { CreateViewResult } from '../bus/index.js';
import { resolveWorkspaceRoot, type RequestInfoLike } from './workspace-root.js';

/** 获取或创建 sessionId 的函数类型 */
type GetSessionIdFn = (server: McpServer) => string;

/** 所有支持的图表类型（用于 zod schema enum） */
const DIAGRAM_TYPES: DiagramType[] = [
  'flowchart', 'sequenceDiagram', 'classDiagram', 'erDiagram',
  'mindmap', 'stateDiagram', 'architecture',
  'gantt', 'pie', 'timeline', 'quadrantChart', 'xychart',
];

export function registerCreateViewTool(
  server: McpServer,
  messageBus: MessageBus,
  getSessionId: GetSessionIdFn
): void {
  server.tool(
    'create_view',
    '将mermaid代码渲染为可视化画布并展示给用户。支持12种图表类型（flowchart/sequenceDiagram/classDiagram/erDiagram/mindmap/stateDiagram/architecture/gantt/pie/timeline/quadrantChart/xychart）。每次调用创建新标签页，不覆盖已有视图。',
    {
      mermaid: z.string().describe('Mermaid 代码，例如: flowchart TD\n  A[开始] --> B[结束]'),
      title: z.string().optional().describe('可选的图表标题'),
      diagramType: z.enum(DIAGRAM_TYPES as [DiagramType, ...DiagramType[]]).optional().describe(
        '图表类型。如不指定，将根据 mermaid 代码自动检测'
      ),
      workspaceRoot: z.string().optional().describe(
        '工作区根目录。支持 Unicode；若省略，则从 x-workspace-root header 读取'
      ),
    },
    async ({ mermaid, title, diagramType, workspaceRoot: workspaceRootArg }, extra) => {
      try {
        const workspaceRoot = resolveWorkspaceRoot(
          { workspaceRoot: workspaceRootArg },
          extra.requestInfo as RequestInfoLike | undefined
        );

        const sessionId = getSessionId(server);

        console.log('[create_view] 收到请求, title:', title, 'diagramType:', diagramType ?? 'auto', 'mermaid长度:', mermaid.length);

        // 构造 Operation 委托 MessageBus 处理（业务逻辑由 CreateViewHandler 完成）
        const result = await messageBus.dispatch({
          type: 'create_view',
          mermaid,
          title: title ?? null,
          diagramType,
          workspaceRoot,
          sessionId,
          source: 'ai',
        });

        if (!result.success) {
          // 失败：解析失败或 createView 超限
          const data = result.data as CreateViewResult | undefined;
          const parseErrors = data?.parseErrors ?? [];
          return {
            content: [{
              type: 'text' as const,
              text: JSON.stringify({
                success: false,
                message: result.error,
                ...(parseErrors.length > 0 ? { errors: parseErrors } : {}),
              }),
            }],
          };
        }

        const data = result.data as CreateViewResult;

        console.log('[create_view] 完成, viewId:', data.viewId, 'diagramType:', data.diagramType, '已广播到客户端');

        return {
          content: [{
            type: 'text' as const,
            text: JSON.stringify({
              success: true,
              message: '已创建新标签页并展示给用户',
              viewId: data.viewId,
              title: title ?? null,
              diagramType: data.diagramType,
              nodeCount: data.nodeCount,
              edgeCount: data.edgeCount,
              sessionId,
              ...(data.parseErrors.length > 0 ? { warnings: data.parseErrors } : {}),
            }),
          }],
        };
      } catch (err) {
        console.error('[create_view] 工具执行错误:', err);
        throw err;
      }
    }
  );
}
