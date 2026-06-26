# 模块4：SKILL规范 - 详细设计

## 模块信息

| 项目 | 内容 |
|------|------|
| 模块名称 | SKILL规范 |
| 模块职责 | AI交互规范文档、场景定义、工具使用说明、触发策略 |
| 关键技术 | SKILL.md格式、YAML frontmatter、渐进式披露、MCP工具调用规范 |
| 设计开始时间 | 2026-06-19 03:30:00 |
| 当前层级 | L1 功能模块级 |

## L1 设计分析

### 核心设计问题

1. **SKILL 文件格式**：标准 SKILL.md vs 渐进式披露（多文件）
2. **触发策略**：如何让 AI 准确识别两个场景并调用对应工具？
3. **场景定义**：两个预设场景的精确边界与触发条件
4. **工具使用规范**：AI 何时调用 create_view？何时调用 get_input？
5. **错误处理规范**：工具调用失败时 AI 的行为指引
6. **Mermaid 代码规范**：AI 生成 mermaid 代码时应遵循的格式约束
7. **SKILL 安装与配置**：用户如何安装 SKILL 并连接 MCP 服务
8. **消费状态交互**：AI 如何处理"画布已消费"的反馈

### 技术调研结论（2026-06-19）

#### SKILL 标准格式（Claude Code v2.1.76+）

**文件结构**：
```
skills/[skill-name]/
├── SKILL.md          # 主入口，YAML frontmatter + Markdown 主体
├── reference.md      # 可选：详细参考文档
├── examples.md       # 可选：示例库
└── scripts/          # 可选：辅助脚本
```

**YAML frontmatter 必需字段**：

| 字段 | 用途 | 示例 |
|------|------|------|
| `name` | 唯一标识，kebab-case | `mermaid-flow-editor` |
| `description` | **触发器**（非摘要），使用 "Use when..." 句式 | `Use when user wants to visualize a flowchart or draw a process diagram...` |
| `allowed-tools` | 允许的工具列表 | `mcp__mermaid-editor__create_view, mcp__mermaid-editor__get_input` |
| `version` | 语义版本 | `1.0.0` |

**可选字段**：

| 字段 | 用途 |
|------|------|
| `when_to_use` | 更精确的调用条件 |
| `user-invocable` | 是否可作为斜杠命令调用 |
| `mcp-servers` | 依赖的 MCP 服务 |
| `model` | 首选模型 |

#### 关键设计原则

1. **description 是触发器，不是摘要**：Claude Code 通过 description 字段决定是否加载 SKILL
2. **使用 "Use when..." 句式**：明确触发条件
3. **包含触发关键词**：用户可能说的短语
4. **只授予必要工具**：最小权限原则
5. **渐进式披露**：复杂 SKILL 拆分多文件，SKILL.md 保持简短

#### MCP 工具调用 Prompt 工程要点

- 明确工具调用决策规则（"use tool X when..."）
- 定义错误恢复分支
- 指定停止条件（避免无限工具循环）
- 结构化输出格式

## L1 设计决策

| 序号 | 时间戳 | 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|------|--------|--------|-------|-------|-------|----------|----------|
| 4.1 | 03:35:00 | SKILL 文件结构 | 单文件 SKILL.md | 渐进式披露（多文件） | 混合模式 | 混合模式 | SKILL.md核心规范常驻，examples.md示例库按需加载 |
| 4.2 | 03:35:00 | 触发策略 | 关键词触发 | 语义触发 | 混合触发 | 混合触发 | 关键词+语义描述结合，兼顾准确率和覆盖面 |
| 4.3 | 03:35:00 | 场景定义粒度 | 粗粒度（2场景） | 细粒度（多子场景） | 混合粒度 | 粗粒度（2场景） | 仅定义两个预设场景，简单明了 |
| 4.4 | 03:35:00 | Mermaid代码规范 | 宽松（仅语法正确） | 严格（限定形状/边样式） | 分级规范 | 分级规范 | 核心规范必须遵守+推荐规范建议遵守，平衡兼容性和灵活性 |

### 用户补充说明（重要，影响 SKILL 核心定位）

> "用户调用技能默认需要读图，其他情况按需读图。生成什么图AI自己确定，大多数AI IDE支持识别mermaid，没那么重要。但是输入是个空白。"

> （调研后补充）"核心痛点是AI集成。mermaid-visual-editor是网页端，需要复制到聊天框中，很割裂。"

**设计影响（重大调整）**：

1. **get_input 是 SKILL 的核心价值**：
   - AI IDE 无法直接读取用户在编辑器中画的图，这是真正的能力空白
   - 用户主动调用 SKILL 时，AI 应**默认调用 get_input** 读取用户的图
   - get_input 填补了"用户画图 → AI 理解"这一断链
   - **现有工具（mermaid-visual-editor等）是独立网页端，需要手动复制 mermaid 代码到 AI 聊天框，体验割裂**
   - 我们通过 MCP 协议让 AI 直接读取画布状态，**无需复制粘贴**，实现无缝集成

2. **create_view 是可选增强功能**：
   - 大多数 AI IDE 已支持 mermaid 代码块渲染，AI 直接输出 mermaid 代码即可
   - create_view 提供更友好的可视化展示（弹出画布、可编辑），但非必需
   - AI 自主判断是否调用 create_view（无需强制规则）

3. **触发逻辑调整**：
   - **用户主动调用 SKILL**（如 `/mermaid-flow-editor`）→ 默认调用 get_input 读图
   - **AI 自主识别场景**（用户提到"画图"/"流程"）→ 按需决定调用哪个工具
   - **create_view 触发**：AI 自主判断，无强制规则

4. **SKILL 核心定位重新表述**：
   - 原定位：双向交互（create_view + get_input 并重）
   - 新定位：**以 get_input 为核心**（填补输入空白），create_view 为增强（可选的可视化展示）
   - **差异化价值**：通过 MCP 协议消除"编辑器↔AI对话"的复制粘贴割裂感

### 调研支撑（2026-06-19）

**学术支撑**：
- [FloCA论文 (arXiv 2602.14035)](https://arxiv.org/html/2602.14035v1) 明确指出："LLM 缺乏表示和推理流程图拓扑的显式机制，容易产生幻觉"
- 证实了"AI 无法直接理解流程图"是真实痛点

**竞品分析**：
- 现有 mermaid 可视化编辑器（mermaid-visual-editor、Visual Mermaid Editor、Flowova）都支持"图→代码"
- 但它们都是**独立应用**，与 AI 对话割裂，需要手动复制粘贴
- **没有"编辑器→AI对话"的直接 MCP 集成方案**，这是我们要填补的空白

### 决策点详细说明

#### 决策点 4.1：SKILL 文件结构

**方案A：单文件 SKILL.md**
- 所有内容（触发条件、工具规范、场景定义、示例）放在一个 SKILL.md 中
- 优点：简单直接，易于安装和分发
- 缺点：文件较长时影响可读性，无法按需加载
- 适用：SKILL 内容较少（<200行）

**方案B：渐进式披露（多文件）**
- SKILL.md 作为主入口（简短），详细内容拆分到 reference.md、examples.md
- 优点：按需加载，节省 token，可读性好
- 缺点：文件管理复杂
- 适用：SKILL 内容较多，包含大量示例和规范

**方案C：混合模式**
- SKILL.md 包含核心规范，examples.md 包含示例库
- 优点：核心规范常驻，示例按需加载
- 缺点：需要明确划分核心与示例边界

#### 决策点 4.2：触发策略

**方案A：关键词触发**
- description 中明确列出触发关键词（"画流程图"、"展示流程"、"mermaid"等）
- 优点：触发准确率高，易于测试
- 缺点：可能遗漏未列举的表达方式

**方案B：语义触发**
- description 描述场景语义（"当用户需要可视化流程时"）
- 优点：覆盖面广，适应多种表达
- 缺点：可能误触发，准确率依赖模型理解

**方案C：混合触发**
- 关键词 + 语义描述结合
- 优点：兼顾准确率和覆盖面
- 缺点：description 较长

#### 决策点 4.3：场景定义粒度

**方案A：粗粒度（2场景）**
- 仅定义两个预设场景：用户→AI、AI→用户
- 优点：简单明了
- 缺点：可能无法覆盖细分用例

**方案B：细粒度（多子场景）**
- 每个场景拆分为多个子场景（如"展示架构图"、"展示数据流"、"展示业务流程"等）
- 优点：指导精细
- 缺点：复杂度高

**方案C：混合粒度**
- 定义2个主场景，每个主场景下列出常见子场景示例
- 优点：主次分明，灵活适应
- 缺点：需要平衡详细度

#### 决策点 4.4：Mermaid 代码规范

**方案A：宽松（仅语法正确）**
- AI 生成的 mermaid 代码只需语法正确即可
- 优点：AI 自由度高
- 缺点：可能使用编辑器不支持的形状/边样式

**方案B：严格（限定形状/边样式）**
- 严格限定 AI 只能使用模块1定义的14种形状和8种边样式
- 优点：确保编辑器兼容
- 缺点：限制 AI 表达能力

**方案C：分级规范**
- 核心规范（必须遵守）：语法正确、使用 flowchart 类型
- 推荐规范（建议遵守）：使用编辑器支持的形状/边样式
- 优点：平衡兼容性和灵活性
- 缺点：AI 可能不严格遵守推荐规范

## 用户交互设计

### 场景一：用户画图 → AI 对话（get_input）

```
┌─────────────────────────────────────────────────────────────┐
│              场景一：用户画图输入到 AI 对话                    │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  [用户] 在编辑器画布上绘制流程图                              │
│     │                                                       │
│     ▼                                                       │
│  [用户] 在 AI 对话中说："看看我画的流程图" / "分析这个流程"   │
│     │                                                       │
│     ▼                                                       │
│  [AI] 识别到 SKILL 触发条件                                  │
│     │                                                       │
│     ▼                                                       │
│  [AI] 调用 mcp__mermaid-editor__get_input 工具              │
│     │                                                       │
│     ▼                                                       │
│  [MCP服务] 检查 consumed 状态                                │
│     │                                                       │
│     ├── consumed=false ──► 返回 mermaid 代码                │
│     │                       标记 consumed=true              │
│     │                       AI 基于代码进行分析/回答         │
│     │                                                       │
│     └── consumed=true  ──► 返回"画布已消费"提示              │
│                             AI 提示用户"请点击重新启用"      │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

### 场景二：AI 输出 → 用户可视化（create_view）

```
┌─────────────────────────────────────────────────────────────┐
│              场景二：AI 关键流程用 mermaid 展示给用户          │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  [用户] 在 AI 对话中提问复杂问题                              │
│     │  例："解释一下用户登录的完整流程"                       │
│     │                                                       │
│     ▼                                                       │
│  [AI] 生成回答（文字 + mermaid 代码）                        │
│     │                                                       │
│     ▼                                                       │
│  [AI] 识别到需要可视化展示的关键流程                          │
│     │  触发条件：                                           │
│     │  - 流程包含3个以上步骤                                 │
│     │  - 涉及多组件交互                                     │
│     │  - 用户明确要求"画图"/"可视化"                         │
│     │                                                       │
│     ▼                                                       │
│  [AI] 调用 mcp__mermaid-editor__create_view 工具            │
│     │  参数：{ mermaid: "flowchart TD\n...", title: "..." } │
│     │                                                       │
│     ▼                                                       │
│  [MCP服务] 解析 mermaid 代码 → 更新画布状态                  │
│     │        WebSocket 通知 → VScode插件/Web编辑器弹出       │
│     │                                                       │
│     ▼                                                       │
│  [用户] 在编辑器中看到可视化流程图                            │
│     │  可进一步编辑、调整、导出                              │
│     │                                                       │
│     ▼                                                       │
│  [AI] 继续对话（文字回答 + 可视化展示互补）                  │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

## SKILL 内容设计（基于决策调整后）

### 文件结构（混合模式）

```
skills/mermaid-flow-editor/
├── SKILL.md          # 主入口：frontmatter + 核心规范 + 决策树（常驻加载）
└── examples.md       # 示例库：多场景示例（按需加载）
```

### SKILL.md frontmatter

```yaml
---
name: mermaid-flow-editor
description: |
  Use when the user wants you to read a flowchart they've drawn in the visual
  editor, or when they mention drawing/drawing a process. Also use when you
  want to show a flow to the user in an interactive editable canvas.
  Triggers: "看看我画的", "分析这个流程", "我画了个图", "读取画布",
  "画流程图", "展示流程", "可视化流程", "mermaid", "flowchart",
  "process diagram", "read my drawing", "visualize flow".
  Core capability: read user's drawn flowcharts via get_input (fills the gap
  where AI IDEs cannot read visual editor content).
  Enhancement: show flows via create_view (optional, since most AI IDEs
  render mermaid code blocks natively).
allowed-tools: mcp__mermaid-editor__get_input, mcp__mermaid-editor__create_view
version: 1.1.0
author: mermaid-editor-team
license: MIT
mcp-servers:
  - mermaid-editor
user-invocable: true
---
```

### SKILL.md 主体结构

```markdown
# Mermaid 流程图双向编辑器

## 核心定位

本 SKILL 的核心价值是**读取用户在可视化编辑器中绘制的流程图**（get_input），
填补 AI IDE 无法直接读取用户画图的能力空白。

辅助功能是**将流程图展示到可编辑画布**（create_view），提供比 mermaid 代码块
更友好的可视化交互体验（可选，因为大多数 AI IDE 已支持 mermaid 代码块渲染）。

## 工具使用决策树

### 默认行为：用户主动调用本 SKILL 时
**立即调用 get_input 读取用户画布内容**，然后基于读取到的 mermaid 代码进行
分析、回答或后续操作。

### 场景一：用户 → AI（get_input，核心场景）

**何时调用 get_input**：
- 用户主动调用本 SKILL 时（默认行为）
- 用户说"看看我画的"/"分析这个流程"/"我画了个图"时
- 用户提到在编辑器中绘制了内容时
- 用户要求基于其绘制的流程进行分析/优化/修改时

**get_input 返回处理**（修复：status 字段替代 consumed，消除语义歧义）：
- `status: 'success'` → 正常获取 mermaid 代码，进行分析/回答
- `status: 'already_consumed'` → 提示用户："画布内容已被消费，请点击'重新启用'或编辑画布后再次询问"
  （不要重复调用 get_input）
- `status: 'empty'` → 提示用户："画布为空，请先在编辑器中绘制流程图"
- `status: 'ai_content'` → 提示用户："画布当前内容为AI生成，如需分析请先编辑画布"

### 场景二：AI → 用户（create_view，增强场景）

**何时调用 create_view**（AI 自主判断，无强制规则）：
- 当 mermaid 流程图较复杂（5+节点），希望提供可编辑画布时
- 当用户可能需要进一步交互编辑流程图时
- 当希望提供比代码块更友好的可视化体验时

**何时不调用 create_view**（直接输出 mermaid 代码块即可）：
- 简单流程图（<5节点）
- 用户只需查看，无需交互编辑
- 大多数 AI IDE 已支持 mermaid 代码块渲染，直接输出代码即可

### 何时不调用任何工具
- 用户只是询问 mermaid 语法
- 用户要求修改代码（非流程图相关）
- 简单的2步流程（直接文字描述即可）

## Mermaid 代码规范（分级）

### 核心规范（必须遵守）
- 使用 `flowchart TD` 或 `flowchart LR` 开头
- 语法正确，可被 mermaid 解析器解析
- 节点 ID 使用简短标识（A, B, C 或有意义的名称）

### 推荐规范（建议遵守，确保编辑器兼容）
- 节点形状（14种）：rect `[文本]`, rounded `(文本)`, stadium `([文本])`,
  diamond `{文本}`, circle `((文本))`, cylinder `[(文本)]`,
  hexagon `{{文本}}`, parallelogram `[/文本/]`, subroutine `[[文本]]`,
  doublecircle `(((文本)))`, asymmetric `>文本]`,
  parallelogram-reverse `[\文本\]`, trapezoid `[/文本\]`, trapezoid-reverse `[\文本/]`
- 边样式（8种）：arrow `-->`, line `---`, dotted `-.-`,
  dotted-arrow `-.->`, thick `==>`, circle `---o`, cross `---x`,
  bidirectional `<--->`

### 不支持的语法（避免使用）
- 非 flowchart 类型（sequenceDiagram, classDiagram 等）
- 复杂子图嵌套（subgraph 嵌套超过2层）
- 自定义 CSS 样式

## 错误处理

### get_input 失败
- 服务不可用：提示用户"编辑器服务未启动，请先启动 mermaid 编辑器服务"
- 画布为空（status: 'empty'）：提示用户"画布为空，请先在编辑器中绘制流程图"
- 已消费（status: 'already_consumed'）：提示用户"画布内容已被消费，请点击'重新启用'或编辑画布后再次询问"

### create_view 失败（修复：移除降级方案，遵循"fallback是掩盖主逻辑缺陷的低级做法"规则）
- 解析错误：AI 修正 mermaid 代码后重试（最多1次），仍失败则向用户展示具体解析错误信息，让用户决定如何处理
- 服务不可用：提示用户"编辑器服务未启动，请先启动 mermaid 编辑器服务"，不降级为代码块输出

### 避免无限循环
- get_input 返回 `status: 'already_consumed'` 后，不要重复调用，直接提示用户
- create_view 解析失败最多重试1次，仍失败则展示错误信息
```

### examples.md 示例库（按需加载）

```markdown
# Mermaid 流程图编辑器 - 示例库

## 示例1：用户主动调用 SKILL（默认读图）

用户：/mermaid-flow-editor
AI 行为：
1. 立即调用 get_input 读取画布
2. 获取 mermaid 代码后分析
3. 回答："我看到你画了一个[XXX流程]，包含N个节点..."

## 示例2：用户要求分析画的图

用户："看看我画的登录流程图，有什么问题吗？"
AI 行为：
1. 调用 get_input 获取 mermaid 代码
2. 分析流程逻辑
3. 给出反馈："你的流程图整体合理，但建议在验证步骤后增加..."

## 示例3：AI 展示复杂流程（create_view）

用户："解释一下微服务架构的请求处理流程"
AI 行为：
1. 文字简要说明
2. 调用 create_view 传入 mermaid 代码（因为流程复杂，提供可编辑画布）
3. 继续文字补充说明

## 示例4：AI 直接输出代码块（不调用 create_view）

用户："画一个简单的 if-else 流程"
AI 行为：
1. 直接输出 mermaid 代码块（流程简单，无需 create_view）
   ```mermaid
   flowchart TD
     A[开始] --> B{条件}
     B -->|是| C[执行A]
     B -->|否| D[执行B]
   ```
2. 简要说明

## 示例5：处理已消费状态

用户："再分析一下我画的图"
AI 行为：
1. 调用 get_input
2. 返回 status: 'already_consumed'
3. 回答："画布内容已被消费，请点击编辑器中的'重新启用'按钮或编辑画布后再次询问"
```

## L2 子功能划分

| 子功能 | 职责 | 优先级 |
|--------|------|--------|
| L2-4.1 SKILL.md 主文件 | frontmatter + 核心定位 + 决策树 + 代码规范 + 错误处理 | P0 |
| L2-4.2 examples.md 示例库 | 5+场景示例（用户调用、读图、展示、降级、已消费处理） | P0 |
| L2-4.3 安装配置说明 | SKILL 安装与 MCP 连接配置（README 或独立文档） | P1 |
| L2-4.4 触发关键词清单 | 混合触发策略的关键词与语义描述清单 | P1 |

## L2 详细设计

### L2-4.1 SKILL.md 主文件

**职责**：SKILL 主入口文件，包含 frontmatter 元数据 + 核心定位 + 工具使用决策树 + Mermaid 代码规范 + 错误处理

**文件位置**：`skills/mermaid-flow-editor/SKILL.md`

**完整内容设计**：

```markdown
---
name: mermaid-flow-editor
description: |
  Use when the user wants you to read a flowchart they've drawn in the visual
  editor, or when they mention drawing/drawing a process. Also use when you
  want to show a flow to the user in an interactive editable canvas.
  Triggers: "看看我画的", "分析这个流程", "我画了个图", "读取画布",
  "画流程图", "展示流程", "可视化流程", "mermaid", "flowchart",
  "process diagram", "read my drawing", "visualize flow".
  Core capability: read user's drawn flowcharts via get_input (fills the gap
  where AI IDEs cannot read visual editor content).
  Enhancement: show flows via create_view (optional, since most AI IDEs
  render mermaid code blocks natively).
allowed-tools: mcp__mermaid-editor__get_input, mcp__mermaid-editor__create_view
version: 1.1.0
author: mermaid-editor-team
license: MIT
mcp-servers:
  - mermaid-editor
user-invocable: true
---

# Mermaid 流程图双向编辑器

## 核心定位

本 SKILL 的核心价值是**读取用户在可视化编辑器中绘制的流程图**（get_input），
填补 AI IDE 无法直接读取用户画图的能力空白。

辅助功能是**将流程图展示到可编辑画布**（create_view），提供比 mermaid 代码块
更友好的可视化交互体验（可选，因为大多数 AI IDE 已支持 mermaid 代码块渲染）。

**差异化价值**：通过 MCP 协议消除"编辑器↔AI对话"的复制粘贴割裂感。

## 工具使用决策树

### 默认行为：用户主动调用本 SKILL 时
**立即调用 get_input 读取用户画布内容**，然后基于读取到的 mermaid 代码进行
分析、回答或后续操作。

### 场景一：用户 → AI（get_input，核心场景）

**何时调用 get_input**：
- 用户主动调用本 SKILL 时（默认行为）
- 用户说"看看我画的"/"分析这个流程"/"我画了个图"时
- 用户提到在编辑器中绘制了内容时
- 用户要求基于其绘制的流程进行分析/优化/修改时

**get_input 返回处理**（修复：status 字段替代 consumed，消除语义歧义）：
- `status: 'success'` → 正常获取 mermaid 代码，进行分析/回答
- `status: 'already_consumed'` → 提示用户："画布内容已被消费，请点击'重新启用'或编辑画布后再次询问"
  （不要重复调用 get_input）
- `status: 'empty'` → 提示用户："画布为空，请先在编辑器中绘制流程图"
- `status: 'ai_content'` → 提示用户："画布当前内容为AI生成，如需分析请先编辑画布"

### 场景二：AI → 用户（create_view，增强场景）

**何时调用 create_view**（AI 自主判断，无强制规则）：
- 当 mermaid 流程图较复杂（5+节点），希望提供可编辑画布时
- 当用户可能需要进一步交互编辑流程图时
- 当希望提供比代码块更友好的可视化体验时

**何时不调用 create_view**（直接输出 mermaid 代码块即可）：
- 简单流程图（<5节点）
- 用户只需查看，无需交互编辑
- 大多数 AI IDE 已支持 mermaid 代码块渲染，直接输出代码即可

### 何时不调用任何工具
- 用户只是询问 mermaid 语法
- 用户要求修改代码（非流程图相关）
- 简单的2步流程（直接文字描述即可）

## Mermaid 代码规范（分级）

### 核心规范（必须遵守）
- 使用 `flowchart TD` 或 `flowchart LR` 开头
- 语法正确，可被 mermaid 解析器解析
- 节点 ID 使用简短标识（A, B, C 或有意义的名称）

### 推荐规范（建议遵守，确保编辑器兼容）
- 节点形状（14种）：rect `[文本]`, rounded `(文本)`, stadium `([文本])`,
  diamond `{文本}`, circle `((文本))`, cylinder `[(文本)]`,
  hexagon `{{文本}}`, parallelogram `[/文本/]`, subroutine `[[文本]]`,
  doublecircle `(((文本)))`, asymmetric `>文本]`,
  parallelogram-reverse `[\文本\]`, trapezoid `[/文本\]`, trapezoid-reverse `[\文本/]`
- 边样式（8种）：arrow `-->`, line `---`, dotted `-.-`,
  dotted-arrow `-.->`, thick `==>`, circle `---o`, cross `---x`,
  bidirectional `<--->`

### 不支持的语法（避免使用）
- 非 flowchart 类型（sequenceDiagram, classDiagram 等）
- 复杂子图嵌套（subgraph 嵌套超过2层）
- 自定义 CSS 样式

## 错误处理

### get_input 失败
- 服务不可用：提示用户"编辑器服务未启动，请先启动 mermaid 编辑器服务"
- 画布为空（status: 'empty'）：提示用户"画布为空，请先在编辑器中绘制流程图"
- 已消费（status: 'already_consumed'）：提示用户"画布内容已被消费，请点击'重新启用'或编辑画布后再次询问"

### create_view 失败（修复：移除降级方案，遵循"fallback是掩盖主逻辑缺陷的低级做法"规则）
- 解析错误：AI 修正 mermaid 代码后重试（最多1次），仍失败则向用户展示具体解析错误信息，让用户决定如何处理
- 服务不可用：提示用户"编辑器服务未启动，请先启动 mermaid 编辑器服务"，不降级为代码块输出

### 避免无限循环
- get_input 返回 `status: 'already_consumed'` 后，不要重复调用，直接提示用户
- create_view 解析失败最多重试1次，仍失败则展示错误信息

## 示例参考

详细示例请参阅 examples.md（按需加载）。
```

**依赖关系**：
- 依赖模块3（MCP服务端提供 get_input/create_view 工具）
- 被 Claude Code / AI IDE 加载和匹配

---

### L2-4.2 examples.md 示例库

**职责**：提供多场景示例，按需加载，指导 AI 正确使用工具

**文件位置**：`skills/mermaid-flow-editor/examples.md`

**完整内容设计**：

```markdown
# Mermaid 流程图编辑器 - 示例库

本文件提供 SKILL 使用的详细示例。Claude Code 在需要时按需加载本文件。

## 示例1：用户主动调用 SKILL（默认读图）

**场景**：用户主动调用 SKILL，期望 AI 读取画布内容

**用户输入**：/mermaid-flow-editor

**AI 行为**：
1. 立即调用 get_input 读取画布
2. 获取 mermaid 代码后分析
3. 回答示例："我看到你画了一个[XXX流程]，包含N个节点、M条边。整体流程是..."

**关键点**：用户主动调用时，默认调用 get_input，无需用户额外说明

---

## 示例2：用户要求分析画的图

**场景**：用户在编辑器中画了流程图，希望 AI 分析

**用户输入**："看看我画的登录流程图，有什么问题吗？"

**AI 行为**：
1. 调用 get_input 获取 mermaid 代码
2. 分析流程逻辑
3. 回答示例：
   "你的流程图整体合理，包含以下节点：
   - A[用户输入凭据] → B{验证成功?}
   - B -->|是| C[生成Token]
   - B -->|否| D[提示错误]
   
   建议：
   1. 在验证步骤后增加日志记录节点
   2. 错误提示后应回到输入步骤（循环）"

**关键点**：基于读取的 mermaid 代码进行专业分析

---

## 示例3：AI 展示复杂流程（create_view）

**场景**：用户询问复杂流程，AI 判断需要可视化展示

**用户输入**："解释一下微服务架构的请求处理流程"

**AI 行为**：
1. 文字简要说明
2. 调用 create_view 传入 mermaid 代码（因为流程复杂，提供可编辑画布）
3. 继续文字补充说明

**调用示例**：
```
mcp__mermaid-editor__create_view({
  mermaid: "flowchart TD\n  A[客户端] --> B[API网关]\n  B --> C{服务路由}\n  C --> D[用户服务]\n  C --> E[订单服务]\n  D --> F[(数据库)]\n  E --> F",
  title: "微服务请求处理流程"
})
```

**关键点**：复杂流程（5+节点）使用 create_view 提供可编辑画布

---

## 示例4：AI 直接输出代码块（不调用 create_view）

**场景**：用户要求画简单流程，AI 直接输出 mermaid 代码块

**用户输入**："画一个简单的 if-else 流程"

**AI 行为**：
1. 直接输出 mermaid 代码块（流程简单，无需 create_view）
2. 简要说明

**输出示例**：
```mermaid
flowchart TD
  A[开始] --> B{条件}
  B -->|是| C[执行A]
  B -->|否| D[执行B]
  C --> E[结束]
  D --> E
```

**关键点**：简单流程（<5节点）直接输出代码块，大多数 AI IDE 可渲染

---

## 示例5：处理已消费状态

**场景**：AI 已消费画布内容，用户再次要求分析

**用户输入**："再分析一下我画的图"

**AI 行为**：
1. 调用 get_input
2. 返回 status: 'already_consumed'
3. 回答："画布内容已被消费，请点击编辑器中的'重新启用'按钮或编辑画布后再次询问"

**关键点**：不要重复调用 get_input，直接提示用户重新启用或编辑画布

---

## 示例6：get_input 服务不可用

**场景**：编辑器服务未启动

**用户输入**："看看我画的流程图"

**AI 行为**：
1. 调用 get_input 失败（服务不可用）
2. 回答："编辑器服务未启动，请先启动 mermaid 编辑器服务。启动命令：npm run start"

**关键点**：服务不可用时给出明确的启动指引

---

## 示例7：create_view 解析失败处理（P2-18 修正：对齐 L2-4.1"移除降级方案"）

**场景**：AI 生成的 mermaid 代码有语法错误

**AI 行为**：
1. 调用 create_view 失败（解析错误）
2. 修正 mermaid 代码后重试1次
3. 若仍失败，向用户展示具体解析错误信息，让用户决定如何处理（不降级为代码块输出，遵循"fallback是掩盖主逻辑缺陷的低级做法"规则）

**关键点**：create_view 失败时展示错误信息而非降级为代码块，保证用户能感知问题并决策
```

**依赖关系**：
- 被 SKILL.md 引用（"详细示例请参阅 examples.md"）
- Claude Code 按需加载

---

### L2-4.3 安装配置说明

**职责**：指导用户安装 SKILL 并配置 MCP 连接

**文件位置**：`skills/mermaid-flow-editor/README.md`

**完整内容设计**：

```markdown
# Mermaid 流程图编辑器 SKILL - 安装指南

## 前置条件

1. Node.js 18+
2. Claude Code 或支持 MCP 的 AI IDE（Cursor、VSCode + Copilot 等）
3. mermaid-editor MCP 服务（本项目模块3）

## 安装步骤

### 步骤1：安装 MCP 服务

```bash
# 克隆项目
git clone <project-repo>
cd mermaid-editor

# 安装依赖
npm install

# 构建项目
npm run build
```

### 步骤2：启动 MCP 服务

```bash
# 启动 MCP 服务端（默认端口 3000）
npm run start

# 服务启动后可访问：
# - MCP 端点：http://localhost:3000/mcp
# - WebSocket：ws://localhost:3000/ws
# - Web 编辑器：http://localhost:3000
```

### 步骤3：配置 AI IDE 的 MCP 连接

#### Claude Code 配置

编辑 `~/.claude/claude_desktop_config.json`：

```json
{
  "mcpServers": {
    "mermaid-editor": {
      "url": "http://localhost:3000/mcp",
      "transport": "streamable-http"
    }
  }
}
```

#### Cursor 配置

编辑 `~/.cursor/mcp.json`：

```json
{
  "mcpServers": {
    "mermaid-editor": {
      "url": "http://localhost:3000/mcp",
      "transport": "streamable-http"
    }
  }
}
```

### 步骤4：安装 SKILL

#### 方式A：项目级安装（推荐）

```bash
# Windows (PowerShell)
New-Item -ItemType Directory -Force -Path .claude\skills\mermaid-flow-editor
Copy-Item -Path skills\mermaid-flow-editor\* -Destination .claude\skills\mermaid-flow-editor\ -Recurse

# Linux/macOS
mkdir -p .claude/skills/mermaid-flow-editor
cp -r skills/mermaid-flow-editor/* .claude/skills/mermaid-flow-editor/
```

#### 方式B：用户级安装（全局可用）

```bash
# Windows (PowerShell)
Copy-Item -Path skills\mermaid-flow-editor -Destination $env:USERPROFILE\.claude\skills\ -Recurse

# Linux/macOS
cp -r skills/mermaid-flow-editor ~/.claude/skills/
```

### 步骤5：验证安装

1. 重启 Claude Code / AI IDE
2. 在对话中输入："看看我画的流程图"
3. AI 应该调用 get_input 工具读取画布内容

## 使用方式

### 场景一：用户画图 → AI 分析

1. 打开 Web 编辑器（http://localhost:3000）或 VSCode 插件
2. 在画布上绘制流程图
3. 在 AI 对话中说："看看我画的流程图" 或调用 `/mermaid-flow-editor`
4. AI 自动调用 get_input 读取画布并分析

### 场景二：AI 展示流程 → 用户查看

1. 在 AI 对话中询问复杂流程（如"解释用户登录流程"）
2. AI 判断是否调用 create_view 展示到画布
3. 在编辑器中查看可视化流程图，可进一步编辑

## 故障排查

### MCP 服务连接失败
- 检查 MCP 服务是否启动：`curl http://localhost:3000/mcp`
- 检查端口是否被占用：
  - Windows: `netstat -ano | findstr :3000`
  - Linux/macOS: `lsof -i :3000`
- 检查防火墙设置

### SKILL 未触发
- 检查 SKILL 文件位置是否正确
- 检查 frontmatter 的 description 字段是否包含触发关键词
- 重启 AI IDE

### get_input 返回"画布已消费"
- 在编辑器中点击"重新启用"按钮
- 或编辑画布（编辑后自动重置为待消费）
- 重新询问 AI

## 卸载

```bash
# Windows (PowerShell)
Remove-Item -Recurse -Force .claude\skills\mermaid-flow-editor

# Linux/macOS
rm -rf .claude/skills/mermaid-flow-editor

# 移除 MCP 配置（编辑 claude_desktop_config.json，删除 mermaid-editor 条目）

# 停止 MCP 服务
# (Ctrl+C 停止 npm run start)
```
```

**依赖关系**：
- 依赖模块3（MCP服务端）
- 用户按此说明安装配置

---

### L2-4.4 触发关键词清单

**职责**：定义混合触发策略的关键词与语义描述，确保 SKILL 准确激活

**文件位置**：SKILL.md frontmatter 的 description 字段（已包含）+ 本清单作为设计参考

**关键词清单（中文）**：

| 类别 | 关键词 | 触发场景 |
|------|--------|---------|
| 读图类 | "看看我画的" | 用户要求 AI 读取画布 |
| 读图类 | "分析这个流程" | 用户要求分析流程图 |
| 读图类 | "我画了个图" | 用户提到画了图 |
| 读图类 | "读取画布" | 用户要求读取画布 |
| 读图类 | "我画的流程图" | 用户提到自己的流程图 |
| 读图类 | "看看这个图" | 用户要求查看图 |
| 展示类 | "画流程图" | 用户要求画流程图 |
| 展示类 | "展示流程" | 用户要求展示流程 |
| 展示类 | "可视化流程" | 用户要求可视化 |
| 展示类 | "画一个流程" | 用户要求画流程 |
| 通用类 | "mermaid" | 用户提到 mermaid |
| 通用类 | "flowchart" | 用户提到 flowchart |
| 通用类 | "流程图" | 用户提到流程图 |

**关键词清单（英文）**：

| 类别 | 关键词 | 触发场景 |
|------|--------|---------|
| Read | "read my drawing" | User wants AI to read canvas |
| Read | "analyze this flow" | User wants flow analysis |
| Read | "I drew a diagram" | User mentions drawing |
| Read | "read the canvas" | User wants canvas read |
| Show | "draw a flowchart" | User wants flowchart drawn |
| Show | "visualize the flow" | User wants visualization |
| Show | "show the process" | User wants process shown |
| General | "mermaid" | User mentions mermaid |
| General | "flowchart" | User mentions flowchart |
| General | "process diagram" | User mentions process diagram |

**语义描述**（用于 description 字段）：
- "Use when the user wants you to read a flowchart they've drawn in the visual editor"
- "Use when they mention drawing/drawing a process"
- "Use when you want to show a flow to the user in an interactive editable canvas"

**触发优先级**：
1. **最高优先级**：用户主动调用 `/mermaid-flow-editor` → 默认调用 get_input
2. **高优先级**：读图类关键词（"看看我画的"、"分析这个流程"等）→ 调用 get_input
3. **中优先级**：展示类关键词（"画流程图"、"展示流程"等）→ AI 判断调用 create_view 或直接输出代码
4. **低优先级**：通用类关键词（"mermaid"、"flowchart"等）→ AI 根据上下文判断

**依赖关系**：
- 嵌入 SKILL.md frontmatter 的 description 字段
- Claude Code 原生匹配机制使用此清单进行 SKILL 激活
