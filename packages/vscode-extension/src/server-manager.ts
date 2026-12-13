/**
 * ServerManager — 管理内置 MCP 服务端进程生命周期
 *
 * 职责：
 * - 检查服务端是否已运行（健康检查），复用现有实例
 * - 未运行时从插件安装目录启动内置服务端（dist/server.js）
 * - 等待服务端就绪
 * - 插件卸载时终止子进程（仅限由本插件启动的实例）
 *
 * 启动方式：process.execPath + ELECTRON_RUN_AS_NODE=1，不依赖 pnpm 或用户工作区
 *
 * 日志输出到 VSCode OutputChannel，便于调试
 */
import * as vscode from 'vscode';
import * as cp from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import * as http from 'http';
import { HEALTH_URL } from './constants.js';

const HEALTH_TIMEOUT_MS = 1000;
const READY_TIMEOUT_MS = 20000;
const READY_POLL_INTERVAL_MS = 500;

export class ServerManager implements vscode.Disposable {
  private childProcess: cp.ChildProcess | null = null;
  private readonly outputChannel: vscode.OutputChannel;
  private readonly serverScriptPath: string;
  /** 是否由本插件启动（决定 dispose 时是否终止） */
  private managedByUs = false;
  /** 并发调用去重：同一时刻只允许一次启动流程 */
  private ensurePromise: Promise<void> | null = null;
  /** 外部实例复用日志只记一次，避免每次 ensureRunning 重复刷屏 */
  private reuseLogged = false;

  constructor(private readonly extensionPath: string) {
    this.serverScriptPath = path.join(extensionPath, 'dist', 'server.js');
    this.outputChannel = vscode.window.createOutputChannel('Mermaid2AIChat Server');
  }

  /**
   * 确保服务端正在运行（并发调用共享同一次启动流程）
   * - 已运行（外部或之前启动）→ 复用，不管理生命周期
   * - 未运行 → 启动内置服务端并等待就绪
   */
  ensureRunning(): Promise<void> {
    if (!this.ensurePromise) {
      this.ensurePromise = this.doEnsureRunning().finally(() => {
        this.ensurePromise = null;
      });
    }
    return this.ensurePromise;
  }

  private async doEnsureRunning(): Promise<void> {
    // 1. 检查是否已运行
    const running = await this.checkHealth();
    if (running) {
      this.managedByUs = false;
      if (!this.reuseLogged) {
        this.outputChannel.appendLine('[Server] 服务端已在运行（外部启动），复用现有实例');
        this.reuseLogged = true;
      }
      return;
    }

    // 2. 校验内置服务端产物
    if (!fs.existsSync(this.serverScriptPath)) {
      throw new Error(
        `内置服务端缺失: ${this.serverScriptPath}，请重新构建插件（pnpm --filter @mermaid2aichat/vscode-extension build）`
      );
    }

    // 3. 启动子进程并等待就绪
    this.outputChannel.appendLine('[Server] 启动内置服务端子进程...');
    this.outputChannel.show(true);
    this.managedByUs = true;
    this.startProcess();
    await this.waitForReady();
  }

  private startProcess(): void {
    // 扩展宿主进程即 TRAE CN 可执行文件，ELECTRON_RUN_AS_NODE 使其以纯 Node 运行服务端脚本
    this.childProcess = cp.spawn(process.execPath, [this.serverScriptPath], {
      cwd: this.extensionPath,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    this.childProcess.stdout?.on('data', (data: Buffer) => {
      this.outputChannel.append(data.toString());
    });

    this.childProcess.stderr?.on('data', (data: Buffer) => {
      this.outputChannel.append(data.toString());
    });

    this.childProcess.on('exit', (code, signal) => {
      this.outputChannel.appendLine(
        `[Server] 子进程退出 code=${code} signal=${signal ?? 'null'}`
      );
      this.childProcess = null;
    });

    this.childProcess.on('error', (err) => {
      this.outputChannel.appendLine(`[Server] 子进程错误: ${err.message}`);
      this.childProcess = null;
    });
  }

  /** 健康检查 — 返回 true 表示服务端正在运行 */
  private checkHealth(): Promise<boolean> {
    return new Promise((resolve) => {
      const req = http.get(HEALTH_URL, (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      });
      req.on('error', () => resolve(false));
      req.setTimeout(HEALTH_TIMEOUT_MS, () => {
        req.destroy();
        resolve(false);
      });
    });
  }

  /** 轮询健康检查直到服务端就绪或超时 */
  private async waitForReady(): Promise<void> {
    const start = Date.now();
    while (Date.now() - start < READY_TIMEOUT_MS) {
      if (await this.checkHealth()) {
        this.outputChannel.appendLine('[Server] 服务端就绪 ✓');
        return;
      }
      await new Promise((r) => setTimeout(r, READY_POLL_INTERVAL_MS));
    }
    throw new Error(
      `服务端在 ${READY_TIMEOUT_MS / 1000}s 内未就绪，请查看"Mermaid2AIChat Server"输出面板`
    );
  }

  /** 显示输出面板（供用户查看日志） */
  showOutput(): void {
    this.outputChannel.show(true);
  }

  dispose(): void {
    if (this.childProcess && this.managedByUs) {
      this.outputChannel.appendLine('[Server] 停止服务端子进程');
      this.childProcess.kill();
      this.childProcess = null;
    }
    this.outputChannel.dispose();
  }
}
