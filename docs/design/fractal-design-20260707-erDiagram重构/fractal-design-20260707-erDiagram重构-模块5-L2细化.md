# erDiagram 重构 — 模块5 编辑器 L2 细化设计文档

## 状态
[已执行] — L2 决策已实现并验证（决策1方案A property-panel未选中 / 决策2方案A mini ErBox / 决策3方案A 树形结构）

## 实现验证记录（2026-07-07）
- ✅ editor 包 typecheck 通过
- ✅ editor 包测试 443/443 通过
- ✅ web-editor typecheck 通过
- ✅ vscode-extension typecheck 通过
- ✅ serializer 包测试 1036/1036 通过

---

## 背景

本文档是 [模块5 编辑器 L1 设计](./fractal-design-20260707-erDiagram重构-模块5-编辑器.md) 的 L2 子功能级细化。L1 决策已确认方案C（完整样式系统 + 可视化 classDef），本文档对 L2 阶段的关键架构决策点提供三套方案。

### L2 子功能清单（基于方案C）

| L2 子功能 | 职责 | 文件 | 关键决策点 |
|----------|------|------|-----------|
| L2-1 RelationshipEditor 重写 | 消费新字段 erCardA/erCardB/erRoleA/erIdentification | relationship-editor.tsx | 直接基于 class RelationEditor 模式 |
| L2-2 ErSubgraphEditor 新增 | 编辑 er-subgraph 节点的 label/dir | er-subgraph-editor.tsx | 直接基于 NamespaceEditor 模式 |
| L2-3 property-panel.tsx 接入 | 新增 er-subgraph 分支 + classDef 编辑入口 | property-panel.tsx | **决策1：classDef 编辑器挂载位置** |
| L2-4 node-templates.ts 接入 | 新增 er-subgraph 模板 | node-templates.ts | 直接基于 class 模式 |
| L2-5 onConnect erDiagram 分支 | 创建 er-relation 边 + 初始化默认值 | graph-canvas.tsx | 直接基于 class onConnect 模式 |
| L2-6 ClassDefEditor 新增 | 全局样式指令编辑（classDef/class-apply/style） | class-def-editor.tsx | 直接实现（方案C 核心） |
| L2-7 ClassDefPreview 新增 | 实时预览 classDef 样式效果 | class-def-preview.tsx | **决策2：classDef 预览实现策略** |
| L2-8 StyleInheritanceGraph 新增 | 可视化样式继承关系 | style-inheritance-graph.tsx | **决策3：样式继承可视化策略** |

### 调研结论（L2 阶段）

1. **property-panel.tsx 现状**：未选中状态显示"选中节点或边以编辑属性"提示，无全局编辑入口
2. **class 重构无 classDef 编辑**：class 重构未实现 classDef 全局样式编辑，ER 模块5 方案C 是首创
3. **cssCompiledStyles 字段**：模块1 前置计算，模块2 持久化到 MermaidNodeData，模块4 渲染层消费
4. **ErClassInfo / ErClassApplyInfo 类型**：已在 packages/serializer/src/types.ts（ErClassInfo）和 packages/serializer/src/converter/er/types.ts（ErClassApplyInfo）定义；内联 style 直接用 string[] 存储在 node.data.styles，无独立类型

---

## 决策1：classDef 编辑器挂载位置（L2-3 property-panel.tsx 接入）

### 背景
方案C 需要 classDef 全局样式编辑入口。property-panel.tsx 当前未选中状态显示提示文字，无全局编辑功能。需选择 classDef 编辑器的挂载位置。

### 方案A：property-panel 未选中状态挂载（推荐）

- **设计理念**：在 property-panel 的"未选中节点/边"状态下，显示 ClassDefEditor 作为全局样式编辑入口
- **优势**：
  - 复用 property-panel 的空间，无需新增面板
  - 语义清晰：未选中 = 全局编辑，选中 = 节点/边编辑
  - 用户点击空白画布即可切换到全局样式编辑
  - 与 property-panel 的"按选中状态分发"模式一致
- **劣势**：
  - 未选中状态下 property-panel 标题需切换（"属性面板" → "全局样式"）
  - 全局样式编辑和节点/边编辑互斥（不能同时显示）
- **技术建议**：
  ```tsx
  // property-panel.tsx 未选中分支
  if (!selectedNode && !selectedEdge && !selectedGroup) {
    // erDiagram: 显示 ClassDefEditor
    if (diagramType === 'erDiagram') {
      return (
        <div className="property-panel">
          <h3 className="panel-title">全局样式</h3>
          <ClassDefEditor
            classDefs={canvas.metadata.erClasses ?? []}
            classApplies={canvas.metadata.erClassApplyClasses ?? []}
            nodes={canvas.nodes}
            onUpdateClassDefs={...}
            onUpdateClassApplies={...}
            onUpdateNodeStyles={...}
          />
        </div>
      );
    }
    return <div>...提示文字...</div>;
  }
  ```

  **字段对齐说明**（对齐模块2 设计点5）：
  - `canvas.metadata.erClasses`（ErClassInfo[]）— classDef 指令累积
  - `canvas.metadata.erClassApplyClasses`（ErClassApplyInfo[]）— class-apply 指令累积
  - `canvas.nodes`（MermaidNode[]）— 读取各节点 `node.data.styles` 编辑内联 style 指令
  - **不使用** `canvas.metadata.classDefs` / `canvas.metadata.classApplies` / `canvas.metadata.styles`（字段名与模块2 不一致）

### 方案B：独立样式面板（与 property-panel 并列）

- **设计理念**：新增独立的 StylePanel 组件，与 property-panel 并列显示
- **优势**：
  - 全局样式编辑和节点/边编辑可同时显示
  - 面板职责分离（property-panel 专管节点/边，StylePanel 专管全局样式）
- **劣势**：
  - 需新增面板布局，UI 复杂度增加
  - 占用更多屏幕空间
  - 与项目现有面板布局不一致（其他图表无独立样式面板）
- **技术建议**：
  ```tsx
  // graph-canvas.tsx 布局
  <div className="canvas-layout">
    <NodeLibrary ... />
    <ReactFlow ... />
    <PropertyPanel ... />
    {diagramType === 'erDiagram' && <StylePanel ... />}
  </div>
  ```

### 方案C：property-panel 独立 tab

- **设计理念**：在 property-panel 内新增 tab 切换（节点属性 / 全局样式），选中节点时也可切换到全局样式 tab
- **优势**：
  - 复用 property-panel 空间
  - 选中节点时也可编辑全局样式
  - tab 切换语义清晰
- **劣势**：
  - property-panel 需重构为 tab 布局
  - 增加层级（tab > 编辑器），交互复杂度增加
  - 与项目其他图表的 property-panel 模式不一致
- **技术建议**：
  ```tsx
  // property-panel.tsx tab 布局
  <Tabs>
    <Tab label="节点属性">
      {selectedNode ? <NodePropertyEditor ... /> : <EmptyHint />}
    </Tab>
    <Tab label="全局样式">
      <ClassDefEditor ... />
    </Tab>
  </Tabs>
  ```

---

## 决策2：classDef 预览实现策略（L2-7 ClassDefPreview）

### 背景
方案C 需要 ClassDefPreview 组件实时预览 classDef 样式效果。需选择预览实现策略。

### 方案A：用 mini ErBoxComponent 预览（推荐）

- **设计理念**：复用 ErBoxComponent 渲染组件，缩小尺寸作为预览
- **优势**：
  - 预览效果与实际画布渲染 100% 一致
  - 复用模块4 渲染组件，无重复代码
  - 支持所有 ErBox 视觉特性（4 列分栏 + 行交替 + CSS 变量）
  - classDef 样式变更实时反映到预览
- **劣势**：
  - ErBoxComponent 需支持缩放或 mini 模式
  - 预览尺寸需适配 property-panel 宽度
- **技术建议**：
  ```tsx
  // ClassDefPreview 组件
  function ClassDefPreview({ classDef }: { classDef: ErClassInfo }) {
    // 将 classDef.styles (string[]) 转换为 NodeStyle，复用模块4 ErBoxComponent 的 applyNodeStyle 逻辑
    const previewStyle = parseStylesToNodeStyle(classDef.styles);
    return (
      <div style={{ transform: 'scale(0.5)', transformOrigin: 'top left' }}>
        <ErBoxComponent
          {...mockNodeProps}
          data={{
            label: 'PreviewEntity',
            attributes: [
              { type: 'int', name: 'id', keys: ['PK'], comment: 'ID' },
              { type: 'string', name: 'name', keys: [], comment: '' },
            ],
            style: previewStyle,  // 应用 classDef 样式（classDef.styles 转换为 NodeStyle）
          }}
        />
      </div>
    );
  }
  ```

  **字段对齐说明**：
  - `classDef.styles`（string[]）— ErClassInfo 的 CSS 样式声明数组，来自 canvas.metadata.erClasses
  - `parseStylesToNodeStyle(styles)` — 将 CSS 字符串数组转换为 NodeStyle 对象（复用模块4 的样式解析逻辑）
  - 预览不依赖 `node.data.cssCompiledStyles`（该字段由模块1 Recognizer 在 parse 时计算，ClassDefEditor 编辑时不实时更新）

  **性能评估**（P1-9）：
  - ClassDefPreview 用 CSS `transform: scale(0.5)` 缩放 ErBoxComponent，**不触发 React Flow 内部测量**（纯 CSS 变换）
  - 单次预览渲染成本与一个 ErBox 节点渲染成本相同（约 1-2ms）
  - ClassDefEditor 列表中同时预览多个 classDef 时，用 React.memo + key 优化，仅编辑中的 classDef 重新渲染
  - **性能可接受**：property-panel 宽度限制下，同时可见的预览数量通常 ≤ 5 个，总渲染成本 ≤ 10ms

### 方案B：用 SVG 缩略图预览

- **设计理念**：用独立 SVG 组件渲染 classDef 样式缩略图
- **优势**：
  - 轻量级，不依赖 ErBoxComponent
  - 可自定义预览尺寸
- **劣势**：
  - 与实际画布渲染可能不一致
  - 需维护两套渲染逻辑（ErBoxComponent + SVG 预览）
  - 不支持 ErBox 的全部视觉特性
- **技术建议**：
  ```tsx
  function ClassDefPreview({ classDef }: { classDef: ErClassInfo }) {
    return (
      <svg width="120" height="60">
        <rect width="120" height="60" fill={classDef.style?.fill} stroke={classDef.style?.stroke} />
        <text x="60" y="30" textAnchor="middle">PreviewEntity</text>
      </svg>
    );
  }
  ```

### 方案C：用 HTML div + inline style 预览

- **设计理念**：用轻量级 HTML div + inline style 渲染预览
- **优势**：
  - 实现最简单
  - 无 SVG/React Flow 依赖
- **劣势**：
  - 与实际 ErBox 渲染差异最大
  - 不支持 4 列分栏等视觉特性
  - 仅能预览基本样式（颜色/边框），无法预览完整视觉效果
- **技术建议**：
  ```tsx
  function ClassDefPreview({ classDef }: { classDef: ErClassInfo }) {
    return (
      <div style={{
        background: classDef.style?.fill,
        border: `1px solid ${classDef.style?.stroke}`,
        color: classDef.style?.color,
        padding: '8px',
      }}>
        PreviewEntity
      </div>
    );
  }
  ```

---

## 决策3：样式继承可视化策略（L2-8 StyleInheritanceGraph）

### 背景
方案C 需要 StyleInheritanceGraph 组件可视化样式继承关系（classDef → class-apply → 节点）。需选择可视化策略。

### 方案A：树形结构（推荐）

- **设计理念**：用树形结构展示 classDef → class-apply → 节点的继承关系
- **优势**：
  - 语义清晰（classDef 是父，class-apply 是子，节点是叶）
  - 实现简单（递归渲染树节点）
  - 支持折叠/展开
  - 与文件树/组件树等常见 UI 模式一致
- **劣势**：
  - 不支持多对多关系（一个节点应用多个 classDef 时需重复显示）
  - 占用垂直空间
- **技术建议**：
  ```tsx
  // 树形结构（字段对齐模块2：erClasses + erClassApplyClasses）
  classDefs.map(classDef => ({
    name: classDef.id,  // ErClassInfo.id
    children: classApplies
      .filter(apply => apply.classNames.includes(classDef.id))  // ErClassApplyInfo.classNames
      .flatMap(apply => apply.ids.map(nodeId => ({  // ErClassApplyInfo.ids
        name: nodeId,
        isLeaf: true,
        inlineStyles: nodes.find(n => n.id === nodeId)?.data.styles ?? [],  // node.data.styles
      }))),
  }))
  ```

### 方案B：图结构（节点 + 边）

- **设计理念**：用图结构展示 classDef / 节点 / class-apply 关系（类似 mini React Flow）
- **优势**：
  - 支持多对多关系
  - 视觉直观
- **劣势**：
  - 实现复杂（需 mini React Flow 或自定义图渲染）
  - 占用空间大
  - 与 property-panel 的紧凑布局不兼容
- **技术建议**：
  ```tsx
  // 图结构（需 mini React Flow）
  <ReactFlow
    nodes={[...classDefNodes, ...entityNodes]}
    edges={classApplies.map(apply => ({
      source: apply.className,
      target: apply.nodeId,
    }))}
  />
  ```

### 方案C：列表结构

- **设计理念**：用列表展示 classDef 及其应用的节点
- **优势**：
  - 实现最简单
  - 占用空间小
- **劣势**：
  - 不支持可视化继承关系
  - 仅能展示一对多关系
  - 不如图/树直观
- **技术建议**：
  ```tsx
  // 列表结构
  classDefs.map(classDef => (
    <div>
      <h4>{classDef.id}</h4>
      <ul>
        {classApplies
          .filter(apply => apply.className === classDef.id)
          .map(apply => <li>{apply.nodeId}</li>)}
      </ul>
    </div>
  ))
  ```

---

## 非关键决策点（直接选择最干净方案）

### L2-1 RelationshipEditor 重写
- **策略**：直接基于 class RelationEditor 模式
- **字段映射**：
  - erCardA → source 端基数 select（5 种，含 md-parent）
  - erCardB → target 端基数 select（4 种，排除 md-parent）
  - erRoleA → 角色标签 input
  - erIdentification → 关系类型 select（identifying/non-identifying）

### L2-2 ErSubgraphEditor 新增
- **策略**：直接基于 NamespaceEditor 模式
- **字段**：label（子图名称）+ dir（方向 LR/RL/TB/BT，可选，类型为 FlowchartDirection）

### L2-4 node-templates.ts 接入
- **策略**：新增 er-subgraph 模板
- **模板**：`{ type: 'er-subgraph', label: '子图', order: 20, diagramTypes: ['erDiagram'], iconMode: 'shape-preview' }`

### L2-5 onConnect erDiagram 分支
- **策略**：直接基于 class onConnect 模式
- **默认值**：erCardA='only-one' / erCardB='only-one' / erIdentification='identifying' / erRoleA=undefined

### L2-6 ClassDefEditor 新增
- **策略**：方案C 核心，直接实现
- **功能**：添加/编辑/删除 classDef / class-apply / 内联 style 指令
- **数据源**：`canvas.metadata.erClasses`（classDef）/ `canvas.metadata.erClassApplyClasses`（class-apply）/ `canvas.nodes` 各节点的 `node.data.styles`（内联 style）

---

## classDef → cssCompiledStyles 编译路径（P0-4 修复）

### 问题背景

模块4 ErBoxComponent 消费 `node.data.cssCompiledStyles`（string[]），模块1 Recognizer 在 parse 时通过 `getCompiledStyles()` 前置计算。但模块5 ClassDefEditor 编辑 classDef 时，`node.data.cssCompiledStyles` 不会立即更新——存在字段消费断裂风险。

### 编译路径定义

**cssCompiledStyles 是派生字段**，由 classDef + class-apply 组合计算：

```
classDef 指令（metadata.erClasses）
  + class-apply 指令（metadata.erClassApplyClasses，映射 classDef → 节点）
  + 节点的 classNames（node.data.classNames）
  → getCompiledStyles(cssClasses)  // 模块1 Recognizer 的前置计算函数（内部读取 this.classes Map，单参数签名）
  → node.data.cssCompiledStyles (string[])
```

### 编译时机

| 时机 | 触发方 | 说明 |
|------|--------|------|
| **parse 时** | 模块1 Recognizer | 首次解析代码时，`getCompiledStyles()` 计算所有实体的 cssCompiledStyles，存入 ErEntityBlock |
| **parse 后存储** | 模块2 Converter | ErEntityBlock.cssCompiledStyles → MermaidNode.data.cssCompiledStyles（直接拷贝） |
| **编辑时** | 模块5 ClassDefEditor | 编辑 classDef 后触发 `applyCanvasChange` → `CanvasEmitter.emitCanvasChange` → serialize → recognize → convert **完整往返**，cssCompiledStyles 在新一轮 parse 中由 Recognizer 重新计算 |

### 编辑时往返路径（关键）

```
用户在 ClassDefEditor 编辑 classDef
  → onUpdateClassDefs(newClassDefs)
  → applyCanvasChange({ nodes, metadata: { ...metadata, erClasses: newClassDefs } })
  → CanvasEmitter.emitCanvasChange(canvas)
  → Converter.serialize(canvas, 'erDiagram') → ErRecognizedBlock[]  // 序列化为 Block 流
  → Assembler.assemble(blocks) → code string  // 拼装为代码字符串
  → onCanvasChange({ code, ... })  // 通知外部（服务端/webview）
  → 外部触发重新 parse：code → Recognizer.recognize(code) → ErRecognizedBlock[]
  → Recognizer 收尾阶段：getCompiledStyles() 重新计算所有实体的 cssCompiledStyles
  → Converter.parseBlocks(blocks) → GraphCanvasState  // cssCompiledStyles 已更新
  → ErBoxComponent 读取最新的 node.data.cssCompiledStyles 渲染
```

### ClassDefPreview 不依赖 cssCompiledStyles

ClassDefPreview（L2-7）直接读取 `classDef.styles`（ErClassInfo.styles），通过 `parseStylesToNodeStyle()` 转换为 NodeStyle 传入 ErBoxComponent.data.style。**不依赖 cssCompiledStyles**，因此预览是实时的，无需等待往返。

### ErBoxComponent 双路径消费

模块4 ErBoxComponent 同时消费两个样式字段：
1. `data.cssCompiledStyles`（string[]）— 来自 classDef 编译，通过 `parseStylesToNodeStyle()` 转换为 NodeStyle，再经 `applyNodeStyle()` 应用到容器
2. `data.style`（NodeStyle）— 来自内联 style 指令（`style nodeId ...`），通过 `applyNodeStyle()` 直接应用

两者互补：cssCompiledStyles 表达 classDef 的编译样式，data.style 表达直接内联样式。

> **注**：`parseStylesToNodeStyle` 复用 flowchart 已有定义（`packages/serializer/src/converter/flowchart/style-converter.ts:62`），模块4 ErBoxComponent 与模块5 ClassDefPreview 均通过 import 复用同一函数（string[] → NodeStyle 转换），确保样式解析逻辑单一数据源，非任何模块独立定义。
>
> **import 路径**（设计偏差修复，2026-07-07）：`parseStylesToNodeStyle` 从 `@mermaid2aichat/serializer` 包导出（修改 `packages/serializer/src/browser.ts` 增加 `export { parseStylesToNodeStyle } from './converter/flowchart/style-converter.js'`）。模块5 ClassDefPreview 通过 `import { parseStylesToNodeStyle } from '@mermaid2aichat/serializer'` 复用。

---

## L2 决策记录

| 序号 | 时间戳 | 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|------|--------|--------|-------|-------|-------|----------|----------|
| 1 | 02:05 | classDef 编辑器挂载位置 | property-panel 未选中状态 | 独立样式面板 | property-panel 独立 tab | 方案A | 复用 property-panel 空间无需新增面板；语义清晰（未选中=全局编辑，选中=节点边编辑）；用户点击空白画布即可切换到全局样式编辑；与 property-panel 按选中状态分发模式一致 |
| 2 | 02:05 | classDef 预览实现策略 | mini ErBoxComponent | SVG 缩略图 | HTML div+inline | 方案A | 预览效果与实际画布渲染 100% 一致；复用模块4 渲染组件无重复代码；支持所有 ErBox 视觉特性（4列分栏+行交替+CSS变量）；classDef 样式变更实时反映到预览 |
| 3 | 02:05 | 样式继承可视化策略 | 树形结构 | 图结构 | 列表结构 | 方案A | 语义清晰（classDef 是父，class-apply 是子，节点是叶）；实现简单（递归渲染树节点）；支持折叠展开；与文件树/组件树等常见 UI 模式一致 |

---

## 评审记录

- **评审时间**：2026-07-07 02:00
- **评审结论**：用户确认 L2 关键决策（决策1方案A + 决策2方案A + 决策3方案A）
- **修订历史**：
  - 2026-07-07 02:00 — 创建 L2 细化文档，识别 3 个关键决策点
  - 2026-07-07 02:05 — 用户确认 L2 决策，更新决策记录

---

## 备注

- L2 决策已确认：决策1方案A（property-panel 未选中状态挂载）+ 决策2方案A（mini ErBoxComponent 预览）+ 决策3方案A（树形结构），因其最干净且复用项目已有设施
- 下一步：进入实现阶段（按 L2 子功能划分表逐个实现），或进入 L3 组件级细化（接口签名 + 实现细节）
