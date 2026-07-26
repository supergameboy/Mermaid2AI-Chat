# 项目目录规范（Directory Specification）

> **单一数据源**：本项目目录结构的唯一权威。任何新增文件必须遵循本规范。

---

## 1. 根目录结构

```
mermaid反向编辑器/
├── .github/workflows/        # CI/CD 配置
├── .mermaid2aichat/          # 本地运行时数据（views.json 等）
├── .trae/                    # Trae IDE 配置（规则、hooks、settings）
│   ├── rules/                # 三层规则体系（institution/standards/methodology）
│   └── hooks/                # Hook 自动化脚本
├── debug-temp/               # 临时调试文件（可随时删除）
├── docs/                     # 文档主目录（详见 §6）
├── e2e/                      # 端到端测试（Playwright）
├── packages/                 # Monorepo 源码包（详见 §2）
├── scripts/                  # PowerShell 脚本（备份、测试等）
├── .gitignore
├── .npmrc
├── LICENSE                   # AGPL-3.0
├── LICENSE-AGPL-3.0
├── LICENSE-DOCS
├── README.md
├── package.json              # 根 package.json（workspace 配置）
├── pnpm-lock.yaml
├── pnpm-workspace.yaml
└── tsconfig.base.json
```

---

## 2. packages/ 源码包

### 2.1 模块边界（强制）

| 包 | 职责 | 禁止 |
|----|------|------|
| `@mermaid2aichat/serializer` | Mermaid 解析/序列化 | 引用 React、DOM |
| `@mermaid2aichat/editor` | React Flow 画布组件 | 引用 MCP、WebSocket 服务端 |
| `@mermaid2aichat/server` | MCP 服务 + WebSocket + Store | 引用 React 组件 |
| `@mermaid2aichat/vscode-extension` | VSCode 插件 | 直接操作 Store（通过 WebSocket） |
| `@mermaid2aichat/web-editor` | Web 编辑器 | 直接操作 Store（通过 WebSocket） |

### 2.2 packages/serializer

```
packages/serializer/
├── jison/                    # Jison 文法文件（不可手改，由脚本生成）
├── scripts/compile-jison.mts # Jison 编译脚本
├── src/
│   ├── ast/                  # 各图表类型的 AST 定义
│   ├── detector/             # 图表类型检测器
│   ├── parser/               # 各图表类型的解析器（基于 Jison）
│   ├── recognizer/           # 识别器：从 AST 提取结构化数据
│   ├── converter/            # 转换器：将 AST 转换为 MermaidNode/MermaidEdge
│   ├── assembler/            # 装配器：组装最终数据模型
│   ├── serializer/           # 序列化器：将数据模型序列化为 Mermaid 代码
│   ├── browser.ts            # 浏览器环境入口
│   ├── error-collector.ts    # 解析错误收集器
│   ├── id-generator.ts       # ID 生成器
│   ├── index.ts              # Node 环境入口
│   ├── parse-dispatcher.ts   # 解析调度器
│   ├── serialize-dispatcher.ts # 序列化调度器
│   └── types.ts              # 【单一数据源】MermaidNode/MermaidEdge 等核心类型
├── package.json
└── tsconfig.json
```

**关键约束**：
- `types.ts` 是 MermaidNode/MermaidEdge 等核心类型的**唯一权威**
- 其他包通过 `import` 引用，**禁止重新定义**
- `jison/` 目录文件由 `scripts/compile-jison.mts` 生成，**禁止手改**

### 2.3 packages/editor

```
packages/editor/
├── src/
│   ├── canvas.tsx            # 通用 React Flow 画布
│   ├── graph-canvas.tsx      # 流程图/类图/ER图等通用图表画布
│   ├── gantt-canvas.tsx      # 甘特图专用画布
│   ├── components/           # UI 组件（按图表类型分子目录）
│   │   ├── flowchart/        # 流程图组件
│   │   ├── sequence/         # 时序图组件
│   │   ├── class/            # 类图组件
│   │   ├── er/               # ER 图组件
│   │   ├── state/            # 状态图组件
│   │   ├── mindmap/          # 思维导图组件
│   │   ├── architecture/     # 架构图组件
│   │   ├── gantt/            # 甘特图组件
│   │   ├── pie/              # 饼图组件
│   │   ├── quadrant/         # 象限图组件
│   │   ├── timeline/         # 时间线组件
│   │   ├── xychart/          # XY 图表组件
│   │   ├── property-panel.tsx # 属性面板
│   │   ├── tab-bar.tsx       # 标签栏
│   │   ├── toolbar.tsx       # 工具栏
│   │   └── ...               # 其他通用组件
│   ├── nodes/                # 节点组件（按图表类型分子目录）
│   ├── edges/                # 边组件（按图表类型分子目录）
│   ├── hooks/                # 自定义 Hooks
│   ├── layouts/              # 布局算法（dagre、tree）
│   ├── sequence/             # 时序图专用渲染逻辑
│   ├── gantt/                # 甘特图专用渲染逻辑
│   ├── pie/                  # 饼图专用渲染逻辑
│   ├── timeline/             # 时间线专用渲染逻辑
│   ├── specialized/          # 特殊图表渲染器（pie/quadrant/timeline/xychart）
│   ├── services/             # 画布服务（事件、ID、代码变更）
│   ├── types/                # 第三方类型声明
│   ├── index.ts              # 包入口
│   └── types.ts              # 内部类型
├── test/                     # 测试文件
├── package.json
├── tsconfig.json
├── vite.config.ts
└── vitest.config.ts
```

### 2.4 packages/server

```
packages/server/
├── src/
│   ├── bus/                  # 消息总线
│   │   ├── handlers/         # 各类消息处理器
│   │   ├── broadcast-emitter.ts # 广播发射器
│   │   ├── message-bus.ts    # 消息总线核心
│   │   └── types.ts          # 消息类型定义
│   ├── tools/                # MCP 工具实现
│   │   ├── create-view.ts
│   │   ├── get-input.ts
│   │   ├── list-views.ts
│   │   └── workspace-root.ts
│   ├── consumed-state-machine.ts # 已消费状态机
│   ├── mcp-server.ts         # MCP 服务入口
│   ├── persistence.ts        # 持久化
│   ├── store.ts              # 【单一数据源】Store 接口定义
│   ├── workspace-registry.ts # 工作区注册表
│   ├── workspace-resolver.ts # 工作区解析器
│   ├── ws-server.ts          # WebSocket 服务
│   └── index.ts              # 包入口
├── test/integration/         # 集成测试
├── scripts/                  # 测试脚本
├── package.json
├── tsconfig.json
└── vitest.config.ts
```

**关键约束**：
- `store.ts` 是 Store 接口的**唯一权威**
- 客户端（vscode-extension/web-editor）通过 WebSocket 同步，**不直接访问 Store**
- `bus/types.ts` 是 WebSocket 消息类型的**唯一权威**

### 2.5 packages/vscode-extension

```
packages/vscode-extension/
├── src/                      # 插件主进程代码
│   ├── extension.ts          # 插件入口
│   ├── panel-manager.ts      # 面板管理（本地状态、转发逻辑）
│   ├── server-manager.ts     # 内嵌 server 管理
│   └── ws-client.ts          # WebSocket 客户端
├── webview/                  # webview 前端
│   ├── src/
│   │   ├── App.tsx           # 主应用
│   │   └── main.tsx          # 入口
│   ├── index.html
│   ├── tsconfig.json
│   └── vite.config.ts
├── resources/                # 资源文件
├── package.json              # VSCode 插件 manifest
└── tsconfig.json
```

### 2.6 packages/web-editor

```
packages/web-editor/
├── src/
│   ├── App.tsx               # 主应用
│   ├── main.tsx              # 入口
│   ├── store.ts              # 本地状态（乐观更新）
│   ├── hooks/
│   │   └── use-websocket.ts  # WebSocket Hook
│   └── vite-env.d.ts
├── .env                      # 环境变量
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## 3. .trae/ 配置目录

```
.trae/
├── rules/                    # 三层规则体系
│   ├── institution.md                  # Tier 1: 项目制度（alwaysApply）
│   ├── design-first.md                 # Tier 2: 设计先行（alwaysApply）
│   ├── code-standards.md               # Tier 2: 代码规范
│   ├── environment-standards.md        # Tier 2: 环境规范
│   ├── document-standards.md           # Tier 2: 文档规范
│   ├── sync-standards.md               # Tier 2: 接口同步规范
│   ├── prompt-standards.md             # Tier 2: Prompt 规范
│   ├── tdd-methodology.md              # Tier 3: TDD 方法论
│   ├── test-methodology.md             # Tier 3: 测试方法论
│   ├── review-methodology.md           # Tier 3: 审查方法论
│   ├── 审查文档.md                      # Tier 3: 实现前审查
│   ├── 审查方案落地情况.md              # Tier 3: 实现后审查
│   └── bugfix-methodology.md           # Tier 3: BUG 修复方法论
├── hooks/                    # Hook 自动化脚本（详见 §8）
└── hooks.json                # Hook 配置
```

---

## 4. e2e/ 端到端测试

```
e2e/
├── core-scenarios.spec.ts    # 核心场景测试
├── mcp-helpers.ts            # MCP 测试辅助
└── playwright.config.ts      # Playwright 配置（在根目录）
```

---

## 5. 配置文件

| 文件 | 用途 | 修改规则 |
|------|------|---------|
| `package.json` | 根 workspace 配置 | 新增包需更新 |
| `pnpm-workspace.yaml` | pnpm workspace 配置 | 新增包需更新 |
| `tsconfig.base.json` | TypeScript 基础配置 | 各包继承 |
| `.npmrc` | npm 配置 | 修改需评估影响 |
| `.gitignore` | Git 忽略规则 | 新增产物需添加 |
| `playwright.config.ts` | Playwright 配置 | E2E 测试调整时修改 |

---

## 6. docs/ 文档目录

```
docs/
├── architecture/             # 架构文档
│   └── 架构设计文档.md
├── design/                   # 设计文档（分形设计）
│   ├── fractal-design-{date}-{topic}/  # 分形设计目录（每个主题一个）
│   ├── {topic}.md            # 单主题设计文档
│   ├── directory-specification.md  # 本文件
│   ├── architecture-baseline.md    # 架构基线
│   └── api-response-matrix.md      # API 响应矩阵
├── debug/                    # 调试记录
├── graph/                    # 图论分析报告
├── refactor/                 # 重构方案
├── requirements/             # 需求文档
├── review/                   # 审查报告（证据驱动验收表）
├── testing/                  # 测试计划
├── help/                     # 帮助文档（开发者避坑手册等）
├── experience/               # 经验文件（活跃→归档，详见 document-standards.md §3）
├── archive/                  # 归档文档（按原路径镜像，详见 archive-index.md §2.2）
├── Issues/                   # 通用问题记录
├── achievement/              # 成就记录索引
├── test-results/             # 测试结果落盘
├── todo.md                   # 任务列表（持续更新，不归档）
├── 参考文档索引.md            # 主索引（活跃文档）
└── archive-index.md          # 归档索引
```

> 注：根目录下不应放置 `灵感.md` 等临时文件。临时灵感记录请放入 `docs/灵感.md`（如需保留），正式文档禁止以"灵感"命名。

### 6.1 文档生命周期

| 目录 | 用途 | 生命周期 |
|------|------|---------|
| `design/` | 设计文档 | 实现完成后状态标注 `[已执行]`，移入 `archive/` 或保留 |
| `debug/` | 调试记录 | 问题修复后可删除或归档 |
| `review/` | 审查报告 | 长期保留作为审查证据 |
| `achievement/` | 成就记录 | 长期累积 |
| `test-results/` | 测试结果 | 按日期落盘，定期清理 |

---

## 7. 新文件放置决策树

```
新增文件？
├── 是源码文件？
│   ├── 属于 Mermaid 解析/序列化 → packages/serializer/src/{对应子目录}/
│   ├── 属于 React 画布组件 → packages/editor/src/{对应子目录}/
│   ├── 属于 MCP/WebSocket 服务 → packages/server/src/{对应子目录}/
│   ├── 属于 VSCode 插件主进程 → packages/vscode-extension/src/
│   ├── 属于 VSCode webview → packages/vscode-extension/webview/src/
│   └── 属于 Web 编辑器 → packages/web-editor/src/
├── 是规则文件？
│   ├── 治理层（宪法级） → .trae/rules/institution.md
│   ├── 标准层（法律级） → .trae/rules/{领域}-standards.md
│   └── 方法论层（程序级） → .trae/rules/{流程}-methodology.md
├── 是设计文档？
│   ├── 单主题 → docs/design/{topic}.md
│   └── 多模块分形设计 → docs/design/fractal-design-{date}-{topic}/
├── 是审查报告？ → docs/review/review-{YYYYMMDD}-{topic}.md
├── 是调试记录？ → docs/debug/bug-hunt-{YYYYMMDD}-{topic}.md
├── 是测试结果？ → docs/test-results/{category}-{YYYYMMDD}.md
├── 是帮助文档？ → docs/help/{topic}.md
├── 是成就记录？ → docs/achievement/{date}-{topic}.md
├── 是经验文件？ → docs/experience/exp-{YYYYMMDD}-{topic}.md
└── 是 Issues 记录？ → docs/Issues/{topic}.md
```

---

## 8. .trae/hooks/ 目录

```
.trae/hooks/
├── help-docs-hook.ps1            # 帮助文档自动注入（SessionStart/UserPromptSubmit/Stop）
├── session-start-baseline.ps1    # Session 开始时记录 git 基线
└── stop-auto-review.ps1          # Stop 时检测变更并触发审查
```

**Hook 触发条件**：参见 `.trae/hooks.json` 配置。

---

## 9. README.md 规范

每个关键目录必须放置 `README.md`，说明：
1. 该目录的用途
2. 该目录下文件的命名规则
3. 该目录禁止放置什么文件

**关键目录**：
- `packages/serializer/src/README.md`
- `packages/editor/src/README.md`
- `packages/server/src/README.md`
- `packages/vscode-extension/src/README.md`
- `packages/web-editor/src/README.md`
- `docs/README.md`
- `.trae/rules/README.md`

---

## 10. 强制约束

1. **禁止跨层引用**（参见模块边界表 §2.1）
2. **禁止重新定义核心类型**（MermaidNode/MermaidEdge 仅在 `packages/serializer/src/types.ts`）
3. **禁止直接操作 Store**（客户端通过 WebSocket）
4. **禁止手改 Jison 文件**（由 `scripts/compile-jison.mts` 生成）
5. **新增包必须更新 `pnpm-workspace.yaml` 和根 `package.json`**
6. **新增文件必须遵循决策树 §7**
