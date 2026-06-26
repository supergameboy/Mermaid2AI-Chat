# 全量重构 Mermaid 反向编辑器 总规划

## 任务信息
- **开始时间**: 2026-06-21 08:08 (Asia/Shanghai)
- **项目名称**: mermaid反向编辑器
- **设计目标**: 全量重构解析器、序列化器、渲染器、编辑器，确保所有图表按标准形式识别和渲染，编辑功能完整完善
- **触发原因**: 手动测试发现所有图表未按标准形式识别和渲染，编辑功能残次，全是简化实现

## 背景与问题诊断

### 当前项目核心问题

经子 Agent 独立审查，确认以下问题：

#### P0 架构缺陷（数据流转断裂）
1. **sequenceDiagram 块和注释 round-trip 丢失** — 解析器提取 `metadata.blocks`/`metadata.notes`，序列化器完全忽略，代码→画布→代码丢失数据
2. **mindmap 新增节点无 parentId** — `addNodeFromLibrary` 不设置 parentId，新增节点永远是根节点，无法构建思维导图层级
3. **architecture 分组编辑 UI 完全缺失** — 解析器和序列化器都支持分组，但用户无法通过 UI 创建/修改分组

#### 解析层简化（11 处）
1. architecture 解析器仅正则匹配 group/service/-->，缺 junction/alignment/icon
2. timeline 解析器仅正则匹配 title/时间段:事件，缺 section/LR-TD 方向/多事件同行
3. quadrantChart 解析器缺 classDef、坐标范围强制 [0,1]
4. xychart 解析器缺 vertical/horizontal 方向、accTitle/accDescr
5. flowchart 解析器依赖 @crafter/mermaid-parser，需修补 parallelogram/---o/---x
6. sequence 解析器箭头仅 4 种，缺 <<->> 双向、-) point、带圆点变体、autonumber/activate/deactivate
7. class 解析器关系类型映射简化，缺 annotation/note/click
8. er 解析器基数仅 4 种，缺 MD_PARENT
9. mindmap 解析器形状仅 6 种，缺 ::icon()/:::class
10. state 解析器复用 FlowchartAST，缺 fork/join/concurrent/note
11. gantt 解析器缺 dateFormat/axisFormat/tickInterval/includes/excludes/todayMarker

#### 渲染层简化
1. 节点形状仅 14 种，官方 70+ 种
2. 边样式仅 8 种，官方 12+ 种（缺 thick-line/o--o/x--x/~~~）
3. 布局仅 dagre，官方有 dagre/cose-bilkent/swimlane/elk/tidy-tree
4. 数据图表用 SVG 硬编码，官方用 D3 scale/axis

#### 测试缺失
- 11 种非 flowchart 图表类型的解析器/序列化器无单元测试
- 编辑器组件几乎无测试
- E2E 仅覆盖 flowchart

### 官方实现关键发现

- **官方 mermaid v11.15.0**：jison + Langium 双轨解析，纯 SVG 渲染（D3 + dagre-d3），70+ 形状，12+ 边类型，5+ 布局算法
- **官方 mermaid-live-editor**：Svelte 5 + Monaco，**仅代码→SVG 单向渲染**，无反向编辑能力
- **当前项目差异化**：React Flow 双向编辑（代码↔画布），WebSocket 多端同步，MCP AI 集成

## L0 决策记录表

| 序号 | 时间戳 | 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|------|--------|--------|-------|-------|-------|----------|----------|
| 1 | 08:25 | 解析器技术路线 | 自研 jison 移植 | 官方 @mermaid-js/parser | 保留 @crafter/mermaid-parser + 扩展 | **方案A** | 控制力最强，从官方移植 jison 文件自行编译维护，消除第三方库缺陷 |
| 2 | 08:25 | 渲染技术路线 | 纯 SVG（D3） | 保留 React Flow + 扩展 | 混合渲染 | **方案B** | 保留 React Flow 双向编辑核心能力，扩展节点形状到 70+，自行实现 D3 scale/axis 等价能力 |
| 3 | 08:25 | 布局算法策略 | 仅 dagre | 引入 cose-bilkent/elk | 按图表类型选择最佳布局 | **方案C**（隐含） | 按图表类型选择最佳布局，mindmap 用 cose-bilkent，flowchart/class/er/state 用 dagre，architecture 用 fcose |
| 4 | 08:25 | 重构范围与节奏 | 按层全量重写 | 分模块重构 | 渐进式重构 | **方案B** | 按图表类型逐个重构，每个类型完整闭环（解析+序列化+渲染+编辑+测试），可中途验证 |
| 5 | 08:25 | 数据模型策略 | 保留 CanvasState 联合类型 | 对齐官方 LayoutData 抽象 | 双模型 | **方案A**（隐含） | 保留 CanvasState 联合类型作为编辑模型，渲染时按需转换 |
| 6 | 08:25 | 测试策略 | 严格 TDD | 实现后补测试 | 关键路径 TDD | **方案D：行为验证测试** | 用户明确否定 TDD（"先写检测文件在不在，文件不在就红灯有什么意思"），采用行为验证测试：round-trip 等价测试、官方示例对照测试、边界场景测试、编辑操作测试 |

### 测试策略方案D：行为验证测试（用户指定）

**核心原则**：测试必须能真正发现问题，不能是"检测文件存在性"的无意义测试。

**测试类型**：
1. **Round-trip 等价测试** — 代码→画布→代码 必须语义等价（非字符级等价）
2. **官方示例对照测试** — 用官方 `mermaid-develop/packages/examples/src/examples/*.ts` 的标准代码验证解析/序列化/渲染正确性
3. **边界场景测试** — 空画布、非法语法、特殊字符、超长标签、嵌套结构
4. **编辑操作测试** — 增删改节点/边后，序列化结果必须符合 Mermaid 语法规范
5. **形状/边类型覆盖测试** — 每种形状/边类型至少 1 个测试用例

**不写**：
- 检测文件存在性的测试
- 检测函数是否返回 defined 的无意义断言
- mock 核心逻辑的测试
- 测试实现细节的测试

## 模块划分方案表

基于用户决策（方案B 分模块重构 + 方案A jison 移植 + 方案B React Flow 扩展），采用以下模块划分：

**v2 修订**：pie 和 architecture 从 Langium 改为手写解析器（消除方案冲突，减少依赖）

| 模块 | 名称 | 内容 | 依赖 |
|------|------|------|------|
| M0 | 基础设施 | jison 编译流程、手写解析器基础、完整类型系统、测试框架、删除旧实现 | 无 |
| M1 | flowchart | jison 解析器 + 序列化器 + 70+ 形状渲染 + 完整编辑 + 测试 | M0 |
| M2 | sequenceDiagram | jison 解析器 + 序列化器（含 blocks/notes/activate）+ 专用渲染 + 完整编辑 + 测试 | M0 |
| M3 | classDiagram | jison 解析器 + 序列化器（含 namespace/annotation/note）+ 专用渲染 + 完整编辑 + 测试 | M0 |
| M4 | erDiagram | jison 解析器 + 序列化器（含 MD_PARENT）+ 专用渲染 + 完整编辑 + 测试 | M0 |
| M5 | stateDiagram | jison 解析器 + 序列化器（含 fork/join/concurrent/note）+ 专用渲染 + 完整编辑 + 测试 | M0 |
| M6 | mindmap | jison 解析器 + 序列化器（含 icon/class）+ cose-bilkent 布局 + 层级编辑 + 测试 | M0 |
| M7 | architecture | 手写解析器 + 序列化器（含 junction/alignment/icon）+ fcose 布局 + 分组编辑 + 测试 | M0 |
| M8 | gantt | jison 解析器 + 序列化器（含完整配置）+ 专用渲染 + 完整编辑 + 测试 | M0 |
| M9 | pie | 手写解析器 + 序列化器 + 专用渲染 + 完整编辑 + 测试 | M0 |
| M10 | timeline | jison 解析器 + 序列化器（含 section/方向）+ 专用渲染 + 完整编辑 + 测试 | M0 |
| M11 | quadrantChart | jison 解析器 + 序列化器（含 classDef）+ 专用渲染 + 完整编辑 + 测试 | M0 |
| M12 | xychart | jison 解析器 + 序列化器（含 orientation）+ 专用渲染 + 完整编辑 + 测试 | M0 |
| M13 | 集成验证 | 跨类型切换、E2E 测试、官方示例对照、性能验证 | M1-M12 |

### 模块执行顺序

```
M0（基础设施）→ M1（flowchart）→ M2（sequence）→ M3（class）→ M4（er）
→ M5（state）→ M6（mindmap）→ M7（architecture）→ M8（gantt）
→ M9（pie）→ M10（timeline）→ M11（quadrant）→ M12（xychart）
→ M13（集成验证）
```

**顺序依据**：
1. flowchart 最复杂且是其他图类型的基础（节点/边形状系统）
2. sequence/class/er/state 是图结构类型的核心，复用 flowchart 的形状系统
3. mindmap/architecture 需要特殊布局算法
4. gantt/pie/timeline/quadrant/xychart 是数据图表，独立性强
5. 集成验证最后

## 设计总览

待 L1 模块设计完成后填充
