# classDiagram 重构 — 模块3：装配器（Assembler）

## 状态

[部分执行] — L2-1~L2-6 已执行（2026-07-04 完成 typecheck + 1076 测试全通过），L2-7 老路径删除用户延后

## 模块信息

- **模块名称**: 装配器（Assembler）
- **所属层级**: L1 模块3（范式A三层架构的第三层）
- **开始时间**: 2026-07-03 08:10 (Asia/Shanghai)
- **职责**: 基于 ContextStack 栈式拼装代码，管理 namespace 嵌套缩进，产出最终 classDiagram 代码字符串
- **依赖**: 模块2（serialize 方向产出的 ClassRecognizedBlock[]，含 rawText/indent 字段）
- **下游消费者**: 序列化主入口（convertFromCanvas → assemble → 输出 mermaid 代码字符串）

## L1 设计分析

### 设计目标

实现 ClassRecognizedBlock[] → classDiagram 代码字符串的栈式拼装，对齐 flowchart-assembler 的架构模式，复用 ContextStack LIFO 校验机制，产出符合官方 mermaid 文法的代码。

### 输入输出契约

```
输入: ClassRecognizedBlock[]（来自模块2 serialize 方向，每个 Block 含 rawText/indent 字段）
输出: classDiagram 代码字符串（含 header + body）

代码结构：
classDiagram
direction TB                    ← 可选（顶层 direction 由 Converter 全局指令步骤产出 Block）
accTitle: text                  ← 可选
accDescr: text                  ← 可选
classDef name fill:#fff         ← 可选
cssClass "A,B" className        ← 可选
style A fill:#fff               ← 可选
click A callback "tooltip"      ← 可选
namespace Label {               ← 可选（嵌套）
  class Name {                  ← class 体
    +field: Type
    -method(): ReturnType
  }
  A <|-- B : label              ← relation
  note for A "text"             ← note
}
A <|-- B : label                ← 顶层 relation
note "text"                     ← 顶层独立 note
```

### 参考样板

`packages/serializer/src/assembler/flowchart-assembler.ts`（范式A已实现）

### 关键设计点

#### 设计点1：rawText 生成位置（Converter vs Assembler）

flowchart-assembler 模式：rawText 由 Converter.serializeBlock 生成，Assembler 仅做 `${indent}${block.rawText}` 拼接。Assembler 不关心 Block 内部结构，仅按 Block[] 顺序拼接。

替代方案：rawText 在 Assembler 生成，Converter 仅产出结构化 Block。但这会让 Assembler 耦合 Block 内部字段，违反单一职责。

**结论**：对齐 flowchart，rawText 由 Converter 生成（模块2已确认），Assembler 仅拼接。

#### 设计点2：ContextStack 复用 vs class 专用栈

flowchart-assembler 用 `ContextStack<{indent, subgraphId}>` 帧。class namespace 与 flowchart subgraph 嵌套结构一致，可复用。

三种策略：
- **策略A**：完全复制 flowchart ContextStack，新增 class-assembler.ts 内部用 `{indent, namespaceId}` 帧
- **策略B**：泛化 ContextStack 帧字段为 `{indent, scopeId}`，class/flowchart 共用同一实现
- **策略C**：class 专用栈，不复用 ContextStack

#### 设计点3：header 生成

classDiagram header 是固定字符串 `classDiagram`（无 direction 后缀，与 flowchart `flowchart TD` 不同）。**顶层 direction 由 Converter 全局指令步骤产出 DirectionBlock**（rawText=`direction TB`，indent=0），Assembler 仅拼接 Block，不在 header 处理 direction。

**[一-6-补] 修订（2026-07-04 L2-5 实现期发现 P0 偏差）**：
- 原方案「direction 在 class 内部用 `direction TB` 语句（作为 DirectionBlock），不在 header」语义模糊，被误解为"顶层 direction 不产出 Block"。
- 偏差根因：与模块2 设计点6 原方案「不再产出 DirectionBlock，由 assembler 处理 header」结合，导致顶层 direction 数据流断裂。
- 修订方案：顶层 direction 由 Converter 全局指令步骤产出 DirectionBlock（对齐老路径 serializeClass 行为 `classDiagram\n\ndirection LR\n`）；mermaid 官方 classDiagram 不支持 `classDiagram TB` header 语法，direction 必须作为独立行。

三种策略：
- **策略A**：assembler/index.ts 生成 header，与 flowchart 一致（`if (diagramType === 'classDiagram') header = 'classDiagram'`）
- **策略B**：ClassAssembler 类内部生成 header，对外暴露 assemble(blocks) → 完整代码
- **策略C**：header 也作为 Block 产出

#### 设计点4：缩进策略

flowchart-assembler：缩进由 `block.indent` 决定，ContextStack 仅做 LIFO 校验，不参与缩进计算。

class namespace 嵌套缩进：模块1已确认 `indent = 嵌套深度 × 2`，模块2 serialize 方向在 Block 上设置 indent。Assembler 直接用 `block.indent`，不重新计算。

#### 设计点5：Block[] 拼装顺序

flowchart-assembler：严格按 Block[] 原顺序遍历。Converter.serialize 通过 DFS 已把嵌套结构展平为带 indent 的线性 Block[]，Assembler 不重判嵌套关系。

class 同理：namespace-open/close 包裹子 Block，由模块2 DFS 展平，Assembler 顺序拼接。

#### 设计点6：错误处理

flowchart-assembler：栈 underflow、subgraphId 不匹配、栈未归零 → 直接 throw 程序错误（不 catch）。

class 同理：namespace 栈失配 → throw NamespaceStackError（程序错误不可包容，对齐 institution.md 第1.7条）。

#### 设计点7：老路径删除（模块3 完成后执行）

模块3 完成后，class 老路径全部删除（对齐 flowchart Stage 6 模式）：
- 删除 `packages/serializer/src/parser/class/class-db.ts`
- 删除 `packages/serializer/src/parser/class/class-parser.ts`
- 删除 `packages/serializer/src/serializer/class/*.ts` 全部 7 个文件
- 保留 `packages/serializer/src/parser/class/class-member.ts`（被 class-converter 复用）
- 保留 `packages/serializer/src/parser/class/types.ts` 和 `constants.ts`（被 class-recognizer 和 class-converter 复用）
- 保留 `packages/serializer/src/parser/jison/class-parser.js`（被 class-recognizer 调用）

## 技术调研结论

### flowchart-assembler 核心模式（参考样板）

1. **显式 ContextStack**：栈帧 `{indent, subgraphId}`，push 在 subgraph-open，pop 在 subgraph-close，LIFO 校验
2. **Block[] 线性顺序拼装**：Converter 已 DFS 展平，Assembler 顺序拼接，不重判嵌套关系
3. **rawText 统一输出**：所有非 subgraph-open/close Block 走 default 分支输出 `${indent}${block.rawText}`；subgraph-open 输出 `${indent}${block.rawText}` + push 栈；subgraph-close 输出 `${indent}}` + pop 栈
4. **header 由入口生成**：`flowchart ${direction}`，不作为 Block，避免 Converter 耦合
5. **缩进由 block.indent 决定**：栈仅做 LIFO 校验，不参与缩进计算
6. **程序错误不可包容**：栈失配/未归零直接 throw，errors 数组仅预留接口
7. **空白行处理**：注释/空行在 model 阶段丢失，serialize 方向不还原（决策14）

### class 当前序列化逻辑（待重构）

1. **namespace 递归**：`serializeNamespaceNode(node, ctx, depth)` 递归，indent = `'  '.repeat(depth)`，无 ContextStack
2. **class 节点**：stereotype→annotation 映射（8 种）、visibility 符号（+/-/#/~）、classifier 符号（*$）、method/attribute 格式、generics `~T~`
3. **relation**：7 种关系符号映射（RELATION_SOURCE_SYMBOL/RELATION_TARGET_SYMBOL）、LINE_SYMBOL（--/..）、buildArrowSyntax 双端组合、classCardinality 基数

### 范式A vs 范式B 序列化对比

| 维度 | 范式A（flowchart，参考样板） | 范式B（class，待重构） |
|------|---------------------|--------------------------|
| 拼装方式 | ContextStack 栈式 | 递归 depth |
| 嵌套校验 | LIFO 校验 | 无校验 |
| Block 抽象 | 有（rawText/indent） | 无（直接拼字符串） |
| 错误处理 | throw 程序错误 | 无 |
| 缩进来源 | block.indent | depth 参数 |
| header 位置 | assembler/index.ts | class-serializer.ts |

## 三套设计方案

### 方案A：完全套用 flowchart-assembler 模式（保守稳健型）

**设计理念**：完全模仿 flowchart-assembler 结构，新增 class-assembler.ts 复制 assemble 函数逻辑，ContextStack 帧用 `{indent, namespaceId}`。

**文件划分**：
- `packages/serializer/src/assembler/class-assembler.ts`（新增）— ClassAssembler 类，assemble(blocks, options) → body string，复制 flowchart-assembler 的 ContextStack + 顺序拼接逻辑
- `packages/serializer/src/assembler/index.ts`（修改）— 新增 classDiagram 路由：`if (diagramType === 'classDiagram') header = 'classDiagram'`，调用 classAssembler.assemble

**ContextStack 复用**：直接复用 `context-stack.ts` 的 ContextStack 类，帧类型 `{indent, namespaceId}`（subgraphId 重命名为 namespaceId，但 ContextStack 是泛型类，可直接用）

**header 生成**：assembler/index.ts 生成 `classDiagram`（无 direction 后缀）

**rawText 生成**：Converter（模块2）生成，Assembler 仅拼接

**优势**：
- 与 flowchart-assembler 结构完全一致，维护成本最低
- 复用 ContextStack 类（泛型），零修改
- 隔离清晰，class-assembler 与 flowchart-assembler 互不影响

**劣势**：
- 代码重复：assemble 函数逻辑（顺序拼接 + LIFO 校验）在 flowchart-assembler 和 class-assembler 各一份
- 违反 DRY 原则，未来 Assembler 逻辑变更需同步两处
- ContextStack 帧字段名不一致（subgraphId vs namespaceId）

**适用场景**：优先追求隔离清晰，不介意代码重复

### 方案B：抽通用 Assembler 基类，Class/Flowchart 复用（平衡优化型，推荐）

**设计理念**：重构 flowchart-assembler，抽出 diagramType 无关的通用 assemble 函数，ClassAssembler 和 FlowchartAssembler 都复用它，仅 header 生成不同。ContextStack 泛化帧字段为 `{indent, scopeId}`。

**文件划分**：
- `packages/serializer/src/assembler/base-assembler.ts`（新增）— 抽出通用 assemble 函数：`assembleBlocks(blocks, options) → string`，含 ContextStack LIFO 校验 + 顺序拼接 + 栈未归零校验
- `packages/serializer/src/assembler/flowchart-assembler.ts`（修改）— 重构为调用 baseAssembler.assembleBlocks，仅保留 diagramType 特化逻辑（无，因 flowchart 无特化）
- `packages/serializer/src/assembler/class-assembler.ts`（新增）— ClassAssembler 类，调用 baseAssembler.assembleBlocks，无特化逻辑（class Block 与 flowchart Block 都继承自 RecognizedBlock 基接口）
- `packages/serializer/src/assembler/context-stack.ts`（修改）— StackFrame 泛化：`subgraphId` → `scopeId`（语义更通用，覆盖 subgraph/namespace）
- `packages/serializer/src/assembler/types.ts`（修改）— StackFrame 接口字段重命名
- `packages/serializer/src/assembler/index.ts`（修改）— 新增 classDiagram 路由：`header = 'classDiagram'`，调用 classAssembler.assemble

**ContextStack 泛化**：`StackFrame<TScopeId>` 泛型，flowchart 用 `TScopeId = string`（subgraphId），class 用 `TScopeId = string`（namespaceId），字段统一为 `scopeId`

**header 生成**：assembler/index.ts 按 diagramType 分流：
- flowchart: `flowchart ${direction}`
- classDiagram: `classDiagram`（无 direction 后缀，对齐官方文法）

**rawText 生成**：Converter（模块2）生成，Assembler 仅拼接

**优势**：
- **零代码重复**：通用 assemble 函数被 class/flowchart 共用，符合 DRY 原则
- **架构提升**：抽出 baseAssembler 是正交分解，未来新增 diagramType 仅需新增 header 生成
- **ContextStack 泛化**：scopeId 语义统一，覆盖 subgraph/namespace/未来其他嵌套结构
- 符合 institution.md "做最对的，不做最简单的"——简单复制方案A会造成代码重复技术债

**劣势**：
- 需重构 flowchart-assembler（影响已实现代码，需回归测试）
- ContextStack 帧字段重命名（subgraphId → scopeId）影响 flowchart-assembler 调用方
- 抽象层增加（baseAssembler + 子类），但实际特化逻辑为空，抽象成本低

**适用场景**：追求架构提升 + 零代码重复，可接受重构已实现代码

### 方案C：完全重新设计 ClassAssembler（前沿创新型）

**设计理念**：不复用 flowchart-assembler 和 ContextStack，重新设计 class 专用栈和拼装逻辑，rawText 在 Assembler 生成（Converter 仅产出结构化 Block）。

**文件划分**：
- `packages/serializer/src/assembler/class-assembler.ts`（新增）— ClassAssembler 类 + ClassStackFrame 接口 + ClassAssemblerContext
- `packages/serializer/src/assembler/index.ts`（修改）— 新增 classDiagram 路由

**rawText 生成位置**：Assembler 生成（Converter 仅产出结构化 Block，不含 rawText）

**ClassStackFrame**：`{indent, namespaceId, namespaceLabel}`（含 label 用于调试）

**优势**：
- ClassAssembler 完全独立，不受 flowchart-assembler 影响
- rawText 在 Assembler 生成，Converter 更轻量

**劣势**：
- **违反"套用范式A"决策**（L0 决策1 用户已选方案B）
- rawText 在 Assembler 生成违反 flowchart 模式（Converter 生成 rawText），造成范式不一致
- 无法复用 ContextStack LIFO 校验逻辑
- ClassStackFrame 重新设计，与 flowchart StackFrame 不一致
- 不符合"做最对的，不做最简单的"——简单套用范式A已能解决问题

**适用场景**：不推荐（违反用户已确认的"套用范式A"决策）

## L1 决策记录

| 时间戳 | 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|--------|--------|-------|-------|-------|----------|----------|
| 08:15 | Assembler 整体方案 | 完全套用flowchart-assembler模式（复制assemble逻辑，{indent, namespaceId}帧） | 抽通用baseAssembler复用（重构flowchart-assembler，{indent, scopeId}泛化帧） | 重新设计ClassAssembler（不复用ContextStack，rawText在Assembler生成） | 方案B | 零代码重复符合DRY原则，架构提升（baseAssembler正交分解），ContextStack泛化覆盖未来嵌套结构，符合 institution.md '做最对的，不做最简单的'。代价：重构flowchart-assembler需回归测试，但抽象成本低（特化逻辑为空） |

## 文件清单（基于方案B，验证后修订 [一-7][一-8][一-9][技-2]）

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/assembler/types.ts` | 修改 | **StackFrame 字段重命名 + 泛型化**：`{indent, subgraphId}` → `{indent, scopeId}`，泛型化 `StackFrame<TScopeId = string>`（验证后修订 [一-8] 字段重命名）。**IContextStack 方法名对齐现有源码**：保留 `current()/currentIndent()/push()/pop()/depth()`，不引入 peek/size（验证后修订 [一-9]）。**AssembleOptions 字段共存**：保留 `preserveIndent?`（现有源码字段）+ 新增 `openBlockType/closeBlockType`，两者正交不替换（验证后修订 [一-8]）。**IAssembler.assemble 签名泛型化**：`FlowchartRecognizedBlock[]` → `RecognizedBlock<string>[]`（验证后修订 [一-7]，兼容 flowchart/class） | packages/serializer/src/assembler |
| `packages/serializer/src/assembler/context-stack.ts` | 修改 | ContextStack 类泛型化 `ContextStack<TScopeId = string>`；帧字段 `scopeId` 替代 `subgraphId`；方法名对齐现有源码（current/currentIndent/push/pop/depth，不引入 peek/size，验证后修订 [一-9]）；LIFO 校验逻辑不变 | packages/serializer/src/assembler |
| `packages/serializer/src/assembler/base-assembler.ts` | 新增 | 通用 `assembleBlocks(blocks: RecognizedBlock<string>[], options)` 函数（验证后修订 [技-2]：参数类型对齐泛型化基接口）：ContextStack 初始化 + 顺序遍历 Block[] + openBlockType/closeBlockType 分支处理 + preserveIndent 控制缩进 + 栈未归零校验（depth() !== 0）；diagramType 无关 | packages/serializer/src/assembler |
| `packages/serializer/src/assembler/flowchart-assembler.ts` | 修改 | FlowchartAssembler 重构为调用 baseAssembler.assembleBlocks，传 `{preserveIndent, openBlockType:'subgraph-open', closeBlockType:'subgraph-close'}`；assemble 签名泛型化为 `RecognizedBlock<string>[]`（验证后修订 [一-7]）；移除内联 ContextStack 逻辑 | packages/serializer/src/assembler |
| `packages/serializer/src/assembler/class-assembler.ts` | 新增 | ClassAssembler 类，调用 baseAssembler.assembleBlocks，传 `{preserveIndent, openBlockType:'namespace-open', closeBlockType:'namespace-close'}`；assemble 签名 `RecognizedBlock<string>[]`（验证后修订 [一-7]）；无特化逻辑（class Block 与 flowchart Block 都继承自 RecognizedBlock 基接口） | packages/serializer/src/assembler |
| `packages/serializer/src/assembler/index.ts` | 修改 | 新增 classDiagram 路由：`header = 'classDiagram'`（无 direction 后缀，对齐官方文法）；调用 classAssembler.assemble → body；组合 `${header}\n${body}\n` | packages/serializer/src/assembler |

**模块边界**：所有改动在 `packages/serializer/src/assembler` 内，不跨包。base-assembler/class-assembler/flowchart-assembler 为纯字符串拼装逻辑，不引用 React/DOM/server。

**老路径删除清单**（模块3 完成后执行，对齐 flowchart Stage 6 模式）：
- 删除 `packages/serializer/src/parser/class/class-db.ts`（功能由 class-recognizer 接管）
- 删除 `packages/serializer/src/parser/class/class-parser.ts`（功能由 class-recognizer + class-converter 接管）
- 删除 `packages/serializer/src/serializer/class/class-serializer.ts`
- 删除 `packages/serializer/src/serializer/class/class-node-serializer.ts`
- 删除 `packages/serializer/src/serializer/class/relation-serializer.ts`
- 删除 `packages/serializer/src/serializer/class/namespace-serializer.ts`
- 删除 `packages/serializer/src/serializer/class/note-serializer.ts`
- 删除 `packages/serializer/src/serializer/class/style-serializer.ts`
- 删除 `packages/serializer/src/serializer/class/index.ts`
- 保留 `packages/serializer/src/parser/class/class-member.ts`（ClassMember 解析逻辑，被 class-converter 复用）
- 保留 `packages/serializer/src/parser/class/types.ts` 和 `constants.ts`（被 class-recognizer 和 class-converter 复用）
- 保留 `packages/serializer/src/parser/jison/class-parser.js`（jison 生成的解析器，被 class-recognizer 调用）

## 调用路径

### serialize 方向（GraphCanvasState → 代码字符串）

```
GraphCanvasState
  ↓ convertFromCanvas (converter/index.ts)
  ↓ ClassConverterRegistry.serialize → ClassRecognizedBlock[]（模块2产出，含 rawText/indent）
  ↓ assembler/index.ts assemble(canvas)
  ↓ 按 diagramType 路由：
    ├─ flowchart: header = `flowchart ${direction ?? 'TB'}`
    └─ classDiagram: header = `classDiagram`（无 direction 后缀）
  ↓ classAssembler.assemble(blocks) → body string
    ↓ baseAssembler.assembleBlocks(blocks, {preserveIndent:true, openBlockType:'namespace-open', closeBlockType:'namespace-close'})
      ├─ ContextStack 初始化 [{indent:0, scopeId:undefined}]（栈永不为空）
      ├─ for block of blocks:
      │   ├─ block.type === 'namespace-open':
      │   │   ├─ 输出 `${'  '.repeat(block.indent)}${block.rawText}`
      │   │   └─ stack.push({indent: block.indent + 2, scopeId: block.namespaceId})
      │   ├─ block.type === 'namespace-close':
      │   │   ├─ 输出 `${'  '.repeat(block.indent)}}`
      │   │   └─ stack.pop()（LIFO 校验：underflow throw NamespaceStackError）
      │   └─ default（class/relation/note/class-apply/style/classDef/click/direction/accTitle/accDescription）:
      │       └─ 输出 `${'  '.repeat(block.indent)}${block.rawText}`
      └─ 栈未归零校验（stack.depth() !== 0 → throw 'unclosed namespace' 程序错误，验证后修订 [一-9]：用 depth() 不用 size()）
  ↓ 组合 `${header}\n${body}\n`
  ↓ 返回 { code, errors: [] }
```

**跨模块调用点**：
- assembler/index.ts → assembler/class-assembler.ts（classDiagram 路由）
- assembler/class-assembler.ts → assembler/base-assembler.ts（复用通用 assembleBlocks）
- assembler/base-assembler.ts → assembler/context-stack.ts（复用 ContextStack）
- assembler/index.ts → assembler/flowchart-assembler.ts（flowchart 路由，重构后调用 baseAssembler）
- convertFromCanvas (converter/index.ts) → assembler/index.ts（assemble 入口）

## 接口签名

### StackFrame 泛化（assembler/types.ts，验证后修订 [一-8] 字段重命名）

```typescript
/**
 * 栈帧，泛型化覆盖 subgraph/namespace/未来其他嵌套结构。
 *
 * 重构前（当前源码）：{ indent, subgraphId } — 字段名 subgraphId 语义绑定 flowchart
 * 重构后：{ indent, scopeId } — scopeId 语义泛化，覆盖 subgraph/namespace/未来其他嵌套
 *
 * 泛型化 TScopeId = string 默认参数，flowchart 用 subgraphId: string，class 用 namespaceId: string，
 * 字段统一为 scopeId，类型由泛型参数承载。
 *
 * 影响范围：assembler/types.ts + context-stack.ts + flowchart-assembler.ts（重构调用方，需回归测试）。
 */
export interface StackFrame<TScopeId = string> {
  readonly indent: number;
  readonly scopeId: TScopeId | undefined;  // subgraphId / namespaceId 统一为 scopeId
}
```

### IContextStack 接口（assembler/types.ts，验证后修订 [一-9] 方法名对齐现有源码）

```typescript
/**
 * ContextStack 接口（验证后修订 [一-9]：方法名对齐现有源码）。
 *
 * 当前源码方法：current() / currentIndent() / push() / pop() / depth()
 * 设计文档原方案B 用 peek()/size() 与现有源码冲突 → 修订为对齐现有源码方法名。
 *
 * 维护嵌套状态，提供 LIFO 校验：
 * - push：openBlock（subgraph-open / namespace-open）时压入新帧
 * - pop：closeBlock（subgraph-close / namespace-close）时弹出帧（LIFO 校验 scopeId 匹配）
 *
 * 栈非空不变式：构造函数初始化默认帧 + pop underflow 检查 → 栈永不为空。
 * current() 直接返回栈顶，无需 fallback（程序错误不可包容）。
 *
 * 不用于计算输出缩进（block.indent 已由 ConverterRegistry.serialize DFS 设置）。
 * currentIndent() 提供调试/验证便利方法。
 */
export interface IContextStack {
  /** 获取栈顶帧（栈永不为空：构造函数初始化默认帧 + pop underflow 检查） */
  current(): StackFrame;
  /** 获取当前缩进字符串（' '.repeat(current().indent)） */
  currentIndent(): string;
  /** 压入新帧 */
  push(frame: StackFrame): void;
  /** 弹出栈顶帧（空栈时抛出程序错误 — 不包容程序错误） */
  pop(): StackFrame;
  /** 栈深度（不含默认帧，0 表示顶层） */
  depth(): number;
}
```

### ContextStack 泛型化（assembler/context-stack.ts，验证后修订 [一-9]）

```typescript
/**
 * 显式栈实现，LIFO 校验。
 * 泛型化 TScopeId 覆盖 subgraph/namespace。
 *
 * 验证后修订 [一-9]：方法名对齐现有源码（current/currentIndent/push/pop/depth），
 * 不引入 peek/size（与现有源码冲突）。
 *
 * 栈非空不变式：
 *   - 构造函数初始化默认帧 {indent:0, scopeId:undefined} → frames 永不为空
 *   - pop() 有 underflow 检查 → length <= 1 时 throw，不会清空数组
 *   - current() 无需 fallback，直接返回栈顶（程序错误不可包容）
 */
export class ContextStack<TScopeId = string> implements IContextStack {
  constructor();  // 初始化默认帧 {indent:0, scopeId:undefined}，栈永不为空

  current(): StackFrame<TScopeId>;     // 栈永不为空，无需 undefined 检查
  currentIndent(): string;             // 调试/验证便利方法
  push(frame: StackFrame<TScopeId>): void;
  pop(): StackFrame<TScopeId>;         // underflow throw 程序错误
  depth(): number;                     // 不含默认帧
}
```

### 通用 assembleBlocks 函数（assembler/base-assembler.ts，验证后修订 [一-8][技-2][一-8-补][一-8-补-2][一-8-补-3]）

```typescript
/**
 * 通用 Block[] 拼装函数，diagramType 无关。
 * 复用 ContextStack LIFO 校验，按 Block[] 原顺序拼接。
 *
 * 验证后修订 [一-8]：AssembleOptions 保留 preserveIndent（现有源码字段）+ 新增 openBlockType/closeBlockType 共存，
 * 不替换（preserveIndent 控制缩进策略，openBlockType/closeBlockType 控制嵌套边界识别，两者正交）。
 *
 * 验证后修订 [技-2]：blocks 参数类型为 RecognizedBlock<string>[]（对齐模块1 泛型化 RecognizedBlock 基接口），
 * 兼容 FlowchartRecognizedBlock / ClassRecognizedBlock（两者均 extends RecognizedBlock<string>）。
 *
 * 验证后修订 [一-8-补]：AssembleOptions 新增 getScopeId 回调字段，由调用方负责从 block 提取 scopeId。
 *
 * 验证后修订 [一-8-补-2]：AssembleOptions 拆分为 AssembleUserOptions（用户面向，仅 preserveIndent?）
 * + AssembleInternalOptions（baseAssembler 内部，含 openBlockType/closeBlockType/getScopeId）。
 * assembleBlocks 用 AssembleInternalOptions，IAssembler.assemble 用 AssembleUserOptions。
 *
 * 验证后修订 [一-8-补-3]：AssembleInternalOptions.getScopeId 返回类型从 string | undefined 收紧为 string。
 *
 * @param blocks Block 流（含 rawText/indent 字段，由 Converter serialize 方向产出）
 * @param options 拼装选项（openBlockType/closeBlockType 区分 subgraph/namespace + preserveIndent 控制缩进 + getScopeId 提取 scopeId）
 * @returns body 字符串（不含 header）
 */
export interface AssembleUserOptions {
  /** 是否保留缩进，默认 true */
  readonly preserveIndent?: boolean;
}

export interface AssembleInternalOptions extends AssembleUserOptions {
  /** 开启嵌套的 BlockType（flowchart: 'subgraph-open', class: 'namespace-open'） */
  readonly openBlockType: string;
  /** 关闭嵌套的 BlockType（flowchart: 'subgraph-close', class: 'namespace-close'） */
  readonly closeBlockType: string;
  /** 从 openBlock/closeBlock 提取 scopeId（返回 string，与 SubgraphOpenBlock.subgraphId/NamespaceOpenBlock.namespaceId 必填字段一致） */
  readonly getScopeId: (block: RecognizedBlock<string>) => string;
}

export function assembleBlocks(
  blocks: readonly RecognizedBlock<string>[],
  options: AssembleInternalOptions
): string;
```

### ClassAssembler 类（assembler/class-assembler.ts，验证后修订 [一-7][一-8-补-2] 签名泛型化 + options 类型收紧）

```typescript
/**
 * class 装配器，调用 baseAssembler.assembleBlocks。
 * 无特化逻辑（class Block 与 flowchart Block 都继承自 RecognizedBlock 基接口，含 rawText/indent）。
 *
 * 验证后修订 [一-7]：assemble 参数类型对齐泛型化 IAssembler.assemble(blocks: RecognizedBlock<string>[])，
 * ClassRecognizedBlock 是 RecognizedBlock<string> 的子类型，兼容传入。
 *
 * 验证后修订 [一-8-补-2]：options 类型改为 AssembleUserOptions（用户面向，仅 preserveIndent?），
 * openBlockType/closeBlockType/getScopeId 由本类内部固定。
 */
export class ClassAssembler implements IAssembler {
  assemble(blocks: readonly RecognizedBlock<string>[], options?: AssembleUserOptions): string;
  // 内部调用 baseAssembler.assembleBlocks(blocks, {
  //   preserveIndent: options?.preserveIndent,
  //   openBlockType: 'namespace-open',
  //   closeBlockType: 'namespace-close',
  //   getScopeId: (block) => (block as NamespaceOpenBlock | NamespaceCloseBlock).namespaceId
  // })
}
```

### FlowchartAssembler 重构（assembler/flowchart-assembler.ts，验证后修订 [一-7][一-8-补-2] 签名泛型化 + options 类型收紧）

```typescript
/**
 * flowchart 装配器，重构为调用 baseAssembler.assembleBlocks。
 * 移除内联 ContextStack 逻辑，特化逻辑为空。
 *
 * 验证后修订 [一-7]：assemble 参数类型对齐泛型化 IAssembler.assemble(blocks: RecognizedBlock<string>[])，
 * FlowchartRecognizedBlock 是 RecognizedBlock<string> 的子类型，兼容传入。
 *
 * 验证后修订 [一-8-补-2]：options 类型改为 AssembleUserOptions（用户面向，仅 preserveIndent?），
 * openBlockType/closeBlockType/getScopeId 由本类内部固定。
 */
export class FlowchartAssembler implements IAssembler {
  assemble(blocks: readonly RecognizedBlock<string>[], options?: AssembleUserOptions): string;
  // 内部调用 baseAssembler.assembleBlocks(blocks, {
  //   preserveIndent: options?.preserveIndent,
  //   openBlockType: 'subgraph-open',
  //   closeBlockType: 'subgraph-close',
  //   getScopeId: (block) => (block as SubgraphOpenBlock | SubgraphCloseBlock).subgraphId
  // })
}
```

### IAssembler 接口泛型化（assembler/types.ts，验证后修订 [一-7][一-8-补-2]）

```typescript
/**
 * Assembler 接口（验证后修订 [一-7]：assemble 签名泛型化；[一-8-补-2]：options 类型收紧）。
 *
 * 当前源码 assemble(blocks: readonly FlowchartRecognizedBlock[]) 写死 flowchart 类型，
 * class 的 ClassRecognizedBlock[] 不兼容。
 *
 * 修复方案：assemble 参数类型改为 RecognizedBlock<string>[]，兼容 flowchart/class/未来其他 diagram
 * （FlowchartRecognizedBlock / ClassRecognizedBlock 均为 RecognizedBlock<string> 的子类型）。
 *
 * 验证后修订 [一-8-补-2]：options 类型改为 AssembleUserOptions（用户面向，仅 preserveIndent?），
 * openBlockType/closeBlockType/getScopeId 由 Assembler 实现类内部固定，调用方无需感知。
 *
 * 组装 RecognizedBlock[] 为代码字符串：
 * - 仅做文本拼接（indent + rawText），不做 model 转换
 * - openBlock → push stack + 输出 indent + rawText
 * - closeBlock → pop stack（LIFO 校验）+ 输出 indent + rawText
 * - 其他 block → 输出 indent + rawText（统一用 rawText）
 *
 * 边归属：由 ConverterRegistry.serialize 的 DFS 遍历已正确处理（按 parentId 分组），
 *   Assembler 不重新判断边归属，仅按 block 顺序拼接文本。
 */
export interface IAssembler {
  assemble(
    blocks: readonly RecognizedBlock<string>[],
    options?: AssembleUserOptions,
  ): string;
}
```

### assembler/index.ts 入口（修改）

```typescript
/**
 * 装配器入口，按 diagramType 路由 + 生成 header。
 * 重构后：新增 classDiagram 路由
 */
export interface AssembleResult {
  readonly code: string;
  readonly errors: readonly ParseError[];
}

export function assemble(canvas: GraphCanvasState): AssembleResult;
// 按 diagramType 路由：
//   case 'flowchart':
//     header = `flowchart ${canvas.direction ?? DEFAULT_FLOWCHART_DIRECTION}`
//     body = flowchartAssembler.assemble(blocks)
//   case 'classDiagram':
//     header = 'classDiagram'  // 无 direction 后缀，对齐官方文法
//     body = classAssembler.assemble(blocks)
//   default: 返回 { code: '', errors: [...] }
// 组合 `${header}\n${body}\n`
```

## 用户交互设计

本模块为序列化层内部组件，无直接用户交互。用户交互体现在：
- **代码编辑器输出**：用户在画布编辑节点/边 → applyCanvasChange → serialize → assemble → 更新代码编辑器内容
- **代码复制/导出**：用户复制代码 → assemble 产出最终 classDiagram 代码字符串
- **错误提示**：栈失配/未归零 throw 程序错误，由上层 catch 后通过 ErrorCollector 报告给用户

## 数据流转设计

### serialize 方向（GraphCanvasState → 代码字符串）

```
1. GraphCanvasState（nodes/edges/metadata/direction）
   ↓ ClassConverterRegistry.serialize (模块2)
2. ClassRecognizedBlock[]（12 种 BlockType，含 rawText/indent 字段，验证后修订 [一-1] 计数对齐）
   ↓ assembler/index.ts assemble(canvas)
3. 按 diagramType 路由：
   ├─ header = 'classDiagram'（无 direction）
   └─ body = classAssembler.assemble(blocks)
4. classAssembler.assemble → baseAssembler.assembleBlocks
   ├─ ContextStack 初始化 [{indent:0, scopeId:undefined}]
   ├─ 顺序遍历 Block[]：
   │   ├─ namespace-open: 输出 `${'  '.repeat(indent)}${rawText}` + push {indent: indent+2, scopeId: namespaceId}
   │   ├─ namespace-close: 输出 `${'  '.repeat(indent)}}` + pop（LIFO 校验）
   │   └─ default: 输出 `${'  '.repeat(indent)}${rawText}`（class/relation/note/class-apply/style/classDef/click/direction/accTitle/accDescription）
   └─ 栈未归零校验（depth() !== 0 → throw 'unclosed namespace'，验证后修订 [一-9]：用 depth() 不用 size()）
5. 组合 `${header}\n${body}\n`
6. 返回 { code, errors: [] }
   ↓ 更新代码编辑器内容
```

### 关键不变量

1. **Block[] 顺序拼装**：严格按 Block[] 原顺序遍历，不重排（Converter 已 DFS 展平嵌套结构）
2. **ContextStack LIFO 校验**：namespace-open/close 必须配对，underflow/未归零 throw 程序错误
3. **缩进由 block.indent 决定**：Assembler 不重新计算缩进，仅用 `'  '.repeat(block.indent)`
4. **rawText 由 Converter 生成**：Assembler 不关心 Block 内部字段，仅拼接 `${indent}${rawText}`
5. **header 由 assembler/index.ts 生成**：不作为 Block 产出，避免 Converter 耦合
6. **direction 不在 header**：classDiagram header 是固定 `classDiagram`，direction 作为 DirectionBlock 在 body 内（仅 namespace 内的 hasExplicitDir 才产出）
7. **程序错误不可包容**：栈失配/未归零直接 throw，不 catch（对齐 institution.md 第1.7条）

## L2 子功能划分（验证后修订 [一-7][一-8][一-9][技-2]）

| L2 子功能 | 职责 | 文件 | 优先级 |
|----------|------|------|--------|
| L2-1 | StackFrame 字段重命名（subgraphId → scopeId）+ 泛型化 + IContextStack 方法名对齐现有源码（current/currentIndent/depth，不引入 peek/size，验证后修订 [一-9]） + AssembleOptions preserveIndent? 与 openBlockType/closeBlockType 共存（验证后修订 [一-8]） + IAssembler.assemble 签名泛型化 RecognizedBlock<string>[]（验证后修订 [一-7]） | assembler/types.ts + context-stack.ts（修改） | P0 |
| L2-2 | baseAssembler.assembleBlocks 通用函数（参数类型 RecognizedBlock<string>[]，验证后修订 [技-2]） | assembler/base-assembler.ts（新增） | P0 |
| L2-3 | FlowchartAssembler 重构（调用 baseAssembler，移除内联 ContextStack，assemble 签名泛型化，验证后修订 [一-7]） | assembler/flowchart-assembler.ts（修改） | P0 |
| L2-4 | ClassAssembler 新增（调用 baseAssembler，assemble 签名 RecognizedBlock<string>[]，验证后修订 [一-7]） | assembler/class-assembler.ts（新增） | P0 |
| L2-5 | assembler/index.ts 新增 classDiagram 路由（header='classDiagram'） | assembler/index.ts（修改） | P0 |
| L2-6 | FlowchartAssembler 重构回归测试（确保重构无副作用） | packages/serializer/test/（修改） | P0 |
| L2-7 | 老路径删除（class-db/class-parser/serializer/class/*.ts 共 9 个文件） | 删除 9 个文件 | P1（模块3 完成后执行） |

## 验证清单（验证后修订 [一-7][一-8][一-9][技-2]）

实现完成后需验证：
- [x] `pnpm --filter @mermaid2aichat/serializer typecheck` 通过（2026-07-04 L2-6 验证）
- [x] `pnpm --filter @mermaid2aichat/serializer test` 通过（含 class-assembler 单元测试 + flowchart-assembler 回归测试，2026-07-04 L2-6 验证 1076 测试全通过）
- [x] StackFrame 字段为 `scopeId`（grep `subgraphId` 在 assembler/ 仅注释/getScopeId 回调残留，无 StackFrame.subgraphId 字段，验证后修订 [一-8]）
- [x] IContextStack 方法名为 `current/currentIndent/push/pop/depth`（grep `peek\|size\(` 在 assembler/ 无残留，验证后修订 [一-9]）
- [x] AssembleOptions 同时含 `preserveIndent?` 和 `openBlockType/closeBlockType`（验证后修订 [一-8] 字段共存，AssembleUserOptions/AssembleInternalOptions 拆分）
- [x] IAssembler.assemble 签名为 `RecognizedBlock<string>[]`（验证后修订 [一-7]）
- [x] ContextStack 泛型化（`ContextStack<TScopeId = string>`）
- [x] baseAssembler.assembleBlocks 函数存在且被 ClassAssembler/FlowchartAssembler 共用，参数类型 `RecognizedBlock<string>[]`（验证后修订 [技-2]）
- [x] FlowchartAssembler 重构后回归测试全通过（确保重构无副作用，13 tests pass in test/assembler/flowchart-assembler.test.ts）
- [x] ClassAssembler.assemble 调用 baseAssembler.assembleBlocks，传 `{preserveIndent:true, openBlockType:'namespace-open', closeBlockType:'namespace-close'}`（20 tests pass in test/assembler/class-assembler.test.ts）
- [x] assembler/index.ts 新增 classDiagram 路由（header='classDiagram'，无 direction 后缀）
- [x] namespace 嵌套缩进正确（深度 × 2）（class-assembler.test.ts "嵌套 namespace 缩进" 覆盖）
- [x] namespace LIFO 校验（underflow/未归零 throw 程序错误）（class-assembler.test.ts 覆盖）
- [x] 栈未归零校验（depth() !== 0 → throw 'unclosed namespace'，验证后修订 [一-9]：用 depth() 不用 size()）（base-assembler.test.ts "栈未归零" 覆盖）
- [x] Block[] 顺序拼装（不重排）（base-assembler.test.ts "Block[] 顺序拼装（不重排）" 覆盖）
- [x] rawText 由 Converter 生成（Assembler 不关心 Block 内部字段）（测试设计：所有测试用例传入 pre-built rawText，验证 Assembler 仅拼接行为）
- [ ] 老路径删除完成（grep `class-db|class-parser|serializer/class/` 在 src/ 无残留，仅 test/ 可保留）— L2-7 用户延后
- [ ] 双端代码同步（按 client-sync-standards.md 强制同步检查清单执行，模块4/模块5 完成后验证）

## 评审记录

- **评审时间**: 2026-07-03 08:15
- **评审结论**: 用户已通过 AskUserQuestion 确认方案B（抽通用 baseAssembler 复用）
- **推荐方案**: 方案B（抽通用 baseAssembler，Class/Flowchart 复用，ContextStack 泛化）
- **修订历史**:
  - 2026-07-03 09:45 验证后修订（4 项）：
    - [一-7] IAssembler.assemble 签名泛型化：`FlowchartRecognizedBlock[]` → `RecognizedBlock<string>[]`（兼容 flowchart/class，与模块1 RecognizedBlock 基接口泛型化协同）
    - [技-2] baseAssembler.assembleBlocks 参数类型对齐：`RecognizedBlock[]`（裸用）→ `RecognizedBlock<string>[]`（显式类型参数，与模块1 泛型化基接口协同）
    - [一-8] AssembleOptions 字段共存：保留 `preserveIndent?`（现有源码字段）+ 新增 `openBlockType/closeBlockType`，两者正交不替换（preserveIndent 控制缩进策略，openBlockType/closeBlockType 控制嵌套边界识别）
    - [一-9] IContextStack 方法名对齐现有源码：保留 `current()/currentIndent()/push()/pop()/depth()`，不引入 peek/size（与现有源码 context-stack.ts 方法名冲突，回归测试风险最小化）
  - 2026-07-04 15:30 实现期设计偏差修订（L2-1，1 项）：
    - [一-8-补] AssembleOptions 新增 `getScopeId: (block: RecognizedBlock<string>) => string | undefined` 回调字段。**偏差根因**：原设计 AssembleOptions 仅含 `preserveIndent? + openBlockType + closeBlockType` 三字段，但 baseAssembler 是 diagramType 无关的通用函数，无法硬编码 `block.subgraphId`（flowchart）或 `block.namespaceId`（class）字段名提取 scopeId 进行 LIFO 校验。**修订方案**（用户已通过 AskUserQuestion 确认方案1）：AssembleOptions 添加 getScopeId 回调，由调用方（FlowchartAssembler/ClassAssembler）负责从 block 提取 scopeId，baseAssembler 完整复用 flowchart-assembler 的 LIFO scopeId 匹配校验 + 栈未归零校验逻辑，零代码重复。**影响范围**：assembler/types.ts（AssembleOptions 接口）+ assembler/base-assembler.ts（assembleBlocks 函数消费 getScopeId）+ assembler/flowchart-assembler.ts（FlowchartAssembler 传入 getScopeId: block => (block as SubgraphOpenBlock|SubgraphCloseBlock).subgraphId）+ assembler/class-assembler.ts（ClassAssembler 传入 getScopeId: block => (block as NamespaceOpenBlock|NamespaceCloseBlock).namespaceId）
  - 2026-07-04 16:30 子 Agent 验证后架构提升（L2-1~L2-4，2 项 P3 修复）：
    - [一-8-补-2] AssembleOptions 拆分为 AssembleUserOptions（用户面向，仅 `preserveIndent?`）+ AssembleInternalOptions（baseAssembler 内部，含 `openBlockType/closeBlockType/getScopeId`）。**偏差根因**：原设计 IAssembler.assemble 的 options 类型为 AssembleOptions（含内部字段），但 FlowchartAssembler/ClassAssembler 实现类完全忽略 openBlockType/closeBlockType/getScopeId（由内部固定），类型签名暗示调用方需传入这些字段但实际被忽略，类型设计不严格。**修订方案**：拆分接口，IAssembler.assemble 和 assembler/index.ts assemble 用 AssembleUserOptions，baseAssembler.assembleBlocks 用 AssembleInternalOptions，Assembler 实现类内部把 AssembleUserOptions 转换为 AssembleInternalOptions。
    - [一-8-补-3] AssembleInternalOptions.getScopeId 返回类型从 `string | undefined` 收紧为 `string`。**偏差根因**：SubgraphOpenBlock.subgraphId / NamespaceOpenBlock.namespaceId 都是 string 必填字段（recognizer/types.ts 定义），原 `string | undefined` 返回类型弱化 LIFO 校验语义（理论上若 openBlock 和 closeBlock 的 scopeId 都返回 undefined，LIFO 校验会失效）。**修订方案**：返回类型改为 string，强制调用方返回非 undefined 的 scopeId，类型签名与实际语义一致。getFlowchartScopeId/getClassScopeId 返回类型同步改为 string。
  - 2026-07-04 19:30 L2-5 + L2-6 实现期偏差修订（2 项 P1 修复 + L2-6 测试补充完成）：
    - [P1-修复-1] 4 个 class Converter serialize 方向 rawText 空字符串 bug。**偏差根因**：ClassConverter/RelationConverter/NoteConverter/NamespaceOpenConverter 的 serializeBlock 方法返回 `rawText: ''`，注释错误说"由 Assembler 填充"，违反设计点1「rawText 由 Converter 生成」。切换 serialize-dispatcher.ts 后 4 个 round-trip 测试失败。**修复方案**：在每个 Converter 中内联 rawText 生成逻辑（不依赖将被 L2-7 删除的老路径 serializer 文件）：ClassConverter 新增 formatClassBlock（含 STEREOTYPE_TO_ANNOTATION + collectAnnotations），RelationConverter 新增 formatRelation（含 buildArrowSyntax + LEFT_SYMBOL/RIGHT_SYMBOL/LINE_SYMBOL），NoteConverter 新增 formatNote（含 escapeNoteText），NamespaceOpenConverter 新增 formatNamespaceOpen。
    - [P1-修复-2] baseAssembler 多行 rawText 缩进缺失。**偏差根因**：base-assembler.ts 的 `lines.push(${indent}${block.rawText})` 只给首行加缩进，多行 rawText（如 class 块体 `class Foo {\n  +field: Type\n}`）的内部行丢失 namespace 嵌套缩进。设计文档的 `${indent}${block.rawText}` 表示法是简化，实际多行 rawText 需要所有行都加 block 级缩进（对齐老路径 serializeClassNode(node, indent) 行为）。**修复方案**：在 base-assembler.ts 新增 indentBlock 辅助函数，对多行 rawText 的所有非空行应用 block 级缩进，3 处 push 调用替换为使用 indentBlock。
    - [L2-6 完成] 新增 4 个 assembler 测试文件共 72 个测试用例：test/assembler/context-stack.test.ts（17 tests，覆盖初始状态/push+pop/currentIndent/pop underflow/泛型化 TScopeId）、test/assembler/base-assembler.test.ts（22 tests，覆盖空输入/单个 default block/open+close 配对/scopeId 不匹配/栈未归零/栈 underflow/preserveIndent 选项/多行 rawText 缩进/Block[] 顺序拼装/diagramType 无关性）、test/assembler/flowchart-assembler.test.ts（13 tests，覆盖 subgraph 配对/嵌套缩进/default 分支/LIFO 校验/preserveIndent=false/多行 rawText 缩进）、test/assembler/class-assembler.test.ts（20 tests，覆盖 namespace 配对/嵌套缩进/default 分支/LIFO 校验/preserveIndent=false/多行 rawText class 块体缩进/顶层 DirectionBlock 拼装）。typecheck + 1076 测试全通过，无 it.skip/it.only，符合 TDD 规范。
