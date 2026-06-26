# M4 er 模块 设计文档

> **类型引用说明**: 本模块所有核心类型（ERCardinality / ERIdentification / ERAttributeKey / NodeAttribute / MermaidNodeData / MermaidEdgeData / GraphMetadata 等）统一从 `packages/serializer/src/types.ts`（M0 定义）引用，**不重新定义**。本模块仅保留 er 专用的 AST 层类型（ERAST / EntityNode / Attribute / Relationship / RelSpec / EntityClass / ErSubGraph）和编辑器组件 Props。

## 状态
[未执行]

## 背景

M4 是全量重构的第四个图表类型模块。erDiagram 是实体关系图，包含：
- 实体定义（entity + attributes：type/name/keys/comment）
- 属性键类型（PK 主键、FK 外键、UK 唯一键）
- 5 种基数（ZERO_OR_ONE `|o`、ZERO_OR_MORE `o{`、ONE_OR_MORE `|{`、ONLY_ONE `||`、MD_PARENT `}o`）
- 2 种关系类型（IDENTIFYING `--` 实线、NON_IDENTIFYING `..` 虚线）
- 关系角色标签（`: places`）
- subgraph 分组
- classDef 样式系统
- direction 方向
- accTitle/accDescr

当前项目问题：
1. 基数仅 4 种，缺 MD_PARENT
2. 缺 2 种关系类型（IDENTIFYING/NON_IDENTIFYING）
3. 缺 subgraph 分组
4. 缺 classDef 样式系统
5. 缺 direction 方向
6. 缺 accTitle/accDescr
7. 属性键类型简化

## L1 设计分析

### 核心设计目标

1. **标准形式识别** — 使用官方 erDiagram.jison 解析，覆盖全部语法
2. **标准形式渲染** — ER 图专用渲染（实体盒 + 属性列表 + 关系箭头 + 基数标记）
3. **完整编辑功能** — 实体/属性/键/关系/基数/subgraph/classDef/direction 全部可编辑
4. **Round-trip 等价** — 代码→画布→代码 语义等价

### 设计决策

#### 决策1：jison 解析器集成方式 = 方案B 移植官方 ErDB

- **决策**：复制官方 `erDb.ts` 到本项目，适配为 TypeScript 严格模式
- **依据**：与 M1/M2/M3 决策1 一致
- **实现要点**：
  - 移除 getConfig 依赖
  - 保留 Cardinality/Identification 常量
  - 保留 addEntity/addAttributes/addRelationship/setDirection/addCssStyles/addClass/setClass/addSubGraph 逻辑
  - 适配为 TypeScript 严格模式

#### 决策2：ER 图渲染方式 = 方案A React Flow + 自定义 ErBox 节点

- **决策**：ER 图使用 React Flow 渲染，自定义 ErBox 节点组件
- **依据**：与 M3 class 一致（图结构 + React Flow）
- **实现要点**：
  - ErBox 节点：标题栏（实体名）+ 属性列表（type + name + key 标记 + comment）
  - 关系边：5 种基数标记 + 2 种线型 + 角色标签
  - subgraph：使用 React Flow Parent Node（与 M1 subgraph 一致）
  - 布局：dagre

#### 决策3：编辑 UI = 方案B 完整编辑面板

- **决策**：PropertyPanel 提供完整编辑 UI
- **依据**：与 M1/M2/M3 决策一致
- **实现要点**：
  - 实体编辑：name/alias
  - 属性编辑：add/edit/delete，type/name/keys(PK/FK/UK)/comment
  - 关系编辑：entityA/entityB/cardA/cardB/relType/roleA
  - subgraph 编辑
  - classDef 编辑

## 文件清单

### 新增文件

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/parser/er/er-db.ts` | 新增 | ErDB 等价实现 | serializer |
| `packages/serializer/src/parser/er/er-parser.ts` | 新增 | er 解析器入口 | serializer |
| `packages/serializer/src/parser/er/types.ts` | 新增 | EntityNode/Attribute/Relationship/RelSpec/EntityClass/ErSubGraph 类型 | serializer |
| `packages/serializer/src/parser/er/constants.ts` | 新增 | Cardinality/Identification 常量 | serializer |
| `packages/serializer/src/ast/er-ast.ts` | 新增 | ERAST 类型定义 | serializer |
| `packages/serializer/src/serializer/er/er-serializer.ts` | 新增 | er 序列化器 | serializer |
| `packages/serializer/src/serializer/er/entity-serializer.ts` | 新增 | 实体序列化（entity + attributes） | serializer |
| `packages/serializer/src/serializer/er/relationship-serializer.ts` | 新增 | 关系序列化（基数 + 线型 + 角色） | serializer |
| `packages/serializer/src/serializer/er/index.ts` | 新增 | er 序列化器入口 | serializer |
| `packages/serializer/test/fixtures/er/` | 新增目录 | 官方 er 示例测试数据 | serializer |
| `packages/serializer/test/er-parser.test.ts` | 新增 | er 解析器行为验证测试 | serializer |
| `packages/serializer/test/er-serializer.test.ts` | 新增 | er 序列化器行为验证测试 | serializer |
| `packages/serializer/test/er-round-trip.test.ts` | 新增 | er round-trip 等价测试 | serializer |
| `packages/editor/src/nodes/er/` | 新增目录 | er 节点组件目录 | editor |
| `packages/editor/src/nodes/er/er-box.tsx` | 新增 | ErBox 节点组件 | editor |
| `packages/editor/src/nodes/er/index.ts` | 新增 | er 节点注册表 | editor |
| `packages/editor/src/edges/er/` | 新增目录 | er 边组件目录 | editor |
| `packages/editor/src/edges/er/er-edge.tsx` | 新增 | er 关系边组件（5 种基数 + 2 种线型） | editor |
| `packages/editor/src/edges/er/index.ts` | 新增 | er 边注册表 | editor |
| `packages/editor/src/components/er/` | 新增目录 | er 专用 UI 组件目录 | editor |
| `packages/editor/src/components/er/entity-editor.tsx` | 新增 | 实体编辑面板 | editor |
| `packages/editor/src/components/er/attribute-editor.tsx` | 新增 | 属性编辑面板 | editor |
| `packages/editor/src/components/er/relationship-editor.tsx` | 新增 | 关系编辑面板 | editor |
| `packages/editor/src/components/er/index.ts` | 新增 | er UI 组件注册表 | editor |

### 修改文件

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/types.ts` | 修改 | M0 已统一定义 ERCardinality（5 种）/ ERIdentification / ERAttributeKey / NodeAttribute / MermaidNodeData / MermaidEdgeData / GraphMetadata。er 模块不修改此文件，仅 import 引用 | serializer |
| `packages/serializer/src/index.ts` | 修改 | 导出 er 解析器/序列化器入口 | serializer |
| `packages/editor/src/nodes/index.ts` | 修改 | 注册 er 节点组件 | editor |
| `packages/editor/src/edges/index.ts` | 修改 | 注册 er 边组件 | editor |
| `packages/editor/src/components/property-panel.tsx` | 修改 | 集成 er 专用编辑面板 | editor |

### 删除文件

| 文件路径 | 操作 | 原因 |
|---------|------|------|
| `packages/editor/src/nodes/er-nodes.tsx` | 删除 | 旧实现，被 er/ 替换 |
| `packages/editor/src/edges/er-edge.tsx` | 删除 | 旧实现，被 er/er-edge.tsx 替换 |

## 调用路径

### 解析流程（代码 → 画布）

```
用户输入 Mermaid 代码
    ↓ parseMermaid(code)
er-parser.ts parseER(source)
    ↓ 调用
jison 生成的 er-parser.js parser.parse(source)
    ↓ jison 调用 yy.addEntity/yy.addAttributes/yy.addRelationship/yy.setDirection/yy.addCssStyles/yy.addClass/yy.setClass/yy.addSubGraph
ErDB
    ↓ 收集 entities/relationships/classes/subGraphs
ErDB.getData()
    ↓ 转换为
ERAST { entities, relationships, classes, subGraphs, direction, accTitle, accDescr }
    ↓ er-parser.ts 映射逻辑
CanvasState (GraphCanvasState with diagramType='erDiagram')
    - nodes: MermaidNode[]（实体，含 attributes）
    - edges: MermaidEdge[]（关系，含 cardinality/relationType/role）
    - metadata.subgraphs: ErSubGraphInfo[]
    - metadata.classes: EntityClass[]
    - metadata.direction
```

### 序列化流程（画布 → 代码）

```
CanvasState (GraphCanvasState with diagramType='erDiagram')
    ↓ serializeMermaid(canvas)
er-serializer.ts serializeER(canvas)
    ↓ 分发到
1. direction-serializer: "erDiagram\n" + "direction LR\n"
2. relationship-serializer: "CUSTOMER ||--o{ ORDER : places\n"（先关系后实体定义）
3. entity-serializer: "CUSTOMER {\n  string id PK\n  string name\n}\n"
4. style-serializer: "classDef red fill:#f00\n"
    ↓ 合并
Mermaid 代码字符串
```

## 接口签名

### er-parser.ts

```typescript
export interface ERParseResult {
  success: boolean;
  canvas: CanvasState;
  errors: ParseError[];
}

export function parseER(source: string): ERParseResult;
```

### er-db.ts

```typescript
export class ErDB {
  addEntity(name: string, alias?: string): EntityNode;
  addAttributes(entityName: string, attribs: Attribute[]): void;
  addRelationship(entA: string, rolA: string, entB: string, rSpec: RelSpec): void;
  setDirection(dir: string): void;
  addCssStyles(entityName: string, styles: string[]): void;
  addClass(className: string, styles: string[]): void;
  setClass(entityName: string, className: string): void;
  addSubGraph(id: string, list: string[], title: string): string;
  getData(): ERAST;
}

export interface ERAST {
  entities: Map<string, EntityNode>;
  relationships: Relationship[];
  classes: Map<string, EntityClass>;
  subGraphs: ErSubGraph[];
  direction: string;
  accTitle: string | undefined;
  accDescr: string | undefined;
}
```

### types-v2.ts 扩展

> **注意**: ERCardinality / ERIdentification / ERAttributeKey / NodeAttribute / MermaidNodeData / MermaidEdgeData / GraphMetadata 已在 M0 `packages/serializer/src/types.ts` 中统一定义，本模块**不重新定义**，仅通过 import 引用。er 专用字段（如 alias / erRole / direction 等）通过 MermaidNodeData / MermaidEdgeData / GraphMetadata 的 `[key: string]: unknown` 索引签名承载，运行时由 er 解析器/序列化器按约定读写。

```typescript
/**
 * er 专用类型 — 仅定义 AST 层和 er 专用结构
 * 核心类型（ERCardinality / ERIdentification / ERAttributeKey / NodeAttribute / MermaidNodeData / MermaidEdgeData / GraphMetadata）从 M0 types.ts 引用
 */
import type {
  ERCardinality,
  ERIdentification,
  ERAttributeKey,
  NodeAttribute,
  MermaidNodeData,
  MermaidEdgeData,
  GraphMetadata,
} from './types.js';

// === er 专用 AST 层类型（解析器内部使用，不污染 CanvasState 层）===

/** er 解析后的 AST（ErDB.getData() 返回结构）*/
export interface ERAST {
  entities: Map<string, EntityNode>;
  relationships: Relationship[];
  classes: Map<string, EntityClass>;
  subGraphs: ErSubGraph[];
  direction: string;
  accTitle: string | undefined;
  accDescr: string | undefined;
}

// === er 专用元数据扩展（写入 GraphMetadata 的扩展字段）===
// 注意：以下字段不重新定义 GraphMetadata，而是通过 GraphMetadata 的 [key: string]: unknown 索引签名承载
// er 解析器/序列化器按以下约定读写 GraphMetadata 的扩展字段：
//   - erSubgraphs?: ErSubGraphInfo[]       // er 专用 subgraph
//   - erClasses?: EntityClassInfo[]        // er 专用 classDef
//   - direction?: string                   // er 专用方向
//   - accTitle?: string                    // M0 已定义
//   - accDescr?: string                    // M0 已定义

/** ER subgraph 信息 — er 专用（M0 未定义）*/
export interface ErSubGraphInfo {
  id: string;
  title: string;
  nodes: string[];
  classes: string[];
  dir?: string;
}

/** ER 类信息 — er 专用（classDef 样式类，M0 未定义）*/
export interface EntityClassInfo {
  id: string;
  styles: string[];
  textStyles: string[];
}

// === MermaidNodeData / MermaidEdgeData 扩展字段约定 ===
// er 在 MermaidNodeData 上使用的扩展字段（通过 [key: string]: unknown 承载）：
//   - attributes?: NodeAttribute[]         // M0 已定义
//   - alias?: string                       // er 专用（实体别名）
//
// er 在 MermaidEdgeData 上使用的扩展字段（通过 [key: string]: unknown 承载）：
//   - cardinality?: { from: ERCardinality; to: ERCardinality }  // M0 已定义
//   - erIdentification?: ERIdentification  // M0 已定义
//   - erRole?: string                      // M0 已定义
```

### er-box.tsx

```typescript
export interface ErBoxProps {
  entityName: string;
  alias?: string;
  attributes: NodeAttribute[];
  selected: boolean;
}

export const ErBoxComponent: React.FC<NodeProps<ErFlowNode>>;
```

### er-edge.tsx

```typescript
export const ErEdgeComponent: React.FC<EdgeProps<ErFlowEdge>>;

/** 根据基数获取箭头 marker */
export function getErEdgeMarkers(
  cardFrom: ERCardinality,
  cardTo: ERCardinality,
  relType: ERRelationType
): { markerStart?: EdgeMarker; markerEnd?: EdgeMarker };
```

## 测试策略

### 测试数据来源
- 官方示例：`mermaid-develop/packages/examples/src/examples/er.ts`（2 个示例）
  1. Basic ER Schema（4 实体，3 关系，含属性）
  2. Streaming Service with Keys and Comments（6 实体，5 关系，含 PK/FK/UK/comment）

### 测试用例

#### er-parser.test.ts（行为验证）

```typescript
describe('ERParser 行为验证', () => {
  describe('官方示例对照', () => {
    it('应正确解析 Basic ER Schema 示例', () => {});
    it('应正确解析 Streaming Service 示例', () => {});
  });

  describe('基数类型', () => {
    it.each([
      ['zero-or-one', '|o', 'ZERO_OR_ONE'],
      ['zero-or-more', 'o{', 'ZERO_OR_MORE'],
      ['one-or-more', '|{', 'ONE_OR_MORE'],
      ['only-one', '||', 'ONLY_ONE'],
      ['md-parent', '}o', 'MD_PARENT'],
    ])('应解析基数 %s (%s)', (type, syntax, constant) => {});
  });

  describe('关系类型', () => {
    it('应解析 identifying 关系 (实线 --)', () => {});
    it('应解析 non-identifying 关系 (虚线 ..)', () => {});
  });

  describe('属性', () => {
    it('应解析属性 type name', () => {});
    it('应解析属性 PK/FK/UK 键', () => {});
    it('应解析属性 comment', () => {});
  });

  describe('关系角色', () => {
    it('应解析关系角色 : places', () => {});
    it('应解析带引号的角色 : "subscribed via"', () => {});
  });

  describe('边界场景', () => {
    it('应处理空代码', () => {});
    it('应处理非法语法', () => {});
  });
});
```

## 评审记录

### v1 评审
待用户评审后填充

### v2 修订（类型系统统一）

- **修订时间**: 2026-06-21
- **修订原因**: M0 已在 `packages/serializer/src/types.ts` 统一定义所有核心类型，M4 需移除类型重定义，改为 import 引用，避免破坏单一数据源原则
- **修订内容**:
  1. 移除 `ERCardinality`（5 种）的重定义 — 改为从 `types.ts` import
  2. 移除 `ERRelationType` 的重定义 — M0 命名为 `ERIdentification`（identifying/non-identifying），改为从 `types.ts` import
  3. 移除 `ERAttributeKey` 的重定义 — 改为从 `types.ts` import
  4. 移除 `ERMetadata` 的重定义 — er 专用元数据通过 `GraphMetadata` 的 `[key: string]: unknown` 索引签名承载（约定字段名：erSubgraphs/erClasses/direction）
  5. 移除 `NodeAttribute` 的重定义 — 改为从 `types.ts` import
  6. 移除 `MermaidNodeData` 的重定义 — 改为从 `types.ts` import，er 专用扩展字段（alias）通过 `[key: string]: unknown` 索引签名承载
  7. 移除 `MermaidEdgeData` 的重定义 — 改为从 `types.ts` import，er 专用扩展字段（erRole）通过 `[key: string]: unknown` 索引签名承载；cardinality/erIdentification 已在 M0 中定义
  8. 保留 er 专用 AST 层类型：`ERAST` / `EntityNode` / `Attribute` / `Relationship` / `RelSpec` / `EntityClass` / `ErSubGraph`（这些是解析器内部数据结构，不属于 CanvasState 层）
  9. 保留 er 专用 `ErSubGraphInfo` / `EntityClassInfo`（M0 未定义，本模块保留）
  10. 修改文件清单：`types-v2.ts` 改为 `types.ts`（M0 已统一）
- **修订依据**:
  - institution.md 第1章第5条：单一数据源
  - code-standards.md 第4章：数据模型一致性
  - institution.md 第1章第6条：无过渡期（重构直接到位）
- **遗留问题**:
  - M0 中 `MermaidEdgeData.erIdentification` 字段名与 M4 原设计的 `relationType` 不同。M4 序列化器需使用 `erIdentification` 字段名读写关系类型（identifying/non-identifying）。当前修订以 M0 为准。

## 关键设计决策

### 决策1：jison 解析器集成方式 = 方案B 移植官方 ErDB
- **决策**：复制官方 `erDb.ts` 到本项目，适配为 TypeScript 严格模式
- **依据**：与 M1/M2/M3 决策1 一致
- **实现要点**：移除 getConfig 依赖，保留 Cardinality/Identification 常量

### 决策2：ER 图渲染方式 = 方案A React Flow + 自定义 ErBox 节点
- **决策**：ER 图使用 React Flow 渲染，自定义 ErBox 节点组件
- **依据**：与 M3 class 一致（图结构 + React Flow）
- **实现要点**：ErBox 节点（标题+属性列表）+ 5 种基数标记 + 2 种线型 + subgraph Parent Node + dagre 布局

### 决策3：编辑 UI = 方案B 完整编辑面板
- **决策**：PropertyPanel 提供完整编辑 UI
- **依据**：与 M1/M2/M3 决策一致
- **实现要点**：实体/属性/键/关系/基数/subgraph/classDef 全部可编辑

### 决策4：复用 M1 形状系统
- **决策**：er 图复用 M1 的 er-box 形状（官方 shapes.ts 的 erBox）
- **依据**：与 M3 决策4 一致
- **实现要点**：er-box 形状在 M1 已实现，M4 直接复用

### 决策5：补全 MD_PARENT 基数
- **决策**：补全官方 MD_PARENT (`}o`) 基数支持
- **依据**：institution.md 第1章第1条"架构缺陷必须解决"
- **实现要点**：当前项目仅 4 种基数，M4 补全到 5 种
