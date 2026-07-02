# 节点归属 Bug 修复设计文档

## 状态
[已执行]

## 背景

### 问题描述

节点归属的两个层面问题：

1. **平级 subgraph 场景**（v1 修复）：节点 B 在 `subgraph Start` 中带形状定义（`A[获取当前时间] --> B[收集用户初步想法]`），随后在 `subgraph L0` 中作为裸引用出现（`B --> C[识别设计决策点]`）时，B 被错误归属到 L0 而非 Start。

2. **嵌套 subgraph 场景**（v2 修订）：节点 I1 在外层 `subgraph L1` 中声明（`I1[模块A设计]`），随后在内层 `subgraph ModuleA` 中作为边端点被引用（`I1 --> MA1`）时，B 被错误归属到 L1。经 mermaid.live 官方渲染验证，I1 应归属 ModuleA（内层 subgraph）。

### v2 修订触发

v1 修复采用"首次声明归属"（first-wins）语义，基于对 Mermaid 官方 `addVertex` 的推断。用户用 mermaid.live 验证嵌套 subgraph 场景后指出：官方渲染中 I1 归属 ModuleA（内层），而 v1 的 first-wins 把 I1 留在 L1（外层）。

阅读官方源码 `mermaid-develop/packages/mermaid/src/diagrams/flowchart/flowDb.ts` 后确认：**Mermaid 节点归属由 `addSubGraph` + `makeUniq` 决定，不是由 `addVertex` 决定**。v1 对官方语义的理解有误。

## 根因分析（v2 更正）

### Mermaid 官方归属机制（源码验证）

**机制 1：`addSubGraph` 调用顺序是"由内向外"**

`flow.jison:380-381` 语法规则：
```
subgraph SPACE textNoTags SQS text SQE separator document end
  → $$=yy.addSubGraph($textNoTags,$document,$text)
```

jison LALR 解析器在遇到 `end` token 时归约 `subgraph ... end` 规则。因此嵌套 subgraph 的 `addSubGraph` 调用顺序是**由内向外**：内层 subgraph 先注册，外层后注册。

**机制 2：`makeUniq` 移除已被其他 subgraph 声明的节点**

`flowDb.ts:742`：
```typescript
// Remove the members in the new subgraph if they already belong to another subgraph
subGraph.nodes = this.makeUniq(subGraph, this.subGraphs).nodes;
```

`flowDb.ts:961-969`：
```typescript
public makeUniq(sg: FlowSubGraph, allSubgraphs: FlowSubGraph[]) {
  const res: string[] = [];
  sg.nodes.forEach((_id, pos) => {
    if (!this.exists(allSubgraphs, _id)) {  // 不在已注册的 subgraph 中 → 保留
      res.push(sg.nodes[pos]);
    }
  });
  return { nodes: res };
}
```

**机制 3：边语句将两端节点加入 subgraph 的 node list**

`flow.jison:405-406`：
```
vertexStatement: vertexStatement link node
  { yy.addLink(...); $$ = { stmt: $node, nodes: $node.concat($vertexStatement.nodes) } }
```

边端点通过 `vertexStatement.nodes` 被收集到 `document`（subgraph body），进而进入 subgraph 的 node list。

**综合规则：内层 subgraph 先注册 + makeUniq 先注册先占 = 内层优先归属**

对嵌套场景（I1 在 L1 声明、ModuleA 引用）：
1. ModuleA 的 `addSubGraph` 先调用，ModuleA 的 document 包含 `[MA1,..., I1]`（`I1 --> MA1` 把 I1 加入 ModuleA 的 node list）→ ModuleA 占有 I1
2. L1 的 `addSubGraph` 后调用，L1 的 document 包含 `[I1, I2, ...]`，但 `makeUniq` 移除 I1（已被 ModuleA 占）→ L1 不再占有 I1

**结论**：Mermaid 归属规则是"内层 subgraph 优先"（deepest-wins），不是"首次声明优先"（first-wins）。

### 我们的实现 Bug

我们的架构与 Mermaid 不同：归属由 Converter 的 `parentStack` 在 `registerNode` 时决定，而非 `addSubGraph` + `makeUniq` 后处理。

- jison 解析 `I1 --> MA1` 时，对 I1（裸引用）和 MA1 都调用 `addVertex`（`flow.jison:469`）
- Recognizer 镜像此行为，产出 VertexBlock{I1}（无 label/shape）push 到当前 scope
- VertexConverter 设置 `parentId = context.currentParent()`（ModuleA）并调用 `registerNode`

**v1 Bug**：`mergeNode` 无条件跳过 `parentId`（first-wins），导致 I1 的 parentId 停留在首次注册的 L1，ModuleA 的更深层 parentId 无法覆盖。

**v2 修复**：`registerNode` 改用 deepest-wins —— 比较 incoming 与 existing 的 parentId 嵌套深度，incoming 更深时覆盖。

## 修复方案（v2：deepest-wins）

### 核心思路

在 `registerNode` 中，对已存在的节点做深度比较：
- `incoming.parentId` 深度 > `existing.parentId` 深度 → 覆盖（移到内层 subgraph）
- 深度相同 → 保留 existing（先声明先占，处理平级 subgraph）
- 深度更浅 → 保留 existing（不回退到外层 subgraph）
- `incoming.parentId` 为 undefined → 保留 existing（不回退到顶层）

`mergeNode` 仍跳过 `parentId`（保持 v1 实现），由 `registerNode` 在 merge 后显式设置 `effectiveParentId`。

### 归属规则验证

| 场景 | 首次注册 | 后续注册 | first-wins(v1) | deepest-wins(v2) | Mermaid 官方 | v2 正确？ |
|------|---------|---------|----------------|-------------------|-------------|-----------|
| 带形状在 Start，裸引用在 L0（平级，depth=1） | parentId=Start | parentId=L0 | Start ✓ | Start ✓（同深度保留） | Start ✓ | ✓ |
| 裸引用在 Start，带形状在 L0（平级，depth=1） | parentId=Start | parentId=L0 | Start ✓ | Start ✓（同深度保留） | Start ✓ | ✓ |
| I1 在 L1 声明，ModuleA 引用（L1 depth=1, ModuleA depth=2） | parentId=L1 | parentId=ModuleA | L1 ✗ | ModuleA ✓ | ModuleA ✓ | ✓ |
| B 在 Outer 声明，Inner 引用（Outer depth=1, Inner depth=2） | parentId=Outer | parentId=Inner | Outer ✗ | Inner ✓ | Inner ✓ | ✓ |
| B 在 Inner 声明，Outer 引用（Inner depth=2, Outer depth=1） | parentId=Inner | parentId=Outer | Inner ✓ | Inner ✓（更浅不覆盖） | Inner ✓ | ✓ |
| 顶层定义，subgraph 内引用（depth=0→1） | 无 parentId | parentId=S | 顶层 ✓ | S ✓（depth 1 > 0，incoming 更深覆盖） | S ✓ | ✓ |

**关键**：v1 的平级 subgraph 测试用例（场景1/2/4/5/6/round-trip，同深度）在 v2 下结果不变（同深度 → 保留 existing = first-wins），无回归。场景3（顶层→subgraph，深度 0→1）非平级：v2 修正为移入 subgraph，对齐 Mermaid 官方 `makeUniq` 语义（无其他 subgraph 占有时，subgraph 占有该节点）。

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/converter/registry.ts` | 修改 | `registerNode` 新增 deepest-wins 深度比较 + `getNodeDepth` 辅助方法 | serializer/converter |
| `packages/serializer/test/flowchart/node-attribution.test.ts` | 修改 | 新增嵌套 subgraph 归属测试（v2）+ 保留平级 subgraph 测试（v1） | serializer/test |

## 调用路径

### v2 修复后的 parentId 数据流（嵌套场景）

```
Recognizer（jison 源码顺序）:
  L1 作用域: addVertex(I1, label='模块A设计') → VertexBlock{I1, label}
  ModuleA 作用域: addVertex(I1)（裸引用，边 I1-->MA1 的左端点）→ VertexBlock{I1, 无 label}

Converter:
  SubgraphOpen(L1) → pushParent('L1')
  VertexBlock{I1, label} → registerNode(I1, parentId='L1')
    → I1 不存在 → 创建: {id:'I1', parentId:'L1', data:{label:'模块A设计'}}
  SubgraphOpen(ModuleA) → pushParent('ModuleA')
  VertexBlock{I1, 无label} → registerNode(I1, parentId='ModuleA')
    → I1 已存在 → mergeNode(existing, incoming)
      → data.label: 保留 '模块A设计'（incoming 无 label key）
    → deepest-wins: getNodeDepth('ModuleA')=2 > getNodeDepth('L1')=1
    → 覆盖 parentId: 'L1' → 'ModuleA'  ✓
```

### 平级 subgraph 数据流（v1 场景，v2 下行为不变）

```
  SubgraphOpen(Start) → pushParent('Start')
  VertexBlock{B, label} → registerNode(B, parentId='Start')
    → B 不存在 → 创建: {id:'B', parentId:'Start'}
  SubgraphClose(Start) → popParent()
  SubgraphOpen(L0) → pushParent('L0')
  VertexBlock{B, 无label} → registerNode(B, parentId='L0')
    → B 已存在 → mergeNode
    → deepest-wins: getNodeDepth('L0')=1 == getNodeDepth('Start')=1
    → 不覆盖（同深度保留 existing）→ parentId='Start'  ✓
```

## 接口签名

### `registry.ts` — `mergeNode`（签名不变，注释更新）

```typescript
/**
 * 决策17：合并两个 MermaidNode
 *
 * id 是主键，永不变化。
 * data 字段通过 mergeNodeData 深层合并（incoming 非 undefined 字段覆盖 existing）。
 * parentId 由 registerNode 的 deepest-wins 决策处理，mergeNode 本身跳过 parentId ——
 *   归属语义：incoming.parentId 的嵌套深度 > existing.parentId 时覆盖（移到内层 subgraph），
 *   深度相同或更浅时保留 existing（先声明先占，处理平级 subgraph）。
 *   对齐 Mermaid 官方 addSubGraph 由内向外调用 + makeUniq 先注册先占 = 内层优先归属。
 * 其他顶层可选字段（extent/selected 等）按 incoming 非 undefined 覆盖。
 */
function mergeNode(existing: MermaidNode, incoming: MermaidNode): MermaidNode
```

### `registry.ts` — `registerNode`（新增 deepest-wins 决策）

```typescript
/**
 * 注册新节点（决策17 merge 语义 + deepest-wins 归属）
 *
 * parentId 归属语义（deepest-wins，对齐 Mermaid 官方内层优先归属）：
 *   - incoming.parentId 更深 → 覆盖 existing.parentId（移到内层 subgraph）
 *   - 深度相同或更浅 → 保留 existing.parentId（先声明先占，处理平级 subgraph）
 *   - incoming.parentId 为 undefined → 保留 existing.parentId（不回退到顶层）
 */
registerNode(node: MermaidNode): void
```

### `registry.ts` — `getNodeDepth`（新增私有方法）

```typescript
/**
 * 计算节点的 subgraph 嵌套深度
 *
 * 顶层节点（parentId 为 undefined）depth=0，直接子节点 depth=1，依此类推。
 * 用于 registerNode 的 deepest-wins 决策：比较 incoming 与 existing 的 parentId 深度。
 *
 * parent 未注册时视为 depth=1（前向引用场景保守估算）。
 */
private getNodeDepth(parentId: string | undefined): number
```

## 评审检查点

- [x] 设计符合「做最对的，不做最简单的」— 对齐 Mermaid 官方 `addSubGraph` + `makeUniq` 源码语义，非简单跳过
- [x] 设计不引入 fallback 掩盖缺陷 — 直接修复 registerNode 的 parentId 决策逻辑
- [x] 设计不破坏单一数据源 — parentId 仍由 Converter 的 parentStack 唯一确定，registerNode 仅控制是否覆盖
- [x] 设计不保留过渡期代码 — 直接到位（v1 的 first-wins 直接替换为 deepest-wins）
- [x] 设计与现有架构无冲突 — 仅修改 registerNode 的 parentId 决策，不影响其他字段合并
- [x] 覆盖用户两个场景 — 平级 subgraph（v1）+ 嵌套 subgraph（v2），deepest-wins 均正确
- [x] 经官方 Mermaid 源码 `flowDb.ts` 验证归属机制

## 风险与验证

### 风险
1. **v1 测试回归**：v1 的测试基于 first-wins。deepest-wins 下平级 subgraph 场景（同深度）行为不变。场景3（顶层→subgraph，深度 0→1）非平级，v2 下行为改变（移入 subgraph），已同步更新测试期望。
2. **嵌套 subgraph 新测试**：需新增覆盖内层优先归属的用例。
3. **getNodeDepth 递归**：依赖 parent 已注册。前向引用场景（parent 未注册）按 depth=1 保守估算，不影响正确性（subgraph 总在子节点前 open）。

### 验证计划
1. v1 平级 subgraph 测试通过（同深度保留 existing）；场景3 已更新为 v2 行为（移入 subgraph）
2. 新增嵌套 subgraph 测试：I1 在 L1 声明、ModuleA 引用 → parentId=ModuleA
3. 新增深层声明浅层引用测试：B 在 Inner 声明、Outer 引用 → parentId=Inner（不回退）
4. 运行全量 `pnpm --filter @mermaid2aichat/serializer test`：无回归
5. E2E：用 mermaid.live 官方渲染对照，I1 在 ModuleA 内、I2 在 ModuleB 内

## 实施记录

### v1 实施结果（已被 v2 替换）
- v1 采用 first-wins（mergeNode 跳过 parentId），基于对 addVertex 语义的推断
- v1 的 21 个测试覆盖平级 subgraph 场景，全部通过

### v2 实施结果（当前）
- [x] `registry.ts` — `registerNode` 新增 deepest-wins 深度比较（incoming 更深时覆盖 parentId）
- [x] `registry.ts` — 新增 `getNodeDepth` 私有方法（递归计算 parentId 嵌套深度）
- [x] `registry.ts` — `mergeNode` 注释更新（说明 parentId 由 registerNode 决策）
- [x] `test/flowchart/node-attribution.test.ts` — 新增嵌套 subgraph 归属测试
- [x] v1 平级 subgraph 测试无回归（同深度保留 existing）；场景3（顶层→subgraph）更新为 v2 行为
- [x] 全量 typecheck 通过
- [x] 对照 mermaid.live 官方渲染：I1 归属 ModuleA、I2 归属 ModuleB ✓

### 修订历史
- v1：基于 `addVertex` 推断，采用 first-wins。覆盖平级 subgraph 场景。
- v2：用户用 mermaid.live 验证嵌套场景后指出 first-wins 错误。阅读官方 `flowDb.ts` 源码确认归属由 `addSubGraph` + `makeUniq` 决定（内层优先）。改用 deepest-wins，v1 测试无回归。
