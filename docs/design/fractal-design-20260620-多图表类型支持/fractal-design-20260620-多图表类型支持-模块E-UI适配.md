# 模块E — UI 适配（工具栏/节点库/属性面板）

## 模块信息

- **所属批次**: 第一批
- **开始时间**: 2026-06-20 15:30:00
- **职责**: 适配 UI 组件以支持多图表类型，移除导出按钮
- **关键文件**: `packages/editor/src/components/`

## L1 设计分析

### 核心设计问题

1. **工具栏适配**: 移除导出按钮，增加图表类型显示，方向选择仅 flowchart 显示
2. **节点库适配**: 不同图表类型可用的节点形状不同，需动态显示
3. **属性面板适配**: 不同图表类型的节点/边属性不同，需动态显示

## 设计方案：按 diagramType 动态渲染

### 1. 工具栏改造

```typescript
// components/toolbar.tsx
interface ToolbarProps {
  diagramType: DiagramType;          // 新增：当前图表类型
  direction?: FlowchartDirection;     // flowchart 专用
  onDirectionChange?: (dir: FlowchartDirection) => void;
  mermaidCode: string;
  connectionMode: ConnectionMode;
  onConnectionModeChange: (mode: ConnectionMode) => void;
  // 移除：onExport（导出按钮删除）
}

const DIAGRAM_TYPE_LABELS: Record<DiagramType, string> = {
  flowchart: '流程图',
  sequenceDiagram: '时序图',
  classDiagram: '类图',
  erDiagram: 'ER图',
  mindmap: '思维导图',
  stateDiagram: '状态图',
  architecture: '架构图',
  gantt: '甘特图',
  pie: '饼图',
  timeline: '时间线',
  quadrantChart: '四象限图',
  xychart: '坐标图',
};

export function Toolbar({ diagramType, direction, onDirectionChange, mermaidCode, connectionMode, onConnectionModeChange }: ToolbarProps) {
  // 复制代码（保留）
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(mermaidCode);
    } catch {
      // 剪贴板 API 不可用时静默失败
    }
  };

  return (
    <div className="toolbar">
      {/* 图表类型显示（只读） */}
      <div className="toolbar-section">
        <span className="toolbar-label">类型:</span>
        <span className="diagram-type-badge">{DIAGRAM_TYPE_LABELS[diagramType]}</span>
      </div>

      {/* 方向选择 — 仅 flowchart 显示 */}
      {diagramType === 'flowchart' && direction && onDirectionChange && (
        <div className="toolbar-section">
          <span className="toolbar-label">方向:</span>
          <select
            value={direction}
            onChange={(e) => onDirectionChange(e.target.value as FlowchartDirection)}
            className="toolbar-select"
            title="切换流程图方向并重新布局"
          >
            {DIRECTIONS.map((dir) => (
              <option key={dir} value={dir}>{dir}</option>
            ))}
          </select>
        </div>
      )}

      {/* 连线模式 — 仅图结构类型显示 */}
      {isGraphDiagramType(diagramType) && (
        <div className="toolbar-section">
          <span className="toolbar-label">连线:</span>
          <select
            value={connectionMode}
            onChange={(e) => onConnectionModeChange(e.target.value as ConnectionMode)}
            className="toolbar-select"
            title="选择节点连线模式"
          >
            <option value="direction">按方向</option>
            <option value="nearest">就近</option>
          </select>
        </div>
      )}

      <div className="toolbar-section">
        <h1 className="toolbar-title">Mermaid2AIChat</h1>
      </div>

      <div className="toolbar-section toolbar-actions">
        <button type="button" className="toolbar-btn" onClick={handleCopy} title="复制 Mermaid 代码到剪贴板">
          复制代码
        </button>
        {/* 导出按钮已移除 */}
      </div>
    </div>
  );
}
```

**变更点**:
- ✅ 移除 `handleExport` 函数和导出按钮
- ✅ 新增 `diagramType` prop 和类型显示
- ✅ 方向选择仅 flowchart 显示
- ✅ 连线模式仅图结构类型显示

### 2. 节点库适配

```typescript
// components/node-library.tsx
interface NodeLibraryProps {
  diagramType: DiagramType;  // 新增
  onAddNode: (shape: MermaidShapeType) => void;
}

// 按图表类型定义可用形状
const SHAPES_BY_TYPE: Record<GraphDiagramType, { type: MermaidShapeType; label: string; icon: string }[]> = {
  flowchart: [
    // 现有 14 种形状
    { type: 'rect', label: '矩形', icon: '▭' },
    { type: 'rounded', label: '圆角', icon: '▢' },
    // ... 全部 14 种
  ],
  sequenceDiagram: [
    // 参与者类型
    { type: 'rect', label: '参与者', icon: '📦' },
    { type: 'rounded', label: 'Actor', icon: '👤' },
  ],
  classDiagram: [
    { type: 'rect', label: '类', icon: '📋' },
  ],
  erDiagram: [
    { type: 'rect', label: '实体', icon: '🗄' },
  ],
  mindmap: [
    { type: 'rect', label: '默认', icon: '◯' },
    { type: 'rounded', label: '圆角', icon: '⬭' },
    { type: 'circle', label: '圆形', icon: '○' },
    { type: 'hexagon', label: '六边形', icon: '⬡' },
  ],
  stateDiagram: [
    { type: 'rect', label: '状态', icon: '▭' },
    { type: 'circle', label: '起始/结束', icon: '●' },
    { type: 'diamond', label: '选择', icon: '◇' },
  ],
  architecture: [
    { type: 'rect', label: '服务', icon: '▭' },
    { type: 'rounded', label: '组件', icon: '▢' },
  ],
};

export function NodeLibrary({ diagramType, onAddNode }: NodeLibraryProps) {
  // 数据图表类型不显示节点库
  if (isChartDiagramType(diagramType)) {
    return null;
  }

  const shapes = SHAPES_BY_TYPE[diagramType as GraphDiagramType] ?? [];

  return (
    <div className="node-library">
      <h3 className="library-title">节点库</h3>
      <div className="node-list">
        {shapes.map((shape) => (
          <button
            key={shape.type}
            className="node-item"
            draggable
            onDragStart={(e) => handleDragStart(e, shape.type)}
            onClick={() => onAddNode(shape.type)}
            title={`点击添加或拖拽到画布：${shape.label}`}
          >
            <span className="node-icon">{shape.icon}</span>
            <span className="node-label">{shape.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
```

### 3. 属性面板适配

```typescript
// components/property-panel.tsx
interface PropertyPanelProps {
  diagramType: DiagramType;  // 新增
  selectedNode: MermaidNode | null;
  selectedEdge: MermaidEdge | null;
  onUpdateNode: (id: string, data: Partial<MermaidNode['data']>) => void;
  onUpdateEdge: (id: string, data: Partial<MermaidEdge['data']>) => void;
}

export function PropertyPanel({ diagramType, selectedNode, selectedEdge, onUpdateNode, onUpdateEdge }: PropertyPanelProps) {
  // 数据图表类型不显示属性面板（或显示专用属性）
  if (isChartDiagramType(diagramType)) {
    return <ChartPropertyPanel diagramType={diagramType} />;
  }

  return (
    <div className="property-panel">
      {selectedNode && (
        <NodePropertyEditor
          node={selectedNode}
          diagramType={diagramType}
          onUpdate={onUpdateNode}
        />
      )}
      {selectedEdge && (
        <EdgePropertyEditor
          edge={selectedEdge}
          diagramType={diagramType}
          onUpdate={onUpdateEdge}
        />
      )}
    </div>
  );
}

// 节点属性编辑器（按 diagramType 显示不同字段）
function NodePropertyEditor({ node, diagramType, onUpdate }: {
  node: MermaidNode;
  diagramType: DiagramType;
  onUpdate: (id: string, data: Partial<MermaidNode['data']>) => void;
}) {
  return (
    <div>
      {/* 通用字段：标签 */}
      <Field label="标签">
        <input value={node.data.label} onChange={(e) => onUpdate(node.id, { label: e.target.value })} />
      </Field>

      {/* flowchart: 形状选择 */}
      {diagramType === 'flowchart' && (
        <Field label="形状">
          <ShapeSelector value={node.data.shape} onChange={(shape) => onUpdate(node.id, { shape })} />
        </Field>
      )}

      {/* classDiagram: 成员编辑 */}
      {diagramType === 'classDiagram' && (
        <MemberEditor members={node.data.members ?? []} onChange={(members) => onUpdate(node.id, { members })} />
      )}

      {/* erDiagram: 属性编辑 */}
      {diagramType === 'erDiagram' && (
        <AttributeEditor attributes={node.data.attributes ?? []} onChange={(attributes) => onUpdate(node.id, { attributes })} />
      )}

      {/* stateDiagram: 状态类型 */}
      {diagramType === 'stateDiagram' && (
        <Field label="状态类型">
          <select value={node.data.nodeKind ?? 'normal'} onChange={(e) => onUpdate(node.id, { nodeKind: e.target.value })}>
            <option value="normal">普通状态</option>
            <option value="start">起始状态</option>
            <option value="end">结束状态</option>
            <option value="fork">分叉</option>
            <option value="join">汇合</option>
            <option value="choice">选择</option>
          </select>
        </Field>
      )}

      {/* 通用字段：样式 */}
      <StyleEditor style={node.data.style} onChange={(style) => onUpdate(node.id, { style })} />
    </div>
  );
}

// 边属性编辑器（按 diagramType 显示不同字段）
function EdgePropertyEditor({ edge, diagramType, onUpdate }: {
  edge: MermaidEdge;
  diagramType: DiagramType;
  onUpdate: (id: string, data: Partial<MermaidEdge['data']>) => void;
}) {
  return (
    <div>
      {/* 通用字段：标签 */}
      <Field label="标签">
        <input value={edge.data.label ?? ''} onChange={(e) => onUpdate(edge.id, { label: e.target.value })} />
      </Field>

      {/* flowchart: 边样式 */}
      {diagramType === 'flowchart' && (
        <Field label="边样式">
          <EdgeStyleSelector value={edge.data.edgeStyle} onChange={(edgeStyle) => onUpdate(edge.id, { edgeStyle })} />
        </Field>
      )}

      {/* classDiagram: 关系类型 */}
      {diagramType === 'classDiagram' && (
        <Field label="关系类型">
          <select value={edge.data.relationType} onChange={(e) => onUpdate(edge.id, { relationType: e.target.value as ClassRelationType })}>
            <option value="inheritance">继承</option>
            <option value="composition">组合</option>
            <option value="aggregation">聚合</option>
            <option value="association">关联</option>
            <option value="dependency">依赖</option>
            <option value="realization">实现</option>
          </select>
        </Field>
      )}

      {/* erDiagram: 基数 */}
      {diagramType === 'erDiagram' && (
        <CardinalityEditor cardinality={edge.data.cardinality} onChange={(cardinality) => onUpdate(edge.id, { cardinality })} />
      )}

      {/* sequenceDiagram: 消息类型 */}
      {diagramType === 'sequenceDiagram' && (
        <Field label="消息线型">
          <select
            value={edge.data.messageType?.line ?? 'solid'}
            onChange={(e) => onUpdate(edge.id, { messageType: { ...edge.data.messageType!, line: e.target.value as 'solid' | 'dashed' } })}
          >
            <option value="solid">实线</option>
            <option value="dashed">虚线</option>
          </select>
        </Field>
      )}
    </div>
  );
}

// === 辅助组件类型定义（实现时定义具体组件）===
interface FieldProps { label: string; children: React.ReactNode; }
function Field({ label, children }: FieldProps) { /* 实现时定义 */ return <div><label>{label}</label>{children}</div>; }

interface ShapeSelectorProps { value: MermaidShapeType; onChange: (shape: MermaidShapeType) => void; }
function ShapeSelector({ value, onChange }: ShapeSelectorProps) { /* 实现时定义 */ return null; }

interface MemberEditorProps { members: NodeMember[]; onChange: (members: NodeMember[]) => void; }
function MemberEditor({ members, onChange }: MemberEditorProps) { /* 实现时定义 */ return null; }

interface AttributeEditorProps { attributes: NodeAttribute[]; onChange: (attributes: NodeAttribute[]) => void; }
function AttributeEditor({ attributes, onChange }: AttributeEditorProps) { /* 实现时定义 */ return null; }

interface StyleEditorProps { style?: NodeStyle; onChange: (style?: NodeStyle) => void; }
function StyleEditor({ style, onChange }: StyleEditorProps) { /* 实现时定义 */ return null; }

interface EdgeStyleSelectorProps { value: MermaidEdgeStyle; onChange: (style: MermaidEdgeStyle) => void; }
function EdgeStyleSelector({ value, onChange }: EdgeStyleSelectorProps) { /* 实现时定义 */ return null; }

interface CardinalityEditorProps { cardinality?: { from: ERCardinality; to: ERCardinality }; onChange: (c: { from: ERCardinality; to: ERCardinality }) => void; }
function CardinalityEditor({ cardinality, onChange }: CardinalityEditorProps) { /* 实现时定义 */ return null; }
```

## 数据流转

```
Canvas 接收 syncCanvas (含 diagramType)
  → 传递 diagramType 给 Toolbar/NodeLibrary/PropertyPanel
  → 各组件根据 diagramType 动态渲染
  → 用户交互 → onCanvasEdit → 更新 CanvasState（diagramType 不变）
```

## 总结检验

- [ ] 导出按钮已移除
- [ ] 工具栏显示当前图表类型
- [ ] 方向选择仅 flowchart 显示
- [ ] 节点库按图表类型显示可用形状
- [ ] 属性面板按图表类型显示对应字段
- [ ] 数据图表类型有专用属性面板
