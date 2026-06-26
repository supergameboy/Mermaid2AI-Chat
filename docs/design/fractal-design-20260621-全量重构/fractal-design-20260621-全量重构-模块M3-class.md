# M3 class 模块 设计文档

> **类型引用说明**: 本模块所有核心类型（ClassRelationType / ClassLineType / ClassVisibility / ClassClassifier / ClassNamespaceInfo / ClassNoteInfo / NodeMember / MermaidNodeData / MermaidEdgeData / GraphMetadata 等）统一从 `packages/serializer/src/types.ts`（M0 定义）引用，**不重新定义**。本模块仅保留 class 专用的 AST 层类型（ClassAST / ClassNode / ClassRelation / ClassNote / NamespaceNode / StyleClass / Interface）和编辑器组件 Props。

## 状态
[未执行]

## 背景

M3 是全量重构的第三个图表类型模块。classDiagram 是面向对象类图，包含：
- 类定义（class + members：属性/方法 + visibility + static/abstract classifier）
- 接口标注（`<<interface>>`/`<<abstract>>`/`<<annotation>>`/`<<enum>>`/`<<protocol>>` 等 stereotype）
- 6 种关系类型（inheritance `<|--`、composition `*--`、aggregation `o--`、association `-->`、dependency `<..`、realization `<|..`）
- 关系基数（`"1" --> "0..*"`）
- 关系标签（`: places`）
- namespace 命名空间（嵌套）
- Note 注释（`note for Class "text"` / `note left of Class`）
- classDef 样式系统
- style 单类样式
- click 交互
- direction 方向
- accTitle/accDescr
- generics 泛型（`~List~Item~~`）

当前项目问题：
1. 关系类型映射简化，缺基数和标签
2. 缺 namespace 命名空间
3. 缺 Note 注释
4. 缺 annotation/stereotype（`<<interface>>` 等）
5. 缺 classDef/style 样式系统
6. 缺 click 交互
7. 缺 generics 泛型支持
8. 缺 direction 方向
9. 缺 accTitle/accDescr
10. 类成员解析简化（缺 visibility classifier、static/abstract 标记）

## L1 设计分析

### 核心设计目标

1. **标准形式识别** — 使用官方 classDiagram.jison 解析，覆盖全部语法
2. **标准形式渲染** — 类图专用渲染（类盒 + 成员列表 + 关系箭头 + namespace + Note）
3. **完整编辑功能** — 类定义/成员/关系/基数/标签/namespace/Note/annotation/classDef/style/click 全部可编辑
4. **Round-trip 等价** — 代码→画布→代码 语义等价

### 设计决策

#### 决策1：jison 解析器集成方式 = 方案B 移植官方 ClassDB

- **决策**：复制官方 `classDb.ts` 到本项目，适配为 TypeScript 严格模式
- **依据**：与 M1/M2 决策1 一致
- **实现要点**：
  - 移除 D3/select/DOMPurify 依赖
  - 移除 getConfig 依赖
  - 保留 ClassMember 类（含 parseMember/getDisplayDetails/parseClassifier）
  - 保留 addClass/addRelation/addMembers/addMember/addAnnotation/addNote/addNamespace/addClassesToNamespace/popNamespace/setCssClass/setCssStyle/setLink/setClickEvent/setTooltip/setDirection 逻辑
  - 保留 namespace 嵌套栈管理
  - 适配为 TypeScript 严格模式

#### 决策2：类图渲染方式 = 方案A React Flow + 自定义 ClassBox 节点

- **决策**：类图使用 React Flow 渲染，自定义 ClassBox 节点组件
- **依据**：
  - 类图是图结构（类盒 + 关系箭头），与 React Flow 的图布局匹配
  - L0 决策2：保留 React Flow + 扩展
  - 与 M1 flowchart 一致（复用 React Flow 基础设施）
- **实现要点**：
  - ClassBox 节点：标题栏（类名 + stereotype）+ 分隔线 + 属性列表 + 分隔线 + 方法列表
  - 关系边：6 种箭头类型 + 基数标签 + 关系标签
  - namespace：使用 React Flow Parent Node 机制（与 subgraph 一致）
  - Note：独立 NoteNode 节点，连接到目标类
  - 布局：dagre（与 flowchart 一致）

#### 决策3：编辑 UI = 方案B 完整编辑面板

- **决策**：PropertyPanel 提供完整编辑 UI
- **依据**：与 M1/M2 决策一致
- **实现要点**：
  - 类编辑：name/stereotype/annotations/generics
  - 成员编辑：add/edit/delete 属性和方法，visibility 下拉，static/abstract 复选框
  - 关系编辑：type 下拉、基数 from/to、标签
  - namespace 编辑：add/edit/delete 嵌套
  - Note 编辑：add/edit/delete
  - classDef/style 编辑
  - click 编辑

## 文件清单

### 新增文件

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/parser/class/class-db.ts` | 新增 | ClassDB 等价实现，移除 DOM 依赖 | serializer |
| `packages/serializer/src/parser/class/class-parser.ts` | 新增 | class 解析器入口 | serializer |
| `packages/serializer/src/parser/class/types.ts` | 新增 | ClassNode/ClassMember/ClassRelation/ClassNote/NamespaceNode/StyleClass/Interface 类型 | serializer |
| `packages/serializer/src/parser/class/class-member.ts` | 新增 | ClassMember 类（parseMember/getDisplayDetails/parseClassifier） | serializer |
| `packages/serializer/src/ast/class-ast.ts` | 新增 | ClassAST 类型定义 | serializer |
| `packages/serializer/src/serializer/class/class-serializer.ts` | 新增 | class 序列化器 | serializer |
| `packages/serializer/src/serializer/class/class-node-serializer.ts` | 新增 | 类节点序列化（class + members + stereotype + annotations） | serializer |
| `packages/serializer/src/serializer/class/relation-serializer.ts` | 新增 | 关系序列化（6 种类型 + 基数 + 标签） | serializer |
| `packages/serializer/src/serializer/class/namespace-serializer.ts` | 新增 | namespace 序列化（嵌套结构） | serializer |
| `packages/serializer/src/serializer/class/note-serializer.ts` | 新增 | Note 序列化 | serializer |
| `packages/serializer/src/serializer/class/index.ts` | 新增 | class 序列化器入口 | serializer |
| `packages/serializer/test/fixtures/class/` | 新增目录 | 官方 class 示例测试数据 | serializer |
| `packages/serializer/test/class-parser.test.ts` | 新增 | class 解析器行为验证测试 | serializer |
| `packages/serializer/test/class-serializer.test.ts` | 新增 | class 序列化器行为验证测试 | serializer |
| `packages/serializer/test/class-round-trip.test.ts` | 新增 | class round-trip 等价测试 | serializer |
| `packages/editor/src/nodes/class/` | 新增目录 | class 节点组件目录 | editor |
| `packages/editor/src/nodes/class/class-box.tsx` | 新增 | ClassBox 节点组件（标题+属性+方法） | editor |
| `packages/editor/src/nodes/class/note-node.tsx` | 新增 | Note 节点组件 | editor |
| `packages/editor/src/nodes/class/namespace-node.tsx` | 新增 | namespace 节点组件 | editor |
| `packages/editor/src/nodes/class/index.ts` | 新增 | class 节点注册表 | editor |
| `packages/editor/src/edges/class/` | 新增目录 | class 边组件目录 | editor |
| `packages/editor/src/edges/class/class-edge.tsx` | 新增 | class 关系边组件（6 种箭头） | editor |
| `packages/editor/src/edges/class/index.ts` | 新增 | class 边注册表 | editor |
| `packages/editor/src/components/class/` | 新增目录 | class 专用 UI 组件目录 | editor |
| `packages/editor/src/components/class/class-editor.tsx` | 新增 | 类编辑面板 | editor |
| `packages/editor/src/components/class/member-editor.tsx` | 新增 | 成员编辑面板 | editor |
| `packages/editor/src/components/class/relation-editor.tsx` | 新增 | 关系编辑面板 | editor |
| `packages/editor/src/components/class/namespace-editor.tsx` | 新增 | namespace 编辑面板 | editor |
| `packages/editor/src/components/class/note-editor.tsx` | 新增 | Note 编辑面板 | editor |
| `packages/editor/src/components/class/index.ts` | 新增 | class UI 组件注册表 | editor |

### 修改文件

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/types.ts` | 修改 | M0 已统一定义 ClassRelationType（5 种）/ ClassLineType / ClassVisibility / ClassClassifier / ClassNamespaceInfo / ClassNoteInfo / NodeMember / MermaidNodeData / MermaidEdgeData / GraphMetadata。class 模块不修改此文件，仅 import 引用 | serializer |
| `packages/serializer/src/index.ts` | 修改 | 导出 class 解析器/序列化器入口 | serializer |
| `packages/editor/src/nodes/index.ts` | 修改 | 注册 class 节点组件 | editor |
| `packages/editor/src/edges/index.ts` | 修改 | 注册 class 边组件 | editor |
| `packages/editor/src/components/property-panel.tsx` | 修改 | 集成 class 专用编辑面板 | editor |

### 删除文件

| 文件路径 | 操作 | 原因 |
|---------|------|------|
| `packages/editor/src/nodes/class-nodes.tsx` | 删除 | 旧实现，被 class/ 替换 |
| `packages/editor/src/edges/class-edge.tsx` | 删除 | 旧实现，被 class/class-edge.tsx 替换 |

## 调用路径

### 解析流程（代码 → 画布）

```
用户输入 Mermaid 代码
    ↓ parseMermaid(code)
class-parser.ts parseClass(source)
    ↓ 调用
jison 生成的 class-parser.js parser.parse(source)
    ↓ jison 调用 yy.addClass/yy.addRelation/yy.addMembers/yy.addMember/yy.addAnnotation/yy.addNote/yy.addNamespace/yy.setCssClass/yy.setCssStyle/yy.setLink/yy.setClickEvent/yy.setTooltip/yy.setDirection
ClassDB
    ↓ 收集 classes/relations/notes/interfaces/namespaces/styleClasses
ClassDB.getData()
    ↓ 转换为
ClassAST { classes, relations, notes, interfaces, namespaces, styleClasses, direction, accTitle, accDescr }
    ↓ class-parser.ts 映射逻辑
CanvasState (GraphCanvasState with diagramType='classDiagram')
    - nodes: MermaidNode[]（类，含 members/annotations/stereotype/generics）
    - edges: MermaidEdge[]（关系，含 relationType/cardinality/label）
    - metadata.namespaces: ClassNamespaceInfo[]
    - metadata.notes: ClassNoteInfo[]
    - metadata.styleClasses: StyleClass[]
    - metadata.direction
```

### 序列化流程（画布 → 代码）

```
CanvasState (GraphCanvasState with diagramType='classDiagram')
    ↓ serializeMermaid(canvas)
class-serializer.ts serializeClass(canvas)
    ↓ 分发到
1. direction-serializer: "classDiagram\n" + "direction LR\n"
2. namespace-serializer: "namespace A.B {\n  ...\n}\n"
3. class-node-serializer: "class ClassName {\n  <<interface>>\n  +attr: Type\n  +method(): ReturnType\n}\n"
4. relation-serializer: "A \"1\" <|-- \"0..*\" B : label\n"
5. note-serializer: "note for A \"text\"\n"
6. style-serializer: "classDef red fill:#f00\nclass A red\nstyle A fill:#f00\n"
    ↓ 合并
Mermaid 代码字符串
```

## 接口签名

### class-parser.ts

```typescript
export interface ClassParseResult {
  success: boolean;
  canvas: CanvasState;
  errors: ParseError[];
}

export function parseClass(source: string): ClassParseResult;
```

### class-db.ts

```typescript
export class ClassDB {
  addRelation(relation: ClassRelation): void;
  addClassesToNamespace(namespaceId: string, classes: string[]): void;
  addNamespace(namespaceId: string): void;
  popNamespace(): void;
  setCssClass(cssClass: string, classes: string): void;
  addMembers(className: string, members: ClassMember[]): void;
  addClass(className: string): void;
  setClassLabel(className: string, label: string): void;
  addAnnotation(className: string, annotation: string): void;
  addMember(className: string, member: string, memberType: 'method' | 'attribute'): void;
  addNote(note: ClassNote): void;
  defineClass(className: string): ClassNode;
  setDirection(dir: string): void;
  setLink(className: string, link: string, target: string): void;
  setTooltip(className: string, tooltip: string): void;
  setClickEvent(className: string, functionName: string, functionArgs: string): void;
  setCssStyle(className: string, styles: string[]): void;
  getData(): ClassAST;
}

export interface ClassAST {
  classes: Map<string, ClassNode>;
  relations: ClassRelation[];
  notes: Map<string, ClassNote>;
  interfaces: Interface[];
  namespaces: Map<string, NamespaceNode>;
  styleClasses: Map<string, StyleClass>;
  direction: string | undefined;
  accTitle: string | undefined;
  accDescr: string | undefined;
}
```

### types-v2.ts 扩展

> **注意**: ClassRelationType / ClassLineType / ClassVisibility / ClassClassifier / ClassNamespaceInfo / ClassNoteInfo / NodeMember / MermaidNodeData / MermaidEdgeData / GraphMetadata 已在 M0 `packages/serializer/src/types.ts` 中统一定义，本模块**不重新定义**，仅通过 import 引用。class 专用字段（如 stereotype / annotations / generics / cssClasses / link / linkTarget / tooltip / relationLineType / cardinality 等）通过 MermaidNodeData / MermaidEdgeData / GraphMetadata 的 `[key: string]: unknown` 索引签名承载，运行时由 class 解析器/序列化器按约定读写。

```typescript
/**
 * class 专用类型 — 仅定义 AST 层和 class 专用结构
 * 核心类型（ClassRelationType / ClassLineType / ClassVisibility / ClassClassifier / ClassNamespaceInfo / ClassNoteInfo / NodeMember / MermaidNodeData / MermaidEdgeData / GraphMetadata）从 M0 types.ts 引用
 */
import type {
  ClassRelationType,
  ClassLineType,
  ClassVisibility,
  ClassClassifier,
  ClassNamespaceInfo,
  ClassNoteInfo,
  NodeMember,
  MermaidNodeData,
  MermaidEdgeData,
  GraphMetadata,
} from './types.js';

// === class 专用 AST 层类型（解析器内部使用，不污染 CanvasState 层）===

/** class 解析后的 AST（ClassDB.getData() 返回结构）*/
export interface ClassAST {
  classes: Map<string, ClassNode>;
  relations: ClassRelation[];
  notes: Map<string, ClassNote>;
  interfaces: Interface[];
  namespaces: Map<string, NamespaceNode>;
  styleClasses: Map<string, StyleClass>;
  direction: string | undefined;
  accTitle: string | undefined;
  accDescr: string | undefined;
}

// === class 专用元数据扩展（写入 GraphMetadata 的扩展字段）===
// 注意：以下字段不重新定义 GraphMetadata，而是通过 GraphMetadata 的 [key: string]: unknown 索引签名承载
// class 解析器/序列化器按以下约定读写 GraphMetadata 的扩展字段：
//   - namespaces?: ClassNamespaceInfo[]      // M0 已定义
//   - classNotes?: ClassNoteInfo[]           // M0 已定义（避免与 sequence 的 notes 冲突，使用 classNotes）
//   - classStyleClasses?: StyleClass[]       // class 专用（classDef 样式类）
//   - direction?: string                     // class 专用方向
//   - accTitle?: string                      // M0 已定义
//   - accDescr?: string                      // M0 已定义

/** Class stereotype — class 专用（M0 未定义，本模块保留）*/
export type ClassStereotype =
  | 'interface' | 'abstract' | 'annotation' | 'enum'
  | 'protocol' | 'exception' | 'metaclass' | 'stereotype';

/** StyleClass — class 专用（classDef 样式类，M0 未定义）*/
export interface StyleClass {
  id: string;
  styles: string[];
  textStyles: string[];
}

/** Class 接口 — class 专用 AST 层 */
export interface ClassInterface {
  id: string;
  label: string;
  classId: string;
}

// === MermaidNodeData / MermaidEdgeData 扩展字段约定 ===
// class 在 MermaidNodeData 上使用的扩展字段（通过 [key: string]: unknown 承载）：
//   - members?: NodeMember[]                  // M0 已定义
//   - classNamespace?: string                 // M0 已定义
//   - classNotes?: ClassNoteInfo[]            // M0 已定义
//   - classNames?: string[]                   // M0 已定义（CSS 类列表）
//   - clickUrl?: string                       // M0 已定义
//   - clickCallback?: string                  // M0 已定义
//   - tooltip?: string                        // M0 已定义
//   - stereotype?: ClassStereotype            // class 专用
//   - annotations?: string[]                  // class 专用
//   - generics?: string                       // class 专用
//
// class 在 MermaidEdgeData 上使用的扩展字段（通过 [key: string]: unknown 承载）：
//   - relationType?: ClassRelationType        // M0 已定义
//   - lineType?: ClassLineType                // M0 已定义
//   - startRelationType?: ClassRelationType   // M0 已定义（双端关系）
//   - endRelationType?: ClassRelationType     // M0 已定义（双端关系）
//   - relationLabel?: string                  // M0 已定义
//   - classNames?: string[]                   // M0 已定义
//   - cardinality?: { from: string; to: string }  // class 专用（关系基数，注意与 er 的 ERCardinality 不同）
```

### class-box.tsx

```typescript
export interface ClassBoxProps {
  className: string;
  stereotype?: ClassStereotype;
  members: NodeMember[];
  annotations: string[];
  generics?: string;
  styles: string[];
  cssClasses: string;
  selected: boolean;
}

export const ClassBoxComponent: React.FC<NodeProps<ClassFlowNode>>;
```

### class-edge.tsx

```typescript
export const ClassEdgeComponent: React.FC<EdgeProps<ClassFlowEdge>>;

/** 根据 relationType 获取箭头 marker */
export function getClassEdgeMarkers(
  relationType: ClassRelationType,
  lineType: ClassRelationLineType
): { markerStart?: EdgeMarker; markerEnd?: EdgeMarker };
```

## 测试策略

### 测试数据来源
- 官方示例：`mermaid-develop/packages/examples/src/examples/class.ts`（2 个示例）
  1. Basic Class Inheritance（4 类，含属性/方法/visibility）
  2. E-commerce Domain Model（含 direction/stereotype/泛型/基数/标签/Note）

### 测试用例

#### class-parser.test.ts（行为验证）

```typescript
describe('ClassParser 行为验证', () => {
  describe('官方示例对照', () => {
    it('应正确解析 Basic Class Inheritance 示例', () => {});
    it('应正确解析 E-commerce Domain Model 示例', () => {});
  });

  describe('类定义', () => {
    it('应解析 class + members', () => {});
    it('应解析 stereotype <<interface>>', () => {});
    it('应解析泛型 ~List~Item~', () => {});
    it('应解析 annotation', () => {});
  });

  describe('成员解析', () => {
    it.each([
      ['+publicAttr: Type', '+', 'publicAttr', 'Type', false, false, false],
      ['-privateAttr: Type', '-', 'privateAttr', 'Type', false, false, false],
      ['#protectedAttr: Type', '#', 'protectedAttr', 'Type', false, false, false],
      ['~packageAttr: Type', '~', 'packageAttr', 'Type', false, false, false],
      ['+staticAttr: Type*', '+', 'staticAttr', 'Type', true, false, false],
      ['+abstractMethod(): ReturnType*', '+', 'abstractMethod', undefined, true, true, true],
    ])('应解析成员 "%s"', (input, vis, name, type, isStatic, isAbstract, isMethod) => {});
  });

  describe('关系类型', () => {
    it.each([
      ['inheritance', 'A <|-- B'],
      ['composition', 'A *-- B'],
      ['aggregation', 'A o-- B'],
      ['association', 'A --> B'],
      ['dependency', 'A <.. B'],
      ['realization', 'A <|.. B'],
    ])('应解析 %s 关系', (type, syntax) => {});
  });

  describe('关系基数和标签', () => {
    it('应解析基数 "1" --> "0..*"', () => {});
    it('应解析关系标签 : places', () => {});
    it('应解析基数 + 标签组合', () => {});
  });

  describe('namespace', () => {
    it('应解析 namespace 嵌套', () => {});
    it('应解析 namespace.A.B 显式声明', () => {});
    it('应解析 namespace 内类', () => {});
  });

  describe('Note', () => {
    it('应解析 note for Class "text"', () => {});
    it('应解析 note left of Class', () => {});
    it('应解析 note right of Class', () => {});
  });

  describe('样式系统', () => {
    it('应解析 classDef', () => {});
    it('应解析 class 应用', () => {});
    it('应解析 style', () => {});
  });

  describe('边界场景', () => {
    it('应处理空代码', () => {});
    it('应处理非法语法', () => {});
    it('应处理泛型嵌套', () => {});
  });
});
```

## 评审记录

### v1 评审
待用户评审后填充

### v2 修订（类型系统统一）

- **修订时间**: 2026-06-21
- **修订原因**: M0 已在 `packages/serializer/src/types.ts` 统一定义所有核心类型，M3 需移除类型重定义，改为 import 引用，避免破坏单一数据源原则
- **修订内容**:
  1. 移除 `ClassRelationType`（5 种）的重定义 — 改为从 `types.ts` import
  2. 移除 `ClassRelationLineType` 的重定义 — 改为从 `types.ts` import（M0 命名为 `ClassLineType`）
  3. 移除 `ClassVisibility` 的重定义 — 改为从 `types.ts` import
  4. 移除 `ClassClassifier` 的重定义 — 改为从 `types.ts` import
  5. 移除 `ClassMetadata` 的重定义 — class 专用元数据通过 `GraphMetadata` 的 `[key: string]: unknown` 索引签名承载（约定字段名：classNotes/classStyleClasses/direction）
  6. 移除 `ClassNamespaceInfo` 的重定义 — 改为从 `types.ts` import
  7. 移除 `ClassNoteInfo` 的重定义 — 改为从 `types.ts` import
  8. 移除 `NodeMember` 的重定义 — 改为从 `types.ts` import
  9. 移除 `MermaidNodeData` 的重定义 — 改为从 `types.ts` import，class 专用扩展字段（stereotype/annotations/generics）通过 `[key: string]: unknown` 索引签名承载
  10. 移除 `MermaidEdgeData` 的重定义 — 改为从 `types.ts` import，class 专用扩展字段（cardinality）通过 `[key: string]: unknown` 索引签名承载
  11. 保留 class 专用 AST 层类型：`ClassAST` / `ClassNode` / `ClassRelation` / `ClassNote` / `NamespaceNode` / `Interface`（这些是解析器内部数据结构，不属于 CanvasState 层）
  12. 保留 class 专用 `ClassStereotype` / `StyleClass` / `ClassInterface`（M0 未定义，本模块保留）
  13. 修改文件清单：`types-v2.ts` 改为 `types.ts`（M0 已统一）
- **修订依据**:
  - institution.md 第1章第5条：单一数据源
  - code-standards.md 第4章：数据模型一致性
  - institution.md 第1章第6条：无过渡期（重构直接到位）
- **遗留问题**:
  - M0 中 `ClassRelationType` 定义为 5 种（aggregation/extension/composition/dependency/lollipop），与 M3 原设计的 6 种（inheritance/composition/aggregation/association/dependency/realization）存在差异。需在 M0 评审中确认是否补全为 6 种，或 M3 适配 M0 的 5 种定义。当前修订以 M0 为准。

## 关键设计决策

### 决策1：jison 解析器集成方式 = 方案B 移植官方 ClassDB
- **决策**：复制官方 `classDb.ts` 到本项目，适配为 TypeScript 严格模式
- **依据**：与 M1/M2 决策1 一致
- **实现要点**：移除 D3/DOMPurify/getConfig 依赖，保留 ClassMember 类和 namespace 栈管理

### 决策2：类图渲染方式 = 方案A React Flow + 自定义 ClassBox 节点
- **决策**：类图使用 React Flow 渲染，自定义 ClassBox 节点组件
- **依据**：L0 决策2（保留 React Flow + 扩展）+ 类图是图结构
- **实现要点**：ClassBox 节点（标题+属性+方法）+ 6 种关系箭头 + namespace Parent Node + Note 独立节点 + dagre 布局

### 决策3：编辑 UI = 方案B 完整编辑面板
- **决策**：PropertyPanel 提供完整编辑 UI
- **依据**：与 M1/M2 决策一致
- **实现要点**：类/成员/关系/namespace/Note/classDef/style/click 全部可编辑

### 决策4：复用 M1 形状系统
- **决策**：class 图复用 M1 的 class-box 形状（官方 shapes.ts 的 classBox）
- **依据**：L0 决策2（保留 React Flow + 扩展）+ 形状系统统一
- **实现要点**：class-box 形状在 M1 已实现，M3 直接复用

### 决策5：namespace 使用 React Flow Parent Node
- **决策**：namespace 使用 React Flow parentId + extent:'parent' 机制（与 M1 subgraph 一致）
- **依据**：与 M1 决策3 一致
- **实现要点**：namespace 作为 MermaidNode（type: 'namespace'），子类 parentId 指向 namespace id
