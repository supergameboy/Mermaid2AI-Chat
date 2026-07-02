# 平级 Subgraph 识别 Bug 修复设计文档

## 状态
[已执行]

## 背景

### 问题描述
用户反馈：Mermaid 代码识别（parse）后，平级（sibling）subgraph 全部被错误识别为深度嵌套结构，丢失平级处理能力。

证据（`temp/原代码.md` → `temp/处理后代码.md`）：
- 原代码有 7 个平级顶层 subgraph（`Start / L0 / L1 / L2_L3 / Validate / DocGen / FinalValidate`），仅靠箭头连接
- 处理后代码变成 9 层深度嵌套（`FinalValidate` 包 `DocGen` 包 `Validate` ... 包 `Start`），结构完全错乱

### 根因分析

`packages/serializer/src/recognizer/flowchart-recognizer.ts` 的 `RecognizerCollector` 把原设计文档（`modular-recognizer-converter-assembler.md` 决策11）要求的栈结构 `pendingStack: PendingList[]` 简化为单数组 `blocks`。

文件头部注释（line 17-29）自述：
> 实际实现简化为单数组。这是等价的，因为 jison 的 addSubGraph 调用顺序保证了 blocks 的正确性（嵌套 subgraph 先调用 addSubGraph，外层 subgraph 后调用）。

该论证只对**嵌套 subgraph**成立，对**平级 subgraph** 错误：

jison 的 `addSubGraph` 是后序调用（内层先、外层后）。对于平级 subgraph：
1. 第一个 subgraph `addSubGraph` 调用后，`this.blocks = [open1, ...children1, close1]`
2. 第二个 subgraph `addSubGraph` 调用时，`this.blocks` 仍累积第一个 subgraph 的打包结果
3. 第二个 subgraph 把第一个 subgraph（已打包）当作自己的 `childBlocks`，导致错误嵌套

代码位置 `flowchart-recognizer.ts:1134-1163`：
```typescript
// BUG: this.blocks 是累积的，平级 subgraph 会把前一个 subgraph 当作自己的 child
const childBlocks = this.blocks.map((b) => ({ ...b, indent: b.indent + 2 }));
// ...
this.blocks = [openBlock, ...childBlocks, closeBlock];
```

### 为什么原设计文档要求栈结构

原设计文档决策11 要求 `pendingStack: PendingList[]`（栈结构），每个 subgraph 对应一个独立的 list。`enterScope` push 新 list，`exitScope` pop list 作为 childBlocks。这能正确区分不同 subgraph 的子内容。

但 jison 0.4.18 的 grammar 不支持 mid-rule action（已通过 `temp/test-midrule.mjs` 验证：`Parse error... Expecting ';', '|', got 'ID'`），无法在 `subgraph ... document end` 规则中插入 `enterScope` 调用。原实现因此"简化"为单数组，引入了此 bug。

## 修复方案

### 核心思路

利用 jison 0.4.18 支持的**独立非终结符**机制，将 `subgraph` token 归约为 `subgraphStart` 非终结符，在归约时调用 `enterScope()`。这等价于 mid-rule action，但兼容 jison 0.4.18。

已通过 `temp/test-subgraph-start.mjs` 验证（3 个测试用例全部通过）：
- 两个平级 subgraph → 顶层有 2 个平级 subgraph ✓
- 嵌套 subgraph → 内层在外层的 blocks 内 ✓
- 三个平级 subgraph → 顶层有 3 个平级 subgraph ✓

### 方案选型对比

| 方案 | 可行性 | 优点 | 缺点 |
|------|--------|------|------|
| **A. mid-rule action** | ✗ jison 0.4.18 不支持 | 最干净 | 语法错误，无法编译 |
| **K. subgraphStart 独立非终结符** | ✓ 已验证 | 干净，jison 原生支持 | 偏离 mermaid 官方 jison（新增 1 条规则） |
| **B. 利用 list 参数重建** | ✗ 信息不足 | 不改 jison | list 元素是 `string[]\|string\|{stmt:'dir'}`，无法 1:1 重建 block（缺 indent/sourceLine/type） |
| **H. 基于 sourceLine 重建** | ✗ 信息不足 | 不改 jison | SubgraphOpenBlock.sourceLine 是 undefined，无法确定区间 |

**结论**：方案 K 是唯一可行的干净方案。

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/jison/flow.jison` | 修改 | 新增 `subgraphStart` 非终结符，3 条 subgraph 规则改用它 | serializer/parser |
| `packages/serializer/src/parser/flowchart/flow-db.ts` | 修改 | FlowDBYY 接口新增 `enterScope` 方法签名 | serializer/parser |
| `packages/serializer/src/recognizer/flowchart-recognizer.ts` | 修改 | RecognizerCollector 恢复栈结构，实现 enterScope，修改所有 push 目标 | serializer/recognizer |
| `packages/serializer/test/flowchart/sibling-subgraph-bug.test.ts` | 已存在 | 回归测试（4 用例，3 之前失败） | serializer/test |

## 调用路径

### 修复后的解析流程（以 `subgraph A ... end subgraph B ... end` 为例）

```
1. lexer 扫描 'subgraph' → return 'subgraph' token
2. parser 归约 subgraphStart: subgraph
   → 调用 yy.enterScope()
   → pendingStack.push([])  [depth: 1 → 2]
3. parser 匹配 SPACE textNoTags SQS text SQE separator
4. parser 递归解析 document（A 的内容）
   → addVertex/addLink 等 push block 到 pendingStack[top]（A 的 scope）
5. parser 匹配 'end'
6. parser 归约 subgraphItem: subgraphStart ... document end
   → 调用 yy.addSubGraph(...)
   → addSubGraph 内部：
     a. childBlocks = pendingStack.pop()  [pop A 的 scope，depth: 2 → 1]
     b. 为 childBlocks 递增 indent (+2)
     c. 创建 openBlock + closeBlock
     d. pendingStack[top].push(openBlock, ...childBlocks, closeBlock)  [push 到顶层]
7. 重复 1-6 解析 B
   → B 的打包结果 push 到 pendingStack[0]（顶层），与 A 平级
8. 解析结束，getBlocks() 返回 pendingStack[0]
   → [openA, ...A的children, closeA, openB, ...B的children, closeB]  ✓ 平级
```

### 嵌套 subgraph 验证（`subgraph A ... subgraph B ... end end`）

```
1. enterScope() → push scope_A [depth 2]
2. enterScope() → push scope_B [depth 3]
3. B 的内容 push 到 scope_B
4. addSubGraph(B):
   a. childBlocks = pop scope_B [depth 3 → 2]
   b. 打包 [openB, ...B_children, closeB]
   c. push 到 scope_A
5. addSubGraph(A):
   a. childBlocks = pop scope_A [depth 2 → 1]（含 B 的打包结果）
   b. 打包 [openA, ...A_children(含B), closeA]
   c. push 到顶层
6. getBlocks() → [openA, openB, ...B_children, closeB, ...A其他children, closeA]  ✓ 嵌套
```

## 接口签名

### 1. `flow-db.ts` — FlowDBYY 接口新增

```typescript
export interface FlowDBYY {
  // ... 现有方法 ...
  /** 进入 subgraph 作用域（jison subgraphStart 归约时调用） */
  enterScope: () => void;
}
```

### 2. `flowchart-recognizer.ts` — RecognizerCollector 修改

```typescript
class RecognizerCollector implements FlowDBYY {
  /**
   * block 栈（恢复决策11 原设计）
   * - pendingStack[0] 是顶层 scope
   * - 每次 enterScope push 新 scope，addSubGraph pop 当前 scope 作为 childBlocks
   */
  private pendingStack: FlowchartRecognizedBlock[][] = [[]];

  /** 进入 subgraph 作用域 */
  public enterScope(): void {
    this.pendingStack.push([]);
  }

  /** push block 到当前 scope（替代 this.blocks.push） */
  private pushBlock(block: FlowchartRecognizedBlock): void {
    this.pendingStack[this.pendingStack.length - 1].push(block);
  }

  /** 获取收集的 block 列表（返回顶层 scope） */
  public getBlocks(): readonly FlowchartRecognizedBlock[] {
    return this.pendingStack[0];
  }

  /** addSubGraph 修改核心 */
  public addSubGraph(
    _id: { text: string } | undefined,
    list: unknown[],
    _title: { text: string; type: string } | undefined,
  ): string {
    // ... id/title/dir 处理保持不变 ...

    // 修改点：pop 当前 scope 作为 childBlocks（替代 this.blocks.map）
    const rawChildBlocks = this.pendingStack.pop() ?? [];
    const childBlocks = rawChildBlocks.map((b) => ({
      ...b,
      indent: b.indent + 2,
    }));

    const openBlock: SubgraphOpenBlock = { /* ... indent: 0 ... */ };
    const closeBlock: SubgraphCloseBlock = { /* ... indent: 0 ... */ };

    // 修改点：push 到外层 scope（替代 this.blocks = [...]）
    const packagedBlocks = [openBlock, ...childBlocks, closeBlock];
    this.pendingStack[this.pendingStack.length - 1].push(...packagedBlocks);

    return id;
  }
}
```

**所有 `this.blocks.push(block)` 改为 `this.pushBlock(block)`**（17 处，line 705/745/782/847/862/902/917/959/977/1000/1026/1061/1088/1190/1202/1214）。

### 3. `flow.jison` — 新增 subgraphStart 规则

```jison
// 新增规则（在 subgraph 规则前）
subgraphStart
  : subgraph { yy.enterScope(); }
  ;

// 3 条 subgraph 规则修改：subgraph → subgraphStart
subgraphStatement
  : subgraphStart SPACE textNoTags SQS text SQE separator document end
  { $$ = yy.addSubGraph($textNoTags, $document, $text); }
  | subgraphStart SPACE textNoTags separator document end
  { $$ = yy.addSubGraph($textNoTags, $document, $textNoTags); }
  | subgraphStart separator document end
  { $$ = yy.addSubGraph(undefined, $document, undefined); }
  ;
```

注：原规则在 `statement` 中的引用需同步更新（`flow.jison:519` 的 `subgraph` token 引用改为 `subgraphStatement` 非终结符，或保留原有 production 名称仅替换开头 token）。具体改动以最小化为原则，只把 production 右侧开头的 `subgraph` token 替换为 `subgraphStart` 非终结符。

## 评审检查点

- [x] 设计符合「做最对的，不做最简单的」— 恢复原设计文档要求的栈结构，而非 workaround
- [x] 设计不引入 fallback 掩盖缺陷 — 直接修复根因（单数组 → 栈结构）
- [x] 设计不破坏单一数据源 — pendingStack 是 block 流的唯一来源
- [x] 设计不保留过渡期代码 — 直接到位
- [x] 设计与现有架构无冲突 — 仅扩展 FlowDBYY 接口和 RecognizerCollector 内部实现
- [x] jison 修改最小化 — 仅新增 1 条 `subgraphStart` 规则，3 条 subgraph 规则替换开头 token
- [x] 已通过技术验证 — `temp/test-subgraph-start.mjs` 3 个用例全部通过

## 风险与验证

### 风险
1. **jison 重新编译**：修改 `flow.jison` 后需运行 `pnpm compile:jison` 重新生成 `flow-parser.js`
2. **现有测试回归**：`flowchart-behavior.test.ts` 的 CI/CD subgraph 测试只检查计数不检查 parentId，可能漏检。需依赖 `sibling-subgraph-bug.test.ts` 的 4 个用例

### 验证计划
1. 运行 `sibling-subgraph-bug.test.ts`：4 个用例全部通过
2. 运行 `flowchart-behavior.test.ts`：现有测试不回归
3. 运行 `pnpm --filter @mermaid2aichat/serializer test`：全量测试通过
4. 用 `temp/原代码.md` 做 round-trip 验证：parse → serialize 结构与原代码一致（平级 subgraph 保持平级）

## 实施记录

### 实施结果
- [x] `flow.jison` 新增 `subgraphStart` 非终结符，3 条 subgraph 规则替换开头 token
- [x] `flow-db.ts` 接口调整（见架构改进）
- [x] `flowchart-recognizer.ts` 恢复 pendingStack 栈结构，17 处 pushBlock 替换
- [x] jison 重新编译成功（`pnpm compile:jison`）
- [x] `sibling-subgraph-bug.test.ts` 4 用例全部通过
- [x] 全量 926 测试通过，无回归
- [x] 原代码 round-trip 验证：7 个平级顶层 subgraph + 2 个嵌套（ModuleA/ModuleB 在 L1 内），结构与原代码一致
- [x] 多重嵌套测试：3 层、4 层、平级+嵌套+平级，全部通过，round-trip 一致性通过
- [x] 类型检查通过

### 架构改进（子 Agent 审查建议）

实施过程中由 fractal-analyzer 子 Agent 独立审查，发现并修复了以下架构问题：

1. **分离 RecognizerYY 接口**（P1 架构异味修复）：
   - `enterScope` 从 `FlowDBYY` 移出，新增 `RecognizerYY extends FlowDBYY` 接口
   - `FlowDBYY` 恢复为纯 `FlowDB` 方法签名子集
   - `RecognizerCollector implements RecognizerYY`
   - 理由：`enterScope` 是 Recognizer 专有方法（FlowDB 不需要），塞进 FlowDBYY 破坏接口语义

2. **addSubGraph 显式不变量断言**（P2 fallback 消除）：
   - `this.pendingStack.pop() ?? []` 改为 `pop()` + `if (undefined) throw`
   - 理由：`?? []` 可能掩盖 enterScope/addSubGraph 失配 bug，改为显式前置契约校验

3. **getBlocks 栈深不变量断言**（P2 边界保护）：
   - 新增 `if (this.pendingStack.length !== 1) throw`
   - 理由：解析结束时 pendingStack 应只剩 1 个元素（顶层 scope），否则说明有未关闭 subgraph

### 第二个问题（自动识别切换图功能）验证
- `detectDiagramType` 功能正常：flowchart/graph/sequenceDiagram/classDiagram/stateDiagram 全部正确识别
- 原代码识别为 flowchart，round-trip 后仍识别为 flowchart
- 结论：第二个问题是平级 subgraph bug 的后果（结构错乱导致渲染失效），修复 bug 后已解决

### 既有架构债（本次未处理，记录待后续）
- `jison-parser.ts` 的 `parseFlowchart` 死路径（Stage 6 切换前遗留，不设 `parser.yy`）
- `FlowDB` 类未被实例化用作 yy，但保留在代码中
- 这些是既有问题，非本次修复引入，待后续清理
