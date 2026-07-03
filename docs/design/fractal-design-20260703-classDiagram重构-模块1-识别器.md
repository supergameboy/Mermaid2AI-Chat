# classDiagram 重构 — 模块1：识别器（Recognizer）

## 状态

[未执行] — 设计阶段，待用户评审

## 模块信息

- **模块名称**: 识别器（Recognizer）
- **所属层级**: L1 模块1（范式A三层架构的第一层）
- **开始时间**: 2026-07-03 07:42 (Asia/Shanghai)
- **职责**: jison yy 适配器，产出 ClassRecognizedBlock[] 流（保留 sourceLine/rawText/indent）
- **依赖**: 无（底层）
- **下游消费者**: 模块2（转换器 Converter）

## L1 设计分析

### 设计目标

将 classDiagram 的代码字符串解析为 ClassRecognizedBlock[] 流，对齐 flowchart-recognizer 的架构模式，为模块2（Converter）提供统一的 Block 输入。

### 输入输出契约

```
输入: classDiagram 代码字符串
输出: ClassRecognizedBlock[]（联合类型，每种 Block 携带 type/sourceLine/rawText/indent）
```

### 参考样板

`packages/serializer/src/recognizer/flowchart-recognizer.ts`（范式A已实现）

### 关键设计点

#### 设计点1：member/annotation 如何表达？

classDiagram.jison 中 member 是 class 体的一部分（`classIdentifier STRUCT_START members STRUCT_STOP`），jison 一次性调用 `yy.addMembers(className, members)` 传入成员数组。这与 flowchart 的 subgraph（独立 statement 包含其他 statement）不同。

两种表达方式：
- **平铺模式**：member/annotation 作为独立 Block（class-member/class-annotation），平铺在 class Block 之后，Converter 按 classId 关联
- **嵌套模式**：class Block 携带 members[] 子数组，保留 class 体语义

#### 设计点2：namespace 嵌套如何管理？

ClassDB 的 addNamespace/popNamespace 是配对调用（jison grammar 保证），不存在 flowchart addSubGraph 的顺序倒置问题。但为保持 indent 累加语义（嵌套深度 × 2），仍可复用 pendingStack 栈结构。

#### 设计点3：LOLLIPOP 关系如何处理？

jison addRelation 中，若 type1/type2 为 LOLLIPOP，会自动生成 interface 节点（替换 id1/id2 为 `interface${N}`）。Recognizer 应保留原始 id1/id2，由 Converter 决定是否生成 interface 节点。

#### 设计点4：关系类型如何双向对称？

jison relation 产生式产出 `{type1, type2, lineType}` 三元组。Recognizer 应保留这三元组，由 Converter 在 parse 时映射为 ClassRelationType，在 serialize 时反向映射回三元组。

## 技术调研结论

### flowchart-recognizer 核心模式

1. **pendingStack 单数组机制**：`pendingStack: Block[][] = [[]]`，enterScope push 新 scope，addSubGraph pop 栈顶 scope 作为 childBlocks 并打包 [openBlock, ...childBlocks, closeBlock] push 到外层 scope
2. **RecognizerCollector 实现 yy 接口**：jison 调用 yy.addXxx 时，Collector 产出 Block 并 pushBlock 到栈顶 scope
3. **15 种 BlockType 分 5 类**：产出型（vertex/edge/subgraph-open）/指令型（class-apply/style/linkStyle）/全局指令型（classDef/click/direction/title/accTitle/accDescription）/格式保留型（comment/blank）/结构型（subgraph-close）
4. **sourceLine 恒为 undefined**：jison 适配器模式不提供行号；rawText 在 parse 方向为空字符串，serialize 方向由 Converter 生成
5. **indent 由嵌套深度推断**：subgraph 嵌套深度 × 2

### classDiagram.jison 关键差异

1. **ClassDB yy 方法清单（22 项）**：addClass/setClassLabel/addAnnotation/addMember/addMembers/addRelation/addNote/addNamespace/popNamespace/addClassesToNamespace/defineClass/setCssClass/setCssStyle/setLink/setTooltip/setClickEvent/setDirection/setAccTitle/setAccDescription/cleanupLabel/relationType/lineType
2. **namespace 栈管理**：addNamespace push qualifiedId，popNamespace pop；resolveQualifiedId 基于栈顶拼接；点分名称自动建中间祖先
3. **member 递归逆序压栈**：jison members 产生式 `MEMBER members { push }` 逆序，addMembers 内部 reverse 后逐个 addMember
4. **LOLLIPOP 特殊处理**：addRelation 中若 type1/type2 为 LOLLIPOP，替换 id 为 `interface${N}` 并 addInterface
5. **note 仅 2 种形式**：`note "text"`（独立）/ `note for ClassName "text"`（绑定类），不支持方位语法
6. **%% 注释在 lex 层 skip**：不进入 statement，无需 comment block

## 三套设计方案

### 方案A：完全套用 flowchart-recognizer 模式（保守稳健型）

**设计理念**：完全模仿 FlowchartRecognizer 结构，member/annotation 作为独立 Block 平铺。

**BlockType 清单（17 种）**：
- 产出型（6 种）：class / class-member / class-annotation / annotation / relation / note
- 结构型（2 种）：namespace-open / namespace-close
- 指令型（2 种）：class-apply / style
- 全局指令型（5 种）：classDef / click / direction / accTitle / accDescription
- 格式保留型（0 种）：classDiagram 无 comment/blank block（%% 注释 lex 层 skip）

**member 表达**：平铺为独立 class-member Block，携带 classId 关联

**namespace 管理**：复用 pendingStack 机制（与 flowchart subgraph 一致）

**LOLLIPOP 处理**：Recognizer 保留原始 id1/id2，Converter 决定是否生成 interface 节点

**优势**：
- 与 flowchart-recognizer 结构完全一致，维护成本最低
- Block 类型设计简单，每个 Block 只携带扁平字段
- Converter 可复用 flowchart 的 Block 处理模式

**劣势**：
- member 平铺导致 class 与 member 的关联需要 Converter 按 classId 推断
- serialize 时需要按 classId 重新分组 member Block，重组为 class 体
- 丢失 class 体语义（class 定义与其成员在 Block 流中分离）

**适用场景**：优先追求架构一致性，不介意 Converter 逻辑略复杂

### 方案B：套用模式 + class 专用优化（平衡优化型，推荐）

**设计理念**：套用 flowchart-recognizer 的 pendingStack/Collector 模式，但针对 class 文法特性优化：class Block 携带 members[] 子数组保留 class 体语义。

**BlockType 清单（12 种）**：
- 产出型（4 种）：class（携带 members[]/annotations[]/genericType/stereotype 子字段）/ relation / note / namespace-open
- 结构型（1 种）：namespace-close
- 指令型（2 种）：class-apply / style
- 全局指令型（5 种）：classDef / click / direction / accTitle / accDescription
- 格式保留型（0 种）：无

> 计数校验：4 + 1 + 2 + 5 + 0 = 12 种

**member 表达**：class Block 携带 members[] 子数组，每个 member 携带 memberText/memberKind(annotations/method/attribute)/visibility/classifier

**namespace 管理**：复用 pendingStack 机制（与 flowchart subgraph 一致），addNamespace 产出 namespace-open Block，popNamespace 产出 namespace-close Block

**LOLLIPOP 处理**：Recognizer 保留原始 id1/id2，Converter 决定是否生成 interface 节点

**关系类型双向对称**：RelationBlock 携带 type1/type2/lineType 三元组，Converter 在 parse 时映射为 ClassRelationType，serialize 时反向映射

**优势**：
- 兼顾架构一致性（pendingStack/Collector 模式）和 class 文法特性（class 体语义）
- Block 语义贴近 class 文法，Converter 逻辑清晰（无需按 classId 重新分组）
- serialize 时直接从 class.members[] 产出 member 代码，无需重组

**劣势**：
- class Block 结构比 flowchart vertex Block 复杂（携带 members[]/annotations[] 子数组）
- 与 flowchart 的"每个语义单元独立 Block"模式略有差异

**适用场景**：追求架构一致性的同时保留 class 文法语义，平衡一致性和清晰度

### 方案C：完全重新设计 Block 类型（前沿创新型）

**设计理念**：不套用 flowchart-recognizer，重新设计 class 专用的 Block 体系，引入"语义 Block"概念。

**BlockType 清单（语义化）**：
- ClassBlock：携带完整类定义（className/genericType/stereotype/annotations[]/members[]/cssClasses[]/styles[]/link/clickEvent）
- RelationBlock：携带完整关系（sourceId/targetId/type1/type2/lineType/cardinality1/cardinality2/label）
- NoteBlock：携带 text/classId
- NamespaceBlock：携带 namespaceId/label/classes[]/nestedNamespaces[]（递归嵌套）
- ClassDefBlock / ClickBlock / DirectionBlock / AccTitleBlock / AccDescriptionBlock

**member 表达**：ClassBlock.members[] 子数组（与方案B类似，但整个 Block 体系重新设计）

**namespace 管理**：NamespaceBlock 递归嵌套（classes[]/nestedNamespaces[]），不用 pendingStack

**优势**：
- Block 语义最贴近 class 文法，Converter 逻辑最简单
- namespace 递归嵌套表达直观

**劣势**：
- 与 flowchart-recognizer 模式完全不一致，违反"对齐范式A"决策
- Block 类型设计复杂，需要独立的 ClassBlockType 枚举和 ClassRecognizedBlock 联合类型
- 无法复用 flowchart 的 Converter/Assembler 模式
- pendingStack 机制被废弃，namespace 递归嵌套难以处理 indent 累加

**适用场景**：不推荐（违反用户已确认的"套用范式A"决策）

## L1 决策记录

| 时间戳 | 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|--------|--------|-------|-------|-------|----------|----------|
| 07:48 | member/annotation 表达方式 | 完全套用flowchart模式（member平铺） | 套用模式+class优化（class携带members[]） | 重新设计Block体系 | 方案B | 兼顾架构一致性（pendingStack/Collector 模式）和 class 文法特性（class 体语义），Converter 逻辑清晰，serialize 时直接从 class.members[] 产出 member 代码无需重组 |

## 文件清单（基于方案B）

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/recognizer/types.ts` | 修改 | **泛型化 RecognizedBlock 基接口** 为 `RecognizedBlock<TBlockType extends string = FlowchartBlockType>`（验证后修订 [一-5] 架构缺陷修复，影响 flowchart 需回归测试）；新增 ClassBlockType 枚举（12 种）、ClassRecognizedBlock 联合类型、12 种 Block 接口（各 extends RecognizedBlock<ClassBlockType>）、ClassMemberBlock 子接口；ClassBlock 含 `annotations: readonly string[]` 字段（验证后修订 [一-2] 数据流断裂修复，对齐 ClassBoxFlowNode.data.annotations） | packages/serializer/src/recognizer |
| `packages/serializer/src/recognizer/class-recognizer.ts` | 新增 | ClassRecognizer + ClassRecognizerCollector，实现 ClassDB yy 接口（22 个方法），pendingStack 管理 namespace 嵌套 | packages/serializer/src/recognizer |
| `packages/serializer/src/recognizer/index.ts` | 修改 | recognizerMap 新增 `['classDiagram', new ClassRecognizer()]`；recognize 返回类型泛化为 `readonly FlowchartRecognizedBlock[] \| readonly ClassRecognizedBlock[]` | packages/serializer/src/recognizer |
| `packages/serializer/src/parser/class/class-db.ts` | 修改 | 新增 ClassDBYY 接口（参考 FlowDBYY），作为 ClassRecognizerCollector 实现的契约；现有 ClassDB 类保持不变（老路径仍用，模块3完成后删除） | packages/serializer/src/parser/class |

**模块边界**：所有改动在 `packages/serializer/src` 内，不跨包。新增 class-recognizer.ts 为纯解析逻辑，不引用 React/DOM/server。

## 调用路径

```
代码字符串
  ↓ preprocessCode（清理 frontmatter/指令/注释，保持行号一致）—— 复用 detector/preprocessor.ts
  ↓ classJisonParser.parse（yy=ClassRecognizerCollector）—— 复用 parser/jison/class-parser.js
  ↓ ClassRecognizerCollector.yy.addXxx → pushBlock 到 pendingStack 栈顶 scope
  ↓ namespace 嵌套：addNamespace 产出 namespace-open Block + enterScope；popNamespace 产出 namespace-close Block + leaveScope
  ↓ getBlocks() 返回 ClassRecognizedBlock[]（前置不变量校验：pendingStack 深度=1）
  ↓ 传递给模块2（Converter）
```

**跨模块调用点**：
- class-recognizer → detector/preprocessor.ts（preprocessCode，复用）
- class-recognizer → parser/jison/class-parser.js（jison parser，复用）
- class-recognizer → parser/class/class-db.ts（ClassDBYY 接口契约，新增）
- recognizer/index.ts → class-recognizer.ts（注册）
- parse-dispatcher.ts → recognizer/index.ts（recognize 入口，路由切换）

## 接口签名

### ClassBlockType 枚举（12 种）

```typescript
export type ClassBlockType =
  // 产出型（4 种）
  | 'class' | 'relation' | 'note' | 'namespace-open'
  // 结构型（1 种）
  | 'namespace-close'
  // 指令型（2 种）
  | 'class-apply' | 'style'
  // 全局指令型（5 种）
  | 'classDef' | 'click' | 'direction' | 'accTitle' | 'accDescription';
```

### 基接口泛型化（验证后修订：[一-5] 架构缺陷修复）

**问题**：当前 `RecognizedBlock` 基接口的 `type` 字段写死为 `FlowchartBlockType`，导致：
1. `ClassRecognizedBlock` 联合类型的各成员无法 `extends RecognizedBlock`（type 字段类型不兼容）
2. `IModelBlockConverter<TBlock extends RecognizedBlock>` 约束 `ClassBlock` 不满足
3. `BlockConvertError.block: FlowchartRecognizedBlock` 写死类型，无法承载 class block
4. `IAssembler.assemble(blocks: readonly FlowchartRecognizedBlock[])` 写死类型，class 不兼容

**修复方案**：泛型化 `RecognizedBlock` 基接口为 `RecognizedBlock<TBlockType extends string = FlowchartBlockType>`，对齐 flowchart 命名模式（RecognizedBlock 基接口 + FlowchartRecognizedBlock 联合类型），class 复用同一基接口 + ClassRecognizedBlock 联合类型。

```typescript
/**
 * 识别块基接口（泛型化，覆盖 flowchart/class/未来其他 diagram）。
 *
 * 泛型化原因：原 RecognizedBlock.type 写死为 FlowchartBlockType，
 * class 的 Block 无法 extends RecognizedBlock（type 字段类型不兼容），
 * 导致 IModelBlockConverter<TBlock extends RecognizedBlock> 约束 ClassBlock 不满足。
 *
 * 泛型化方案：RecognizedBlock<TBlockType extends string = FlowchartBlockType>
 * - flowchart: 各 Block extends RecognizedBlock<FlowchartBlockType>（默认参数，向后兼容，flowchart 各 Block extends 无需改）
 * - class: 各 Block extends RecognizedBlock<ClassBlockType>（显式传 ClassBlockType）
 *
 * 影响范围：recognizer/types.ts 修改 RecognizedBlock 定义（影响 flowchart，需回归测试）
 */
export interface RecognizedBlock<TBlockType extends string = FlowchartBlockType> {
  readonly type: TBlockType;
  /** 原始行号（恒为 undefined，jison 适配器模式不提供行号） */
  readonly sourceLine: number | undefined;
  /** 原始行文本（parse 方向为空字符串，serialize 方向由 Converter 生成） */
  readonly rawText: string;
  /** 缩进空格数（namespace 嵌套深度 × 2） */
  readonly indent: number;
}

// class 各具体 Block（ClassBlock/RelationBlock/NoteBlock/...）extends RecognizedBlock<ClassBlockType>
// ClassRecognizedBlock 是联合类型（见下文「联合类型」章节），不是接口
```

### 产出型 Block（4 种）

```typescript
/** 类成员子结构（class Block 内嵌） */
export interface ClassMemberBlock {
  readonly memberText: string;               // 原始成员文本（未解析，保留可见性/classifier/泛型）
  readonly memberKind: 'annotation' | 'method' | 'attribute';  // 由 <<>> / 含) / 其他 判定
}

/** 类定义 Block（携带 members[] 子数组保留 class 体语义） */
export interface ClassBlock extends RecognizedBlock<ClassBlockType> {
  readonly type: 'class';
  readonly classId: string;                  // 类名（含泛型 ~T~，由 Converter 拆分）
  readonly label: string | undefined;        // class Name [Label] 的 Label
  readonly stereotype: string | undefined;   // 行内注解 <<interface>> 等
  readonly annotations: readonly string[];   // 行外注解 <<annotation>> 列表（验证后修订 [一-2]：对齐 ClassBoxFlowNode.data.annotations，由 addAnnotation 产出）
  readonly members: readonly ClassMemberBlock[];      // 类体成员（属性/方法/注解）
  readonly cssClasses: readonly string[];    // :::cssClass 简写应用的 CSS 类
}

/** 关系 Block（双向对称，携带 type1/type2/lineType 三元组） */
export interface RelationBlock extends RecognizedBlock<ClassBlockType> {
  readonly type: 'relation';
  readonly sourceId: string;                 // 原始 id1（LOLLIPOP 不替换，由 Converter 决定）
  readonly targetId: string;                 // 原始 id2（LOLLIPOP 不替换）
  readonly relationType1: number | 'none';   // 起点关系类型（0=AGGREGATION,1=EXTENSION,2=COMPOSITION,3=DEPENDENCY,4=LOLLIPOP,'none'=无）
  readonly relationType2: number | 'none';   // 终点关系类型
  readonly lineType: number;                 // 0=LINE, 1=DOTTED_LINE
  readonly cardinality1: string | undefined; // 左基数 "1"（STR）
  readonly cardinality2: string | undefined; // 右基数 "many"（STR）
  readonly label: string | undefined;        // 关系标签 : label（cleanupLabel 后）
}

/** 注释 Block（note "text" / note for ClassName "text"） */
export interface NoteBlock extends RecognizedBlock<ClassBlockType> {
  readonly type: 'note';
  readonly text: string;                     // note 文本
  readonly classId: string | undefined;      // note for ClassName 的 ClassName；独立 note 为 undefined
}

/** namespace 开启 Block（addNamespace 产出） */
export interface NamespaceOpenBlock extends RecognizedBlock<ClassBlockType> {
  readonly type: 'namespace-open';
  readonly namespaceId: string;              // qualifiedId（点分名称 A.B.C，保留原始字符串）
  readonly label: string | undefined;        // namespace Name [Label] 的 Label
}
```

### 结构型 Block（1 种）

```typescript
/** namespace 关闭 Block（popNamespace 产出，与 NamespaceOpenBlock.namespaceId 匹配） */
export interface NamespaceCloseBlock extends RecognizedBlock<ClassBlockType> {
  readonly type: 'namespace-close';
  readonly namespaceId: string;              // 与对应 NamespaceOpenBlock.namespaceId 匹配，用于 LIFO 校验
}
```

### 指令型 Block（2 种）

```typescript
/** CSS 类应用 Block（cssClass "Id1,Id2" className / class Name ::: className） */
export interface ClassApplyBlock extends RecognizedBlock<ClassBlockType> {
  readonly type: 'class-apply';
  readonly classIds: readonly string[];      // 应用 CSS 类的类名列表（逗号拆分）
  readonly className: string;                // CSS 类名
}

/** 内联样式 Block（style Id style1,style2） */
export interface StyleBlock extends RecognizedBlock<ClassBlockType> {
  readonly type: 'style';
  readonly classId: string;                  // 应用样式的类名
  readonly styles: readonly string[];        // 样式列表（逗号拆分）
}
```

### 全局指令型 Block（5 种）

```typescript
/** CSS 类定义 Block（classDef name style1,style2） */
export interface ClassDefBlock extends RecognizedBlock<ClassBlockType> {
  readonly type: 'classDef';
  readonly className: string;                // CSS 类名
  readonly styles: readonly string[];
  readonly textStyles: readonly string[];    // 含 color 的样式同时加入 textStyles
}

/** 交互 Block（click/href/link/callback，13 种 jison 变体合并） */
export interface ClickBlock extends RecognizedBlock<ClassBlockType> {
  readonly type: 'click';
  readonly classId: string;
  readonly functionName: string | undefined;  // click call funcName
  readonly functionArgs: string | undefined;  // click call funcName(args)
  readonly link: string | undefined;          // click href url / link url
  readonly linkTarget: string | undefined;    // _self/_blank/_parent/_top
  readonly tooltip: string | undefined;       // tooltip
}

/** 方向 Block（direction TB/BT/RL/LR） */
export interface ClassDirectionBlock extends RecognizedBlock<ClassBlockType> {
  readonly type: 'direction';
  readonly dir: FlowchartDirection;          // TB/BT/RL/LR
}

/** 无障碍标题 Block（accTitle: text） */
export interface ClassAccTitleBlock extends RecognizedBlock<ClassBlockType> {
  readonly type: 'accTitle';
  readonly accTitle: string;
}

/** 无障碍描述 Block（accDescr: text / accDescr { multiline }） */
export interface ClassAccDescriptionBlock extends RecognizedBlock<ClassBlockType> {
  readonly type: 'accDescription';
  readonly accDescription: string;           // 多行内容保留原始换行
}
```

### 联合类型

```typescript
export type ClassRecognizedBlock =
  | ClassBlock | RelationBlock | NoteBlock | NamespaceOpenBlock | NamespaceCloseBlock
  | ClassApplyBlock | StyleBlock
  | ClassDefBlock | ClickBlock | ClassDirectionBlock | ClassAccTitleBlock | ClassAccDescriptionBlock;
```

### ClassRecognizerCollector 类签名

```typescript
/**
 * ClassDB yy 适配器，jison 调用 yy.addXxx 时产出 ClassRecognizedBlock 并 pushBlock 到 pendingStack 栈顶 scope。
 * 参考 FlowchartRecognizerCollector 结构，复用 pendingStack 机制管理 namespace 嵌套。
 */
class ClassRecognizerCollector implements ClassDBYY {
  private pendingStack: ClassRecognizedBlock[][] = [[]];  // 决策：复用 flowchart pendingStack 模式
  private namespaceStack: string[] = [];                  // qualifiedId 栈（用于 resolveQualifiedId）

  // 22 个 yy 方法（bind this）
  public addClass(id: string): void;
  public setClassLabel(id: string, label: string): void;
  public addAnnotation(className: string, annotation: string): void;
  public addMember(className: string, member: string): void;
  public addMembers(className: string, members: string[]): void;
  public addRelation(classRelation: ClassRelation): void;
  public addNote(text: string, className?: string): string;
  public addNamespace(id: string, label?: string): string;
  public popNamespace(): void;
  public addClassesToNamespace(id: string, classNames: string[], noteNames: string[]): void;
  public defineClass(ids: string[], style: string[]): void;
  public setCssClass(ids: string, className: string): void;
  public setCssStyle(id: string, styles: string[]): void;
  public setLink(ids: string, linkStr: string, target?: string): void;
  public setTooltip(ids: string, tooltip?: string): void;
  public setClickEvent(ids: string, functionName: string, functionArgs?: string): void;
  public setDirection(dir: string): void;
  public setAccTitle(title: string): void;
  public setAccDescription(desc: string): void;
  public cleanupLabel(label: string): string;
  public readonly relationType: typeof RELATION_TYPE;
  public readonly lineType: typeof LINE_TYPE;

  // 内部方法
  private pushBlock(block: ClassRecognizedBlock): void;
  private enterScope(): void;   // addNamespace 调用时 push 新 scope
  private leaveScope(): void;   // popNamespace 调用时 pop scope（前置不变量校验）

  public getBlocks(): readonly ClassRecognizedBlock[];  // 前置不变量校验：pendingStack 深度=1
}
```

### ClassRecognizer 类签名

```typescript
export class ClassRecognizer implements IBlockRecognizer {
  recognize(code: string): readonly ClassRecognizedBlock[];
}
```

## 用户交互设计

本模块为序列化层内部组件，无直接用户交互。用户交互体现在：
- **代码编辑器输入**：用户在代码编辑器输入 classDiagram 代码 → 触发 recognize → 产出 Block 流
- **错误提示**：jison 语法错误通过 ParseError 报告给用户（行号/列号/错误信息）
- **批量输入**：从文件/剪贴板导入代码 → recognize → Block 流

## 数据流转设计

### parse 方向（代码 → Block 流）

```
1. 代码字符串（含 frontmatter/指令/注释）
   ↓ preprocessCode（替换为等长换行，保持行号一致）
2. 预处理后代码
   ↓ classJisonParser.parse（yy=ClassRecognizerCollector）
3. jison 解析过程
   ├─ yy.addClass(id) → 累积到 currentClass（暂存，等 addMembers/addAnnotation 完成）
   ├─ yy.addMembers(className, members) → reverse 后逐个 addMember → 累积到 currentClass.members[]
   ├─ yy.addAnnotation(className, annotation) → 累积到 currentClass.annotations[] 或 stereotype
   ├─ yy.addRelation(classRelation) → 产出 RelationBlock，pushBlock 到栈顶 scope
   ├─ yy.addNote(text, className?) → 产出 NoteBlock，pushBlock 到栈顶 scope
   ├─ yy.addNamespace(id, label?) → 产出 NamespaceOpenBlock，pushBlock + enterScope
   ├─ yy.popNamespace() → leaveScope + 产出 NamespaceCloseBlock，pushBlock
   ├─ yy.addClassesToNamespace(id, classNames, noteNames) → 更新已产出 class/note Block 的 indent（+2）
   ├─ yy.defineClass(ids, style) → 产出 ClassDefBlock，pushBlock
   ├─ yy.setCssClass(ids, className) → 产出 ClassApplyBlock，pushBlock
   ├─ yy.setCssStyle(id, styles) → 产出 StyleBlock，pushBlock
   ├─ yy.setLink/setTooltip/setClickEvent → 产出 ClickBlock，pushBlock
   ├─ yy.setDirection(dir) → 产出 ClassDirectionBlock，pushBlock
   ├─ yy.setAccTitle/setAccDescription → 产出对应 Block，pushBlock
   └─ classStatement 完成（无 addMembers）→ 产出 ClassBlock（members=[]），pushBlock
4. getBlocks() 返回 ClassRecognizedBlock[]（pendingStack[0]）
   ↓ 传递给模块2（Converter）
```

### serialize 方向（Block 流 → 代码）

本模块仅负责 parse 方向。serialize 方向由模块2（Converter.serializeBlock 产出 Block）+ 模块3（Assembler 栈式拼装）负责。

### 关键不变量

1. **pendingStack 深度**：解析结束时必须为 1（顶层 scope），否则抛出"unclosed namespace"错误
2. **namespace 配对**：NamespaceOpenBlock.namespaceId 必须与对应 NamespaceCloseBlock.namespaceId 匹配（LIFO 顺序）
3. **memberKind 判定**：`<<...>>` → annotation；含 `)` → method；其他 → attribute（对齐 classDb.addMember 逻辑）
4. **LOLLIPOP 保留原始 id**：Recognizer 不替换 id1/id2，由 Converter 决定是否生成 interface 节点
5. **member 顺序**：addMembers 内部 reverse 后逐个 addMember，最终 members[] 顺序与源码顺序一致

## L2 子功能划分

| L2 子功能 | 职责 | 文件 | 优先级 |
|----------|------|------|--------|
| L2-1 | ClassRecognizedBlock 类型定义 | recognizer/types.ts（修改） | P0 |
| L2-2 | ClassDBYY 接口定义 | parser/class/class-db.ts（修改） | P0 |
| L2-3 | ClassRecognizerCollector 类 | recognizer/class-recognizer.ts（新增） | P0 |
| L2-4 | ClassRecognizer 类 | recognizer/class-recognizer.ts（新增） | P0 |
| L2-5 | RecognizerRegistry 注册 | recognizer/index.ts（修改） | P0 |
| L2-6 | parse-dispatcher 路由切换 | parse-dispatcher.ts（修改，模块3完成后执行） | P1 |

## 验证清单

实现完成后需验证：
- [ ] `pnpm --filter @mermaid2aichat/serializer typecheck` 通过
- [ ] `pnpm --filter @mermaid2aichat/serializer test` 通过（含 class-recognizer 单元测试）
- [ ] grep `classDiagram` 在 parse-dispatcher.ts 走新路径（recognize → converter）
- [ ] ClassRecognizedBlock 联合类型覆盖全部 12 种 BlockType（验证后修订 [一-1] 计数对齐）
- [ ] ClassRecognizerCollector 实现 22 个 yy 方法
- [ ] namespace 嵌套 indent 累加正确（深度 × 2）
- [ ] LOLLIPOP 关系保留原始 id1/id2
- [ ] member 顺序与源码一致（reverse 后）
- [ ] pendingStack 不变量校验（深度=1）

## 评审记录

- **评审时间**: 2026-07-03 07:48
- **评审结论**: 用户已通过 AskUserQuestion 确认方案B
- **推荐方案**: 方案B（套用模式 + class 专用优化）
- **修订历史**:
  - 2026-07-03 09:30 验证后修订（3 项）：
    - [一-1] ClassBlockType 计数修正：13 种 → 12 种（4 产出型 + 1 结构型 + 2 指令型 + 5 全局指令型 = 12）
    - [一-2] ClassBlock 新增 `annotations: readonly string[]` 字段，对齐 ClassBoxFlowNode.data.annotations（由 addAnnotation 产出，行外注解 <<annotation>> 列表）
    - [一-5] RecognizedBlock 基接口泛型化为 `RecognizedBlock<TBlockType extends string = FlowchartBlockType>`，各 class Block extends RecognizedBlock<ClassBlockType>，修复 IModelBlockConverter<TBlock extends RecognizedBlock> 约束 ClassBlock 不满足的架构缺陷
