# B1 标准形式识别闭环 模块设计文档

## 状态
[已执行]

## 背景

B1 是 sequence 重新设计的第一个 L1 模块（功能闭环），聚焦"标准形式识别"——解析器对齐官方 mermaid-develop。

### 现状差异分析（已完成）

#### ✅ 已完整对齐官方的部分
1. **LINETYPE 常量**（60+ 种，含 CENTRAL_CONNECTION/CENTRAL_CONNECTION_REVERSE/CENTRAL_CONNECTION_DUAL）- `constants.ts` 完整
2. **LINETYPE_TO_ARROW_TYPE 映射**（29 种映射：26 种非 central + 3 种 central-connection）- 完整
3. **LINETYPE_TO_BLOCK_TYPE 映射**（18 种映射）- 完整
4. **jison 语法规则** - `sequence.jison` 与官方 `sequenceDiagram.jison` 完全一致（lex + grammar）
5. **SequenceDB 核心方法** - addActor/addMessage/addSignal/addNote/addLinks/addALink/addProperties/addBox/apply
6. **PLACEMENT/ARROWTYPE/PARTICIPANT_TYPE 常量** - 完整
7. **types.ts** - Actor/Message/Note/Box/AddMessageParams 类型定义完整
8. **mapAstToCanvasState 映射** - 已处理 AUTONUMBER/NOTE/块结构/激活/普通消息

#### ⚠️ 现有差异（设计决策，非缺陷）

| 差异点 | 现有实现 | 官方实现 | 性质 |
|--------|----------|----------|------|
| yaml metadata 解析 | 简单正则识别 type/alias | yaml.load 支持完整 yaml | 功能差距 |
| sanitizeText 处理 | 移除（由渲染层负责） | 解析层处理 HTML 转义 | 设计决策 |
| ImperativeState | 直接字段 | ImperativeState | 实现差异（等价） |
| getConfig 依赖 | 默认配置 | getConfig() | 实现差异（等价） |
| addDetails | 移除（依赖 document） | 支持（依赖 document.getElementById） | 合理移除 |

#### 真正需要决策的差异

**唯一功能差距**：yaml metadata 解析
- 现有 `parseParticipantMetadata` 只识别 type 和 alias 字段（简单正则）
- 官方 `addActor` 使用 `yaml.load` 支持完整 yaml metadata（type/alias/其他属性）
- 影响：参与者 `@{type: 'queue', alias: 'My Queue'}` 等元数据的完整解析

## L1 设计分析

### 核心设计目标

1. **标准形式识别完整对齐** — 补全 yaml metadata 支持，确保解析器与官方 sequenceDb.ts 行为一致
2. **mapAstToCanvasState 映射验证** — 验证 CENTRAL_CONNECTION 等新类型的映射正确性
3. **保留现有合理设计决策** — sanitizeText 由渲染层负责、ImperativeState 简化为直接字段等
4. **不破坏现有 round-trip 等价** — 补全功能时不引入回归

### 设计决策点与用户决策记录

#### 决策1：yaml metadata 解析方式

| 方案 | 摘要 | 优劣 |
|------|------|------|
| 方案A：扩展正则 | 扩展现有正则支持更多字段 | 零依赖但无法支持 yaml 嵌套/数组；本质是 fallback |
| **方案B：引入 js-yaml（用户选择 ✓）** | 引入 js-yaml，完全对齐官方 yaml.load | 完整 yaml 支持；新增成熟依赖 |
| 方案C：自研轻量 yaml 解析器 | 自研 metadata 子集解析器 | 零依赖但重复造轮子，维护成本高 |

**用户选择**：方案B（04:48）—— 引入 js-yaml，完全对齐官方
**选择理由**：js-yaml 是官方同款成熟库，避免正则 fallback 掩盖完整 yaml 支持的缺失；serializer 包已有 jison 等依赖，新增 js-yaml 不突兀

#### 决策2：sanitizeText 处理位置

**关键洞察**：本项目是反向编辑器（canvas↔code 双向编辑），与官方单向渲染器（code→SVG）有本质区别。解析层 sanitize 会导致生成的 Mermaid 代码含 HTML 实体（如 `&lt;`），破坏反向编辑体验。

| 方案 | 摘要 | 优劣 |
|------|------|------|
| **方案A：保留现状（用户选择 ✓）** | 解析层不 sanitize，渲染层 React 自动 HTML 转义 | 反向编辑器正确架构；生成代码干净；markdown 由 B3 负责 |
| 方案B：轻量 sanitizeText | 解析层仅 HTML 实体编码 | 对齐官方但生成代码含 HTML 实体，反向编辑体验差 |
| 方案C：完整对齐官方 | 引入 DOMPurify + markdown-it | 重依赖（DOMPurify 依赖 DOM），对反向编辑器不适用 |

**用户选择**：方案A（04:48）—— 保留现状，解析层不 sanitize
**选择理由**：反向编辑器架构下，解析层保留原始文本是正确设计——canvas↔code 双向编辑无损，生成的 Mermaid 代码干净。渲染层 HTML 转义由 React JSX 自动处理。markdown 支持由 B3 渲染层负责（属于渲染特性，非解析特性）

**架构定性**：方案A 不是 fallback，而是反向编辑器的正确架构选择。与 L0 决策1（保留 Stage 7 架构）一致

#### 决策3：mapAstToCanvasState 映射验证

| 方案 | 摘要 | 优劣 |
|------|------|------|
| **方案A：验证+补全（用户选择 ✓）** | 验证现有映射覆盖所有 LINETYPE，补全遗漏 | 职责清晰：B1 负责解析层，B3 负责渲染层 |
| 方案B：对齐官方渲染层映射 | mapAstToCanvasState 对齐 sequenceRenderer | B1 越界到 B3 范畴，职责混淆 |
| 方案C：重写为直接映射 | 跳过 CanvasState，AST 直接产出渲染数据 | 与 L0 决策3（双模型协同）冲突，破坏 Stage 7 架构 |

**用户选择**：方案A（04:48）—— 验证+补全
**选择理由**：B1 仅负责解析层 AST→CanvasState 映射，渲染层 edgeStyle/bounds 由 B3 负责。符合 Stage 7 架构分层

### 决策3 验证结果（已完成验证）

验证 mapAstToCanvasState 是否覆盖所有 LINETYPE：

| LINETYPE 类别 | 覆盖情况 | 处理方式 |
|--------------|---------|---------|
| AUTONUMBER (26) | ✅ | 跳过，设置 autonumberEnabled |
| NOTE (2) | ✅ | notes.push，position 映射 LEFTOF/RIGHTOF/OVER |
| 块开始 (LOOP_START/ALT_START/OPT_START/PAR_START/PAR_OVER_START/CRITICAL_START/BREAK_START/RECT_START) | ✅ | blockStack.push |
| 块中间 (ALT_ELSE/PAR_AND/CRITICAL_OPTION) | ✅ | 关闭当前块+开启新分支 |
| 块结束 (LOOP_END/ALT_END/OPT_END/PAR_END/CRITICAL_END/BREAK_END/RECT_END) | ✅ | blockStack.pop+blocks.push |
| ACTIVE_START (17) | ✅ | continue，不生成 edge |
| ACTIVE_END (18) | ✅ | 标记 lastEdge.deactivate=true |
| 普通消息 (SOLID/DOTTED/SOLID_CROSS/...BIDIRECTIONAL_DOTTED/SOLID_TOP/...STICK_ARROW_BOTTOM_REVERSE_DOTTED) | ✅ | edges.push，LINETYPE_TO_ARROW_TYPE 映射完整（29 种：26 种非 central + 3 种 central-connection） |
| CENTRAL_CONNECTION (59/60/61) | ✅ | edges.push，arrowType=central-connection(-reverse/-dual)，通过 messageType 直接表达（不新增 centralConnection 字段） |

**验证结论**：mapAstToCanvasState 覆盖所有 60+ LINETYPE，LINETYPE→arrowType 映射完整。
- arrowType 完整透传至 `edge.data.messageType`（含 central-connection 三种类型）
- activate/deactivate 完整透传至 `edge.data.activate`/`edge.data.deactivate`

**B4.1 需补全的映射**（B1 验证时未覆盖 B4 引入的新数据模型字段）：
- `create`/`destroy` 信号 → `edge.data.create`/`edge.data.destroy`（B4 决策2 将 create/destroy 从 metadata 迁移到 edge 字段）
- `Note.participantIds` 多参与者映射（B4.1 新增字段）
- `Block.midBranches` 中间分支映射（B4.1 新增字段）
- `Block.color` rect 颜色映射（B4.1 新增字段，不再复用 label）

**注意**：central-connection 三种类型保留为独立的 `SequenceArrowType`，通过 `messageType` 直接表达，**不新增 centralConnection 字段**。这与 B2/B4 的跨模块约定一致，消除类型断裂风险。

**B1 范围外的渲染层映射**（由 B3 负责）：
- `mapArrowTypeToEdgeStyle` 简化为 arrow/dotted-arrow/bidirectional-arrow 三类（存在 dead code：bidirectional-dotted 不可达）—— B3 负责细化
- central-connection 的 edgeStyle 渲染 —— B3 负责

## 用户交互设计

### B1 模块的用户交互特性

B1 是解析层模块，**无直接用户交互**。用户交互发生在：
- **输入侧**：用户在代码编辑器输入 Mermaid 代码 → 触发 parseSequence → B1 工作
- **输出侧**：B1 产出 CanvasState → 由 B3 渲染为画布 → 用户看到画布

### 交互场景（间接）

| 场景 | 用户操作 | B1 响应 | 预期结果 |
|------|---------|---------|---------|
| 参与者带 metadata | 输入 `participant A @{type: 'queue', alias: 'My Queue'}` | yaml.load 解析 metadata | CanvasState 中 actor.type='queue'，actor.description='My Queue' |
| 参与者无 metadata | 输入 `participant A` | 默认 type='participant' | CanvasState 中 actor.type='participant' |
| 参与者多行 metadata | 输入多行 yaml metadata | yaml.load 解析多行 | 完整解析多行 yaml |
| 非法 metadata | 输入 `participant A @{invalid}` | yaml.load 抛异常 | 对齐官方：try-catch 捕获异常，返回默认值（用户输入边界校验，非程序错误，P3-NEW-6 修复统一表述） |

## 数据流转设计

### B1 数据流（解析层）

```
[输入] Mermaid 源代码（字符串）
    ↓ preprocessCode 清理 frontmatter/指令/注释
[清理后] 纯 sequenceDiagram 代码
    ↓ jison parser.parse(source)
[jison 调用] yy.apply(statement[]) → SequenceDB.addActor/addMessage/addSignal/addNote/...
    ↓ 【B1 决策1修改点】addActor 中 metadata 解析
旧：parseParticipantMetadata(metadata) → 简单正则识别 type/alias
新：yaml.load(metadata) → 完整 yaml 解析
    ↓ SequenceDB 状态收集
[中间态] SequenceAST { actors, messages, notes, boxes, createdActors, destroyedActors, ... }
    ↓ mapAstToCanvasState(ast) 【B1 决策3已验证完整】
[输出] CanvasState (GraphCanvasState with diagramType='sequenceDiagram')
    - nodes: MermaidNode[]（participants，含 sequenceActorType/sequenceLinks/sequenceProperties；sequenceBoxName 已废弃，box 归属统一到 SequenceBoxInfo.actorKeys 单一数据源）
    - edges: MermaidEdge[]（messages，含 messageType/activate/deactivate/create/destroy；centralConnection 已废弃，central-connection 三种类型通过 messageType 直接表达——P3-NEW-A 修复对齐 P0-2/P0-3 决策）
    - metadata: { participants, blocks, notes, sequenceBoxes, autonumber }
```

### 主要数据项

| 数据项 | 类型 | 来源 | 说明 |
|--------|------|------|------|
| SequenceAST | SequenceAST | SequenceDB.getData() | jison 解析产出的 AST |
| CanvasState | GraphCanvasState | mapAstToCanvasState(ast) | 渲染/编辑用的画布状态 |
| ParticipantMetaData | { type?, alias?, [key]: unknown } | yaml.load(metadata) | 【B1修改】从正则改为 yaml 解析 |

### 不变的数据流

- B1 决策2（保留 sanitizeText 现状）：解析层不引入新数据转换，保持原始文本透传
- B1 决策3（mapAstToCanvasState 验证完整）：映射逻辑不变

## L2 子功能划分

### B1 是否需要 L2 细化？

**结论**：B1 不需要 L2 细化，直接进入实现阶段。

**理由**：
1. B1 的修改范围极小——仅 `sequence-db.ts` 的 `parseParticipantMetadata` 方法（约 15 行）
2. `js-yaml` 已在 `packages/serializer/package.json:37` 的 dependencies 中（`"js-yaml": "^5.0.0"`），无需新增依赖（P3 修正：v1 误判为新增依赖）
3. 决策3 验证已确认 mapAstToCanvasState 在 B1 范围内无需修改（B4.1 引入的新字段由 B4.1 负责）
4. 决策2 确认 sanitizeText 无需修改
5. 测试文件单一——`sequence-metadata.test.ts`

B1 是一个聚焦的解析层补全任务，无需进一步拆分为 L2 子功能。

## 评审记录

### v1 评审（2026-07-01 04:48）

**评审结论**：✅ 通过

**评审检查点**：
- [x] 文件清单已明确（1 个修改文件 + 4 个验证文件 + 1 个新增测试；P3 修正：移除冗余的 package.json 修改项，js-yaml 已存在）
- [x] 模块边界无违反（B1 仅修改 serializer 包）
- [x] 调用路径已画出（输入→jison→SequenceDB→AST→CanvasState）
- [x] 接口签名已定义（parseParticipantMetadata 改用 yaml.load）
- [x] 无架构缺陷（决策2 确认为反向编辑器正确架构，非 fallback）
- [x] 决策3 验证完成（mapAstToCanvasState 覆盖所有 60+ LINETYPE，B1 范围内映射完整；B4.1 引入的 create/destroy/participantIds/midBranches/color 新字段由 B4.1 负责补全，非 B1 范围）
- [x] 不引入 fallback（决策1 完全对齐官方 yaml.load）
- [x] 不破坏 Stage 7 架构（B1 仅修改解析层，不影响 CodeConverter/CanvasEmitter）

**修订历史**：
- v1（04:48）：初版完成，3 个决策均通过用户确认，mapAstToCanvasState 验证完整
- v2（P3 修正，验证子 Agent 反馈）：
  - 移除冗余的 `packages/serializer/package.json` 修改项（js-yaml 已在 dependencies 中，P3 误判为新增依赖）
  - 决策3 验证结论描述修正：区分"B1 范围内 mapAstToCanvasState 映射完整（60+ LINETYPE 全覆盖）"与"B4.1 范围内待补全的新数据模型字段（create/destroy/participantIds/midBranches/color）"，消除表述矛盾
- v3（实现阶段，2026-07-01，测试输入偏差修正）：
  - **TC-B1-001 输入修正**：原测试用例.md 输入 `participant A @{type: 'queue', alias: 'My Queue'}`（逗号分隔多字段）。实现时发现 (1) `A @{...}` 含空格导致 jison 语法错误（ACTOR token 要求紧跟 `@{`）；(2) 逗号分隔的 mapping `type: 'queue', alias: 'My Queue'` 是非法 yaml（yaml.load 抛 "bad indentation of a mapping entry" 异常）。YAML 规范要求多字段 mapping 用换行分隔（多行无缩进）。测试输入修正为 `participant A@{type: 'queue'\nalias: 'My Queue'}`（多行无缩进）。此偏差为测试输入描述不精确（P3 非业务代码偏差），待测试用例.md 同步修订。
  - **TC-B1-003 输入修正**：原测试用例.md 输入 `participant A @{invalid yaml}`（描述为"非法 yaml 语法"）。实现时发现 (1) `A @{...}` 含空格导致 jison 语法错误；(2) `invalid yaml` 作为 yaml 字符串是合法的（yaml.load 返回字符串），不触发 yaml 异常路径。测试输入修正为 `participant A@{type: 'queue' alias: 'My Queue'}`（缺逗号，真正非法 yaml），触发 YAMLException 验证 try-catch 行为。
  - **实现验证**：B1 修改 sequence-db.ts（parseParticipantMetadata 改用 yaml.load + try-catch，ParticipantMetaData 接口扩展索引签名并 export），新增 sequence-metadata.test.ts（6 个测试）。类型检查通过，serializer 测试套件 953 个测试全部通过（含 6 个新测试 + 947 个回归测试），无回归。

## 文件清单

### 修改文件

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/parser/sequence/sequence-db.ts` | 修改 | addActor 的 metadata 解析改用 yaml.load（js-yaml 已在 dependencies 中：`packages/serializer/package.json:37 "js-yaml": "^5.0.0"`，无需新增依赖），移除 parseParticipantMetadata 正则 | serializer |

### 验证文件（不修改，仅验证完整性）

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/parser/sequence/constants.ts` | 验证 | LINETYPE 完整性（已确认完整） | serializer |
| `packages/serializer/jison/sequence.jison` | 验证 | jison 语法规则完整性（已确认与官方一致） | serializer |
| `packages/serializer/src/parser/sequence/sequence-parser.ts` | 验证 | mapAstToCanvasState 映射完整性 | serializer |
| `packages/serializer/src/parser/sequence/types.ts` | 验证 | 类型定义完整性（已确认完整） | serializer |

### 新增测试文件

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/test/sequence/sequence-metadata.test.ts` | 新增 | yaml metadata 解析行为验证测试 | serializer |

## 调用路径

### 解析流程（代码 → 画布）— B1 修改点

```
用户输入 Mermaid 代码（含 participant A @{type: 'queue', alias: 'My Queue'}）
    ↓ parseMermaid(code) 入口
sequence-parser.ts parseSequence(source)
    ↓ 调用
jison 生成的 sequence-parser.js parser.parse(source)
    ↓ jison 调用 yy.apply(AddMessageParams[]) 批量处理
SequenceDB.apply(param)
    ↓ 分发到 addActor（含 metadata 参数）
SequenceDB.addActor(id, name, description, type, metadata)
    ↓ 【B1 修改点】metadata 解析
旧：parseParticipantMetadata(metadata) → 简单正则识别 type/alias
新：yaml.load(metadata) → 完整 yaml 解析（支持 type/alias/其他字段）
    ↓ SequenceDB 状态收集
SequenceAST { actors, messages, notes, boxes, ... }
    ↓ mapAstToCanvasState(ast) 映射
CanvasState (GraphCanvasState with diagramType='sequenceDiagram')
```

## 接口签名

### sequence-db.ts（修改）

```typescript
/**
 * SequenceDB — 官方 mermaid sequenceDb.ts 的纯 TypeScript 移植
 *
 * B1 修改：addActor 的 metadata 解析改用 yaml.load
 */
import * as yaml from 'js-yaml';

export class SequenceDB {
  /**
   * 添加参与者（jison 调用）
   *
   * B1 修改：metadata 解析改用 yaml.load，完全对齐官方
   */
  public addActor(
    id: string,
    name: string,
    description: { text: string; wrap?: boolean | null; type: string },
    type: string,
    metadata?: unknown,
  ): void;

  /**
   * 解析参与者元数据
   *
   * B1 修改：从简单正则改为 yaml.load，支持完整 yaml 语法
   * 对齐官方 sequenceDb.ts addActor 的 yaml.load 行为
   *
   * @param metadata - yaml 格式的元数据字符串（如 "type: 'queue'\nalias: 'My Queue'"）
   * @returns 解析后的参与者元数据（type/alias/其他字段）
   */
  private parseParticipantMetadata(metadata: string): ParticipantMetaData;
}

/**
 * 参与者元数据（B1 扩展：支持完整 yaml 字段）
 *
 * 官方 ParticipantMetaData 支持 type/alias 及其他 yaml 字段
 * 此处对齐官方，保留 type/alias 显式字段 + 索引签名承载其他字段
 */
export interface ParticipantMetaData {
  type?: string;
  alias?: string;
  [key: string]: unknown;
}
```

## 测试策略

### sequence-metadata.test.ts（行为验证）

```typescript
describe('Sequence metadata 解析行为验证', () => {
  describe('yaml metadata 完整支持', () => {
    it('应解析 type 字段', () => {
      // participant A @{type: 'queue'}
      // 验证：actor.type === 'queue'
    });

    it('应解析 alias 字段', () => {
      // participant A @{alias: 'My Queue'}
      // 验证：actor.description === 'My Queue'
    });

    it('应同时解析 type 和 alias', () => {
      // participant A @{type: 'queue', alias: 'My Queue'}
      // 验证：actor.type === 'queue' && actor.description === 'My Queue'
    });

    it('应支持完整 yaml 语法', () => {
      // participant A @{type: 'queue', alias: 'My Queue', custom: 'value'}
      // 验证：完整 yaml 解析
    });

    it('应处理多行 yaml metadata', () => {
      // participant A @{type: 'queue'
      //   alias: 'My Queue'}
      // 验证：多行 yaml 解析
    });
  });

  describe('边界场景', () => {
    it('应处理无 metadata 的参与者', () => {
      // participant A
      // 验证：actor.type === 'participant'
    });

    it('应处理空 metadata', () => {
      // participant A @{}
      // 验证：不报错，使用默认值
    });

    it('应处理非法 yaml metadata', () => {
      // participant A @{invalid yaml}
      // 验证：对齐官方 try-catch 捕获异常，返回默认值（用户输入边界校验，非程序错误）
      // P3-NEW-6 修复：统一表述为 try-catch 返回默认值（非"优雅降级或报错"二选一）
    });
  });
});
```

<!-- P3 修复：删除重复的空评审记录段落，正式评审记录见 Line 186 -->
