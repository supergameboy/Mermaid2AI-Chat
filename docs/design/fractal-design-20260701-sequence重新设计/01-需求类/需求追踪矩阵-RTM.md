# 需求追踪矩阵（RTM）— Sequence 重新设计

## 文档信息

| 项 | 内容 |
|----|------|
| 文档名称 | 需求追踪矩阵（Requirements Traceability Matrix） |
| 项目名称 | mermaid 反向编辑器 — Sequence 重新设计 |
| 版本 | v1.0 |
| 编写日期 | 2026-07-01 |
| 作者 | 文档生成子 Agent |
| 状态 | [未执行] |
| 上游 SRS | [需求规格说明书-SRS.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/01-需求类/需求规格说明书-SRS.md) |
| 需求总数 | 23 条（L0×4 + B1×3 + B2×3 + B3×4 + B4×6 + B5×3） |
| 设计决策总数 | 21 个（L0×4 + B1×3 + B2×3 + B3×4 + B4×4 + B5×3） |

---

## 1. 引言

### 1.1 目的

本文档建立 sequence 重新设计的"需求 ↔ 设计决策 ↔ 实施方案 ↔ 验收方式"完整追溯链，确保每条需求可追溯到设计决策、实施文件、测试用例，实现 [institution.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/institution.md) 第 1 章核心原则 15（证据驱动验收）。

本文档是验收的单一追溯真相源——每条需求的完成状态必须通过本文档追溯链验证，没有证据的项目标记为未验收。

### 1.2 范围

覆盖 23 条需求（L0×4 + B1×3 + B2×3 + B3×4 + B4×6 + B5×3）的完整追溯链。

### 1.3 参考资料

| 类型 | 文档 |
|------|------|
| SRS | [需求规格说明书-SRS.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/01-需求类/需求规格说明书-SRS.md) |
| 总规划 | [fractal-design-20260701-sequence重新设计-总规划.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-总规划.md) |
| 制度 | [institution.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/institution.md) |

### 1.4 修订说明

> **2026-07-01 修订**：依据独立子 Agent 审查（P1-1 修复），前置 B4.1 类型层扩展（MermaidEdgeData.create/destroy 字段定义）到 B2 阶段，保证 `mapCanvasStateToAst` 一次性完整实现 `createdActors`/`destroyedActors` 派生逻辑。严格按 B1→B2→B3→B4 顺序实现时，B2 阶段无法完整实现派生逻辑（需消费 `edge.data.create/destroy` 字段），故将类型层扩展前置。
>
> - **REQ-B2-01 实施文件新增** `packages/serializer/src/types.ts`（修改：扩展 MermaidEdgeData.create/destroy 字段）
> - **REQ-B4-05 实施文件明确** types.ts 中 MermaidEdgeData.create/destroy 字段扩展已前置到 B2，B4.1 仅保留 create/destroy checkbox UI 编辑器实现逻辑
> - B2 阶段先完成类型层扩展（MermaidEdgeData.create/destroy），再实现 mapCanvasStateToAst 完整派生逻辑
> - B4.1 仅保留编辑器实现逻辑（5 件套编辑器的 create/destroy checkbox UI），不再涉及 types.ts 字段扩展

---

## 2. 追踪矩阵说明

### 2.1 矩阵字段定义

| 字段 | 说明 |
|------|------|
| 需求 ID | 统一需求 ID 体系（REQ-L0-XX / REQ-B1-XX / REQ-B2-XX / REQ-B3-XX / REQ-B4-XX / REQ-B5-XX） |
| 需求描述 | 简要描述（详见 SRS） |
| 优先级 | P0/P1/P2/P3（按 institution.md 第 4 章） |
| 设计决策 ID | 对应的设计决策 ID（DEC-L0-XX / DEC-B1-XX / ...） |
| 设计文档 | 对应的 L1 模块设计文档（B1/B2/B3/B4/B5） |
| 实施模块 | 实施所在的包（serializer / editor） |
| 实施文件 | 实施的具体文件清单（绝对路径或相对项目根的路径） |
| 测试文件 | 验证该需求的测试文件 |
| 验收方式 | 验证该需求的方式（单元测试/集成测试/round-trip/架构审查/类型检查） |
| 状态 | [未执行] / [部分执行] / [已执行] / [有冲突] |

### 2.2 状态标签

- `[未执行]` — 设计已通过评审，未开始实现
- `[部分执行]` — 实现进行中，设计未变
- `[已执行]` — 实现完成并通过验证，设计与代码一致
- `[有冲突]` — 实现中发现设计偏差，待回设计阶段修订

---

## 3. 需求 ↔ 设计决策 ↔ 实施方案 映射表

### 3.1 L0 层级需求追溯（4 条）

| 需求 ID | 需求描述 | 优先级 | 设计决策 ID | 设计文档 | 实施模块 | 实施文件 | 测试文件 | 验收方式 | 状态 |
|---------|---------|--------|------------|---------|---------|---------|---------|---------|------|
| REQ-L0-01 | 保留 Stage 7 架构（CodeConverter + CanvasEmitter + CanvasState 数据模型） | P0 | DEC-L0-01 + DEC-L0-02 | [总规划](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-总规划.md) | 全模块 | `packages/editor/src/services/code-converter.ts`（不变）、`packages/editor/src/services/canvas-emitter.ts`（不变）、`packages/editor/src/hooks/use-synced-mermaid-code.ts`（不变） | 无（架构约束，非功能测试） | 架构审查 + 类型检查 | [未执行] |
| REQ-L0-02 | 实现 bounds 动态包围盒算法，保留 SVG 渲染（非 D3） | P0 | DEC-L0-02 | [总规划](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-总规划.md) | editor | `packages/editor/src/sequence/sequence-bounds.ts`（新增）、`packages/editor/src/sequence/sequence-layout.ts`（新增）、`packages/editor/src/sequence/sequence-constants.ts`（新增） | `packages/editor/test/sequence/sequence-bounds.test.ts`、`packages/editor/test/sequence/sequence-layout.test.ts` | 单元测试 + 集成测试 + 架构审查 | [未执行] |
| REQ-L0-03 | CanvasState（编辑层）+ SequenceDB AST（渲染层）双模型协同 | P0 | DEC-L0-03 | [总规划](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-总规划.md) | serializer + editor | `packages/serializer/src/parser/sequence/sequence-parser.ts`（mapAstToCanvasState 已存在）、`packages/serializer/src/parser/sequence/sequence-ast-mapper.ts`（新增 mapCanvasStateToAst）、`packages/editor/src/sequence/sequence-bounds.ts`（消费 AST） | `packages/serializer/test/sequence/sequence-ast-mapper.test.ts`、`packages/editor/test/sequence/integration/canvas-ast-bounds.test.ts` | 单元测试 + 跨包集成测试 + round-trip | [未执行] |
| REQ-L0-04 | 补全标准形式识别（LINETYPE/yaml metadata/完整箭头类型） | P0 | DEC-L0-04 | [总规划](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-总规划.md) | serializer | `packages/serializer/src/parser/sequence/constants.ts`（已完整）、`packages/serializer/jison/sequence.jison`（已完整）、`packages/serializer/src/parser/sequence/sequence-db.ts`（修改：yaml.load）、`packages/serializer/src/parser/sequence/sequence-parser.ts`（验证完整） | `packages/serializer/test/sequence/sequence-metadata.test.ts` | 单元测试 + round-trip | [未执行] |

### 3.2 B1 标准形式识别闭环追溯（3 条）

| 需求 ID | 需求描述 | 优先级 | 设计决策 ID | 设计文档 | 实施模块 | 实施文件 | 测试文件 | 验收方式 | 状态 |
|---------|---------|--------|------------|---------|---------|---------|---------|---------|------|
| REQ-B1-01 | yaml metadata 解析改用 js-yaml（对齐官方 yaml.load，移除正则 fallback） | P0 | DEC-B1-01 | [B1 设计](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B1-标准形式识别闭环.md) | serializer | `packages/serializer/src/parser/sequence/sequence-db.ts`（修改：parseParticipantMetadata 改用 yaml.load） | `packages/serializer/test/sequence/sequence-metadata.test.ts`（新增） | 单元测试（type/alias/多行/非法 yaml） | [未执行] |
| REQ-B1-02 | 解析层不 sanitize（反向编辑器正确架构，渲染层 React 自动 HTML 转义） | P0 | DEC-B1-02 | [B1 设计](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B1-标准形式识别闭环.md) | serializer | 无修改（保留现状），仅文档定性 | 无（架构约束） | 架构审查（确认未引入 sanitizeText） | [未执行] |
| REQ-B1-03 | mapAstToCanvasState 覆盖所有 60+ LINETYPE（含 CENTRAL_CONNECTION 三种） | P0 | DEC-B1-03 | [B1 设计](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B1-标准形式识别闭环.md) | serializer | 验证文件（不修改）：`packages/serializer/src/parser/sequence/constants.ts`、`packages/serializer/jison/sequence.jison`、`packages/serializer/src/parser/sequence/sequence-parser.ts`、`packages/serializer/src/parser/sequence/types.ts` | 验证完整性（B5 round-trip 用例覆盖） | 架构审查 + round-trip 覆盖度检查 | [未执行] |

### 3.3 B2 双模型协同与代码序列化闭环追溯（3 条）

| 需求 ID | 需求描述 | 优先级 | 设计决策 ID | 设计文档 | 实施模块 | 实施文件 | 测试文件 | 验收方式 | 状态 |
|---------|---------|--------|------------|---------|---------|---------|---------|---------|------|
| REQ-B2-01 | 新增 mapCanvasStateToAst 纯函数（CanvasState → AST 逆向映射，为 B3 bounds 算法提供输入） | P0 | DEC-B2-01 | [B2 设计](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B2-双模型协同与代码序列化闭环.md) | serializer | `packages/serializer/src/types.ts`（修改：扩展 MermaidEdgeData.create/destroy 字段——前置到 B2，保证 mapCanvasStateToAst 一次性完整实现 createdActors/destroyedActors 派生逻辑）、`packages/serializer/src/parser/sequence/sequence-ast-mapper.ts`（新增）、`packages/serializer/src/parser/sequence/sequence-parser.ts`（修改：移除 createdActors/destroyedActors 写入 GraphMetadata） | `packages/serializer/test/sequence/sequence-ast-mapper.test.ts`（新增） | 单元测试（actors/messages/notes/boxes/createdActors/destroyedActors/sequenceNumbersEnabled/accTitle/accDescr） | [未执行] |
| REQ-B2-02 | 修复 central-connection 三种类型 ARROW_SYNTAX 映射（-->() / ()<-- / ()<-->()） | P1 | DEC-B2-02 | [B2 设计](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B2-双模型协同与代码序列化闭环.md) | serializer | `packages/serializer/src/serializer/sequence/message-serializer.ts`（修改：ARROW_SYNTAX 三种 central-connection 映射） | `packages/serializer/test/sequence/sequence-serializer-central-connection.test.ts`（新增）、`packages/serializer/test/sequence/round-trip/basic.test.ts`（扩展） | 单元测试（三种类型序列化正确性）+ round-trip（messageType 完整还原） | [未执行] |
| REQ-B2-03 | serializeMessage 返回 string[]，移除 `?? '->>'` fallback，messageType 缺失抛错 | P1 | DEC-B2-03 | [B2 设计](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B2-双模型协同与代码序列化闭环.md) | serializer | `packages/serializer/src/serializer/sequence/message-serializer.ts`（修改：移除 fallback、messageType 缺失抛错、返回 string[]） | `packages/serializer/test/sequence/sequence-serializer-central-connection.test.ts`（新增"messageType 缺失/未知抛错"测试） | 单元测试（抛错行为）+ 类型检查（返回类型） | [未执行] |

### 3.4 B3 画布渲染重设计闭环追溯（4 条）

| 需求 ID | 需求描述 | 优先级 | 设计决策 ID | 设计文档 | 实施模块 | 实施文件 | 测试文件 | 验收方式 | 状态 |
|---------|---------|--------|------------|---------|---------|---------|---------|---------|------|
| REQ-B3-01 | 完整移植官方 SequenceBounds 类（bounds 动态包围盒算法） | P0 | DEC-B3-01 | [B3 设计](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B3-画布渲染重设计闭环.md) | editor | `packages/editor/src/sequence/sequence-bounds.ts`（新增）、`packages/editor/src/sequence/sequence-constants.ts`（新增） | `packages/editor/test/sequence/sequence-bounds.test.ts`（新增） | 单元测试（init/updateVal/updateBounds/insert/newActivation/endActivation/createLoop/newLoop/endLoop/addSectionToLoop/bumpVerticalPos/getBounds） | [未执行] |
| REQ-B3-02 | 7 层 SVG 渲染改为 bounds 驱动（保留 Stage 7 架构） | P0 | DEC-B3-02 | [B3 设计](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B3-画布渲染重设计闭环.md) | editor | `packages/editor/src/sequence/sequence-layout.ts`（新增）、`packages/editor/src/sequence/sequence-canvas.tsx`（修改）、`packages/editor/src/sequence/participant-row.tsx`（修改）、`message-row.tsx`（修改）、`note-row.tsx`（修改）、`activation-bar.tsx`（修改）、`lifeline.tsx`（修改）、`block-frame.tsx`（修改）、`box-frame.tsx`（修改）、`layout-constants.ts`（废弃） | `packages/editor/test/sequence/sequence-layout.test.ts`（新增） | 集成测试（calculateLayout 各场景）+ 架构审查（保留 7 层） | [未执行] |
| REQ-B3-03 | Canvas measureText 测量文本宽度（纯 JS 无 DOM 依赖） | P0 | DEC-B3-03 | [B3 设计](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B3-画布渲染重设计闭环.md) | editor | `packages/editor/src/sequence/text-measure.ts`（新增） | `packages/editor/test/sequence/sequence-layout.test.ts`（含 measureTextWidth 测试） | 单元测试（measureTextWidth / measureMaxTextWidth） | [未执行] |
| REQ-B3-04 | central-connection 圆形节点渲染（对齐官方 CENTRAL_CONNECTION_CIRCLE_OFFSET） | P0 | DEC-B3-04 | [B3 设计](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B3-画布渲染重设计闭环.md) | editor | `packages/editor/src/sequence/central-connection-render.tsx`（新增）、`packages/editor/src/sequence/arrow-markers.tsx`（新增）、`packages/editor/src/sequence/message-row.tsx`（修改：集成） | `packages/editor/test/sequence/sequence-layout.test.ts`（含 central-connection 布局）+ B5 官方示例对照 | 集成测试 + 官方示例对照（bounds 数值等价） | [未执行] |

### 3.5 B4 完整编辑功能闭环追溯（6 条）

| 需求 ID | 需求描述 | 优先级 | 设计决策 ID | 设计文档 | 实施模块 | 实施文件 | 测试文件 | 验收方式 | 状态 |
|---------|---------|--------|------------|---------|---------|---------|---------|---------|------|
| REQ-B4-01 | 5 件套编辑器补全（8 种参与者类型/create/destroy/central-connection/Note 多参与者/Block midBranches+color/Box 单一数据源） | P0 | DEC-B4-02 | [B4 设计](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B4-完整编辑功能闭环.md) | editor | `packages/editor/src/components/sequence/participant-editor.tsx`（修改）、`message-editor.tsx`（修改）、`note-editor.tsx`（修改）、`block-editor.tsx`（修改）、`box-editor.tsx`（修改） | B5 编辑操作测试 `packages/editor/test/sequence/editing/property-edit.test.ts` | 单元测试 + round-trip（各字段编辑后） | [未执行] |
| REQ-B4-02 | 右键上下文菜单 + 工具栏（5 类元素新增入口：participant/message/note/block/box） | P1 | DEC-B4-01 | [B4 设计](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B4-完整编辑功能闭环.md) | editor | `packages/editor/src/components/sequence/context-menu.tsx`（新增）、`packages/editor/src/sequence/sequence-canvas.tsx`（修改：onContextMenu + 新增处理函数） | B5 编辑操作测试 `packages/editor/test/sequence/editing/add-elements.test.ts` | 单元测试（右键空白处/右键元素/新增后 CanvasState）+ round-trip | [未执行] |
| REQ-B4-03 | 完整拖拽排序（5 类元素顺序调整 + 删除副作用处理） | P1 | DEC-B4-03 | [B4 设计](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B4-完整编辑功能闭环.md) | editor | `packages/editor/src/sequence/drag-manager.ts`（新增）、`packages/editor/src/sequence/sequence-canvas.tsx`（修改）、`participant-row.tsx`、`message-row.tsx`、`note-row.tsx`、`block-frame.tsx`、`box-frame.tsx`（5 个修改：接入 draggable） | B5 编辑操作测试 `packages/editor/test/sequence/editing/drag-reorder.test.ts`、`delete-elements.test.ts` | 单元测试（拖拽落点计算/副作用清理）+ round-trip | [未执行] |
| REQ-B4-04 | 移除通用 PropertyPanel sequence 分支（消除架构冗余） | P1 | DEC-B4-04 | [B4 设计](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B4-完整编辑功能闭环.md) | editor | `packages/editor/src/components/property-panel.tsx`（修改：移除 sequenceDiagram 分支 + SEQUENCE_MESSAGE_TYPE_OPTIONS 死代码） | 无（架构清理） | 架构审查（确认通用面板不再渲染 sequence 分支）+ 类型检查 | [未执行] |
| REQ-B4-05 | 统一单一数据源（废弃 participantType/sequenceBoxName/participantId；create/destroy 迁移到 edge.data） | P0 | DEC-B4-02 | [B4 设计](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B4-完整编辑功能闭环.md) | serializer + editor | `packages/serializer/src/types.ts`（修改：扩展 SequenceNoteInfo.participantIds、SequenceBlockInfo.midBranches+color、SequenceBoxInfo.wrap 字段，废弃 participantType/sequenceBoxName/participantId 旧字段；**注：MermaidEdgeData.create/destroy 字段扩展已前置到 B2 阶段（REQ-B2-01），保证 mapCanvasStateToAst 一次性完整实现派生逻辑；B4.1 仅保留 create/destroy checkbox UI 编辑器实现**）、`packages/serializer/src/parser/sequence/sequence-parser.ts`（修改）、`packages/serializer/src/serializer/sequence/participant-serializer.ts`、`message-serializer.ts`、`note-serializer.ts`、`block-serializer.ts`（4 个序列化器修改） | B5 round-trip 测试 + 单一数据源验证测试 | 单元测试 + round-trip + 架构审查（确认旧字段删除） | [未执行] |
| REQ-B4-06 | MermaidEdgeData 使用 type 别名（对齐 React Flow Edge 约束） | P1 | DEC-B4-02（子需求） | [B4 设计](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B4-完整编辑功能闭环.md) | serializer | `packages/serializer/src/types.ts`（修改：MermaidEdgeData type 别名） | 类型检查 + B5 round-trip | 类型检查（TypeScript 严格模式通过）+ round-trip | [未执行] |

### 3.6 B5 集成验证闭环追溯（3 条）

| 需求 ID | 需求描述 | 优先级 | 设计决策 ID | 设计文档 | 实施模块 | 实施文件 | 测试文件 | 验收方式 | 状态 |
|---------|---------|--------|------------|---------|---------|---------|---------|---------|------|
| REQ-B5-01 | round-trip 等价测试（50+ 用例覆盖全部语法特性） | P2 | DEC-B5-01 | [B5 设计](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B5-集成验证闭环.md) | serializer + editor | 无（仅测试文件） | `packages/serializer/test/sequence/round-trip/basic.test.ts`、`central-connection.test.ts`、`edge-cases.test.ts`、`composite.test.ts`（4 个新增） | round-trip 测试（50+ 用例通过） | [未执行] |
| REQ-B5-02 | 官方示例对照（20+ 用例对照 mermaid-develop） | P2 | DEC-B5-02 | [B5 设计](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B5-集成验证闭环.md) | serializer + editor | 无（仅测试文件） | `packages/serializer/test/sequence/official-examples/basic-syntax.test.ts`、`note-syntax.test.ts`、`block-syntax.test.ts`、`advanced.test.ts`、`complex.test.ts`（5 个新增） | 官方示例对照测试（20+ 用例通过，AST 结构等价 + bounds 数值等价误差 0.01） | [未执行] |
| REQ-B5-03 | 编辑操作测试（30+ 用例验证 B4 编辑操作后 CanvasState 完整性） | P2 | DEC-B5-03 + DEC-B5-01 | [B5 设计](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B5-集成验证闭环.md) | editor | 无（仅测试文件） | `packages/editor/test/sequence/editing/add-elements.test.ts`、`delete-elements.test.ts`、`drag-reorder.test.ts`、`property-edit.test.ts`（4 个新增） | 编辑操作测试（30+ 用例通过 + 每次操作后 round-trip 等价） | [未执行] |

---

## 4. 需求覆盖度分析

### 4.1 需求在设计文档中的覆盖

| 设计文档 | 覆盖需求 ID | 数量 |
|---------|------------|------|
| 总规划 | REQ-L0-01, REQ-L0-02, REQ-L0-03, REQ-L0-04 | 4 |
| B1 设计 | REQ-B1-01, REQ-B1-02, REQ-B1-03 | 3 |
| B2 设计 | REQ-B2-01, REQ-B2-02, REQ-B2-03 | 3 |
| B3 设计 | REQ-B3-01, REQ-B3-02, REQ-B3-03, REQ-B3-04 | 4 |
| B4 设计 | REQ-B4-01, REQ-B4-02, REQ-B4-03, REQ-B4-04, REQ-B4-05, REQ-B4-06 | 6 |
| B5 设计 | REQ-B5-01, REQ-B5-02, REQ-B5-03 | 3 |
| 合计 | — | 23 |

### 4.2 需求在实施包中的覆盖

| 实施包 | 覆盖需求 ID | 数量 |
|--------|------------|------|
| packages/serializer | REQ-L0-04, REQ-B1-01, REQ-B1-02, REQ-B1-03, REQ-B2-01, REQ-B2-02, REQ-B2-03, REQ-B4-05（部分）, REQ-B4-06（部分）, REQ-B5-01, REQ-B5-02 | 11+ |
| packages/editor | REQ-L0-01, REQ-L0-02, REQ-L0-03（部分）, REQ-B3-01, REQ-B3-02, REQ-B3-03, REQ-B3-04, REQ-B4-01, REQ-B4-02, REQ-B4-03, REQ-B4-04, REQ-B4-05（部分）, REQ-B5-03 | 13+ |
| 跨包（serializer + editor） | REQ-L0-03, REQ-B4-05, REQ-B4-06 | 3 |

### 4.3 需求在测试文件中的覆盖

| 测试文件 | 覆盖需求 ID | 验证点 |
|---------|------------|--------|
| `packages/serializer/test/sequence/sequence-metadata.test.ts` | REQ-B1-01 | yaml metadata 解析行为 |
| `packages/serializer/test/sequence/sequence-ast-mapper.test.ts` | REQ-B2-01 | mapCanvasStateToAst 逆向映射 |
| `packages/serializer/test/sequence/sequence-serializer-central-connection.test.ts` | REQ-B2-02, REQ-B2-03 | central-connection 序列化 + 抛错行为 |
| `packages/serializer/test/sequence/round-trip/basic.test.ts` | REQ-B2-01, REQ-B2-02, REQ-B1-03 | round-trip 等价 |
| `packages/editor/test/sequence/sequence-bounds.test.ts` | REQ-B3-01 | SequenceBounds 算法行为 |
| `packages/editor/test/sequence/sequence-layout.test.ts` | REQ-B3-02, REQ-B3-03, REQ-B3-04 | calculateLayout 集成 + measureTextWidth + central-connection 布局 |
| `packages/serializer/test/sequence/round-trip/basic.test.ts` | REQ-B5-01 | 基础 round-trip |
| `packages/serializer/test/sequence/round-trip/central-connection.test.ts` | REQ-B5-01 | central-connection round-trip |
| `packages/serializer/test/sequence/round-trip/edge-cases.test.ts` | REQ-B5-01, REQ-B5-02 | 边界场景 round-trip |
| `packages/serializer/test/sequence/round-trip/composite.test.ts` | REQ-B5-01 | 复合场景 round-trip |
| `packages/serializer/test/sequence/official-examples/*.test.ts`（5 个） | REQ-B5-02 | 官方示例对照 |
| `packages/editor/test/sequence/editing/add-elements.test.ts` | REQ-B5-03, REQ-B4-02 | 新增元素测试 |
| `packages/editor/test/sequence/editing/delete-elements.test.ts` | REQ-B5-03, REQ-B4-03 | 删除元素 + 副作用测试 |
| `packages/editor/test/sequence/editing/drag-reorder.test.ts` | REQ-B5-03, REQ-B4-03 | 拖拽排序测试 |
| `packages/editor/test/sequence/editing/property-edit.test.ts` | REQ-B5-03, REQ-B4-01, REQ-B4-05 | 属性编辑 + 单一数据源测试 |
| `packages/editor/test/sequence/integration/canvas-ast-bounds.test.ts` | REQ-L0-03, REQ-B2-01, REQ-B3-01 | 跨包集成（B2+B3） |
| `packages/editor/test/sequence/integration/layout-render-edit.test.ts` | REQ-B3-02, REQ-B4-01 | 跨模块集成（B3+B4） |
| `packages/serializer/test/sequence/integration/parser-serializer.test.ts` | REQ-B1-03, REQ-B2-02, REQ-B2-03 | 跨模块集成（B1+B2） |

### 4.4 需求验收方式覆盖

| 验收方式 | 覆盖需求 ID | 数量 |
|---------|------------|------|
| 单元测试 | REQ-B1-01, REQ-B2-01, REQ-B2-02, REQ-B2-03, REQ-B3-01, REQ-B3-03, REQ-B4-01, REQ-B4-02, REQ-B4-03 | 9 |
| 集成测试 | REQ-L0-03, REQ-B3-02, REQ-B3-04 | 3 |
| round-trip 测试 | REQ-B1-03, REQ-B2-01, REQ-B2-02, REQ-B4-01, REQ-B4-02, REQ-B4-03, REQ-B4-05, REQ-B4-06, REQ-B5-01, REQ-B5-02, REQ-B5-03 | 11 |
| 架构审查 | REQ-L0-01, REQ-L0-02, REQ-B1-02, REQ-B1-03, REQ-B4-04, REQ-B4-05 | 6 |
| 类型检查 | REQ-L0-01, REQ-B2-03, REQ-B4-04, REQ-B4-06 | 4 |
| 官方示例对照 | REQ-B3-04, REQ-B5-02 | 2 |

> 注：一条需求可能由多种验收方式覆盖，上表为并集统计。

### 4.5 需求状态汇总

| 状态 | 数量 | 需求 ID |
|------|------|---------|
| [未执行] | 23 | 全部（REQ-L0-01 ~ REQ-L0-04, REQ-B1-01 ~ REQ-B1-03, REQ-B2-01 ~ REQ-B2-03, REQ-B3-01 ~ REQ-B3-04, REQ-B4-01 ~ REQ-B4-06, REQ-B5-01 ~ REQ-B5-03） |
| [部分执行] | 0 | — |
| [已执行] | 0 | — |
| [有冲突] | 0 | — |

---

## 5. 需求 ↔ 设计决策 双向追溯

### 5.1 设计决策 → 需求（正向追溯）

| 设计决策 ID | 决策内容 | 对应需求 ID |
|------------|---------|------------|
| DEC-L0-01 | 保留 Stage 7 架构（CodeConverter + CanvasEmitter + CanvasState） | REQ-L0-01 |
| DEC-L0-02 | bounds 动态包围盒算法 + 保留 SVG 渲染（非 D3） | REQ-L0-01, REQ-L0-02 |
| DEC-L0-03 | CanvasState（编辑层）+ SequenceDB AST（渲染层）双模型协同 | REQ-L0-03 |
| DEC-L0-04 | 补全 LINETYPE + yaml metadata + 完整箭头类型 | REQ-L0-04 |
| DEC-B1-01 | 引入 js-yaml，移除正则 fallback | REQ-B1-01 |
| DEC-B1-02 | 保留解析层不 sanitize（反向编辑器正确架构） | REQ-B1-02 |
| DEC-B1-03 | mapAstToCanvasState 验证完整，B1 范围内无需修改 | REQ-B1-03 |
| DEC-B2-01 | 纯函数 mapCanvasStateToAst，不污染 SequenceDB | REQ-B2-01 |
| DEC-B2-02 | 重构 serializeMessage + ARROW_SYNTAX 直接映射，不新增 centralConnection 字段 | REQ-B2-02 |
| DEC-B2-03 | 移除 fallback，messageType 缺失抛错 | REQ-B2-03 |
| DEC-B3-01 | 完整移植 SequenceBounds | REQ-B3-01 |
| DEC-B3-02 | 保留 7 层 + bounds 驱动 | REQ-B3-02 |
| DEC-B3-03 | Canvas measureText 纯 JS 方案 | REQ-B3-03 |
| DEC-B3-04 | 圆形节点 + 偏移常量对齐官方 | REQ-B3-04 |
| DEC-B4-01 | 右键上下文菜单 + 工具栏 | REQ-B4-02 |
| DEC-B4-02 | 一次性补全全部字段 + 统一单一数据源 | REQ-B4-01, REQ-B4-05, REQ-B4-06 |
| DEC-B4-03 | 完整拖拽排序 + 副作用修复 | REQ-B4-03 |
| DEC-B4-04 | 移除通用面板 sequence 分支 | REQ-B4-04 |
| DEC-B5-01 | round-trip 等价测试 50+ 用例 + 三层测试组织 | REQ-B5-01, REQ-B5-03 |
| DEC-B5-02 | 手工挑选代表性示例 + 自构造边界场景 | REQ-B5-02 |
| DEC-B5-03 | 编辑操作测试 30+ 用例 | REQ-B5-03 |

### 5.2 需求 → 设计决策（反向追溯）

| 需求 ID | 对应设计决策 ID |
|---------|----------------|
| REQ-L0-01 | DEC-L0-01, DEC-L0-02 |
| REQ-L0-02 | DEC-L0-02 |
| REQ-L0-03 | DEC-L0-03 |
| REQ-L0-04 | DEC-L0-04 |
| REQ-B1-01 | DEC-B1-01 |
| REQ-B1-02 | DEC-B1-02 |
| REQ-B1-03 | DEC-B1-03 |
| REQ-B2-01 | DEC-B2-01 |
| REQ-B2-02 | DEC-B2-02 |
| REQ-B2-03 | DEC-B2-03 |
| REQ-B3-01 | DEC-B3-01 |
| REQ-B3-02 | DEC-B3-02 |
| REQ-B3-03 | DEC-B3-03 |
| REQ-B3-04 | DEC-B3-04 |
| REQ-B4-01 | DEC-B4-02 |
| REQ-B4-02 | DEC-B4-01 |
| REQ-B4-03 | DEC-B4-03 |
| REQ-B4-04 | DEC-B4-04 |
| REQ-B4-05 | DEC-B4-02 |
| REQ-B4-06 | DEC-B4-02（子需求） |
| REQ-B5-01 | DEC-B5-01 |
| REQ-B5-02 | DEC-B5-02 |
| REQ-B5-03 | DEC-B5-03, DEC-B5-01 |

---

## 6. 修复的架构缺陷追溯

### 6.1 A1/A2/A3 三个 P0 架构缺陷

| 缺陷编号 | 缺陷描述 | 修复需求 | 修复方式 | 验收方式 |
|---------|---------|---------|---------|---------|
| A1 | ParticipantEditor 写 participantType，序列化读 sequenceActorType | REQ-B4-05 | 统一到 sequenceActorType 单一字段，废弃 participantType（不保留过渡期） | 架构审查（确认 participantType 已删除）+ round-trip（8 种类型编辑生效） |
| A2 | Box 归属双向数据源（box.actorKeys vs participant.sequenceBoxName） | REQ-B4-05 | 统一到 box.actorKeys 单一数据源，废弃 sequenceBoxName（不保留过渡期） | 架构审查（确认 sequenceBoxName 已删除）+ round-trip（Box 双向同步） |
| A3 | central-connection 三种类型的 ARROW_SYNTAX 映射错误（全映射为 `--`，丢失 `()` 标记） | REQ-B2-02 + REQ-B4-05 | ARROW_SYNTAX 直接映射 `-->()`/`()<--`/`()<-->()`，通过 messageType 表达，不新增 centralConnection 字段 | 单元测试（三种类型序列化正确）+ round-trip（messageType 完整还原） |

---

## 7. 追溯链完整性检查

### 7.1 检查清单

- [x] 23 条需求全部有需求 ID（统一体系 REQ-L0/B1/B2/B3/B4/B5-XX）
- [x] 23 条需求全部有设计决策 ID（DEC-L0/B1/B2/B3/B4/B5-XX）
- [x] 23 条需求全部有设计文档引用（总规划 + B1/B2/B3/B4/B5）
- [x] 23 条需求全部有实施模块归属（serializer / editor）
- [x] 23 条需求全部有实施文件清单
- [x] 23 条需求全部有测试文件（除 REQ-L0-01/REQ-B1-02 等架构约束类需求用架构审查）
- [x] 23 条需求全部有验收方式
- [x] 23 条需求全部有状态标签（[未执行]）
- [x] A1/A2/A3 三个 P0 架构缺陷有完整追溯链
- [x] 设计决策 → 需求正向追溯完整（21 个决策对应 23 条需求）
- [x] 需求 → 设计决策反向追溯完整（23 条需求对应 21 个决策）

### 7.2 追溯链断裂风险

| 风险点 | 影响需求 | 风险描述 | 缓解措施 |
|--------|---------|---------|---------|
| ~~跨包依赖（B2 + B4.1）~~ | REQ-B2-01, REQ-B4-05 | ~~mapCanvasStateToAst 派生 createdActors/destroyedActors 依赖 B4.1 扩展 edge.data.create/destroy 字段~~ **已修复（P1-1）**：B4.1 类型层扩展（MermaidEdgeData.create/destroy 字段定义）已前置到 B2 阶段，B2 一次性完整实现 mapCanvasStateToAst 派生逻辑，无跨阶段依赖 | B2 阶段先完成类型层扩展（MermaidEdgeData.create/destroy），再实现 mapCanvasStateToAst 完整派生逻辑；B4.1 仅保留编辑器实现逻辑（create/destroy checkbox UI） |
| 跨模块 central-connection 一致性 | REQ-B2-02, REQ-B4-01, REQ-B4-05 | central-connection 三种类型在 B1（解析）、B2（序列化）、B3（渲染）、B4（编辑）四层必须一致（通过 messageType 直接表达，不新增 centralConnection 字段） | B5 round-trip 测试覆盖三种类型全链路 |
| B3 依赖 B2 | REQ-B3-01, REQ-B3-02 | SequenceBounds 消费 SequenceAST，依赖 B2 的 mapCanvasStateToAst | 按依赖链 B2 → B3 顺序实施 |
| B4 依赖 B3 | REQ-B4-03 | 拖拽落点计算依赖 B3 的 layout bounds | 按依赖链 B3 → B4 顺序实施 |
| B5 依赖 B1-B4 | REQ-B5-01, REQ-B5-02, REQ-B5-03 | 集成验证依赖前序全部完成 | B5 作为最后实施模块 |

---

## 8. 附录

### 8.1 实施顺序（按依赖链）

```
B1（标准形式识别，无依赖）
    ↓
B2（双模型协同+序列化，依赖 B1；含类型层扩展 MermaidEdgeData.create/destroy，保证 mapCanvasStateToAst 一次性完整实现派生逻辑）
    ↓
B3（画布渲染重设计，依赖 B1 + B2）
    ↓
B4（完整编辑功能，依赖 B3；B4.1 仅保留编辑器实现逻辑，types.ts create/destroy 字段扩展已前置到 B2）
    ↓
B5（集成验证，依赖 B1-B4 全部完成）
```

### 8.2 L2 子功能实施顺序

| 模块 | L2 子功能 | 顺序 |
|------|---------|------|
| B3 | B3.1 SequenceBounds → B3.2 calculateLayout → B3.3 7 层改造 → B3.4 central-connection + marker | 按 A 方案依赖链顺序 |
| B4 | B4.1 类型层扩展（仅保留 SequenceNoteInfo/SequenceBlockInfo/SequenceBoxInfo 字段+废弃旧字段；**MermaidEdgeData.create/destroy 字段扩展已前置到 B2**）→ B4.2 5 件套编辑器（含 create/destroy checkbox UI）→ B4.3 右键菜单 → B4.4 拖拽排序 → B4.5 删除副作用+通用面板清理 | 按依赖链顺序 |

### 8.3 验收前置条件

按 [institution.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/institution.md) 第 5 章"任务后检查"：

- [ ] 代码通过 typecheck（`pnpm typecheck`）
- [ ] 代码通过 lint（`pnpm lint`）
- [ ] 测试通过（`pnpm test`）
- [ ] 文档已更新（本文档状态标签从 [未执行] 更新为 [已执行]）
- [ ] 无遗留 fallback（架构审查确认）
- [ ] 双端类型检查（`pnpm --filter @mermaid2aichat/web-editor typecheck && pnpm --filter @mermaid2aichat/vscode-extension typecheck`）—— 本次重设计不修改 WebSocket 协议，仅需确认类型兼容

---

## 9. 修订记录

### 2026-07-01 修订（P1-1 修复）

**修订原因**：依据独立子 Agent 审查，发现 P1 问题——B2 的 `mapCanvasStateToAst` 需要从 `edge.data.create/destroy` 派生 `createdActors`/`destroyedActors` Map，但 `MermaidEdgeData.create/destroy` 字段扩展归 B4.1（在 B4 阶段，B2 之后）。严格按 B1→B2→B3→B4 顺序实现时，B2 阶段无法完整实现派生逻辑。

**修订内容**：
1. REQ-B2-01 行"实施文件"列新增 `packages/serializer/src/types.ts`（修改：扩展 MermaidEdgeData.create/destroy 字段，前置到 B2）
2. REQ-B4-05 行"实施文件"列明确 types.ts 中 MermaidEdgeData.create/destroy 字段扩展已前置到 B2，B4.1 仅保留 create/destroy checkbox UI 编辑器实现逻辑
3. 新增 1.4 节"修订说明"，描述前置类型层扩展的设计原因
4. 7.2 节"追溯链断裂风险"表中"跨包依赖（B2 + B4.1）"行标记为已修复（P1-1）
5. 8.1 节实施顺序明确 B2 含类型层扩展，B4.1 仅保留编辑器实现逻辑
6. 8.2 节 L2 子功能实施顺序表 B4 行明确 B4.1 仅保留其他字段扩展 + 编辑器实现

**保持不变**：
- 文档状态标签 `[未执行]`（设计修订不改变状态）
- 需求总数 23 条、设计决策总数 21 个
- 其他需求行（REQ-L0/REQ-B1/REQ-B3/REQ-B5 等）的实施文件清单
