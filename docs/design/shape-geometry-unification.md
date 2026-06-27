# 形状几何统一与 Handle 偏移修复设计文档

## 状态

[已执行]

## 背景

当前画布节点渲染存在 5 类问题：

1. **path-generators.ts 与官方 mermaid 几何不一致**：circle/diamond/hexagon/cylinder/stadium/document/subroutine/note 等形状的几何公式与 `mermaid-develop/.../shapes/` 官方实现不符
2. **node-size.ts 尺寸公式与官方几何不匹配**：circle 用 `max(w,h)`，diamond 非正方形，hexagon offset 错误
3. **shape-boundary.ts 已创建但未被 flowchart-node.tsx 接入**：Handle 全部在矩形边缘，非矩形形状连线起止点偏离实际边缘（M1 文档 `[未执行]` 遗留）
4. **shape-preview.tsx 与画布渲染不一致**：用 `CENTERED_SHAPES` 硬编码列表区分，预览尺寸计算与 `computeNodeDimensions` 不一致
5. **节点标准分散**：path-generators / node-size / shape-boundary / shape-preview 各自维护形状分类，无统一元数据

本次改造目标：引入统一 `ShapeGeometry` 模型，对齐官方 mermaid 几何，统一缩略图与画布渲染，纠正 Handle 偏移。

## 官方几何公式参考（neo look 默认）

### 关键公式

| 形状 | 尺寸公式 | 关键参数 |
|------|---------|---------|
| rect | `w = bbox.w + 32, h = bbox.h + 24` | paddingX=16, paddingY=12 |
| rounded | 同 rect | `radius = themeVariables.radius ?? 5` |
| stadium | `h = bbox.h + 24, w = bbox.w + h/4 + 40` | `r = h/2` |
| subroutine | `w = bbox.w + 16 + 28, h = bbox.h + 12` | `FRAME_WIDTH=8` |
| cylinder | `w = bbox.w + 24, rx=w/2, ry=rx/(2.5+w/50), h = bbox.h + 24 + ry` | ry 公式 |
| circle | `r = bbox.w/2 + 32`（基于宽度） | 正圆 |
| doublecircle | `outerR = bbox.w/2 + 16, innerR = outerR - 12` | gap=12 |
| diamond | `s = (bbox.w + bbox.h), w=h=s` | **正方形菱形** |
| hexagon | `h = bbox.h + 70, m = h/3.5, w = bbox.w + 2*m + 32` | m 基于高度 |
| document | `w = bbox.w + 32, h = bbox.h + 24, waveAmp = h/4, finalH = h + waveAmp` | 正弦波底 |
| note | 普通矩形 `w = bbox.w + pad*2` | 无折角 |

### Handle 偏移原则

- 矩形类形状（rect/rounded/subroutine/cylinder 等）：Handle 在容器边缘，偏移 0
- 圆形（circle/doublecircle）：容器 = 直径 + pad*2，圆居中，Handle 需偏移 pad 到圆边界
- 菱形（diamond）：正方形菱形顶点在容器边缘，偏移 0
- 六边形（hexagon）：左右 Handle 需偏移到六边形边中点
- 椭圆（ellipse/stadium）：顶部/底部 Handle 在椭圆顶点（y=pad），左右 Handle 在椭圆边缘

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/nodes/flowchart/shapes/shape-geometry.ts` | 新增 | 统一形状几何模型：尺寸公式 + path 生成 + handle 偏移 + 形状分类 | editor |
| `packages/editor/src/nodes/flowchart/shapes/path-generators.ts` | 重写 | 基于官方几何公式生成 SVG path | editor |
| `packages/editor/src/nodes/flowchart/shapes/node-size.ts` | 重写 | 基于官方尺寸公式计算节点尺寸 | editor |
| `packages/editor/src/nodes/flowchart/shapes/shape-boundary.ts` | 重写 | 基于真实几何计算 Handle 偏移 | editor |
| `packages/editor/src/nodes/flowchart/shapes/shape-component.tsx` | 修改 | 适配新模型，使用 ShapeGeometry 计算 path/尺寸/pad | editor |
| `packages/editor/src/nodes/flowchart/flowchart-node.tsx` | 修改 | 接入 shape-boundary，Handle 按 shape 几何偏移 | editor |
| `packages/editor/src/components/shape-preview.tsx` | 重写 | 复用统一模型，移除 CENTERED_SHAPES 硬编码 | editor |

## 调用路径

### 数据流（目标）

```
MermaidShapeType + label
  → ShapeGeometryRegistry[shape]
    → computeSize(label) → { width, height, pathWidth, pathHeight, pad }
    → generatePath(pathWidth, pathHeight) → SVG path d
    → generateDecorations(pathWidth, pathHeight) → ShapeDecoration[]
    → getHandleOffsets(width, height) → { top, bottom, left, right }

画布渲染:
  FlowchartNodeComponent
    → ShapeRenderer (使用 computeSize + generatePath + generateDecorations)
    → Handle (使用 getHandleOffsets 应用 style.transform)

缩略图渲染:
  ShapePreview
    → ShapeGeometryRegistry[shape]
    → 使用同一套 computeSize + generatePath（固定尺寸预览）
```

## 接口签名

### 1. ShapeGeometry（统一形状几何模型）

```typescript
/** 形状几何模型 — 集中定义一个形状的尺寸、path、handle 偏移 */
export interface ShapeGeometry {
  /** 形状分类，决定渲染方式和 handle 偏移策略 */
  category: 'rect' | 'circle' | 'diamond' | 'hexagon' | 'ellipse' | 'stadium' | 'polygon' | 'cylinder' | 'custom';
  /** 是否矩形类（path 充满容器，handle 偏移为 0） */
  isRectLike: boolean;
  /** 根据文本边界框计算节点完整尺寸 */
  computeSize: (bbox: TextBBox) => NodeSizeResult;
  /** 生成 SVG path d 字符串 */
  generatePath: (width: number, height: number) => string;
  /** 生成额外装饰元素（如 cylinder 顶部椭圆） */
  generateDecorations?: (width: number, height: number) => ShapeDecoration[];
  /** 计算 Handle 偏移量（相对于容器边缘） */
  getHandleOffsets: (width: number, height: number) => HandleOffsets;
}

/** 文本边界框 */
export interface TextBBox {
  width: number;
  height: number;
}

/** 节点尺寸结果 */
export interface NodeSizeResult {
  width: number;       // 容器宽度
  height: number;      // 容器高度
  pathWidth: number;   // path 绘制区域宽度
  pathHeight: number;  // path 绘制区域高度
  pad: number;         // path 相对容器的内边距
}

/** Handle 偏移量 */
export interface HandleOffsets {
  top: { x: number; y: number };
  bottom: { x: number; y: number };
  left: { x: number; y: number };
  right: { x: number; y: number };
}
```

### 2. 注册表 API

```typescript
/** 形状几何注册表 */
export const shapeGeometryRegistry: Partial<Record<MermaidShapeType, ShapeGeometry>>;

/** 获取形状几何定义 */
export function getShapeGeometry(shape: MermaidShapeType): ShapeGeometry;
```

### 3. 兼容 API（保持外部接口不变）

```typescript
// path-generators.ts 保留导出
export function getShapeDefinition(shape: MermaidShapeType): ShapeDefinition | undefined;
export const shapeRegistry: Partial<Record<MermaidShapeType, ShapeDefinition>>;

// node-size.ts 保留导出
export function computeNodeDimensions(shape: MermaidShapeType, label: string): NodeSizeResult;
export function computeNodeSize(shape: MermaidShapeType, label: string): { width: number; height: number };

// shape-boundary.ts 保留导出
export function getShapeBoundary(shape: MermaidShapeType, width: number, height: number): ShapeBoundary;
```

## 关键决策

### 决策 1：菱形改为正方形（对齐官方）

- 官方 `question.ts`：`s = w + h`，菱形是正方形（宽=高=s）
- 当前实现：非正方形菱形（宽高比与文本一致）
- **决策**：改为正方形，对齐官方

### 决策 2：圆形基于宽度计算半径（对齐官方）

- 官方 `circle.ts`：`r = bbox.width/2 + 32`（neo），基于宽度
- 当前实现：`r = max(w,h)/2`，基于 max(w,h)
- **决策**：改为基于宽度，正圆

### 决策 3：Handle 通过 style.transform 偏移

- React Flow Handle 的 `position` 只接受 Position 枚举
- 通过 `style={{ transform: 'translate(x, y)' }}` 偏移到形状真实边界
- **决策**：接入 style.transform 偏移

### 决策 4：统一模型替代分散分类

- 移除 `CENTERED_SHAPES`（shape-preview.tsx）
- 移除 `computeShapeDimensions` 中的 switch case（node-size.ts）
- 移除 `getShapeBoundary` 中的 switch case（shape-boundary.ts）
- 所有分类集中到 `ShapeGeometry.category` 和 `isRectLike`
- **决策**：引入 ShapeGeometry 统一模型

## 评审记录

- 2026-06-27：用户确认完整对齐官方几何、接入 style.transform 偏移、范围聚焦形状几何+Handle+缩略图
- 2026-06-27：实现完成，三端 typecheck 通过（editor/web-editor/vscode-extension），editor build 成功
  - shape-geometry.ts：统一模型建立，46 个形状全部定义 getHandleOffsets
  - path-generators/node-size/shape-boundary：兼容层委托完成
  - shape-component.tsx：适配 getShapeGeometry + estimateTextBBox
  - flowchart-node.tsx：接入 Handle 偏移（POSITION_TO_OFFSET_KEY + handleOffsetToTransform）
  - shape-preview.tsx：复用统一模型，移除 CENTERED_SHAPES/BORDERLESS_SHAPES
  - 修复 4 个预先存在的几何 BUG：
    - makeDatastore 装饰元素重复且缺少底边线
    - stacked-document computeSize 与 generatePath waveAmp 不一致
    - tagged-document computeSize 与 generatePath waveAmp 不一致
    - flag computeSize 与 generatePath waveAmp 不一致
