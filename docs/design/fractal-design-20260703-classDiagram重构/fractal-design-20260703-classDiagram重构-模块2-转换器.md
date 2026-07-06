# classDiagram 重构 — 模块2：转换器（Converter）

## 状态

[未执行] — 设计阶段，待用户评审（2026-07-03 09:30 验证后修订 [一-5][一-6][一-10][一-3][一-4][技-1][完-2][完-3] + [一-1] 计数对齐）

## 模块信息

- **模块名称**: 转换器（Converter）
- **所属层级**: L1 模块2（范式A三层架构的第二层）
- **开始时间**: 2026-07-03 07:55 (Asia/Shanghai)
- **职责**: Block ↔ MermaidNode/MermaidEdge/GraphMetadata 双向转换，按 blockType 分发到子转换器
- **依赖**: 模块1（ClassRecognizedBlock 12 种 BlockType 类型定义，验证后修订 [一-1] 计数对齐）
- **下游消费者**: 模块3（Assembler，消费 serialize 方向产出的 Block[]）

## L1 设计分析

### 设计目标

实现 ClassRecognizedBlock[] ↔ GraphCanvasState 双向对称转换，对齐 flowchart converter 的架构模式，为模块3（Assembler）提供 Block 流的 serialize 入口，为模块4（渲染器）提供 MermaidNode/MermaidEdge 数据。

### 输入输出契约

```
parse 方向:
  输入: ClassRecognizedBlock[]（来自模块1）+ diagramType='classDiagram'
  输出: GraphCanvasState（nodes/edges/metadata/direction）

serialize 方向:
  输入: GraphCanvasState（nodes/edges/metadata/direction）
  输出: ClassRecognizedBlock[]（交给模块3 Assembler 栈式拼装）
```

### 参考样板

`packages/serializer/src/converter/flowchart/`（范式A已实现，8 个文件）

### 关键设计点

#### 设计点1：Converter 接口与分层结构

flowchart converter 双接口模式：
- `IModelBlockConverter<TBlock, TModel>`：产出型，1:1 双向（`parseBlock`/`serializeBlock`）
- `ISideEffectBlockConverter<TBlock>`：副作用型，仅 `parseBlock`，无 `serializeBlock`

class 的 12 种 BlockType 分类（验证后修订 [一-1] 计数对齐模块1）：
- **产出型**（4 种 → MermaidNode/MermaidEdge）：class / relation / note / namespace-open
- **结构型**（1 种 → 副作用，栈管理）：namespace-close
- **指令型**（2 种 → 副作用，更新 node 字段或 metadata）：class-apply / style
- **全局指令型**（5 种 → 副作用，累积到 metadata）：classDef / click / direction / accTitle / accDescription

> 计数校验：4 + 1 + 2 + 5 = 12 种

#### 设计点2：双端关系类型如何对称表达（核心决策点）

**当前字段不对称问题**：
- jison/ClassDB 用数值型 `type1/type2/lineType/relationTitle1/relationTitle2`（双端独立）
- 当前 MermaidEdgeData 用字符串型 `relationType/startRelationType/endRelationType/classCardinality.{from,to}`（语义重叠 + 信息丢失）
- LOLLIPOP 是单端类型（type1 或 type2 为 4），但当前 `relationType='lollipop'` 无法表达"哪一端"
- `resolveRelationType` 把 `type1=AGGREGATION && !type2` 折叠成 `lollipop`，serialize 时无法反向还原方向

**模块1 Block 字段**（已确认对称）：
```typescript
relationType1: number | 'none';   // 起点关系类型
relationType2: number | 'none';   // 终点关系类型
lineType: number;                 // 0=LINE, 1=DOTTED_LINE
cardinality1: string | undefined; // 左基数
cardinality2: string | undefined; // 右基数
label: string | undefined;
```

#### 设计点3：LOLLIPOP 关系如何处理

**官方 ClassDB 行为**：`addRelation` 中若 type1 或 type2 为 LOLLIPOP，自动 `addInterface` 生成 `interface${N}` 节点，替换 id1/id2。

模块1 已确认：Recognizer 保留原始 id1/id2，由 Converter 决定是否生成 interface 节点。

三种处理策略：
- **策略A**：parse 时生成 interface 节点 + 改写 edge.source/target（对齐官方 ClassDB 行为）
- **策略B**：保留原始 source/target + type1/type2/lineType 三元组，由渲染层用 marker 表达 lollipop（不生成 interface 节点）
- **策略C**：parse 时保留原始 source/target，但额外生成虚拟 interface 节点作为 source/target 的代理（混合方案）

#### 设计点4：namespace 嵌套的 parentId 关联

flowchart subgraph 模式：subgraph 节点作为 parent，vertex 节点 `parentId` 指向 subgraph 节点，通过 `pushParent/popParent/currentParent` 管理。

class namespace 模式：namespace 嵌套深度由 pendingStack 管理（模块1），Converter 需把 NamespaceOpenBlock 转成 MermaidNode（作为 parent），class 节点 parentId 指向 namespace 节点。

#### 设计点5：CSS class/style/classDef 处理

- `ClassApplyBlock` → 累积到 `node.data.classNames` + 同步到 `metadata.classStyleClasses`
- `StyleBlock` → 累积到 `node.data.styles`（不构建 `data.style`，由 buildCanvas 阶段 mergeNodeStyles 统一构建，对齐 flowchart 决策17）
- `ClassDefBlock` → 累积到 `metadata.classDefs`

#### 设计点6：direction 字段单一数据源（架构缺陷修复）

**当前问题**：顶层 `GraphCanvasState.direction` 与 `metadata.direction` 双写，违反单一数据源。

**修复方案**：parse 时只写 `metadata.direction`，buildCanvas 阶段同步到顶层 `canvas.direction`；serialize 时从顶层读取，在全局指令步骤产出顶层 DirectionBlock（rawText=`direction ${direction}`，indent=0）。

**[一-6-补] 修订（2026-07-04 L2-5 实现期发现 P0 偏差）**：
- 原方案「不再产出 DirectionBlock，由 assembler 处理 header。对齐 flowchart 模式」与模块3 设计点3「header = `classDiagram`（无 direction 后缀）」结合导致顶层 direction 数据流断裂。
- 偏差根因：误用"对齐 flowchart 模式"。flowchart header 是 `flowchart ${direction}`（direction 在 header），Converter 不产出顶层 DirectionBlock；但 classDiagram header 是 `classDiagram`（无 direction 后缀，mermaid 官方 classDiagram 不支持 `classDiagram TB` header 语法），顶层 direction 必须作为独立 DirectionBlock 产出。
- 修订方案：serialize 时从顶层读取，在全局指令步骤产出顶层 DirectionBlock；Assembler 不处理 direction，仅拼接 Block（header 保持 `classDiagram` 无 direction 后缀）。与老路径 serializeClass 行为一致（`classDiagram\n\ndirection LR\n`）。

#### 设计点7：member/stereotype/generics 序列化对齐

- `ClassBlock.members[]` → `MermaidNode.data.members[]` 直接映射（NodeMember[]）
- `ClassBlock.stereotype` → `MermaidNode.data.stereotype`
- `ClassBlock.classId` 携带 `~T~` 泛型 → Converter 拆分为 `label` + `data.generics`
- `ClassBlock.label`（`class Name [Label]`）→ `MermaidNode.data.label`（若与 classId 相同则不设）

## 技术调研结论

### flowchart converter 核心模式（参考样板）

1. **双接口**：`IModelBlockConverter<TBlock, TModel>`（1:1 双向）/ `ISideEffectBlockConverter<TBlock>`（仅 parse）
2. **注册表**：`BlockConverterEntry[]` 判别联合 + `Map<BlockType, BlockConverterEntry>` + `requireConverter` 函数重载
3. **dispatch**：exhaustive switch + `never` check 编译期保证完整覆盖
4. **ConverterContext**：`registerNode`/`updateNode`/`currentParent`/`pushParent`/`popParent`/`metadataCollector`
5. **MetadataCollector**：累积 classDefs/clickEvents/direction/accTitle/accDescription，`build()` 仅包含非空字段
6. **错误处理**：`BlockConvertError` 累积到 errors 数组，不中断后续 block 处理
7. **serialize 7 步扫描**：DFS 扫描 canvas → 产出型 vertex/edge/subgraph-open 调 `converter.serializeBlock`；副作用型由 Registry 直接用工厂函数产出
8. **条件展开**：parse 方向用 `...(x !== undefined ? {x} : {})` 避免 undefined 覆盖

### class serializer 当前缺陷（待重构）

1. **关系字段不对称**：serializer 用字符串型 `relationType/startRelationType/endRelationType`，与 jison 数值型 `type1/type2` 不对称
2. **LOLLIPOP 信息丢失**：parser 把 `type1=AGGREGATION && !type2` 折叠成 `relationType='lollipop'`，serializer 无法反向还原方向
3. **classCardinality 不对称**：serializer 用 `{from, to}`，jison 用 `cardinality1/cardinality2`（两端独立）
4. **direction 双写**：顶层 `GraphCanvasState.direction` 与 `metadata.direction` 并存
5. **namespace parentId 未建立**：当前 serializer 用递归 `serializeNamespaceNode` 处理嵌套，未通过 parentId 扁平化

## 三套设计方案

### 方案A：完全套用 flowchart Converter 模式（保守稳健型）

**设计理念**：完全模仿 flowchart converter 结构，复用现有 MermaidEdgeData 字段（`relationType/startRelationType/endRelationType/classCardinality`），Converter 做数值↔字符串映射。

**子 converter 文件划分（7 个）**：
- `class-converter.ts`：ClassBlock ↔ MermaidNode（产出型）
- `relation-converter.ts`：RelationBlock ↔ MermaidEdge（产出型）
- `note-converter.ts`：NoteBlock ↔ MermaidNode + NoteEdge（产出型）
- `namespace-converter.ts`：NamespaceOpenBlock/CloseBlock ↔ MermaidNode（产出型 + 副作用型）
- `style-converter.ts`：ClassApplyBlock/StyleBlock/ClassDefBlock（副作用型）
- `direction-converter.ts`：DirectionBlock → metadata.direction（副作用型）
- `title-converter.ts`：AccTitleBlock/AccDescriptionBlock → metadata（副作用型）
- `click-converter.ts`：ClickBlock → metadata（副作用型）

**LOLLIPOP 处理（策略A）**：parse 时生成 interface 节点 + 改写 edge.source/target，对齐官方 ClassDB 行为。

**双端关系映射**：
- parse: `type1+type2` → 若两端都有值则 `startRelationType+endRelationType`，否则单端 `relationType`
- LOLLIPOP: `type1=LOLLIPOP` → `relationType='lollipop'`，但**丢失"哪一端"信息**
- serialize: 反向映射，但 LOLLIPOP 方向需要从 source/target 推断（不可靠）

**namespace 处理**：复用 `pushParent/popParent/currentParent` 模式，class 节点 parentId 指向 namespace 节点。

**优势**：
- 与 flowchart converter 结构完全一致，维护成本最低
- 复用现有 MermaidEdgeData 字段，无需扩展类型
- LOLLIPOP 生成 interface 节点对齐官方 ClassDB 行为

**劣势**：
- **LOLLIPOP 方向信息丢失**：parser 折叠后无法反向还原（架构缺陷未解决）
- **双端关系类型表达不全**：单端 `relationType` 与双端 `startRelationType+endRelationType` 语义重叠
- **classCardinality 不对称**：`{from, to}` 与 jison `cardinality1/cardinality2` 不对称
- LOLLIPOP 生成 interface 节点污染画布（与源代码不一致，用户编辑时混乱）
- 违反 institution.md 第1.6条"架构缺陷必须解决"——字段不对称是架构缺陷

**适用场景**：优先追求架构一致性，不介意 LOLLIPOP 方向信息丢失

### 方案B：套用模式 + class 专用优化（平衡优化型，推荐）

**设计理念**：套用 flowchart converter 的双接口 + dispatch + Context + MetadataCollector 模式，但针对 class 文法的双端关系特性优化：扩展 MermaidEdgeData 字段与 Block 对齐，LOLLIPOP 保留原始 source/target 不生成 interface 节点。

**子 converter 文件划分（8 个文件含 12 个 Converter 类，与 12 种 BlockType 一一对应）**：
- `class-converter.ts`：ClassConverter（ClassBlock ↔ MermaidNode，产出型，处理 members/stereotype/generics/annotations 拆分）
- `relation-converter.ts`：RelationConverter（RelationBlock ↔ MermaidEdge，产出型，双端关系类型完整对称）
- `note-converter.ts`：NoteConverter（NoteBlock ↔ MermaidNode + NoteEdge，产出型）
- `namespace-converter.ts`：NamespaceOpenConverter + NamespaceCloseConverter（NamespaceOpenBlock 产出型 + NamespaceCloseBlock 副作用型，栈管理）
- `style-converter.ts`：ClassApplyConverter + StyleConverter + ClassDefConverter（3 种副作用型，ClassApply 累积 classNames / Style 累积 styles / ClassDef 累积 classDefs）
- `direction-converter.ts`：DirectionConverter（DirectionBlock → metadata.direction，副作用型）
- `title-converter.ts`：AccTitleConverter + AccDescriptionConverter（2 种副作用型 → metadata）
- `click-converter.ts`：ClickConverter（ClickBlock → metadata，副作用型）
- `index.ts`：ClassConverterRegistry 注册入口

> 计数校验：1+1+1+2+3+1+2+1 = 12 个 Converter 类，与 12 种 BlockType 一一对应

**LOLLIPOP 处理（策略B）**：保留原始 source/target + `relationType1=4` 或 `relationType2=4`，**不在 Converter 层生成 interface 节点**，由渲染层（模块4）用 marker 表达 lollipop 圆圈。优势：画布节点与源代码 1:1 对应，用户编辑无歧义。

**双端关系类型扩展**（MermaidEdgeData 字段重构）：
```typescript
// 新增字段（与 Block 对齐）
relationType1?: number | 'none';     // 起点关系类型（0-4 或 'none'）
relationType2?: number | 'none';     // 终点关系类型
cardinality1?: string;               // 左基数
cardinality2?: string;               // 右基数

// 废弃字段（架构缺陷修复，删除而非保留）
- relationType?: ClassRelationType;       // 删除（与双端字段语义重叠）
- startRelationType?: ClassRelationType;  // 删除（被 relationType1 取代）
- endRelationType?: ClassRelationType;    // 删除（被 relationType2 取代）
- classCardinality?: ClassCardinality;    // 删除（被 cardinality1/cardinality2 取代）

// 保留字段
lineType?: ClassLineType;             // 保留（'line'|'dotted'）
relationLabel?: string;               // 保留（关系标签）
```

**数值↔字符串映射**：Converter 内置 `RELATION_TYPE_MAP`（number ↔ ClassRelationType）和 `LINE_TYPE_MAP`（number ↔ ClassLineType），parse 时数值 → 字符串存入 data，serialize 时字符串 → 数值存入 Block。MermaidEdgeData 用数值型 `relationType1/relationType2` 直接与 Block 对齐，渲染层（模块4）按数值查 marker。

**namespace 处理**：复用 `pushParent/popParent/currentParent`，class 节点 parentId 指向 namespace 节点，metadata.namespaces 记录 namespace 嵌套结构。

**direction 单一数据源修复**：parse 时只写 `metadata.direction`，buildCanvas 阶段同步到顶层 `canvas.direction`；serialize 时从顶层读取，不产出 DirectionBlock（由 assembler 处理 header）。

**优势**：
- 兼顾架构一致性（双接口/dispatch/Context）和 class 文法特性（双端关系对称）
- **LOLLIPOP 方向信息完整保留**：`relationType1=4` 明确表达"起点是 lollipop"
- **画布节点与源代码 1:1 对应**：不生成 interface 虚拟节点，用户编辑无歧义
- **字段对称消除架构缺陷**：MermaidEdgeData 与 Block 字段一一对应，双向转换无信息丢失
- 符合 institution.md 第1.6条"架构缺陷必须解决"

**劣势**：
- MermaidEdgeData 字段变更，需同步双端代码（web-editor/vscode-extension，按 client-sync-standards.md 强制同步）
- 渲染层（模块4）需按数值查 marker（需新增 marker 注册表）
- LOLLIPOP 不生成 interface 节点与官方 ClassDB 行为不一致（但官方行为本身是 hack，用 marker 表达更清晰）

**适用场景**：追求架构一致性 + 修复架构缺陷 + 保留 class 文法语义，平衡一致性和正确性

### 方案C：完全重新设计 ClassRelationData 子对象（前沿创新型）

**设计理念**：不套用 flowchart converter 模式，重新设计 class 专用的 ClassRelationData 子对象，承载完整双端语义；namespace 用递归嵌套结构（非 parentId 扁平）。

**MermaidEdgeData 重构**：
```typescript
classRelation?: ClassRelationData;  // 替代所有 class relation 字段

interface ClassRelationData {
  readonly sourceType: RelationEndpoint;  // {kind: 'aggregation'|...|'lollipop'|'none'}
  readonly targetType: RelationEndpoint;
  readonly lineType: ClassLineType;
  readonly sourceCardinality?: string;
  readonly targetCardinality?: string;
  readonly label?: string;
}
```

**namespace 用递归嵌套**：metadata.namespaces 为树形结构 `NamespaceTreeNode[]`，每个节点含 `children: NamespaceTreeNode[]` + `classes: string[]`，不用 parentId 扁平化。

**LOLLIPOP 处理**：用独立 `LollipopEndpoint` 类型表达，承载 `interfaceName` 虚拟节点信息（不实际生成节点，但保留语义）。

**优势**：
- 结构最清晰，ClassRelationData 承载完整双端语义
- namespace 递归嵌套表达直观
- LOLLIPOP 用独立类型表达，语义最丰富

**劣势**：
- **违反"套用范式A"决策**（L0 决策1 用户已选方案B）
- 与 flowchart converter 模式完全不一致，无法复用 Context/MetadataCollector 基础设施
- namespace 递归嵌套难以用 React Flow parentId 渲染（需额外转换层）
- ClassRelationData 子对象增加类型复杂度，序列化时需解包/打包
- 不符合"做最对的，不做最简单的"——简单套用范式A已能解决问题

**适用场景**：不推荐（违反用户已确认的"套用范式A"决策）

## L1 决策记录

| 时间戳 | 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|--------|--------|-------|-------|-------|----------|----------|
| 08:02 | Converter 整体方案 | 完全套用flowchart模式（复用现有字段+LOLLIPOP生成interface节点） | 套用模式+class优化（扩展字段+LOLLIPOP用marker） | 重新设计ClassRelationData子对象 | 方案B | 兼顾架构一致性（双接口/dispatch/Context）和 class 文法特性（双端关系对称），LOLLIPOP 方向信息完整保留，画布与源代码 1:1 对应，修复字段不对称架构缺陷 |
| 08:02 | MermaidEdgeData 字段重构策略 | 仅方案B生效，保留旧字段+新增双端字段（过渡期） | 删除旧字段+新增双端字段 | 重命名旧字段为双端字段 | 删除旧字段+新增双端字段 | 符合 institution.md '禁止过渡期代码' 原则，全量同步双端代码（web-editor/vscode-extension/property-panel/editor 渲染层），无遗留字段 |

## 文件清单（基于方案B + 字段删除策略，验证后修订）

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/types.ts` | 修改 | **MermaidEdgeData 字段重构**：删除 `relationType/startRelationType/endRelationType/classCardinality` 4 字段，新增 `relationType1/relationType2/cardinality1/cardinality2` 4 字段；保留 `lineType/relationLabel`。**类型统一（验证后修订 [一-3][一-4][技-1][完-2]）**：删除旧 `ClassNamespaceInfo { name, classIds }`、旧 `ClassNoteInfo { classId, position, label }`、`ClassCardinality { from, to }`、`ClassRelationType` 字符串类型（渲染层改用数值查 marker，不再需要字符串类型）；新增统一 `ClassNamespaceInfo { namespaceId, label?, parentId? }`、`ClassNoteInfo { text, classId? }` 作为 GraphMetadata.namespaces/classNotes 字段类型（单一数据源） | packages/serializer/src |
| `packages/serializer/src/converter/types.ts` | 修改 | **泛型化范式A 接口（验证后修订 [一-5][一-6]）**：`IModelBlockConverter<TBlock extends RecognizedBlock<string>, TModel, TContext>` 新增 TContext 类型参数解耦 context 类型；`ISideEffectBlockConverter<TBlock extends RecognizedBlock<string>, TContext>` 同步；`BlockConvertError.block: RecognizedBlock<string>` 类型泛型化。**影响 flowchart**：8 个 converter 需更新 implements 添加 TContext=ConverterContext，需回归测试 | packages/serializer/src/converter |
| `packages/serializer/src/converter/class/index.ts` | 新增 | ClassConverterRegistry 注册入口，声明 12 种 BlockConverterEntry，实例化 12 个 Converter 单例（验证后修订 [一-1] 计数对齐：12 种 BlockType 对应 12 个 Converter），parseBlocks/serialize 主入口 | packages/serializer/src/converter/class |
| `packages/serializer/src/converter/class/class-converter.ts` | 新增 | ClassBlock ↔ MermaidNode 产出型 Converter；处理 classId 拆分泛型 `~T~`、stereotype、annotations[] 映射（验证后修订 [一-2]）、members[] 映射、label 去重；复用 class-member.ts 的 parseMember/serializeMember 函数（验证后修订 [完-3]） | packages/serializer/src/converter/class |
| `packages/serializer/src/converter/class/relation-converter.ts` | 新增 | RelationBlock ↔ MermaidEdge 产出型 Converter；双端关系类型完整对称（relationType1/relationType2/cardinality1/cardinality2/lineType/label）；LOLLIPOP 保留原始 source/target，不生成 interface 节点 | packages/serializer/src/converter/class |
| `packages/serializer/src/converter/class/note-converter.ts` | 新增 | NoteBlock ↔ MermaidNode（type='class-note'）+ NoteEdge（type='note-edge'）产出型 Converter；note for ClassName 关联通过 NoteEdge.source 指向 class 节点 | packages/serializer/src/converter/class |
| `packages/serializer/src/converter/class/namespace-converter.ts` | 新增 | NamespaceOpenBlock ↔ MermaidNode（type='class-namespace'，isSubgraph=true）产出型 + NamespaceCloseBlock 副作用型（栈管理）；复用 pushParent/popParent/currentParent | packages/serializer/src/converter/class |
| `packages/serializer/src/converter/class/style-converter.ts` | 新增 | ClassApplyBlock/StyleBlock/ClassDefBlock 3 种副作用型 Converter；ClassApply 累积到 node.data.classNames + metadata.classStyleClasses；Style 累积到 node.data.styles；ClassDef 累积到 metadata.classDefs | packages/serializer/src/converter/class |
| `packages/serializer/src/converter/class/direction-converter.ts` | 新增 | ClassDirectionBlock 副作用型 Converter；调 metadataCollector.setDirection，buildCanvas 阶段同步到顶层 canvas.direction（修复 direction 双写架构缺陷） | packages/serializer/src/converter/class |
| `packages/serializer/src/converter/class/title-converter.ts` | 新增 | ClassAccTitleBlock/ClassAccDescriptionBlock 2 种副作用型 Converter；调 metadataCollector.setAccTitle/setAccDescription | packages/serializer/src/converter/class |
| `packages/serializer/src/converter/class/click-converter.ts` | 新增 | ClickBlock 副作用型 Converter；累积到 metadata.classClickEvents（对齐 flowchart 决策15：仅 metadata 路径） | packages/serializer/src/converter/class |
| `packages/serializer/src/converter/class/registry.ts` | 新增 | ClassConverterRegistry 类：exhaustive switch dispatch + serialize 7 步扫描 + ClassConverterContext + ClassMetadataCollector 实现；requireConverter 函数重载 | packages/serializer/src/converter/class |
| `packages/serializer/src/converter/class/types.ts` | 新增 | ClassConverterContext（updateNode mutate 模式，验证后修订 [一-10]）/ ClassMetadataCollector / ClassDefInfo / ClassClickEvent 接口定义；**ClassNamespaceInfo/ClassNoteInfo 不在此文件定义**（统一在 types.ts，单一数据源，验证后修订 [一-3][一-4]）；复用泛型化 IModelBlockConverter/ISideEffectBlockConverter（从 converter/types.ts） | packages/serializer/src/converter/class |
| `packages/serializer/src/parser/class/class-member.ts` | 修改 | **新增 parseMember/serializeMember 函数签名（验证后修订 [完-3]）**：parseMember(memberText, memberKind) → NodeMember；serializeMember(member: NodeMember) → string。保留现有 ClassMember 类（渲染层仍用），新增独立函数供 ClassConverter 复用 | packages/serializer/src/parser/class |
| `packages/serializer/src/converter/index.ts` | 修改 | converterRegistry 新增 `['classDiagram', new ClassConverterRegistry()]`；convertToCanvas/convertFromCanvas 路由切换 | packages/serializer/src/converter |

**模块边界**：所有改动在 `packages/serializer/src` 内，不跨包。新增 class converter 为纯转换逻辑，不引用 React/DOM/server。MermaidEdgeData 字段重构影响 editor 包，需按 client-sync-standards.md 强制同步双端代码（模块4/模块5 执行）。

## 调用路径

### parse 方向（Block 流 → GraphCanvasState）

```
ClassRecognizedBlock[]（来自模块1）
  ↓ ClassConverterRegistry.parseBlocks(blocks, diagramType='classDiagram')
  ↓ 前置校验：diagramType === 'classDiagram'，否则 throw
  ↓ dispatchParse(block) exhaustive switch 12 case（验证后修订 [一-1] 计数对齐）：
    ├─ case 'class': classConverter.parseBlock → ctx.registerNode（class 节点，parentId=ctx.currentParent()）
    ├─ case 'relation': relationConverter.parseBlock → ctx.registerEdge（双端关系类型完整保留）
    ├─ case 'note': noteConverter.parseBlock → ctx.registerNode（note 节点）+ ctx.registerEdge（note-edge）
    ├─ case 'namespace-open': namespaceOpenConverter.parseBlock → ctx.registerNode（namespace 节点，isSubgraph=true）+ ctx.pushParent
    ├─ case 'namespace-close': namespaceCloseConverter.parseBlock → ctx.popParent（LIFO 校验，失配抛 NamespaceStackError）
    ├─ case 'class-apply': classApplyConverter.parseBlock → ctx.updateNode（追加 classNames）+ metadataCollector.addClassStyleClass
    ├─ case 'style': styleConverter.parseBlock → ctx.updateNode（追加 data.styles）
    ├─ case 'classDef': classDefConverter.parseBlock → metadataCollector.addClassDef
    ├─ case 'click': clickConverter.parseBlock → metadataCollector.addClickEvent
    ├─ case 'direction': directionConverter.parseBlock → metadataCollector.setDirection
    ├─ case 'accTitle': accTitleConverter.parseBlock → metadataCollector.setAccTitle
    └─ case 'accDescription': accDescriptionConverter.parseBlock → metadataCollector.setAccDescription
  ↓ buildCanvas() 组装 GraphCanvasState：
    ├─ nodes: ctx.getNodes()
    ├─ edges: ctx.getEdges()
    ├─ metadata: ctx.metadataCollector.build()（仅非空字段）
    ├─ direction: metadata.direction（同步到顶层，单一数据源：metadata 为权威，顶层为镜像）
    └─ diagramType: 'classDiagram'
  ↓ 返回 { canvas, errors }
```

**跨模块调用点**：
- converter/class/registry.ts → recognizer/types.ts（ClassRecognizedBlock 12 种类型，验证后修订 [一-1] 计数对齐）
- converter/class/registry.ts → converter/types.ts（复用 IModelBlockConverter/ISideEffectBlockConverter 接口）
- converter/class/registry.ts → parser/class/constants.ts（RELATION_TYPE/LINE_TYPE 数值常量）
- converter/index.ts → converter/class/index.ts（注册 classDiagram 路由）
- parse-dispatcher.ts → converter/index.ts（convertToCanvas 入口，路由切换）

### serialize 方向（GraphCanvasState → Block 流）

```
GraphCanvasState
  ↓ ClassConverterRegistry.serialize(canvas, diagramType='classDiagram')
  ↓ 前置校验：diagramType === 'classDiagram'，否则 throw
  ↓ 7 步扫描产出 Block[]：
    1. accTitle/accDescription：从 metadata 产出 ClassAccTitleBlock / ClassAccDescriptionBlock（若非空）
    2. direction：仅 namespace 内节点的 hasExplicitDir=true 才产出 DirectionBlock（对齐 flowchart）
    3. classDef：从 metadata.classDefs 产出 ClassDefBlock[]
    4. class-apply：从 metadata.classStyleClasses + node.data.classNames 产出 ClassApplyBlock[]
    5. style：从 node.data.styles 产出 StyleBlock[]
    6. click：从 metadata.classClickEvents 产出 ClickBlock[]
    7. DFS 扫描 nodes（按 parentId 嵌套）：
       ├─ namespace 节点 → namespaceOpenConverter.serializeBlock 产出 NamespaceOpenBlock + 递归子节点
       ├─ class 节点 → classConverter.serializeBlock 产出 ClassBlock（携带 members[]）
       ├─ note 节点 → noteConverter.serializeBlock 产出 NoteBlock
       └─ namespace 关闭 → 产出 NamespaceCloseBlock
    8. 扫描 edges：
       ├─ type='class-relation' → relationConverter.serializeBlock 产出 RelationBlock（双端关系类型完整还原）
       └─ type='note-edge' → 跳过（note 节点已产出 NoteBlock）
  ↓ 返回 ClassRecognizedBlock[]
  ↓ 传递给模块3（Assembler）
```

**serialize 关键不变量**：
- namespace 嵌套通过 parentId 递归扫描，产出 NamespaceOpenBlock/CloseBlock 配对
- LOLLIPOP 关系：edge.data.relationType1=4 或 relationType2=4 直接还原到 RelationBlock，不生成 interface 节点
- direction：顶层 direction 由 assembler 通过 header 处理，Converter 仅产出 namespace 内的 DirectionBlock
- note：从 note 节点 + note-edge 还原 NoteBlock，classId 从 note-edge.source 推断

## 接口签名

### MermaidEdgeData 字段重构（types.ts）

```typescript
// 删除字段（架构缺陷修复，对齐 institution.md 第1.10 条"禁止过渡期代码"）
- relationType?: ClassRelationType;       // 删除（与双端字段语义重叠）
- startRelationType?: ClassRelationType;  // 删除（被 relationType1 取代）
- endRelationType?: ClassRelationType;    // 删除（被 relationType2 取代）
- classCardinality?: ClassCardinality;    // 删除（被 cardinality1/cardinality2 取代）

// 新增字段（与 RelationBlock 字段一一对应，双向对称无信息丢失）
relationType1?: number | 'none';     // 起点关系类型（0=AGGREGATION,1=EXTENSION,2=COMPOSITION,3=DEPENDENCY,4=LOLLIPOP,'none'=无）
relationType2?: number | 'none';     // 终点关系类型（同上）
cardinality1?: string;               // 左基数（对应 RelationBlock.cardinality1）
cardinality2?: string;               // 右基数（对应 RelationBlock.cardinality2）

// 保留字段
lineType?: ClassLineType;             // 'line'|'dotted'（对应 RelationBlock.lineType 数值，Converter 做映射）
relationLabel?: string;               // 关系标签（对应 RelationBlock.label）
```

### 泛型化范式A 接口（converter/types.ts 修改，验证后修订 [一-5][一-6]）

**问题**：
1. 当前 `IModelBlockConverter<TBlock extends RecognizedBlock>` 约束 `ClassBlock` 不满足（`RecognizedBlock.type` 写死 `FlowchartBlockType`）
2. 当前 `context` 类型写死为 `ConverterContext`（flowchart 专用），class 的 `ClassConverterContext` 不兼容（ClassConverterContext 有 class 专用方法 addClassDef/addNamespace/addNote 等，不 extends ConverterContext）
3. 当前 `BlockConvertError.block: FlowchartRecognizedBlock` 写死类型，class 的 block 不兼容

**修复方案**：
1. 泛型化 `RecognizedBlock` 基接口（模块1 已修复，`RecognizedBlock<TBlockType extends string = FlowchartBlockType>`）
2. `IModelBlockConverter`/`ISideEffectBlockConverter` 的 `TBlock` 约束改为 `RecognizedBlock<string>`（兼容 flowchart/class）
3. 新增 `TContext` 类型参数，解耦 context 类型（flowchart 用 `ConverterContext`，class 用 `ClassConverterContext`）
4. `BlockConvertError.block` 类型改为 `RecognizedBlock<string>`

```typescript
// converter/types.ts 修改（验证后修订 [一-5][一-6]）

// 产出型 Converter：1:1 双向
// TBlock 约束改为 RecognizedBlock<string>（兼容 flowchart/class）
// 新增 TContext 类型参数，解耦 context 类型（flowchart 用 ConverterContext，class 用 ClassConverterContext）
export interface IModelBlockConverter<TBlock extends RecognizedBlock<string>, TModel, TContext> {
  parseBlock(block: TBlock, context: TContext): TModel | null;
  serializeBlock(model: TModel, context: TContext): TBlock | null;
}

// 副作用型 Converter：仅 parse 方向
export interface ISideEffectBlockConverter<TBlock extends RecognizedBlock<string>, TContext> {
  parseBlock(block: TBlock, context: TContext): void;
}

// BlockConvertError.block 类型改为 RecognizedBlock<string>（验证后修订 [一-6]）
export interface BlockConvertError {
  readonly block: RecognizedBlock<string>;
  readonly message: string;
}
```

**flowchart 影响**：flowchart 已实现的 8 个 converter 需更新 implements，添加 `TContext = ConverterContext` 类型参数。机械性修改，风险低，需回归测试。

**class 使用方式**：
- class 产出型 converter 用 `IModelBlockConverter<ClassBlock, MermaidNode, ClassConverterContext>`
- class 副作用型 converter 用 `ISideEffectBlockConverter<ClassApplyBlock, ClassConverterContext>`

### ClassConverterContext 接口（converter/class/types.ts）

```typescript
/**
 * class Converter 上下文，复用 flowchart ConverterContext 模式。
 * 提供 node/edge 注册、namespace 栈管理、metadata 收集、错误累积。
 *
 * 验证后修订 [一-10]：updateNode 签名对齐 flowchart ConverterContext.updateNode（mutate 模式）。
 * - flowchart ConverterContext.updateNode(nodeId, mutate: (node) => void): void（mutate 模式，直接修改 node）
 * - class ClassConverterContext.updateNode(nodeId, mutate: (node) => void): void（对齐 flowchart）
 * - 原 immutable 模式（updater: (node) => MermaidNode）已废弃，统一为 mutate 模式
 */
export interface ClassConverterContext {
  // 节点注册
  registerNode(node: MermaidNode): void;
  /** 更新已有节点（mutate 模式，对齐 flowchart ConverterContext.updateNode，验证后修订 [一-10]） */
  updateNode(nodeId: string, mutate: (node: MermaidNode) => void): void;
  getNodes(): readonly MermaidNode[];

  // 边注册
  registerEdge(edge: MermaidEdge): void;
  getEdges(): readonly MermaidEdge[];

  // namespace 栈管理（复用 flowchart pushParent/popParent/currentParent 模式）
  pushParent(namespaceId: string): void;
  popParent(): void;
  currentParent(): string | undefined;

  // metadata 收集器
  readonly metadataCollector: ClassMetadataCollector;

  // 错误收集（不中断后续 block 处理）
  addError(error: BlockConvertError): void;
}
```

### ClassMetadataCollector 接口（converter/class/types.ts）

```typescript
/**
 * class metadata 收集器，累积 class 专用 metadata 字段。
 * build() 仅包含非空字段（对齐 flowchart DefaultMetadataCollector.build）。
 */
export interface ClassMetadataCollector {
  // class 专用字段
  addClassDef(classDef: ClassDefInfo): void;
  addClickEvent(click: ClassClickEvent): void;
  addTooltip(nodeId: string, tooltip: string): void;
  addNamespace(namespace: ClassNamespaceInfo): void;
  addNote(note: ClassNoteInfo): void;
  addClassStyleClass(classId: string, className: string): void;

  // 通用字段
  setDirection(dir: FlowchartDirection): void;
  setAccTitle(title: string): void;
  setAccDescription(desc: string): void;

  // 序列化查询（serialize 方向使用）
  getClassDefs(): readonly ClassDefInfo[];
  getClickEvents(): readonly ClassClickEvent[];
  getTooltips(): Record<string, string>;
  getNamespaces(): readonly ClassNamespaceInfo[];
  getNotes(): readonly ClassNoteInfo[];
  getClassStyleClasses(): ReadonlyMap<string, readonly string[]>;
  getDirection(): FlowchartDirection | undefined;
  getAccTitle(): string | undefined;
  getAccDescription(): string | undefined;

  // 构建最终 metadata
  build(): GraphMetadata;
}

/** classDef 定义信息（对应 ClassDefBlock） */
export interface ClassDefInfo {
  readonly className: string;
  readonly styles: readonly string[];
  readonly textStyles: readonly string[];
}

/** click 事件信息（对应 ClickBlock，13 种 jison 变体合并） */
export interface ClassClickEvent {
  readonly classId: string;
  readonly functionName?: string;
  readonly functionArgs?: string;
  readonly link?: string;
  readonly linkTarget?: string;
  readonly tooltip?: string;
}

/** namespace 嵌套信息（对应 NamespaceOpenBlock，验证后修订 [一-3][技-1][完-2] 类型统一）。
 *  定义在 types.ts 作为单一数据源（GraphMetadata.namespaces 字段类型），
 *  删除 types.ts 旧 ClassNamespaceInfo { name, classIds }（字段不兼容）。 */
export interface ClassNamespaceInfo {
  readonly namespaceId: string;
  readonly label?: string;
  readonly parentId?: string;  // 父 namespace 的 id（嵌套关系）
}

/** note 信息（对应 NoteBlock，验证后修订 [一-4][技-1][完-2] 类型统一）。
 *  定义在 types.ts 作为单一数据源（GraphMetadata.classNotes 字段类型），
 *  删除 types.ts 旧 ClassNoteInfo { classId, position, label }（字段不兼容，position 字段废弃——class 不支持方位语法）。 */
export interface ClassNoteInfo {
  readonly text: string;
  readonly classId?: string;
}
```

### 子 Converter 类签名（12 个，验证后修订 [一-1] 计数对齐：12 种 BlockType 一一对应）

```typescript
// class-converter.ts
export class ClassConverter implements IModelBlockConverter<ClassBlock, MermaidNode, ClassConverterContext> {
  parseBlock(block: ClassBlock, ctx: ClassConverterContext): MermaidNode | null;
  // 拆分 classId 中的泛型 ~T~ → label + data.generics
  // 提取 stereotype → data.stereotype
  // annotations[] → data.annotations（验证后修订 [一-2]：对齐 ClassBoxFlowNode.data.annotations）
  // members[] → data.members（NodeMember[]，调 parseMember 函数解析 visibility/classifier/参数/返回类型，验证后修订 [完-3]）
  // cssClasses[] → data.classNames
  // parentId 由 ctx.currentParent() 决定
  serializeBlock(node: MermaidNode, ctx: ClassConverterContext): ClassBlock | null;
  // 从 node.data.label + data.generics 合成 classId（含 ~T~）
  // 从 data.stereotype 设 stereotype
  // 从 data.annotations 设 annotations[]（验证后修订 [一-2]）
  // 从 data.members 还原 members[]（memberText 由 serializeMember 函数生成，验证后修订 [完-3]）
  // 从 data.classNames 设 cssClasses
  // 非类节点返回 null
}

// relation-converter.ts
export class RelationConverter implements IModelBlockConverter<RelationBlock, MermaidEdge, ClassConverterContext> {
  parseBlock(block: RelationBlock, ctx: ClassConverterContext): MermaidEdge | null;
  // source/target 直接复用 block.sourceId/targetId（LOLLIPOP 不替换，保留原始 id）
  // relationType1/relationType2 直接复用 block 数值（无折叠，无信息丢失）
  // lineType: block.lineType (number) → ClassLineType ('line'|'dotted')，用 LINE_TYPE_MAP 映射
  // cardinality1/cardinality2 直接复用 block 字符串
  // label → relationLabel
  // edgeId 自动生成 `class-relation-${edgeIndex}`
  serializeBlock(edge: MermaidEdge, ctx: ClassConverterContext): RelationBlock | null;
  // 反向映射：lineType ('line'|'dotted') → number (0|1)
  // relationType1/relationType2/cardinality1/cardinality2/relationLabel 直接复用
  // sourceId/targetId 直接复用 edge.source/target
  // 非关系边返回 null
}

// note-converter.ts
export class NoteConverter implements IModelBlockConverter<NoteBlock, MermaidNode, ClassConverterContext> {
  parseBlock(block: NoteBlock, ctx: ClassConverterContext): MermaidNode | null;
  // 创建 note 节点（type='class-note', data.label=text）
  // 若 block.classId 存在，额外创建 note-edge（type='note-edge', source=classId, target=noteId）
  // metadataCollector.addNote({text, classId})
  serializeBlock(node: MermaidNode, ctx: ClassConverterContext): NoteBlock | null;
  // 从 note 节点 + 关联的 note-edge 还原 NoteBlock
  // text = node.data.label，classId 从 note-edge.source 推断
  // 非注解节点返回 null
}

// namespace-converter.ts
export class NamespaceOpenConverter implements IModelBlockConverter<NamespaceOpenBlock, MermaidNode, ClassConverterContext> {
  parseBlock(block: NamespaceOpenBlock, ctx: ClassConverterContext): MermaidNode | null;
  // 创建 namespace 节点（type='class-namespace', isSubgraph=true, shape='rect', data.label=block.label ?? block.namespaceId）
  // ctx.registerNode + ctx.pushParent(namespaceId)
  // metadataCollector.addNamespace({namespaceId, label, parentId: ctx.currentParent()})
  serializeBlock(node: MermaidNode, ctx: ClassConverterContext): NamespaceOpenBlock | null;
  // 从 namespace 节点还原 NamespaceOpenBlock
  // 非命名空间节点返回 null
}

export class NamespaceCloseConverter implements ISideEffectBlockConverter<NamespaceCloseBlock, ClassConverterContext> {
  parseBlock(block: NamespaceCloseBlock, ctx: ClassConverterContext): void;
  // ctx.popParent()（LIFO 校验，失配抛 NamespaceStackError）
}

// style-converter.ts
export class ClassApplyConverter implements ISideEffectBlockConverter<ClassApplyBlock, ClassConverterContext> {
  parseBlock(block: ClassApplyBlock, ctx: ClassConverterContext): void;
  // 对每个 classId 调 ctx.updateNode 追加 classNames 去重
  // metadataCollector.addClassStyleClass(classId, className)
}

export class StyleConverter implements ISideEffectBlockConverter<StyleBlock, ClassConverterContext> {
  parseBlock(block: StyleBlock, ctx: ClassConverterContext): void;
  // ctx.updateNode(block.classId, mutate 追加 data.styles)（验证后修订 [一-10]：mutate 模式）
  // 不构建 data.style（由 buildCanvas 阶段 mergeNodeStyles 统一构建，对齐 flowchart 决策17）
}

export class ClassDefConverter implements ISideEffectBlockConverter<ClassDefBlock, ClassConverterContext> {
  parseBlock(block: ClassDefBlock, ctx: ClassConverterContext): void;
  // metadataCollector.addClassDef({className, styles, textStyles})
}

// direction-converter.ts
export class DirectionConverter implements ISideEffectBlockConverter<ClassDirectionBlock, ClassConverterContext> {
  parseBlock(block: ClassDirectionBlock, ctx: ClassConverterContext): void;
  // ctx.metadataCollector.setDirection(block.dir)
}

// title-converter.ts
export class AccTitleConverter implements ISideEffectBlockConverter<ClassAccTitleBlock, ClassConverterContext> {
  parseBlock(block: ClassAccTitleBlock, ctx: ClassConverterContext): void;
  // ctx.metadataCollector.setAccTitle(block.accTitle)
}

export class AccDescriptionConverter implements ISideEffectBlockConverter<ClassAccDescriptionBlock, ClassConverterContext> {
  parseBlock(block: ClassAccDescriptionBlock, ctx: ClassConverterContext): void;
  // ctx.metadataCollector.setAccDescription(block.accDescription)
}

// click-converter.ts
export class ClickConverter implements ISideEffectBlockConverter<ClickBlock, ClassConverterContext> {
  parseBlock(block: ClickBlock, ctx: ClassConverterContext): void;
  // metadataCollector.addClickEvent({classId, functionName, functionArgs, link, linkTarget, tooltip})
  // 仅 metadata 路径，不 updateNode（对齐 flowchart 决策15）
}
```

### ClassConverterRegistry 类签名（converter/class/registry.ts）

```typescript
/**
 * class Converter 注册表，复用 flowchart FlowchartConverterRegistry 模式。
 * - dispatchParse: exhaustive switch + never check 编译期保证完整覆盖
 * - serialize: 7 步扫描产出 Block[]
 * - requireConverter: 函数重载按字面量返回精确 Converter 类型
 */
export class ClassConverterRegistry {
  private readonly entries: Map<ClassBlockType, BlockConverterEntry>;

  constructor() {
    // 实例化 12 个无状态 Converter 单例（验证后修订 [一-1] 计数对齐）
    // 注册 12 种 BlockConverterEntry
  }

  parseBlocks(blocks: readonly ClassRecognizedBlock[], diagramType: string): BlockConvertResult<GraphCanvasState>;
  serialize(canvas: GraphCanvasState, diagramType: string): ClassRecognizedBlock[];

  private dispatchParse(block: ClassRecognizedBlock, ctx: ClassConverterContext): void;
  // exhaustive switch 12 case + never check（验证后修订 [一-1] 计数对齐）

  private requireConverter<T extends ClassBlockType>(type: T): ...;  // 函数重载

  private buildCanvas(ctx: ClassConverterContext): GraphCanvasState;
  // nodes/edges/metadata 组装，direction 从 metadata 同步到顶层（单一数据源修复）
}

export interface BlockConvertResult<TCanvas> {
  readonly canvas: TCanvas;
  readonly errors: readonly BlockConvertError[];
}
```

### 映射表常量（converter/class/relation-converter.ts）

```typescript
import { RELATION_TYPE, LINE_TYPE } from '../../parser/class/constants.js';

/** LINE_TYPE 数值 → ClassLineType 字符串（MermaidEdgeData.lineType 用字符串） */
export const LINE_TYPE_MAP: ReadonlyMap<number, ClassLineType> = new Map([
  [LINE_TYPE.LINE, 'line'],           // 0 → 'line'
  [LINE_TYPE.DOTTED_LINE, 'dotted'],  // 1 → 'dotted'
]);

/** ClassLineType 字符串 → LINE_TYPE 数值（serialize 方向反向映射） */
export const LINE_TYPE_REVERSE_MAP: ReadonlyMap<ClassLineType, number> = new Map([
  ['line', LINE_TYPE.LINE],
  ['dotted', LINE_TYPE.DOTTED_LINE],
]);

// 注：relationType1/relationType2 在 MermaidEdgeData 中用数值型（与 Block 对齐），无需字符串映射
// 渲染层（模块4）按数值查 marker，需新增 RELATION_TYPE_TO_MARKER 映射（模块4职责）
```

### class-member.ts 复用接口（验证后修订 [完-3]）

```typescript
// parser/class/class-member.ts 新增独立函数（保留现有 ClassMember 类供渲染层使用）

/**
 * 解析成员字符串为 NodeMember（ClassConverter.parseBlock 调用）。
 *
 * 复用现有 ClassMember 类的 parseMember 逻辑，但产出 NodeMember 数据结构（而非 ClassMember 实例），
 * 避免 Converter 层依赖 ClassMember 类实例（解耦解析逻辑与数据结构）。
 *
 * @param memberText 原始成员文本（如 '+publicAttr: Type' / '-privateMethod(): ReturnType'）
 * @param memberKind 成员类型（'annotation' | 'method' | 'attribute'，由 ClassMemberBlock.memberKind 传入）
 * @returns NodeMember 数据结构（含 name/visibility/memberType/parameters/returnType/classifier）
 */
export function parseMember(
  memberText: string,
  memberKind: 'annotation' | 'method' | 'attribute',
): NodeMember;

/**
 * 序列化 NodeMember 为成员字符串（ClassConverter.serializeBlock 调用）。
 *
 * 反向操作：从 NodeMember 还原成员字符串，用于 serialize 方向产出 ClassBlock.members[].memberText。
 *
 * @param member NodeMember 数据结构
 * @returns 成员字符串（如 '+publicAttr: Type' / '-privateMethod(): ReturnType'）
 */
export function serializeMember(member: NodeMember): string;
```

**NodeMember 类型**：复用 `packages/serializer/src/parser/class/types.ts` 中已有的 NodeMember 接口（若不存在则新增），含字段：
- `name: string` — 成员名称
- `visibility: Visibility` — 可见性符号（+/-/#/~/''）
- `memberType: 'method' | 'attribute'` — 成员类型
- `parameters?: string` — 方法参数（仅 method）
- `returnType?: string` — 返回类型（仅 method）
- `classifier?: string` — 分类符（'*' static / '$' abstract）

## 用户交互设计

本模块为序列化层内部组件，无直接用户交互。用户交互体现在：
- **代码编辑器输入**：用户在代码编辑器输入 classDiagram 代码 → recognize → parseBlocks → 产出 GraphCanvasState → 触发画布重渲染
- **画布编辑触发序列化**：用户在画布编辑节点/边 → applyCanvasChange → serialize → 产出 Block[] → Assembler 拼装代码 → 更新代码编辑器
- **错误提示**：BlockConvertError 通过 ErrorCollector 累积，不中断后续 block 处理；严重错误（如 namespace 栈失配）转 BlockConvertError 后继续

## 数据流转设计

### parse 方向（Block → GraphCanvasState）

```
1. ClassRecognizedBlock[]（12 种 BlockType，模块1产出，验证后修订 [一-1] 计数对齐）
   ↓ ClassConverterRegistry.parseBlocks
2. dispatchParse 逐 block 分发
   ├─ 产出型 Converter → ctx.registerNode/registerEdge
   ├─ 副作用型 Converter → ctx.updateNode/metadataCollector.addXxx
   └─ namespace-close → ctx.popParent（LIFO 校验）
3. buildCanvas 组装 GraphCanvasState
   ├─ nodes: ctx.getNodes()（含 namespace/class/note 三种类型，parentId 表达嵌套）
   ├─ edges: ctx.getEdges()（含 class-relation/note-edge 两种类型）
   ├─ metadata: metadataCollector.build()（classDefs/clickEvents/namespaces/notes/classStyleClasses/tooltips/direction/accTitle/accDescription）
   ├─ direction: metadata.direction（同步到顶层，单一数据源：metadata 为权威）
   └─ diagramType: 'classDiagram'
4. 返回 { canvas, errors }
   ↓ 传递给 GraphCanvas（模块4渲染）
```

### serialize 方向（GraphCanvasState → Block）

```
1. GraphCanvasState（nodes/edges/metadata/direction）
   ↓ ClassConverterRegistry.serialize
2. 7 步扫描产出 Block[]
   ├─ 步骤1-6：从 metadata 产出全局指令 Block（accTitle/accDescription/direction/classDef/class-apply/style/click）
   ├─ 步骤7：DFS 扫描 nodes（按 parentId 嵌套）
   │  ├─ namespace 节点 → NamespaceOpenBlock + 递归子节点 + NamespaceCloseBlock
   │  ├─ class 节点 → ClassBlock（携带 members[]/stereotype/generics）
   │  └─ note 节点 → NoteBlock（携带 text/classId）
   └─ 步骤8：扫描 edges（type='class-relation'）→ RelationBlock（双端关系类型完整还原）
3. 返回 ClassRecognizedBlock[]
   ↓ 传递给模块3（Assembler 栈式拼装代码）
```

### 关键不变量

1. **双向对称**：parse 方向从 Block 提取的字段与 serialize 方向还原到 Block 的字段一一对应，无信息丢失
2. **LOLLIPOP 不替换 source/target**：Block.sourceId/targetId 直接复用为 edge.source/target，relationType1/relationType2=4 表达 lollipop 端，渲染层用 marker 表达
3. **direction 单一数据源**：parse 时只写 metadata.direction，buildCanvas 同步到顶层；serialize 时从顶层读取，Converter 不产出顶层 DirectionBlock（由 assembler 处理 header）
4. **namespace LIFO**：NamespaceOpenBlock/CloseBlock 必须配对，popParent 失配抛 NamespaceStackError
5. **lineType 双向映射**：Block.lineType (number) ↔ MermaidEdgeData.lineType (ClassLineType 字符串)，通过 LINE_TYPE_MAP/LINE_TYPE_REVERSE_MAP
6. **relationType1/relationType2 数值型**：MermaidEdgeData 与 Block 同为 `number | 'none'`，无字符串折叠，无信息丢失
7. **member 顺序**：ClassBlock.members[] 顺序与源码一致（模块1已保证），serialize 时直接复用顺序

## L2 子功能划分

| L2 子功能 | 职责 | 文件 | 优先级 |
|----------|------|------|--------|
| L2-1 | MermaidEdgeData 字段重构（删除旧字段+新增双端字段） | types.ts（修改） | P0 |
| L2-2 | ClassConverterContext + ClassMetadataCollector 接口定义 | converter/class/types.ts（新增） | P0 |
| L2-3 | ClassConverter（class 节点双向转换，含泛型/stereotype/members 拆分） | converter/class/class-converter.ts（新增） | P0 |
| L2-4 | RelationConverter（关系边双向转换，LOLLIPOP 保留原始 source/target） | converter/class/relation-converter.ts（新增） | P0 |
| L2-5 | NoteConverter（note 节点 + note-edge 双向转换） | converter/class/note-converter.ts（新增） | P0 |
| L2-6 | NamespaceConverter（namespace 节点 + 栈管理） | converter/class/namespace-converter.ts（新增） | P0 |
| L2-7 | StyleConverter（class-apply/style/classDef 3 种副作用型） | converter/class/style-converter.ts（新增） | P0 |
| L2-8 | DirectionConverter + TitleConverter + ClickConverter（5 种全局指令副作用型） | converter/class/direction-converter.ts + title-converter.ts + click-converter.ts（新增） | P0 |
| L2-9 | ClassConverterRegistry（dispatch + serialize 7 步扫描 + buildCanvas） | converter/class/registry.ts（新增） | P0 |
| L2-10 | 注册入口 + 路由切换 | converter/class/index.ts（新增）+ converter/index.ts（修改） | P0 |
| L2-11 | 双端代码同步（MermaidEdgeData 字段变更同步到 web-editor/vscode-extension/property-panel/editor 渲染层） | web-editor/src/ + vscode-extension/webview/src/ + editor/src/components/property-panel.tsx + editor/src/nodes/class/ + editor/src/edges/class/（修改） | P1（模块4/模块5 执行） |

## 验证清单

实现完成后需验证：
- [ ] `pnpm --filter @mermaid2aichat/serializer typecheck` 通过
- [ ] `pnpm --filter @mermaid2aichat/serializer test` 通过（含 class-converter 单元测试）
- [ ] grep `relationType1|relationType2|cardinality1|cardinality2` 在 types.ts 中存在
- [ ] grep `relationType|startRelationType|endRelationType|classCardinality` 在 types.ts 中已删除（无残留）
- [ ] ClassConverterRegistry.dispatchParse 12 个 case 覆盖完整（exhaustive switch + never check，验证后修订 [一-1] 计数对齐）
- [ ] ClassConverterRegistry.serialize 7 步扫描产出 Block[]
- [ ] LOLLIPOP 关系 parse 时不生成 interface 节点（grep `addInterface` 在 converter/class/ 无命中）
- [ ] LOLLIPOP 关系 serialize 时 relationType1=4 或 relationType2=4 完整还原
- [ ] namespace 嵌套通过 parentId 表达（class 节点 parentId 指向 namespace 节点）
- [ ] namespace LIFO 校验（NamespaceCloseConverter.parseBlock popParent 失配抛 NamespaceStackError）
- [ ] direction 单一数据源（parse 只写 metadata.direction，buildCanvas 同步到顶层）
- [ ] lineType 双向映射正确（LINE=0↔'line', DOTTED_LINE=1↔'dotted'）
- [ ] member 顺序与源码一致
- [ ] 双端代码同步（按 client-sync-standards.md 强制同步检查清单执行，模块4/模块5 完成后验证）

## 评审记录

- **评审时间**: 2026-07-03 08:02
- **评审结论**: 用户已通过 AskUserQuestion 确认方案B + 删除旧字段+新增双端字段
- **推荐方案**: 方案B（套用模式 + class 专用优化）
- **修订历史**:
  - 2026-07-03 09:30 验证后修订（多项）：
    - [一-5][一-6] 泛型化范式A 接口：`IModelBlockConverter<TBlock extends RecognizedBlock<string>, TModel, TContext>` 新增 TContext 类型参数解耦 context 类型；`ISideEffectBlockConverter<TBlock extends RecognizedBlock<string>, TContext>` 同步；`BlockConvertError.block` 类型改为 `RecognizedBlock<string>`（与模块1 RecognizedBlock 基接口泛型化协同）
    - [一-10] ClassConverterContext.updateNode 签名对齐 flowchart ConverterContext.updateNode（mutate 模式 `(node) => void`，废弃原 immutable 模式 `(node) => MermaidNode`）
    - [一-3][一-4][技-1][完-2] ClassNamespaceInfo/ClassNoteInfo 类型统一：types.ts 删除旧 ClassNamespaceInfo{name,classIds}/ClassNoteInfo{classId,position,label}/ClassCardinality/ClassRelationType，新增统一 ClassNamespaceInfo{namespaceId,label?,parentId?}/ClassNoteInfo{text,classId?} 作为 GraphMetadata 字段类型（单一数据源，不在 converter/class/types.ts 重复定义）
    - [完-3] class-member.ts 新增 parseMember/serializeMember 独立函数签名（保留现有 ClassMember 类供渲染层使用），供 ClassConverter 复用解耦解析逻辑与数据结构
    - [完-2] 文件清单新增 types.ts + converter/types.ts + class-member.ts 修改条目（原文件清单遗漏）
    - 所有 12 个子 Converter 类签名更新（添加 TContext=ClassConverterContext 类型参数，验证后修订 [一-1] 计数对齐）：ClassConverter/RelationConverter/NoteConverter/NamespaceOpenConverter/NamespaceCloseConverter/ClassApplyConverter/StyleConverter/ClassDefConverter/DirectionConverter/AccTitleConverter/AccDescriptionConverter/ClickConverter（12 个，与 12 种 BlockType 一一对应）
    - ClassConverter 添加 annotations[] 处理（parseBlock/serializeBlock 双向，对齐 ClassBoxFlowNode.data.annotations，与模块1 [一-2] 修复协同）
  - 2026-07-04 L2-2 实现期设计偏差修订（ClassDefInfo/ClassClickEvent 类型位置）：
    - 原设计：ClassDefInfo/ClassClickEvent 定义在 converter/class/types.ts
    - 修订后：移至 types.ts（单一数据源），converter/class/types.ts 仅 import 引用
    - 原因：ClassDefInfo/ClassClickEvent 是 GraphMetadata 字段类型（数据模型），按 ClassNamespaceInfo/ClassNoteInfo 同一原则（单一数据源），统一定义在 types.ts；若留在 converter/class/types.ts 会导致 types.ts ↔ converter/class/types.ts 循环依赖（types.ts 定义 GraphMetadata 需引用 ClassDefInfo，converter/class/types.ts 需引用 GraphMetadata）
    - 关联修订：GraphMetadata.classDefs 字段类型从 StateClassDefInfo[] 改为 ClassDefInfo[]（原字段为 dead code，class 解析器实际使用 classStyleClasses: StyleClass[]，StateClassDefInfo[] 仅 QuadrantCanvasState/XYChartCanvasState 各自独立字段使用，非 GraphMetadata）；新增 GraphMetadata.classClickEvents/classTooltips 字段
    - 设计偏差修订记录：addClassStyleClass/getClassStyleClasses 已从 ClassMetadataCollector 移除（apply 映射只在 node.data.classNames，单一数据源，serialize 方向扫描 node.data.classNames 产出 ClassApplyBlock）
  - 2026-07-04 L2-10 实现期设计偏差修订（ConverterRegistry 接口泛型化 + class/index.ts 职责对齐）：
    - 原设计：ConverterRegistry 接口签名绑定 `FlowchartRecognizedBlock[]`；class/index.ts 描述为"ClassConverterRegistry 注册入口，声明 12 种 BlockConverterEntry，实例化 12 个 Converter 单例，parseBlocks/serialize 主入口"
    - 修订后：
      - ConverterRegistry 接口泛型化为 `RecognizedBlock<string>[]`（基类型，协变兼容 FlowchartRecognizedBlock[]/ClassRecognizedBlock[]）；FlowchartConverterRegistry 与 ClassConverterRegistry 均 implements 此接口（method 语法 bivariant 兼容窄类型参数）
      - RoutingConverterRegistry 在 switch 分支内通过 `as` 收窄到具体窄类型（路由层安全转换，调用方按 diagramType 传入对应窄类型）
      - class/index.ts 职责对齐 flowchart/index.ts：仅实例化 12 个 Converter 单例 + 导出 classConverterEntries，不 re-export ClassConverterRegistry（避免运行时循环依赖）；ClassConverterRegistry 仍由 class/registry.ts 导出，外部直接 import
      - ClassConverterRegistry 构造函数改为消费 classConverterEntries（移除内联实例化，对齐 FlowchartConverterRegistry 模式）
      - assembler/index.ts serialize 返回值添加 `as readonly FlowchartRecognizedBlock[]` 类型断言（适配接口泛型化）
    - 原因：
      - 接口绑定具体窄类型（FlowchartRecognizedBlock[]）导致 ClassConverterRegistry 无法 implements（签名不匹配）；泛型化为基类型后协变兼容，双端统一
      - class/index.ts 若 re-export ClassConverterRegistry 会产生运行时循环依赖（class/registry.ts ↔ class/index.ts）；对齐 flowchart 模式（index.ts 仅导出 entries）可避免
      - ClassConverterRegistry 内联实例化违反 flowchart 已建立的模式（entries 在 index.ts 实例化，registry.ts 消费）
    - 关联影响：parse-dispatcher.ts classDiagram 路径切换与 assembler/index.ts classDiagram 路由仍按原计划在模块1 L2-6（模块3完成后执行）和模块3 L2-5 执行，L2-10 仅完成 converter 层路由基础设施
