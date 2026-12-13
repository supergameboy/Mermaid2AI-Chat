/**
 * VSCode/TRAE 插件入口 — 注册视图、命令与工作区自动配置
 *
 * 职责：
 * - 注册右侧视口画布（mermaid2aichat.canvas）；无工作区时视口显示提示页，不空白
 * - 有工作区时自动配置项目级 MCP（.trae/mcp.json）与项目级 skill（.trae/skills/）
 * - 有工作区时后台确保内置服务端运行，使 AI 未打开画布也能调用 MCP
 * - 命令 mermaid2aichat.openPanel：确保服务端后聚焦画布视口
 */
import * as vscode from 'vscode';
import { CanvasViewProvider } from './canvas-view-provider.js';
import { ServerManager } from './server-manager.js';
import { ensureProjectConfig } from './project-config.js';

const VIEW_ID = 'mermaid2aichat.canvas';

let canvasViewProvider: CanvasViewProvider | null = null;
let serverManager: ServerManager | null = null;

export function activate(context: vscode.ExtensionContext): void {
  console.log('[Mermaid2AIChat] 插件已激活');

  const configOutput = vscode.window.createOutputChannel('Mermaid2AIChat');
  context.subscriptions.push(configOutput);

  serverManager = new ServerManager(context.extensionPath);
  context.subscriptions.push(serverManager);

  canvasViewProvider = new CanvasViewProvider(context, serverManager);
  context.subscriptions.push(canvasViewProvider);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(VIEW_ID, canvasViewProvider, {
      webviewOptions: { retainContextWhenHidden: true },
    })
  );

  const setupWorkspace = (workspaceRoot: string): void => {
    // 自动配置项目级 MCP 与 skill
    void ensureProjectConfig(workspaceRoot, context.extensionPath, configOutput)
      .then((result) => {
        configOutput.appendLine(
          `[Config] 完成：mcp.json=${result.mcpConfig}，skill=${result.skill}`
        );
      })
      .catch((e: unknown) => {
        const message = e instanceof Error ? e.message : String(e);
        configOutput.appendLine(`[Config] 自动配置失败：${message}`);
        configOutput.show(true);
        void vscode.window.showWarningMessage(`Mermaid2AIChat 自动配置失败：${message}`);
      });

    // 后台确保服务端运行（失败不打断用户，打开画布时会重试）
    void serverManager?.ensureRunning().catch((e: unknown) => {
      const message = e instanceof Error ? e.message : String(e);
      configOutput.appendLine(`[Server] 激活时启动服务端失败：${message}（打开画布时会重试）`);
    });
  };

  const currentWorkspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  if (currentWorkspaceRoot) {
    setupWorkspace(currentWorkspaceRoot);
  } else {
    configOutput.appendLine('[Config] 当前窗口未打开工作区，跳过自动配置（打开文件夹后会自动执行）');
  }

  // 工作区打开/切换后重新配置并重建视口连接
  context.subscriptions.push(
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      canvasViewProvider?.handleWorkspaceChange();
      const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
      if (workspaceRoot) {
        setupWorkspace(workspaceRoot);
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('mermaid2aichat.openPanel', async () => {
      if (!serverManager) return;

      if (vscode.workspace.workspaceFolders?.[0]) {
        try {
          await serverManager.ensureRunning();
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e);
          serverManager.showOutput();
          void vscode.window.showErrorMessage(`Mermaid2AIChat 服务端启动失败：${message}`);
        }
      }

      // 聚焦右侧视口（视口未解析时会重新触发 resolveWebviewView）
      await vscode.commands.executeCommand(`${VIEW_ID}.focus`);
    })
  );
}

export function deactivate(): void {
  canvasViewProvider = null;
  serverManager = null;
  console.log('[Mermaid2AIChat] 插件已停用');
}
