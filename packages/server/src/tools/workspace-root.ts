/**
 * MCP 工具 workspaceRoot 解析器
 *
 * 优先级：
 * 1. tool arguments 中的 workspaceRoot（支持 Unicode，推荐）
 * 2. HTTP header x-workspace-root（兼容旧 Trae IDE 集成；支持 percent-encoded）
 *
 * 校验：
 * - 路径必须存在且可访问，否则返回明确错误
 */
import { existsSync } from 'fs';

export interface RequestInfoLike {
  headers?: Record<string, string | string[] | undefined>;
}

function decodeHeader(value: string): string {
  if (!value.includes('%')) return value;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function getHeaderString(
  requestInfo: RequestInfoLike | undefined,
  name: string
): string | undefined {
  if (!requestInfo?.headers) return undefined;
  const value = requestInfo.headers[name];
  if (Array.isArray(value)) return value[0];
  return value;
}

/**
 * 解析 MCP 工具调用中的 workspaceRoot
 * @param args 工具参数
 * @param requestInfo MCP 请求信息
 * @throws 若未提供 workspaceRoot 则抛出错误
 * @throws 若路径不存在则抛出错误
 */
export function resolveWorkspaceRoot(
  args: { workspaceRoot?: string },
  requestInfo: RequestInfoLike | undefined
): string {
  const fromArgs = args.workspaceRoot?.trim();
  if (fromArgs) {
    if (!existsSync(fromArgs)) {
      throw new Error(`workspaceRoot 路径不存在: ${fromArgs}。请确认工作区根目录路径正确`);
    }
    return fromArgs;
  }

  const fromHeader = getHeaderString(requestInfo, 'x-workspace-root')?.trim();
  if (fromHeader) {
    const decoded = decodeHeader(fromHeader);
    if (!existsSync(decoded)) {
      throw new Error(`workspaceRoot 路径不存在: ${decoded}。请确认工作区根目录路径正确`);
    }
    return decoded;
  }

  throw new Error('Missing workspaceRoot: 请在参数或 x-workspace-root header 中提供工作区根目录');
}
