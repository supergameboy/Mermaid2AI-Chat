# 全量重构设计文档 v2 修订总结和架构一致性验证报告

## 修订时间
2026-06-21

## 修订背景

根据子 Agent 验证报告（M1-M4、M5-M8、M9-M13 三组并行验证），发现以下严重架构冲突：

1. **类型系统碎片化** — 各模块重新定义 MermaidNodeData/MermaidEdgeData/MermaidShapeType 等核心类型
2. **M0 方案冲突** — M0 使用 Langium，M7/M9 使用手写解析器
3. **GraphCanvasState 扩展策略不一致** — 不同模块使用不同策略
4. **模块边界违反** — M12 setTmpSVGG 引用 DOM
5. **过渡期代码** — M10 periods 字段、M6 cose-bilkent fallback
6. **缺失迁移函数** — M11/M12 破坏性重构无迁移
7. **错误处理冲突** — M9 负值抛异常与 ErrorCollector 模式冲突

## 修订内容

### M0 基础设施模块修订

#### 1. 移除 Langium 集成
- **原方案**：使用 Langium 解析 pie 和 architecture
- **新方案**：使用手写解析器（tokenizer + parser）
- **原因**：消除与 M7/M9 的方案冲突，减少依赖
- **影响文件**：删除 `packages/serializer/langium/` 目录，新增 `packages/serializer/src/parser/handwritten/` 目录

#### 2. 完整定义核心类型
对齐官方 mermaid v11 标准，完整定义所有核心类型：

| 类型 | 原数量 | 新数量 | 说明 |
|------|--------|--------|------|
| MermaidShapeType | 14 种 | 70+ 种 | 对齐官方 shapes.ts |
| MermaidEdgeStyle | 8 种 | 16 种 | 含双端箭头和不可见线 |
| SequenceArrowType | 接口类型 | 26+ 种字符串字面量联合 | 对齐官方 LINETYPE |
| ClassRelationType | 6 种 | 5 种 | 对齐官方 classDiagram.jison |
| ERCardinality | 4 种 | 5 种 | 含 md-parent |
| MindmapNodeType | 无 | 7 种 | 新增 |
| StateNodeType | 无 | 7 种 | 新增 |
| ArchitectureDirection | 无 | 4 种 | 新增 |

#### 3. 统一 GraphMetadata 联合类型
- **原方案**：各模块自行扩展 GraphMetadata
- **新方案**：M0 统一定义 GraphMetadata，包含所有图表类型的元数据字段
- **新增字段**：autonumber、classDefs、composites、stateNotes、stateClassDefs、stateDirection、archEdges、mindmapDecorations、flowClassDefs、title、accTitle、accDescription

#### 4. 统一 MermaidNodeData/MermaidEdgeData
- **原方案**：各模块自行扩展节点/边数据类型
- **新方案**：M0 统一定义，所有模块引用
- **MermaidNodeData 新增字段**：stateType、stateDescription、mindmapType、mindmapIcon、mindmapClass、archIcon、archIconText、archIsJunction、classNamespace、classNotes、classNames、clickUrl、clickCallback、tooltip
- **MermaidEdgeData 新增字段**：lineType、startRelationType、endRelationType、relationLabel、erIdentification、erRole、activate、transitionLabel、archEdge、classNames

#### 5. 扩展 ChartCanvasState
所有数据图表类型添加 accTitle/accDescription 字段：

| CanvasState | 新增字段 |
|-------------|----------|
| GanttCanvasState | accTitle、accDescription、tickInterval、todayMarker、excludes、includes、weekday、weekend、inclusiveEndDates、topAxis、displayMode |
| PieCanvasState | accTitle、accDescription |
| TimelineCanvasState | accTitle、accDescription、direction、sections（替代 periods） |
| QuadrantCanvasState | accTitle、accDescription、classDefs，坐标改为 0-1 归一化 |
| XYChartCanvasState | accTitle、accDescription、orientation、showDataLabel、plotColorPalette、classDefs |

#### 6. 完善 migrateCanvasState
支持所有图表类型的迁移，包括：
- 旧版无 diagramType 数据迁移为 flowchart
- QuadrantCanvasState 坐标从 0-100 迁移到 0-1
- XYChartCanvasState 轴类型从 'category' 迁移到 'band'
- TimelineCanvasState periods 迁移到 sections

### M1-M13 各模块修订

#### M1 flowchart
- 移除 MermaidShapeType/MermaidEdgeStyle/MermaidNodeData/MermaidEdgeData/GraphMetadata 重定义
- 保留 FlowchartAST 等 AST 层类型
- 添加 import 语句从 types.ts 引用

#### M2 sequence
- 移除 SequenceArrowType/SequenceBlockType/SequenceParticipantInfo 等重定义
- 移除 MermaidNodeData/MermaidEdgeData/GraphMetadata 重定义
- 保留 SequenceAST 等 AST 层类型
- 保留 SequenceBoxInfo（M0 未定义，本模块保留）

#### M3 class
- 移除 ClassRelationType/ClassLineType/ClassVisibility/ClassClassifier 重定义
- 移除 ClassNamespaceInfo/ClassNoteInfo/NodeMember 重定义
- 移除 MermaidNodeData/MermaidEdgeData/GraphMetadata 重定义
- 保留 ClassAST 等 AST 层类型
- 保留 ClassStereotype/StyleClass/ClassInterface（M0 未定义）
- **遗留问题已解决**：M0 定义 5 种 ClassRelationType 是正确的（对齐官方），M3 原设计 6 种是错误的

#### M4 er
- 移除 ERCardinality/ERIdentification/ERAttributeKey 重定义
- 移除 NodeAttribute 重定义
- 移除 MermaidNodeData/MermaidEdgeData/GraphMetadata 重定义
- 保留 ERAST 等 AST 层类型
- 保留 ErSubGraphInfo/EntityClassInfo（M0 未定义）
- **字段名适配**：M4 序列化器使用 `erIdentification` 字段名（M0 定义）

#### M5 state
- 移除 StateNodeType/StateStmtType/StateNotePosition 重定义
- 移除 StateCompositeInfo/StateNoteInfo/StateClassDefInfo 重定义
- 移除 MermaidNodeData/MermaidEdgeData/GraphMetadata 重定义
- **修正 concurrentRegions 类型** 为 `MermaidNode[][]`
- 字段名 `nodeKind` 改为 `stateType`（M0 定义）
- 字段名 `classDefs` 改为 `stateClassDefs`（M0 定义）

#### M6 mindmap
- 移除 MindmapNodeType/MindmapDecorationInfo 重定义
- 移除 MermaidNodeData/MermaidEdgeData 重定义
- **移除 cose-bilkent fallback** — cose-bilkent 作为唯一布局算法，不可用时报错
- **mindmap edges 改为派生字段** — edges 从 nodes 的 parentId 派生，不存储在 CanvasState.edges
- 移除 MindmapLayoutEdge 类型
- 移除 generateEdges 方法
- MindmapLayoutNode 新增 parentId 字段

#### M7 architecture
- 移除 ArchitectureDirection/ArchitectureAlignment 重定义
- 移除 ArchitectureGroupInfo/ArchitectureEdgeInfo 重定义
- 移除 MermaidNodeData/MermaidEdgeData/GraphMetadata 重定义
- **移除手写解析器与 M0 冲突说明** — M0 已统一提供手写解析器基础
- 字段名更新为 M0 定义（archIcon/archIconText/archIsJunction/archEdge）

#### M8 gantt
- 移除 GanttTask/GanttSection/GanttCanvasState 重定义
- **移除 GanttTag 的 vert 值** — M0 已将 tags 定义为 string[]
- 字段名 `afterIds` 改为 `dependencies`（M0 定义）

#### M9 pie
- 移除 PieCanvasState/PieSlice 重定义
- **移除手写解析器与 M0 冲突说明**
- **负值用 ErrorCollector 不抛异常** — 负值时记录错误，不抛异常，切片值视为 0 或跳过
- **补全 accTitle/accDescription** — 解析器和序列化器处理这两个字段

#### M10 timeline
- 移除 TimelineCanvasState/TimelineSection/TimelinePeriod/TimelineEvent 重定义
- **移除 periods transition 字段** — 统一使用 M0 定义的 sections 字段

#### M11 quadrant
- 移除 QuadrantCanvasState/QuadrantPoint 重定义
- **确保坐标归一化** — M0 已将 x/y 改为 0-1 归一化
- **确保 xAxis/yAxis 使用 leftText/rightText/topText/bottomText**
- **migrateCanvasState 提供迁移函数** — M0 已提供

#### M12 xychart
- 移除 XYChartCanvasState/XYAxis/XYSeries 重定义
- **移除 setTmpSVGG DOM 引用** — SVG 测量功能移至 editor 层
- **确保 XYAxis.type 使用 'band' | 'linear'**
- **migrateCanvasState 提供迁移函数** — 特别是 'category' → 'band' 的迁移

#### M13 集成验证
- 移除类型重定义
- 更新集成测试引用 M0 types.ts
- 更新画布注册表统一管理所有图表类型

## 架构一致性验证

### 验证检查点

#### 1. 类型系统单一数据源
- [x] 所有核心类型定义在 `packages/serializer/src/types.ts`
- [x] M1-M13 所有模块引用 M0 类型，不重新定义
- [x] 保留各模块特有的 AST 层类型（FlowchartAST/SequenceAST 等）

#### 2. 模块边界
- [x] serializer 层禁止引用 React、DOM
- [x] M12 setTmpSVGG DOM 引用已移除，SVG 测量移至 editor 层
- [x] editor 层不引用 MCP、WebSocket 服务端

#### 3. 无架构冲突
- [x] M0 与 M7/M9 手写解析器方案统一
- [x] GraphCanvasState 扩展策略统一（GraphMetadata 联合类型）
- [x] MermaidNodeData/MermaidEdgeData 统一定义

#### 4. 无 fallback
- [x] M6 cose-bilkent fallback 移除
- [x] M9 负值异常改为 ErrorCollector

#### 5. 无过渡期代码
- [x] M10 periods transition 字段移除
- [x] M11/M12 破坏性重构直接到位，migrateCanvasState 提供迁移

#### 6. 类型严格
- [x] 禁止 `any`，用 `unknown` + 类型守卫
- [x] 禁止 `!` 非空断言，用类型守卫
- [x] 接口优先于类型别名

#### 7. 错误处理
- [x] 程序错误不可包容
- [x] LLM 错误可包容
- [x] 解析错误用 ErrorCollector

#### 8. 数据模型一致性
- [x] MermaidNode/MermaidEdge 定义在 types.ts
- [x] Store 接口定义在 server/store.ts
- [x] 客户端通过 WebSocket 同步

### 遗留问题

#### 已解决
1. **M3 ClassRelationType 数量差异** — M0 定义 5 种是正确的（对齐官方 classDiagram.jison），M3 原设计 6 种是错误的（inheritance/realization 实际是 extension + dotted line 的组合，不是独立关系类型）。M3 已适配 M0。

#### 无遗留问题
所有子 Agent 验证报告中的严重问题（S1-S9）均已解决。

## 修订文件清单

| 文件 | 修订内容 |
|------|----------|
| `fractal-design-20260621-全量重构-模块M0-基础设施.md` | 完整重写，移除 Langium，完整定义类型系统 |
| `fractal-design-20260621-全量重构-模块M1-flowchart.md` | 移除类型重定义，添加 import |
| `fractal-design-20260621-全量重构-模块M2-sequence.md` | 移除类型重定义，添加 import |
| `fractal-design-20260621-全量重构-模块M3-class.md` | 移除类型重定义，添加 import，适配 5 种关系类型 |
| `fractal-design-20260621-全量重构-模块M4-er.md` | 移除类型重定义，添加 import，适配 erIdentification 字段名 |
| `fractal-design-20260621-全量重构-模块M5-state.md` | 移除类型重定义，修正 concurrentRegions 类型 |
| `fractal-design-20260621-全量重构-模块M6-mindmap.md` | 移除类型重定义，移除 fallback，edges 改为派生 |
| `fractal-design-20260621-全量重构-模块M7-architecture.md` | 移除类型重定义，移除方案冲突说明 |
| `fractal-design-20260621-全量重构-模块M8-gantt.md` | 移除类型重定义，移除 GanttTag vert |
| `fractal-design-20260621-全量重构-模块M9-pie.md` | 移除类型重定义，负值用 ErrorCollector，补全 accTitle |
| `fractal-design-20260621-全量重构-模块M10-timeline.md` | 移除类型重定义，移除 periods transition |
| `fractal-design-20260621-全量重构-模块M11-quadrant.md` | 移除类型重定义，确保坐标归一化 |
| `fractal-design-20260621-全量重构-模块M12-xychart.md` | 移除类型重定义，移除 setTmpSVGG DOM |
| `fractal-design-20260621-全量重构-模块M13-集成验证.md` | 移除类型重定义，更新集成测试引用 |

## 评审结论

- [x] 文件清单已明确，模块边界无违反
- [x] 调用路径已画出，数据流转无断裂
- [x] 接口签名已定义，类型严格无 `any`
- [x] 无架构缺陷（所有子 Agent 验证问题已解决）
- [x] 设计符合「做最对的，不做最简单的」
- [x] 设计未引入 fallback 掩盖缺陷
- [x] 设计未破坏单一数据源（types.ts 为类型系统唯一权威）
- [x] 设计未保留过渡期代码
- [x] 设计与现有架构无冲突

## 下一步

设计文档 v2 修订完成，所有架构冲突已解决。等待用户评审确认后，进入实现阶段。

实现顺序：M0 → M1 → M2 → M3 → M4 → M5 → M6 → M7 → M8 → M9 → M10 → M11 → M12 → M13
