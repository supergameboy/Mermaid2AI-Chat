# 可复用节点库设计文档

## 状态

[已执行]

## 背景

当前节点库实现存在以下问题：

1. **数据与 UI 耦合**：`node-library.tsx` 内按图表类型硬编码了多份形状列表（`FLOWCHART_SHAPES`、`SHAPES_BY_TYPE`），没有统一的节点描述抽象。
2. **图标渲染不一致**：节点库使用 `ShapePreview` 渲染真实 SVG 形状作为图标，但 28px 小尺寸下部分形状（如 `text`、`doublecircle`、`subroutine`）存在居中、比例或可读性问题。
3. **位置逻辑混乱**：
   - 点击节点库按钮添加节点时，位置使用 `Math.random()` 随机生成，结果不可预期。
   - 拖拽/双击创建节点时，位置偏移写死为 `x -= 70, y -= 25`，与节点实际尺寸无关，导致节点中心并未对齐鼠标。
4. **特殊类型处理分散**：`architecture`、`mindmap` 等类型的节点在节点库中只暴露简单 shape，实际创建逻辑却分散在 `graph-canvas.tsx` 的多个 `if` 分支中，难以维护和复用。

本次改造目标是把节点库抽象为一套**可复用的节点模板系统**，统一描述图标、形状、显示标签、排序、适用图类型和默认尺寸，并修正所有添加节点的位置计算。

## 设计目标

1. **统一模板抽象**：新增 `NodeTemplate` 类型，所有节点类型由模板注册表描述，节点库只负责渲染。
2. **修正图标**：`ShapePreview` 在 28px 下居中、比例正确；特殊形状（如 `text`）提供合理占位。
3. **修正位置**：
   - 点击节点库按钮：节点出现在当前 viewport 中心。
   - 拖拽到画布：节点中心对齐鼠标释放位置。
   - 双击画布：节点中心对齐鼠标双击位置。
   - 所有位置计算使用节点实际尺寸（`computeNodeDimensions`），移除硬编码偏移和随机数。
4. **保留特殊逻辑**：`architecture`、`mindmap` 等类型的语义化创建逻辑仍保留，但入口统一通过模板分发。
5. **可复用导出**：模板类型和注册表函数从 `@mermaid2aichat/editor` 导出，供 `web-editor` / `vscode-extension` 消费。

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/components/node-templates.ts` | 新增 | 定义 `NodeTemplate` 类型、默认模板数据、注册表查询函数 | editor |
| `packages/editor/src/components/node-library.tsx` | 修改 | 从模板注册表读取列表，按 `order` 排序，渲染修正后的图标 | editor |
| `packages/editor/src/components/shape-preview.tsx` | 修改 | 修正 28px 下图标的居中、比例；处理 `text` 等无路径形状 | editor |
| `packages/editor/src/graph-canvas.tsx` | 修改 | `addNodeFromLibrary`/`onDrop`/`onCanvasDoubleClick` 统一使用模板和尺寸计算落点 | editor |
| `packages/editor/src/index.ts` | 修改 | 导出 `NodeTemplate` 类型和模板注册表函数 | editor |
| `docs/design/restore-drop-position.md` | 修改 | 状态改为 `[有冲突]`，补充本设计文档链接（因为本方案会进一步修正落点偏移） | design |

## 调用路径

### 当前（有缺陷）

```
用户点击节点库按钮
  → NodeLibrary.onClick(shape)
  → onAddNode(shape)
  → graph-canvas.addNodeFromLibrary
    → 硬编码随机位置 Math.random()
    → applyCanvasChange({ ..., calculations: { layout: true } })
      → layoutWithDagre 覆盖所有节点位置

用户拖拽节点到画布
  → NodeLibrary.onDragStart(shape)
  → graph-canvas.onDrop
    → screenToFlowPosition 计算位置
    → 硬编码偏移 x -= 70, y -= 25
    → applyCanvasChange({ ..., calculations: { subgraphs: true } })

用户双击画布
  → graph-canvas.onCanvasDoubleClick
    → screenToFlowPosition 计算位置
    → 硬编码偏移 x -= 70, y -= 25
    → applyCanvasChange({ ..., calculations: { subgraphs: true } })
```

### 目标

```
用户点击节点库按钮
  → NodeLibrary.onClick(template)
  → onAddNode(template.type)
  → graph-canvas.addNodeFromLibrary
    → getTemplate(template.type, diagramType)
    → computeNodeDimensions(template.type, defaultLabel) 计算尺寸
    → reactFlow.getViewport() + 容器尺寸 → 计算 viewport 中心
    → 节点左上角 = 中心 - 尺寸/2
    → applyCanvasChange({ ..., calculations: { subgraphs: true } })
      → recalculateSubgraphSizes 仅重算子图尺寸

用户拖拽节点到画布
  → NodeLibrary.onDragStart(template.type)
  → graph-canvas.onDrop
    → screenToFlowPosition 计算鼠标位置
    → computeNodeDimensions(shape, defaultLabel) 计算尺寸
    → 节点左上角 = 鼠标位置 - 尺寸/2
    → applyCanvasChange({ ..., calculations: { subgraphs: true } })

用户双击画布
  → graph-canvas.onCanvasDoubleClick
    → screenToFlowPosition 计算鼠标位置
    → computeNodeDimensions('rect', defaultLabel) 计算尺寸
    → 节点左上角 = 鼠标位置 - 尺寸/2
    → applyCanvasChange({ ..., calculations: { subgraphs: true } })
```

## 接口签名

### 1. `NodeTemplate`

```typescript
import type { MermaidShapeType, GraphDiagramType } from '@mermaid2aichat/serializer';

/**
 * 节点模板 — 描述节点库中一个可复用节点类型
 *
 * 一个模板可被多个 diagramType 共用；同一 shape 在不同 diagramType 下
 * 可对应不同的显示标签和排序。
 */
export interface NodeTemplate {
  /** 模板唯一标识，对应 MermaidShapeType 或各图类型的节点类型 */
  type: MermaidShapeType;

  /** 节点库中显示的名称 */
  label: string;

  /**
   * 排序权重，越小越靠前。
   * 用于控制节点库中模板的前后顺序，常用形状放前面。
   */
  order: number;

  /** 该模板适用的图类型列表 */
  diagramTypes: GraphDiagramType[];

  /**
   * 默认尺寸（可选）。
   - 若提供，点击添加时先用此尺寸计算 viewport 中心落点；
   - 若未提供，使用 computeNodeDimensions(type, defaultLabel) 动态计算。
   */
  defaultSize?: { width: number; height: number };

  /**
   * 图标渲染模式（预留扩展）。
   * - 'shape-preview': 使用 ShapePreview 渲染真实形状 SVG（当前唯一实现）
   */
  iconMode: 'shape-preview';
}
```

### 2. 模板注册表 API

```typescript
/**
 * 所有内置节点模板
 */
export const NODE_TEMPLATES: NodeTemplate[];

/**
 * 获取指定图类型可用的模板列表，已按 order 升序排序
 */
export function getTemplatesForDiagramType(
  diagramType: GraphDiagramType,
): NodeTemplate[];

/**
 * 获取指定图类型下的单个模板
 */
export function getTemplate(
  type: MermaidShapeType,
  diagramType: GraphDiagramType,
): NodeTemplate | undefined;

/**
 * 判断某 shape 在指定图类型下是否有对应模板
 */
export function isTemplateSupported(
  type: MermaidShapeType,
  diagramType: GraphDiagramType,
): boolean;
```

### 3. `NodeLibrary` Props 更新

```typescript
interface NodeLibraryProps {
  diagramType: DiagramType;
  /** 添加节点回调（保持签名不变，降低外部改动成本） */
  onAddNode: (shape: MermaidShapeType, icon?: string) => void;
}
```

> 说明：`onAddNode` 签名不变，NodeLibrary 内部根据 `diagramType` 和 `template.type` 调用即可。

### 4. `ShapePreview` 增强

```typescript
export interface ShapePreviewProps {
  shape: MermaidShapeType;
  size?: number;
  color?: string;
  fill?: string;
}
```

行为增强：
- 对 `text` 形状，渲染居中的 `"T"` 文本占位，而不是空白 SVG。
- 对圆形/双圆等 shape，确保 path 在 `size x size` 画布内居中，四周保留 2px 内边距。
- 对子程序（`subroutine`）等带装饰线的形状，装饰线也按比例缩放，避免超出边界。

### 5. `graph-canvas.tsx` 位置计算辅助函数

```typescript
/**
 * 计算新节点左上角位置，使其中心对齐给定 flow 坐标
 */
function centerNodeAt(
  shape: MermaidShapeType,
  label: string,
  center: { x: number; y: number },
): { x: number; y: number };

/**
 * 计算当前 viewport 中心对应的 flow 坐标
 */
function getViewportCenterFlowPosition(
  reactFlow: ReactFlowInstance,
  container: HTMLElement,
): { x: number; y: number };
```

## 关键决策

### 决策 1：是否按类别分组展示节点库？

- **选项 A**：按语义分组（基本形状、流程、数据/文档等）。
  - 优点：结构清晰。
  - 缺点：增加视觉层级，与当前简洁风格不一致。
- **选项 B**：保持平铺列表，按 `order` 排序。
  - 优点：简单直接，与现有 UI 一致。
  - 缺点：长列表时不够清晰。
- **选择 B（已确认）**：本次保持平铺，通过 `order` 把常用形状前置。

### 决策 2：节点库图标使用真实形状 SVG 还是语义化图标？

- **选项 A**：真实形状 SVG 预览。
  - 优点：与画布渲染完全一致。
  - 缺点：复杂形状在小尺寸下可读性差。
- **选项 B**：语义化图标（Lucide/FontAwesome）。
  - 优点：识别度高。
  - 缺点：需要维护 shape → icon 的映射，可能与真实形状不一致。
- **选择 A（已确认）**：继续使用 `ShapePreview` 渲染真实形状，但修正居中/比例问题。

### 决策 3：点击添加节点时是否触发全量 dagre 布局？

- **选项 A**：触发 `layout: true`，让 dagre 自动摆放。
  - 优点：节点不会重叠。
  - 缺点：覆盖用户手动布局，且与设计目标“viewport 中心”冲突。
- **选项 B**：使用 `calculations: { subgraphs: true }`，保留位置，仅重算子图尺寸。
  - 优点：尊重用户视口，不破坏现有布局。
  - 缺点：节点可能与其他节点重叠，但用户可手动调整。
- **选择 B（已确认）**：与 [恢复拖拽/双击节点自由位置设计文档](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/restore-drop-position.md) 保持一致，仅做 subgraphs 重算。

### 决策 4：特殊类型（architecture/mindmap）是否纳入模板系统？

- **选项 A**：完全统一，模板包含创建工厂函数，取代 `graph-canvas.tsx` 中的特殊分支。
  - 优点：高度统一。
  - 缺点：工厂函数会引入 diagramType 特定逻辑，增加模板复杂度。
- **选项 B**：模板只描述“库中展示什么”，创建逻辑仍由 `graph-canvas.tsx` 根据 `diagramType` 和 `shape` 分发。
  - 优点：模板保持简单纯粹；特殊类型的语义化创建逻辑保留在画布层。
  - 缺点：未完全消除 `graph-canvas.tsx` 中的特殊分支。
- **选择 B（推荐）**：节点模板负责“可复用展示”，创建语义仍由画布层负责，避免过度设计。

## 测试策略

1. **单元测试**：在 `packages/editor` 中为 `node-templates.ts` 补充测试：
   - 每个 `GraphDiagramType` 至少有一个模板。
   - `getTemplatesForDiagramType` 返回的列表按 `order` 升序。
   - `getTemplate` 对不存在的组合返回 `undefined`。
2. **类型检查**：运行 `pnpm typecheck`。
3. **手动验证**：
   - 切换不同 diagramType，节点库显示对应模板。
   - 点击节点库按钮，新节点出现在 viewport 中心。
   - 拖拽节点到画布，节点中心对齐鼠标释放位置。
   - 双击画布，节点中心对齐鼠标双击位置。
   - 在包含 subgraph 的 flowchart 中新增节点，subgraph 尺寸保持正确。

## 风险与回退

| 风险 | 影响 | 缓解措施 |
|------|------|----------|
| `ShapePreview` 修正后部分旧形状视觉变化 | 低 | 仅影响节点库图标，不影响画布渲染 |
| viewport 中心计算依赖 React Flow 实例和容器尺寸 | 中 | 使用 `reactFlow.getViewport()` 和 `canvasContainerRef` 获取可靠值；若获取失败，回退到固定坐标 `(100, 100)` |
| 点击添加节点可能与其他节点重叠 | 低 | 用户可手动拖拽调整，符合自由放置设计 |
| 模板注册表导出后外部可能依赖具体顺序 | 低 | 明确模板顺序由 `order` 决定，不保证数组原始顺序 |

## 评审记录

- 2026-06-25：用户确认抽象为可配置模板、继续用 SVG 形状预览、viewport 中心/鼠标中心落点、平铺列表按 order 排序。
