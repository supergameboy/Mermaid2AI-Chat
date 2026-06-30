/**
 * get_input 工具 — 用户 → AI 方向（核心功能）
 * 获取用户在可视化编辑器中绘制的流程图，返回 mermaid 代码
 *
 * 多标签页架构：
 * - 不传 viewId → 读取活动视图（内存读取 + 标记已消费）
 * - 传 viewId → 读取指定视图（磁盘加载 + 不修改消费状态）
 *
 * 改造后职责：解析参数 + 构造 GetInputOperation 委托 MessageBus + 格式化返回
 * 业务逻辑（序列化 + 消费状态机 + 广播）由 GetInputHandler 完成
 *
 * 响应类型:
 * - status: 'success' → 成功读取，返回 mermaid 代码
 * - status: 'already_consumed' → 画布已消费
 * - status: 'empty' → 画布为空
 * - status: 'ai_content' → 画布内容为 AI 生成
 * - status: 'error' → 视图不存在或不支持的图表类型
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { MessageBus } from '../bus/index.js';
import type { GetInputResult } from '../bus/index.js';
import { resolveWorkspaceRoot, type RequestInfoLike } from './workspace-root.js';

export function registerGetInputTool(
  server: McpServer,
  messageBus: MessageBus
): void {
  server.tool(
    'get_input',
    '获取用户在可视化编辑器中绘制的流程图，返回mermaid代码。调用后画布标记为已消费。可选传入 viewId 读取历史视图（不标记已消费）。',
    {
      viewId: z.string().optional().describe('视图ID，不传则读取活动视图'),
      workspaceRoot: z.string().optional().describe(
        '工作区根目录。支持 Unicode；若省略，则从 x-workspace-root header 读取'
      ),
    },
    async ({ viewId, workspaceRoot: workspaceRootArg }, extra) => {
      try {
        const workspaceRoot = resolveWorkspaceRoot(
          { workspaceRoot: workspaceRootArg },
          extra.requestInfo as RequestInfoLike | undefined
        );

        console.log('[get_input] 收到请求, viewId:', viewId ?? 'active');

        // 构造 Operation 委托 MessageBus 处理（业务逻辑由 GetInputHandler 完成）
        const result = await messageBus.dispatch({
          type: 'get_input',
          viewId,
          workspaceRoot,
        });

        if (!result.success) {
          // 程序错误（Handler 未注册等，不应包容）
          return {
            content: [{
              type: 'text' as const,
              text: JSON.stringify({
                status: 'error',
                message: result.error ?? 'MessageBus dispatch 失败',
              }),
            }],
          };
        }

        // Handler 返回的 GetInputResult 已是完整的响应结构，直接透传
        const data = result.data as GetInputResult;
        return {
          content: [{
            type: 'text' as const,
            text: JSON.stringify(data),
          }],
        };
      } catch (err) {
        console.error('[get_input] 工具执行错误:', err);
        throw err;
      }
    }
  );
}
