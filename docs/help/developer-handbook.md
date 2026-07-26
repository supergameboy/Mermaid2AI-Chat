---
status: active
version: 1.0
date: 2026-07-26
title: "开发者避坑手册"
description: "Mermaid 反向编辑器项目的通用避坑知识库，记录常见陷阱、规避方法和相关工具/文件"
trigger:
  - "Mermaid 解析"
  - "Mermaid 序列化"
  - "WebSocket"
  - "MCP 工具"
  - "React Flow"
  - "Jison 文法"
  - "dagre 布局"
  - "subgraph"
  - "sequence 时序图"
  - "ER 图"
  - "class 类图"
  - "state 状态图"
  - "乐观更新"
  - "已消费状态"
  - "多标签页"
  - "多工作区"
  - "VSCode 插件"
  - "webview 通信"
  - "pnpm workspace"
  - "tsup 打包"
  - "Vite"
  - "esbuild"
---

# 开发者避坑手册（Developer Handbook）

> 项目通用避坑知识库。每条记录包含：**坑是什么 → 怎么避 → 相关工具/文件 → 统一原则**。

---

## 0. 使用说明

- **触发条件**：通过 YAML frontmatter 的 `trigger` 关键词自动注入到 Agent 上下文
- **条目格式**：坑是什么 → 怎么避 → 相关工具/文件 → 统一原则
- **维护规则**：重大且具有普遍性的问题写入本手册；一次性 bug 写经验文件（参见 `bugfix-methodology.md`）

---

## 1. 序列化器（packages/serializer）

### 1.1 Jison 文法文件不可手改

**坑是什么**：`packages/serializer/jison/*.jison` 是 Jison 文法文件，由 `scripts/compile-jison.mts` 编译生成对应的解析器代码。手改 Jison 文件不会生效，因为代码会被下次编译覆盖。

**怎么避**：修改 Jison 文法后必须运行 `pnpm --filter @mermaid2aichat/serializer build` 重新编译。

**相关工具/文件**：
- `packages/serializer/jison/*.jison` — 文法源文件
- `packages/serializer/scripts/compile-jison.mts` — 编译脚本
- `packages/serializer/src/parser/` — 编译产物

**统一原则**：单一数据源 — 文法源文件是唯一权威，禁止手改编译产物。

---

### 1.2 MermaidNode/MermaidEdge 类型只在 types.ts 定义

**坑是什么**：在多个包中重复定义 MermaidNode/MermaidEdge 类型会导致类型不一致，重构时漏改某些定义。

**怎么避**：所有包通过 `import { MermaidNode, MermaidEdge } from '@mermaid2aichat/serializer'` 引用，禁止重新定义。

**相关工具/文件**：
- `packages/serializer/src/types.ts` — 单一数据源
- `packages/editor/src/types.ts` — 内部类型，不重复定义核心类型
- `packages/server/src/bus/types.ts` — 引用 serializer 的类型

**统一原则**：单一数据源 + 模块边界（参见 `code-standards.md` 第7章）。

---

### 1.3 解析错误用 ErrorCollector，不抛异常

**坑是什么**：解析 Mermaid 代码时遇到语法错误直接抛异常会中断整个解析流程，无法收集多个错误。

**怎么避**：使用 `ErrorCollector` 收集所有错误，解析完成后统一返回。

**相关工具/文件**：
- `packages/serializer/src/error-collector.ts` — 错误收集器
- `packages/serializer/src/parse-dispatcher.ts` — 解析调度器

**统一原则**：解析错误用错误收集器（ErrorCollector），不抛异常中断（参见 `code-standards.md` 第5章）。

---

## 2. 编辑器（packages/editor）

### 2.1 React Flow 节点 ID 必须唯一

**坑是什么**：React Flow 节点 ID 重复会导致渲染异常、拖拽错乱、状态同步失败。

**怎么避**：使用 `id-generator.ts` 提供的 `generateId()` 函数生成唯一 ID，禁止手工拼接。

**相关工具/文件**：
- `packages/editor/src/services/id-generator.ts` — ID 生成器
- `packages/serializer/src/id-generator.ts` — 服务端 ID 生成器

**统一原则**：单一数据源 — ID 生成逻辑集中在 id-generator。

---

### 2.2 乐观更新必须配合 excludeClientId

**坑是什么**：客户端发送 edit_canvas 消息后，服务端广播时不排除发送方，会导致发送方收到自己发的消息，造成 UI 闪烁或状态重置。

**怎么避**：发送 edit_canvas / edit_viewport 消息时必须传 `excludeClientId`，服务端广播时排除该客户端。

**相关工具/文件**：
- `packages/web-editor/src/store.ts` — 客户端乐观更新
- `packages/vscode-extension/src/panel-manager.ts` — VSCode 面板乐观更新
- `packages/server/src/bus/handlers/edit-canvas-handler.ts` — 服务端处理（含 excludeClientId）

**统一原则**：乐观更新与服务端广播的边界明确（参见 `sync-standards.md`）。

---

### 2.3 dagre 布局崩溃（rank 错误）

**坑是什么**：dagre 在某些图结构下会崩溃（如循环依赖、空节点、rank 不一致），导致整个画布白屏。

**怎么避**：在调用 dagre 前校验图结构，捕获 dagre 错误并降级为简单布局。

**相关工具/文件**：
- `packages/editor/src/layouts/dagre-layout.ts` — dagre 布局
- `docs/debug/bug-hunt-20260625-dagre-rank-crash.md` — 历史排查记录

**统一原则**：边界校验在入口处完成（参见 `code-standards.md` 第5章）。

---

### 2.4 subgraph 嵌套渲染问题

**坑是什么**：嵌套子图的样式继承、尺寸计算、拖拽性能存在多个陷阱。

**怎么避**：参考已有调试记录，理解 subgraph 渲染管道。

**相关工具/文件**：
- `docs/debug/bug-hunt-20260624-subgraph.md` — 子图问题排查
- `docs/design/nested-subgraph-style-fix.md` — 嵌套子图样式修复
- `docs/design/subgraph-drag-performance-fix.md` — 拖拽性能修复
- `packages/editor/src/nodes/flowchart/subgraph-node.tsx` — 子图节点组件

**统一原则**：架构优先视角 — 子图问题多源于架构，需从架构层面解决。

---

## 3. 服务端（packages/server）

### 3.1 WebSocket 消息类型只在 bus/types.ts 定义

**坑是什么**：在客户端和服务端分别定义 WebSocket 消息类型会导致类型不一致，新增字段时漏改一端。

**怎么避**：所有 WebSocket 消息类型在 `packages/server/src/bus/types.ts` 集中定义，客户端通过 import 引用。

**相关工具/文件**：
- `packages/server/src/bus/types.ts` — 单一数据源
- `packages/web-editor/src/hooks/use-websocket.ts` — 客户端引用
- `packages/vscode-extension/src/ws-client.ts` — VSCode 客户端引用

**统一原则**：单一数据源 + 三源同步（参见 `sync-standards.md`）。

---

### 3.2 Store 只在服务端，客户端通过 WebSocket 同步

**坑是什么**：客户端直接访问 Store 会导致状态分裂，多客户端无法同步。

**怎么避**：客户端通过 WebSocket 消息同步状态，禁止直接 import Store。

**相关工具/文件**：
- `packages/server/src/store.ts` — Store 接口
- `packages/web-editor/src/store.ts` — 客户端本地状态（乐观更新）
- `packages/vscode-extension/src/panel-manager.ts` — VSCode 面板本地状态

**统一原则**：单一数据源 — Store 是状态唯一权威。

---

### 3.3 已消费状态机的转换规则

**坑是什么**：已消费状态（consumed）转换错误会导致 AI 反复读取相同画布，或用户编辑后 AI 仍读到旧内容。

**怎么避**：严格按状态机转换规则：CREATE（consumed = source === 'ai'）、CONSUME（consumed = true）、EDIT（consumed = false, canvasSource = 'user'）、RESET（consumed = false）。

**相关工具/文件**：
- `packages/server/src/consumed-state-machine.ts` — 状态机
- `packages/server/src/bus/handlers/get-input-handler.ts` — 读取处理
- `docs/design/architecture-baseline.md` — 状态机说明

**统一原则**：逻辑清晰，数据畅通 — 状态转换必须可追溯。

---

### 3.4 MCP 工具与 WS 消息共用 Operation 抽象

**坑是什么**：MCP 工具和 WS 消息分别实现业务逻辑会导致双份代码，修改时漏改一端。

**怎么避**：所有业务操作通过 MessageBus.dispatch(Operation) 统一入口，MCP 工具和 WS 消息都构造 Operation 委托处理。

**相关工具/文件**：
- `packages/server/src/bus/message-bus.ts` — 消息总线
- `packages/server/src/bus/types.ts` — Operation 联合类型（10 种）
- `packages/server/src/bus/handlers/` — 各 Handler 实现

**统一原则**：单一数据源 — 业务逻辑集中在 Handler，入口统一。

---

## 4. 客户端同步（web-editor + vscode-extension）

### 4.1 双端 UI 状态与协议同步

**坑是什么**：web-editor 修改了消息处理逻辑但忘记同步到 vscode-extension，导致两端行为不一致。

**怎么避**：修改 web-editor 的 WebSocket 消息处理、本地状态更新、乐观更新逻辑时，必须同步检查 vscode-extension。

**相关工具/文件**：
- `packages/web-editor/src/App.tsx` ↔ `packages/vscode-extension/webview/src/App.tsx`
- `packages/web-editor/src/hooks/use-websocket.ts` ↔ `packages/vscode-extension/src/ws-client.ts`
- `packages/web-editor/src/store.ts` ↔ `packages/vscode-extension/src/panel-manager.ts`
- `.trae/rules/sync-standards.md` — 同步规范

**统一原则**：一端变更必须同步到另一端，禁止单端滞后。

---

### 4.2 VSCode webview 通信边界

**坑是什么**：VSCode webview 与扩展主进程之间的消息通信有特定的 API 和约束，混用会导致消息丢失。

**怎么避**：使用 `vscode.postMessage` 和 `window.addEventListener('message')` 进行通信，遵循 VSCode 插件规范。

**相关工具/文件**：
- `packages/vscode-extension/src/extension.ts` — 扩展主进程
- `packages/vscode-extension/webview/src/App.tsx` — webview 前端

**统一原则**：边界校验在入口处完成 — 跨进程通信必须明确协议。

---

## 5. 构建与环境

### 5.1 pnpm workspace 必须用 pnpm，不能用 npm/yarn

**坑是什么**：使用 npm 或 yarn 安装依赖会破坏 pnpm workspace 的 symlink 结构，导致包之间引用失败。

**怎么避**：所有包管理操作必须使用 `pnpm`，禁止 `npm install` 或 `yarn install`。

**相关工具/文件**：
- `package.json` — 根配置（`packageManager: pnpm@9.15.4`）
- `pnpm-workspace.yaml` — workspace 配置

**统一原则**：环境规范 — 包管理器单一数据源（参见 `environment-standards.md`）。

---

### 5.2 Node 版本必须 >= 20

**坑是什么**：使用 Node 18 或更低版本会导致某些 API 不可用（如 `fetch`、`crypto.randomUUID`）。

**怎么避**：使用 `nvm use 20` 或 `fnm use 20` 切换 Node 版本。

**相关工具/文件**：
- `package.json` — `engines.node: ">=20.0.0"`

**统一原则**：环境规范 — Node 版本是硬约束。

---

### 5.3 tsup 打包必须输出 ESM + CJS

**坑是什么**：序列化器只输出 ESM 会导致 Node CommonJS 环境无法引用，只输出 CJS 会导致 Vite 无法 tree-shake。

**怎么避**：tsup 配置必须同时输出 ESM 和 CJS 格式。

**相关工具/文件**：
- `packages/serializer/package.json` — `exports` 字段
- `packages/serializer/tsup.config.ts` — tsup 配置

**统一原则**：环境规范 — 构建工具配置必须支持多环境。

---

### 5.4 Vite 配置必须正确处理 workspace 包

**坑是什么**：Vite 默认会尝试预构建 workspace 包，导致启动慢或类型错误。

**怎么避**：在 `vite.config.ts` 中通过 `optimizeDeps.exclude` 排除 workspace 包。

**相关工具/文件**：
- `packages/editor/vite.config.ts` — editor 配置
- `packages/web-editor/vite.config.ts` — web-editor 配置

**统一原则**：环境规范 — 构建工具必须正确处理 monorepo。

---

## 6. 调试与测试

### 6.1 端口占用检测

**坑是什么**：直接启动服务时端口被占用，但不检查就杀进程会导致用户的其他服务被杀。

**怎么避**：启动服务前先检查端口，端口被占用视为用户服务在运行，禁止杀进程腾端口。

**相关工具/文件**：
- `.trae/rules/environment-standards.md` — 服务操作规则
- `.trae/rules/test-methodology.md` — 测试前置检查

**统一原则**：检查问题 ≠ 启动服务 — 端口占用 = 用户的服务在运行。

---

### 6.2 测试协作流程

**坑是什么**：子 Agent 自行测试会测试未完成的工作，导致误判。

**怎么避**：子 Agent 只能申请测试，主 Agent 派发测试 Agent。在 `docs/TestApplication.md` 中读需要测试的内容，测试完成后删除。

**相关工具/文件**：
- `.trae/rules/test-methodology.md` — 测试协作流程
- `docs/TestApplication.md` — 测试申请文件

**统一原则**：测试协作流程（参见 `test-methodology.md` 第1章）。

---

## 7. 规则与文档

### 7.1 设计先行，禁止未设计即实现

**坑是什么**：跳过设计阶段直接实现会导致架构缺陷、接口不一致、数据流断裂。

**怎么避**：任何非平凡改动必须先完成设计文档（文件清单 + 调用路径 + 接口签名），通过 `审查文档.md` 审查后才能进入实现。

**相关工具/文件**：
- `.trae/rules/design-first.md` — 设计先行规范
- `.trae/rules/审查文档.md` — 实现前审查

**统一原则**：设计是契约，实现是填充（参见 `institution.md` 第1章原则）。

---

### 7.2 禁止 fallback 掩盖主逻辑缺陷

**坑是什么**：用 fallback 兜底主逻辑错误会导致问题被掩盖，难以排查。

**怎么避**：主逻辑必须正确实现，禁止用 fallback 回避主逻辑的修复。LLM 错误可包容（提供重试），程序错误不可包容（必须修复）。

**相关工具/文件**：
- `.trae/rules/institution.md` — 第1章原则7
- `.trae/rules/审查文档.md` — 高风险否决项

**统一原则**：fallback 是掩盖主逻辑缺陷的低级做法。

---

### 7.3 状态标签必须有落地证据

**坑是什么**：设计文档标注 `[已执行]` 但实际未落地，导致后续工作基于错误前提。

**怎么避**：标注 `[已执行]` 必须通过 `审查方案落地情况.md` 10 维度审查，每项有客观证据。

**相关工具/文件**：
- `.trae/rules/审查方案落地情况.md` — 实现后审查
- `.trae/rules/design-first.md` — 第7章设计落地验证

**统一原则**：证据驱动验收 — 没有证据禁止标注 `[已执行]`。

---

## 8. 维护规则

- 新增条目：将通用问题写入本手册，一次性 bug 写经验文件
- 条目格式：坑是什么 → 怎么避 → 相关工具/文件 → 统一原则
- 触发关键词：通过 YAML frontmatter 的 `trigger` 字段自动注入
- 详见 `.trae/rules/bugfix-methodology.md` 第4章「修复后收尾」
