/**
 * 工作区自动配置 — 项目级 MCP 与项目级 skill
 *
 * 职责：
 * - 幂等写入 <workspace>/.trae/mcp.json 中的 mermaid2aichat 条目，保留其它 server 与未知字段
 * - 工作区缺少 .trae/skills/mermaid2aichat 时，从插件内置副本复制
 *
 * 约束：
 * - 内容未变化不写盘
 * - 已有 mcp.json 无法解析时抛错且不修改文件
 * - 目标 skill 目录已存在时不覆盖
 */
import * as fs from 'fs';
import * as path from 'path';
import type * as vscode from 'vscode';
import { MCP_SERVER_URL } from './constants.js';

const TRAE_DIRNAME = '.trae';
const MCP_FILENAME = 'mcp.json';
const MCP_SERVER_NAME = 'mermaid2aichat';
const SKILL_NAME = 'mermaid2aichat';

export interface ProjectConfigResult {
  /** .trae/mcp.json：created=新建，updated=合并更新，unchanged=内容一致未写盘 */
  mcpConfig: 'created' | 'updated' | 'unchanged';
  /** 项目级 skill：created=已复制，unchanged=目标已存在未覆盖 */
  skill: 'created' | 'unchanged';
}

/** 判断是否为普通 JSON 对象（非数组、非 null） */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * 确保工作区具备项目级 MCP 与 skill 配置
 *
 * @param workspaceRoot 工作区根目录
 * @param extensionPath 插件安装目录（内置 skill 位于 <extensionPath>/dist/skills）
 * @param output 输出面板，用于记录配置动作
 * @throws .trae/mcp.json 无法解析、mcpServers 非对象、内置 skill 源缺失（错误信息含绝对路径）
 */
export async function ensureProjectConfig(
  workspaceRoot: string,
  extensionPath: string,
  output: vscode.OutputChannel
): Promise<ProjectConfigResult> {
  const traeDir = path.join(workspaceRoot, TRAE_DIRNAME);
  const mcpConfig = await ensureMcpConfig(path.join(traeDir, MCP_FILENAME), output);
  const skill = await ensureSkill(extensionPath, traeDir, output);
  return { mcpConfig, skill };
}

async function ensureMcpConfig(
  filePath: string,
  output: vscode.OutputChannel
): Promise<'created' | 'updated' | 'unchanged'> {
  const existed = fs.existsSync(filePath);
  const raw = existed ? await fs.promises.readFile(filePath, 'utf-8') : null;

  let config: Record<string, unknown>;
  if (raw === null) {
    config = { mcpServers: {} };
  } else {
    config = parseMcpConfig(raw, filePath);
  }

  const serversValue = config.mcpServers;
  if (serversValue !== undefined && !isRecord(serversValue)) {
    throw new Error(`无法配置 ${filePath}：mcpServers 必须是 JSON 对象，插件未修改该文件`);
  }
  const servers: Record<string, unknown> = serversValue ?? {};

  const desiredEntry: Record<string, unknown> = { url: MCP_SERVER_URL };
  const currentEntry = servers[MCP_SERVER_NAME];
  if (isRecord(currentEntry) && JSON.stringify(currentEntry) === JSON.stringify(desiredEntry)) {
    output.appendLine(`[Config] ${filePath} 已包含 ${MCP_SERVER_NAME} 配置，跳过写入`);
    return 'unchanged';
  }

  servers[MCP_SERVER_NAME] = desiredEntry;
  config.mcpServers = servers;

  const next = JSON.stringify(config, null, 2) + '\n';
  if (raw === next) {
    output.appendLine(`[Config] ${filePath} 内容未变化，跳过写入`);
    return 'unchanged';
  }

  await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
  await fs.promises.writeFile(filePath, next, 'utf-8');
  output.appendLine(`[Config] 已${existed ? '更新' : '创建'} ${filePath}，写入 ${MCP_SERVER_NAME} → ${MCP_SERVER_URL}`);
  return existed ? 'updated' : 'created';
}

function parseMcpConfig(raw: string, filePath: string): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    throw new Error(`无法解析 ${filePath}：${reason}，插件未修改该文件`);
  }
  if (!isRecord(parsed)) {
    throw new Error(`无法配置 ${filePath}：根节点必须是 JSON 对象，插件未修改该文件`);
  }
  return parsed;
}

async function ensureSkill(
  extensionPath: string,
  traeDir: string,
  output: vscode.OutputChannel
): Promise<'created' | 'unchanged'> {
  const source = path.join(extensionPath, 'dist', 'skills', SKILL_NAME);
  const target = path.join(traeDir, 'skills', SKILL_NAME);

  if (fs.existsSync(target)) {
    output.appendLine(`[Config] ${target} 已存在，保留现有内容`);
    return 'unchanged';
  }
  if (!fs.existsSync(source)) {
    throw new Error(`内置 skill 缺失: ${source}，请重新构建插件（pnpm --filter @mermaid2aichat/vscode-extension build）`);
  }

  await fs.promises.mkdir(path.dirname(target), { recursive: true });
  await copyDirectory(source, target);
  output.appendLine(`[Config] 已复制内置 skill 到 ${target}`);
  return 'created';
}

/** 递归复制目录（逐文件复制，不依赖 fs.cp 的运行时行为差异） */
async function copyDirectory(source: string, target: string): Promise<void> {
  await fs.promises.mkdir(target, { recursive: true });
  const entries = await fs.promises.readdir(source, { withFileTypes: true });
  for (const entry of entries) {
    const sourcePath = path.join(source, entry.name);
    const targetPath = path.join(target, entry.name);
    if (entry.isDirectory()) {
      await copyDirectory(sourcePath, targetPath);
    } else {
      await fs.promises.copyFile(sourcePath, targetPath);
    }
  }
}
