# subgraph 样式应用修复设计文档

## 状态
[未执行]

## 背景

### 问题现象

用户在 Mermaid 源码中对 subgraph 写 `style` 语句，画布不应用：

```
subgraph Start[开始]
  A[获取当前时间]
  ...
end
style Start fill:#e1f5fe
```

源码层 `style Start fill:#e1f5fe` 已写入，但画布上 Start 子图仍保持默认灰色，未变为浅蓝色。

### 根因分析（全链路追踪结论）

经过对 `packages/serializer` 解析层 + `packages/editor` 应用层的全链路追踪：

| 链路环节 | 普通节点 | subgraph 节点 |
|---------|---------|--------------|
| parse → `data.styles` | ✅ [style-converter.ts:221-230](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/serializer/src/converter/flowchart/style-converter.ts#L221-L230) | ✅ 同一路径，无 isSubgraph 过滤 |
| 前向引用合并 | ✅ [registry.ts:211-227](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/serializer/src/converter/registry.ts#L211-L227) | ✅ 同一路径 |
| buildCanvas → `data.style` | ✅ [registry.ts:739-789](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/serializer/src/converter/registry.ts#L739-L789) | ✅ `mergeNodeStyles` 无 isSubgraph 过滤 |
| serialize round-trip | ✅ [style-serializer.ts:72-84](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/serializer/src/serializer/flowchart/style-serializer.ts#L72-L84) | ✅ 同一路径，无 isSubgraph 检查 |
| **渲染层读取 `data.style`** | ✅ [flowchart-node.tsx:136](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/nodes/flowchart/flowchart-node.tsx#L136) → ShapeRenderer | ❌ **断点1**：[subgraph-node.tsx:67-130](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/nodes/flowchart/subgraph-node.tsx#L67-L130) 硬编码三个颜色常量 |
| **属性面板编辑入口** | ✅ [property-panel.tsx:357](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/components/property-panel.tsx#L357) NodeStyleEditor | ❌ **断点2+3**：[property-panel.tsx:269-285](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/components/property-panel.tsx#L269-L285) 路由到 SubgraphEditor，无样式 UI |

**结论**：解析层与序列化层对 subgraph style 的处理完整正确，round-trip 无损。断点完全集中在渲染层和编辑层。

### 断点详情

**断点1（核心，P1 业务代码问题）**：`SubgraphNodeComponent` 完全不读取 `data.style`

```typescript
// subgraph-node.tsx:49-51
const DEFAULT_BORDER_COLOR = '#676767';
const DEFAULT_BG_COLOR = 'rgba(135, 131, 120, 0.1)';
const DEFAULT_TITLE_BG = 'rgba(135, 131, 120, 0.2)';

// subgraph-node.tsx:90, 107, 108
backgroundColor: DEFAULT_BG_COLOR,           // ← 硬编码，忽略 data.style?.fill
backgroundColor: DEFAULT_TITLE_BG,           // ← 硬编码
border: `1px solid ${borderColor}`,          // ← borderColor 来自 selected ? SELECTED : DEFAULT，忽略 data.style?.stroke
```

数据已就绪：`mergeNodeStyles`（[registry.ts:747-749](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/serializer/src/converter/registry.ts#L747-L749)）对所有节点调用，subgraph 的 `data.style` 已正确填充。

**断点2（P2 业务代码问题）**：PropertyPanel 把 subgraph 路由到 SubgraphEditor，绕过 NodeStyleEditor

[property-panel.tsx:269-285](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/components/property-panel.tsx#L269-L285) subgraph 节点提前 return，无法到达第 357 行的 `<NodeStyleEditor />`。

**断点3（P2 业务代码问题）**：SubgraphEditor 缺少样式编辑 UI

[subgraph-editor.tsx:105-271](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/packages/editor/src/components/flowchart/subgraph-editor.tsx#L105-L271) 仅编辑标题/方向/成员，无 fill/stroke/color 输入控件。

### 用户期望

`style subgraphId fill:#xxx` 应该让整个 subgraph 区域（包括标题栏）变为 fill 色，与 [Mermaid 官方行为](https://mermaid.js.org/syntax/flowchart.html#styling) 一致。

## 设计目标

1. **渲染层修复**：SubgraphNodeComponent 读取 `data.style`，将 fill/stroke/color/strokeWidth 应用到 DOM
2. **编辑层修复**：SubgraphEditor 提供样式编辑入口，用户可通过属性面板修改 subgraph 的 fill/stroke/color
3. **默认视觉保留**：未设置 style 时保留当前默认视觉（标题栏比内容区深以做区分）
4. **显式 style 跟随 Mermaid 官方**：设置了 fill 时，整个 subgraph（含标题栏）同色，靠分隔线区分标题与内容
5. **不引入 fallback**：解析层已正确，不动；只修渲染层与编辑层

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/nodes/flowchart/subgraph-node.tsx` | 修改 | 读取 `data.style` 应用到 DOM（容器背景/边框/标题文字/标题栏背景） | `packages/editor` |
| `packages/editor/src/components/node-style-editor.tsx` | 新增 | 从 property-panel.tsx 提取 NodeStyleEditor 为独立公共组件，供普通节点和 subgraph 节点共用 | `packages/editor` |
| `packages/editor/src/components/property-panel.tsx` | 修改 | 移除内部 NodeStyleEditor 定义，改用从 node-style-editor.tsx 导入 | `packages/editor` |
| `packages/editor/src/components/flowchart/subgraph-editor.tsx` | 修改 | 嵌入 NodeStyleEditor 提供样式编辑入口，适配 onChange 接口 | `packages/editor` |

## 调用路径

### 渲染路径（修复后）

```
MermaidNode(isSubgraph=true, data.style 已由 mergeNodeStyles 填充)
  → SubgraphNodeComponent
    → 读取 data.style.{fill, stroke, color, strokeWidth}
    → 容器 div: backgroundColor = fill ?? DEFAULT_BG_COLOR
                  border = `${strokeWidth ?? 1}px solid ${selected ? SELECTED : (stroke ?? DEFAULT_BORDER_COLOR)}`
    → 标题栏 div: backgroundColor = fill ?? DEFAULT_TITLE_BG（设了 fill 时与内容区同色）
                    color = color ?? '#333'
                    borderBottom = 同容器 border
  → 用户视觉感知：fill 应用到整个 subgraph 区域
```

### 编辑路径（修复后）

```
用户点击 subgraph 节点
  → PropertyPanel
    → isSubgraphNode(node) === true
    → 渲染 SubgraphEditor（保留现有路由）
      → 嵌入 NodeStyleEditor（新增）
        → 用户改 fill 色
        → NodeStyleEditor.onUpdate(node.id, { style: {...node.data.style, fill: newValue} })
        → SubgraphEditor 适配：onChange({ data: { ...subgraph.data, style: {...} } })
        → PropertyPanel.onUpdateNodeFull(node.id, updates)
        → 更新 CanvasState
        → 序列化层 serializeNodeStyles 输出 `style subgraphId fill:#xxx`
```

## 接口签名

### 新增：`packages/editor/src/components/node-style-editor.tsx`

从 property-panel.tsx 原样提取，不改签名：

```typescript
import type { MermaidNode, NodeStyle } from '@mermaid2aichat/serializer';

export interface NodeStyleEditorProps {
  /** 当前编辑的节点（普通节点或 subgraph 节点） */
  node: MermaidNode;
  /** 更新节点 data 的部分字段（与 PropertyPanel.onUpdate 签名一致） */
  onUpdate: (id: string, data: Partial<MermaidNode['data']>) => void;
}

/** 节点样式编辑器 — fill / stroke / color 三色 + 重置按钮，普通节点与 subgraph 共用 */
export declare function NodeStyleEditor(props: NodeStyleEditorProps): JSX.Element;
```

### 修改：`packages/editor/src/components/flowchart/subgraph-editor.tsx`

Props 不变，仅新增内部适配函数把 NodeStyleEditor 的 `(id, data)` 调用适配为 SubgraphEditor 的 `onChange(Partial<MermaidNode>)`：

```typescript
// 新增内部适配函数（不暴露为公共 API）
const handleStyleUpdate = (id: string, data: Partial<MermaidNode['data']>) => {
  // id 参数忽略（SubgraphEditor 已知当前 subgraph）；保持接口签名一致便于 NodeStyleEditor 复用
  onChange({ data: { ...subgraph.data, ...data } });
};

// JSX 嵌入位置：在「方向」与「成员节点列表」之间，保持「样式」紧邻视觉属性
<NodeStyleEditor node={subgraph} onUpdate={handleStyleUpdate} />
```

### 修改：`packages/editor/src/nodes/flowchart/subgraph-node.tsx`

无新增公共 API。组件内部读取 `data.style`：

```typescript
// 渲染时计算样式
const fill = data.style?.fill;
const stroke = data.style?.stroke;
const color = data.style?.color;
const strokeWidth = data.style?.strokeWidth ?? 1;

const borderColor = selected
  ? SELECTED_BORDER_COLOR
  : (stroke ?? DEFAULT_BORDER_COLOR);
const borderWidth = strokeWidth;
const backgroundColor = fill ?? DEFAULT_BG_COLOR;
const titleColor = color ?? '#333';
const titleBg = fill ?? DEFAULT_TITLE_BG;  // 设了 fill 时标题栏与内容区同色（Mermaid 官方行为）
```

## 评审检查点

- [x] 设计是否符合「做最对的，不做最简单的」—— 修复渲染层 + 编辑层两环，不只修渲染
- [x] 设计是否引入 fallback 掩盖缺陷 —— 否，解析层正确不动，只修渲染层与编辑层断点
- [x] 设计是否破坏单一数据源 —— 否，`data.style` 仍是样式唯一来源
- [x] 设计是否保留过渡期代码 —— 否，直接到位
- [x] 设计是否与现有架构冲突 —— 否，复用 NodeStyleEditor 与现有 onUpdate 接口
- [x] 模块边界无违反 —— 全部改动在 `packages/editor` 内部

## 评审记录

- 评审时间：待评审
- 评审结论：待用户确认
- 修订历史：无
