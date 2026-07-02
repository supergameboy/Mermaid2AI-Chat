# 需求规格说明书（SRS）— Sequence 重新设计

## 文档信息

| 项 | 内容 |
|----|------|
| 文档名称 | 需求规格说明书（Software Requirements Specification） |
| 项目名称 | mermaid 反向编辑器 — Sequence 重新设计 |
| 版本 | v1.0 |
| 编写日期 | 2026-07-01 |
| 作者 | 文档生成子 Agent |
| 状态 | [未执行] |
| 上游设计 | [fractal-design-20260701-sequence重新设计-总规划.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-总规划.md) |
| 优先级标准 | [institution.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/institution.md) 第 4 章 P0/P1/P2/P3 分级 |
| 需求总数 | 23 条（L0×4 + B1×3 + B2×3 + B3×4 + B4×6 + B5×3） |

---

## 1. 引言

### 1.1 目的

本文档基于 [Sequence 重新设计总规划](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-总规划.md) 及其 5 个 L1 模块设计文档（B1-B5），系统化提炼 sequence 重新设计的全部功能需求与非功能需求，建立统一的需求 ID 体系，为设计、实现、测试、验收提供单一需求真相源。

本文档遵循 [institution.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/institution.md) 第 1 章核心原则 1（单一数据源）——本文档是 sequence 重新设计需求的唯一权威来源。

### 1.2 范围

本文档覆盖 sequence 重新设计的全部需求范围：

- **L0 概念级需求**（4 条）：架构方向、技术路线、数据模型、对标策略
- **B1 标准形式识别闭环**（3 条）：yaml metadata、sanitizeText 架构、mapAstToCanvasState 完整性
- **B2 双模型协同与代码序列化闭环**（3 条）：mapCanvasStateToAst 纯函数、central-connection ARROW_SYNTAX 修复、serializeMessage 严格化
- **B3 画布渲染重设计闭环**（4 条）：SequenceBounds 移植、7 层 bounds 驱动、Canvas measureText、central-connection 圆形节点
- **B4 完整编辑功能闭环**（6 条）：5 件套补全、右键菜单+工具栏、拖拽排序、移除通用面板分支、单一数据源统一、MermaidEdgeData type 别名
- **B5 集成验证闭环**（3 条）：round-trip 等价测试、官方示例对照、编辑操作测试

### 1.3 术语定义

| 术语 | 定义 |
|------|------|
| Stage 7 架构 | 当前 sequence 画布架构：CodeConverter + CanvasEmitter + useSyncedMermaidCode，单向数据流，无循环 |
| CanvasState | `GraphCanvasState` 类型，编辑/同步层的画布状态（nodes/edges/metadata） |
| SequenceDB AST | 官方 `sequenceDb.ts` 的 `getData()` 返回值，渲染层的标准形式 AST |
| 双模型协同 | L0 决策 3：CanvasState（编辑层）+ SequenceDB AST（渲染层）双模型，解析时 AST→CanvasState，渲染时 CanvasState→AST→bounds |
| bounds 动态包围盒 | 官方 `SequenceBounds` 类的算法：维护 `data` 边界框与 `verticalPos` 推进光标 |
| central-connection | mermaid 三种中心连接消息类型：`CENTRAL_CONNECTION` / `CENTRAL_CONNECTION_REVERSE` / `CENTRAL_CONNECTION_DUAL` |
| 5 件套编辑器 | ParticipantEditor / MessageEditor / NoteEditor / BlockEditor / BoxEditor |
| 单一数据源 | [institution.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/institution.md) 第 1 章核心原则 1：每类信息只有一个权威来源 |
| round-trip 等价 | 代码 → CanvasState → 代码 语义等价（允许空白/缩进差异） |
| 标准形式 | 与官方 mermaid-develop 实现行为等价的形式 |
| 反向编辑器 | canvas ↔ code 双向编辑的编辑器（与官方单向 code→SVG 渲染器本质不同） |

### 1.4 参考资料

| 类型 | 文档 |
|------|------|
| 总规划 | [fractal-design-20260701-sequence重新设计-总规划.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-总规划.md) |
| B1 设计 | [fractal-design-20260701-sequence重新设计-B1-标准形式识别闭环.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B1-标准形式识别闭环.md) |
| B2 设计 | [fractal-design-20260701-sequence重新设计-B2-双模型协同与代码序列化闭环.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B2-双模型协同与代码序列化闭环.md) |
| B3 设计 | [fractal-design-20260701-sequence重新设计-B3-画布渲染重设计闭环.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B3-画布渲染重设计闭环.md) |
| B4 设计 | [fractal-design-20260701-sequence重新设计-B4-完整编辑功能闭环.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B4-完整编辑功能闭环.md) |
| B5 设计 | [fractal-design-20260701-sequence重新设计-B5-集成验证闭环.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B5-集成验证闭环.md) |
| 制度 | [institution.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/institution.md) |
| 代码规范 | [code-standards.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/code-standards.md) |
| 客户端同步 | [client-sync-standards.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/client-sync-standards.md) |

---

## 2. 项目背景

### 2.1 触发原因

用户指示："项目架构已经更新，需要重新设计 sequence 图的画布编辑功能、代码序列化和画布渲染。标准形式识别、标准形式渲染、完整编辑功能。注意参考 mermaid-develop。"

设计开始时间：2026-07-01 04:28（Asia/Shanghai）。

### 2.2 现状分析

#### 当前 sequence 实现现状

| 层 | 文件 | 实现情况 |
|----|------|---------|
| 解析器 | `packages/serializer/src/parser/sequence/` | jison + SequenceDB，输出 GraphCanvasState；支持 actors/messages/notes/boxes/createdActors/destroyedActors/autonumber/blocks |
| 序列化器 | `packages/serializer/src/serializer/sequence/` | CanvasState → Mermaid 代码；含块结构树构建逻辑 |
| 画布 | `packages/editor/src/sequence/` | 专用 SVG 渲染（非 React Flow）；Stage 7 架构；7 层渲染；固定布局常数 |
| 编辑器组件 | `packages/editor/src/components/sequence/` | 5 件套 ParticipantEditor/MessageEditor/NoteEditor/BlockEditor/BoxEditor；接入 PropertyPanel |

#### 当前架构（Stage 7 修订，2026-06-30）

- Canvas 分发器（canvas.tsx）按 diagramType 分发：sequenceDiagram → SequenceCanvas
- 服务层：`code-converter.ts`（parseMermaid + serializeMermaid + 缓存）、`canvas-emitter.ts`（统一画布变更出口）
- 数据流：单向无循环（服务端同步 syncCanvas → useEffect → 内部 state；本地操作 → CanvasEmitter.emitCanvasChange → onCanvasChange）

#### 与官方 mermaid-develop 的差距

| 维度 | 现状 | 官方实现 | 性质 |
|------|------|---------|------|
| LINETYPE 常量 | 60+ 种已完整 | 完整 | 已对齐 |
| jison 语法 | 与官方完全一致 | 完整 | 已对齐 |
| yaml metadata 解析 | 简单正则识别 type/alias | `yaml.load` 完整 yaml 支持 | 功能差距（B1 修复） |
| sanitizeText | 移除（由渲染层负责） | 解析层处理 HTML 转义 | 设计决策差异（保留现状） |
| bounds 算法 | 固定布局常数 | SequenceBounds 动态包围盒 | P1 渲染缺陷（B3 修复） |
| central-connection 序列化 | ARROW_SYNTAX 三种全映射为 `'--'`，丢失 `()` | `-->()` / `()<--` / `()<-->()` | P1 业务代码 bug（B2 修复） |
| central-connection 渲染 | 退化为默认 filled arrow | 圆形节点 + CENTRAL_CONNECTION_CIRCLE_OFFSET | P1 渲染缺陷（B3 修复） |
| 箭头 marker | 仅 5 种 | 29 种 LINETYPE_TO_ARROW_TYPE | P1 渲染缺陷（B3 修复） |
| 参与者类型编辑 | 仅暴露 2/8 种 | 8 种 | P0 数据流断裂（B4 修复） |
| Box 归属数据源 | 双向（box.actorKeys vs participant.sequenceBoxName） | 单一 | P0 数据流断裂（B4 修复） |

### 2.3 用户原始需求

> 项目架构已经更新，需要重新设计 sequence 图的画布编辑功能、代码序列化和画布渲染。标准形式识别、标准形式渲染、完整编辑功能。注意参考 mermaid-develop

翻译为技术需求：

1. **标准形式识别**：解析层对齐官方 mermaid-develop sequenceDb（补全 yaml metadata、验证 LINETYPE 完整性）
2. **标准形式渲染**：渲染层实现官方 SequenceBounds 动态包围盒算法（保留 SVG，非 D3）
3. **完整编辑功能**：5 件套编辑器补全，含 8 种参与者类型、create/destroy、central-connection、Note 多参与者、Block midBranches+color、Box 单一数据源、右键菜单、拖拽排序、删除副作用处理
4. **代码序列化**：双模型协同（CanvasState ↔ AST），central-connection 序列化修复
5. **集成验证**：三层验证（round-trip + 官方对照 + 编辑操作）

### 2.4 L0 决策摘要

L0 阶段用户全部选择方案 B（平衡重设计），核心方向：

1. **保留 Stage 7 架构**（CodeConverter + CanvasEmitter + CanvasState 数据模型）
2. **重新设计渲染层**：实现官方 bounds 动态包围盒算法，保留 SVG 渲染（非 D3）
3. **双模型协同**：CanvasState（编辑/同步层）+ SequenceDB AST（渲染层）
4. **补全标准形式识别**：在现有 jison 移植基础上补全 LINETYPE、yaml metadata、完整箭头类型
5. **完整编辑功能**：5 件套编辑器补全

---

## 3. 用户原始需求

详见 2.3 节。原始表述：

> 项目架构已经更新，需要重新设计 sequence 图的画布编辑功能、代码序列化和画布渲染。标准形式识别、标准形式渲染、完整编辑功能。注意参考 mermaid-develop

---

## 4. 功能需求

### 4.1 L0 层级需求（4 条）

#### REQ-L0-01 保留 Stage 7 架构

| 项 | 内容 |
|----|------|
| 需求 ID | REQ-L0-01 |
| 需求描述 | 重新设计 sequence 时保留 Stage 7 架构（CodeConverter + CanvasEmitter + CanvasState 数据模型），不引入 D3、不破坏现有数据流单向无循环结构 |
| 优先级 | P0 |
| 来源 | 总规划 L0 决策 1（方案 B：平衡重设计）+ L0 决策 2（保留 SVG 渲染） |
| 验收标准 | (1) CodeConverter / CanvasEmitter / useSyncedMermaidCode 接口不变；(2) 数据流仍为单向无循环；(3) 不引入 D3 依赖；(4) SequenceCanvas 仍为专用 SVG 渲染，非 React Flow |
| 设计决策 | DEC-L0-01（保留 Stage 7 架构）+ DEC-L0-02（保留 SVG 渲染，实现 bounds 算法） |

#### REQ-L0-02 实现 bounds 动态包围盒算法

| 项 | 内容 |
|----|------|
| 需求 ID | REQ-L0-02 |
| 需求描述 | 实现官方 SequenceBounds 动态包围盒算法，替换当前固定布局常数（PARTICIPANT_WIDTH/SPACING/MESSAGE_ROW_HEIGHT 等），保留 SVG 渲染（非 D3） |
| 优先级 | P0 |
| 来源 | 总规划 L0 决策 2（方案 B：bounds 动态算法 + 保留 SVG） |
| 验收标准 | (1) 完整移植官方 SequenceBounds 类；(2) 参与者宽度、间距、消息行高、画布尺寸均动态计算；(3) 嵌套循环按 n*boxMargin 缩进；(4) configureSvgSize 自适应尺寸 |
| 设计决策 | DEC-L0-02（bounds 动态算法 + 保留 SVG） |

#### REQ-L0-03 CanvasState + SequenceDB AST 双模型协同

| 项 | 内容 |
|----|------|
| 需求 ID | REQ-L0-03 |
| 需求描述 | 采用 CanvasState（编辑/同步层）+ SequenceDB AST（渲染层）双模型协同：解析时 AST→CanvasState，渲染时 CanvasState→AST→bounds 计算 |
| 优先级 | P0 |
| 来源 | 总规划 L0 决策 3（方案 B：双模型协同） |
| 验收标准 | (1) B1 已完成 mapAstToCanvasState（AST→CanvasState）；(2) B2 新增 mapCanvasStateToAst（CanvasState→AST）纯函数；(3) B3 bounds 算法基于 AST 计算；(4) 双向映射无损 |
| 设计决策 | DEC-L0-03（双模型协同） |

#### REQ-L0-04 补全标准形式识别

| 项 | 内容 |
|----|------|
| 需求 ID | REQ-L0-04 |
| 需求描述 | 在现有 jison 移植基础上补全标准形式识别：LINETYPE（CENTRAL_CONNECTION 等，已验证 60+ 种完整）、yaml metadata、完整箭头类型（29 种） |
| 优先级 | P0 |
| 来源 | 总规划 L0 决策 4（方案 B：补全缺失功能） |
| 验收标准 | (1) LINETYPE_TO_ARROW_TYPE 映射 29 种完整（26 非 central + 3 central-connection）；(2) yaml metadata 改用 js-yaml；(3) mapAstToCanvasState 覆盖所有 60+ LINETYPE |
| 设计决策 | DEC-L0-04（补全 LINETYPE + yaml metadata + 完整箭头类型） |

---

### 4.2 B1 标准形式识别闭环（3 条）

#### REQ-B1-01 yaml metadata 解析改用 js-yaml

| 项 | 内容 |
|----|------|
| 需求 ID | REQ-B1-01 |
| 需求描述 | `sequence-db.ts` 的 `parseParticipantMetadata` 方法改用 `js-yaml` 的 `yaml.load`，完全对齐官方 `sequenceDb.ts addActor` 的 `yaml.load` 行为，移除简单正则 fallback。支持完整 yaml 语法（type/alias/嵌套/数组/多行） |
| 优先级 | P0 |
| 来源 | [B1 设计决策 1](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B1-标准形式识别闭环.md) 方案 B |
| 验收标准 | (1) `participant A @{type: 'queue', alias: 'My Queue'}` 正确解析；(2) 多行 yaml metadata 解析；(3) 非法 yaml try-catch 捕获异常，返回默认值（对齐官方，P3-NEW-6 修复统一表述）；(4) 无 metadata 时默认 type='participant'；(5) 移除所有正则 fallback 代码 |
| 设计决策 | DEC-B1-01（引入 js-yaml，移除正则 fallback） |
| 实施文件 | `packages/serializer/src/parser/sequence/sequence-db.ts`（修改）、`packages/serializer/test/sequence/sequence-metadata.test.ts`（新增） |

#### REQ-B1-02 解析层不 sanitize

| 项 | 内容 |
|----|------|
| 需求 ID | REQ-B1-02 |
| 需求描述 | 保留解析层不 sanitize 现状（反向编辑器正确架构）：解析层保留原始文本透传，渲染层 HTML 转义由 React JSX 自动处理，markdown 支持由 B3 渲染层负责 |
| 优先级 | P0 |
| 来源 | [B1 设计决策 2](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B1-标准形式识别闭环.md) 方案 A |
| 验收标准 | (1) 解析层不引入 sanitizeText；(2) 生成的 Mermaid 代码不含 HTML 实体（如 `&lt;`）；(3) 渲染层 React JSX 自动 HTML 转义；(4) 架构定性：本需求不是 fallback，是反向编辑器的正确架构选择 |
| 设计决策 | DEC-B1-02（保留解析层不 sanitize） |
| 实施文件 | 无修改（保留现状），仅文档定性 |

#### REQ-B1-03 mapAstToCanvasState 覆盖所有 LINETYPE

| 项 | 内容 |
|----|------|
| 需求 ID | REQ-B1-03 |
| 需求描述 | 验证 mapAstToCanvasState 覆盖所有 60+ LINETYPE（含 CENTRAL_CONNECTION 三种），B1 范围内映射完整。B4.1 引入的新数据模型字段（create/destroy/participantIds/midBranches/color）由 B4.1 负责补全 |
| 优先级 | P0 |
| 来源 | [B1 设计决策 3](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B1-标准形式识别闭环.md) 方案 A（验证+补全） |
| 验收标准 | (1) AUTONUMBER/NOTE/块开始/块中间/块结束/ACTIVE_START/ACTIVE_END/普通消息/CENTRAL_CONNECTION 三种全覆盖；(2) arrowType 完整透传至 edge.data.messageType（含 central-connection 三种）；(3) activate/deactivate 完整透传至 edge.data.activate/deactivate；(4) central-connection 三种类型通过 messageType 直接表达，不新增 centralConnection 字段 |
| 设计决策 | DEC-B1-03（mapAstToCanvasState 验证完整，B1 范围内无需修改） |
| 实施文件 | 验证文件（不修改）：`packages/serializer/src/parser/sequence/constants.ts`、`packages/serializer/jison/sequence.jison`、`packages/serializer/src/parser/sequence/sequence-parser.ts`、`packages/serializer/src/parser/sequence/types.ts` |

---

### 4.3 B2 双模型协同与代码序列化闭环（3 条）

#### REQ-B2-01 新增 mapCanvasStateToAst 纯函数

| 项 | 内容 |
|----|------|
| 需求 ID | REQ-B2-01 |
| 需求描述 | 新增纯函数 `mapCanvasStateToAst(canvas: GraphCanvasState): SequenceAST`，位于新文件 `packages/serializer/src/parser/sequence/sequence-ast-mapper.ts`，将 CanvasState 逆向映射为 SequenceAST，为 B3 bounds 算法提供输入。字段派生：actors/messages/notes/boxes/createdActors（从 edge.data.create 派生）/destroyedActors（从 edge.data.destroy 派生）/sequenceNumbersEnabled/accTitle/accDescr |
| 优先级 | P0 |
| 来源 | [B2 设计决策 1](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B2-双模型协同与代码序列化闭环.md) 方案 A（纯函数） |
| 验收标准 | (1) 纯函数、单一职责、无副作用、易测试；(2) 与 mapAstToCanvasState 对称；(3) 不污染 SequenceDB（保持 jison 数据收集器单一职责）；(4) createdActors/destroyedActors 从 edge.data.create/destroy 派生（B4.1 字段扩展依赖）；(5) central-connection 三种类型由 messageType 直接透传 |
| 设计决策 | DEC-B2-01（纯函数 mapCanvasStateToAst，不污染 SequenceDB） |
| 实施文件 | `packages/serializer/src/parser/sequence/sequence-ast-mapper.ts`（新增）、`packages/serializer/src/parser/sequence/sequence-parser.ts`（修改：移除 createdActors/destroyedActors 写入 GraphMetadata）、`packages/serializer/test/sequence/sequence-ast-mapper.test.ts`（新增） |

#### REQ-B2-02 修复 central-connection 三种类型 ARROW_SYNTAX 映射

| 项 | 内容 |
|----|------|
| 需求 ID | REQ-B2-02 |
| 需求描述 | 修复 `message-serializer.ts` 的 ARROW_SYNTAX 映射表：`central-connection` → `'-->()'`、`central-connection-reverse` → `'()<--'`（含 < 字符）、`central-connection-dual` → `'()<-->()'`（含两个 < 字符）。`()` 标记直接编码到语法字符串中，不新增 centralConnection 字段。serializeMessage 通过 messageType 直接映射，输出格式统一为 `${source} ${arrow} ${target}` 含空格分隔（对齐 jison 语法 token 切分） |
| 优先级 | P1 |
| 来源 | [B2 设计决策 2](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B2-双模型协同与代码序列化闭环.md) 方案 A v2 修订 |
| 验收标准 | (1) 三种 central-connection 类型序列化为正确语法（不再为 `'--'`）；(2) `()` 标记位置正确（forward 在后、reverse 在前、dual 在两端）；(3) round-trip 等价（messageType 完整还原）；(4) 不新增 centralConnection 字段，消除跨模块类型断裂；(5) P2-2 修复：reverse 输出含 < 字符，dual 输出含两个 < 字符 |
| 设计决策 | DEC-B2-02（重构 serializeMessage + ARROW_SYNTAX 直接映射，不新增字段） |
| 实施文件 | `packages/serializer/src/serializer/sequence/message-serializer.ts`（修改）、`packages/serializer/test/sequence/sequence-serializer-central-connection.test.ts`（新增）、`packages/serializer/test/sequence/round-trip/basic.test.ts`（扩展） |

#### REQ-B2-03 serializeMessage 严格化（移除 fallback，缺失抛错）

| 项 | 内容 |
|----|------|
| 需求 ID | REQ-B2-03 |
| 需求描述 | `serializeMessage` 返回类型统一为 `string[]`（对齐现有代码 `message-serializer.ts:62`）；**移除 `?? '->>'` fallback**（原代码 `const arrow = ARROW_SYNTAX[arrowType] ?? '->>'` 违反禁止 fallback 原则）；**messageType 缺失或未在 ARROW_SYNTAX 中定义时抛错**（程序错误不可包容，非 fallback） |
| 优先级 | P1 |
| 来源 | [B2 设计 v3 评审记录](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B2-双模型协同与代码序列化闭环.md) P2-4 / P2-6 修复 |
| 验收标准 | (1) `serializeMessage` 返回 `string[]`；(2) ARROW_SYNTAX 查询失败时抛错（不再 fallback 到 `'->>'`）；(3) messageType 为 undefined 抛错；(4) messageType 不在 ARROW_SYNTAX 中抛错；(5) 新增"messageType 缺失/未知抛错"测试用例 |
| 设计决策 | DEC-B2-03（移除 fallback，messageType 缺失抛错） |
| 实施文件 | `packages/serializer/src/serializer/sequence/message-serializer.ts`（修改）、`packages/serializer/test/sequence/sequence-serializer-central-connection.test.ts`（新增"messageType 缺失/未知抛错"测试） |

---

### 4.4 B3 画布渲染重设计闭环（4 条）

#### REQ-B3-01 完整移植官方 SequenceBounds 类

| 项 | 内容 |
|----|------|
| 需求 ID | REQ-B3-01 |
| 需求描述 | 完整移植官方 `SequenceBounds` 类（bounds 动态包围盒算法）至 `packages/editor/src/sequence/sequence-bounds.ts`，保留所有方法（init/updateVal/updateBounds/insert/newActivation/endActivation/createLoop/newLoop/endLoop/addSectionToLoop/bumpVerticalPos/getVerticalPos/getBounds）。移除 D3 依赖（bounds 仅计算坐标不操作 DOM），移除 getConfig 依赖（使用 sequence-constants.ts 默认常量），适配 TypeScript 严格模式（禁止 any，禁止 ! 非空断言） |
| 优先级 | P0 |
| 来源 | [B3 设计决策 1](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B3-画布渲染重设计闭环.md) 方案 A（完整移植） |
| 验收标准 | (1) SequenceBounds 类所有方法实现；(2) bounds.data 维护 startx/stopx/starty/stopy；(3) bounds.verticalPos 单调递增；(4) updateBounds 按 n*boxMargin 缩进；(5) MessageModel 字段对齐官方（fromBounds/toBounds/sequenceIndex 等）；(6) LoopModel 字段对齐官方（sections/sectionTitles）；(7) newActivation/endActivation 签名对齐官方 |
| 设计决策 | DEC-B3-01（完整移植 SequenceBounds） |
| 实施文件 | `packages/editor/src/sequence/sequence-bounds.ts`（新增）、`packages/editor/src/sequence/sequence-constants.ts`（新增）、`packages/editor/test/sequence/sequence-bounds.test.ts`（新增） |

#### REQ-B3-02 7 层 SVG 渲染改为 bounds 驱动

| 项 | 内容 |
|----|------|
| 需求 ID | REQ-B3-02 |
| 需求描述 | 保留 7 层 SVG 渲染结构（BoxFrame/BlockFrame/Lifeline/ActivationBar/MessageRow/NoteRow/ParticipantRow），坐标从固定常量改为接收 layout prop。新增 `sequence-layout.ts` 提供 `calculateLayout(ast): LayoutResult` 入口，调用 SequenceBounds + 文本测量产出 LayoutResult。废弃 `layout-constants.ts`。configureSvgSize 自适应尺寸 |
| 优先级 | P0 |
| 来源 | [B3 设计决策 2](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B3-画布渲染重设计闭环.md) 方案 A（保留 7 层 + bounds 驱动） |
| 验收标准 | (1) SequenceCanvas 顶部调用 calculateLayout 计算 LayoutResult；(2) 各层组件接收 layout prop；(3) 参与者宽度动态（measureTextWidth 测量）；(4) 消息行高动态（嵌套 note/block 影响）；(5) 画布尺寸自适应；(6) Block 边界按实际涉及参与者；(7) Note over 跨参与者修复；(8) ActorLayout.bottomY 字段补全（mirrorActors=true 时镜像 actor 渲染） |
| 设计决策 | DEC-B3-02（保留 7 层 + bounds 驱动） |
| 实施文件 | `packages/editor/src/sequence/sequence-layout.ts`（新增）、`packages/editor/src/sequence/sequence-canvas.tsx`（修改）、`packages/editor/src/sequence/participant-row.tsx`（修改）、`packages/editor/src/sequence/message-row.tsx`（修改）、`packages/editor/src/sequence/note-row.tsx`（修改）、`packages/editor/src/sequence/activation-bar.tsx`（修改）、`packages/editor/src/sequence/lifeline.tsx`（修改）、`packages/editor/src/sequence/block-frame.tsx`（修改）、`packages/editor/src/sequence/box-frame.tsx`（修改）、`packages/editor/src/sequence/layout-constants.ts`（废弃）、`packages/editor/test/sequence/sequence-layout.test.ts`（新增） |

#### REQ-B3-03 Canvas measureText 测量文本宽度

| 项 | 内容 |
|----|------|
| 需求 ID | REQ-B3-03 |
| 需求描述 | 新增 `text-measure.ts`，提供 `measureTextWidth(text, font)` 和 `measureMaxTextWidth(lines, font)` 纯函数，使用 Canvas `getContext('2d').measureText()` 测量文本宽度。纯 JS 无 DOM 依赖，避免估算 fallback |
| 优先级 | P0 |
| 来源 | [B3 设计决策 3](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B3-画布渲染重设计闭环.md) 方案 A（Canvas measureText） |
| 验收标准 | (1) 纯 JS 无 DOM 依赖；(2) 测量精确（非估算）；(3) 支持指定 CSS font 字符串；(4) 支持多行文本最大宽度测量；(5) 不引入固定字符宽度估算 fallback |
| 设计决策 | DEC-B3-03（Canvas measureText 纯 JS 方案） |
| 实施文件 | `packages/editor/src/sequence/text-measure.ts`（新增） |

#### REQ-B3-04 central-connection 圆形节点渲染

| 项 | 内容 |
|----|------|
| 需求 ID | REQ-B3-04 |
| 需求描述 | central-connection 三种类型渲染为圆形节点 + 偏移常量，对齐官方 `CENTRAL_CONNECTION_CIRCLE_OFFSET=16.5` / `CENTRAL_CONNECTION_BASE_OFFSET=4` / `CENTRAL_CONNECTION_BIDIRECTIONAL_OFFSET=6`。新增 `central-connection-render.tsx` 组件。新增 `arrow-markers.tsx` 定义完整 29 种箭头 marker |
| 优先级 | P0 |
| 来源 | [B3 设计决策 4](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B3-画布渲染重设计闭环.md) 方案 A（圆形节点 + 偏移常量） |
| 验收标准 | (1) 三种 central-connection 类型差异化渲染（forward/reverse/dual）；(2) 圆形节点位置对齐官方偏移常量；(3) 29 种箭头 marker 完整定义；(4) MessageRow 集成 central-connection 渲染；(5) MessageModel 移除 centralConnection 字段（通过 type/messageType 表达） |
| 设计决策 | DEC-B3-04（圆形节点 + 偏移常量对齐官方） |
| 实施文件 | `packages/editor/src/sequence/central-connection-render.tsx`（新增）、`packages/editor/src/sequence/arrow-markers.tsx`（新增）、`packages/editor/src/sequence/message-row.tsx`（修改：集成） |

---

### 4.5 B4 完整编辑功能闭环（6 条）

#### REQ-B4-01 5 件套编辑器补全

| 项 | 内容 |
|----|------|
| 需求 ID | REQ-B4-01 |
| 需求描述 | 5 件套编辑器补全缺失功能：(1) ParticipantEditor 暴露 8 种参与者类型（actor/participant/boundary/collections/control/database/entity/queue）、alias、wrap、box 归属、links/properties 结构化编辑；(2) MessageEditor 补 create/destroy 编辑入口（消息修饰符）、activate/deactivate 互斥约束、central-connection 三种类型通过 messageType 下拉区分；(3) NoteEditor 补 participantIds 多选、messageIndex 可调；(4) BlockEditor 移除 autonumber 类型、rect 颜色专用 color picker、midBranches 编辑、startMessage/endMessage 可调；(5) BoxEditor color 统一 rgba 格式、actorKeys 多选、wrap。create/destroy 仅在 MessageEditor 编辑（不在 ParticipantEditor） |
| 优先级 | P0 |
| 来源 | [B4 设计决策 2](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B4-完整编辑功能闭环.md) 方案 B（一次性全补全）+ 现状分析 P0/P1 缺口 |
| 验收标准 | (1) 8 种参与者类型可编辑生效；(2) Note over A,B 多参与者可编辑；(3) Block midBranches 增删改可编辑；(4) rect 颜色专用 color picker；(5) create/destroy 在 MessageEditor 编辑；(6) central-connection 三种类型通过 messageType 区分（不新增 centralConnection 字段）；(7) activate/deactivate 互斥约束 UI 反馈；(8) 各编辑器字段编辑后 round-trip 等价 |
| 设计决策 | DEC-B4-02（一次性补全全部字段并统一单一数据源） |
| 实施文件 | `packages/editor/src/components/sequence/participant-editor.tsx`、`message-editor.tsx`、`note-editor.tsx`、`block-editor.tsx`、`box-editor.tsx`（5 个修改） |

#### REQ-B4-02 右键上下文菜单 + 工具栏

| 项 | 内容 |
|----|------|
| 需求 ID | REQ-B4-02 |
| 需求描述 | 新增右键上下文菜单组件 `context-menu.tsx`（支持子菜单、分隔线、图标、禁用态），提供 5 类元素新增入口：(1) 画布空白处右键：新增参与者（8 种类型子菜单）/消息/注释/块（7 种类型子菜单）/Box/图表设置；(2) 已有元素右键："在此之后插入"+删除。工具栏保留 participant/actor 入口。新增处理函数 handleAddMessage/handleAddNote/handleAddBlock/handleAddBox/handleOpenChartSettings |
| 优先级 | P1 |
| 来源 | [B4 设计决策 1](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B4-完整编辑功能闭环.md) 方案 B（右键菜单+工具栏） |
| 验收标准 | (1) 右键空白处弹出主菜单；(2) 右键元素弹出"在此之后插入"+删除菜单；(3) 新增消息后默认 from/to 正确；(4) 新增块后框架正确；(5) 新增元素后 round-trip 等价；(6) 位置上下文精准（在哪右键在哪插入） |
| 设计决策 | DEC-B4-01（右键上下文菜单 + 工具栏） |
| 实施文件 | `packages/editor/src/components/sequence/context-menu.tsx`（新增）、`packages/editor/src/sequence/sequence-canvas.tsx`（修改：onContextMenu + 新增处理函数） |

#### REQ-B4-03 完整拖拽排序

| 项 | 内容 |
|----|------|
| 需求 ID | REQ-B4-03 |
| 需求描述 | 实现完整拖拽排序系统：新增 `drag-manager.ts` 拖拽管理器（基于 B3 layout bounds 计算落点、拖拽指示线渲染、拖拽状态管理）。5 类元素全部支持拖拽重排：(1) 参与者横向拖拽（同步 box.actorKeys 顺序）；(2) 消息纵向拖拽（重排 sequence 字段 + 同步 notes/blocks 索引）；(3) Note 纵向拖拽（更新 messageIndex）；(4) Block 上下边缘拖拽（调整 startMessage/endMessage + 嵌套边界校验）；(5) Box 内参与者拖拽（进入/离开 box 更新 actorKeys 单一数据源）。删除副作用统一处理：删除参与者清理 box.actorKeys/messages/notes/activations；删除消息重排 sequence；删除 block 校验嵌套子块 |
| 优先级 | P1 |
| 来源 | [B4 设计决策 3](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B4-完整编辑功能闭环.md) 方案 C（完整拖拽排序 + 副作用修复） |
| 验收标准 | (1) 拖拽消息从位置 2 到位置 5，sequence 重排 + notes/blocks 同步；(2) 拖拽参与者从位置 1 到位置 3，box.actorKeys 顺序同步；(3) 拖拽 block 上边缘调整 startMessage，嵌套边界校验生效；(4) 拖拽参与者进入/离开 box，actorKeys 单一数据源同步；(5) 删除参与者后 box.actorKeys 清理、相关 messages/notes 清理；(6) 删除消息后 sequence 重排；(7) 删除块后嵌套子块处理；(8) 拖拽/删除后 round-trip 等价 |
| 设计决策 | DEC-B4-03（完整拖拽排序 + 副作用修复） |
| 实施文件 | `packages/editor/src/sequence/drag-manager.ts`（新增）、`packages/editor/src/sequence/sequence-canvas.tsx`（修改）、`packages/editor/src/sequence/participant-row.tsx`、`message-row.tsx`、`note-row.tsx`、`block-frame.tsx`、`box-frame.tsx`（5 个修改：接入 draggable） |

#### REQ-B4-04 移除通用 PropertyPanel sequence 分支

| 项 | 内容 |
|----|------|
| 需求 ID | REQ-B4-04 |
| 需求描述 | 从通用 PropertyPanel 完全移除 sequenceDiagram 分支（删除 SEQUENCE_MESSAGE_TYPE_OPTIONS 等死代码约 50-100 行），明确 SequenceCanvas 专用 5 件套调度为 sequence 唯一属性面板入口。消除架构冗余、单一数据源、单一职责 |
| 优先级 | P1 |
| 来源 | [B4 设计决策 4](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B4-完整编辑功能闭环.md) 方案 B（移除通用面板 sequence 分支） |
| 验收标准 | (1) 通用 PropertyPanel 不再渲染 sequence 分支；(2) SEQUENCE_MESSAGE_TYPE_OPTIONS 等死代码删除；(3) SequenceCanvas 5 件套为唯一属性面板入口；(4) 单一职责：通用 PropertyPanel 不再处理 sequence |
| 设计决策 | DEC-B4-04（移除通用面板 sequence 分支） |
| 实施文件 | `packages/editor/src/components/property-panel.tsx`（修改） |

#### REQ-B4-05 统一单一数据源

| 项 | 内容 |
|----|------|
| 需求 ID | REQ-B4-05 |
| 需求描述 | 统一单一数据源：(1) 参与者类型统一到 `MermaidNodeData.sequenceActorType`，废弃 `participantType`（不保留过渡期，开发阶段直接废弃）；(2) Box 归属统一到 `SequenceBoxInfo.actorKeys`（id 列表），废弃 `participant.sequenceBoxName`；(3) Block rect 颜色使用 `SequenceBlockInfo.color`，不再复用 `label`；(4) Note 多参与者使用 `SequenceNoteInfo.participantIds`（数组），废弃 `participantId`（单值），统一使用 `participantIds[0]` 获取主参与者；(5) create/destroy 从 `metadata.createdActors/destroyedActors` 迁移到 `MermaidEdgeData.create/destroy`（每条消息独立标记，更符合 Mermaid 语义：create/destroy 是消息修饰符）；(6) autonumber 从 `SequenceBlockType` 移除，统一到 `metadata.autonumber: boolean` |
| 优先级 | P0 |
| 来源 | [B4 设计决策 2](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B4-完整编辑功能闭环.md) 方案 B（一次性全补全 + 统一单一数据源）+ B4.1 类型层扩展 |
| 验收标准 | (1) 修复 A1（ParticipantEditor 写 participantType 但序列化读 sequenceActorType）；(2) 修复 A2（Box 归属双向数据源）；(3) 修复 A3（central-connection ARROW_SYNTAX 映射，与 B2 协同）；(4) 字段扩展：SequenceNoteInfo.participantIds、SequenceBlockInfo.midBranches+color、SequenceBoxInfo.wrap、MermaidEdgeData.create/destroy；(5) 废弃字段不保留过渡期；(6) mapAstToCanvasState 同步新字段映射；(7) 4 个序列化器同步新字段输出 |
| 设计决策 | DEC-B4-02（一次性补全 + 统一单一数据源） |
| 实施文件 | `packages/serializer/src/types.ts`（修改：扩展 4 个接口字段、废弃 3 个旧字段）、`packages/serializer/src/parser/sequence/sequence-parser.ts`（修改）、`packages/serializer/src/serializer/sequence/*.ts`（4 个序列化器修改） |

#### REQ-B4-06 MermaidEdgeData 使用 type 别名

| 项 | 内容 |
|----|------|
| 需求 ID | REQ-B4-06 |
| 需求描述 | `MermaidEdgeData` 使用 `type` 字段别名对齐 React Flow Edge 约束（React Flow Edge 强制要求 `type` 字段），通过 `messageType` 字段表达 SequenceArrowType，避免与 React Flow 内置 `type` 字段冲突 |
| 优先级 | P1 |
| 来源 | [B4 设计 B4.1 类型层扩展](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B4-完整编辑功能闭环.md) L2 子功能 B4.1 |
| 验收标准 | (1) MermaidEdgeData.type 对齐 React Flow Edge 约束；(2) SequenceArrowType 通过 messageType 表达；(3) central-connection 三种类型通过 messageType 直接表达，不新增 centralConnection 字段；(4) 类型签名通过 TypeScript 严格模式 |
| 设计决策 | DEC-B4-02（数据模型扩展与单一数据源统一）的子需求 |
| 实施文件 | `packages/serializer/src/types.ts`（修改：MermaidEdgeData type 别名） |

---

### 4.6 B5 集成验证闭环（3 条）

#### REQ-B5-01 round-trip 等价测试

| 项 | 内容 |
|----|------|
| 需求 ID | REQ-B5-01 |
| 需求描述 | 50+ round-trip 等价测试用例，覆盖全部语法特性：基础参与者（5 用例：8 种类型/alias）、基础消息（8 用例：29 种箭头/activate/deactivate/create/destroy）、Note（5 用例：left of/right of/over/over 多参与者）、Block（8 用例：alt/opt/loop/par/par-over/critical/break/rect + midBranches + rect color + 嵌套）、Box（4 用例：单/多/color/wrap/actorKeys）、Autonumber（3）、Accessibility（2）、yaml metadata（3）、复合场景（12）。等价标准：解析后再序列化输出代码语义等价（允许空白/缩进差异），关键字段 100% 保留 |
| 优先级 | P2 |
| 来源 | [B5 设计决策 1](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B5-集成验证闭环.md) 方案 B + 验证内容设计第一层 |
| 验收标准 | (1) 50+ round-trip 用例覆盖全部语法特性；(2) central-connection 三种类型 round-trip 等价（输出 `-->()` / `()<--` / `()<-->()`）；(3) Note over A,B round-trip 等价；(4) Block midBranches round-trip 等价；(5) rect color round-trip 等价；(6) create/destroy round-trip 等价；(7) 全部用例通过 |
| 设计决策 | DEC-B5-01（round-trip 等价测试 50+ 用例） |
| 实施文件 | `packages/serializer/test/sequence/round-trip/basic.test.ts`、`central-connection.test.ts`、`edge-cases.test.ts`、`composite.test.ts`（4 个新增） |

#### REQ-B5-02 官方示例对照

| 项 | 内容 |
|----|------|
| 需求 ID | REQ-B5-02 |
| 需求描述 | 20+ 官方示例对照测试用例，对照 mermaid-develop 官方实现。从 mermaid 官方文档手工挑选代表性示例（基础语法 5/Note 语法 3/Block 语法 4/高级特性 4/复杂场景 4）+ 自构造 10+ 边界场景（空图/单参与者/超长 label/深层嵌套/循环消息/central-connection 自环/Note over 全部/空 Box/空 Block/删除全部消息）。对照标准：AST 结构等价（actors/messages/notes/boxes 字段一致）+ bounds 数值等价（允许浮点误差 0.01，bounds.data 数值等价 + canvasHeight 数值等价，mirrorActors=true 对齐官方默认值） |
| 优先级 | P2 |
| 来源 | [B5 设计决策 2](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B5-集成验证闭环.md) 方案 B（手工挑选+边界） |
| 验收标准 | (1) 20+ 官方示例对照通过；(2) AST 结构等价；(3) bounds 数值等价（误差 0.01）；(4) canvasHeight 数值等价（mirrorActors=true）；(5) 10+ 边界场景通过；(6) central-connection 自环三层 round-trip 等价（解析/序列化/bounds），渲染层圆形与 actor 重叠不抛错 |
| 设计决策 | DEC-B5-02（手工挑选代表性示例 + 自构造边界场景） |
| 实施文件 | `packages/serializer/test/sequence/official-examples/`（5 个新增测试文件） |

#### REQ-B5-03 编辑操作测试

| 项 | 内容 |
|----|------|
| 需求 ID | REQ-B5-03 |
| 需求描述 | 30+ 编辑操作测试用例，验证 B4 编辑功能后 CanvasState 完整性：新增元素（8 用例：右键新增 5 类元素）、删除元素（8 用例：副作用清理 box.actorKeys/sequence/notes.messageIndex/blocks.start-endMessage）、拖拽排序（6 用例：participant/message/note 拖拽、block resize、participant 进出 box）、属性编辑（8 用例：5 件套各字段编辑 + 单一数据源同步）。验证标准：每次编辑操作后 CanvasState 字段完整无悬挂引用 + round-trip 等价 |
| 优先级 | P2 |
| 来源 | [B5 设计决策 1](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B5-集成验证闭环.md) 方案 B + 验证内容设计第三层 |
| 验收标准 | (1) 30+ 编辑操作测试通过；(2) 新增后 CanvasState 字段完整；(3) 删除后副作用清理正确；(4) 拖拽后 sequence/notes/blocks 索引同步；(5) 属性编辑后单一数据源同步；(6) 每次操作后 round-trip 等价 |
| 设计决策 | DEC-B5-03（编辑操作测试 30+ 用例）+ DEC-B5-01（三层测试组织：单元+集成+round-trip） |
| 实施文件 | `packages/editor/test/sequence/editing/`（4 个新增测试文件：add-elements/delete-elements/drag-reorder/property-edit） |

---

## 5. 非功能需求

### 5.1 性能

| 编号 | 需求 | 验收标准 |
|------|------|---------|
| NFR-PERF-01 | 渲染性能 | 100+ 参与者/消息渲染无明显卡顿（B5 不强制性能测试，但渲染层应避免重复计算） |
| NFR-PERF-02 | bounds 计算性能 | SequenceBounds 算法复杂度对齐官方，O(n) 遍历 messages |
| NFR-PERF-03 | 文本测量性能 | measureTextWidth 缓存相同 text+font 的测量结果，避免重复测量 |

### 5.2 可维护性

| 编号 | 需求 | 验收标准 |
|------|------|---------|
| NFR-MAINT-01 | 单一职责 | 每个文件单一可描述职责（[code-standards.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/code-standards.md) 第 2 章） |
| NFR-MAINT-02 | 模块边界 | B1/B2 在 serializer 包，B3/B4 在 editor 包，不跨包到 server/web-editor（[code-standards.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/code-standards.md) 第 7 章） |
| NFR-MAINT-03 | 无 fallback | 禁止 fallback 掩盖主逻辑缺陷（[institution.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/institution.md) 第 1 章核心原则 7） |
| NFR-MAINT-04 | 无过渡期代码 | 开发阶段直接到位，不保留过渡期代码（[institution.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/institution.md) 第 1 章核心原则 10） |
| NFR-MAINT-05 | 双端同步 | web-editor 与 vscode-extension 共用同一套组件与协议（[client-sync-standards.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/client-sync-standards.md)），本次重设计不修改 WebSocket 消息协议，无需双端同步 |

### 5.3 可测试性

| 编号 | 需求 | 验收标准 |
|------|------|---------|
| NFR-TEST-01 | 测试覆盖 | 核心逻辑（序列化器、bounds 算法、mapCanvasStateToAst）100% 分支覆盖（[tdd-methodology.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/tdd-methodology.md) 第 3 章） |
| NFR-TEST-02 | 三层测试 | 单元 + 集成 + round-trip 三层测试组织 |
| NFR-TEST-03 | 禁止 mock 核心逻辑 | 测试真实行为，不 mock（[tdd-methodology.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/tdd-methodology.md) 第 5 章） |
| NFR-TEST-04 | 禁止跳过测试 | 禁止 `it.skip`（[tdd-methodology.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/tdd-methodology.md) 第 5 章） |

### 5.4 兼容性

| 编号 | 需求 | 验收标准 |
|------|------|---------|
| NFR-COMPAT-01 | TypeScript 严格模式 | strict: true，禁止 any，禁止 ! 非空断言（[code-standards.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/code-standards.md) 第 3 章） |
| NFR-COMPAT-02 | 跨平台 | bounds 算法纯 JS 实现，无 DOM 依赖（measureTextWidth 使用 Canvas API，浏览器原生支持） |
| NFR-COMPAT-03 | 不向后兼容 | 开发阶段不做数据迁移，废弃字段直接删除（[institution.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/institution.md) 第 1 章核心原则 10） |

---

## 6. 设计约束

### 6.1 Stage 7 架构保留

- CodeConverter + CanvasEmitter + useSyncedMermaidCode 接口不变
- 数据流单向无循环
- Canvas 分发器按 diagramType 分发不变
- SequenceCanvas 仍为专用 SVG 渲染（非 React Flow）

### 6.2 TypeScript 严格模式

- `strict: true`
- 禁止 `any`，用 `unknown` + 类型守卫替代
- 禁止 `!` 非空断言，用类型守卫替代
- 所有公共 API 必须有类型定义
- 接口优先于类型别名（便于扩展和实现）

### 6.3 禁止 fallback

- 主逻辑必须正确实现，禁止用 fallback 兜底回避主逻辑修复
- LLM 错误可包容（LLM 正在升级），程序错误不可包容（程序必须修复）
- 解析错误用错误收集器（ErrorCollector），不抛异常中断
- REQ-B1-02（解析层不 sanitize）不是 fallback，是反向编辑器的正确架构选择

### 6.4 模块边界

| 包 | 职责 | 禁止 |
|----|------|------|
| `packages/serializer` | Mermaid 解析/序列化 | 引用 React、DOM |
| `packages/editor` | React Flow 画布组件 | 引用 MCP、WebSocket 服务端 |
| `packages/server` | MCP 服务 + WebSocket + Store | 引用 React 组件 |
| `packages/vscode-extension` | VSCode 插件 | 直接操作 Store（通过 WebSocket） |
| `packages/web-editor` | Web 编辑器 | 直接操作 Store（通过 WebSocket） |

跨包集成测试 `canvas-ast-bounds.test.ts` 位于 `packages/editor/test/sequence/integration/`（遵守模块边界：editor 可引用 serializer，反向禁止）。

### 6.5 命名规范

- 文件名：kebab-case（`sequence-serializer.ts`）
- 类名：PascalCase（`SequenceBounds`）
- 函数/变量：camelCase（`mapCanvasStateToAst`）
- 常量：UPPER_SNAKE_CASE（`SEQUENCE_LAYOUT_CONFIG`）
- 类型/接口：PascalCase（`SequenceArrowType`）

---

## 7. 需求优先级矩阵

按 [institution.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/institution.md) 第 4 章 P0/P1/P2/P3 分级标准。

### 7.1 P0 需求（业务代码 + 架构问题/功能遗漏，立即修复阻塞发布）

| 需求 ID | 需求描述 | 等级理由 |
|---------|---------|---------|
| REQ-L0-01 | 保留 Stage 7 架构 | 架构问题 |
| REQ-L0-02 | bounds 动态包围盒算法 | 架构问题 |
| REQ-L0-03 | 双模型协同 | 架构问题 |
| REQ-L0-04 | 补全标准形式识别 | 功能遗漏 |
| REQ-B1-01 | yaml metadata 改用 js-yaml | 功能遗漏 |
| REQ-B1-02 | 解析层不 sanitize | 架构问题（正确架构定性） |
| REQ-B1-03 | mapAstToCanvasState 覆盖所有 LINETYPE | 功能遗漏 |
| REQ-B2-01 | mapCanvasStateToAst 纯函数 | 功能遗漏 |
| REQ-B3-01 | SequenceBounds 完整移植 | 功能遗漏 |
| REQ-B3-02 | 7 层 bounds 驱动渲染 | 功能遗漏 |
| REQ-B3-03 | Canvas measureText | 功能遗漏 |
| REQ-B3-04 | central-connection 圆形节点渲染 | 功能遗漏 |
| REQ-B4-01 | 5 件套编辑器补全 | 功能遗漏 |
| REQ-B4-05 | 统一单一数据源（修复 A1/A2/A3 三个 P0） | 架构问题 |

### 7.2 P1 需求（业务代码 + 模块问题/重大偏差，限期修复）

| 需求 ID | 需求描述 | 等级理由 |
|---------|---------|---------|
| REQ-B2-02 | central-connection ARROW_SYNTAX 修复 | 业务代码 bug |
| REQ-B2-03 | serializeMessage 严格化（移除 fallback） | 模块问题 |
| REQ-B4-02 | 右键上下文菜单 + 工具栏 | 功能遗漏 |
| REQ-B4-03 | 完整拖拽排序 + 删除副作用 | 功能遗漏 |
| REQ-B4-04 | 移除通用 PropertyPanel sequence 分支 | 架构冗余 |
| REQ-B4-06 | MermaidEdgeData type 别名 | 模块问题 |
| REQ-B5-01 | round-trip 等价测试 50+ | 测试问题（P2，作为 B1-B4 验收前置条件） |
| REQ-B5-02 | 官方示例对照 20+ | 测试问题（P2，标准形式对标验证） |
| REQ-B5-03 | 编辑操作测试 30+ | 测试问题（P2，B4 编辑功能验收） |

### 7.3 P2 需求（测试问题，上限 P2，排期修复）

| 需求 ID | 需求描述 | 类型 |
|---------|---------|------|
| REQ-B5-01 | round-trip 等价测试 50+ | 测试问题（B1-B4 验收前置条件） |
| REQ-B5-02 | 官方示例对照 20+ | 测试问题（标准形式对标验证） |
| REQ-B5-03 | 编辑操作测试 30+ | 测试问题（B4 编辑功能验收） |

注：依据 [institution.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/institution.md) 4.3「测试问题最高只能 P2」，B5 三条测试需求列为 P2。测试问题上限 P2，即使导致核心逻辑无法验证也最高 P2。

### 7.4 P3 需求（非业务代码偏差，视情况处理）

无。本次重设计无 P3 级需求。

### 7.5 优先级统计

| 优先级 | 数量 | 占比 |
|--------|------|------|
| P0 | 14 | 60.9% |
| P1 | 6 | 26.1% |
| P2 | 3 | 13.0% |
| P3 | 0 | 0% |
| 合计 | 23 | 100% |

### 7.6 测试问题分级说明

依据 [institution.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/institution.md) 4.3「测试问题最高只能 P2」强制约束，REQ-B5-01/02/03 三条测试需求列为 **P2**（测试问题上限）。

B5 虽为 sequence 重设计的验收关卡（B1-B4 全部功能正确性依赖 B5 验证），但依据 institution.md 4.3「禁止通过把测试问题归类为'业务代码问题'来规避 P2 上限」，测试需求不得因验收前置重要性而提升至 P1/P0。验收标准中通过「B5 为 B1-B4 验收前置条件，缺失则标记未验收」体现其重要性，优先级标签保持 P2。

---

## 8. 附录

### 8.1 需求 ID 体系总览

| 层级 | ID 范围 | 数量 | 描述 |
|------|---------|------|------|
| L0 | REQ-L0-01 ~ REQ-L0-04 | 4 | 概念级需求 |
| B1 | REQ-B1-01 ~ REQ-B1-03 | 3 | 标准形式识别闭环 |
| B2 | REQ-B2-01 ~ REQ-B2-03 | 3 | 双模型协同与代码序列化闭环 |
| B3 | REQ-B3-01 ~ REQ-B3-04 | 4 | 画布渲染重设计闭环 |
| B4 | REQ-B4-01 ~ REQ-B4-06 | 6 | 完整编辑功能闭环 |
| B5 | REQ-B5-01 ~ REQ-B5-03 | 3 | 集成验证闭环 |
| 合计 | — | 23 | — |

### 8.2 设计决策 ID 体系总览

| 层级 | ID 范围 | 数量 |
|------|---------|------|
| L0 | DEC-L0-01 ~ DEC-L0-04 | 4 |
| B1 | DEC-B1-01 ~ DEC-B1-03 | 3 |
| B2 | DEC-B2-01 ~ DEC-B2-03 | 3 |
| B3 | DEC-B3-01 ~ DEC-B3-04 | 4 |
| B4 | DEC-B4-01 ~ DEC-B4-04 | 4 |
| B5 | DEC-B5-01 ~ DEC-B5-03 | 3 |
| 合计 | — | 21 |

### 8.3 修复的架构缺陷

| 编号 | 缺陷 | 修复模块 | 修复方式 |
|------|------|---------|---------|
| A1 | ParticipantEditor 写 participantType，序列化读 sequenceActorType | B4 (REQ-B4-05) | 统一到 sequenceActorType 单一字段，废弃 participantType |
| A2 | Box 归属双向数据源（box.actorKeys vs participant.sequenceBoxName） | B4 (REQ-B4-05) | 统一到 box.actorKeys 单一数据源，废弃 sequenceBoxName |
| A3 | central-connection 三种类型的 ARROW_SYNTAX 映射错误 | B2+B4 (REQ-B2-02 + REQ-B4-05) | ARROW_SYNTAX 直接映射 `-->()`/`()<--`/`()<-->()`，通过 messageType 表达，不新增 centralConnection 字段 |

### 8.4 修改文件清单汇总

| 模块 | 修改文件数 | 新增文件数 | 废弃文件数 |
|------|----------|----------|----------|
| B1 | 1 | 1 | 0 |
| B2 | 2 | 3 | 0 |
| B3 | 8 | 8 | 1 |
| B4 | 12+ | 2 | 0 |
| B5 | 0 | 17 | 0 |
| 合计 | 23+ | 31 | 1 |
