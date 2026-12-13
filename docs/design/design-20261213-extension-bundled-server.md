# 插件内置服务端设计文档

## 状态
[已执行]

## 背景

插件打开面板前会调用 `ServerManager.ensureRunning()`，当前实现是在**当前工作区根目录**执行：

```
pnpm --filter @mermaid2aichat/server start
```

这要求用户工作区恰好是本仓库（pnpm workspace）。实际使用中在工作区 `E:\skills` 打开插件时，输出面板报：

```
[Server] 启动服务端子进程...
No projects matched the filters in "e:\skills"
[Server] 子进程退出 code=0 signal=null
```

20 秒后健康检查超时，插件弹“服务端启动失败”，画布不可用。

根因是架构层面的：插件把服务端寄生在用户工作区里，而不是自带服务端。服务端本身与工作区无关——工作区通过 WebSocket 查询参数 `workspaceRoot`、MCP 请求头 `x-workspace-root` 或工具参数逐请求传入，视图数据写入 `<workspaceRoot>/.mermaid2aichat/`。因此插件应当把服务端作为自己的运行产物随插件分发。

已验证的两个前提：

| 验证项 | 结果 |
|--------|------|
| server 打单文件 | esbuild 打包 `packages/server/src/index.ts` 产出 3.0 MB CJS 单文件，无告警；测试进程启动后 `GET /health` 返回 `200 {"status":"ok",...}`，进程已停止 |
| TRAE CN 自带 Node | `ELECTRON_RUN_AS_NODE=1 & "Trae CN.exe" -e ...` 输出 `node=22.21.1` |

## 实现效果描述（核心产物）

### 期望效果

| 场景 | 输入 | 期望效果 |
|------|------|---------|
| 构建插件 | `pnpm --filter @mermaid2aichat/vscode-extension build` | 依次产出 `dist/webview/**`、`dist/server.js`、`dist/extension.js`；任一环节失败则整体构建失败，不产出残缺 dist |
| 打开面板（服务端未运行） | 任意工作区，执行命令 `mermaid2aichat.openPanel` | 从插件目录启动 `dist/server.js`，20 秒内 `/health` 返回 200 后打开面板；日志写入输出面板 `Mermaid2AIChat Server` |
| 打开面板（服务端已运行） | 14514 端口已有 Mermaid2AIChat 服务（他处启动） | 健康检查通过后直接复用，不启动第二个进程，不接管其生命周期 |
| 任意工作区使用 | 工作区为 `E:\skills`（非本仓库、无 pnpm-workspace） | 面板正常连接 `ws://localhost:14514/ws?workspaceRoot=E:\skills`，视图数据写入 `E:\skills\.mermaid2aichat\views.json`；不读取工作区的 node_modules |
| 内置服务端缺失 | 旧构建产物，`dist/server.js` 不存在 | 抛出明确错误：`内置服务端缺失: <绝对路径>，请重新构建插件（pnpm --filter @mermaid2aichat/vscode-extension build）`；不启动进程，不静默降级 |
| 子进程异常退出 | 端口被非本服务占用、脚本运行时报错 | 输出面板记录退出码/信号与 stderr；等待就绪超时后抛错，错误信息提示查看输出面板 |
| 插件卸载/停用 | 插件 disposes | 仅终止由本插件启动的子进程；复用的外部实例不受影响 |

### 业务规则与约束

- 服务端脚本路径固定为 `<extensionPath>/dist/server.js`，只由插件自身安装目录决定。
- 启动方式固定为 `process.execPath`（TRAE CN 可执行文件）+ 环境变量 `ELECTRON_RUN_AS_NODE=1`，子进程工作目录为插件安装目录，不依赖 `pnpm`、`tsx`、用户工作区或用户全局 PATH。
- 健康检查端点、端口（14514）、20 秒就绪超时保持现状。
- 服务端单文件为构建产物，随 VSIX 一起安装；仓库源码结构不变（`packages/server` 仍是唯一服务端源码）。

### 数据流

```
命令 mermaid2aichat.openPanel
  → ServerManager.ensureRunning()
      → GET http://localhost:14514/health
          200  → 复用现有实例，结束
          非 200/连接失败 → spawn(process.execPath, <extensionPath>/dist/server.js,
                                  env: ELECTRON_RUN_AS_NODE=1, cwd: extensionPath)
              → 轮询 /health（500ms 间隔，最多 20s）
                  200 → 就绪，继续打开面板
                  超时 → 抛错，输出面板展示子进程日志
  → PanelManager.openPanel()
      → webview 连接 ws://localhost:14514/ws?workspaceRoot=<工作区根>
```

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/vscode-extension/package.json` | 修改 | 新增 `build:server`（esbuild 打包 server 单文件），并接入 `build` 链 | vscode-extension |
| `packages/vscode-extension/src/server-manager.ts` | 修改 | 改为从插件安装目录启动内置服务端，删除 pnpm 子进程启动逻辑 | vscode-extension |
| `packages/vscode-extension/src/extension.ts` | 修改 | 构造 `ServerManager` 时传入 `context.extensionPath` | vscode-extension |
| `docs/design/design-20261213-extension-bundled-server.md` | 新增 | 本设计文档 | docs |
| `docs/参考文档索引.md` | 修改 | 登记本设计文档 | docs |

模块边界：只改 `vscode-extension`，服务端源码不动；插件不 import 服务端模块，只以构建产物形式启动，符合 `code-standards.md` 第十一章模块边界。

## 调用路径

- `extension.ts: activate` → `new ServerManager(context.extensionPath)`
- `extension.ts: 命令回调` → `serverManager.ensureRunning()` → `panelManager.openPanel()`
- `ServerManager.startProcess` → `child_process.spawn(process.execPath, [serverScript], { env: { ELECTRON_RUN_AS_NODE: '1' } })`
- 跨进程边界：插件进程 → 内置服务端进程（stdout/stderr → 输出面板）；webview ↔ 服务端（WebSocket 14514）；MCP 客户端 ↔ 服务端（HTTP `/mcp`）
- 数据落盘：服务端按请求携带的 `workspaceRoot` 写入 `<workspaceRoot>/.mermaid2aichat/`

## 接口签名（效果契约）

```typescript
/** 管理内置 MCP 服务端进程生命周期 */
export class ServerManager implements vscode.Disposable {
  /**
   * @param extensionPath 插件安装目录，期望其中存在 dist/server.js
   * 效果：仅记录路径与创建输出通道，不启动进程
   */
  constructor(extensionPath: string);

  /**
   * 效果：服务端已运行 → 复用（不接管生命周期）；未运行 → 启动内置服务端并等待就绪；
   *      脚本缺失 → 抛错（含绝对路径与构建命令）；启动失败/20s 超时 → 抛错（提示查看输出面板）
   */
  ensureRunning(): Promise<void>;

  /** 效果：在编辑器内展示 "Mermaid2AIChat Server" 输出面板 */
  showOutput(): void;

  /** 效果：仅终止由本插件启动的子进程，随后释放输出通道 */
  dispose(): void;
}
```

## 构建产物契约

| 产物 | 生成方式 | 期望 |
|------|---------|------|
| `dist/server.js` | `esbuild ../server/src/index.ts --bundle --platform=node --format=cjs --target=node18` | 单文件、无外部 npm 依赖、`node dist/server.js` 可直接启动并监听 14514 |
| `dist/extension.js` | 现有 esbuild 配置 | 不变 |
| `dist/webview/**` | 现有 vite 配置 | 不变 |

## 评审记录

- 评审时间：2026-12-13
- 评审方式：用户选择修复方案「插件内置服务端（推荐）」；设计评审确认后进入实现
- 评审结论：确认，开始实现
- 修订历史：初版（2026-12-13）

## 落地验证记录

**验证时间**：2026-12-13
**验证人**：TraeCode Agent
**验证环境**：Windows，TRAE CN 1.107.1，安装产物 `C:\Users\super\.trae-cn\extensions\mermaid2aichat.mermaid2aichat-1.0.0`

### 实现效果逐项核对

| 场景 | 结论 | 证据 |
|------|------|------|
| 构建插件 | 已落地 | `pnpm --filter @mermaid2aichat/vscode-extension build` 依次产出 `dist/webview/index.html` + assets、`dist/server.js 3.0mb`、`dist/extension.js 852.2kb`；`tsc --noEmit` 通过 |
| 打开面板（服务端未运行） | 已落地 | 测试桩驱动安装产物：输出面板出现 `启动内置服务端子进程...` → `服务端就绪 ✓`，`/health` 返回 200 |
| 打开面板（服务端已运行） | 已落地 | 真实安装产物对上 14514 已有 tsx 实例：输出面板记录 `复用现有实例`，未启动第二个进程 |
| 任意工作区使用 | 已落地 | 内置服务端以临时工作区为 `workspaceRoot` 端到端跑通：WS 连接 → `reconnect_sync` → `canvas_edit` → `<工作区>/.mermaid2aichat/views.json` 写入测试节点 |
| 内置服务端缺失 | 已落地 | `ensureRunning` 先用 `fs.existsSync` 校验，缺失时抛错并给出构建命令，无静默降级 |
| 子进程异常退出 | 已落地 | stdout/stderr/exit/error 均写入输出面板；就绪超时错误信息指向输出面板 |
| 插件停用 | 已落地 | 测试桩驱动 `deactivate` + `context.subscriptions` dispose 后 14515 端口不再响应；复用分支下外部实例仍返回 200 |

### 文件清单核对

| 文件 | 结论 |
|------|------|
| `packages/vscode-extension/package.json`（新增 build:server 并接入 build） | 已落地 |
| `packages/vscode-extension/src/server-manager.ts` | 已落地 |
| `packages/vscode-extension/src/extension.ts` | 已落地 |
| `docs/design/design-20261213-extension-bundled-server.md` | 已落地 |
| `docs/参考文档索引.md` | 已落地 |

无设计外文件改动（`dist/server.js` 为构建产物）。

### 接口签名核对

- `constructor(extensionPath: string)` — 已落地
- `ensureRunning(): Promise<void>` — 已落地
- `showOutput(): void` — 已落地
- `dispose(): void` — 已落地
- 未新增设计之外的公共 API

### 调用路径核对

- `activate` → `new ServerManager(context.extensionPath)` — 已落地
- `命令 → ensureRunning → openPanel` — 已落地（测试桩驱动真实安装产物）
- `spawn(process.execPath, dist/server.js, ELECTRON_RUN_AS_NODE=1)` — 启动机制已单独验证：用 `Trae CN.exe` + `ELECTRON_RUN_AS_NODE=1` 运行安装产物 `dist/server.js`，`/health` 返回 200

### 安装与分发证据

- VSIX 1.18 MB，`trae-cn --install-extension ... --force` 覆盖安装成功
- 安装目录含 `dist/extension.js`、`dist/server.js`（3101 KB）、`dist/webview/index.html` + 引用资源、`resources/icon.svg`
- `trae-cn --list-extensions --show-versions` 输出 `mermaid2aichat.mermaid2aichat@1.0.0`

### 未覆盖项

- 真机 UI（重载窗口后点击侧边栏面板、画布真实渲染）需用户重载 TRAE CN 后确认；扩展激活、命令注册、服务端启动/复用/终止已用测试桩对真实安装产物验证
- 自启分支验证时 14514 已被用户既有 tsx 实例占用，因此使用仅改端口为 14515 的测试副本验证；安装产物未做任何改动

