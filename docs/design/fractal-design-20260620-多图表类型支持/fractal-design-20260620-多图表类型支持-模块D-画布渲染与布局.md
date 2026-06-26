# 模块D — 画布渲染与布局

## 模块信息

- **所属批次**: 第一批（图结构7种）+ 第二批（数据图表5种）
- **开始时间**: 2026-06-20 15:25:00
- **职责**: 根据 diagramType 选择对应渲染器，支持可视化编辑
- **关键文件**: `packages/editor/src/canvas.tsx`, `nodes/`, `edges/`, `specialized/`

## L1 设计分析

### 核心设计问题

1. **渲染分发**: 如何根据 diagramType 选择 React Flow 渲染或专用渲染器？
2. **图结构类型节点组件**: 7 种图结构类型需要不同的节点组件（class 成员、er 属性、state 特殊状态等）
3. **数据图表专用渲染器**: 5 种数据图表需要专用 SVG/HTML 渲染器
4. **布局算法**: 不同图表类型需要不同布局算法（dagre/树布局/时间轴/网格）

## 设计方案：渲染器分发 + 类型专用组件

### 渲染架构

```
Canvas 组件
  → 根据 canvas.diagramType 选择渲染器
  → GraphRenderer（React Flow）— 图结构类型
  → SpecializedRenderer（专用 SVG/HTML）— 数据图表类型
```

### 文件清单

```
packages/editor/src/
├── canvas.tsx                      # 主画布，根据 diagramType 分发
├── graph-canvas.tsx                # 图结构类型画布（React Flow）
├── specialized/
│   ├── index.ts                    # 专用渲染器入口
│   ├── gantt-renderer.tsx          # Gantt 甘特图渲染器
│   ├── pie-renderer.tsx            # Pie 饼图渲染器
│   ├── timeline-renderer.tsx       # Timeline 时间线渲染器
│   ├── quadrant-renderer.tsx       # Quadrant 四象限渲染器
│   ├── xychart-renderer.tsx        # XYChart 坐标图渲染器
│   └── shared/
│       ├── chart-layout.ts         # 图表布局辅助
│       └── interaction-helpers.ts  # 交互辅助（拖拽等）
├── nodes/
│   ├── mermaid-nodes.tsx           # flowchart 节点（现有）
│   ├── sequence-nodes.tsx          # sequence 参与者节点
│   ├── class-nodes.tsx             # class 类节点（含成员列表）
│   ├── er-nodes.tsx                # er 实体节点（含属性列表）
│   ├── mindmap-nodes.tsx           # mindmap 节点
│   ├── state-nodes.tsx             # state 状态节点（含特殊状态）
│   ├── architecture-nodes.tsx      # architecture 组件节点
│   └── index.ts                    # 节点类型注册（按 diagramType）
├── edges/
│   ├── mermaid-edge.tsx            # flowchart 边（现有）
│   ├── sequence-edge.tsx           # sequence 消息边（含顺序）
│   ├── class-edge.tsx              # class 关系边（含类型标记）
│   ├── er-edge.tsx                 # er 关系边（含基数标记）
│   └── index.ts                    # 边类型注册（按 diagramType）
└── layouts/
    ├── flowchart-layout.ts         # dagre 布局（现有）
    ├── sequence-layout.ts          # 时序布局（参与者水平 + 消息垂直）
    ├── tree-layout.ts              # 树布局（mindmap）
    └── index.ts                    # 布局注册（按 diagramType）
```

### 主画布分发逻辑

```typescript
// canvas.tsx
export function Canvas(props: CanvasProps) {
  const { syncCanvas } = props;

  // 根据 diagramType 选择渲染器
  if (isGraphCanvasState(syncCanvas)) {
    return <GraphCanvas {...props} />;
  }

  // 数据图表类型
  switch (syncCanvas.diagramType) {
    case 'gantt':
      return <GanttRenderer {...props} />;
    case 'pie':
      return <PieRenderer {...props} />;
    case 'timeline':
      return <TimelineRenderer {...props} />;
    case 'quadrantChart':
      return <QuadrantRenderer {...props} />;
    case 'xychart':
      return <XYChartRenderer {...props} />;
    default: {
      // 穷尽检查：如果新增 ChartDiagramType 未处理，编译时报错
      const _exhaustive: never = syncCanvas;
      throw new Error(`未支持的数据图表类型: ${JSON.stringify(_exhaustive)}`);
    }
  }
}
```

## 图结构类型渲染（GraphCanvas）

### React Flow 配置按类型区分

```typescript
// graph-canvas.tsx
function GraphCanvasInner(props: CanvasProps) {
  const { syncCanvas } = props;
  const diagramType = syncCanvas.diagramType;

  // 根据 diagramType 选择节点/边类型
  const { nodeTypes, edgeTypes } = getGraphTypes(diagramType);
  
  // 根据 diagramType 选择布局算法
  const layoutFn = getLayoutFn(diagramType);

  // 根据 diagramType 配置工具栏选项
  const toolbarConfig = getToolbarConfig(diagramType);

  return (
    <ReactFlow
      nodes={syncCanvas.nodes}
      edges={syncCanvas.edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      // ... 其他配置
    />
  );
}

function getGraphTypes(diagramType: GraphDiagramType) {
  switch (diagramType) {
    case 'flowchart':
      return { nodeTypes: flowchartNodeTypes, edgeTypes: flowchartEdgeTypes };
    case 'sequenceDiagram':
      return { nodeTypes: sequenceNodeTypes, edgeTypes: sequenceEdgeTypes };
    case 'classDiagram':
      return { nodeTypes: classNodeTypes, edgeTypes: classEdgeTypes };
    case 'erDiagram':
      return { nodeTypes: erNodeTypes, edgeTypes: erEdgeTypes };
    case 'mindmap':
      return { nodeTypes: mindmapNodeTypes, edgeTypes: {} };
    case 'stateDiagram':
      return { nodeTypes: stateNodeTypes, edgeTypes: flowchartEdgeTypes };
    case 'architecture':
      return { nodeTypes: architectureNodeTypes, edgeTypes: flowchartEdgeTypes };
    default: {
      // 穷尽检查：如果新增 GraphDiagramType 未处理，编译时报错
      const _exhaustive: never = diagramType;
      throw new Error(`未支持的图结构类型: ${_exhaustive}`);
    }
  }
}
```

### 各图结构类型节点组件设计

#### Sequence 参与者节点
```typescript
// nodes/sequence-nodes.tsx
// 参与者显示为顶部带图标的矩形，下方有生命线
function SequenceParticipantNode({ data, selected }: NodeProps) {
  return (
    <div className="sequence-participant">
      <div className="participant-header">
        {data.participantType === 'actor' ? '👤' : '📦'} {data.label}
      </div>
      <div className="participant-lifeline" />
    </div>
  );
}
```

#### Class 类节点
```typescript
// nodes/class-nodes.tsx
// 类节点显示为三栏：类名 / 属性 / 方法
function ClassNode({ data, selected }: NodeProps) {
  return (
    <div className="class-node">
      <div className="class-header">{data.label}</div>
      <div className="class-members">
        {data.members?.filter(m => !m.isMethod).map(m => (
          <div key={m.name}>{m.visibility} {m.name}: {m.type}</div>
        ))}
      </div>
      <div className="class-methods">
        {data.members?.filter(m => m.isMethod).map(m => (
          <div key={m.name}>{m.visibility} {m.name}(): {m.returnType}</div>
        ))}
      </div>
    </div>
  );
}
```

#### ER 实体节点
```typescript
// nodes/er-nodes.tsx
// 实体节点显示为表格：实体名 / 属性列表（含主键/外键标记）
function EREntityNode({ data, selected }: NodeProps) {
  return (
    <div className="er-entity">
      <div className="entity-header">{data.label}</div>
      <div className="entity-attributes">
        {data.attributes?.map(attr => (
          <div key={attr.name}>
            {attr.keys.includes('PK') && '🔑'} {attr.name}: {attr.type}
          </div>
        ))}
      </div>
    </div>
  );
}
```

#### State 状态节点
```typescript
// nodes/state-nodes.tsx
// 特殊状态：[*] 起始/结束、{{fork}} 分叉、{{join}} 汇合、<<choice>> 选择
function StateNode({ data, selected }: NodeProps) {
  switch (data.nodeKind) {
    case 'start':
    case 'end':
      return <div className="state-terminal">●</div>;
    case 'fork':
    case 'join':
      return <div className="state-bar" />;
    case 'choice':
      return <div className="state-choice">◇</div>;
    default:
      return <div className="state-normal">{data.label}</div>;
  }
}
```

#### Mindmap 节点
```typescript
// nodes/mindmap-nodes.tsx
// 根据 mindmapShape 渲染不同形状
function MindmapNode({ data, selected }: NodeProps) {
  const shapeClass = `mindmap-${data.mindmapShape ?? 'default'}`;
  return <div className={shapeClass}>{data.label}</div>;
}
```

### 布局算法

```typescript
// layouts/index.ts
export function getLayoutFn(diagramType: GraphDiagramType) {
  switch (diagramType) {
    case 'flowchart':
    case 'classDiagram':
    case 'erDiagram':
    case 'stateDiagram':
    case 'architecture':
      return layoutCanvas;  // dagre 布局（现有）
    case 'sequenceDiagram':
      return layoutSequence;  // 自定义：参与者水平 + 消息垂直
    case 'mindmap':
      return layoutMindmap;  // 树布局
    default: {
      // 穷尽检查
      const _exhaustive: never = diagramType;
      throw new Error(`未支持的图结构类型布局: ${_exhaustive}`);
    }
  }
}

// layouts/sequence-layout.ts
function layoutSequence(nodes: MermaidNode[], edges: MermaidEdge[]): { nodes: MermaidNode[]; edges: MermaidEdge[] } {
  // 参与者水平等距排列
  // 消息边按 sequence 顺序垂直排列
  // 生命线从参与者向下延伸
}

// layouts/tree-layout.ts
function layoutMindmap(nodes: MermaidNode[], edges: MermaidEdge[]): { nodes: MermaidNode[]; edges: MermaidEdge[] } {
  // 根据 parentId 构建树
  // 使用 dagre 的树布局或自定义径向布局
}
```

## 数据图表专用渲染器（第二批）

### Gantt 渲染器
```typescript
// specialized/gantt-renderer.tsx
function GanttRenderer({ syncCanvas, onCanvasEdit }: SpecializedProps) {
  // 1. 时间轴：根据 dateFormat 计算时间范围
  // 2. 任务条：按 section 分组，水平排列任务条
  // 3. 交互：拖拽任务条调整时间、点击编辑任务
  // 4. 状态颜色：done(绿)/active(蓝)/crit(红)/milestone(菱形)
}
```

### Pie 渲染器
```typescript
// specialized/pie-renderer.tsx
function PieRenderer({ syncCanvas, onCanvasEdit }: SpecializedProps) {
  // 1. 计算每个 slice 的角度
  // 2. SVG path 绘制扇形
  // 3. 交互：点击扇形编辑标签/数值、拖拽调整比例
  // 4. 图例显示
}
```

### Timeline 渲染器
```typescript
// specialized/timeline-renderer.tsx
function TimelineRenderer({ syncCanvas, onCanvasEdit }: SpecializedProps) {
  // 1. 时间段垂直排列
  // 2. 每个时间段的事件水平/垂直排列
  // 3. 交互：点击添加事件、拖拽调整顺序
}
```

### Quadrant 渲染器
```typescript
// specialized/quadrant-renderer.tsx
function QuadrantRenderer({ syncCanvas, onCanvasEdit }: SpecializedProps) {
  // 1. 绘制四象限网格
  // 2. 象限标题显示在四角
  // 3. 数据点按 x/y 坐标定位
  // 4. 交互：拖拽数据点调整位置、点击编辑标签
}
```

### XYChart 渲染器
```typescript
// specialized/xychart-renderer.tsx
function XYChartRenderer({ syncCanvas, onCanvasEdit }: SpecializedProps) {
  // 1. 绘制坐标轴
  // 2. 根据 series.type 绘制折线/柱状图
  // 3. 交互：拖拽数据点调整数值、点击编辑
}
```

## 数据流转

### 图结构类型
```
syncCanvas (GraphCanvasState)
  → GraphCanvas
  → ReactFlow + 类型专用 nodeTypes/edgeTypes
  → 用户编辑
  → onCanvasEdit(GraphCanvasState)
```

### 数据图表类型
```
syncCanvas (PieCanvasState 等)
  → SpecializedRenderer
  → SVG/HTML 渲染 + 交互
  → 用户编辑
  → onCanvasEdit(PieCanvasState 等)
```

## 总结检验

- [ ] 主画布根据 diagramType 正确分发
- [ ] 7 种图结构类型有专用节点/边组件
- [ ] 5 种数据图表有专用渲染器
- [ ] 布局算法按类型选择
- [ ] 交互编辑支持（拖拽、双击、属性面板）
- [ ] 代码编辑器通用（所有类型共用）
