# 插件右侧视口挂载与工作区自动配置设计文档

## 状态
[已执行]

## 背景

插件安装到 TRAE CN 后暴露出三个问题：

1. **视图报错**：插件在活动栏贡献了视图 `mermaid2aichat.welcome`，但从未注册 `WebviewViewProvider`，TRAE 右侧插件视口显示“没有可提供视图数据的已注册数据提供程序。”
2. **画布没进视口**：画布当前由 `createWebviewPanel` 打开为编辑器标签页，且用 `ViewColumn.Active` 抢占主编辑区；用户要求把网页挂载到 Mermaid2AIChat 自己的视口里。
3. **每个工作区都要手工配置**：项目级 MCP 需要手写 `.trae/mcp.json`，项目级 skill 需要手工复制 `.trae/skills/mermaid2aichat`。

TRAE 与 VS Code 同构，以下事实已核实：

| 事实 | 来源 |
|------|------|
| 项目级 MCP 配置位于 `<workspace>/.trae/mcp.json`，JSON 根为 `mcpServers` | TRAE 官方文档（火山引擎 TRAE CN 文档「添加 MCP Server」） |
| HTTP 类型 MCP Server 必填字段为 `url`，可选 `headers`；示例无 `transport` 字段 | 同上 |
| 项目级 MCP 需在「设置 > MCP」打开「启用项目级 MCP」开关后生效 | 同上 |
| 项目级 skill 位于 `<workspace>/.trae/skills/<name>/SKILL.md` | 本仓库 `.trae/skills/mermaid2aichat` 已生效，且 `部署指南.md` §7.1 同此约定 |
| 扩展可用 `vscode.window.registerWebviewViewProvider(viewId, provider, { webviewOptions: { retainContextWhenHidden } })` 挂载 webview 视图 | 已核对本仓库 `@types/vscode` 类型定义 |

## 实现效果描述（核心产物）

### 一、画布挂载到右侧视口

| 场景 | 输入 | 期望效果 |
|------|------|---------|
| 点击 Mermaid2AIChat 容器图标 | 任意工作区 | 右侧视口内渲染画布 webview，不再出现“没有可提供视图数据的已注册数据提供程序” |
| 视图首次解析 | 服务端未运行 | 先确保服务端运行（最多 20s），成功后加载画布；失败时视口内显示错误页（错误信息 + 提示查看“Mermaid2AIChat Server”输出面板），不留白屏 |
| 视图隐藏后再次显示 | 用户切走再切回 | 画布上下文保留（`retainContextWhenHidden: true`）；若 webview 被重建，收到 `ready` 后重新下发 `reconnect_sync` 全量状态 |
| 画布交互 | 拖动/新增/删除/切换标签页 | 与当前行为一致：webview ↔ WebSocket ↔ 服务端，消息类型不变 |
| 命令面板执行「Mermaid2AIChat: 打开 Mermaid2AIChat」 | 任意工作区 | 聚焦右侧 Mermaid2AIChat 视口（不再打开编辑器标签页）；执行前先确保服务端运行 |
| 视图标题菜单 | — | 移除冗余的「打开 Mermaid2AIChat」按钮（命令本身改为聚焦视图） |
| 无工作区 / 空开发宿主 | — | 视口显示“当前窗口没有打开工作区”提示页，不留白、不报无数据提供程序；打开文件夹后自动完成配置并加载画布 |

### 二、工作区自动配置

扩展激活时（工作区打开，`onStartupFinished`）对首个工作区根目录执行：

| 场景 | 输入 | 期望效果 |
|------|------|---------|
| 无 `.trae` 目录 | 任意工作区 | 创建 `.trae/mcp.json` 与 `.trae/skills/mermaid2aichat/`（含 `SKILL.md` 与 `references/`） |
| `.trae/mcp.json` 不存在 | — | 写入 `{"mcpServers":{"mermaid2aichat":{"url":"http://localhost:14514/mcp"}}}`，2 空格缩进、结尾换行 |
| `.trae/mcp.json` 已存在且含其它 server | 如 `E:\skills` 已有 `aoci` | 仅新增/更新 `mermaid2aichat` 条目，其它条目与未知顶层字段原样保留 |
| `.trae/mcp.json` 内容已一致 | 重复激活 | 不写文件（内容相同即跳过，mtime 不变） |
| `.trae/mcp.json` 非法 JSON | 文件被破坏 | 不修改该文件，输出面板记录错误（含路径与解析原因），并弹一次警告提示 |
| skill 目录不存在 | 任意工作区 | 从插件内置副本 `<extensionPath>/dist/skills/mermaid2aichat` 递归复制 |
| skill 目录已存在 | 如本仓库 | 保留现有内容，不覆盖、不删除（避免覆盖用户改动） |
| 插件内置 skill 缺失 | 构建残缺 | 抛错并在输出面板记录（含源路径），不静默跳过 |
| 无工作区（单文件窗口） | — | 跳过自动配置，仅记录日志 |
| MCP 服务端 | 激活时 | 后台确保运行（健康检查复用，未运行则启动内置服务端），日志入输出面板；失败只记日志，不打断用户 |

### 三、约束与边界

- 项目级 MCP 的「启用项目级 MCP」开关是 TRAE 全局设置，插件无法代改，文档与提示需说明需用户一次性开启。
- 自动配置只作用于首个工作区根目录（与现有 `workspaceRoot` 口径一致）。
- 不引入 fallback：mcp.json 解析失败、内置 skill 缺失都显式报错，不做“写空文件/跳过”的掩盖。
- 端口与 URL 抽为单一样本，避免 14514 散落多处。

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/vscode-extension/package.json` | 修改 | 激活事件 `onStartupFinished`；视图改为 webview 类型 `mermaid2aichat.canvas`；移除 `view/title` 菜单；新增 `build:skills` 并接入 `build` | vscode-extension |
| `packages/vscode-extension/src/constants.ts` | 新增 | 服务端端口/健康检查/MCP/WS URL 单一来源 | vscode-extension |
| `packages/vscode-extension/src/project-config.ts` | 新增 | 工作区自动配置 `.trae/mcp.json` 与 `.trae/skills/mermaid2aichat` | vscode-extension |
| `packages/vscode-extension/src/canvas-view-provider.ts` | 新增 | 右侧视口 `WebviewViewProvider`，承接原 PanelManager 的状态缓存与消息转发职责 | vscode-extension |
| `packages/vscode-extension/src/panel-manager.ts` | 删除 | 编辑器标签页面板实现，不再使用 | vscode-extension |
| `packages/vscode-extension/src/README.md` | 修改 | 模块说明同步（视口宿主、自动配置、常量） | vscode-extension |
| `packages/vscode-extension/src/server-manager.ts` | 修改 | 健康检查 URL 改用 `constants.ts`，行为不变 | vscode-extension |
| `packages/vscode-extension/src/extension.ts` | 修改 | 注册视图提供者、激活时自动配置与后台确保服务端、命令改为聚焦视图 | vscode-extension |
| `.vscode/launch.json` | 修改 | 开发宿主禁用已安装正式版；显式携带 `${workspaceFolder}`，避免以空工作区启动 | 工作区配置 |
| `部署指南.md` | 修改 | MCP 配置示例改为官方 `url` 形式；补充自动配置与「启用项目级 MCP」开关说明；F5/命令行调试说明补充禁用安装版与携带工作区目录 | docs |
| `docs/design/design-20261213-extension-project-config-and-view.md` | 新增 | 本设计文档 | docs |
| `docs/参考文档索引.md` | 修改 | 登记本设计文档 | docs |

模块边界：只改 `vscode-extension` 与文档，`packages/server`、`packages/serializer`、`packages/editor` 均不动。

## 调用路径

```
activate(context)
  ├─ 注册视图提供者（无条件，保证空窗口也有提示页）
  ├─ 有工作区：
  │     ├─ ensureProjectConfig(workspaceRoot, extensionPath, outputConfig)   // 异步
  │     │     ├─ 合并写 <workspace>/.trae/mcp.json
  │     │     └─ 复制 <extensionPath>/dist/skills/mermaid2aichat → <workspace>/.trae/skills/mermaid2aichat
  │     └─ serverManager.ensureRunning()                                     // 异步，失败只记日志
  ├─ 无工作区：仅记录日志，视口显示提示页
  ├─ onDidChangeWorkspaceFolders → provider.handleWorkspaceChange() → 重新配置并重连
  └─ registerCommand('mermaid2aichat.openPanel') → 有工作区时 ensureRunning → executeCommand('mermaid2aichat.canvas.focus')

resolveWebviewView(view)
  ├─ view.webview.options = { enableScripts, localResourceRoots: [dist/webview] }
  ├─ ensureRunning() → 失败：view.webview.html = 错误页
  └─ 成功：view.webview.html = 画布 HTML（nonce + CSP + 资源 URI 改写）→ wsClient.connect()

webview 'ready' → postMessage(reconnect_sync, connection_status)
webview 其它消息 → wsClient.send(...)
wsClient 服务端消息 → webview.postMessage(...)
view.onDidDispose → 注销监听、断开 WS；再次 resolve 时重建
```

## 接口签名（效果契约）

```typescript
/** 服务端端口与地址单一来源；改端口只需改此处 */
export const SERVER_PORT = 14514;
export const HEALTH_URL: string;   // http://localhost:14514/health
export const MCP_SERVER_URL: string; // http://localhost:14514/mcp
export function buildWsUrl(workspaceRoot: string): string; // ws://localhost:14514/ws?workspaceRoot=<encodeURIComponent>

/** 工作区自动配置结果 */
export interface ProjectConfigResult {
  /** .trae/mcp.json：created=新建，updated=合并更新，unchanged=内容一致未写盘 */
  mcpConfig: 'created' | 'updated' | 'unchanged';
  /** 项目级 skill：created=已复制，unchanged=目标已存在未覆盖 */
  skill: 'created' | 'unchanged';
}

/**
 * 确保工作区具备项目级 MCP 与 skill 配置
 * 效果：幂等；保留 mcp.json 中其它 server；解析失败抛错且不改文件；skill 已存在不覆盖
 * @throws .trae/mcp.json 无法解析、内置 skill 源缺失（错误信息含绝对路径）
 */
export function ensureProjectConfig(
  workspaceRoot: string,
  extensionPath: string,
  output: vscode.OutputChannel
): Promise<ProjectConfigResult>;

/** 右侧视口画布宿主 */
export class CanvasViewProvider implements vscode.WebviewViewProvider, vscode.Disposable {
  /**
   * @param context 扩展上下文（extensionUri 用于 webview 资源）
   * @param serverManager 复用的服务端管理器
   * 效果：构造不依赖工作区；工作区在 resolve 时读取，缺失时渲染提示页
   */
  constructor(context: vscode.ExtensionContext, serverManager: ServerManager);

  /** 效果：解析视图时读取首个工作区；有工作区→确保服务端→设置 HTML→连接 WS；无工作区→提示页；失败→错误页 */
  resolveWebviewView(view: vscode.WebviewView): Promise<void>;

  /** 效果：工作区新增/切换时断开旧连接、清空缓存状态，并按新工作区重新加载视口 */
  handleWorkspaceChange(): void;

  /** 效果：断开 WS，注销全部监听 */
  dispose(): void;
}
```

`ServerManager` 公共签名不变（`constructor(extensionPath)` / `ensureRunning()` / `showOutput()` / `dispose()`）。

## 评审记录

- 评审时间：2026-12-13
- 评审方式：依据用户明确提出的四项要求（自动项目级 MCP、自动项目级 skill、修复无数据提供程序、画布挂载到右侧视口）细化；用户确认后进入实现
- 评审结论：确认，开始实现
- 修订历史：初版（2026-12-13）；实现中补充 `src/README.md` 模块说明同步；修订 1（2026-12-13）：视口生命周期不再依赖激活时的工作区，无工作区渲染提示页，工作区变化自动重载，`CanvasViewProvider` 构造签名去掉 `workspaceRoot`

## 落地验证记录

**验证时间**：2026-12-13
**验证人**：TraeCode Agent
**验证环境**：Windows，TRAE CN 1.107.1，安装产物 `C:\Users\super\.trae-cn\extensions\mermaid2aichat.mermaid2aichat-1.0.0`

### 实现效果逐项核对

| 场景 | 结论 | 证据 |
|------|------|------|
| 点击容器图标渲染画布 | 已落地 | 测试桩调用 `resolveWebviewView` 后 HTML 含 CSP、`acquireVsCodeApi`、改写后的 `assets/index-*` 资源；不再出现“没有可提供视图数据的已注册数据提供程序” |
| 视图首次解析确保服务端 | 已落地 | resolve 时执行 `ensureRunning`，日志 `服务端已在运行（外部启动），复用现有实例`，随后 WS 连接成功 |
| 视图隐藏后恢复 | 已落地 | 注册参数校验 `webviewOptions.retainContextWhenHidden === true`；webview 发送 `ready` 后收到 `reconnect_sync` |
| 命令聚焦视口 | 已落地 | 测试桩记录 `executedCommands` 含 `mermaid2aichat.canvas.focus`，且不再调用 `createWebviewPanel`（桩内一调用即抛错，未触发） |
| 无 `.trae` 目录时创建配置 | 已落地 | 空工作区激活后生成 `.trae/mcp.json` 与 `.trae/skills/mermaid2aichat/SKILL.md` |
| mcp.json 新建内容 | 已落地 | 写入 `{"mcpServers":{"mermaid2aichat":{"url":"http://localhost:14514/mcp"}}}`，2 空格缩进、结尾换行 |
| 合并已有 mcp.json | 已落地 | 预置 `aoci` server 的工作区激活后，`aoci` 原样保留，新增 `mermaid2aichat` 条目 |
| 重复激活 | 已落地 | 二次激活同一工作区，日志 `已包含 mermaid2aichat 配置，跳过写入`，文件 mtime 不变 |
| 非法 JSON | 已落地 | 预置损坏 JSON 的工作区：输出面板记录解析错误、弹一次警告，文件内容逐字节未变 |
| skill 复制 | 已落地 | 目标 `.trae/skills/mermaid2aichat` 下含 `SKILL.md` 与 `references/` |
| skill 已存在 | 已落地 | 二次激活日志 `已存在，保留现有内容`，结果 `skill=unchanged` |
| 内置 skill 缺失 | 已落地（静态） | `ensureSkill` 先校验源目录，缺失时抛错并携带绝对路径与构建命令 |
| 无工作区 | 已落地 | 测试桩以 `workspaceFolders=[]` 激活：视口显示“当前窗口没有打开工作区”提示页，输出面板记录跳过自动配置，命令仍能聚焦视口 |
| 工作区新增/切换 | 已落地（代码路径） | `onDidChangeWorkspaceFolders` → `handleWorkspaceChange()` 断开旧 WS、清空缓存状态、按新工作区重建连接并重新执行自动配置；真机切换未单独验证 |
| 激活后台确保服务端 | 已落地 | 激活即调用 `ensureRunning`；复用时只记一行日志（本次实现去重），失败仅记录到输出面板 |
| 并发 ensureRunning | 已落地 | `ensurePromise` 去重，激活/视图解析/命令同时触发只执行一次启动流程 |

### 文件清单核对

| 文件 | 结论 |
|------|------|
| `packages/vscode-extension/package.json`（激活事件、webview 视图、移除菜单、build:skills） | 已落地 |
| `packages/vscode-extension/src/constants.ts` | 已落地 |
| `packages/vscode-extension/src/project-config.ts` | 已落地 |
| `packages/vscode-extension/src/canvas-view-provider.ts` | 已落地 |
| `packages/vscode-extension/src/panel-manager.ts` | 已删除 |
| `packages/vscode-extension/src/README.md` | 已落地 |
| `packages/vscode-extension/src/server-manager.ts` | 已落地 |
| `packages/vscode-extension/src/extension.ts` | 已落地 |
| `.vscode/launch.json` | 已落地（禁用安装版 + 显式携带 `${workspaceFolder}`） |
| `部署指南.md` | 已落地（MCP 示例改为 `url`、补充自动配置与开关说明、视口说明、调试命令） |
| `docs/参考文档索引.md` | 已落地 |

### 接口签名核对

- `SERVER_PORT` / `HEALTH_URL` / `MCP_SERVER_URL` / `buildWsUrl` — 已落地
- `ProjectConfigResult` / `ensureProjectConfig` — 已落地
- `CanvasViewProvider`（`resolveWebviewView` / `handleWorkspaceChange` / `dispose`，构造不依赖工作区）— 已落地
- `ServerManager` 公共签名未变，内部新增并发去重 — 已落地

### 安装与分发证据

- VSIX 1.19 MB、14 个文件，含 `dist/server.js`、`dist/skills/mermaid2aichat/**`
- `trae-cn --install-extension ... --force` 覆盖安装成功；`--list-extensions --show-versions` 输出 `mermaid2aichat.mermaid2aichat@1.0.0`
- 安装目录 `dist/extension.js` 881,343 字节，`dist/skills/mermaid2aichat/SKILL.md` 存在
- 安装清单核对：`activationEvents = ["onStartupFinished"]`、`views.mermaid2aichat[0] = { id: "mermaid2aichat.canvas", type: "webview" }`（首轮打包清单丢失 activationEvents，已修正打包脚本并重装）

### 未覆盖项

- 真机 UI 渲染（右侧视口内画布实际显示、拖拽交互）需重载 TRAE CN 窗口后由用户确认；视图解析、HTML 注入、状态下发、命令聚焦已用测试桩对真实安装产物验证
- TRAE「设置 > MCP > 启用项目级 MCP」为 IDE 全局开关，插件无法代改，需用户一次性开启后项目级 MCP 才生效
- 修订 1 的触发现场：扩展开发宿主以空工作区启动（日志 `workspaceId: "ext-dev"`, `folderCount: 0`），旧激活逻辑直接返回导致视口空白；已通过 `.vscode/launch.json` 携带工作区目录 + 插件无工作区提示页双路径修复，真机需重开开发宿主确认
