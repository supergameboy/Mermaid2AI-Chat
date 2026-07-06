# classDiagram 全量重构设计 — 总规划

## 任务信息

- **开始时间**: 2026-07-03 07:35 (Asia/Shanghai)
- **项目名称**: mermaid 反向编辑器 — M3 classDiagram 全量重构
- **设计目标**: 重新设计 classDiagram 图的代码序列化、画布渲染和画布编辑功能，实现标准形式识别、标准形式渲染、完整编辑功能
- **参考资源**:
  - 官方 mermaid 源码: `mermaid-develop/packages/mermaid/src/diagrams/class/`
  - 项目全量重构总规划: `docs/design/fractal-design-20260623-全量重构-总规划.md`（M3 即本设计）
  - SequenceCanvas 统一化样板: `docs/design/sequence-canvas-unification.md`
  - 范式 A 主设计: `docs/design/modular-recognizer-converter-assembler.md`

## 用户原始诉求

> 项目架构已经更新，需要重新设计 classDiagram 图的代码序列化、画布渲染和画布编辑功能。标准形式识别、标准形式渲染、完整编辑功能。注意参考 `mermaid-develop`。

## 探查结论（L0 输入）

### 当前实现现状

| 层级 | 完整度 | 说明 |
|------|--------|------|
| 序列化-解析层 | 完整 | jison + ClassDB + AST Mapper，覆盖全部官方语法（范式 B） |
| 序列化-序列化层 | 完整 | 7 种关系 + 基数 + 标签 + namespace + note + stereotype + 泛型 + 样式 |
| 编辑器-节点组件层 | 完整 | ClassBox/NoteNode/NamespaceNode 三种节点组件 |
| 编辑器-边组件层 | 完整 | ClassEdge(7种marker+基数+标签) + NoteEdge(虚线) |
| 编辑器-属性面板层 | **严重不完整** | 5 个专用编辑器是死代码，未接入 property-panel |
| 编辑器-节点库层 | **不完整** | 只能添加 class-box，无法添加 note/namespace |
| 编辑器-连线层 | **有 bug** | onConnect 不为 classDiagram 创建 class-relation 类型边 |

### 已识别的具体问题

| # | 问题 | 等级 | 位置 |
|---|------|------|------|
| 1 | 5 个专用 class 编辑器组件是死代码（class-editor/member-editor/relation-editor/note-editor/namespace-editor） | P1 | `packages/editor/src/components/class/*.tsx` |
| 2 | onConnect 对 classDiagram 无特殊处理，创建的边类型错误（generic 而非 class-relation） | P1 | `packages/editor/src/graph-canvas.tsx:462-503` |
| 3 | 节点库无法添加 note 和 namespace 节点 | P1 | `packages/editor/src/components/node-templates.ts:90` |
| 4 | property-panel 内联 MemberEditor 混淆属性类型与方法返回类型，不支持方法参数 | P1 | `packages/editor/src/components/property-panel.tsx:576-585` |
| 5 | 无 UI 编辑关系基数、关系标签、双端关系 | P1 | `packages/editor/src/components/property-panel.tsx:412-430` |
| 6 | 无 UI 编辑 stereotype、泛型、注解 | P1 | `packages/editor/src/components/property-panel.tsx:297-303` |
| 7 | ClassBoxComponent 不消费 node.data.style（固定背景色，忽略用户样式） | P2 | `packages/editor/src/nodes/class/class-box.tsx:106-122` |
| 8 | ClassNoteInfo.position 在 parser 中硬编码为 'top'，与 NoteEditor UI 4 位置选项不一致 | P2 | `packages/serializer/src/parser/class/class-parser.ts:201` |

### 架构范式现状

项目存在两套并存的架构范式：

| 维度 | 范式 A（新派，flowchart 独占） | 范式 B（sequence / class 共用） |
|------|---------------------|--------------------------|
| 实现位置 | `recognizer/` + `converter/flowchart/` + `assembler/` | `parser/sequence/` + `parser/class/` + `serializer/sequence/` + `serializer/class/` |
| 设计文档 | `modular-recognizer-converter-assembler.md` [已执行] | `fractal-design-20260621-...-模块M3-class.md` [未执行] |
| 解析器 | Recognizer（jison yy 适配器产出 RecognizedBlock 流） | DB（jison yy 适配器 mutate DB）+ AST Mapper |
| 序列化器 | Converter.serializeBlock 反向产出 Block + Assembler 栈式拼装 | 专用 Serializer（按子域分文件） |
| 数据流 | 双向对称（parse/serialize 共用 Block 类型） | 双向不对称（AST 与 CanvasState 双向映射） |
| 注册机制 | RecognizerRegistry / ConverterRegistry / Assembler 按 diagramType 路由 | parse-dispatcher.ts switch 分发 |

**关键文档原文证据**（modular-recognizer-converter-assembler.md 决策7）：

> 本次重构仅做 flowchart（最复杂、增量序列化器所在），其他 11 种 DiagramType **暂走老路径**。RecognizerRegistry/ConverterRegistry/Assembler **按 diagramType 路由预留接口**。

## L0 决策记录

| 序号 | 时间戳 | 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|------|--------|--------|-------|-------|-------|----------|----------|
| 1 | 07:42 | 架构范式选择 | 延续范式B补全编辑 | 套用范式A三层架构 | 范式A+增强 | 方案B | 与 flowchart 架构对齐，复用三层架构，消除长期技术债，符合 institution.md '禁止过渡期代码' 原则 |
| 2 | 07:42 | 数据模型策略 | 维持当前扩展字段 | GraphCanvasState+metadata子对象 | 拆出ClassCanvasState | 方案B | 维持 GraphCanvasState 复用 applyCanvasChange 管线，class 专用字段收敛到 metadata 子对象，字段分组清晰 |
| 3 | 07:42 | 画布渲染模式 | 复用GraphCanvas+现有组件 | GraphCanvas+重构组件对齐官方 | 自研ClassCanvas纯SVG | 方案B | 复用 GraphCanvas（React Flow），重构 class 节点/边组件对齐官方 mermaid classBox 渲染（分区结构/可见性/classifier/泛型/CSS变量暗色） |
| 4 | 07:42 | L1 模块划分 | 按层划分3模块 | 按功能划分5模块 | 按范式划分5模块 | 方案C | 对齐范式A架构，5模块职责单一：识别器/转换器/装配器/渲染器/编辑器 |

## L1 模块划分（已确认）

按范式 A 三层架构 + 渲染层 + 编辑层，划分 5 个 L1 模块（顺序执行）：

| 模块 | 名称 | 职责 | 主要文件 | 依赖 |
|------|------|------|---------|------|
| 模块1 | 识别器（Recognizer） | jison yy 适配器，产出 ClassRecognizedBlock[] 流（保留 sourceLine/rawText/indent） | `packages/serializer/src/recognizer/class-recognizer.ts` + 扩展 `recognizer/types.ts` | 无（底层） |
| 模块2 | 转换器（Converter） | Block ↔ MermaidNode/MermaidEdge/GraphMetadata 双向转换，按 blockType 分发到子转换器 | `packages/serializer/src/converter/class/*.ts` + `converter/class/index.ts` | 模块1（Block 类型） |
| 模块3 | 装配器（Assembler） | 基于 ContextStack 栈式拼装代码，管理 namespace 嵌套缩进 | `packages/serializer/src/assembler/class-assembler.ts` + 注册到 `assembler/index.ts` | 模块2（serialize 产出的 Block[]） |
| 模块4 | 渲染器（节点/边组件） | 重构 ClassBox/NoteNode/NamespaceNode/ClassEdge 对齐官方 classBox 渲染，复用 ShapeGeometry | `packages/editor/src/nodes/class/*.tsx` + `edges/class/*.tsx` | 模块2（数据模型字段） |
| 模块5 | 编辑器（property-panel 集成+节点库+onConnect） | 接入 5 个专用编辑器到 property-panel，扩展节点库模板，修复 onConnect 创建 class-relation 边 | `packages/editor/src/components/class/*.tsx` + `components/node-templates.ts` + `graph-canvas.tsx` onConnect 分支 | 模块4（节点/边组件类型） |

**执行顺序**：模块1 → 模块2 → 模块3 → 模块4 → 模块5（严格顺序，前模块是后模块的依赖）

**老路径删除计划**（模块3 完成后执行，对齐 flowchart Stage 6 模式）：
- 删除 `packages/serializer/src/parser/class/class-db.ts`
- 删除 `packages/serializer/src/parser/class/class-parser.ts`（功能由 class-recognizer + class-converter 接管）
- 删除 `packages/serializer/src/serializer/class/*.ts` 全部（功能由 class-converter + class-assembler 接管）
- 保留 `packages/serializer/src/parser/class/class-member.ts`（ClassMember 解析逻辑，被 class-converter 复用）
- 保留 `packages/serializer/src/parser/class/types.ts` 和 `constants.ts`（被 class-recognizer 和 class-converter 复用）
- 保留 `packages/serializer/src/parser/jison/class-parser.js`（jison 生成的解析器，被 class-recognizer 调用）

## 设计总览（L1 阶段已完成）

L1 阶段 5 个模块设计全部完成，每个模块含三套方案 + AskUserQuestion + 决策记录 + 文件清单 + 调用路径 + 接口签名 + L2 子功能划分 + 验证清单。

### L1 模块设计完成状态

| 模块 | 文档 | 状态 | 核心决策 |
|------|------|------|---------|
| 模块1（识别器） | `fractal-design-20260703-classDiagram重构-模块1-识别器.md` | [未执行] | 方案B：套用模式+class优化（class Block 携带 members[] 子数组），12 种 ClassBlockType（验证后修订 [一-1] 计数对齐） + ClassRecognizerCollector（22 个 yy 方法） |
| 模块2（转换器） | `fractal-design-20260703-classDiagram重构-模块2-转换器.md` | [未执行] | 方案B：套用模式+class 优化 + MermaidEdgeData 字段重构（删除旧字段+新增双端字段 relationType1/relationType2/cardinality1/cardinality2） |
| 模块3（装配器） | `fractal-design-20260703-classDiagram重构-模块3-装配器.md` | [未执行] | 方案B：抽通用 baseAssembler 复用（StackFrame 泛型化 scopeId + assembleBlocks 通用函数 + Class/Flowchart 复用） |
| 模块4（渲染器） | `fractal-design-20260703-classDiagram重构-模块4-渲染器.md` | [未执行] | 方案B：class-box 独立+note/namespace 接入 ShapeGeometry+CSS 变量 + ClassEdge marker 扩展为 10 个（5 种×Start/End） |
| 模块5（编辑器） | `fractal-design-20260703-classDiagram重构-模块5-编辑器.md` | [未执行] | 方案B：全部接入+节点编辑模式（5 个专用编辑器全部接入，NoteEditor/NamespaceEditor 重构为节点编辑模式，note 关联用画布连线表达） |

### L1 阶段关键决策汇总

| # | 决策点 | 用户选择 | 影响模块 |
|---|--------|---------|---------|
| 1 | 架构范式 | 套用范式A三层架构 | 全部 |
| 2 | 数据模型 | GraphCanvasState+metadata 子对象 | 全部 |
| 3 | 画布渲染模式 | GraphCanvas+重构组件对齐官方 | 模块4 |
| 4 | L1 模块划分 | 按范式划分5模块 | 全部 |
| 5 | member/annotation 表达 | class Block 携带 members[] 子数组 | 模块1 |
| 6 | Converter 整体方案 | 套用模式+class 优化 | 模块2 |
| 7 | MermaidEdgeData 字段重构 | 删除旧字段+新增双端字段 | 模块2+4+5 |
| 8 | Assembler 整体方案 | 抽通用 baseAssembler 复用 | 模块3 |
| 9 | 渲染器整体方案 | class-box 独立+note/namespace 接入 ShapeGeometry+CSS 变量 | 模块4 |
| 10 | ClassEdge marker 策略 | 扩展为 10 个 marker（5 种×Start/End） | 模块4 |
| 11 | property-panel 编辑架构 | 全部接入+节点编辑模式 | 模块5 |
| 12 | note 关联表达方式 | 画布连线表达（对齐模块4 NoteEdgeComponent） | 模块5 |

### 数据流总览（parse 方向）

```
classDiagram 代码字符串
  ↓ preprocessCode（复用 detector/preprocessor.ts）
  ↓ classJisonParser.parse（yy=ClassRecognizerCollector）【模块1】
  ↓ ClassRecognizedBlock[]（12 种 BlockType，验证后修订 [一-1] 计数对齐）
  ↓ ClassConverterRegistry.parse（12 个子 Converter 分发，验证后修订 [一-1] 计数对齐）【模块2】
  ↓ GraphCanvasState（nodes/edges/metadata）
  ↓ GraphCanvas 渲染（ClassBox/NoteNode/NamespaceNode/ClassEdge 组件）【模块4】
  ↓ 用户视觉感知
  ↓ 用户编辑（property-panel 5 个专用编辑器）【模块5】
```

### 数据流总览（serialize 方向）

```
GraphCanvasState（nodes/edges/metadata）
  ↓ ClassConverterRegistry.serialize（7 步扫描产出 Block[]）【模块2】
  ↓ ClassRecognizedBlock[]（双向对称，与 parse 共用 Block 类型）
  ↓ assembleBlocks（通用 baseAssembler，ContextStack 栈式拼装）【模块3】
  ↓ classDiagram 代码字符串
  ↓ 更新代码编辑器
```

### 老路径删除计划（模块3 完成后执行）

- 删除 `packages/serializer/src/parser/class/class-db.ts`
- 删除 `packages/serializer/src/parser/class/class-parser.ts`
- 删除 `packages/serializer/src/serializer/class/*.ts` 全部（7 个文件）
- 保留 `packages/serializer/src/parser/class/class-member.ts`（ClassMember 解析逻辑，被 class-converter 复用）
- 保留 `packages/serializer/src/parser/class/types.ts` 和 `constants.ts`
- 保留 `packages/serializer/src/parser/jison/class-parser.js`

### L2 子功能划分汇总（跨模块）

| 模块 | L2 子功能数 | P0 优先级 | P1 优先级 |
|------|-----------|----------|----------|
| 模块1（识别器） | 待 L2 细化 | - | - |
| 模块2（转换器） | 11 项 | L2-1~L2-10 | L2-11（双端同步） |
| 模块3（装配器） | 7 项 | L2-1~L2-6 | L2-7（老路径删除） |
| 模块4（渲染器） | 9 项 | L2-1~L2-8 | L2-9（双端同步） |
| 模块5（编辑器） | 11 项 | L2-1~L2-10 | L2-11（双端同步） |

### 下一步

L1 阶段已完成，待用户决策：
- 选项A：继续 L2-L4 递归细化（中观/微观/原子级）
- 选项B：直接进入验证流程（子 Agent 独立验证设计文档）
- 选项C：生成标准设计文档集（6 大类文档）

## 参考资源

- 官方 mermaid 源码: `mermaid-develop/packages/mermaid/src/diagrams/class/`
- 官方渲染器: `mermaid-develop/packages/mermaid/src/rendering-util/rendering-elements/shapes/classBox.ts`
- 官方 marker: `mermaid-develop/packages/mermaid/src/rendering-util/rendering-elements/markers.js`
- 项目范式 A 主设计: `docs/design/modular-recognizer-converter-assembler.md`
- 项目 applyCanvasChange 管线: `docs/design/unify-code-change-with-pipeline.md`
- 项目画布重计算管道: `docs/design/canvas-recompute-pipeline.md`
- 项目形状几何统一: `docs/design/shape-geometry-unification.md`
- 项目节点库: `docs/design/reusable-node-library.md`
- 项目 rawCode 持久化: `docs/design/mermaid-parser-serializer-refactor.md`
- SequenceCanvas 统一化样板: `docs/design/sequence-canvas-unification.md`
