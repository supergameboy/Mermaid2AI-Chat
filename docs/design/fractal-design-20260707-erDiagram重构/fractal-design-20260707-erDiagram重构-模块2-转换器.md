# erDiagram 重构 — 模块2：转换器（Converter）

## 状态

[已执行] — 模块2 全部 L2 细化任务完成。typecheck 通过，1063 个测试全部通过（含 27 个 ER round-trip 专项测试）。

## 实施记录

### 设计偏差1：ER subgraph 序列化语法不一致（P1 修复）

**发现时间**：实施完成后运行 ER round-trip 专项测试时发现

**问题**：原设计假设 ER subgraph 使用 flowchart 语法 `subgraph "Title" { ... }`（含引号和花括号），实际 er.jison 官方语法是 `subgraph <id> ... end`（无引号无花括号，关闭符号是 `end`）。

**影响**：
- `formatSubgraphOpen`（subgraph-converter.ts）生成 `subgraph "Title" {`，导致第二次 parse 失败
- `createSubgraphCloseBlock`（registry.ts）生成 `}`，但 er.jison 期望 `end`

**修复**：
- `formatSubgraphOpen`：`subgraph "${title}" {` → `subgraph ${title}`（无引号无花括号）
- `createSubgraphCloseBlock`：`rawText: '}'` → `rawText: 'end'`
- 同步更新 subgraph-converter.ts 和 registry.ts 的注释

### 设计偏差2：classDef textStyles 重复输出（P1 修复）

**发现时间**：实施完成后运行 ER round-trip 专项测试时发现

**问题**：`createClassDefBlock`（registry.ts）合并 `[...info.styles, ...info.textStyles]` 输出到 rawText，但 er-recognizer.ts 的 `addClass` 方法把含 `color` 的样式同时加入 styles 和 textStyles（textStyles 中 fill 替换为 bgFill），导致 `color:#f00` 在 rawText 中重复输出，第二次 parse 后 CanvasState 不等价。

**修复**：`createClassDefBlock` 的 `allStyles` 只用 `[...info.styles]`（textStyles 是 parser 派生数据，不应序列化输出）。第二次 parse 时 parser 会重新派生 textStyles。

### 设计偏差3：嵌套 subgraph 序列化时 subgraphNodes 过滤（P1 修复）

**发现时间**：实施完成后运行 ER round-trip 专项测试时发现

**问题**：parser 解析 `subgraph outer\n  subgraph inner` 时会把 'inner' 加入 outer.subgraphNodes（parser 行为）。序列化时 DFS 递归产出 `subgraph inner ... end`，同时 outer 的 nodes 引用列表又输出 'inner'，导致 'inner' 被重复输出，第二次 parse 后 CanvasState 不等价。

**修复**：`dfsSubgraphSerialize`（registry.ts）新增 `subgraphIdSet` 参数，过滤 `node.data.subgraphNodes` 中的嵌套 subgraph ID（由 DFS 递归产出，不在父 subgraph 的 nodes 引用列表中重复输出）。

**round-trip 等价性保证**：第一次和第二次 parse 都会把 'inner' 加入 outer.subgraphNodes（parser 行为一致），序列化输出一致（都不输出 'inner' 作为节点引用），CanvasState 等价。

## 模块信息

- **模块名称**: 转换器（Converter）
- **所属层级**: L1 模块2（范式A+增强三层架构的第二层）
- **开始时间**: 2026-07-07 01:25 (Asia/Shanghai)
- **职责**: ErRecognizedBlock[] ↔ GraphCanvasState 双向转换，按 blockType 分发到子转换器；**纯类型映射器**（无状态、无副作用，由模块1 前置语义整理保证）
- **依赖**: 模块1（ErRecognizedBlock 10 种 BlockType 类型定义 + 已前置的 cssCompiledStyles/parentId）
- **下游消费者**: 模块3（Assembler，消费 serialize 方向产出的 Block[]）

## L1 设计分析

### 设计目标

实现 ErRecognizedBlock[] ↔ GraphCanvasState 双向对称转换，对齐 flowchart/class converter 的架构模式。**关键差异**：基于 L0 决策1 方案C + 模块1 方案B（完整增强），Recognizer 已前置三项语义整理（makeUniq/getCompiledStyles/parentDB），Converter 退化为**纯类型映射器**——无状态、无副作用、无内部 Map、无需查表计算 cssCompiledStyles/parentId。

### 输入输出契约

```
parse 方向:
  输入: ErRecognizedBlock[]（来自模块1，已携带 cssCompiledStyles/parentId）+ diagramType='erDiagram'
  输出: GraphCanvasState（nodes/edges/metadata/direction）

serialize 方向:
  输入: GraphCanvasState（nodes/edges/metadata/direction）
  输出: ErRecognizedBlock[]（交给模块3 Assembler 栈式拼装）
```

### 参考样板

- `packages/serializer/src/converter/flowchart/`（范式A已实现，8 个文件）
- `packages/serializer/src/converter/class/`（范式A已实现，class 优化样板，结构最相似）
- `docs/design/fractal-design-20260703-classDiagram重构/fractal-design-20260703-classDiagram重构-模块2-转换器.md`（class 模块2 设计文档）

### 关键设计点

#### 设计点1：Converter 接口与分层结构

范式A 双接口模式（已泛型化，M3 重构后 TContext 解耦）：
- `IModelBlockConverter<TBlock, TModel, TContext>`：产出型，1:1 双向（`parseBlock`/`serializeBlock`）
- `ISideEffectBlockConverter<TBlock, TContext>`：副作用型，仅 `parseBlock`，无 `serializeBlock`

ER 的 10 种 BlockType 分类：
- **产出型**（3 种 → MermaidNode/MermaidEdge）：entity / relationship / subgraph-open
- **结构型**（1 种 → 副作用，栈管理）：subgraph-close
- **指令型**（2 种 → 副作用，更新 node 字段或 metadata）：class-apply / style
- **全局指令型**（4 种 → 副作用，累积到 metadata）：classDef / direction / accTitle / accDescription

> 计数校验：3 + 1 + 2 + 4 = 10 种

#### 设计点2：MermaidEdgeData 字段对称性（核心决策点）

**当前字段不对称问题**（types.ts:881-886）：
```typescript
// 当前字段（单端语义折叠）
cardinality?: { from: ERCardinality; to: ERCardinality };  // 双基数折叠为对象
erIdentification?: ERIdentification;
erRole?: string;
```

**问题**：
- jison/ErDB 用 `RelSpec { cardA, cardB, relType }` 双端独立表达（A 端基数 + B 端基数 + 关系类型）
- 当前 MermaidEdgeData 把双端基数折叠为 `{ from, to }` 对象，与 Block 字段不对称
- `from/to` 语义模糊（哪个是 A 端哪个是 B 端？），serialize 方向需推断，存在歧义风险

**模块1 Block 字段**（已确认对称，ErRelationshipBlock）：
```typescript
cardA: string;        // A 端基数（CARDINALITY 常量值：ZERO_OR_ONE/...）
cardB: string;        // B 端基数
relType: string;      // 关系类型（IDENTIFICATION 常量值：IDENTIFYING/NON_IDENTIFYING）
roleA: string;        // A 端角色（关系标签）
entityA: string;      // A 端实体名
entityB: string;      // B 端实体名
```

**对齐策略**：MermaidEdgeData 删除 `cardinality` 对象字段，新增 `erCardA`/`erCardB`/`erRoleA` 双端对称字段（与 Block 一一对应）；保留 `erIdentification`（与 `relType` 一一对应）；entity 端点保留在 edge.source/target（MermaidEdge 顶层）。端点类型（entity/subgraph）不冗余存储到 Block 或 edge.data，由 Converter/渲染层通过端点节点的 `MermaidNode.data.isSubgraph` 字段判断（单一数据源）。

#### 设计点3：relationship 端点处理（subgraph 端点）

**端点类型判断**：ErRelationshipBlock 不携带 sourceType/targetType（已移除，避免冗余存储），Converter/渲染层通过端点节点的 `MermaidNode.data.isSubgraph` 字段判断端点类型（entity/subgraph）。

**Converter 处理**：
- parse 方向：edge.source = block.entityA、edge.target = block.entityB（保留原始 name，与 class LOLLIPOP 处理一致）
- 端点节点由 ErEntityBlock 或 ErSubgraphOpenBlock 产出，Converter 通过 ctx.registerNode 注册
- 若 relationship 出现在 entity/subgraph 定义之前（前向引用），Converter 通过 ctx.updateNode 创建默认节点，后续 registerNode 时 merge（对齐 flowchart 决策17）

**serialize 方向**：edge.source/target 直接作为 entityA/entityB，无需查表还原。

#### 设计点4：subgraph 嵌套的 parentId 关联

flowchart subgraph 模式：subgraph 节点作为 parent，vertex 节点 `parentId` 指向 subgraph 节点，通过 `pushParent/popParent/currentParent` 管理。

ER subgraph 模式完全一致：
- ErSubgraphOpenBlock → MermaidNode（type='er-subgraph'，isSubgraph=true）+ ctx.pushParent
- ErSubgraphCloseBlock → ctx.popParent（LIFO 校验）
- ErEntityBlock 携带 parentId（模块1 已前置），Converter 直接读取设置到 MermaidNode.parentId

**关键差异（模块1 方案B 增强）**：模块1 已通过 parentDB 前置计算 parentId，Converter 无需依赖 ctx.currentParent() 为 entity 节点设置 parentId。pushParent/popParent 仅用于 subgraph-open/close 块的 LIFO 栈管理校验（对齐 flowchart/class 的栈对称模式），currentParent() 在 ER Converter 中不被主动调用——因为 style/class-apply 块的 ids[] 字段已显式指定目标实体，无需从栈上下文推断归属。

#### 设计点5：CSS class/style/classDef 处理

- `ErClassApplyBlock` → 累积到 `node.data.classNames` + 同步到 `metadata.erClassApplyClasses`（用于 serialize 还原）
- `ErStyleBlock` → 累积到 `node.data.styles`（不构建 `data.style`，由 buildCanvas 阶段 `mergeErNodeStyles` 统一构建，对齐 flowchart 决策17）
- `ErClassDefBlock` → 累积到 `metadata.erClasses`（ErClassInfo[]，单一数据源，删除旧 `metadata.classDefs` 复用）

**关键差异（模块1 方案B 增强）**：模块1 已通过 getCompiledStyles 前置计算 cssCompiledStyles，ErEntityBlock 直接携带。Converter parse 时直接设置到 `node.data.cssCompiledStyles`，无需在 buildCanvas 阶段查 classes Map 重新计算。

#### 设计点6：direction 字段单一数据源（架构缺陷修复）

**对齐 class 模块2 [一-6-补] 修订**：erDiagram header 是 `erDiagram`（无 direction 后缀，mermaid 官方 erDiagram 不支持 `erDiagram TB` header 语法），顶层 direction 必须作为独立 DirectionBlock 产出。

**修复方案**：parse 时只写 `metadata.direction`，buildCanvas 阶段同步到顶层 `canvas.direction`；serialize 时从顶层读取，在全局指令步骤产出顶层 DirectionBlock（rawText=`direction ${direction}`，indent=0）。与老路径 serializeER 行为一致（`erDiagram\n\ndirection LR\n`）。

#### 设计点7：entity attributes/alias 映射

- `ErEntityBlock.attributes[]` → `MermaidNode.data.attributes[]` 直接映射（NodeAttribute[]，字段一一对应：type/name/keys/comment）
- `ErEntityBlock.alias` → `MermaidNode.data.alias`（空字符串视为 undefined，不设置）
- `ErEntityBlock.cssClasses` → `MermaidNode.data.classNames`（按空格拆分，过滤 'default'）
- `ErEntityBlock.cssCompiledStyles` → `MermaidNode.data.cssCompiledStyles`（直接拷贝）
- `ErEntityBlock.entityName` → `MermaidNode.id`（实体名作为节点 ID，对齐 mermaid 官方 erDb addEntity 行为）
- `ErEntityBlock.entityName` → `MermaidNode.data.label`（实体名同时作为节点标签，供渲染层 ErBoxComponent 消费显示标题）
- `ErEntityBlock.parentId` → `MermaidNode.parentId`（模块1 已前置，直接拷贝）

#### 设计点8：subgraph 序列化对齐官方语法

**官方 erDiagram subgraph 语法**（erDiagram.jison）：
```
subgraph "Title" {
  direction LR
  NODE1
  NODE2
  class NODE1 className
}
```

**serialize 关键不变量**：
- subgraph 块内仅列出节点 ID 引用（不重复实体定义），实体定义在顶层输出
- direction 在块内输出（若显式声明）
- class 应用语句可在块内输出（subgraph 级别 CSS 类）
- 嵌套 subgraph 通过 parentId 递归扫描，产出 ErSubgraphOpenBlock/CloseBlock 配对

**与 class namespace 的差异**：class namespace 块内直接包含 class 定义（`class Foo { ... }`），erDiagram subgraph 块内仅引用节点 ID。因此 ER 的 DFS 序列化策略不同：
- 顶层先输出全部 relationship 边（对齐 er-parser 解析顺序）
- 顶层输出全部顶层 entity 定义
- subgraph 块仅引用节点 ID + direction + class
- 最后输出 classDef / class / style 全局指令

## 技术调研结论

### flowchart converter 核心模式（参考样板）

1. **双接口**：`IModelBlockConverter<TBlock, TModel, TContext>`（1:1 双向）/ `ISideEffectBlockConverter<TBlock, TContext>`（仅 parse）
2. **注册表**：`BlockConverterEntry[]` 判别联合 + `Map<BlockType, BlockConverterEntry>` + `requireConverter` 函数重载
3. **dispatch**：exhaustive switch + `never` check 编译期保证完整覆盖
4. **ConverterContext**：`registerNode`/`updateNode`/`currentParent`/`pushParent`/`popParent`/`metadataCollector`
5. **MetadataCollector**：累积 classDefs/clickEvents/direction/accTitle/accDescription，`build()` 仅包含非空字段
6. **错误处理**：`BlockConvertError` 累积到 errors 数组，不中断后续 block 处理
7. **serialize 7 步扫描**：DFS 扫描 canvas → 产出型 vertex/edge/subgraph-open 调 `converter.serializeBlock`；副作用型由 Registry 直接用工厂函数产出
8. **条件展开**：parse 方向用 `...(x !== undefined ? {x} : {})` 避免 undefined 覆盖

### class converter 核心模式（M3 已实现，结构最相似）

1. **MermaidEdgeData 字段重构**：删除单端字段（relationType/startRelationType/endRelationType/classCardinality），新增双端字段（relationType1/relationType2/cardinality1/cardinality2），与 Block 一一对应
2. **LOLLIPOP 策略B**：保留原始 source/target，不生成 interface 虚拟节点，由渲染层用 marker 表达
3. **ClassConverterContext**：复用 flowchart ConverterContext 模式，updateNode 用 mutate 模式
4. **ClassMetadataCollector**：累积 classDefs/clickEvents/namespaces/notes/classStyleClasses/direction/accTitle/accDescription
5. **direction 单一数据源修复**：parse 时只写 metadata.direction，buildCanvas 同步到顶层；serialize 时产出独立 DirectionBlock
6. **serialize DFS**：按 parentId 分组深度优先遍历，namespace 嵌套通过递归处理

### ER 当前 serializer/parser 缺陷（待重构）

1. **MermaidEdgeData.cardinality 字段不对称**：`{ from, to }` 对象与 jison RelSpec `{ cardA, cardB, relType }` 不对称
2. **from/to 语义模糊**：双基数折叠为对象，serialize 方向需推断哪个是 A 端哪个是 B 端
3. **direction 双写**：顶层 `GraphCanvasState.direction` 与 `metadata.direction` 并存（与 class 相同缺陷）
4. **subgraph parentId 未建立**：当前 serializer 用 metadata.erSubgraphs 数组 + subgraphNodeIds 集合处理，未通过 parentId 扁平化
5. **cssCompiledStyles 未存储**：当前 ErDB.getData() 实时计算 cssCompiledStyles，未持久化到 MermaidNodeData，每次序列化都需重新计算
6. **erClasses 与 classDefs 命名分裂**：当前 metadata.erClasses 与 flowchart 的 metadata.flowClassDefs 命名不统一，应统一为 erClasses（保留 ER 专属语义）

## 三套设计方案

### 方案A：完全套用 class converter 模式（保守稳健型）

**设计理念**：完全模仿 class converter 结构，复用 class 的双接口/dispatch/Context/MetadataCollector 模式，MermaidEdgeData 保留 `cardinality: { from, to }` 对象字段，Converter 做 RelSpec ↔ 对象映射。

**子 converter 文件划分（8 个文件含 10 个 Converter 类）**：
- `entity-converter.ts`：ErEntityConverter（ErEntityBlock ↔ MermaidNode，产出型）
- `relationship-converter.ts`：ErRelationshipConverter（ErRelationshipBlock ↔ MermaidEdge，产出型）
- `subgraph-converter.ts`：ErSubgraphOpenConverter + ErSubgraphCloseConverter（2 种，栈管理）
- `style-converter.ts`：ErClassApplyConverter + ErStyleConverter + ErClassDefConverter（3 种副作用型）
- `direction-converter.ts`：ErDirectionConverter（副作用型）
- `title-converter.ts`：ErAccTitleConverter + ErAccDescriptionConverter（2 种副作用型）
- `index.ts`：ErConverterRegistry 注册入口
- `registry.ts`：ErConverterRegistry 类实现

> 计数校验：1+1+2+3+1+2 = 10 个 Converter 类，与 10 种 BlockType 一一对应

**MermaidEdgeData 字段保留**：
```typescript
// 保留当前字段（不重构）
cardinality?: { from: ERCardinality; to: ERCardinality };
erIdentification?: ERIdentification;
erRole?: string;
```

**双端关系映射**：
- parse: `RelSpec { cardA, cardB, relType }` → `cardinality: { from: cardA, to: cardB }` + `erIdentification: relType`
- serialize: 反向映射，`from` → cardA，`to` → cardB
- `erRole` 仅存储 A 端角色（对齐当前实现，B 端角色 jison 不支持）

**优势**：
- 与 class converter 结构完全一致，维护成本最低
- MermaidEdgeData 字段不变，无需扩展类型，无双端代码同步压力
- 改动量最小，风险最低

**劣势**：
- **cardinality 对象字段与 Block 不对称**：`{ from, to }` 与 `cardA/cardB` 字段名不一致，双向转换需字段重命名
- **from/to 语义模糊**：无法从字段名直接判断哪个是 A 端哪个是 B 端，依赖约定（from=A, to=B）
- **cssCompiledStyles 未持久化**：违反模块1 方案B 前置逻辑，每次序列化都需查 classes Map 重新计算
- **erRole 仅 A 端**：B 端角色未存储（虽然 jison 不支持，但字段不对称）
- 违反 institution.md 第1.6条"架构缺陷必须解决"——字段不对称是架构缺陷

**适用场景**：优先追求实现速度，接受字段不对称架构缺陷

### 方案B：套用模式 + ER 专用优化（平衡优化型，推荐）

**设计理念**：套用 flowchart/class converter 的双接口 + dispatch + Context + MetadataCollector 模式，但针对 ER 文法的双端基数特性优化：扩展 MermaidEdgeData 字段与 Block 对齐，cssCompiledStyles 持久化到 MermaidNodeData，subgraph 通过 parentId 扁平化。

**子 converter 文件划分（8 个文件含 10 个 Converter 类，与 10 种 BlockType 一一对应）**：
- `entity-converter.ts`：ErEntityConverter（ErEntityBlock ↔ MermaidNode，产出型，处理 attributes/alias/cssClasses/cssCompiledStyles/parentId 映射）
- `relationship-converter.ts`：ErRelationshipConverter（ErRelationshipBlock ↔ MermaidEdge，产出型，双端基数完整对称）
- `subgraph-converter.ts`：ErSubgraphOpenConverter + ErSubgraphCloseConverter（2 种，栈管理 + parentId 扁平化）
- `style-converter.ts`：ErClassApplyConverter + ErStyleConverter + ErClassDefConverter（3 种副作用型，ClassApply 累积 classNames / Style 累积 styles / ClassDef 累积 erClasses）
- `direction-converter.ts`：ErDirectionConverter（DirectionBlock → metadata.direction，副作用型，修复 direction 双写）
- `title-converter.ts`：ErAccTitleConverter + ErAccDescriptionConverter（2 种副作用型 → metadata）
- `index.ts`：ErConverterRegistry 注册入口
- `registry.ts`：ErConverterRegistry 类实现

> 计数校验：1+1+2+3+1+2 = 10 个 Converter 类，与 10 种 BlockType 一一对应

**MermaidEdgeData 字段重构**（与 ErRelationshipBlock 一一对应）：
```typescript
// 删除字段（架构缺陷修复，对齐 institution.md 第1.10 条"禁止过渡期代码"）
- cardinality?: { from: ERCardinality; to: ERCardinality };  // 删除（被 erCardA/erCardB 取代）
- erRole?: string;                                            // 删除（被 erRoleA 取代，明确 A 端）

// 新增字段（与 ErRelationshipBlock 字段一一对应，双向对称无信息丢失）
erCardA?: ERCardinality;       // A 端基数（对应 ErRelationshipBlock.cardA，CARDINALITY 常量值映射到 ERCardinality 字面量）
erCardB?: ERCardinality;       // B 端基数（对应 ErRelationshipBlock.cardB）
erRoleA?: string;              // A 端角色（对应 ErRelationshipBlock.roleA，关系标签）

// 保留字段
erIdentification?: ERIdentification;  // 保留（与 ErRelationshipBlock.relType 一一对应）
```

**CARDINALITY 常量值 ↔ ERCardinality 字面量映射**（Converter 内置映射表，对齐官方 erDb CARDINALITY 常量）：
```typescript
const CARDINALITY_MAP: Record<string, ERCardinality> = {
  'ZERO_OR_ONE': 'zero-or-one',
  'ZERO_OR_MORE': 'zero-or-more',
  'ONE_OR_MORE': 'one-or-more',
  'ONLY_ONE': 'only-one',
  'MD_PARENT': 'md-parent',
};
```

**IDENTIFICATION 常量值 ↔ ERIdentification 字面量映射**：
```typescript
const IDENTIFICATION_MAP: Record<string, ERIdentification> = {
  'IDENTIFYING': 'identifying',
  'NON_IDENTIFYING': 'non-identifying',
};
```

**逆映射表**（serialize 方向使用，字面量 → 常量值）：
```typescript
// 由正向映射表反转生成：Object.fromEntries(Object.entries(CARDINALITY_MAP).map(([k, v]) => [v, k]))
const REVERSE_CARDINALITY_MAP: Record<ERCardinality, string>;
const REVERSE_IDENTIFICATION_MAP: Record<ERIdentification, string>;
```

**基数符号映射表**（serialize 方向生成 rawText 使用，对齐官方 er-parser.js grammar）：
```typescript
/** ERCardinality 字面量 → A 端基数符号（-- 左侧） */
const ER_CARDINALITY_TO_SYMBOL_A: Record<ERCardinality, string> = {
  'zero-or-one': '|o',
  'zero-or-more': '}o',
  'one-or-more': '}|',
  'only-one': '||',
  'md-parent': '}+',  // 对齐官方 erDb MD_PARENT 符号
};

/** ERCardinality 字面量 → B 端基数符号（-- 右侧，部分基数与 A 端符号方向相反） */
const ER_CARDINALITY_TO_SYMBOL_B: Record<ERCardinality, string> = {
  'zero-or-one': 'o|',
  'zero-or-more': 'o{',
  'one-or-more': '|{',
  'only-one': '||',
  'md-parent': '+{',  // 对齐官方 erDb MD_PARENT 符号
};
```

> **注**：基数符号以官方 er-parser.js grammar 为准，实现时需对照 mermaid-develop 源码验证 MD_PARENT 符号。rawText 生成模板应为 `${entityA} ${roleA ? `"${roleA}" ` : ''}${ER_CARDINALITY_TO_SYMBOL_A[erCardA]}--${ER_CARDINALITY_TO_SYMBOL_B[erCardB]} ${entityB}`（A/B 端使用各自方向符号）。

**MermaidNodeData 字段新增**（持久化模块1 前置的 cssCompiledStyles）：
```typescript
// 新增字段（对齐 EntityNode.cssCompiledStyles，模块1 方案B 前置逻辑的存储位置）
cssCompiledStyles?: string[];   // 编译后的样式列表（由模块1 getCompiledStyles 计算，Converter 直接拷贝）
```

**subgraph 处理**：复用 `pushParent/popParent/currentParent`，entity 节点 parentId 指向 subgraph 节点（模块1 已前置 parentId，Converter 直接读取设置）；metadata.erSubgraphs 记录 subgraph 信息（id/title/nodes/dir/parentId）用于 serialize 还原。

**direction 单一数据源修复**：parse 时只写 `metadata.direction`，buildCanvas 阶段同步到顶层 `canvas.direction`；serialize 时从顶层读取，产出独立 DirectionBlock（对齐 class [一-6-补] 修订）。

**cssCompiledStyles 持久化**：parse 时直接从 ErEntityBlock.cssCompiledStyles 拷贝到 MermaidNodeData.cssCompiledStyles；serialize 时直接读取（无需查 classes Map 重新计算）。

**优势**：
- 兼顾架构一致性（双接口/dispatch/Context）和 ER 文法特性（双端基数对称）
- **双端基数完整保留**：`erCardA/erCardB` 明确表达 A/B 端，与 Block 字段一一对应
- **cssCompiledStyles 持久化**：模块1 前置逻辑的存储位置，避免每次序列化重新计算
- **字段对称消除架构缺陷**：MermaidEdgeData 与 Block 字段一一对应，双向转换无信息丢失
- **subgraph parentId 扁平化**：复用 flowchart 模式，支持 React Flow 渲染
- 符合 institution.md 第1.6条"架构缺陷必须解决"

**劣势**：
- MermaidEdgeData 字段变更，需同步双端代码（web-editor/vscode-extension，按 client-sync-standards.md 强制同步）
- 渲染层（模块4）需按 erCardA/erCardB 查 marker（需新增 ER marker 注册表）
- MermaidNodeData 新增 cssCompiledStyles 字段，影响所有 diagramType（但可选字段，无破坏性）

**适用场景**：追求架构一致性 + 修复架构缺陷 + 保留 ER 文法语义，平衡一致性和正确性

### 方案C：完全重新设计 ErRelationData 子对象（前沿创新型）

**设计理念**：不套用 flowchart/class converter 模式，重新设计 ER 专用的 ErRelationData 子对象，承载完整双端语义；subgraph 用递归嵌套结构（非 parentId 扁平）。

**MermaidEdgeData 重构**：
```typescript
erRelation?: ErRelationData;  // 替代所有 er relation 字段

interface ErRelationData {
  readonly sourceCardinality: ERCardinality;
  readonly targetCardinality: ERCardinality;
  readonly identification: ERIdentification;
  readonly sourceRole?: string;
  readonly sourceType: 'entity' | 'subgraph';
  readonly targetType: 'entity' | 'subgraph';
}
```

**subgraph 用递归嵌套**：metadata.erSubgraphTree 为树形结构 `ErSubgraphTreeNode[]`，每个节点含 `children: ErSubgraphTreeNode[]` + `entityIds: string[]`，不用 parentId 扁平化。

**优势**：
- 结构最清晰，ErRelationData 承载完整双端语义
- subgraph 递归嵌套表达直观
- sourceType/targetType 显式存储（不依赖端点节点判断）

**劣势**：
- **违反"套用范式A"决策**（L0 决策1 用户已选方案C，要求 Converter 退化为纯类型映射器，但范式A 的 Context/MetadataCollector 基础设施仍需复用）
- 与 flowchart/class converter 模式完全不一致，无法复用 Context/MetadataCollector 基础设施
- subgraph 递归嵌套难以用 React Flow parentId 渲染（需额外转换层）
- ErRelationData 子对象增加类型复杂度，序列化时需解包/打包
- sourceType/targetType 冗余存储（端点节点的 isSubgraph 字段已能判断）
- 不符合"做最对的，不做最简单的"——简单套用范式A已能解决问题

**适用场景**：不推荐（违反用户已确认的"套用范式A"决策，且引入不必要的类型复杂度）

## L1 决策记录

| 时间戳 | 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|--------|--------|-------|-------|-------|----------|----------|
| 01:25 | Converter 整体方案 | 完全套用class模式（保留cardinality对象字段） | 套用模式+ER优化（扩展双端字段+cssCompiledStyles持久化） | 重新设计ErRelationData子对象 | 方案B | 兼顾架构一致性（双接口/dispatch/Context）和 ER 文法特性（双端基数对称），cssCompiledStyles 持久化避免重复计算，subgraph parentId 扁平化复用 flowchart 模式，符合 institution.md 第1.6条"架构缺陷必须解决" |
| 01:25 | MermaidEdgeData 字段重构策略 | 仅方案B生效，保留旧字段+新增双端字段（过渡期） | 删除旧字段+新增双端字段 | 重命名旧字段为双端字段 | 删除旧字段+新增双端字段 | 符合 institution.md "禁止过渡期代码"原则，全量同步双端代码（web-editor/vscode-extension/property-panel/editor 渲染层），无遗留字段，字段对称消除架构缺陷 |

## 文件清单（基于方案B + 字段删除策略，已确认）

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/types.ts` | 修改 | **MermaidEdgeData 字段重构**：删除 `cardinality`（对象字段）、`erRole`（单端），新增 `erCardA`/`erCardB`/`erRoleA`（双端对称）；保留 `erIdentification`。**MermaidNodeData 新增字段**：`cssCompiledStyles?: string[]`（持久化模块1 前置逻辑）。**ErSubGraphInfo 扩展**：新增 `parentId?: string` 字段（支持 subgraph 嵌套 serialize 还原）；删除旧 `classes` 字段（class-apply 信息由 metadata.erClassApplyClasses 统一管理，单一数据源）。**类型统一**：保留 `ErSubGraphInfo`（单一数据源，不分裂为 ErSubgraphTreeNode）、`ErClassInfo`（保留命名，不强行统一为 FlowClassDefInfo） | packages/serializer/src |
| `packages/serializer/src/converter/er/index.ts` | 新增 | ErConverterRegistry 注册入口，声明 10 种 BlockConverterEntry，实例化 10 个 Converter 单例，parseBlocks/serialize 主入口 | packages/serializer/src/converter/er |
| `packages/serializer/src/converter/er/entity-converter.ts` | 新增 | ErEntityConverter（ErEntityBlock ↔ MermaidNode，产出型）；处理 attributes 映射（NodeAttribute[]）、alias 映射、cssClasses 拆分到 classNames、cssCompiledStyles 直接拷贝、parentId 设置、entityName 作为 nodeId | packages/serializer/src/converter/er |
| `packages/serializer/src/converter/er/relationship-converter.ts` | 新增 | ErRelationshipConverter（ErRelationshipBlock ↔ MermaidEdge，产出型）；双端基数完整对称（erCardA/erCardB/erRoleA/erIdentification），CARDINALITY/IDENTIFICATION 常量值 ↔ 字面量映射；端点保留原始 name（不替换为 entity.id） | packages/serializer/src/converter/er |
| `packages/serializer/src/converter/er/subgraph-converter.ts` | 新增 | ErSubgraphOpenConverter + ErSubgraphCloseConverter（2 种，栈管理 + parentId 扁平化）；subgraph 节点 type='er-subgraph'，isSubgraph=true；复用 pushParent/popParent/currentParent | packages/serializer/src/converter/er |
| `packages/serializer/src/converter/er/style-converter.ts` | 新增 | ErClassApplyConverter + ErStyleConverter + ErClassDefConverter（3 种副作用型）；ClassApply 累积到 node.data.classNames + metadata.erClassApplyClasses；Style 累积到 node.data.styles；ClassDef 累积到 metadata.erClasses；**mergeErNodeStyles 函数**（buildCanvas 阶段调用，将 data.styles[] 通过 parseStylesToNodeStyle 合并到 data.style，对齐 flowchart mergeNodeStyles） | packages/serializer/src/converter/er |
| `packages/serializer/src/converter/er/direction-converter.ts` | 新增 | ErDirectionConverter（DirectionBlock → metadata.direction，副作用型）；调 metadataCollector.setDirection，buildCanvas 阶段同步到顶层 canvas.direction（修复 direction 双写架构缺陷） | packages/serializer/src/converter/er |
| `packages/serializer/src/converter/er/title-converter.ts` | 新增 | ErAccTitleConverter + ErAccDescriptionConverter（2 种副作用型）；调 metadataCollector.setAccTitle/setAccDescription | packages/serializer/src/converter/er |
| `packages/serializer/src/converter/er/registry.ts` | 新增 | ErConverterRegistry 类：exhaustive switch dispatch + serialize 7 步扫描 + ErConverterContext + ErMetadataCollector 实现；requireConverter 函数重载 | packages/serializer/src/converter/er |
| `packages/serializer/src/converter/er/types.ts` | 新增 | ErConverterContext（updateNode mutate 模式，对齐 flowchart/class）/ ErMetadataCollector / ErClassApplyInfo 接口定义；复用泛型化 IModelBlockConverter/ISideEffectBlockConverter（从 converter/types.ts）；ErSubGraphInfo/ErClassInfo 不在此文件定义（统一在 types.ts，单一数据源） | packages/serializer/src/converter/er |
| `packages/serializer/src/converter/registry.ts` | 修改 | RoutingConverterRegistry 新增 `case 'erDiagram': return this.erRegistry.parseBlocks(...)` 分支；实例化 ErConverterRegistry | packages/serializer/src/converter |
| `packages/serializer/src/converter/index.ts` | 修改 | 若有 converterRegistry 导出，新增 erDiagram 路由（实际 RoutingConverterRegistry 已在 registry.ts 实现，此文件可能仅 re-export） | packages/serializer/src/converter |
| `packages/serializer/src/parse-dispatcher.ts` | 修改 | erDiagram 走新路径（recognize → converter），删除老 er-parser.ts 调用（模块3 完成后执行） | packages/serializer/src |

**模块边界**：所有改动在 `packages/serializer/src` 内，不跨包。新增 er converter 为纯转换逻辑，不引用 React/DOM/server。MermaidEdgeData 字段重构影响 editor 包，需按 client-sync-standards.md 强制同步双端代码（模块4/模块5 执行）。

## 调用路径

### parse 方向（Block 流 → GraphCanvasState）

```
ErRecognizedBlock[]（来自模块1，已携带 cssCompiledStyles/parentId）
  ↓ ErConverterRegistry.parseBlocks(blocks, diagramType='erDiagram')
  ↓ 前置校验：diagramType === 'erDiagram'，否则 throw
  ↓ dispatchParse(block) exhaustive switch 10 case：
    ├─ case 'entity': entityConverter.parseBlock → ctx.registerNode（entity 节点，parentId=block.parentId，data.label/attributes/alias/classNames/cssCompiledStyles）
    ├─ case 'relationship': relationshipConverter.parseBlock → ctx.registerEdge（双端基数完整保留：erCardA/erCardB/erRoleA/erIdentification）
    ├─ case 'subgraph-open': subgraphOpenConverter.parseBlock → ctx.registerNode（subgraph 节点，isSubgraph=true，parentId=block.parentId）+ ctx.pushParent
    ├─ case 'subgraph-close': subgraphCloseConverter.parseBlock → ctx.popParent（LIFO 校验，失配抛 SubgraphStackError）
    ├─ case 'class-apply': classApplyConverter.parseBlock → ctx.updateNode（追加 classNames）+ metadataCollector.addErClassApply
    ├─ case 'style': styleConverter.parseBlock → ctx.updateNode（追加 data.styles）
    ├─ case 'classDef': classDefConverter.parseBlock → metadataCollector.addErClass
    ├─ case 'direction': directionConverter.parseBlock → metadataCollector.setDirection
    ├─ case 'accTitle': accTitleConverter.parseBlock → metadataCollector.setAccTitle
    └─ case 'accDescription': accDescriptionConverter.parseBlock → metadataCollector.setAccDescription
  ↓ buildCanvas() 组装 GraphCanvasState：
    ├─ 0. mergeErNodeStyles：遍历 nodes，将 data.styles[]（内联 style 指令）通过 parseStylesToNodeStyle 转换并合并到 data.style（NodeStyle），供渲染层 ErBoxComponent 消费（对齐 flowchart buildCanvas 的 mergeNodeStyles 步骤）
    ├─ nodes: ctx.getNodes()（含 cssCompiledStyles 已持久化 + data.style 已构建）
    ├─ edges: ctx.getEdges()
    ├─ metadata: ctx.metadataCollector.build()（仅非空字段，含 erClasses/erSubgraphs/erClassApplyClasses）
    ├─ direction: metadata.direction（同步到顶层，单一数据源：metadata 为权威，顶层为镜像）
    └─ diagramType: 'erDiagram'
  ↓ 返回 { canvas, errors }
```

**跨模块调用点**：
- converter/er/registry.ts → recognizer/types.ts（ErRecognizedBlock 10 种类型）
- converter/er/registry.ts → converter/types.ts（复用 IModelBlockConverter/ISideEffectBlockConverter 接口）
- converter/er/registry.ts → parser/er/constants.ts（CARDINALITY/IDENTIFICATION 常量值映射）
- converter/er/relationship-converter.ts → types.ts（ERCardinality/ERIdentification 字面量类型）
- converter/registry.ts → converter/er/index.ts（注册 erDiagram 路由）
- parse-dispatcher.ts → converter/index.ts（convertToCanvas 入口，路由切换）

### serialize 方向（GraphCanvasState → Block 流）

```
GraphCanvasState
  ↓ ErConverterRegistry.serialize(canvas, diagramType='erDiagram')
  ↓ 前置校验：diagramType === 'erDiagram'，否则 throw
  ↓ 7 步扫描产出 Block[]（对齐 er-parser 解析顺序 + er-serializer 输出顺序）：
    1. accTitle/accDescription：从 metadata 产出 ErAccTitleBlock / ErAccDescriptionBlock（若非空）
    2. direction：从顶层 canvas.direction 产出 ErDirectionBlock（顶层独立 DirectionBlock，对齐 class [一-6-补] 修订）
    3. relationship：扫描 edges（type='er-relation'），relationshipConverter.serializeBlock 产出 ErRelationshipBlock[]（双端基数完整还原）
    4. subgraph-open/close：扫描 metadata.erSubgraphs（按 parentId 嵌套深度优先遍历），subgraphOpenConverter.serializeBlock 产出 ErSubgraphOpenBlock（含已去重 nodes[]/dir/parentId）+ ErSubgraphCloseBlock 配对
    5. entity：扫描顶层 nodes（type='er-box' 且 parentId=undefined），entityConverter.serializeBlock 产出 ErEntityBlock[]（含 attributes/alias/cssClasses/cssCompiledStyles）
       注：subgraph 内 entity 不在顶层输出，仅由 subgraph 块引用节点 ID
    6. classDef：从 metadata.erClasses 产出 ErClassDefBlock[]
    7. class-apply：从 metadata.erClassApplyClasses + node.data.classNames 产出 ErClassApplyBlock[]
    8. style：从 node.data.styles 产出 ErStyleBlock[]
  ↓ 返回 ErRecognizedBlock[]
  ↓ 传递给模块3（Assembler）
```

**serialize 关键不变量**：
- relationship 先于 entity 输出（对齐 er-parser 解析顺序 + 老 er-serializer.ts 输出顺序）
- subgraph 块内仅引用节点 ID，不重复实体定义
- 顶层 entity 仅输出 parentId=undefined 的实体（subgraph 内实体由 subgraph.nodes 引用）
- 嵌套 subgraph 通过 parentId 递归扫描，产出 OpenBlock/CloseBlock 配对
- cssCompiledStyles 直接从 MermaidNodeData 读取（无需查 classes Map 重新计算）
- direction 顶层独立产出 DirectionBlock（不由 assembler 处理 header，对齐 class [一-6-补] 修订）

## 接口签名

### MermaidEdgeData 字段重构（types.ts 修改）

```typescript
// 删除字段（架构缺陷修复，对齐 institution.md 第1.10 条"禁止过渡期代码"）
- cardinality?: { from: ERCardinality; to: ERCardinality };  // 删除（被 erCardA/erCardB 取代）
- erRole?: string;                                            // 删除（被 erRoleA 取代，明确 A 端）

// 新增字段（与 ErRelationshipBlock 字段一一对应，双向对称无信息丢失）
erCardA?: ERCardinality;       // A 端基数（对应 ErRelationshipBlock.cardA，CARDINALITY 常量值映射到 ERCardinality 字面量）
erCardB?: ERCardinality;       // B 端基数（对应 ErRelationshipBlock.cardB）
erRoleA?: string;              // A 端角色（对应 ErRelationshipBlock.roleA，关系标签）

// 保留字段
erIdentification?: ERIdentification;  // 保留（与 ErRelationshipBlock.relType 一一对应，IDENTIFICATION 常量值映射到 ERIdentification 字面量）
```

### MermaidNodeData 字段新增（types.ts 修改）

```typescript
// 新增字段（对齐 EntityNode.cssCompiledStyles，模块1 方案B 前置逻辑的存储位置）
cssCompiledStyles?: string[];   // 编译后的样式列表（由模块1 getCompiledStyles 计算，Converter 直接拷贝；渲染层（模块4）读取并应用到 SVG）

// subgraphNodes 字段：存储 subgraph 已去重的子节点 ID 列表
// ErSubgraphOpenConverter.parseBlock 设置 data.subgraphNodes = block.nodes
// serialize 步骤 4 读取 node.data.subgraphNodes 还原 ErSubgraphOpenBlock.nodes
// 若 flowchart subgraph 已有同语义字段则复用，否则新增
subgraphNodes?: string[];
```

**复用现有字段说明**：以下字段在 ErEntityConverter/ErSubgraphOpenConverter.parseBlock 中设置，但为 MermaidNodeData 已有字段（复用 flowchart/class 模式），非本次新增：
- `data.label: string` — 实体名/子图名称（EntityEditor/ErSubgraphEditor 编辑）
- `data.alias?: string` — 实体别名（ER 专用，可能已存在）
- `data.attributes?: NodeAttribute[]` — 属性列表（ER 专用，可能已存在）
- `data.classNames?: string[]` — CSS 类名列表（class-apply 累积，复用现有）
- `data.styles?: string[]` — 内联样式列表（style 指令累积，复用现有）
- `data.dir?: FlowchartDirection` — subgraph 方向（复用现有 flowchart subgraph 字段）
- `data.isSubgraph?: boolean` — 是否为 subgraph 节点（复用现有）

### ErSubGraphInfo 扩展（types.ts 修改）

```typescript
/** erDiagram 子图信息（对应 metadata.erSubgraphs，扩展 parentId 支持嵌套 serialize） */
export interface ErSubGraphInfo {
  id: string;
  title: string;
  nodes: string[];
  /** subgraph 方向（统一为 FlowchartDirection，与 ErDirectionBlock.dir 和 ErSubgraphEditor.data.dir 类型一致） */
  dir?: FlowchartDirection;
  parentId?: string;   // 新增：父 subgraph ID（嵌套 subgraph 场景，用于 serialize 还原嵌套结构）
}
```

> **注**：旧 ErSubGraphInfo.classes 字段已删除（对齐 institution.md 第1.10条"禁止过渡期代码"）。新 ER Converter 中 class-apply 信息由 metadata.erClassApplyClasses 统一管理（单一数据源），不在 ErSubGraphInfo 中冗余存储。

### ErClassInfo 接口（types.ts，复用现有类型，显式契约）

```typescript
/**
 * ER classDef 信息（对应 metadata.erClasses，classDef 指令累积）。
 * 复用 types.ts 现有定义，此处显式声明字段契约供模块5 ClassDefEditor / ClassDefPreview / StyleInheritanceGraph 消费。
 *
 * 字段来源：ErClassDefConverter.parseBlock 通过 metadataCollector.addErClass({ id, styles, textStyles }) 累积；
 * serialize 步骤 6 从 metadata.erClasses 读取还原 ErClassDefBlock。
 */
export interface ErClassInfo {
  /** CSS 类名（对应 ErClassDefBlock.className，作为 class-apply 的引用键） */
  id: string;
  /** CSS 样式声明数组（对应 ErClassDefBlock.styles，如 ['fill: #f9f', 'stroke: #333']） */
  styles: string[];
  /** 文本样式声明数组（含 color 的样式，对应 ErClassDefBlock.textStyles） */
  textStyles: string[];
}
```

### ErConverterContext 接口（converter/er/types.ts）

```typescript
/**
 * ER Converter 上下文，复用 flowchart/class ConverterContext 模式。
 * 提供 node/edge 注册、subgraph 栈管理、metadata 收集、错误累积。
 *
 * updateNode 签名对齐 flowchart ConverterContext.updateNode（mutate 模式）。
 */
export interface ErConverterContext {
  // 节点注册
  registerNode(node: MermaidNode): void;
  /** 更新已有节点（mutate 模式，对齐 flowchart ConverterContext.updateNode） */
  updateNode(nodeId: string, mutate: (node: MermaidNode) => void): void;
  getNodes(): readonly MermaidNode[];

  // 边注册
  registerEdge(edge: MermaidEdge): void;
  getEdges(): readonly MermaidEdge[];

  // subgraph 栈管理（复用 flowchart pushParent/popParent/currentParent 模式）
  pushParent(subgraphId: string): void;
  popParent(): void;
  currentParent(): string | undefined;

  // metadata 收集器
  readonly metadataCollector: ErMetadataCollector;

  // 错误收集（不中断后续 block 处理）
  addError(error: BlockConvertError): void;
}
```

### ErMetadataCollector 接口（converter/er/types.ts）

```typescript
/**
 * ER metadata 收集器，累积 ER 专用 metadata 字段。
 * build() 仅包含非空字段（对齐 flowchart/class DefaultMetadataCollector.build）。
 */
export interface ErMetadataCollector {
  // ER 专用字段
  addErClass(classInfo: ErClassInfo): void;              // classDef 累积
  addErClassApply(apply: ErClassApplyInfo): void;        // class 应用累积（serialize 还原用）
  addErSubgraph(subgraph: ErSubGraphInfo): void;         // subgraph 累积（serialize 还原用）

  // 通用字段
  setDirection(dir: FlowchartDirection): void;
  setAccTitle(title: string): void;
  setAccDescription(desc: string): void;

  // 序列化查询（serialize 方向使用）
  getErClasses(): readonly ErClassInfo[];
  getErClassApplies(): readonly ErClassApplyInfo[];
  getErSubgraphs(): readonly ErSubGraphInfo[];
  getDirection(): FlowchartDirection | undefined;
  getAccTitle(): string | undefined;
  getAccDescription(): string | undefined;

  // 构建最终 metadata
  build(): GraphMetadata;
}

/** ER class 应用信息（serialize 还原 class 语句用） */
export interface ErClassApplyInfo {
  /** 目标实体/subgraph ID 列表 */
  ids: string[];
  /** CSS 类名列表 */
  classNames: string[];
}
```

### ErConverterRegistry 类签名（converter/er/registry.ts）

```typescript
/**
 * ER 专属 ConverterRegistry 实现
 *
 * parse 方向：
 *   - 创建 ErConverterContext + ErMetadataCollector
 *   - 遍历 blocks，try/catch SubgraphStackError → BlockConvertError（不中断）
 *   - dispatchParse: exhaustive switch 10 个 case + never check
 *   - buildCanvas: 从 ctx 提取 nodes/edges，从 metadataCollector.build() 提取 metadata
 *
 * serialize 方向（对齐 er-parser 解析顺序 + 老 er-serializer.ts 输出顺序）：
 *   1. accTitle/accDescription blocks（从 metadata）
 *   2. direction block（顶层独立，从 canvas.direction）
 *   3. relationship blocks（从 edges，type='er-relation'）
 *   4. subgraph blocks（从 metadata.erSubgraphs，按 parentId DFS 嵌套）
 *   5. entity blocks（从顶层 nodes，type='er-box' 且 parentId=undefined）
 *   6. classDef blocks（从 metadata.erClasses）
 *   7. class-apply blocks（从 metadata.erClassApplyClasses + node.data.classNames）
 *   8. style blocks（从 node.data.styles）
 */
export class ErConverterRegistry implements ConverterRegistry {
  private readonly lookup: ReadonlyMap<ErBlockType, BlockConverterEntry>;

  constructor() {
    this.lookup = new Map(erConverterEntries.map((entry) => [entry.type, entry]));
  }

  parseBlocks(
    blocks: readonly ErRecognizedBlock[],
    diagramType: DiagramType,
  ): BlockConvertResult;

  serialize(
    canvas: GraphCanvasState,
    diagramType: DiagramType,
  ): readonly ErRecognizedBlock[];

  // === 类型安全分发辅助（函数重载，按 block 类型字面量返回精确 Converter 类型）===
  private requireConverter(type: 'entity'): IModelBlockConverter<ErEntityBlock, MermaidNode, ErConverterContext>;
  private requireConverter(type: 'relationship'): IModelBlockConverter<ErRelationshipBlock, MermaidEdge, ErConverterContext>;
  private requireConverter(type: 'subgraph-open'): IModelBlockConverter<ErSubgraphOpenBlock, MermaidNode, ErConverterContext>;
  private requireConverter(type: 'subgraph-close'): ISideEffectBlockConverter<ErSubgraphCloseBlock, ErConverterContext>;
  private requireConverter(type: 'class-apply'): ISideEffectBlockConverter<ErClassApplyBlock, ErConverterContext>;
  private requireConverter(type: 'style'): ISideEffectBlockConverter<ErStyleBlock, ErConverterContext>;
  private requireConverter(type: 'classDef'): ISideEffectBlockConverter<ErClassDefBlock, ErConverterContext>;
  private requireConverter(type: 'direction'): ISideEffectBlockConverter<ErDirectionBlock, ErConverterContext>;
  private requireConverter(type: 'accTitle'): ISideEffectBlockConverter<ErAccTitleBlock, ErConverterContext>;
  private requireConverter(type: 'accDescription'): ISideEffectBlockConverter<ErAccDescriptionBlock, ErConverterContext>;
  private requireConverter(type: ErBlockType): BlockConverterEntry['converter'];
}
```

### 子 Converter 类签名（10 个，与 10 种 BlockType 一一对应）

```typescript
// === 产出型（3 种，IModelBlockConverter 双向）===

/** 实体 Converter（ErEntityBlock ↔ MermaidNode） */
export class ErEntityConverter
  implements IModelBlockConverter<ErEntityBlock, MermaidNode, ErConverterContext> {
  parseBlock(block: ErEntityBlock, ctx: ErConverterContext): MermaidNode | null;
  serializeBlock(node: MermaidNode, ctx: ErConverterContext): ErEntityBlock | null;
}

/** 关系 Converter（ErRelationshipBlock ↔ MermaidEdge） */
export class ErRelationshipConverter
  implements IModelBlockConverter<ErRelationshipBlock, MermaidEdge, ErConverterContext> {
  parseBlock(block: ErRelationshipBlock, ctx: ErConverterContext): MermaidEdge | null;
  serializeBlock(edge: MermaidEdge, ctx: ErConverterContext): ErRelationshipBlock | null;
}

/** subgraph 开启 Converter（ErSubgraphOpenBlock ↔ MermaidNode） */
export class ErSubgraphOpenConverter
  implements IModelBlockConverter<ErSubgraphOpenBlock, MermaidNode, ErConverterContext> {
  parseBlock(block: ErSubgraphOpenBlock, ctx: ErConverterContext): MermaidNode | null;
  serializeBlock(node: MermaidNode, ctx: ErConverterContext): ErSubgraphOpenBlock | null;
}

// === 结构型（1 种，ISideEffectBlockConverter 仅 parse）===

/** subgraph 关闭 Converter（栈管理） */
export class ErSubgraphCloseConverter
  implements ISideEffectBlockConverter<ErSubgraphCloseBlock, ErConverterContext> {
  parseBlock(block: ErSubgraphCloseBlock, ctx: ErConverterContext): void;
}

// === 指令型（2 种，ISideEffectBlockConverter 仅 parse）===

/** class 应用 Converter（累积到 node.data.classNames + metadata.erClassApplyClasses） */
export class ErClassApplyConverter
  implements ISideEffectBlockConverter<ErClassApplyBlock, ErConverterContext> {
  parseBlock(block: ErClassApplyBlock, ctx: ErConverterContext): void;
}

/** 内联样式 Converter（累积到 node.data.styles） */
export class ErStyleConverter
  implements ISideEffectBlockConverter<ErStyleBlock, ErConverterContext> {
  parseBlock(block: ErStyleBlock, ctx: ErConverterContext): void;
}

// === 全局指令型（4 种，ISideEffectBlockConverter 仅 parse）===

/** classDef 定义 Converter（累积到 metadata.erClasses） */
export class ErClassDefConverter
  implements ISideEffectBlockConverter<ErClassDefBlock, ErConverterContext> {
  parseBlock(block: ErClassDefBlock, ctx: ErConverterContext): void;
}

/** 方向 Converter（设置 metadata.direction） */
export class ErDirectionConverter
  implements ISideEffectBlockConverter<ErDirectionBlock, ErConverterContext> {
  parseBlock(block: ErDirectionBlock, ctx: ErConverterContext): void;
}

/** 无障碍标题 Converter（设置 metadata.accTitle） */
export class ErAccTitleConverter
  implements ISideEffectBlockConverter<ErAccTitleBlock, ErConverterContext> {
  parseBlock(block: ErAccTitleBlock, ctx: ErConverterContext): void;
}

/** 无障碍描述 Converter（设置 metadata.accDescription） */
export class ErAccDescriptionConverter
  implements ISideEffectBlockConverter<ErAccDescriptionBlock, ErConverterContext> {
  parseBlock(block: ErAccDescriptionBlock, ctx: ErConverterContext): void;
}
```

### mergeErNodeStyles 函数（converter/er/style-converter.ts 新增）

```typescript
/**
 * 合并节点内联样式到 data.style（NodeStyle），供渲染层 ErBoxComponent 消费。
 *
 * 调用时机：buildCanvas 阶段（parse 方向），遍历所有 nodes 调用此函数。
 * 对齐 flowchart buildCanvas 的 mergeNodeStyles 步骤。
 *
 * 数据流：
 *   data.styles[]（string[]，内联 style 指令累积）
 *     → parseStylesToNodeStyle(data.styles)（复用 serializer 包已有的样式解析函数）
 *     → 合并到 data.style（NodeStyle）
 *
 * 注：data.cssCompiledStyles（classDef 编译样式）不在本函数合并，由 ErBoxComponent
 *     在渲染时通过 parseStylesToNodeStyle 独立消费（双路径消费，见模块5 L2 细化）。
 *
 * parseStylesToNodeStyle 已在 packages/serializer/src/converter/flowchart/style-converter.ts
 * 定义（flowchart mergeNodeStyles 已复用），ER 直接 import 复用。若需跨包引用（如 editor 包），
 * 从 serializer 包公共入口导出。
 *
 * @param node - 待合并样式的节点（mutate node.data.style）
 */
export function mergeErNodeStyles(node: MermaidNode): void;
```

## 用户交互设计

本模块为序列化层内部组件，无直接用户交互。用户交互体现在：
- **代码编辑器输入**：用户在代码编辑器输入 erDiagram 代码 → 触发 recognize → 产出 Block 流 → Converter.parseBlocks → GraphCanvasState → 渲染
- **画布编辑回写**：用户在画布编辑节点/边 → GraphCanvasState 变更 → Converter.serialize → Block 流 → Assembler 拼装 → 代码字符串
- **错误提示**：BlockConvertError 累积到 errors 数组，由上层 ParseError 报告给用户

## 数据流转设计

### parse 方向（Block 流 → GraphCanvasState）

```
1. ErRecognizedBlock[]（来自模块1，已携带 cssCompiledStyles/parentId）
   ↓ ErConverterRegistry.parseBlocks(blocks, diagramType='erDiagram')
2. 创建 ErConverterContext + ErMetadataCollector
3. 遍历 blocks，dispatchParse(block, ctx)：
   ├─ ErEntityBlock → ErEntityConverter.parseBlock：
   │   ├─ 构造 MermaidNode：id=block.entityName, type='er-box', parentId=block.parentId
   │   ├─ data.label = block.entityName（实体名作为节点标签，供 ErBoxComponent 渲染标题）
   │   ├─ data.attributes = block.attributes（直接映射 NodeAttribute[]）
   │   ├─ data.alias = block.alias（空字符串视为 undefined）
   │   ├─ data.classNames = block.cssClasses.split(' ').filter(c => c !== 'default')
   │   ├─ data.cssCompiledStyles = block.cssCompiledStyles（直接拷贝）
   │   └─ ctx.registerNode(node)（决策17 merge 语义 + deepest-wins 归属）
   ├─ ErRelationshipBlock → ErRelationshipConverter.parseBlock：
   │   ├─ 构造 MermaidEdge：source=block.entityA, target=block.entityB, type='er-relation'
   │   ├─ data.erCardA = CARDINALITY_MAP[block.cardA]（常量值 → 字面量）
   │   ├─ data.erCardB = CARDINALITY_MAP[block.cardB]
   │   ├─ data.erIdentification = IDENTIFICATION_MAP[block.relType]
   │   ├─ data.erRoleA = block.roleA（空字符串视为 undefined）
   │   ├─ data.edgeStyle = 'er-edge'（ER 专用边样式）
   │   └─ ctx.registerEdge(edge)
   ├─ ErSubgraphOpenBlock → ErSubgraphOpenConverter.parseBlock：
   │   ├─ 构造 MermaidNode：id=block.subgraphId, type='er-subgraph', parentId=block.parentId
   │   ├─ data.isSubgraph = true
   │   ├─ data.label = block.title
   │   ├─ data.dir = block.dir
   │   ├─ data.subgraphNodes = block.nodes（已去重）
   │   ├─ ctx.registerNode(node)
   │   ├─ ctx.pushParent(block.subgraphId)
   │   └─ metadataCollector.addErSubgraph({ id, title, nodes, dir, parentId })
   ├─ ErSubgraphCloseBlock → ErSubgraphCloseConverter.parseBlock：
   │   └─ ctx.popParent()（LIFO 校验，失配抛 SubgraphStackError）
   ├─ ErClassApplyBlock → ErClassApplyConverter.parseBlock：
   │   ├─ for each id in block.ids: ctx.updateNode(id, n => n.data.classNames.push(...block.classNames))
   │   └─ metadataCollector.addErClassApply({ ids: block.ids, classNames: block.classNames })
   ├─ ErStyleBlock → ErStyleConverter.parseBlock：
   │   └─ for each id in block.ids: ctx.updateNode(id, n => n.data.styles.push(...block.styles))
   ├─ ErClassDefBlock → ErClassDefConverter.parseBlock：
   │   └─ metadataCollector.addErClass({ id: block.className, styles: block.styles, textStyles: block.textStyles })
   ├─ ErDirectionBlock → ErDirectionConverter.parseBlock：
   │   └─ metadataCollector.setDirection(block.dir)
   ├─ ErAccTitleBlock → ErAccTitleConverter.parseBlock：
   │   └─ metadataCollector.setAccTitle(block.accTitle)
   └─ ErAccDescriptionBlock → ErAccDescriptionConverter.parseBlock：
       └─ metadataCollector.setAccDescription(block.accDescription)
4. buildCanvas() 组装 GraphCanvasState：
   ├─ 0. mergeErNodeStyles：遍历 nodes，将 data.styles[] 通过 parseStylesToNodeStyle 转换并合并到 data.style（NodeStyle）
   ├─ nodes: ctx.getNodes()（含 cssCompiledStyles 已持久化 + data.style 已构建）
   ├─ edges: ctx.getEdges()
   ├─ metadata: ctx.metadataCollector.build()（仅非空字段）
   ├─ direction: metadata.direction（同步到顶层，单一数据源）
   └─ diagramType: 'erDiagram'
5. 返回 { canvas, errors }
   ↓ 传递给渲染层（模块4）
```

### serialize 方向（GraphCanvasState → Block 流）

```
1. GraphCanvasState
   ↓ ErConverterRegistry.serialize(canvas, diagramType='erDiagram')
2. 前置校验：canvas.diagramType === 'erDiagram'
3. 7 步扫描产出 Block[]（对齐 er-parser 解析顺序 + 老 er-serializer.ts 输出顺序）：
   1. accTitle/accDescription：从 metadata 产出 ErAccTitleBlock / ErAccDescriptionBlock（若非空）
   2. direction：从顶层 canvas.direction 产出 ErDirectionBlock（顶层独立，indent=0）
   3. relationship：扫描 edges（type='er-relation'），ErRelationshipConverter.serializeBlock：
      ├─ ErRelationshipBlock.entityA = edge.source
      ├─ ErRelationshipBlock.entityB = edge.target
      ├─ ErRelationshipBlock.cardA = REVERSE_CARDINALITY_MAP[edge.data.erCardA]（字面量 → 常量值）
      ├─ ErRelationshipBlock.cardB = REVERSE_CARDINALITY_MAP[edge.data.erCardB]
      ├─ ErRelationshipBlock.relType = REVERSE_IDENTIFICATION_MAP[edge.data.erIdentification]
      ├─ ErRelationshipBlock.roleA = edge.data.erRoleA ?? ''
      └─ rawText = `${entityA} ${roleA ? `"${roleA}" ` : ''}${ER_CARDINALITY_TO_SYMBOL_A[edge.data.erCardA]}--${ER_CARDINALITY_TO_SYMBOL_B[edge.data.erCardB]} ${entityB}`
   4. subgraph：扫描 metadata.erSubgraphs（按 parentId DFS 嵌套），ErSubgraphOpenConverter.serializeBlock：
      ├─ ErSubgraphOpenBlock.subgraphId = node.id
      ├─ ErSubgraphOpenBlock.title = node.data.label
      ├─ ErSubgraphOpenBlock.dir = node.data.dir
      ├─ ErSubgraphOpenBlock.nodes = node.data.subgraphNodes（已去重）
      ├─ ErSubgraphOpenBlock.parentId = node.parentId
      └─ 配对 ErSubgraphCloseBlock
   5. entity：扫描顶层 nodes（type='er-box' 且 parentId=undefined），ErEntityConverter.serializeBlock：
      ├─ ErEntityBlock.entityName = node.id（实体名同时作为节点 ID 和 data.label，serialize 时从 node.id 读取）
      ├─ ErEntityBlock.alias = node.data.alias ?? ''
      ├─ ErEntityBlock.attributes = node.data.attributes（直接映射 ErAttributeBlock[]）
      ├─ ErEntityBlock.cssClasses = (node.data.classNames ?? []).join(' ')
      ├─ ErEntityBlock.cssCompiledStyles = node.data.cssCompiledStyles ?? []
      └─ ErEntityBlock.parentId = node.parentId
   6. classDef：从 metadata.erClasses 产出 ErClassDefBlock[]：
      ├─ ErClassDefBlock.className = classInfo.id
      ├─ ErClassDefBlock.styles = classInfo.styles
      └─ ErClassDefBlock.textStyles = classInfo.textStyles
   7. class-apply：从 metadata.erClassApplyClasses 产出 ErClassApplyBlock[]：
      ├─ ErClassApplyBlock.ids = apply.ids
      └─ ErClassApplyBlock.classNames = apply.classNames
   8. style：从 node.data.styles 产出 ErStyleBlock[]（按 styles 内容分组，相同 styles 的节点合并）
4. 返回 ErRecognizedBlock[]
   ↓ 传递给模块3（Assembler）
```

### 关键不变量

1. **Converter 无状态**：parse 方向不持有 classes Map / subGraphLookup（模块1 已前置），纯类型映射
2. **cssCompiledStyles 持久化**：parse 时直接拷贝 Block 字段到 MermaidNodeData，serialize 时直接读取
3. **双端基数对称**：erCardA/erCardB 与 Block.cardA/cardB 一一对应，无信息丢失
4. **relationship 端点保留原始 name**：edge.source/target 直接作为 entityA/entityB
5. **subgraph parentId 扁平化**：复用 flowchart 模式，支持 React Flow 渲染
6. **direction 单一数据源**：parse 时只写 metadata.direction，buildCanvas 同步到顶层；serialize 时产出独立 DirectionBlock
7. **决策17 merge 语义**：registerNode 时若 nodeId 已存在则按字段优先级 merge（对齐 flowchart）
8. **serialize 顺序对齐 er-parser**：relationship 先于 entity（对齐解析顺序），classDef/class-apply/style 后置（全局指令）

## L2 子功能划分

| L2 子功能 | 职责 | 文件 | 优先级 |
|----------|------|------|--------|
| L2-1 | MermaidEdgeData 字段重构（删除 cardinality/erRole，新增 erCardA/erCardB/erRoleA） | types.ts（修改） | P0 |
| L2-2 | MermaidNodeData 新增 cssCompiledStyles 字段 | types.ts（修改） | P0 |
| L2-3 | ErSubGraphInfo 扩展 parentId 字段 | types.ts（修改） | P0 |
| L2-4 | ErConverterContext + ErMetadataCollector 接口定义 | converter/er/types.ts（新增） | P0 |
| L2-5 | ErEntityConverter（ErEntityBlock ↔ MermaidNode） | converter/er/entity-converter.ts（新增） | P0 |
| L2-6 | ErRelationshipConverter（ErRelationshipBlock ↔ MermaidEdge） | converter/er/relationship-converter.ts（新增） | P0 |
| L2-7 | ErSubgraphOpenConverter + ErSubgraphCloseConverter | converter/er/subgraph-converter.ts（新增） | P0 |
| L2-8 | ErClassApplyConverter + ErStyleConverter + ErClassDefConverter | converter/er/style-converter.ts（新增） | P0 |
| L2-9 | ErDirectionConverter + ErAccTitleConverter + ErAccDescriptionConverter | converter/er/direction-converter.ts + title-converter.ts（新增） | P0 |
| L2-10 | ErConverterRegistry 类（exhaustive switch dispatch + serialize 7 步扫描） | converter/er/registry.ts（新增） | P0 |
| L2-11 | RoutingConverterRegistry 接入 erDiagram 路由 | converter/registry.ts（修改） | P0 |
| L2-12 | parse-dispatcher 路由切换 | parse-dispatcher.ts（修改，模块3 完成后执行） | P1 |

## 验证清单

实现完成后需验证：
- [ ] `pnpm --filter @mermaid2aichat/serializer typecheck` 通过
- [ ] `pnpm --filter @mermaid2aichat/serializer test` 通过（含 er-converter 单元测试）
- [ ] grep `erDiagram` 在 parse-dispatcher.ts 走新路径（recognize → converter）
- [ ] ErConverterRegistry 实现 10 个 Converter（与 10 种 BlockType 一一对应）
- [ ] exhaustive switch 10 case + never check 编译期完整覆盖
- [ ] MermaidEdgeData 删除 cardinality/erRole，新增 erCardA/erCardB/erRoleA
- [ ] MermaidNodeData 新增 cssCompiledStyles 字段
- [ ] ErSubGraphInfo 新增 parentId 字段
- [ ] CARDINALITY 常量值 ↔ ERCardinality 字面量双向映射正确
- [ ] IDENTIFICATION 常量值 ↔ ERIdentification 字面量双向映射正确
- [ ] Converter 无状态：parse 方向不持有 classes Map / subGraphLookup
- [ ] cssCompiledStyles 持久化：parse 时拷贝到 MermaidNodeData，serialize 时直接读取
- [ ] 双端基数对称：erCardA/erCardB 与 Block.cardA/cardB 一一对应
- [ ] relationship 端点保留原始 name（不替换为 entity.id）
- [ ] subgraph parentId 扁平化：复用 flowchart pushParent/popParent 模式
- [ ] direction 单一数据源：parse 时只写 metadata.direction，buildCanvas 同步到顶层
- [ ] serialize 顺序对齐 er-parser：relationship 先于 entity，classDef/class-apply/style 后置
- [ ] serialize 顶层独立 DirectionBlock（indent=0，对齐 class [一-6-补] 修订）
- [ ] 双端代码同步：web-editor/vscode-extension 的 MermaidEdgeData/MermaidNodeData 字段同步更新（按 client-sync-standards.md）

## 评审记录

- **评审时间**: 2026-07-07 01:25
- **评审结论**: 用户确认方案B（套用模式 + ER 专用优化）+ 删除旧字段+新增双端字段
- **推荐方案**: 方案B（套用模式 + ER 专用优化）
- **修订历史**: 无
