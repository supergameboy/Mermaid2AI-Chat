# B5 集成验证闭环 设计文档

## 状态
[已执行]

## 背景

B1（标准形式识别闭环）、B2（双模型协同与代码序列化闭环）、B3（画布渲染重设计闭环）、B4（完整编辑功能闭环）已完成识别、序列化、渲染、编辑四层的设计。B5 是 sequence 重设计的第五个也是最后一个 L1 模块，目标是**通过系统化的测试验证 B1-B4 设计的正确性与完整性**，确保 sequence 画布达成"画布↔代码"双向编辑的完整闭环。

B5 依赖 B1-B4 全部完成，是整个 sequence 重设计的验收关卡。

## 现状分析

### 现有测试覆盖

需探索 `packages/serializer/test/sequence/` 和 `packages/editor/test/sequence/` 的现有测试，了解：
- 已有的 round-trip 测试覆盖范围
- 已有的解析/序列化单元测试
- 已有的画布渲染测试
- 缺失的测试场景

### B1-B4 设计引入的新功能（需验证）

| 模块 | 新功能 | 验证点 |
|------|--------|--------|
| B1 | js-yaml metadata 解析 | yaml 格式 metadata 正确解析 |
| B1 | mapAstToCanvasState 完整性 | 60+ LINETYPE 全覆盖 |
| B2 | mapCanvasStateToAst 纯函数 | CanvasState → AST 逆向映射正确 |
| B2 | central-connection 序列化修复 | 三种 central-connection round-trip |
| B3 | SequenceBounds 动态布局 | bounds 计算对齐官方 |
| B3 | Canvas measureText | 文本宽度测量准确 |
| B3 | central-connection 圆形节点渲染 | 渲染对齐官方 |
| B3 | 29 种 arrow markers | 全部箭头类型渲染 |
| B4 | 8 种参与者类型 | 全部类型 round-trip |
| B4 | Note 多参与者 | `Note over A,B` round-trip |
| B4 | Block midBranches | `alt...else...end` round-trip |
| B4 | rect color | `rect rgb(...)` round-trip |
| B4 | create/destroy | `create participant` round-trip |
| B4 | Box 单一数据源 | box.actorKeys 双向同步 |
| B4 | 右键菜单新增 5 类元素 | 新增后 CanvasState 正确 |
| B4 | 拖拽排序 | 重排后 sequence/notes/blocks 同步 |
| B4 | 删除副作用 | 删除后数据完整性 |

## 设计决策点

### 决策1：验证范围与策略

**问题**：B5 应覆盖多大范围的验证？

#### 方案A：聚焦 round-trip 等价测试（保守稳健）
- **设计理念**：仅验证"代码 → CanvasState → 代码"的 round-trip 等价性，确保双向编辑闭环
- **验证内容**：30+ 代表性 Mermaid sequence 代码 round-trip 测试
- **优势**：聚焦核心闭环、实现简单、快速达成基础验收
- **劣势**：不验证渲染视觉效果、不验证编辑操作交互、不验证跨端同步
- **适用场景**：时间紧迫、优先核心闭环验收

#### 方案B：round-trip + 官方示例对照 + 编辑操作测试（推荐）
- **设计理念**：三层验证——round-trip 等价 + 官方 mermaid-develop 示例对照 + B4 编辑操作（新增/删除/拖拽）后 round-trip
- **验证内容**：
  - 50+ round-trip 测试用例（含全部 B1-B4 新功能）
  - 20+ 官方 mermaid-develop sequence 示例对照（解析结果对比）
  - 30+ 编辑操作测试（新增/删除/拖拽/属性编辑后 round-trip）
- **优势**：覆盖全面、对照官方确保标准形式、编辑操作验证 B4 完整性
- **劣势**：测试用例数量多、需维护官方示例对照集
- **适用场景**：追求完整验收、对照官方标准形式

#### 方案C：完整 E2E + 性能测试 + 跨端同步测试（激进）
- **设计理念**：在方案B 基础上增加 E2E 测试（Playwright 画布交互）+ 性能测试（大图渲染性能）+ 跨端同步测试（web-editor ↔ vscode-extension）
- **验证内容**：
  - 方案B 全部内容
  - 10+ E2E 测试（Playwright 模拟右键/拖拽/编辑）
  - 性能测试（100+ 参与者/消息渲染性能）
  - 跨端同步测试（WebSocket 消息一致性）
- **优势**：最全面验证、覆盖交互与性能
- **劣势**：实现成本高、E2E 维护难、跨端测试需双端环境、与 B5 单模块范围不匹配
- **适用场景**：长期演进、追求极致质量

### 决策2：官方示例数据源

**问题**：从哪里获取对照用的官方示例？

#### 方案A：从 mermaid-develop 提取示例（保守稳健）
- **设计理念**：从 `mermaid-develop/packages/mermaid/src/__tests__/` 提取 sequence 相关测试代码作为对照集
- **优势**：官方权威、覆盖全面、自动同步官方更新
- **劣势**：需筛选 sequence 相关、部分测试代码可能依赖测试框架特定 API
- **适用场景**：追求官方权威性

#### 方案B：手工挑选代表性示例 + 自构造边界场景（推荐）
- **设计理念**：从 mermaid 官方文档手工挑选 20+ 代表性示例（覆盖全部语法特性）+ 自构造 10+ 边界场景（空图、单参与者、超长 label、深层嵌套块等）
- **优势**：可控性高、覆盖精准、边界场景针对性强
- **劣势**：人工挑选可能遗漏、需维护示例集
- **适用场景**：追求精准覆盖与边界场景验证

#### 方案C：全量 mermaid 官方文档示例（激进）
- **设计理念**：爬取 mermaid 官方文档 sequence 章节全部示例（100+）
- **优势**：覆盖最全
- **劣势**：数量庞大、维护成本高、部分示例可能重复或过时
- **适用场景**：追求绝对覆盖

### 决策3：测试层次组织

**问题**：测试如何分层组织？

#### 方案A：仅单元测试（保守稳健）
- **设计理念**：所有验证以单元测试形式组织（vitest），按模块分组（B1/B2/B3/B4 各一组）
- **优势**：实现简单、运行快速、与现有测试体系一致
- **劣势**：不验证模块间集成、不验证端到端流程
- **适用场景**：优先快速验收

#### 方案B：单元 + 集成 + round-trip 三层（推荐）
- **设计理念**：
  - **单元测试**：验证 B1-B4 各模块内部函数（parser/serializer/bounds/editor 各组件）
  - **集成测试**：验证模块间协作（parser → CanvasState → serializer、CanvasState → AST → bounds → layout）
  - **round-trip 测试**：端到端验证"代码 → CanvasState → 代码"等价性
- **优势**：层次清晰、覆盖全面、问题定位精准
- **劣势**：测试代码量大、需设计三层测试边界
- **适用场景**：追求测试体系完整性

#### 方案C：单元 + 集成 + E2E + 视觉回归测试（激进）
- **设计理念**：在方案B 基础上增加 E2E（Playwright）+ 视觉回归（截图对比）
- **优势**：覆盖交互与视觉
- **劣势**：E2E 与视觉回归维护成本高、与 B5 范围不匹配
- **适用场景**：长期演进、追求极致质量

## 决策记录

| 序号 | 时间戳 | 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|------|--------|--------|-------|-------|-------|----------|----------|
| 1 | 05:55 | 验证范围与策略 | 仅 round-trip 等价 | 三层验证 | +E2E+性能+跨端 | **方案B** | 覆盖全面、对照官方确保标准形式、验证 B4 完整性 |
| 2 | 05:55 | 官方示例数据源 | mermaid-develop 提取 | 手工挑选+边界 | 全量官方文档 | **方案B** | 可控性高、覆盖精准、边界场景针对性强 |
| 3 | 05:55 | 测试层次组织 | 仅单元测试 | 三层测试 | +E2E+视觉回归 | **方案B** | 层次清晰、覆盖全面、问题定位精准 |

## 验证内容设计

### 第一层：round-trip 等价测试（50+ 用例）

**目标**：验证"代码 → CanvasState → 代码"的等价性，确保双向编辑闭环。

**用例分类**：

| 分类 | 用例数 | 覆盖点 |
|------|--------|--------|
| 基础参与者 | 5 | 8 种类型（actor/participant/boundary/collections/control/database/entity/queue）、alias、无 alias |
| 基础消息 | 8 | 29 种箭头类型全覆盖（含 central-connection 三种）、activate/deactivate、create/destroy |
| Note | 5 | left of/right of/over、over 多参与者（Note over A,B）、messageIndex 不同位置 |
| Block | 8 | alt/opt/loop/par/par-over/critical/break/rect 全覆盖、midBranches（else/and/option）、rect color、嵌套块 |
| Box | 4 | 单 Box/多 Box、color（rgba 格式）、wrap、actorKeys 多参与者 |
| Autonumber | 3 | 启用/禁用/带起始值 |
| Accessibility | 2 | accTitle/accDescr |
| yaml metadata | 3 | links/properties/details |
| 复合场景 | 12 | 上述特性的组合（如 Box 内含 Block 含 Note 含 central-connection） |

**等价标准**：
- 解析后再序列化，输出代码与输入代码**语义等价**（允许空白/缩进差异）
- 关键字段（参与者类型、箭头类型、Note 位置、Block 范围、Box 归属）100% 保留

### 第二层：官方示例对照测试（20+ 用例）

**目标**：对照 mermaid-develop 官方实现，确保标准形式识别与渲染对齐。

**用例来源**：从 mermaid 官方文档 sequence 章节手工挑选代表性示例。

**用例分类**：

| 分类 | 用例数 | 对照点 |
|------|--------|--------|
| 基础语法 | 5 | 官方入门示例、参与者定义、消息箭头 |
| Note 语法 | 3 | 官方 Note 示例（left/right/over） |
| Block 语法 | 4 | 官方 alt/loop/par/critical 示例 |
| 高级特性 | 4 | 官方 central-connection、bidirectional、activate/deactivate、autonumber |
| 复杂场景 | 4 | 官方综合示例（含 Box + 嵌套 Block + Note） |

**对照标准**：
- 解析结果与官方 SequenceDB.getData() 输出的 AST **结构等价**（actors/messages/notes/boxes 字段一致）
- B3 的 bounds 计算结果与官方 SequenceBounds 输出的 bounds **数值等价**（允许浮点误差 0.01）
  * bounds.data（startx/stopx/starty/stopy）数值等价——不受 mirrorActors 影响
  * canvasHeight 数值等价——P1-4 修复后 B3 使用 mirrorActors=true（对齐官方默认值），height 公式一致：`height = boxHeight + 2*diagramMarginY - boxMargin + bottomMarginAdj`
  * 验证配置：本项目 SEQUENCE_LAYOUT_CONFIG 与官方默认 config.schema.yaml 完全一致（含 mirrorActors=true, bottomMarginAdj=1）

### 第三层：编辑操作测试（30+ 用例）

**目标**：验证 B4 编辑功能（新增/删除/拖拽/属性编辑）后 CanvasState 完整性。

**用例分类**：

| 分类 | 用例数 | 操作 | 验证点 |
|------|--------|------|--------|
| 新增元素 | 8 | 右键新增 participant/message/note/block/box | 新增后 CanvasState 字段完整、round-trip 等价 |
| 删除元素 | 8 | 删除 participant/message/note/block/box | 副作用清理正确（box.actorKeys/sequence/notes.messageIndex/blocks.start-endMessage）、round-trip 等价 |
| 拖拽排序 | 6 | 拖拽 participant/message/note、block resize、participant 进出 box | 重排后 sequence/notes/blocks 索引同步、round-trip 等价 |
| 属性编辑 | 8 | 5 件套编辑器各字段编辑 | 单一数据源同步正确（box.actorKeys/sequenceActorType）、round-trip 等价 |

**验证标准**：
- 每次编辑操作后，CanvasState 字段完整、无悬挂引用
- 每次编辑操作后，round-trip 等价（代码 → CanvasState → 代码 语义不变）

## 边界场景测试（10+ 用例）

| 场景 | 输入 | 期望行为 |
|------|------|---------|
| 空图 | `sequenceDiagram` | CanvasState 空节点/边/metadata，渲染空白画布 |
| 单参与者无消息 | `sequenceDiagram\nparticipant A` | 正常渲染单参与者 |
| 超长 label | label 200+ 字符 | B3 bounds 自适应宽度，不截断 |
| 深层嵌套块 | 5 层嵌套 alt/loop | 正确解析嵌套关系，渲染缩进 |
| 循环消息 | A→B→A→B→A（5 次） | 正确渲染消息序号、autonumber |
| central-connection 自环 | `A -->() A` | 解析正常（messageType='central-connection'，source=target='A'）；序列化 round-trip 等价（输出 `A -->() A`）；bounds 计算 fromCenter===toCenter 导致宽度=0（边界值合法）；渲染时圆形节点（r=5）与 actor A 中心点重叠（视觉边界场景，对齐官方 sequenceRenderer.ts:309-372 drawCircle 在 toCenter 位置的行为）。**预期行为**：解析/序列化/bounds 三层 round-trip 等价，渲染层圆形与 actor 重叠（视觉上可接受，不抛错） |
| Note over 全部参与者 | `Note over A,B,C: text` | Note 横跨全部参与者 |
| Box 空参与者 | `box rgb(255,0,0) Empty\nend` | 渲染空 Box |
| Block 空范围 | `alt A\nend`（无消息） | 渲染空块或拒绝 |
| 删除全部消息 | 删除最后一条消息 | CanvasState 仍合法，渲染空白时间轴 |

## 测试层次组织

### 单元测试层

**位置**：`packages/serializer/test/sequence/unit/` 和 `packages/editor/test/sequence/unit/`

**覆盖**：
- B1: yaml metadata 解析、mapAstToCanvasState 各 LINETYPE 映射
- B2: mapCanvasStateToAst 逆向映射、serializeMessage central-connection
- B3: SequenceBounds 各方法、measureTextWidth、calculateLayout
- B4: 5 件套编辑器组件渲染、单一数据源同步逻辑、删除副作用函数

### 集成测试层

**位置**：`packages/serializer/test/sequence/integration/` 和 `packages/editor/test/sequence/integration/`

**覆盖**：
- B1+B2: parser → CanvasState → serializer 集成（serializer 包内闭环，不涉及 editor）
- B2+B3: CanvasState → mapCanvasStateToAst → SequenceBounds → calculateLayout 集成（**位于 editor 包**，因 editor 可引用 serializer，反向违反模块边界）
- B3+B4: layout → 行组件渲染 → 编辑器交互集成（editor 包内）
- B4 内部: 右键菜单 → 新增处理 → CanvasState 更新 → 序列化集成（editor 包内）

### round-trip 测试层

**位置**：`packages/serializer/test/sequence/round-trip/`

**覆盖**：
- 50+ round-trip 用例（第一层）
- 20+ 官方示例对照（第二层）
- 30+ 编辑操作后 round-trip（第三层）
- 10+ 边界场景

## 文件清单

| 文件路径 | 操作 | 职责 |
|---------|------|------|
| `packages/serializer/test/sequence/round-trip/basic.test.ts` | 新增 | 基础参与者/消息/Note/Block/Box round-trip |
| `packages/serializer/test/sequence/round-trip/central-connection.test.ts` | 新增 | central-connection 三种类型 round-trip |
| `packages/serializer/test/sequence/round-trip/edge-cases.test.ts` | 新增 | 10+ 边界场景 |
| `packages/serializer/test/sequence/round-trip/composite.test.ts` | 新增 | 复合场景 round-trip |
| `packages/serializer/test/sequence/official-examples/` | 新增 | 20+ 官方示例对照测试目录 |
| `packages/serializer/test/sequence/official-examples/basic-syntax.test.ts` | 新增 | 官方基础语法对照 |
| `packages/serializer/test/sequence/official-examples/note-syntax.test.ts` | 新增 | 官方 Note 语法对照 |
| `packages/serializer/test/sequence/official-examples/block-syntax.test.ts` | 新增 | 官方 Block 语法对照 |
| `packages/serializer/test/sequence/official-examples/advanced.test.ts` | 新增 | 官方高级特性对照 |
| `packages/serializer/test/sequence/official-examples/complex.test.ts` | 新增 | 官方复杂场景对照 |
| `packages/editor/test/sequence/editing/add-elements.test.ts` | 新增 | 新增元素测试 |
| `packages/editor/test/sequence/editing/delete-elements.test.ts` | 新增 | 删除元素+副作用测试 |
| `packages/editor/test/sequence/editing/drag-reorder.test.ts` | 新增 | 拖拽排序测试 |
| `packages/editor/test/sequence/editing/property-edit.test.ts` | 新增 | 属性编辑+单一数据源测试 |
| `packages/serializer/test/sequence/integration/parser-serializer.test.ts` | 新增 | B1+B2 集成（serializer 包内闭环） |
| `packages/editor/test/sequence/integration/canvas-ast-bounds.test.ts` | 新增 | B2+B3 跨包集成（serializer→editor，遵守模块边界：editor 可引用 serializer，反向禁止） |
| `packages/editor/test/sequence/integration/layout-render-edit.test.ts` | 新增 | B3+B4 集成（editor 包内） |

## 数据流转设计

### 测试执行流程

```
CI/CD 或本地执行 pnpm test
        ↓
单元测试层（vitest）
        ↓
集成测试层（vitest）
        ↓
round-trip 测试层（vitest）
        ↓
官方示例对照测试层（vitest）
        ↓
编辑操作测试层（vitest + 测试工具）
        ↓
边界场景测试层（vitest）
        ↓
测试报告生成（覆盖率 + 通过率）
```

### round-trip 等价验证流程

```
输入: mermaidCode (string)
        ↓
parseMermaid(mermaidCode) → canvasState
        ↓
serializeMermaid(canvasState) → outputCode
        ↓
normalizeWhitespace(inputCode) vs normalizeWhitespace(outputCode)
        ↓
语义等价比较（parseMermaid 再对比 AST 结构）
        ↓
通过/失败
```

### 官方示例对照验证流程

```
输入: officialMermaidCode (string)
        ↓
本项目 parseMermaid(officialMermaidCode) → myCanvasState
        ↓
官方 SequenceDB.parse(officialMermaidCode) → officialAst
        ↓
对比 myCanvasState 与 officialAst 结构等价
        ↓
本项目 mapCanvasStateToAst + SequenceBounds → myBounds
        ↓
官方 SequenceBounds → officialBounds
        ↓
对比 myBounds 与 officialBounds 数值等价（误差 0.01）
  - bounds.data（startx/stopx/starty/stopy）数值等价
  - canvasHeight 数值等价（P1-4 修复后 mirrorActors=true，height 公式一致）
        ↓
通过/失败
```

## L2 划分判断

B5 是验证模块，主要工作是编写测试用例，不涉及架构决策。L1 设计已明确：
- 三层验证范围（决策1）
- 手工挑选示例+边界场景（决策2）
- 三层测试组织（决策3）

L2 细化无额外架构决策需求，**B5 无需 L2 划分**，直接进入实现阶段。

## 评审检查点

- [ ] 验证范围覆盖 B1-B4 全部新功能
- [ ] round-trip 用例覆盖全部语法特性（50+）
- [ ] 官方示例对照覆盖代表性场景（20+）
- [ ] 编辑操作测试覆盖 B4 全部交互（30+）
- [ ] 边界场景覆盖异常输入（10+）
- [ ] 测试层次清晰（单元/集成/round-trip）
- [ ] 测试文件组织合理（按层次+分类）
- [ ] 等价标准明确（语义等价/结构等价/数值等价）

## 评审记录

### v1 评审（2026-07-01 05:55）

**评审结论**：通过

**评审要点**：
1. 决策1-3 已由用户确认，全部选择方案B（平衡优化）
2. 三层验证覆盖 B1-B4 全部新功能，无遗漏
3. round-trip 用例 50+ 覆盖全部语法特性（含 central-connection、Note 多参与者、Block midBranches 等）
4. 官方示例对照 20+ 确保 standard form 对齐
5. 编辑操作测试 30+ 覆盖 B4 全部交互（新增/删除/拖拽/属性编辑）
6. 边界场景 10+ 覆盖异常输入
7. 测试层次清晰：单元（模块内部）+ 集成（模块间）+ round-trip（端到端）
8. B5 无需 L2 划分（验证模块无架构决策），直接进入实现

**修订历史**：
- v1（05:55）：L1 设计完成，三层验证范围 + 测试组织确定
- v2（P1-4/P2-NEW-5 修复）：bounds 等价验证标准更新——mirrorActors=true 对齐官方默认值，canvasHeight 公式一致；central-connection 自环边界场景语法从错误的 `A ()-->>() A` 修正为 `A -->() A`（对齐 ARROW_SYNTAX 映射）
- v3（P2 修复，验证子 Agent 反馈）：
  - 测试文件路径与 vitest 配置对齐：`packages/editor/src/sequence/__tests__/` → `packages/editor/test/sequence/`（与 editor vitest.config.ts:16 `include: ['test/**/*.test.{ts,tsx}']` 一致）
  - 跨包集成测试 `canvas-ast-bounds.test.ts` 从 `packages/serializer/test/sequence/integration/` 移至 `packages/editor/test/sequence/integration/`（遵守模块边界：editor 可引用 serializer，反向违反 code-standards.md 第7章）
  - central-connection 自环边界场景预期行为补全：三层 round-trip 等价 + 渲染层圆形与 actor 重叠（视觉边界场景，不抛错）
- v4（落地验证 2026-07-26）：状态从 `[未执行]` → `[已执行]`，全部 17 个测试文件落地，637/637 测试通过，四端 typecheck 通过，子 Agent 图论分析独立验证通过

---

## 落地验证记录

**验证时间**：2026-07-26 05:39
**验证人**：assistant + 独立子 Agent（图论分析验证）
**验证结论**：✅ 通过，状态标记为 `[已执行]`

### 一、实现效果落地情况（期望效果全部实现）

| 期望效果 | 落地状态 | 证据 |
|---------|---------|------|
| round-trip 等价测试 50+ 用例 | ✅ 已落地（实际 84+ 用例） | basic 50+ + central-connection 10+ + edge-cases 12 + composite 12 |
| 官方示例对照测试 20+ 用例 | ✅ 已落地（实际 20 用例） | basic-syntax 5 + note-syntax 3 + block-syntax 4 + advanced 4 + complex 4 |
| 编辑操作测试 30+ 用例 | ✅ 已落地（实际 54+ 用例） | add-elements 8 + delete-elements 20 + drag-reorder 15 + property-edit 11 |
| 边界场景测试 10+ 用例 | ✅ 已落地（实际 12 用例） | edge-cases.test.ts |
| 三层测试组织（单元/集成/round-trip） | ✅ 已落地 | 文件结构符合设计第 244-264 行 |
| B1+B2 集成（serializer 包内闭环） | ✅ 已落地 | parser-serializer.test.ts 13 用例 |
| B2+B3 跨包集成（editor 包内） | ✅ 已落地 | canvas-ast-bounds.test.ts 13 用例 |
| B3+B4 集成（editor 包内） | ✅ 已落地 | layout-render-edit.test.ts 13 用例 |
| 单元测试层（B1-B4 模块内部） | ✅ 已落地 | serializer 5 个旧文件 + editor 14 个旧文件 + B5 新增 4 个 editing 测试 |
| official-examples 对照（5 个文件） | ✅ 已落地 | basic-syntax/note-syntax/block-syntax/advanced/complex 各 1 文件 |

### 二、文件清单落地情况（17/17 全部落地）

| 文件路径 | 操作 | 落地状态 |
|---------|------|---------|
| `packages/serializer/test/sequence/round-trip/basic.test.ts` | 新增 | ✅ 已落地 |
| `packages/serializer/test/sequence/round-trip/central-connection.test.ts` | 新增 | ✅ 已落地 |
| `packages/serializer/test/sequence/round-trip/edge-cases.test.ts` | 新增 | ✅ 已落地 |
| `packages/serializer/test/sequence/round-trip/composite.test.ts` | 新增 | ✅ 已落地 |
| `packages/serializer/test/sequence/official-examples/basic-syntax.test.ts` | 新增 | ✅ 已落地 |
| `packages/serializer/test/sequence/official-examples/note-syntax.test.ts` | 新增 | ✅ 已落地 |
| `packages/serializer/test/sequence/official-examples/block-syntax.test.ts` | 新增 | ✅ 已落地 |
| `packages/serializer/test/sequence/official-examples/advanced.test.ts` | 新增 | ✅ 已落地 |
| `packages/serializer/test/sequence/official-examples/complex.test.ts` | 新增 | ✅ 已落地 |
| `packages/serializer/test/sequence/integration/parser-serializer.test.ts` | 新增 | ✅ 已落地 |
| `packages/editor/test/sequence/editing/add-elements.test.ts` | 新增 | ✅ 已落地 |
| `packages/editor/test/sequence/editing/delete-elements.test.ts` | 新增 | ✅ 已落地 |
| `packages/editor/test/sequence/editing/drag-reorder.test.ts` | 新增 | ✅ 已落地 |
| `packages/editor/test/sequence/editing/property-edit.test.ts` | 新增 | ✅ 已落地 |
| `packages/editor/test/sequence/integration/canvas-ast-bounds.test.ts` | 新增 | ✅ 已落地 |
| `packages/editor/test/sequence/integration/layout-render-edit.test.ts` | 新增 | ✅ 已落地 |

### 三、调用路径落地情况（数据流连通）

| 数据流路径 | 落地状态 | 验证文件 |
|-----------|---------|---------|
| B1: code → parseSequence → CanvasState | ✅ 已连通 | parser-serializer.test.ts + canvas-ast-bounds.test.ts |
| B2: CanvasState → mapCanvasStateToAst → code | ✅ 已连通 | parser-serializer.test.ts + canvas-ast-bounds.test.ts |
| B3: AST → calculateLayout → LayoutResult | ✅ 已连通 | canvas-ast-bounds.test.ts + layout-render-edit.test.ts |
| B4: 编辑操作 → CanvasState 更新 → 代码 | ✅ 已连通 | editing/*.test.ts + layout-render-edit.test.ts |
| round-trip: code → CanvasState → code 等价 | ✅ 已连通 | round-trip/*.test.ts |

### 四、模块边界落地情况

| 边界规则 | 落地状态 | 证据 |
|---------|---------|------|
| serializer 测试不引用 editor/server/vscode-extension/web-editor | ✅ 符合 | serializer 测试仅引用包内 src 相对路径 |
| editor 测试不反向引用 server/vscode-extension/web-editor | ✅ 符合 | editor 测试仅引用 `@/`（包内）+ `@mermaid2aichat/serializer` |
| 跨包集成测试 `canvas-ast-bounds.test.ts` 在 editor 包（非 serializer） | ✅ 符合 | 实际位置 `packages/editor/test/sequence/integration/` |

### 五、单一数据源落地情况

| 单一数据源规则 | 落地状态 | 证据 |
|--------------|---------|------|
| 测试代码不重定义生产类型 | ✅ 符合 | 测试仅 import 类型，无 `type/interface` 重定义 |
| 测试代码通过公共 API 访问 | ✅ 符合 | editor 测试通过 `@mermaid2aichat/serializer` 公共 API |
| 类型定义在 `packages/serializer/src/types.ts` | ✅ 符合 | 所有 SequenceXxx 类型集中定义 |

### 六、图论分析验证结果（独立子 Agent）

| 验证维度 | 结果 |
|---------|------|
| 文件清单落地核对（17 项） | ✅ 17/17 全部落地 |
| 测试层次数据流验证 | ✅ 单元/集成/round-trip + 官方对照全部覆盖 |
| 模块边界验证 | ✅ 无反向引用 |
| 单一数据源验证 | ✅ 无重定义、无绕过 |
| 数据流连通性验证 | ✅ B1-B4 全覆盖，无断裂 |
| 关键检查项 | ✅ `SequenceBlockType` 类型注解正确，`bounds.y` 字段访问正确 |

### 七、修复历史

| 问题级别 | 位置 | 描述 | 修复 |
|---------|------|------|------|
| P2 | `layout-render-edit.test.ts:59,183` | `MessageLayoutItem.startY/endY` 字段不存在，实际为 `bounds: LayoutRect` | 改为 `bounds.y` + `bounds.height` |
| P2 | `delete-elements.test.ts:83` | `makeBlock` type 参数注解为字面量 `'alt'`，无法接受其他块类型 | 改为 `SequenceBlockType` |
| P2 | `canvas-ast-bounds.test.ts:119,120` | 使用 `!` 非空断言访问 `bounds.startx/stopx/starty/stopy` | 改为类型守卫 |
| P2 | `layout-render-edit.test.ts:173,190` | 使用 `!` 非空断言访问数组相邻元素 | 改为类型守卫 + 局部变量 |

### 八、测试运行结果

| 测试套件 | 通过/总数 | 状态 |
|---------|----------|------|
| serializer sequence 测试 | 235/235 | ✅ 通过 |
| editor sequence 测试 | 402/402 | ✅ 通过 |
| **合计** | **637/637** | ✅ **全部通过** |

### 九、TypeScript 类型检查结果

| 包 | 状态 |
|---|------|
| @mermaid2aichat/serializer | ✅ typecheck 通过 |
| @mermaid2aichat/editor | ✅ typecheck 通过 |
| @mermaid2aichat/web-editor | ✅ typecheck 通过 |
| @mermaid2aichat/vscode-extension | ✅ typecheck 通过 |

### 十、最终结论

B5 设计文档全部落地：
- 17 个测试文件全部创建并落地
- 三层测试组织（单元/集成/round-trip）+ 官方示例对照全部实现
- 4 类验证内容（round-trip/官方对照/编辑操作/边界场景）全部覆盖
- 实际用例数（170+）超出设计要求（110+）
- 模块边界、单一数据源、数据流连通性全部符合规范
- 子 Agent 独立图论分析验证通过
- 637/637 测试通过，四端 typecheck 通过

**B5（集成验证闭环）已完整落地，sequence 重设计 B1-B5 全部 L1 模块完成。**

**完成标志**：B5 L1 设计完成，B1-B5 全部 L1 模块设计完成，可进入验证流程（子 Agent 独立验证）+ 标准设计文档集生成。
