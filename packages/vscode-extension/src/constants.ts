/**
 * 服务端地址常量 — 端口改动只需改此处
 */
export const SERVER_HOST = 'localhost';
export const SERVER_PORT = 14514;

/** 健康检查端点 */
export const HEALTH_URL = `http://${SERVER_HOST}:${SERVER_PORT}/health`;

/** MCP Streamable HTTP 端点（写入项目级 .trae/mcp.json） */
export const MCP_SERVER_URL = `http://${SERVER_HOST}:${SERVER_PORT}/mcp`;

/** WebSocket 地址 — 携带工作区根目录，服务端据此路由工作区数据 */
export function buildWsUrl(workspaceRoot: string): string {
  return `ws://${SERVER_HOST}:${SERVER_PORT}/ws?workspaceRoot=${encodeURIComponent(workspaceRoot)}`;
}
