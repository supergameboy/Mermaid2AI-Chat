# erDiagram 重构 — 模块1：识别器（Recognizer）

## 状态

[已执行] — 实现完成并通过验证（2026-07-07 15:20）。
L1 决策已确认（方案B：完整增强）；实现中发现 5 项设计偏差已回设计阶段修订（jison yy 浅拷贝、addClass 覆盖、setClass 不更新 cssClasses、嵌套 subgraph parentId 死代码、er.jison start 规则不允许开头 NEWLINE）。
验证：typecheck 通过、serializer 全量测试 1116/1116 通过、er-recognizer 单元测试 41/41 通过。

## 模块信息

- **模块名称**: 识别器（Recognizer）
- **所属层级**: L1 模块1（范式A+增强三层架构的第一层）
- **开始时间**: 2026-07-07 01:25 (Asia/Shanghai)
- **职责**: jison yy 适配器，产出 ErRecognizedBlock[] 流；**前置 ErDB 的 subgraph 嵌套整理（makeUniq/subgraphNodeCache）和 classDef 编译样式逻辑（getCompiledStyles）**，Block 携带已整理的语义（L0 决策1 方案C）
- **依赖**: 无（底层）
- **下游消费者**: 模块2（转换器 Converter）

## L1 设计分析

### 设计目标

将 erDiagram 代码字符串解析为 ErRecognizedBlock[] 流，对齐 flowchart-recognizer / class-recognizer 的架构模式，为模块2（Converter）提供统一的 Block 输入。**关键差异**：基于 L0 决策1 方案C（范式A+增强），Recognizer 须前置 ErDB 的两项语义整理逻辑，使 Converter 退化为纯类型映射器。

### 输入输出契约

```
输入: erDiagram 代码字符串
输出: ErRecognizedBlock[]（联合类型，每种 Block 携带 type/sourceLine/rawText/indent + 已整理的语义字段）
```

### 参考样板

- `packages/serializer/src/recognizer/flowchart-recognizer.ts`（范式A已实现，pendingStack + RecognizerCollector 模式）
- `docs/design/fractal-design-20260703-classDiagram重构/fractal-design-20260703-classDiagram重构-模块1-识别器.md`（class 模块1 设计，结构最相似）
- `packages/serializer/src/parser/er/er-db.ts`（现有 ErDB，含待前置的 makeUniq/subgraphNodeCache/getCompiledStyles 逻辑）

### 关键设计点

#### 设计点1：attributes 如何表达？

erDiagram.jison 中 attributes 是 entity 体的一部分（`entityName BLOCK_START attributes BLOCK_STOP`），jison 一次性调用 `yy.addAttributes(entityName, attribs)` 传入属性数组。这与 class 的 members 完全一致。

ER 的 attribute 携带 type/name/keys(PK/FK/UK)/comment 四字段，需在 entity Block 内嵌 attributes[] 子数组保留实体体语义（对齐 class 决策 方案B）。

#### 设计点2：subgraph 嵌套如何管理？

ErDB 的 addSubGraph 在子内容解析完后调用（jison grammar：`subgraphHeader document END { yy.addSubGraph(...) }`），顺序倒置，与 flowchart addSubGraph 一致。复用 pendingStack 栈结构管理嵌套。

**关键增强（L0 决策1 方案C）**：ErDB.addSubGraph 内部调用 makeUniq(subGraph, this.subGraphs) 过滤已属于其他 subgraph 的节点，并维护 subgraphNodeCache。Recognizer 须前置此逻辑，subgraph-open Block 携带已去重的 nodes[]。

#### 设计点3：classDef 编译样式如何前置？

ErDB 的 entity getData() 时调用 getCompiledStyles(entityNode.cssClasses.split(' ')) 计算编译样式 cssCompiledStyles。**L0 决策1 方案C 要求前置此逻辑到 Recognizer**：entity Block 须携带已编译的 cssCompiledStyles[]，Converter 不再查表。

挑战：getCompiledStyles 依赖 classes Map（classDef 语句构建），但 classDef 可能在 entity 之后出现（mermaid 允许任意顺序）。Recognizer 须两阶段处理：
1. 解析阶段：收集所有 classDef 到内部 classes Map，entity Block 暂存 cssClasses 字符串
2. 收尾阶段（getBlocks 调用时）：遍历 entity Block，用 classes Map 计算 cssCompiledStyles 回填

#### 设计点4：relationship 端点如何处理？

ErDB.addRelationship 检查 entA/entB 是否为 subgraph（subGraphLookup.has），若是则直接用 subgraph ID，否则 addEntity 并用 entity.id。这意味着 Relationship.entityA/entityB 可能是 entity.id（`entity-${name}-${index}`）或 subgraph.id（原始 name）。

**方案选择**：Recognizer 保留原始 name（不替换为 entity.id），由 Converter 决定如何映射。这与 class LOLLIPOP 处理一致（保留原始 id，Converter 决定）。但 L0 决策1 方案C 要求"Converter 退化为纯类型映射器"，因此 Recognizer 须完成端点解析。

#### 设计点5：subgraph 父子关系如何前置？

ErDB.getData() 中构建 parentDB Map（nodeId → subgraph.id），用于设置 entity 和 subgraph 的 parentId。**L0 决策1 方案C 要求前置**：subgraph-open Block 和 entity Block 须携带已解析的 parentId，Converter 直接读取无需重建。

## 技术调研结论

### flowchart-recognizer 核心模式（已验证）

1. **pendingStack 单数组机制**：`pendingStack: Block[][] = [[]]`，enterScope push 新 scope，addSubGraph pop 栈顶 scope 作为 childBlocks 并打包 [openBlock, ...childBlocks, closeBlock] push 到外层 scope
2. **RecognizerCollector 实现 yy 接口**：jison 调用 yy.addXxx 时，Collector 产出 Block 并 pushBlock 到栈顶 scope
3. **sourceLine 恒为 undefined**：jison 适配器模式不提供行号
4. **indent 由嵌套深度推断**：subgraph 嵌套深度 × 2

### class-recognizer 模式（20260703 已设计）

1. **ClassBlock 携带 members[] 子数组**：保留 class 体语义（方案B 决策）
2. **RecognizedBlock 基接口泛型化**：`RecognizedBlock<TBlockType extends string = FlowchartBlockType>`，class 通过 `RecognizedBlock<ClassBlockType>` 复用
3. **namespace 配对**：NamespaceOpenBlock/NamespaceCloseBlock 通过 namespaceId LIFO 校验
4. **22 个 yy 方法**：addClass/setClassLabel/addAnnotation/addMember/addMembers/addRelation/...

### ErDB yy 方法清单（10 方法 + 3 公共属性）

| # | yy 方法 | 用途 |对应 Block |
|---|---------|------|----------|
| 1 | addEntity(name, alias) | 添加实体 | entity Block（暂存，等 addAttributes 完成） |
| 2 | addAttributes(entityName, attribs) | 添加属性（reverse 后逐个） | 累积到 currentEntity.attributes[] |
| 3 | addRelationship(entA, rolA, entB, rSpec) | 添加关系 | relationship Block |
| 4 | setDirection(dir) | 设置方向 | direction Block |
| 5 | addCssStyles(ids, styles) | 内联样式 | style Block（每个 id 一个） |
| 6 | addClass(ids, style) | classDef 定义 | classDef Block |
| 7 | setClass(ids, classNames) | class 应用 | class-apply Block（每个 id 一个） |
| 8 | addSubGraph(_id, list, _title) | 添加子图 | subgraph-open Block + enterScope |
| 9 | setAccTitle(title) | 无障碍标题 | accTitle Block |
| 10 | setAccDescription(desc) | 无障碍描述 | accDescription Block |
| - | subgraphDepth | 公共字段 | 嵌套深度跟踪 |
| - | Cardinality | 公共常量 | jison 引用 |
| - | Identification | 公共常量 | jison 引用 |

**注意**：ErDB 没有 popNamespace 方法（与 class 不同），subgraph 嵌套通过 jison `subgraphHeader document END` 产生式在 END 归约时调用 addSubGraph，无需配对的 pop。Recognizer 须在 addSubGraph 调用时 leaveScope（与 flowchart 一致）。

### erDiagram.jison 关键差异（vs class）

1. **无 popNamespace**：subgraph 通过 `subgraphHeader document END { yy.addSubGraph(...) }` 一次调用，无需配对
2. **attribute 逆序压栈**：jison attributes 产生式 `attribute attributes { push }` 逆序，addAttributes 内部 reverse
3. **attribute 携带 keys[]**：PK/FK/UK 多键支持（逗号分隔）
4. **attribute 携带 comment**：`"comment text"` 语法
5. **relationship 端点可为 subgraph**：addRelationship 检查 subGraphLookup
6. **entity 可有 alias**：`entityName[alias]` 语法
7. **无 click/href**：erDiagram 不支持交互语法
8. **无 note**：erDiagram 不支持 note（与 class 不同）

## 三套设计方案

### 方案A：最小增强（保守稳健型）

**设计理念**：套用 flowchart-recognizer 模式，entity Block 携带 attributes[] 子数组；仅前置 subgraph 节点去重（makeUniq），不前置 classDef 编译样式和父子关系。

**BlockType 清单（10 种）**：
- 产出型（3 种）：entity（携带 attributes[]/alias/cssClasses）/ relationship / subgraph-open（携带已去重 nodes[]）
- 结构型（1 种）：subgraph-close
- 指令型（2 种）：class-apply / style
- 全局指令型（4 种）：classDef / direction / accTitle / accDescription
- 格式保留型（0 种）：无

**前置逻辑**：
- ✅ subgraph 节点去重（makeUniq）— subgraph-open Block 携带已去重 nodes[]
- ❌ classDef 编译样式 — Converter 仍需查 classes Map 计算 cssCompiledStyles
- ❌ subgraph 父子关系（parentDB）— Converter 仍需重建 parentId
- ❌ relationship 端点解析 — Converter 仍需判断 entity vs subgraph

**优势**：
- Recognizer 逻辑最简单，仅前置一项（makeUniq）
- Converter 仍承担部分语义整理，但逻辑可控
- 改动量最小，风险最低

**劣势**：
- 未完全实现 L0 决策1 方案C 的"Converter 退化为纯类型映射器"目标
- Converter 仍需持有 classes Map 和 subGraphLookup，存在状态
- 三项语义整理（编译样式/父子关系/端点解析）散落在 Converter，违反单一职责

**适用场景**：优先追求实现速度，接受 Converter 仍承担部分语义整理

### 方案B：完整增强（平衡优化型，推荐）

**设计理念**：套用 flowchart-recognizer 的 pendingStack/Collector 模式，entity Block 携带 attributes[] 子数组；**完整前置三项语义整理逻辑**，Converter 退化为纯类型映射器（无副作用、无状态）。

**BlockType 清单（10 种）**：
- 产出型（3 种）：entity（携带 attributes[]/alias/cssClasses/**cssCompiledStyles**/parentId）/ relationship（携带 entityA/entityB/roleA/cardA/cardB/relType）/ subgraph-open（携带已去重 nodes[]/parentId/dir）
- 结构型（1 种）：subgraph-close
- 指令型（2 种）：class-apply / style
- 全局指令型（4 种）：classDef / direction / accTitle / accDescription
- 格式保留型（0 种）：无

> 计数校验：3 + 1 + 2 + 4 = 10 种

**前置逻辑（完整）**：
- ✅ subgraph 节点去重（makeUniq）— subgraph-open Block 携带已去重 nodes[]
- ✅ classDef 编译样式（getCompiledStyles）— entity Block 携带 cssCompiledStyles[]（两阶段处理：解析阶段暂存 cssClasses，收尾阶段用 classes Map 计算回填）
- ✅ subgraph 父子关系（parentDB）— entity/subgraph-open Block 携带 parentId

> **注**：relationship 端点类型（entity/subgraph）不前置到 Block，由 Converter/渲染层通过端点节点的 `MermaidNode.data.isSubgraph` 字段判断（单一数据源，不冗余存储）。

**两阶段处理流程**：
1. **解析阶段**：jison 调用 yy.addXxx → Collector 产出 Block 并 pushBlock 到 pendingStack 栈顶；同时维护内部 classes Map（classDef 语句）和 subGraphLookup Map（subgraph 语句）
2. **收尾阶段**（getBlocks 调用时）：
   - 遍历所有 entity Block，用 classes Map 计算 cssCompiledStyles 回填
   - 遍历所有 entity/subgraph-open Block，用 subGraphLookup 计算 parentId 回填

**优势**：
- 完全实现 L0 决策1 方案C 的"Converter 退化为纯类型映射器"目标
- Converter 无状态、无副作用，纯粹 Block → MermaidNode/MermaidEdge 字段拷贝
- 三项语义整理集中在 Recognizer，职责清晰（识别 + 语义整理）
- Converter 可复用 flowchart/class 的 Converter 模式（纯映射）

**劣势**：
- Recognizer 承担语义整理，复杂度增加（两阶段处理）
- entity Block 字段较多（attributes/alias/cssClasses/cssCompiledStyles/parentId）
- 收尾阶段需遍历 Block 流两次（计算 cssCompiledStyles 和 parentId）

**适用场景**：追求架构纯度和 Converter 简洁性，接受 Recognizer 复杂度增加

### 方案C：深度增强（前沿创新型）

**设计理念**：在方案B基础上，Recognizer 进一步完成 relationship 端点实体创建和 colorIndex 分配，Converter 完全无逻辑。

**BlockType 清单（10 种，同方案B）**：
- 与方案B相同的 10 种 BlockType

**额外前置逻辑**：
- ✅✅ relationship 端点实体自动创建 — 若 entA/entB 不存在，Recognizer 自动创建 entity Block（对齐 ErDB.addRelationship 的 addEntity 调用）
- ✅✅ colorIndex 分配 — entity Block 携带已分配的 colorIndex（按出现顺序递增）
- ✅✅ relationship ID 生成 — relationship Block 携带已生成的 edgeId（对齐 ErDB.getData 的 getEdgeId）

**优势**：
- Converter 完全无逻辑，纯字段拷贝
- Recognizer 承担全部语义，Converter 退化为最简映射器

**劣势**：
- Recognizer 承担过多语义（实体自动创建/colorIndex/edgeId），职责膨胀
- colorIndex 和 edgeId 属于渲染层关注点（对齐官方 erRenderer），不应在识别层处理
- 违反"Recognizer 仅做识别，渲染关注点由渲染层负责"原则
- 与 flowchart/class Recognizer 模式差异大，破坏架构一致性

**适用场景**：不推荐（Recognizer 职责膨胀，破坏架构分层）

## L1 决策记录

| 时间戳 | 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|--------|--------|-------|-------|-------|----------|----------|
| 01:25 | 增强范围与前置逻辑 | 最小增强（仅前置 makeUniq） | 完整增强（前置三项语义整理） | 深度增强（前置+实体创建+colorIndex+edgeId） | 方案B | 完全实现 L0 决策1 方案C 的"Converter 退化为纯类型映射器"目标；三项语义整理集中在 Recognizer 职责清晰；Converter 无状态无副作用可复用 flowchart/class 模式；接受两阶段处理带来的 Recognizer 复杂度增加 |

## 文件清单（基于方案B，已确认）

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/recognizer/types.ts` | 修改 | 新增 ErBlockType 枚举（10 种）、ErRecognizedBlock 联合类型、10 种 Block 接口（各 extends RecognizedBlock<ErBlockType>）、ErAttributeBlock 子接口；复用已泛型化的 RecognizedBlock 基接口 | packages/serializer/src/recognizer |
| `packages/serializer/src/recognizer/er-recognizer.ts` | 新增 | ErRecognizer + ErRecognizerCollector，实现 ErDBYY 接口（10 方法 + 1 enterScope 方法 + 3 公共属性），pendingStack 管理 subgraph 嵌套，两阶段处理（解析 + 收尾回填） | packages/serializer/src/recognizer |
| `packages/serializer/src/recognizer/index.ts` | 修改 | recognizerMap 新增 `['erDiagram', new ErRecognizer()]`；recognize 重载新增 erDiagram 签名 | packages/serializer/src/recognizer |
| `packages/serializer/src/parser/er/types.ts` | 修改 | 新增 ErDBYY 接口（参考 FlowDBYY/ClassDBYY 模式，作为 ErRecognizerCollector 实现的契约）；现有 EntityNode/Attribute/Relationship/RelSpec/EntityClass/ErSubGraph 类型保持不变 | packages/serializer/src/parser/er |
| `packages/serializer/jison/er.jison` | 修改 | 新增 subgraphStart 非终结符，在 SUBGRAPH 关键字归约时显式调用 `yy.enterScope()`，对齐 flow.jison 的 subgraphStart 模式 | packages/serializer/jison |
| `packages/serializer/src/parser/jison/er-parser.js` | 重新编译 | 由 er.jison 重新编译生成，包含 subgraphStart 非终结符的语法动作 | packages/serializer/src/parser/jison |

**模块边界**：所有改动在 `packages/serializer/src` 内，不跨包。新增 er-recognizer.ts 为纯解析逻辑，不引用 React/DOM/server。

## 调用路径

```
代码字符串
  ↓ preprocessCode（清理 frontmatter/指令/注释，保持行号一致）—— 复用 detector/preprocessor.ts
  ↓ erJisonParser.parse（yy=ErRecognizerCollector）—— 复用 parser/jison/er-parser.js（由 er.jison 重新编译）
  ↓ ErRecognizerCollector.yy.addXxx → pushBlock 到 pendingStack 栈顶 scope
  ↓ subgraph 嵌套：
    - subgraphStart 归约（SUBGRAPH 关键字）→ yy.enterScope() push 新空 scope
    - subgraph 内部 addEntity/addRelationship 等 block 进入该 scope
    - END 归约 → yy.addSubGraph(_id, list, _title) → makeUniq 去重 → leaveScope（pop 栈顶 scope 作为 childBlocks）
      → 打包 [ErSubgraphOpenBlock, ...childBlocks, ErSubgraphCloseBlock] push 到外层 scope
  ↓ 解析阶段完成，pendingStack[0] 含全部 Block
  ↓ 收尾阶段（getBlocks 调用时）：
    - 遍历 entity Block，用 classes Map 计算 cssCompiledStyles 回填
    - 遍历 entity/subgraph-open Block，用 subGraphLookup 计算 parentId 回填
  ↓ getBlocks() 返回 ErRecognizedBlock[]（前置不变量校验：pendingStack 深度=1）
  ↓ 传递给模块2（Converter）
```

**跨模块调用点**：
- er-recognizer → detector/preprocessor.ts（preprocessCode，复用）
- er-recognizer → parser/jison/er-parser.js（jison parser，复用；由 er.jison 重新编译）
- er-recognizer → parser/er/types.ts（ErDBYY 接口契约 + EntityNode/Attribute/Relationship/RelSpec/EntityClass/ErSubGraph 类型，复用）
- er-recognizer → parser/er/constants.ts（CARDINALITY/IDENTIFICATION 常量，复用）
- er.jison → yy.enterScope()（新增 subgraphStart 非终结符显式调用）
- recognizer/index.ts → er-recognizer.ts（注册）
- parse-dispatcher.ts → recognizer/index.ts（recognize 入口，路由切换）

**jison yy 浅拷贝约束**：
jison parser 在 `parse` 开始时浅拷贝 `this.yy` 到 `sharedState.yy`（`for...in` + `hasOwnProperty`），
导致 getter/setter 属性被复制为普通值属性，accessor 失效。因此不能通过 subgraphDepth 的 getter/setter
拦截触发 enterScope，必须显式调用 `yy.enterScope()`（bind 方法，浅拷贝后仍指向 collector）。
这与 flowchart-recognizer 的 subgraphStart 模式一致（flow.jison line 394-396）。

## 接口签名

### ErBlockType 枚举（10 种）

```typescript
export type ErBlockType =
  // 产出型（3 种）
  | 'entity' | 'relationship' | 'subgraph-open'
  // 结构型（1 种）
  | 'subgraph-close'
  // 指令型（2 种）
  | 'class-apply' | 'style'
  // 全局指令型（4 种）
  | 'classDef' | 'direction' | 'accTitle' | 'accDescription';
```

### 产出型 Block（3 种）

```typescript
/** ER 属性子结构（entity Block 内嵌，对齐 Attribute 类型） */
export interface ErAttributeBlock {
  readonly type: string;                    // 属性类型（如 string/int）
  readonly name: string;                    // 属性名
  readonly keys: readonly ErAttributeKeyType[];  // PK/FK/UK 列表
  readonly comment: string;                 // 属性注释（空字符串表示无注释）
}

/** 实体定义 Block（携带 attributes[] 子数组保留实体体语义） */
export interface ErEntityBlock extends RecognizedBlock<ErBlockType> {
  readonly type: 'entity';
  readonly entityName: string;              // 实体名（原始 name，非 entity-${name}-${index}）
  readonly alias: string;                   // 实体别名（空字符串表示无别名）
  readonly attributes: readonly ErAttributeBlock[];  // 属性列表（已 reverse，顺序与源码一致）
  readonly cssClasses: string;              // CSS 类名字符串（空格分隔，含 ErDB 默认的 'default' 类，Converter parse 时过滤）
  readonly cssCompiledStyles: readonly string[];     // 编译后的样式（收尾阶段由 classes Map 计算）
  readonly parentId: string | undefined;    // 所属 subgraph ID（收尾阶段由 subGraphLookup 计算）
}

/** 关系 Block（携带 entityA/entityB/roleA/cardA/cardB/relType） */
export interface ErRelationshipBlock extends RecognizedBlock<ErBlockType> {
  readonly type: 'relationship';
  readonly entityA: string;                 // A 端实体名（原始 name，未替换为 entity.id）
  readonly roleA: string;                   // A 端角色（关系标签）
  readonly entityB: string;                 // B 端实体名
  readonly cardA: string;                   // A 端基数（CARDINALITY 常量值：ZERO_OR_ONE/...）
  readonly cardB: string;                   // B 端基数
  readonly relType: string;                 // 关系类型（IDENTIFICATION 常量值：IDENTIFYING/NON_IDENTIFYING）
}

/** subgraph 开启 Block（携带已去重 nodes[]/dir/parentId） */
export interface ErSubgraphOpenBlock extends RecognizedBlock<ErBlockType> {
  readonly type: 'subgraph-open';
  readonly subgraphId: string;              // subgraph ID（原始 name）
  readonly title: string;                   // subgraph 标题
  readonly dir: FlowchartDirection | undefined;  // subgraph 方向（TB/BT/RL/LR，统一为 FlowchartDirection，与 ErDirectionBlock.dir 和 ErSubgraphEditor.data.dir 类型一致；未声明为 undefined）
  readonly nodes: readonly string[];        // 已去重的节点 ID 列表（makeUniq 处理后）
  readonly parentId: string | undefined;    // 父 subgraph ID（嵌套 subgraph 场景）
}
```

### 结构型 Block（1 种）

```typescript
/** subgraph 关闭 Block（与 ErSubgraphOpenBlock 配对，LIFO 校验） */
export interface ErSubgraphCloseBlock extends RecognizedBlock<ErBlockType> {
  readonly type: 'subgraph-close';
  readonly subgraphId: string;              // 与对应 ErSubgraphOpenBlock.subgraphId 匹配
}
```

### 指令型 Block（2 种）

```typescript
/** CSS 类应用 Block（class nodeId className） */
export interface ErClassApplyBlock extends RecognizedBlock<ErBlockType> {
  readonly type: 'class-apply';
  readonly ids: readonly string[];          // 应用 CSS 类的实体/subgraph ID 列表
  readonly classNames: readonly string[];   // CSS 类名列表
}

/** 内联样式 Block（style nodeId style1,style2） */
export interface ErStyleBlock extends RecognizedBlock<ErBlockType> {
  readonly type: 'style';
  readonly ids: readonly string[];          // 应用样式的实体/subgraph ID 列表
  readonly styles: readonly string[];       // 样式列表
}
```

### 全局指令型 Block（4 种）

```typescript
/** CSS 类定义 Block（classDef name style1,style2） */
export interface ErClassDefBlock extends RecognizedBlock<ErBlockType> {
  readonly type: 'classDef';
  readonly className: string;               // CSS 类名
  readonly styles: readonly string[];
  readonly textStyles: readonly string[];   // 含 color 的样式同时加入 textStyles
}

/** 方向 Block（direction TB/BT/RL/LR） */
export interface ErDirectionBlock extends RecognizedBlock<ErBlockType> {
  readonly type: 'direction';
  readonly dir: FlowchartDirection;         // TB/BT/RL/LR
}

/** 无障碍标题 Block（accTitle: text） */
export interface ErAccTitleBlock extends RecognizedBlock<ErBlockType> {
  readonly type: 'accTitle';
  readonly accTitle: string;
}

/** 无障碍描述 Block（accDescr: text / accDescr { multiline }） */
export interface ErAccDescriptionBlock extends RecognizedBlock<ErBlockType> {
  readonly type: 'accDescription';
  readonly accDescription: string;          // 多行内容保留原始换行
}
```

### 联合类型

```typescript
export type ErRecognizedBlock =
  | ErEntityBlock | ErRelationshipBlock | ErSubgraphOpenBlock | ErSubgraphCloseBlock
  | ErClassApplyBlock | ErStyleBlock
  | ErClassDefBlock | ErDirectionBlock | ErAccTitleBlock | ErAccDescriptionBlock;
```

### ErDBYY 接口（parser/er/types.ts 新增）

```typescript
/**
 * ErDB yy 适配器契约，作为 ErRecognizerCollector 实现的接口。
 * 参考 FlowDBYY / ClassDBYY 模式，jison 通过 yy.xxx 调用这些方法/属性。
 *
 * 10 个 yy 方法（jison grammar 引用）+ 1 个 enterScope 方法（subgraphStart 显式调用）
 * + 3 个公共属性（jison 引用）。
 *
 * jison yy 浅拷贝约束：
 * jison parser 在 parse 开始时浅拷贝 this.yy 到 sharedState.yy（for...in + hasOwnProperty），
 * getter/setter 属性会被调用 getter 读取值后作为普通值属性赋值到 sharedState.yy，accessor 失效。
 * 因此 subgraphDepth 必须是普通数字属性（jison 直接 ++/--），不能通过 getter/setter 拦截触发 enterScope。
 * enterScope 由 er.jison 的 subgraphStart 非终结符显式调用（对齐 flow.jison line 394-396 模式）。
 */
export interface ErDBYY {
  // 10 个 yy 方法
  addEntity(name: string, alias?: string): EntityNode;
  addAttributes(entityName: string, attribs: InputAttribute[]): void;
  addRelationship(entA: string, rolA: string, entB: string, rSpec: RelSpec): void;
  setDirection(dir: string): void;
  addCssStyles(ids: string[], styles: string[]): void;
  addClass(ids: string[], style: string[]): void;
  setClass(ids: string[], classNames: string[]): void;
  addSubGraph(_id: { text: string }, list: SubGraphListItem[], _title: SubGraphTitle): string;
  setAccTitle(title: string): void;
  setAccDescription(desc: string): void;

  // subgraph 嵌套管理（jison subgraphStart 显式调用）
  enterScope(): void;

  // 3 个公共属性（jison 引用）
  // subgraphDepth：普通数字属性，jison 直接 ++/--，用于 direction 双路径判断
  // （subgraphDepth=0 时 direction 走 yy.setDirection，>0 时作为 list 一部分传给 addSubGraph）
  // 不用于触发 enterScope（由 subgraphStart 显式调用），与 pendingStack 并行维护
  subgraphDepth: number;
  readonly Cardinality: typeof CARDINALITY;
  readonly Identification: typeof IDENTIFICATION;
}
```

### ErRecognizerCollector 类签名

```typescript
/**
 * ErDB yy 适配器，jison 调用 yy.addXxx 时产出 ErRecognizedBlock 并 pushBlock 到 pendingStack 栈顶。
 * 参考 FlowchartRecognizerCollector / ClassRecognizerCollector 结构，复用 pendingStack 机制管理 subgraph 嵌套。
 *
 * 两阶段处理（L0 决策1 方案C 增强）：
 * 1. 解析阶段：jison 调用 yy.addXxx → 产出 Block 并 pushBlock；同时维护内部 classes Map 和 subGraphLookup Map
 * 2. 收尾阶段（getBlocks 调用时）：遍历 Block 流回填 cssCompiledStyles/parentId
 *
 * jison yy 浅拷贝约束：
 * subgraphDepth 是普通数字属性（不能用 getter/setter 拦截），jison 直接 ++/-- 用于 direction 双路径判断。
 * enterScope 是 public 方法，由 er.jison 的 subgraphStart 非终结符显式调用（对齐 flow.jison 模式）。
 */
class ErRecognizerCollector implements ErDBYY {
  private pendingStack: ErRecognizedBlock[][] = [[]];  // 复用 flowchart pendingStack 模式
  private classes = new Map<string, EntityClass>();     // classDef 收集（追加逻辑，复用已有 classNode，对齐 er-db.ts:330-348）
  private subGraphLookup = new Map<string, ErSubGraph>();  // subgraph 收集（供收尾阶段计算 parentId）
  private entityAppliedClasses = new Map<string, string[]>();  // setClass 记录 entityId → classNames（供收尾阶段合并到 cssClasses，对齐 er-db.ts:356-374）
  private subCount = 0;

  // 10 个 yy 方法（bind this）
  public addEntity(name: string, alias?: string): EntityNode;
  public addAttributes(entityName: string, attribs: InputAttribute[]): void;
  public addRelationship(entA: string, rolA: string, entB: string, rSpec: RelSpec): void;
  public setDirection(dir: string): void;
  public addCssStyles(ids: string[], styles: string[]): void;
  public addClass(ids: string[], style: string[]): void;      // 追加逻辑：复用已有 classNode，push 到 styles/textStyles（对齐 er-db.ts:330-348）
  public setClass(ids: string[], classNames: string[]): void;  // 记录 entityId → classNames 到 entityAppliedClasses Map（供收尾阶段合并）
  public addSubGraph(_id: { text: string }, list: SubGraphListItem[], _title: SubGraphTitle): string;  // makeUniq 去重 + leaveScope pop scope
  public setAccTitle(title: string): void;
  public setAccDescription(desc: string): void;

  // subgraph 嵌套管理（jison subgraphStart 显式调用）
  public enterScope(): void;   // push 新空 scope 到 pendingStack（jison subgraphStart 调用）

  // 3 个公共属性（jison 引用）
  public subgraphDepth = 0;    // 普通数字属性，jison 直接 ++/--，用于 direction 双路径判断（不触发 enterScope）
  public readonly Cardinality = CARDINALITY;
  public readonly Identification = IDENTIFICATION;

  // 内部方法
  private pushBlock(block: ErRecognizedBlock): void;
  private leaveScope(): ErRecognizedBlock[];   // addSubGraph 调用时 pop scope（前置不变量校验）
  private makeUniq(subGraph: ErSubGraph, allSubgraphs: ErSubGraph[]): { nodes: string[] };  // 前置 subgraph 节点去重
  private getCompiledStyles(cssClasses: string): string[];  // 前置 classDef 编译样式计算（对齐 er-db.ts:275-287）
  private finalizeBlocks(): void;  // 收尾阶段：①合并 entityAppliedClasses 到 cssClasses ②计算 cssCompiledStyles ③计算 parentId（无嵌套死代码）

  public getBlocks(): readonly ErRecognizedBlock[];  // 前置不变量校验：pendingStack 深度=1；内部先调用 finalizeBlocks() 完成收尾回填，再返回 pendingStack[0]
}
```

### ErRecognizer 类签名

```typescript
export class ErRecognizer implements IBlockRecognizer {
  recognize(code: string): readonly ErRecognizedBlock[];
}
```

## 用户交互设计

本模块为序列化层内部组件，无直接用户交互。用户交互体现在：
- **代码编辑器输入**：用户在代码编辑器输入 erDiagram 代码 → 触发 recognize → 产出 Block 流
- **错误提示**：jison 语法错误通过 ParseError 报告给用户（行号/列号/错误信息）
- **批量输入**：从文件/剪贴板导入代码 → recognize → Block 流

## 数据流转设计

### parse 方向（代码 → Block 流）

```
1. 代码字符串（含 frontmatter/指令/注释）
   ↓ preprocessCode（替换为等长换行，保持行号一致）
2. 预处理后代码
   ↓ erJisonParser.parse（yy=ErRecognizerCollector）
3. jison 解析过程
   ├─ yy.addEntity(name, alias) → 累积到 currentEntity（暂存，等 addAttributes 完成）
   ├─ yy.addAttributes(entityName, attribs) → reverse 后逐个 → 累积到 currentEntity.attributes[]
   ├─ yy.addRelationship(entA, rolA, entB, rSpec) → 产出 ErRelationshipBlock（完整字段，无需收尾回填），pushBlock 到栈顶 scope
   ├─ yy.addSubGraph(_id, list, _title) → makeUniq 去重 → 产出 ErSubgraphOpenBlock（parentId 暂空，收尾回填）+ enterScope + 打包 [open, ...childBlocks, close] push 到外层 scope
   ├─ yy.addClass(ids, style) → 产出 ErClassDefBlock + 更新 classes Map，pushBlock
   ├─ yy.setClass(ids, classNames) → 产出 ErClassApplyBlock（每个 id 一个），pushBlock
   ├─ yy.addCssStyles(ids, styles) → 产出 ErStyleBlock（每个 id 一个），pushBlock
   ├─ yy.setDirection(dir) → 产出 ErDirectionBlock，pushBlock
   ├─ yy.setAccTitle(title) → 产出 ErAccTitleBlock，pushBlock
   └─ yy.setAccDescription(desc) → 产出 ErAccDescriptionBlock，pushBlock
4. getBlocks() 调用 → finalizeBlocks() 收尾阶段：
   a. 合并 entityAppliedClasses 到 entity Block 的 cssClasses（'default' + setClass 应用的 classNames，对齐 er-db.ts:356-374）
   b. 遍历 entity Block：用 classes Map 基于**合并后的 cssClasses** 计算 cssCompiledStyles 回填（对齐 er-db.ts:275-287）
   c. 遍历 entity/subgraph-open Block：用 subGraphLookup 计算 parentId 回填（无嵌套死代码，嵌套 subgraph parentId 由 addSubGraph 调用时的 pendingStack 结构天然确定）
5. 返回 ErRecognizedBlock[]（pendingStack[0]）
   ↓ 传递给模块2（Converter）
```

### serialize 方向（Block 流 → 代码）

本模块仅负责 parse 方向。serialize 方向由模块2（Converter.serializeBlock 产出 Block）+ 模块3（Assembler 栈式拼装）负责。

### 关键不变量

1. **pendingStack 深度**：解析结束时必须为 1（顶层 scope），否则抛出"unclosed subgraph"错误
2. **subgraph 配对**：ErSubgraphOpenBlock.subgraphId 必须与对应 ErSubgraphCloseBlock.subgraphId 匹配（LIFO 顺序）
3. **attribute 顺序**：addAttributes 内部 reverse 后逐个添加，最终 attributes[] 顺序与源码顺序一致
4. **relationship 端点保留原始 name**：Recognizer 不替换 entityA/entityB 为 entity.id，保留原始 name 供 Converter 映射
5. **cssCompiledStyles 收尾回填**：解析阶段不计算，收尾阶段（getBlocks）统一回填，保证 classes Map 完整
6. **makeUniq 前置**：subgraph-open Block.nodes 已去重，Converter 无需重复处理
7. **subgraphStart 显式触发 enterScope**：jison 通过 subgraphStart 非终结符显式调用 `yy.enterScope()`（对齐 flow.jison line 394-396 模式），不能通过 subgraphDepth getter/setter 拦截（jison yy 浅拷贝约束）。subgraphDepth 作为普通数字属性仅用于 direction 双路径判断（subgraphDepth=0 时走 yy.setDirection，>0 时作为 list 一部分传给 addSubGraph），与 pendingStack 并行维护
8. **addClass 追加逻辑**：classes Map 复用已有 classNode，push 到 styles/textStyles（对齐 er-db.ts:330-348），同一 className 多次定义时累积而非覆盖
9. **setClass 合并到 cssCompiledStyles**：setClass 记录 entityId → classNames 到 entityAppliedClasses Map，finalizeBlocks 时合并到 entity Block 的 cssClasses（'default' + 应用的 classNames），确保 cssCompiledStyles 包含 setClass 应用的样式（对齐 er-db.ts:356-374）

## L2 子功能划分

| L2 子功能 | 职责 | 文件 | 优先级 |
|----------|------|------|--------|
| L2-1 | ErRecognizedBlock 类型定义（10 种 BlockType + ErAttributeBlock 子接口） | recognizer/types.ts（修改） | P0 |
| L2-2 | ErDBYY 接口定义（含 enterScope 方法） | parser/er/types.ts（修改） | P0 |
| L2-3 | ErRecognizerCollector 类（10 yy 方法 + enterScope + pendingStack + 两阶段处理 + addClass 追加 + setClass 记录映射） | recognizer/er-recognizer.ts（新增） | P0 |
| L2-4 | ErRecognizer 类 | recognizer/er-recognizer.ts（新增） | P0 |
| L2-5 | RecognizerRegistry 注册 | recognizer/index.ts（修改） | P0 |
| L2-6 | parse-dispatcher 路由切换 | parse-dispatcher.ts（修改，模块3完成后执行） | P1 |
| L2-7 | 收尾阶段回填逻辑（合并 entityAppliedClasses → cssCompiledStyles → parentId） | recognizer/er-recognizer.ts（新增） | P0 |
| L2-8 | er.jison 修改：新增 subgraphStart 非终结符，显式调用 `yy.enterScope()`（对齐 flow.jison line 394-396） | jison/er.jison（修改） | P0 |
| L2-9 | er-parser.js 重新编译：由 er.jison 重新编译生成 | parser/jison/er-parser.js（重新编译） | P0 |
| L2-10 | er.jison 修改：start 规则前加 opt_newlines 递归产生式，允许 ER_DIAGRAM 关键字前有 NEWLINE token（对齐 flow.jison graphConfig 设计模式）。修复 preprocessCode "frontmatter 替换为等长换行" 契约与 er.jison start 规则不允许开头 NEWLINE 的冲突 | jison/er.jison（修改） | P0 |
| L2-11 | er-parser.js 重新编译：由 er.jison（含 opt_newlines）重新编译生成 | parser/jison/er-parser.js（重新编译） | P0 |

## 验证清单

实现完成后需验证：
- [x] `pnpm --filter @mermaid2aichat/serializer typecheck` 通过
- [x] `pnpm --filter @mermaid2aichat/serializer test` 通过（含 er-recognizer 单元测试，1116/1116 通过）
- [ ] grep `erDiagram` 在 parse-dispatcher.ts 走新路径（recognize → converter）— 待 Task #21 接入
- [x] ErRecognizedBlock 联合类型覆盖全部 10 种 BlockType
- [x] ErRecognizerCollector 实现 10 个 yy 方法 + enterScope 方法 + 3 个公共属性
- [x] subgraph 嵌套 indent 累加正确（深度 × 2）
- [x] relationship 端点保留原始 name（不替换为 entity.id）
- [x] attribute 顺序与源码一致（reverse 后）
- [x] pendingStack 不变量校验（深度=1）
- [x] makeUniq 前置：subgraph-open Block.nodes 已去重
- [x] cssCompiledStyles 收尾回填：entity Block 携带已编译样式
- [x] parentId 收尾回填：entity/subgraph-open Block 携带父子关系
- [x] subgraphStart 显式触发 enterScope（jison yy 浅拷贝约束，不能用 getter/setter 拦截）
- [x] addClass 追加逻辑：同一 className 多次定义时 styles/textStyles 累积（对齐 er-db.ts:330-348）
- [x] setClass 合并到 cssCompiledStyles：`class A,B className1` 语句应用的样式出现在 entity Block.cssCompiledStyles 中（对齐 er-db.ts:356-374）
- [x] finalizeBlocks 无嵌套 subgraph parentId 死代码
- [x] frontmatter 处理：`---\ntitle: Test\n---\nerDiagram\nA\n` 解析正常，er.jison start 规则允许开头 NEWLINE

## 评审记录

- **评审时间**: 2026-07-07 01:25
- **评审结论**: 用户确认方案B（完整增强）
- **推荐方案**: 方案B（完整增强）
- **修订历史**:
  - 2026-07-07 01:25：初始设计，用户确认方案B
  - 2026-07-07 14:30：设计偏差修订（实现中发现，回设计阶段）
    - **偏差1（jison yy 浅拷贝）**：subgraphDepth getter/setter 拦截机制因 jison parser 浅拷贝 this.yy 到 sharedState.yy 而失效，accessor 被复制为普通值属性。修订为 subgraphStart 非终结符显式调用 `yy.enterScope()`（对齐 flow.jison 模式），subgraphDepth 保留为普通数字属性仅用于 direction 双路径判断。涉及文件清单新增 er.jison + er-parser.js，L2 新增 L2-8/L2-9。
    - **偏差2（addClass 覆盖而非追加）**：子Agent 审查发现 addClass 直接 `this.classes.set(id, classNode)` 覆盖，er-db.ts:330-348 是追加逻辑（复用已有 classNode，push 到 styles/textStyles）。修订为追加逻辑，关键不变量新增第 8 项。
    - **偏差3（setClass 不更新 cssClasses）**：子Agent 审查发现 setClass 只产出 ErClassApplyBlock，不更新 entity Block.cssClasses，导致 cssCompiledStyles 缺失 setClass 应用的样式。修订为 setClass 记录 entityId → classNames 到 entityAppliedClasses Map，finalizeBlocks 时合并到 cssClasses 再计算 cssCompiledStyles。关键不变量新增第 9 项，finalizeBlocks 步骤改为三步（合并 → 计算 cssCompiledStyles → 计算 parentId）。
    - **偏差4（嵌套 subgraph parentId 死代码）**：子Agent 审查发现 finalizeBlocks 中 783-787 行的嵌套 subgraph parentId 处理是死代码（makeUniq 已过滤嵌套 subgraph id）。修订为删除死代码，嵌套关系由 addSubGraph 调用时的 pendingStack 结构天然确定。
  - 2026-07-07 15:20：设计偏差修订（frontmatter 架构缺陷，回设计阶段）
    - **偏差5（er.jison start 规则不允许开头 NEWLINE）**：实现中发现 preprocessCode 把 frontmatter 替换为等长换行 `\n\n\n`（保持行号一致契约），但 er.jison 的 start 规则 `start : 'ER_DIAGRAM' document 'EOF'` 不允许开头有 NEWLINE token，导致 parser 报错 "Expecting 'ER_DIAGRAM', got 'NEWLINE'"。对比 flow.jison 的 `graphConfig : SPACE graphConfig | NEWLINE graphConfig | ...` 显式允许开头 NEWLINE。修订为 er.jison start 规则前加 opt_newlines 递归产生式消化开头 NEWLINE（对齐 flow.jison 设计模式），保持 preprocessCode "行号一致" 契约不变。涉及文件清单新增 er.jison 修改 + er-parser.js 重新编译，L2 新增 L2-10/L2-11。用户评审选择方案A（修改 er.jison）而非方案B（修改 preprocessCode 直接 strip frontmatter，破坏行号一致契约）。
  - 2026-07-07 15:20：实现完成，全部验证通过
