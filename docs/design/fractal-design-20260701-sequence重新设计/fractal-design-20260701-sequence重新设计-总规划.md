# Sequence 重新设计 总规划

## 任务信息
- **开始时间**: 2026-07-01 04:28 (Asia/Shanghai)
- **项目名称**: mermaid反向编辑器
- **设计目标**: 重新设计 sequence 图的画布编辑功能、代码序列化和画布渲染，标准形式识别、标准形式渲染、完整编辑功能，参考 mermaid-develop
- **触发原因**: 用户指示"项目架构已经更新，需要重新设计 sequence 图"

## 用户原始想法

> 项目架构已经更新，需要重新设计 sequence 图的画布编辑功能、代码序列化和画布渲染。标准形式识别、标准形式渲染、完整编辑功能。注意参考 mermaid-develop

## 现状分析（Agent 已探索）

### 当前 sequence 实现现状

#### 解析器（packages/serializer/src/parser/sequence/）
- `sequence-parser.ts`：jison + SequenceDB，输出 GraphCanvasState
- `sequence-db.ts`：官方 SequenceDB 移植（TypeScript 严格模式）
- `constants.ts`：LINETYPE/ARROWTYPE/PLACEMENT/PARTICIPANT_TYPE 常量
- 支持：actors/messages/notes/boxes/createdActors/destroyedActors/autonumber/blocks

#### 序列化器（packages/serializer/src/serializer/sequence/）
- `sequence-serializer.ts`：CanvasState → Mermaid 代码
- 子模块：participant-serializer / message-serializer / note-serializer / block-serializer
- 支持：header/autonumber/accTitle/accDescr/boxes+participants/messages+blocks+notes
- 有块结构树构建逻辑（buildBlockTree / serializeBlockNode）

#### 画布（packages/editor/src/sequence/）
- `sequence-canvas.tsx`：专用 SVG 渲染（非 React Flow）
- Stage 7 架构：CodeConverter + CanvasEmitter + useSyncedMermaidCode
- 7 层渲染：Box/Block/Lifeline/Activation/Message/Note/Participant
- 固定布局常数（layout-constants.ts）：PARTICIPANT_WIDTH/SPACING/MESSAGE_ROW_HEIGHT 等
- 支持选中、内联编辑、属性面板、键盘删除

#### 编辑器组件（packages/editor/src/components/sequence/）
- ParticipantEditor / MessageEditor / NoteEditor / BlockEditor / BoxEditor 五件套
- 已接入 PropertyPanel

### 当前架构（Stage 7 修订，2026-06-30）

- **Canvas 分发器**（canvas.tsx）：根据 diagramType 分发
  - sequenceDiagram → SequenceCanvas（专用 SVG）
  - gantt → GanttCanvas + SpecializedShell
  - 其他图结构 → GraphCanvas (React Flow)
  - 数据图表 → SpecializedRenderer + SpecializedShell
- **服务层**（services/）：
  - `code-converter.ts`：封装 parseMermaid + serializeMermaid + 缓存
  - `canvas-emitter.ts`：统一画布变更出口
- **数据流**：单向，无循环
  - 服务端同步：syncCanvas → useEffect → 内部 state
  - 本地操作：内部 state → CanvasEmitter.emitCanvasChange → onCanvasChange

### 官方 mermaid-develop 实现对照

#### sequenceDb.ts
- 完整 LINETYPE（60+ 种）：含 CENTRAL_CONNECTION/CENTRAL_CONNECTION_REVERSE/CENTRAL_CONNECTION_DUAL 等
- ImperativeState 状态管理
- 支持 yaml metadata（参与者属性）
- addActor/addMessage/addSignal/addNote/addLinks/addALink/addProperties/addBox/apply

#### sequenceRenderer.ts
- D3 + svgDraw.js（专用绘制模块）
- bounds 算法（动态计算包围盒）
- updateVal/updateBounds/insert/newActivation/endActivation/createLoop/newLoop
- 复杂布局：actorRect/stackedSize/activationWidth/boxMargin
- configureSvgSize 自适应尺寸

#### sequenceDiagram.jison
- 完整语法规则（含 central connection、bidirectional、所有块结构）

## L0 决策记录表

| 序号 | 时间戳 | 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|------|--------|--------|-------|-------|-------|----------|----------|
| 1 | 04:35 | 重新设计范围 | 保守修复：保留现有框架修复差距 | 平衡重设计：保留 Stage 7 架构+CanvasState，重新设计渲染层+补全识别+完整编辑 | 完全对齐：移植官方 sequenceRenderer+svgDraw+sequenceDb | **方案B** | 兼顾标准形式对标和项目架构稳定性 |
| 2 | 04:35 | 渲染技术路线 | 保留固定布局常数 | 实现 bounds 动态包围盒算法，保留 SVG 渲染 | 移植官方 D3+svgDraw | **方案B** | 自适应内容尺寸，保留 SVG 与 React 协调 |
| 3 | 04:35 | 数据模型策略 | 保留 CanvasState 单模型 | CanvasState(编辑层)+SequenceDB AST(渲染层)双模型协同 | 对齐官方 SequenceDB 直接渲染 | **方案B** | 兼顾编辑层稳定和渲染层标准形式 |
| 4 | 04:38 | 标准形式识别对标 | 补全缺失 LINETYPE | 完全对齐官方 jison+sequenceDb（保留现有移植基础，补全缺失功能） | 重新移植官方最新 jison+SequenceDB | **方案B** | 现有移植基础已较完整，补全缺失功能即可，避免全量替换风险 |

### L0 决策综合解读

用户全部选择方案B，核心设计方向：

1. **保留 Stage 7 架构**（CodeConverter + CanvasEmitter + CanvasState 数据模型）
2. **重新设计渲染层**：实现官方 bounds 动态包围盒算法，保留 SVG 渲染（非 D3）
3. **双模型协同**：CanvasState（编辑/同步层）+ SequenceDB AST（渲染层），解析时 AST→CanvasState，渲染时 CanvasState→AST→bounds 计算
4. **补全标准形式识别**：在现有 jison 移植基础上，补全 LINETYPE（CENTRAL_CONNECTION 等）、yaml metadata、完整箭头类型
5. **完整编辑功能**：5 件套编辑器补全，含新箭头类型、metadata 编辑等

## 模块划分方案表

### 方案A（保守：按层划分）

| 模块 | 名称 | 内容 | 依赖 |
|------|------|------|------|
| A1 | 解析器补全 | LINETYPE/yaml metadata/箭头类型补全（serializer 包） | 无 |
| A2 | 序列化器适配 | 适配双模型协同（serializer 包） | A1 |
| A3 | 渲染层重写 | bounds 算法+SVG 渲染（editor 包） | A1 |
| A4 | 编辑器补全 | 5 件套编辑器补全（editor 包） | A3 |
| A5 | 双模型协同 | CanvasState↔AST 同步（跨包） | A1, A2 |

**特点**：按技术层划分，每层独立，但跨层耦合，验证滞后

### 方案B（平衡：按功能闭环划分，推荐）

| 模块 | 名称 | 内容 | 依赖 |
|------|------|------|------|
| B1 | 标准形式识别闭环 | 解析器+AST+LINETYPE 补全+yaml metadata+完整箭头类型（serializer 包） | 无 |
| B2 | 双模型协同+代码序列化闭环 | CanvasState↔SequenceDB AST 同步机制+序列化器适配（serializer 包） | B1 |
| B3 | 画布渲染重设计闭环 | bounds 动态算法+SVG 渲染重写+自适应尺寸（editor 包） | B1, B2 |
| B4 | 完整编辑功能闭环 | 5 件套编辑器补全+新箭头类型编辑+metadata 编辑+交互优化（editor 包） | B3 |
| B5 | 集成验证闭环 | round-trip 等价测试+官方示例对照+边界场景+编辑操作测试 | B1-B4 |

**特点**：每个模块功能闭环，可独立验证，符合 institution.md 闭环管理原则

### 方案C（前沿：按数据流划分）

| 模块 | 名称 | 内容 | 依赖 |
|------|------|------|------|
| C1 | 数据模型层 | CanvasState+SequenceDB AST 双模型+同步机制 | 无 |
| C2 | 识别层 | jison+SequenceDB+LINETYPE 补全 | C1 |
| C3 | 序列化层 | CanvasState→Mermaid 代码 | C1, C2 |
| C4 | 渲染层 | bounds 算法+SVG 渲染 | C1, C2 |
| C5 | 编辑层 | UI+交互+编辑器 | C1-C4 |
| C6 | 验证层 | 测试+对照 | C1-C5 |

**特点**：按数据流划分，层次清晰，但模块多、依赖链长

## L1 模块决策记录表

| 模块 | 时间戳 | 决策点 | 方案A | 方案B | 方案C | 用户选择 | 状态 |
|------|--------|--------|-------|-------|-------|----------|------|
| B1 | 04:48 | yaml metadata 解析 | 扩展正则 | 引入 js-yaml | 自研解析器 | **方案B** | ✅ 已完成 |
| B1 | 04:48 | sanitizeText 处理 | 保留现状（渲染层） | 轻量 sanitizeText | 完整对齐官方 | **方案A** | ✅ 已完成 |
| B1 | 04:48 | mapAstToCanvasState 映射 | 验证+补全 | 对齐官方渲染层 | 重写为直接映射 | **方案A** | ✅ 已完成（验证完整，无需补全） |
| B2 | 05:29 | AST 重建方式 | 纯函数 mapCanvasStateToAst | SequenceDB.loadFromCanvasState | 跳过 AST 直接计算 | **方案A** | ✅ 已完成 |
| B2 | 05:29 | central-connection 修复 | 重构 serializeMessage | 新增专用函数 | 修正 ARROW_SYNTAX（不可行） | **方案A** | ✅ 已完成 |
| B2 | 05:29 | 序列化器验证范围 | 验证+补全 | 重写序列化器 | 仅修复 central-connection | **方案A** | ✅ 已完成（子模块验证完整，仅 central-connection 需修复） |
| B3 | 05:36 | bounds 算法实现 | 完整移植 SequenceBounds | 简化版 bounds | 保持固定布局 | **方案A** | ✅ L1 已完成 |
| B3 | 05:36 | 渲染层架构 | 保留 7 层 + bounds 驱动 | 重写为单层 | 引入 D3 | **方案A** | ✅ L1 已完成 |
| B3 | 05:36 | 文本测量方式 | Canvas measureText | SVG getBBox | 固定字符宽度估算 | **方案A** | ✅ L1 已完成 |
| B3 | 05:36 | central-connection 渲染 | 圆形节点 + 偏移常量 | 退化为普通消息 | 不渲染 | **方案A** | ✅ L1 已完成 |
| B4 | 05:47 | 新增元素 UI 入口策略 | 工具栏+行内+ | 右键菜单+工具栏 | 双击空白+拖拽 | **方案B** | ✅ L1 已完成 |
| B4 | 05:47 | 数据模型扩展与单一数据源统一 | 仅 P0 修复 | 一次性全补全 | 重构 metadata 结构 | **方案B** | ✅ L1 已完成 |
| B4 | 05:47 | 顺序调整与删除副作用处理 | 仅修复副作用 | 副作用+上下移动 | 完整拖拽排序 | **方案C** | ✅ L1 已完成 |
| B4 | 05:47 | SequenceCanvas 与通用 PropertyPanel 关系 | 保留内联+修数据源 | 移除通用面板 sequence 分支 | 统一回通用 PropertyPanel | **方案B** | ✅ L1 已完成 |
| B4 | 05:50 | L2 子功能划分方式 | 按依赖链顺序 | 按功能模块独立 | 按用户价值优先 | **方案A** | ✅ L2 已完成 |
| B5 | 05:55 | 验证范围与策略 | 仅 round-trip 等价 | 三层验证 | +E2E+性能+跨端 | **方案B** | ✅ L1 已完成 |
| B5 | 05:55 | 官方示例数据源 | mermaid-develop 提取 | 手工挑选+边界 | 全量官方文档 | **方案B** | ✅ L1 已完成 |
| B5 | 05:55 | 测试层次组织 | 仅单元测试 | 三层测试 | +E2E+视觉回归 | **方案B** | ✅ L1 已完成 |

## 设计总览

### B1 标准形式识别闭环 ✅

**设计文档**：[fractal-design-20260701-sequence重新设计-B1-标准形式识别闭环.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计-B1-标准形式识别闭环.md)

**核心决策**：
1. 引入 js-yaml，完全对齐官方 yaml.load（移除简单正则 fallback）
2. 保留解析层不 sanitize（反向编辑器正确架构，非 fallback）
3. mapAstToCanvasState 验证完整，覆盖所有 60+ LINETYPE，无需补全

**修改范围**：
- `packages/serializer/src/parser/sequence/sequence-db.ts`：parseParticipantMetadata 改用 yaml.load
- `packages/serializer/package.json`：新增 js-yaml 依赖
- `packages/serializer/test/sequence/sequence-metadata.test.ts`：新增测试

**结论**：B1 是聚焦的解析层补全任务，无需 L2 细化，直接进入实现阶段

### B2 双模型协同+代码序列化闭环 ✅

**设计文档**：[fractal-design-20260701-sequence重新设计-B2-双模型协同与代码序列化闭环.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计-B2-双模型协同与代码序列化闭环.md)

**核心决策**：
1. 新增纯函数 mapCanvasStateToAst（CanvasState → AST 逆向映射，为 B3 bounds 算法提供输入）
2. 重构 serializeMessage 修复 central-connection 序列化（按 centralConnection 类型插入 `()` 标记）
3. 验证子模块完整性——仅 central-connection 需修复，其他完整

**修改范围**：
- `packages/serializer/src/serializer/sequence/message-serializer.ts`：修复 central-connection
- `packages/serializer/src/parser/sequence/sequence-ast-mapper.ts`：新增 mapCanvasStateToAst
- 3 个测试文件：central-connection/ast-mapper/round-trip

**修复的 P1 问题**：central-connection 三种类型全部错误映射为 '--'，丢失 `()` 标记

**结论**：B2 是聚焦的双模型协同+序列化修复任务，无需 L2 细化，直接进入实现阶段

### B3 画布渲染重设计闭环 ✅（L1 层级）

**设计文档**：[fractal-design-20260701-sequence重新设计-B3-画布渲染重设计闭环.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计-B3-画布渲染重设计闭环.md)

**核心决策**：
1. 完整移植官方 SequenceBounds 类（bounds 动态包围盒算法）
2. 保留 7 层 SVG 渲染，坐标从固定改为 bounds 驱动（保留 Stage 7 架构）
3. Canvas measureText 测量文本宽度（纯 JS 无 DOM 依赖）
4. central-connection 圆形节点渲染（对齐官方 CENTRAL_CONNECTION_CIRCLE_OFFSET）

**修改范围**：
- 新增 8 个文件：sequence-bounds/sequence-layout/text-measure/sequence-constants/central-connection-render/arrow-markers + 2 个测试
- 修改 8 个文件：sequence-canvas + 7 层组件
- 废弃 1 个文件：layout-constants.ts

**L2 划分**：推荐方案A（B3.1 SequenceBounds → B3.2 calculateLayout → B3.3 7 层改造 → B3.4 central-connection + marker），待用户确认

**结论**：B3 L1 设计完成，建议 L2 细化后进入实现

### B4 完整编辑功能闭环 ✅（L1 + L2 层级）

**设计文档**：
- [fractal-design-20260701-sequence重新设计-B4-完整编辑功能闭环.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计-B4-完整编辑功能闭环.md)
- [fractal-design-20260701-sequence重新设计-B4-L2-子功能细化.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计-B4-L2-子功能细化.md)

**核心决策**：
1. 右键上下文菜单 + 工具栏（5 类元素新增入口，位置上下文精准）
2. 一次性补全全部数据模型字段 + 统一单一数据源（消除 A1/A2/A3 三个 P0 数据流断裂）
3. 完整拖拽排序 + 删除副作用处理（5 类元素全部支持拖拽重排 + 副作用清理）
4. 移除通用 PropertyPanel 的 sequence 分支（消除架构冗余，5 件套为唯一属性面板入口）

**修改范围**：
- `packages/serializer/src/types.ts`：扩展 4 个接口字段（SequenceNoteInfo.participantIds、SequenceBlockInfo.midBranches+color、SequenceBoxInfo.wrap、MermaidEdgeData.create/destroy），废弃 participantType/sequenceBoxName/participantId（P2-2 修复：移除向后兼容字段）。**不新增 centralConnection 字段**（P0-2/P0-3 修复：central-connection 三种类型通过 messageType 直接表达）
- `packages/serializer/src/parser/sequence/sequence-parser.ts`：mapAstToCanvasState 同步新字段映射
- `packages/serializer/src/serializer/sequence/*.ts`：4 个序列化器同步新字段输出
- `packages/editor/src/components/sequence/*.tsx`：5 件套编辑器补全（8 种参与者类型、create/destroy 仅在 MessageEditor、central-connection 通过 messageType 下拉区分、Note 多参与者、Block midBranches+color、Box 单一数据源）
- `packages/editor/src/components/sequence/context-menu.tsx`：新增右键菜单组件
- `packages/editor/src/sequence/drag-manager.ts`：新增拖拽管理器
- `packages/editor/src/sequence/sequence-canvas.tsx`：接入右键菜单、拖拽、删除副作用统一处理
- `packages/editor/src/sequence/*.tsx`：5 个行组件接入 draggable
- `packages/editor/src/components/property-panel.tsx`：移除 sequence 分支死代码

**L2 划分**：B4.1 类型层扩展 → B4.2 5 件套编辑器补全 → B4.3 右键菜单系统 → B4.4 拖拽排序系统 → B4.5 删除副作用+通用面板清理

**修复的 P0 问题**：
- A1: ParticipantEditor 写 participantType 但序列化读 sequenceActorType（统一到 sequenceActorType）
- A2: Box 归属双向数据源（统一到 box.actorKeys 单一数据源）
- A3: central-connection 三种类型的 ARROW_SYNTAX 映射错误（通过 messageType 直接表达，不新增 centralConnection 字段；B2 ARROW_SYNTAX 直接映射 `-->()`/`()<--`/`()<-->()`——P3-NEW-B 修复对齐 P0-2/P0-3 决策）

**结论**：B4 L1 + L2 设计完成，可进入 B5（集成验证闭环）设计

### B5 集成验证闭环 ✅（L1 层级）

**设计文档**：[fractal-design-20260701-sequence重新设计-B5-集成验证闭环.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260701-sequence重新设计-B5-集成验证闭环.md)

**核心决策**：
1. 三层验证：50+ round-trip + 20+ 官方示例对照 + 30+ 编辑操作测试
2. 手工挑选代表性示例 + 自构造 10+ 边界场景
3. 三层测试组织：单元 + 集成 + round-trip

**验证范围**：
- 第一层 round-trip：50+ 用例覆盖全部语法特性（8 种参与者、29 种箭头、Note 多参与者、Block midBranches、rect color、create/destroy、central-connection 三种、Box 单一数据源、autonumber、accTitle/accDescr、yaml metadata、复合场景）
- 第二层官方对照：20+ 用例对照 mermaid-develop 官方实现（AST 结构等价 + bounds 数值等价）
- 第三层编辑操作：30+ 用例验证 B4 新增/删除/拖拽/属性编辑后 CanvasState 完整性
- 边界场景：10+ 用例覆盖空图/单参与者/超长 label/深层嵌套/循环消息/central-connection 自环/Note over 全部/空 Box/空 Block/删除全部消息

**修改范围**：
- 17 个新增测试文件（round-trip/official-examples/editing/integration 四个目录）
- 覆盖 packages/serializer 和 packages/editor 两个包

**结论**：B5 L1 设计完成，无需 L2 划分（验证模块无架构决策）。**B1-B5 全部 L1 模块设计完成，可进入验证流程（子 Agent 独立验证）+ 标准设计文档集生成。**

## 设计完成总结

### L0-L1 全模块完成状态

| 模块 | 层级 | 状态 | 核心交付 |
|------|------|------|---------|
| L0 | 概念级 | ✅ | 4 个决策（全方案B），确定保留 Stage 7 架构 + bounds 动态布局 + 双模型协同 + 补全识别 |
| B1 | L1 | ✅ | js-yaml metadata、mapAstToCanvasState 完整性验证 |
| B2 | L1 | ✅ | mapCanvasStateToAst 纯函数、central-connection 序列化修复 |
| B3 | L1+L2 | ✅ | SequenceBounds 完整移植、Canvas measureText、7 层 bounds 驱动、central-connection 圆形节点、29 种 arrow markers |
| B4 | L1+L2 | ✅ | 5 件套编辑器补全、右键菜单、拖拽排序、删除副作用、单一数据源统一、通用面板清理 |
| B5 | L1 | ✅ | 三层验证（round-trip + 官方对照 + 编辑操作）、三层测试组织 |

### 修复的 P0 架构缺陷

| 编号 | 缺陷 | 修复模块 | 修复方式 |
|------|------|---------|---------|
| A1 | ParticipantEditor 写 participantType，序列化读 sequenceActorType | B4 | 统一到 sequenceActorType 单一字段，废弃 participantType |
| A2 | Box 归属双向数据源（box.actorKeys vs participant.sequenceBoxName） | B4 | 统一到 box.actorKeys 单一数据源，废弃 sequenceBoxName |
| A3 | central-connection 三种类型的 ARROW_SYNTAX 映射错误（全映射为 `--`，丢失 `()` 标记） | B4+B2 | central-connection 三种类型通过 messageType 直接表达，不新增 centralConnection 字段；B2 ARROW_SYNTAX 直接映射 `-->()`/`()<--`/`()<-->()`（P3-NEW-B 修复：对齐 P0-2/P0-3 决策） |

### 修复的 P1 问题

| 编号 | 问题 | 修复模块 |
|------|------|---------|
| B1 | 新增入口缺失（message/note/block/box 无 UI 新增） | B4 右键菜单 |
| B2 | 顺序调整能力为零 | B4 拖拽排序 |
| B3 | 删除副作用未处理 | B4 统一删除处理 |
| B4 | SequenceCanvas 旁路通用 PropertyPanel | B4 移除通用面板 sequence 分支 |
| B5 | InlineEditor 仅覆盖 participant/message | B4 扩展到 5 类元素 |
| B6 | ActivationBar / Lifeline 不可交互 | B4 拖拽系统接入 |
| B2 central-connection | 三种类型全映射为 '--' | B2 重构 serializeMessage |

### 下一步

1. **验证流程**：调用子 Agent 独立验证全部设计文档（B1-B5 + 总规划）
2. **标准设计文档集生成**：基于 L0-L1 设计生成 6 大类标准文档（需求/设计/测试/部署运维/项目管理/其他）
3. **最终批量验证**：子 Agent 批量验证全部标准文档
4. **进入实现阶段**：按 B1→B2→B3→B4→B5 顺序实现
