# erDiagram 重构 — 模块3：装配器（Assembler）

## 状态

[已执行] — L2-1（ErAssembler 类）+ L2-2（assembler/index.ts 接入）+ L2-3（parse-dispatcher/serialize-dispatcher 路由切换）+ L2-4（老路径文件删除）全部完成。typecheck 通过，1036 个测试全部通过。

## 实施记录

### 设计偏差：mermaid jison cardA/cardB 语义反直觉（P0 修复）

**发现时间**：实施 L2-3 后运行 round-trip 测试时发现

**问题**：mermaid 官方 erDiagram.jison 的 relSpec 规则 `{ cardA: $3, relType: $2, cardB: $1 }` 中，cardA/cardB 语义反直觉：
- cardA = 右侧 cardinality（靠近 entityB，是 B 端基数）
- cardB = 左侧 cardinality（靠近 entityA，是 A 端基数）
- 原因：erRenderer.js 中 cardA → marker-end（B 端附近），cardB → marker-start（A 端附近）

**修复**：在 relationship-converter.ts 的 parse 方向交换 erCardA/erCardB 赋值，使 erCardA 真正表示 A 端基数，erCardB 表示 B 端基数；serialize 方向反向交换还原 jison 语义。

### 设计偏差2：ER subgraph 关闭符号 `}` → `end`（P1 修复）

**发现时间**：模块2 实施完成后运行 ER round-trip 专项测试时发现（模块2 偏差1 关联）

**问题**：原设计假设 ER subgraph 关闭符号是 `}`（与 classDiagram namespace 一致），实际 er.jison 官方语法是 `end`（与 flowchart subgraph 一致）。

**对模块3的影响**：ErAssembler 的 `ER_CLOSE_BLOCK_TYPE = 'subgraph-close'` 和 ContextStack LIFO 校验逻辑不变（仍按 subgraph-open/subgraph-close 配对校验），但消费的 `ErSubgraphCloseBlock.rawText` 从 `}` 变为 `end`（由模块2 的 `createSubgraphCloseBlock` 产出）。

**修复**：模块2 的 `createSubgraphCloseBlock`（registry.ts）将 `rawText: '}'` 改为 `rawText: 'end'`。模块3 的 ErAssembler 无需修改（rawText 是透传字段，由 baseAssembler 直接输出）。

## 模块信息

- **模块名称**: 装配器（Assembler）
- **所属层级**: L1 模块3（范式A+增强三层架构的第三层）
- **开始时间**: 2026-07-07 01:30 (Asia/Shanghai)
- **职责**: 将 ErRecognizedBlock[] 拼装为 Mermaid 代码字符串；复用 baseAssembler.assembleBlocks 通用拼装函数 + ContextStack LIFO 校验
- **依赖**: 模块2（ErRecognizedBlock[] serialize 方向产出，含 rawText/indent 字段）
- **下游消费者**: 顶层 assemble 入口函数（assembler/index.ts）

## L1 设计分析

### 设计目标

将模块2 Converter serialize 方向产出的 ErRecognizedBlock[] 拼装为 Mermaid erDiagram 代码字符串。**关键特性**：ER 的嵌套边界是 subgraph-open/subgraph-close（与 flowchart 相同，与 class 的 namespace-open/namespace-close 不同），可最大化复用 baseAssembler.assembleBlocks 通用拼装函数。

### 输入输出契约

```
输入: ErRecognizedBlock[]（来自模块2 serialize，含 rawText/indent 字段）
输出: body 字符串（不含 header，header 由 assembler/index.ts 生成）
```

### 参考样板

- `packages/serializer/src/assembler/base-assembler.ts`（通用拼装函数，diagramType 无关）
- `packages/serializer/src/assembler/class-assembler.ts`（class 装配器，结构最相似 — 委托 baseAssembler）
- `packages/serializer/src/assembler/flowchart-assembler.ts`（flowchart 装配器，subgraph-open/close 嵌套边界）
- `packages/serializer/src/assembler/index.ts`（顶层 assemble 入口，header 生成 + Assembler 路由）
- `docs/design/fractal-design-20260703-classDiagram重构/fractal-design-20260703-classDiagram重构-模块3-装配器.md`（class 模块3 设计文档）

### 关键设计点

#### 设计点1：嵌套边界 BlockType 选择

**ER subgraph 嵌套边界**：subgraph-open / subgraph-close（与 flowchart 相同）

- ErSubgraphOpenBlock（type='subgraph-open'）→ stack.push({indent: block.indent + 2, scopeId: block.subgraphId}) + 输出 indent + rawText
- ErSubgraphCloseBlock（type='subgraph-close'）→ stack.pop()（LIFO 校验 scopeId 匹配）+ 输出 indent + rawText
- 其他 block（entity/relationship/class-apply/style/classDef/direction/accTitle/accDescription）→ 输出 indent + rawText

**与 class 的差异**：class 用 namespace-open/namespace-close，ER 用 subgraph-open/subgraph-close。但 baseAssembler 通过 options.openBlockType/closeBlockType 参数化，无需硬编码字段名。

#### 设计点2：header 生成策略

**对齐 classDiagram [一-6-补] 修订**：erDiagram header 是 `erDiagram`（无 direction 后缀，mermaid 官方 erDiagram 不支持 `erDiagram TB` header 语法），顶层 direction 必须作为独立 DirectionBlock 产出（在 body 中，由模块2 Converter 全局指令步骤产出）。

**header 生成位置**：assembler/index.ts 的 generateHeader 函数（不在 ErAssembler 内部），保持与 flowchart/class 一致的入口模式。

#### 设计点3：frontmatter title 支持

**对齐 flowchart/class**：当 metadata.title 存在时，在 header 之前产出 frontmatter：
```
---
title: xxx
---
erDiagram
...
```

frontmatter 在 diagramType 声明之前，是文档级元数据而非 block 级内容。ER 与 flowchart/class 共用同一 frontmatter 生成逻辑（在 assembler/index.ts 中）。

#### 设计点4：多行 rawText 处理

**对齐 class 块体**：ErEntityBlock 的 rawText 可能是多行（实体名 + 属性块），例如：
```
CUSTOMER {
  string name
  int age
}
```

baseAssembler 的 indentBlock 函数已处理多行 rawText：对每一行应用 block 级 indent，保留 rawText 内部相对缩进（如属性块的 2 空格缩进）。空行不应用 indent（避免产生纯空白行）。

**ER 特化**：ErEntityBlock.serializeBlock 产出的 rawText 应包含完整实体块（含 `{` 和 `}`），由 baseAssembler 的 indentBlock 处理多行缩进。无需 ErAssembler 特化逻辑。

#### 设计点5：subgraph 块体多行处理

**ErSubgraphOpenBlock 的 rawText**：单行 `subgraph "Title" {`
**ErSubgraphCloseBlock 的 rawText**：单行 `}`
**subgraph 块体内容**（direction + 节点 ID 引用 + class 应用语句）：作为独立 Block 在 open/close 之间，由 Converter serialize 方向产出（带正确 indent）

baseAssembler 按原顺序拼接，openBlock 时 push 栈（indent + 2），closeBlock 时 pop 栈（LIFO 校验）。subgraph 块体内容的 indent 由 Converter serialize 方向计算（depth × 2 + 2，对齐 flowchart）。

## 技术调研结论

### baseAssembler 核心模式（已实现，diagramType 无关）

1. **assembleBlocks(blocks, options)** 通用拼装函数
2. **options.openBlockType / closeBlockType**：参数化嵌套边界（flowchart 用 subgraph-open/close，class 用 namespace-open/close，ER 用 subgraph-open/close）
3. **options.getScopeId**：回调提取 scopeId（flowchart/ER 从 subgraphId 提取，class 从 namespaceId 提取）
4. **options.preserveIndent**：控制缩进策略（默认 true，对齐 block.indent 字段）
5. **ContextStack LIFO 校验**：openBlock push / closeBlock pop，scopeId 不匹配或栈未归零时 throw 程序错误
6. **indentBlock 函数**：处理多行 rawText，对每一行应用 block 级 indent，空行不应用 indent

### ClassAssembler 核心模式（M3 已实现，结构最相似）

1. **委托 baseAssembler.assembleBlocks**：零代码重复
2. **固定 openBlockType/closeBlockType/getScopeId**：通过类常量定义
3. **assemble 签名**：`RecognizedBlock<string>[]`（兼容 IAssembler 接口，ClassRecognizedBlock 是子类型）
4. **无特化逻辑**：class Block 与 flowchart Block 都继承自 RecognizedBlock 基接口，含 rawText/indent

### FlowchartAssembler 核心模式（Stage 5 已实现）

1. **openBlockType='subgraph-open', closeBlockType='subgraph-close'**
2. **getScopeId 从 SubgraphOpenBlock/SubgraphCloseBlock 提取 subgraphId**
3. **与 ER 完全一致**（都用 subgraph 嵌套边界）

### assembler/index.ts 顶层入口模式

1. **ASSEMBLER_SUPPORTED_TYPES**：走新路径的 diagramType 集合（当前 flowchart + classDiagram，新增 erDiagram）
2. **generateHeader(graphCanvas)**：按 diagramType 生成 header（flowchart 含 direction，classDiagram/erDiagram 不含）
3. **getAssembler(diagramType)**：按 diagramType 选择 Assembler 实例
4. **assemble(canvas, options)**：frontmatter + header + body 组合

## 三套设计方案

### 方案A：完全套用 ClassAssembler 模式（保守稳健型）

**设计理念**：完全模仿 ClassAssembler 结构，ErAssembler 仅作为 baseAssembler 的薄包装，固定 openBlockType='subgraph-open'/closeBlockType='subgraph-close'/getScopeId 提取 subgraphId，无任何特化逻辑。

**ErAssembler 类实现（约 30 行）**：
```typescript
const ER_OPEN_BLOCK_TYPE = 'subgraph-open';
const ER_CLOSE_BLOCK_TYPE = 'subgraph-close';

function getErScopeId(block: RecognizedBlock<string>): string {
  return (block as ErSubgraphOpenBlock | ErSubgraphCloseBlock).subgraphId;
}

export class ErAssembler implements IAssembler {
  assemble(blocks: readonly RecognizedBlock<string>[], options?: AssembleUserOptions): string {
    return assembleBlocks(blocks, {
      preserveIndent: options?.preserveIndent,
      openBlockType: ER_OPEN_BLOCK_TYPE,
      closeBlockType: ER_CLOSE_BLOCK_TYPE,
      getScopeId: getErScopeId,
    });
  }
}
```

**assembler/index.ts 修改**：
- ASSEMBLER_SUPPORTED_TYPES 新增 'erDiagram'
- generateHeader 新增 `case 'erDiagram': return 'erDiagram';`
- getAssembler 新增 `case 'erDiagram': return erAssembler;`
- 实例化 erAssembler 单例

**优势**：
- 代码量最少（ErAssembler 约 30 行），完全复用 baseAssembler
- 与 ClassAssembler 结构完全一致，维护成本最低
- 改动量最小，风险最低

**劣势**：
- 无 ER 特化逻辑，所有 ER 语义由模块2 Converter 承担
- 若未来 ER 需要特殊拼装逻辑（如 subgraph 块内 direction 缩进特殊处理），需重构
- 未显式表达 ER 的 subgraph 嵌套语义（通过常量隐式表达）

**适用场景**：优先追求实现速度，接受无特化逻辑

### 方案B：套用模式 + ER 特化（平衡优化型，推荐）

**设计理念**：套用 ClassAssembler 的薄包装模式，但显式表达 ER 的 subgraph 嵌套语义——通过类型断言安全提取 subgraphId + 文档化 ER 的嵌套边界选择理由 + 预留特化扩展点（若未来 ER 需要特殊拼装逻辑）。

**ErAssembler 类实现（约 50 行）**：
```typescript
/**
 * erDiagram 嵌套边界 BlockType
 *
 * ER subgraph 嵌套边界与 flowchart 相同（subgraph-open/subgraph-close），
 * 与 class 的 namespace-open/namespace-close 不同。
 * 原因：ER 语法用 `subgraph "Title" { ... }` 表达嵌套，与 flowchart 一致；
 *       class 语法用 `namespace Name { ... }` 表达嵌套，故 BlockType 不同。
 */
const ER_OPEN_BLOCK_TYPE = 'subgraph-open';
const ER_CLOSE_BLOCK_TYPE = 'subgraph-close';

/**
 * 从 erDiagram openBlock/closeBlock 提取 scopeId（subgraphId）
 *
 * 类型断言安全：仅当 block.type === 'subgraph-open' 或 'subgraph-close' 时调用，
 * 对应 ErSubgraphOpenBlock / ErSubgraphCloseBlock，两者均有 subgraphId: string 必填字段。
 * 返回类型为 string（非 undefined），与 AssembleInternalOptions.getScopeId 签名一致。
 */
function getErScopeId(block: RecognizedBlock<string>): string {
  return (block as ErSubgraphOpenBlock | ErSubgraphCloseBlock).subgraphId;
}

/**
 * erDiagram 装配器
 *
 * 复用 baseAssembler.assembleBlocks 通用拼装函数，零代码重复。
 * 嵌套边界：subgraph-open（push 栈 + 输出）/ subgraph-close（pop 栈 LIFO 校验 + 输出）。
 * 其他 block（entity/relationship/class-apply/style/classDef/direction/accTitle/accDescription）
 *   → 统一输出 indent + rawText。
 *
 * 多行 rawText 处理（ErEntityBlock 的实体块含属性）：
 *   由 baseAssembler.indentBlock 函数处理，对每一行应用 block 级 indent，空行不应用 indent。
 */
export class ErAssembler implements IAssembler {
  assemble(blocks: readonly RecognizedBlock<string>[], options?: AssembleUserOptions): string {
    return assembleBlocks(blocks, {
      preserveIndent: options?.preserveIndent,
      openBlockType: ER_OPEN_BLOCK_TYPE,
      closeBlockType: ER_CLOSE_BLOCK_TYPE,
      getScopeId: getErScopeId,
    });
  }
}
```

**assembler/index.ts 修改**：
- ASSEMBLER_SUPPORTED_TYPES 新增 'erDiagram'
- generateHeader 新增 `case 'erDiagram': return 'erDiagram';`（无 direction 后缀，对齐 classDiagram [一-6-补] 修订）
- getAssembler 新增 `case 'erDiagram': return erAssembler;`
- 实例化 erAssembler 单例
- 文档化 ER header 生成理由（mermaid 官方 erDiagram 不支持 `erDiagram TB` header 语法）

**优势**：
- 完全复用 baseAssembler，零代码重复
- 显式文档化 ER 的 subgraph 嵌套边界选择理由和与 flowchart/class 的差异
- 类型断言安全（getScopeId 仅在 openBlock/closeBlock 时调用）
- 与 ClassAssembler 结构一致，维护成本低
- 预留特化扩展点（若未来 ER 需要特殊拼装逻辑，可在 ErAssembler 内部扩展）

**劣势**：
- 代码量略多于方案A（文档注释增加约 20 行）
- 实际逻辑与方案A完全一致（差异仅在文档化程度）

**适用场景**：追求架构一致性 + 显式文档化语义 + 预留扩展点

### 方案C：深度定制 ER 专用拼装逻辑（前沿创新型）

**设计理念**：不复用 baseAssembler.assembleBlocks，自行实现 ER 专用拼装逻辑，针对 ER 的 subgraph 块体结构（direction + 节点 ID 引用 + class 应用语句）做特殊处理。

**ErAssembler 类实现（约 100 行）**：
```typescript
export class ErAssembler implements IAssembler {
  assemble(blocks: readonly RecognizedBlock<string>[], options?: AssembleUserOptions): string {
    const preserveIndent = options?.preserveIndent ?? true;
    const stack = new ContextStack<string>();
    const lines: string[] = [];

    for (const block of blocks) {
      const indent = preserveIndent ? ' '.repeat(block.indent) : '';

      if (block.type === 'subgraph-open') {
        const erBlock = block as ErSubgraphOpenBlock;
        stack.push({ indent: block.indent + 2, scopeId: erBlock.subgraphId });
        lines.push(`${indent}${block.rawText}`);
        // ER 特化：subgraph 块内 direction 自动缩进
        // （实际由 Converter serialize 方向计算 indent，此处无需特化）
      } else if (block.type === 'subgraph-close') {
        const erBlock = block as ErSubgraphCloseBlock;
        const popped = stack.pop();
        if (popped.scopeId !== erBlock.subgraphId) {
          throw new Error(`scopeId mismatch`);
        }
        lines.push(`${indent}${block.rawText}`);
      } else if (block.type === 'entity') {
        // ER 特化：entity 块体多行处理（含属性块）
        const erBlock = block as ErEntityBlock;
        const rawText = erBlock.rawText;
        if (rawText.includes('\n')) {
          rawText.split('\n').forEach(line => {
            lines.push(line.length > 0 ? `${indent}${line}` : line);
          });
        } else {
          lines.push(`${indent}${rawText}`);
        }
      } else {
        lines.push(`${indent}${block.rawText}`);
      }
    }

    if (stack.depth() > 0) {
      throw new Error(`unclosed scope(s)`);
    }

    return lines.join('\n');
  }
}
```

**优势**：
- 可针对 ER 特殊场景做深度优化（如 entity 块体多行处理、subgraph 块内 direction 缩进）
- 不依赖 baseAssembler，可自由扩展

**劣势**：
- **违反 DRY 原则**：与 baseAssembler 逻辑 90% 重复（stack push/pop、LIFO 校验、indent 处理）
- **违反"做最对的，不做最简单的"**：baseAssembler 已通过 options 参数化支持 ER，无需重新实现
- 多行 rawText 处理已在 baseAssembler.indentBlock 函数实现，重复实现无意义
- 增加维护成本（两套拼装逻辑需同步维护）
- 与 flowchart/class Assembler 模式不一致，破坏架构一致性

**适用场景**：不推荐（违反 DRY 原则，baseAssembler 已能满足需求）

## L1 决策记录

| 时间戳 | 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|--------|--------|-------|-------|-------|----------|----------|
| 01:30 | Assembler 整体方案 | 完全套用ClassAssembler模式（薄包装无文档） | 套用模式+ER特化（文档化+预留扩展点） | 深度定制ER专用拼装逻辑 | 方案B | 完全复用 baseAssembler 零代码重复，显式文档化 ER subgraph 嵌套边界选择理由和与 flowchart/class 的差异，类型断言安全，预留特化扩展点，与 ClassAssembler 结构一致维护成本低 |

## 文件清单（基于方案B，已确认）

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/assembler/er-assembler.ts` | 新增 | ErAssembler 类：委托 baseAssembler.assembleBlocks，固定 openBlockType='subgraph-open'/closeBlockType='subgraph-close'/getScopeId 提取 subgraphId；文档化 ER subgraph 嵌套边界选择理由；类型断言安全 | packages/serializer/src/assembler |
| `packages/serializer/src/assembler/index.ts` | 修改 | ASSEMBLER_SUPPORTED_TYPES 新增 'erDiagram'；generateHeader 新增 `case 'erDiagram': return 'erDiagram'`（无 direction 后缀，对齐 classDiagram [一-6-补] 修订）；getAssembler 新增 `case 'erDiagram': return erAssembler`；实例化 erAssembler 单例；re-export ErAssembler | packages/serializer/src/assembler |
| `packages/serializer/src/parser/er/er-parser.ts` | 删除 | 老 er-parser.ts（功能由 er-recognizer + er-converter 接管，模块3 完成后执行删除） | packages/serializer/src/parser/er |
| `packages/serializer/src/parser/er/er-db.ts` | 删除 | 老 er-db.ts（功能由 er-recognizer 的 ErRecognizerCollector 接管；subgraph 整理逻辑 makeUniq/subgraphNodeCache 和 getCompiledStyles 已迁移到 er-recognizer，模块3 完成后执行删除） | packages/serializer/src/parser/er |
| `packages/serializer/src/serializer/er/*.ts` | 删除 | 老 er-serializer 全部文件（功能由 er-converter + er-assembler 接管，模块3 完成后执行删除） | packages/serializer/src/serializer/er |
| `packages/serializer/src/parser/er/types.ts` | 保留 | 现有 EntityNode/Attribute/Relationship/RelSpec/EntityClass/ErSubGraph 类型定义被 er-recognizer 和 er-converter 复用；新增 ErDBYY 接口契约 | packages/serializer/src/parser/er |
| `packages/serializer/src/parser/er/constants.ts` | 保留 | CARDINALITY/IDENTIFICATION 常量被 er-recognizer 和 er-converter 复用 | packages/serializer/src/parser/er |
| `packages/serializer/src/parser/jison/er-parser.js` | 保留 | jison 生成的解析器，被 er-recognizer 调用 | packages/serializer/src/parser/jison |
| `packages/serializer/src/parse-dispatcher.ts` | 修改 | erDiagram 走新路径（recognize → converter → assembler），删除老 er-parser.ts 调用（模块3 完成后执行） | packages/serializer/src |

**模块边界**：所有改动在 `packages/serializer/src` 内，不跨包。新增 er-assembler 为纯拼装逻辑，不引用 React/DOM/server。老路径删除在模块3 完成后统一执行，避免中途破坏现有功能。

## 调用路径

### serialize 方向（Block 流 → 代码字符串）

```
ErRecognizedBlock[]（来自模块2 Converter serialize，含 rawText/indent 字段）
  ↓ assembler/index.ts: assemble(canvas, options)
  ↓ 1. 生成 frontmatter（当 metadata.title 存在时，产出 `---\ntitle: xxx\n---\n`）
  ↓ 2. 生成 header（generateHeader：`erDiagram`，无 direction 后缀）
  ↓ 3. ConverterRegistry.serialize(canvas, 'erDiagram') → ErRecognizedBlock[]
  ↓ 4. ErAssembler.assemble(blocks, options)：
    ↓ 委托 baseAssembler.assembleBlocks(blocks, { openBlockType: 'subgraph-open', closeBlockType: 'subgraph-close', getScopeId: getErScopeId, preserveIndent })
    ↓ 遍历 blocks：
      ├─ subgraph-open → stack.push({indent: block.indent + 2, scopeId: block.subgraphId}) + 输出 indent + rawText
      ├─ subgraph-close → stack.pop()（LIFO 校验 scopeId 匹配）+ 输出 indent + rawText
      └─ 其他 block（entity/relationship/class-apply/style/classDef/direction/accTitle/accDescription）→ 输出 indent + rawText
    ↓ 栈未归零校验（depth === 0，否则 throw 程序错误）
    ↓ 返回 body 字符串
  ↓ 5. 组合 frontmatter + header + body + 末尾换行符 → code
  ↓ 返回 { code, errors: [] }
```

**跨模块调用点**：
- assembler/er-assembler.ts → assembler/base-assembler.ts（assembleBlocks，复用）
- assembler/er-assembler.ts → assembler/types.ts（IAssembler/AssembleUserOptions 接口）
- assembler/er-assembler.ts → recognizer/types.ts（ErSubgraphOpenBlock/ErSubgraphCloseBlock 类型断言）
- assembler/index.ts → assembler/er-assembler.ts（实例化 + 路由）
- assembler/index.ts → converter/registry.ts（converterRegistry.serialize，复用）

## 接口签名

### ErAssembler 类签名（assembler/er-assembler.ts）

```typescript
/**
 * erDiagram 装配器
 *
 * 复用 baseAssembler.assembleBlocks 通用拼装函数，零代码重复。
 * 嵌套边界：subgraph-open（push 栈 + 输出）/ subgraph-close（pop 栈 LIFO 校验 + 输出）。
 * 其他 block → 统一输出 indent + rawText。
 *
 * 多行 rawText 处理（ErEntityBlock 的实体块含属性）：
 *   由 baseAssembler.indentBlock 函数处理，对每一行应用 block 级 indent，空行不应用 indent。
 *
 * 程序错误不可包容：栈 underflow、scopeId 不匹配、栈未归零 → 直接 throw（对齐 institution.md 第1.7条）。
 */
export class ErAssembler implements IAssembler {
  /**
   * 组装 blocks 为 erDiagram 代码字符串
   *
   * @param blocks - RecognizedBlock 数组（由 ErConverterRegistry.serialize 产出，含正确 indent + rawText）
   * @param options - 用户面向组装选项（仅 preserveIndent；openBlockType/closeBlockType/getScopeId 由本类固定）
   * @returns body 字符串（不含 header，header 由入口函数 assemble() 生成）
   * @throws Error 当 subgraph-open/close 不配对或 scopeId 不匹配时（由 baseAssembler 抛出）
   */
  assemble(
    blocks: readonly RecognizedBlock<string>[],
    options?: AssembleUserOptions,
  ): string;
}
```

### assembler/index.ts 修改点

```typescript
// 1. ASSEMBLER_SUPPORTED_TYPES 新增 'erDiagram'
const ASSEMBLER_SUPPORTED_TYPES: ReadonlySet<DiagramType> = new Set([
  'flowchart',
  'classDiagram',
  'erDiagram',  // 新增
]);

// 2. generateHeader 新增 erDiagram 分支
function generateHeader(graphCanvas: GraphCanvasState): string {
  switch (graphCanvas.diagramType) {
    case 'flowchart': {
      const direction = graphCanvas.direction ?? DEFAULT_FLOWCHART_DIRECTION;
      return `flowchart ${direction}`;
    }
    case 'classDiagram':
      // [一-6-补] 修订：classDiagram header 无 direction 后缀
      return 'classDiagram';
    case 'erDiagram':
      // 对齐 classDiagram [一-6-补] 修订：erDiagram header 无 direction 后缀
      // mermaid 官方 erDiagram 不支持 `erDiagram TB` header 语法
      // 顶层 direction 由 Converter 全局指令步骤产出 DirectionBlock（在 body 中）
      return 'erDiagram';
    default:
      throw new Error(`Assembler: generateHeader unsupported diagramType '${graphCanvas.diagramType}'`);
  }
}

// 3. getAssembler 新增 erDiagram 分支
function getAssembler(diagramType: DiagramType): IAssembler {
  switch (diagramType) {
    case 'flowchart':
      return flowchartAssembler;
    case 'classDiagram':
      return classAssembler;
    case 'erDiagram':
      return erAssembler;  // 新增
    default:
      throw new Error(`Assembler: getAssembler unsupported diagramType '${diagramType}'`);
  }
}

// 4. 实例化 erAssembler 单例
const erAssembler = new ErAssembler();

// 5. re-export ErAssembler
export { ErAssembler } from './er-assembler.js';
```

## 用户交互设计

本模块为序列化层内部组件，无直接用户交互。用户交互体现在：
- **代码编辑器输出**：用户在画布编辑 → GraphCanvasState 变更 → Converter.serialize → Block 流 → ErAssembler.assemble → 代码字符串 → 显示在代码编辑器
- **错误提示**：栈未归零/scopeId 不匹配时 throw 程序错误，由上层捕获并报告给用户

## 数据流转设计

### serialize 方向（Block 流 → 代码字符串）

```
1. ErRecognizedBlock[]（来自模块2 Converter serialize，含 rawText/indent 字段）
   ↓ assembler/index.ts: assemble(canvas, options)
2. 生成 frontmatter（当 metadata.title 存在时）：
   `---\ntitle: ${title}\n---\n`
3. 生成 header：`erDiagram`（无 direction 后缀）
4. ConverterRegistry.serialize(canvas, 'erDiagram') → ErRecognizedBlock[]
5. ErAssembler.assemble(blocks, options)：
   ├─ 委托 baseAssembler.assembleBlocks(blocks, { openBlockType: 'subgraph-open', closeBlockType: 'subgraph-close', getScopeId: getErScopeId, preserveIndent })
   ├─ 遍历 blocks：
   │  ├─ ErSubgraphOpenBlock（type='subgraph-open'）：
   │  │  ├─ stack.push({ indent: block.indent + 2, scopeId: block.subgraphId })
   │  │  └─ 输出 indent + rawText（单行 `subgraph "Title" {`）
   │  ├─ ErSubgraphCloseBlock（type='subgraph-close'）：
   │  │  ├─ popped = stack.pop()
   │  │  ├─ LIFO 校验：popped.scopeId === block.subgraphId，否则 throw
   │  │  └─ 输出 indent + rawText（单行 `}`）
   │  ├─ ErEntityBlock（type='entity'）：
   │  │  └─ 输出 indent + rawText（多行，由 indentBlock 处理每行缩进，含 `{` 和 `}` + 属性块）
   │  ├─ ErRelationshipBlock（type='relationship'）：
   │  │  └─ 输出 indent + rawText（单行 `A ||--o{ B : "has"`）
   │  ├─ ErClassApplyBlock / ErStyleBlock / ErClassDefBlock / ErDirectionBlock / ErAccTitleBlock / ErAccDescriptionBlock：
   │  │  └─ 输出 indent + rawText（单行）
   │  └─ （无 CommentBlock/BlankBlock，ER 不支持注释语法）
   ├─ 栈未归零校验：stack.depth() === 0，否则 throw 程序错误
   └─ 返回 body 字符串
6. 组合：code = frontmatter + header + '\n' + body + '\n'
7. 返回 { code, errors: [] }
```

### 关键不变量

1. **subgraph 嵌套配对**：ErSubgraphOpenBlock.subgraphId 必须与对应 ErSubgraphCloseBlock.subgraphId 匹配（LIFO 顺序）
2. **栈未归零校验**：解析结束时 stack.depth() 必须为 0，否则 throw 程序错误（unclosed subgraph）
3. **indent 一致性**：block.indent 由模块2 Converter serialize 方向计算（depth × 2，subgraph 嵌套深度 × 2），baseAssembler 按原样应用
4. **多行 rawText 处理**：ErEntityBlock 的 rawText 含多行（实体块 + 属性），由 baseAssembler.indentBlock 函数对每行应用 block 级 indent，空行不应用 indent
5. **header 无 direction 后缀**：erDiagram header 是 `erDiagram`，顶层 direction 由模块2 Converter 全局指令步骤产出 DirectionBlock（在 body 中）
6. **frontmatter 在 header 之前**：title 作为文档级元数据，在 diagramType 声明之前产出

## L2 子功能划分

| L2 子功能 | 职责 | 文件 | 优先级 |
|----------|------|------|--------|
| L2-1 | ErAssembler 类（委托 baseAssembler + 文档化 ER 嵌套边界） | assembler/er-assembler.ts（新增） | P0 |
| L2-2 | assembler/index.ts 接入 erDiagram 路由（ASSEMBLER_SUPPORTED_TYPES + generateHeader + getAssembler + 实例化 + re-export） | assembler/index.ts（修改） | P0 |
| L2-3 | parse-dispatcher 路由切换（erDiagram 走新路径 recognize → converter → assembler） | parse-dispatcher.ts（修改，模块3 完成后执行） | P1 |
| L2-4 | 老路径删除（er-parser.ts + er-serializer.ts + er-db.ts 标记废弃，模块3 完成后执行） | parser/er/ + serializer/er/（删除/标记废弃） | P1 |

## 验证清单

实现完成后需验证：
- [ ] `pnpm --filter @mermaid2aichat/serializer typecheck` 通过
- [ ] `pnpm --filter @mermaid2aichat/serializer test` 通过（含 er-assembler 单元测试）
- [ ] grep `erDiagram` 在 parse-dispatcher.ts 走新路径（recognize → converter → assembler）
- [ ] ErAssembler 类实现 IAssembler 接口
- [ ] ErAssembler 委托 baseAssembler.assembleBlocks，零代码重复
- [ ] openBlockType='subgraph-open', closeBlockType='subgraph-close'
- [ ] getScopeId 从 ErSubgraphOpenBlock/ErSubgraphCloseBlock 提取 subgraphId（类型断言安全）
- [ ] assembler/index.ts: ASSEMBLER_SUPPORTED_TYPES 包含 'erDiagram'
- [ ] assembler/index.ts: generateHeader 对 erDiagram 返回 'erDiagram'（无 direction 后缀）
- [ ] assembler/index.ts: getAssembler 对 erDiagram 返回 erAssembler 实例
- [ ] assembler/index.ts: re-export ErAssembler
- [ ] subgraph 嵌套配对校验：open/close scopeId 匹配（LIFO 顺序）
- [ ] 栈未归零校验：解析结束时 stack.depth() === 0
- [ ] 多行 rawText 处理：ErEntityBlock 的实体块（含属性）正确缩进
- [ ] header 无 direction 后缀：顶层 direction 由 Converter 产出 DirectionBlock（在 body 中）
- [ ] frontmatter 在 header 之前：title 作为文档级元数据
- [ ] 双端代码同步：无需（Assembler 为 serializer 内部组件，不涉及 web-editor/vscode-extension 字段变更）

## 评审记录

- **评审时间**: 2026-07-07 01:30
- **评审结论**: 用户确认方案B（套用模式 + ER 特化）
- **推荐方案**: 方案B（套用模式 + ER 特化）
- **修订历史**: 无
