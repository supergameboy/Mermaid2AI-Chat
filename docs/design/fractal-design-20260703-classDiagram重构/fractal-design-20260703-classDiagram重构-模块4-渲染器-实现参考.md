# classDiagram 重构 — 模块4 渲染器实现参考

## 状态

[未执行] — 实现参考文档，随模块4 设计文档同步更新

## 文档用途

为模块4（渲染器）实现阶段提供 mermaid-develop 仓库的可复用具体值（marker path、arrowTypesMap、CSS 类名清单、颜色变量、classifier 样式等），作为 [模块4 设计文档](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260703-classDiagram重构-模块4-渲染器.md) 的实现补充。

**文档定位**：实现参考，非设计契约。所有接口签名以模块4 设计文档为准，本文档仅提供可直接落地的具体值。

---

## 1. 关系类型数值常量

**来源**：[classDb.ts:500-511](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-develop/packages/mermaid/src/diagrams/class/classDb.ts#L500-L511)

```typescript
/** 线型（lineType 字段） */
export const LINE_TYPE = {
  LINE: 0,        // 实线
  DOTTED_LINE: 1, // 虚线
} as const;

/** 关系类型（relationType1/relationType2 字段） */
export const RELATION_TYPE = {
  AGGREGATION: 0,  // 空心菱形
  EXTENSION: 1,    // 空心三角（继承）
  COMPOSITION: 2,  // 实心菱形
  DEPENDENCY: 3,   // 箭头（依赖）
  LOLLIPOP: 4,     // 圆圈（lollipop）
} as const;
```

**与模块4 设计文档对齐**：`relationType1/relationType2: number | 'none'`（0-4 或 'none'）完全对齐，可直接复用数值映射。

**marker 查找逻辑**：
- `relationType1` → 起点 marker（`marker-start`）
- `relationType2` → 终点 marker（`marker-end`）
- `'none'` → 无 marker

---

## 2. marker SVG path 字符串

**来源**：[markers.js](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-develop/packages/mermaid/src/rendering-util/rendering-elements/markers.js)

### 2.1 官方原始定义（10 个 marker，Start/End 分开）

> 官方 D3 实现中 Start 和 End 的 path 不同（因为 D3 不支持 `auto-start-reverse`），且 Start 版本的 `markerWidth/markerHeight` 用了 190×240 大数值（避免裁剪的 hack）。

| marker | 位置 | path / 元素 | refX | refY | markerWidth | markerHeight | fill |
|--------|------|------------|------|------|-------------|--------------|------|
| **extension**（空心三角） | Start | `M 1,7 L18,13 V 1 Z` | 18 | 7 | 20 | 28 | transparent |
| **extension**（空心三角） | End | `M 1,1 V 13 L18,7 Z` | 1 | 7 | 20 | 28 | transparent |
| **composition**（实心菱形） | Start | `M 18,7 L9,13 L1,7 L9,1 Z` | 18 | 7 | 190 | 240 | lineColor |
| **composition**（实心菱形） | End | `M 18,7 L9,13 L1,7 L9,1 Z` | 1 | 7 | 20 | 28 | lineColor |
| **aggregation**（空心菱形） | Start | `M 18,7 L9,13 L1,7 L9,1 Z` | 18 | 7 | 190 | 240 | transparent |
| **aggregation**（空心菱形） | End | `M 18,7 L9,13 L1,7 L9,1 Z` | 1 | 7 | 20 | 28 | transparent |
| **dependency**（箭头） | Start | `M 5,7 L9,13 L1,7 L9,1 Z` | 6 | 7 | 190 | 240 | lineColor |
| **dependency**（箭头） | End | `M 18,7 L9,13 L14,7 L9,1 Z` | 13 | 7 | 20 | 28 | lineColor |
| **lollipop**（圆圈） | Start | `<circle cx="7" cy="7" r="6"/>` | 13 | 7 | 190 | 240 | transparent |
| **lollipop**（圆圈） | End | `<circle cx="7" cy="7" r="6"/>` | 1 | 7 | 190 | 240 | transparent |

**关键发现**：
- aggregation 和 composition 的 path **完全相同**（`M 18,7 L9,13 L1,7 L9,1 Z`），区别仅在 fill（transparent vs lineColor）
- lollipop 是 `<circle>` 元素，不是 `<path>`
- Start 版本的 markerWidth=190/markerHeight=240 是 mermaid 的 hack（避免 D3 裁剪），React Flow 实现中不需要

### 2.2 React Flow 实现建议（10 个 marker，对齐模块4 设计文档）

模块4 设计文档已确认"扩展为 10 个 marker（5 种 × Start/End）"。React Flow 中可在 `<svg><defs>` 中渲染 marker 定义：

```typescript
// packages/editor/src/class-markers.tsx（建议文件名）

import type { ReactNode } from 'react';

/** marker 常量：所有 marker 的 viewBox 统一为 '0 0 20 14'，markerWidth=20, markerHeight=14 */
const MARKER_DIM = {
  refY: 7,
  markerWidth: 20,
  markerHeight: 14,
  orient: 'auto',  // Start 用 'auto-start-reverse' 可统一 path，但设计文档要求 10 个，保留分开
} as const;

/** 5 种 marker 的 path/circle 数据 */
interface MarkerShape {
  readonly type: 'extension' | 'composition' | 'aggregation' | 'dependency' | 'lollipop';
  readonly startPath: string;   // Start 版本 path（朝左）
  readonly endPath: string;     // End 版本 path（朝右）
  readonly startRefX: number;
  readonly endRefX: number;
  readonly fill: 'transparent' | 'lineColor';  // 'lineColor' 表示用边线颜色填充
  readonly isCircle: boolean;   // lollipop 用 <circle>，其他用 <path>
}

const MARKER_SHAPES: readonly MarkerShape[] = [
  {
    type: 'extension',
    startPath: 'M 1,7 L18,13 V 1 Z',
    endPath: 'M 1,1 V 13 L18,7 Z',
    startRefX: 18,
    endRefX: 1,
    fill: 'transparent',
    isCircle: false,
  },
  {
    type: 'composition',
    startPath: 'M 18,7 L9,13 L1,7 L9,1 Z',
    endPath: 'M 18,7 L9,13 L1,7 L9,1 Z',
    startRefX: 18,
    endRefX: 1,
    fill: 'lineColor',
    isCircle: false,
  },
  {
    type: 'aggregation',
    startPath: 'M 18,7 L9,13 L1,7 L9,1 Z',
    endPath: 'M 18,7 L9,13 L1,7 L9,1 Z',
    startRefX: 18,
    endRefX: 1,
    fill: 'transparent',
    isCircle: false,
  },
  {
    type: 'dependency',
    startPath: 'M 5,7 L9,13 L1,7 L9,1 Z',
    endPath: 'M 18,7 L9,13 L14,7 L9,1 Z',
    startRefX: 6,
    endRefX: 13,
    fill: 'lineColor',
    isCircle: false,
  },
  {
    type: 'lollipop',
    startPath: '',  // circle 用 cx/cy/r，不用 path
    endPath: '',
    startRefX: 13,
    endRefX: 1,
    fill: 'transparent',
    isCircle: true,
  },
];

/** 渲染 10 个 marker 定义到 <defs> */
export function renderClassMarkerDefinitions(): ReactNode {
  return MARKER_SHAPES.flatMap((shape) => {
    const variants = [
      { suffix: 'Start' as const, refX: shape.startRefX, path: shape.startPath },
      { suffix: 'End' as const, refX: shape.endRefX, path: shape.endPath },
    ];
    return variants.map((v) => (
      <marker
        key={`class-${shape.type}-${v.suffix}`}
        id={`class-${shape.type}-${v.suffix}`}
        refX={v.refX}
        refY={MARKER_DIM.refY}
        markerWidth={MARKER_DIM.markerWidth}
        markerHeight={MARKER_DIM.markerHeight}
        orient={MARKER_DIM.orient}
        markerUnits="userSpaceOnUse"
      >
        {shape.isCircle ? (
          <circle
            cx="7"
            cy="7"
            r="6"
            fill={shape.fill === 'transparent' ? 'transparent' : 'var(--class-edge-stroke)'}
            stroke="var(--class-edge-stroke)"
            strokeWidth="1"
          />
        ) : (
          <path
            d={v.path}
            fill={shape.fill === 'transparent' ? 'transparent' : 'var(--class-edge-stroke)'}
            stroke="var(--class-edge-stroke)"
            strokeWidth="1"
          />
        )}
      </marker>
    ));
  });
}

/** marker id 查找：relationType 数值 → marker id */
export function getMarkerId(
  relationType: number | 'none',
  position: 'start' | 'end',
): string | undefined {
  if (relationType === 'none') return undefined;
  const typeMap: Record<number, string> = {
    0: 'aggregation',
    1: 'extension',
    2: 'composition',
    3: 'dependency',
    4: 'lollipop',
  };
  const type = typeMap[relationType];
  if (!type) return undefined;
  const suffix = position === 'start' ? 'Start' : 'End';
  return `class-${type}-${suffix}`;
}
```

### 2.3 优化方案（可选，用 auto-start-reverse 减少到 5 个 marker）

React Flow 支持 `orient: 'auto-start-reverse'`，可让 Start marker 自动翻转 End path，从而只需 5 个 marker 定义：

```typescript
// 优化方案：5 个 marker，用 orient='auto-start-reverse'，refX 设为 path 右端
// marker-start 和 marker-end 都引用同一个 marker id
// 注意：lollipop 是对称的（circle），无需翻转
```

> **建议**：实现阶段优先用 2.2 的 10 个 marker 方案（与设计文档对齐），如果发现性能或维护问题再考虑 2.3 优化方案。

---

## 3. arrowTypesMap 映射

**来源**：[edgeMarker.ts:39-56](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-develop/packages/mermaid/src/rendering-util/rendering-elements/edgeMarker.ts#L39-L56)

```typescript
/**
 * arrow 类型 → marker type + fill 策略映射。
 * 
 * fill: true  → marker 染色时同时设置 stroke 和 fill（实心）
 * fill: false → marker 染色时只设置 stroke，fill 保持 transparent（空心）
 */
const arrowTypesMap = {
  // class 相关的 5 种（本文档关注）
  aggregation: { type: 'aggregation', fill: false },  // 空心菱形
  extension:   { type: 'extension',   fill: false },  // 空心三角
  composition: { type: 'composition', fill: true  },  // 实心菱形
  dependency:  { type: 'dependency',  fill: true  },  // 实心箭头
  lollipop:    { type: 'lollipop',    fill: false },  // 空心圆圈
} as const;
```

**fill 策略汇总**（与第 2 节的 fill 列一致）：

| marker | fill 策略 | 视觉效果 |
|--------|----------|---------|
| aggregation | `false`（空心） | 透明填充，仅边线 |
| extension | `false`（空心） | 透明填充，仅边线 |
| composition | `true`（实心） | 边线颜色填充 |
| dependency | `true`（实心） | 边线颜色填充 |
| lollipop | `false`（空心） | 透明填充，仅边线 |

---

## 4. CSS 类名清单

**来源**：[styles.js](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-develop/packages/mermaid/src/diagrams/class/styles.js)

### 4.1 节点相关

| 官方 CSS 类名 | 用途 | 模块4 对应类名 | 关键样式 |
|--------------|------|---------------|---------|
| `g.classGroup text` | 类节点内文本 | `.class-box text` | `fill: classText; font-size: 10px` |
| `g.classGroup text .title` | 类标题 | `.class-box-label-group` | `font-weight: bolder` |
| `g.classGroup rect` | 类节点矩形 | `.class-box` | `fill: mainBkg; stroke: nodeBorder` |
| `g.classGroup line` | 类内 divider 线 | `.class-box-divider` | `stroke: nodeBorder; stroke-width: 1` |
| `.divider` | divider 线（通用） | `.class-box-divider` | `stroke: nodeBorder; stroke-width: 1` |
| `.annotation-group` | stereotype 分区 | `.class-box-annotation-group` | — |
| `.label-group` | 类名分区 | `.class-box-label-group` | — |
| `.members-group` | 属性分区 | `.class-box-members-group` | — |
| `.methods-group` | 方法分区 | `.class-box-methods-group` | — |
| `.neo-line` | neo look divider | —（不实现 neo look） | — |

### 4.2 namespace 相关

| 官方 CSS 类名 | 用途 | 模块4 对应类名 | 关键样式 |
|--------------|------|---------------|---------|
| `.cluster rect` | namespace 包围矩形 | `.class-namespace` | `fill: clusterBkg; stroke: clusterBorder; stroke-width: 1px` |
| `.cluster text` | namespace 标签 | `.class-namespace-label` | `fill: titleColor` |
| `.cluster-label text` | namespace 标签（alt） | `.class-namespace-label` | `fill: titleColor` |
| `.classTitle` | 类标题（bolder） | `.class-box-label` | `font-weight: bolder` |
| `.classTitleText` | 类标题文字 | `.class-box-label-text` | `text-anchor: middle; font-size: 18px` |

### 4.3 边相关

| 官方 CSS 类名 | 用途 | 模块4 对应类名 | 关键样式 |
|--------------|------|---------------|---------|
| `.relation` | 关系线 | `.class-edge` | `stroke: lineColor; stroke-width: strokeWidth; fill: none` |
| `.relation.dashed-line` | 虚线 | `.class-edge.dashed` | `stroke-dasharray: 3` |
| `.relation.dotted-line` | 点线 | `.class-edge.dotted` | `stroke-dasharray: 1 2` |
| `.classLabel .box` | 边标签背景框 | `.class-edge-label-box` | `fill: mainBkg; opacity: 0.5` |
| `.classLabel .label` | 边标签文字 | `.class-edge-label` | `fill: nodeBorder; font-size: 10px` |
| `.cardinality` | 基数标签 | `.class-edge-cardinality` | `font-size: 6`（官方值，可能太小） |
| `.edgeTerminals` | 边端点标签 | `.class-edge-terminal` | `font-size: 11px` |
| `.edgeLabel .label rect` | 边标签背景 | `.class-edge-label-bg` | `fill: mainBkg` |

### 4.4 note 相关

| 官方 CSS 类名 | 用途 | 模块4 对应类名 | 关键样式 |
|--------------|------|---------------|---------|
| `.noteLabel .nodeLabel` | note 节点标签 | `.class-note-label` | `color: noteTextColor` |
| `.noteLabel .edgeLabel` | note 边标签 | `.class-note-edge-label` | `color: noteTextColor` |

### 4.5 marker 染色选择器（官方用 `[id$=...]` 选择器）

**来源**：[styles.js:120-178](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-develop/packages/mermaid/src/diagrams/class/styles.js#L120-L178)

官方通过 `[id$="-compositionStart"]` 等 ID 后缀选择器控制 marker 填充：

```css
/* 实心 marker（fill: lineColor） */
[id$="-compositionStart"], .composition { fill: lineColor !important; stroke: lineColor !important; }
[id$="-compositionEnd"],   .composition { fill: lineColor !important; stroke: lineColor !important; }
[id$="-dependencyStart"],  .dependency  { fill: lineColor !important; stroke: lineColor !important; }
[id$="-dependencyEnd"],    .dependency  { fill: lineColor !important; stroke: lineColor !important; }

/* 空心 marker（fill: transparent） */
[id$="-extensionStart"],   .extension   { fill: transparent !important; stroke: lineColor !important; }
[id$="-extensionEnd"],     .extension   { fill: transparent !important; stroke: lineColor !important; }
[id$="-aggregationStart"], .aggregation { fill: transparent !important; stroke: lineColor !important; }
[id$="-aggregationEnd"],   .aggregation { fill: transparent !important; stroke: lineColor !important; }

/* lollipop（fill: mainBkg 让圆圈看起来空心，与背景同色） */
[id$="-lollipopStart"],    .lollipop    { fill: mainBkg !important; stroke: lineColor !important; }
[id$="-lollipopEnd"],      .lollipop    { fill: mainBkg !important; stroke: lineColor !important; }
```

> **React Flow 实现注意**：React Flow 的 marker 是在 `<defs>` 中渲染的，CSS 选择器可能无法直接作用于 `<defs>` 内的元素。建议在第 2.2 节的 `renderClassMarkerDefinitions` 中直接通过 `fill` 属性设置颜色，不依赖 CSS 选择器。

---

## 5. 颜色变量

**来源**：[styles.js](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-develop/packages/mermaid/src/diagrams/class/styles.js) + theme 文件

### 5.1 官方颜色变量清单

| 官方变量名 | 默认值（light） | 暗色值（dark） | 用途 | 模块4 对应 CSS 变量 |
|-----------|----------------|---------------|------|-------------------|
| `mainBkg` | `#ECECFF` | `#1f2020` | 类节点背景、lollipop 填充 | `--class-box-bg` |
| `nodeBorder` | derived from `primaryBorderColor` | derived from `border1` | 节点边框、divider 线 | `--class-box-stroke` |
| `classText` | `= primaryTextColor` | `= primaryTextColor` | 类内文字颜色 | `--class-box-text` |
| `lineColor` | `#333333` | `invert(background)` | 关系线、marker stroke | `--class-edge-stroke` |
| `clusterBkg` | `#FBFBFF` | `#302F3D` | namespace 背景 | `--class-namespace-bg` |
| `clusterBorder` | derived from `tertiaryBorderColor` | derived from `border2` | namespace 边框 | `--class-namespace-stroke` |
| `titleColor` | derived from `tertiaryTextColor` | `#F9FFFE` | 标题颜色 | `--class-namespace-text` |
| `noteBkgColor` | `#fff5ad` | `secondBkg` | note 背景 | `--class-note-bg` |
| `noteTextColor` | derived | derived from `secondaryTextColor` | note 文字 | `--class-note-text` |
| `noteBorderColor` | derived | derived from `secondaryBorderColor` | note 边框 | `--class-note-stroke` |
| `edgeLabelBackground` | derived from `labelBackground` | `lighten(labelBackground, 25)` | 边标签背景 | `--class-edge-label-bg` |
| `strokeWidth` | `1` | `1` | 通用线宽 | `--class-stroke-width` |

### 5.2 暗色模式适配方式

- **官方方式**：通过 theme 对象切换（`theme-default.js` / `theme-dark.js` / `theme-forest.js` 等），CSS 文件本身不区分明暗，全部引用变量名，运行时由主题对象注入具体值
- **模块4 实现建议**：用 CSS Variables + 主题切换 Context，在 `:root` / `.dark` 选择器下定义不同的变量值

```css
/* packages/editor/src/styles/class-theme.css（建议文件名） */

:root {
  /* 类节点 */
  --class-box-bg: #ECECFF;
  --class-box-stroke: #cccccc;  /* derived from primaryBorderColor */
  --class-box-text: #333333;    /* = primaryTextColor */

  /* 类边 */
  --class-edge-stroke: #333333;
  --class-edge-label-bg: #ffffff;

  /* namespace */
  --class-namespace-bg: #FBFBFF;
  --class-namespace-stroke: #cccccc;  /* derived from tertiaryBorderColor */
  --class-namespace-text: #333333;    /* derived from tertiaryTextColor */

  /* note */
  --class-note-bg: #fff5ad;
  --class-note-text: #333333;
  --class-note-stroke: #aaaaaa;

  /* 通用 */
  --class-stroke-width: 1;
}

.dark {
  --class-box-bg: #1f2020;
  --class-box-stroke: #5c5c5c;
  --class-box-text: #e0e0e0;

  --class-edge-stroke: invert(#1f2020);
  --class-edge-label-bg: lighten(#ffffff, 25%);

  --class-namespace-bg: #302F3D;
  --class-namespace-stroke: #6c6c6c;
  --class-namespace-text: #F9FFFE;

  --class-note-bg: #302F3D;  /* secondBkg */
  --class-note-text: #e0e0e0;
  --class-note-stroke: #6c6c6c;
}
```

---

## 6. classifier CSS 样式

**来源**：[classTypes.ts:136-145](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-develop/packages/mermaid/src/diagrams/class/classTypes.ts#L136-L145)

### 6.1 parseClassifier 返回值

```typescript
parseClassifier(): string {
  switch (this.classifier) {
    case '*':  // abstract
      return 'font-style:italic;';
    case '$':  // static
      return 'text-decoration:underline;';
    default:
      return '';
  }
}
```

### 6.2 模块4 对应 CSS 类名

```css
/* packages/editor/src/styles/class-member.css（建议文件名） */

.class-member-abstract {
  font-style: italic;
}

.class-member-static {
  text-decoration: underline;
}

/* 默认（无 classifier）无额外样式 */
```

**与模块4 设计文档对齐**：完全对齐 ✓

---

## 7. 可见性符号

**来源**：[classTypes.ts:24-25](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-develop/packages/mermaid/src/diagrams/class/classTypes.ts#L24-L25)

```typescript
export type Visibility = '#' | '+' | '~' | '-' | '';
export const visibilityValues = ['#', '+', '~', '-', ''] as const;
```

### 7.1 可见性符号含义

| 符号 | 关键字 | 含义 |
|------|--------|------|
| `#` | protected | 受保护 |
| `+` | public | 公开（默认） |
| `~` | package | 包级 |
| `-` | private | 私有 |
| `''` | （空） | 未指定 |

### 7.2 parseMember 正则（方法解析）

**来源**：[classTypes.ts:84](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-develop/packages/mermaid/src/diagrams/class/classTypes.ts#L84)

```typescript
// 方法正则：[visibility] name(params) [returnType] [classifier]
const methodRegEx = /([#+~-])?(.+)\((.*)\)([\s$*])?(.*)([$*])?/;
```

**解析示例**：
- `+getName(): String` → visibility='+', id='getName', parameters='', returnType='String'
- `-count*: int` → visibility='-', id='count', classifier='*'（abstract）
- `~value$: int` → visibility='~', id='value', classifier='$'（static）

### 7.3 属性解析逻辑

**来源**：[classTypes.ts:106-122](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-develop/packages/mermaid/src/diagrams/class/classTypes.ts#L106-L122)

```typescript
// 属性解析：[visibility] name [classifier]
const firstChar = input.substring(0, 1);   // 首字符可能是 visibility
const lastChar = input.substring(length - 1);  // 末尾字符可能是 classifier（* 或 $）

if (visibilityValues.includes(firstChar)) {
  this.visibility = firstChar as Visibility;
}
if (/[$*]/.exec(lastChar)) {
  potentialClassifier = lastChar;
}
this.id = input.substring(
  this.visibility === '' ? 0 : 1,
  potentialClassifier === '' ? length : length - 1
);
```

---

## 8. 4 分区布局常量

**来源**：[classBox.ts:17-18](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-develop/packages/mermaid/src/rendering-util/rendering-elements/shapes/classBox.ts#L17-L18) + [shapeUtil.ts:22](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-develop/packages/mermaid/src/diagrams/class/shapeUtil.ts#L22)

### 8.1 尺寸常量

| 常量 | 值 | 用途 |
|------|----|----|
| `PADDING` | `config.class.padding ?? 12` | 节点内边距 |
| `GAP` | `= PADDING`（即 12） | 分区间距 |
| `TEXT_PADDING` | `!useHtmlLabels ? 3 : 0` | 文本内边距（HTML label 模式为 0） |
| `nodeSpacing` | `50`（默认） | 节点间距（dagre 布局） |
| `rankSpacing` | `50`（默认） | 层级间距（dagre 布局） |

### 8.2 模块4 React 实现建议

```css
/* packages/editor/src/styles/class-box.css（建议文件名） */

.class-box {
  padding: 12px;           /* PADDING */
  background: var(--class-box-bg);
  border: 1px solid var(--class-box-stroke);
  border-radius: 4px;      /* 可选，官方无圆角但 React Flow 默认有 */
}

.class-box-annotation-group,
.class-box-label-group,
.class-box-members-group,
.class-box-methods-group {
  padding: 0 3px;          /* TEXT_PADDING */
}

.class-box-members-group,
.class-box-methods-group {
  margin-top: 12px;        /* GAP */
}

.class-box-divider {
  border-top: 1px solid var(--class-box-stroke);
  margin: 12px 0;          /* GAP */
}
```

### 8.3 divider 线实现差异

| 方面 | 官方实现 | 模块4 React 实现 |
|------|---------|-----------------|
| 元素类型 | SVG `<path>`（rough.js `rc.line()`） | `<div>` + CSS `border-top` 或 SVG `<line>` |
| y 偏移 | `+0.001`（gradient hack） | 无需 hack |
| 位置计算 | `firstLineY = annotationGroupHeight + labelGroupHeight + y + PADDING` | CSS flex 自动布局 |
| 样式 | `stroke: nodeBorder; stroke-width: 1` | `border-top: 1px solid var(--class-box-stroke)` |

---

## 9. stereotype 与泛型显示

### 9.1 stereotype `«interface»` 显示

**来源**：[shapeUtil.ts:38-45](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-develop/packages/mermaid/src/diagrams/class/shapeUtil.ts#L38-L45)

```typescript
// 官方：用法式引号 «» 包裹 annotation
addText(annotationGroup, { text: `«${annotation}»` }, 0);
```

**输入**：`<<interface>>`（在成员列表中）
**存储**：`annotations.push(sanitizeText(memberString.substring(2, length-2)))` — 去掉 `<<>>` 后存原文（如 `interface`）
**显示**：`«interface»`（用法式引号 `«»` 包裹）

**模块4 实现**：

```tsx
<div className="class-box-annotation-group">
  {annotations.map((annotation) => (
    <text key={annotation} className="class-box-annotation">
      {`«${annotation}»`}
    </text>
  ))}
</div>
```

### 9.2 泛型 `<T>` 显示

**来源**：[common.ts:210-284](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-develop/packages/mermaid/src/common.ts) 的 `parseGenericTypes()`

**双重编码**：
1. **解析阶段**：`classDb.ts:80-92` 的 `splitClassNameAndType()` 用 `~` 分割，例如 `Class~T~` → `className=Class, type=T`
2. **显示阶段**：`parseGenericTypes()` 把 `~T~` → `<T>`，支持嵌套（`Array~Array~string~~` → `Array<Array<string>>`）

**模块4 实现**：模块2 Converter 在 parseBlock 时已拆分 `classId` 携带的 `~T~` 为 `label` + `data.generics`，渲染层直接显示 `<T>`：

```tsx
<text className="class-box-label-text">
  {label}
  {generics && <tspan>{`<${generics}>`}</tspan>}
</text>
```

---

## 10. LOLLIPOP 处理（与官方的差异）

### 10.1 官方实现

**来源**：[classDb.ts:209-253](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/mermaid-develop/packages/mermaid/src/diagrams/class/classDb.ts#L209-L253)

```typescript
// 官方：LOLLIPOP 一侧生成不可见 interface 节点
if (type1 === LOLLIPOP && !invalidTypes.includes(type2)) {
  this.addClass(classRelation.id2);              // 真实 class 在 id2
  this.addInterface(classRelation.id1, classRelation.id2);  // id1 作为 interface label
  classRelation.id1 = `interface${this.interfaces.length - 1}`;  // 替换为接口节点 id
}
```

- `addInterface()` 将 `{ id: 'interface${N}', label, classId }` 推入 `interfaces` 数组
- `getData()` 将 interface 转为节点：`shape: 'rect', cssStyles: ['opacity: 0;']` — 不可见矩形，仅作为 lollipop 圆点的连接锚点

### 10.2 模块4 实现（有意偏离官方）

**模块4 设计文档决策**：不生成 interface 节点，直接用 `relationType1=4` 或 `relationType2=4` 映射到 lollipop marker。

**优势**：
- 画布节点与源代码 1:1 对应（不生成虚拟节点）
- 用户编辑无歧义（不会看到不可见节点）
- 数据流更清晰（无需处理 interface 节点的特殊逻辑）

**实现方式**：
- `relationType1 = 4`（LOLLIPOP）→ `marker-start: url(#class-lollipop-Start)`
- `relationType2 = 4`（LOLLIPOP）→ `marker-end: url(#class-lollipop-End)`
- 不生成 interface 节点，source/target 保留原始 class id

---

## 11. 可复用部分清单

### 11.1 可直接复用（值/常量/字符串）

| 项 | 来源 | 复用方式 |
|----|------|---------|
| 关系类型数值常量（0-4） | classDb.ts:500-511 | 直接照搬 `RELATION_TYPE` / `LINE_TYPE` 数值映射 |
| marker SVG path 字符串（5 种 × Start/End = 10 个） | markers.js | 直接复制 path `d` 属性值到 React marker 定义 |
| arrowTypesMap fill 策略 | edgeMarker.ts:39-56 | 直接复用 type→fill 映射（aggregation/extension/lollipop 空心，composition/dependency 实心） |
| parseClassifier 返回值 | classTypes.ts:136-145 | `*` → italic、`$` → underline 的 CSS 可直接复用 |
| visibilityValues | classTypes.ts:25 | `['#', '+', '~', '-', '']` 可见性符号直接复用 |
| parseMember 正则 | classTypes.ts:84 | 方法正则 `/([#+~-])?(.+)\((.*)\)([\s$*])?(.*)([$*])?/` 可复用 |
| CSS 类名清单 | styles.js | 可参考官方命名或保持模块4 设计的 class-box-xxx 命名 |
| 颜色变量默认值 | theme 文件 | 可参考但需重新设计命名（见第 5 节） |
| stereotype 显示 `«annotation»` | shapeUtil.ts:41 | 用法式引号包裹的逻辑可直接复用 |
| 泛型显示 `<T>` | common.ts:parseGenericTypes | `~T~` → `<T>` 转换逻辑可复用 |

### 11.2 需要适配（从 SVG/D3 改为 React 组件）

| 项 | 原实现 | 适配要点 |
|----|--------|---------|
| 4 分区布局 | D3 `insert('g')` + transform 字符串 | 改为 React Flow 自定义节点 + flex 布局 |
| divider 线 | `rc.line()` 生成 SVG path（含 `+0.001` hack） | 改为 `<div>` + CSS `border-top`，无需 hack |
| 节点尺寸计算 | `getBBox()` + PADDING/GAP 数学计算 | 用 CSS flex 自适应，PADDING=12 作为 CSS padding |
| marker 定义 | D3 `append('marker')` 到 `<defs>` | React Flow `<defs>` 中渲染，path 数据不变 |
| CSS 变量注入 | 运行时 theme 对象 + 模板字符串 | CSS Variables + `:root`/`.dark` 选择器 |
| ClassMember 类 | classTypes.ts:31-146 | 改造为纯函数 + 类型，移除 `sanitizeText` 对 `getConfig()` 的依赖 |
| parseGenericTypes | common.ts:210-284 | 函数纯逻辑可复用，移除 DOM 依赖 |
| note 节点 | 独立 rect + 虚线边 | React Flow 自定义节点，`type: 'class-note'` |
| namespace | dagre group 矩形 | React Flow `parentNode` + group 节点 |

### 11.3 不可复用（架构性差异）

| 项 | 不可复用原因 | 替代方案 |
|----|------------|---------|
| ClassDB 整体架构 | 强耦合 JISON parser + `getConfig()` + D3 + DOM | 项目已有自己的 class-recognizer + converter |
| classDiagram.jison | 语法文件，依赖 JISON 生成器 | 项目已有自己的 parser/jison/class-parser.js |
| svgDraw.js 旧版渲染 | 已被 v3-unified 取代，用 dagre-d3-es | 完全废弃 |
| classRenderer.js 旧版 | 含 `insertMarkers()` 旧版（markerWidth=190 等奇怪值） | 用 markers.js 的统一版本 |
| setupToolTips | 用 `selectAll('g').filter(...)` 全局扫描 | React 中用 `title` 属性或 tooltip 组件 |
| bindFunctions / setClickEvent | `document.querySelector` + `addEventListener` | React 中用 `onClick` prop |
| dagre 布局算法 | renderer 内部调用 `dagreLayout(g)` | React Flow 自带布局或独立布局层 |
| LOLLIPOP 不可见 interface 节点 | `opacity: 0` 矩形 hack | 用 marker 表达 lollipop（模块4 设计已决策） |

---

## 12. 数据来源索引

| 文件 | 路径 | 用途 |
|------|------|------|
| classBox.ts | `mermaid-develop/packages/mermaid/src/rendering-util/rendering-elements/shapes/classBox.ts` | 节点形状渲染主入口 |
| shapeUtil.ts | `mermaid-develop/packages/mermaid/src/diagrams/class/shapeUtil.ts` | 4 分区文本构造 |
| classTypes.ts | `mermaid-develop/packages/mermaid/src/diagrams/class/classTypes.ts` | ClassNode/ClassMember 类型 + classifier 解析 |
| classDb.ts | `mermaid-develop/packages/mermaid/src/diagrams/class/classDb.ts` | classDb 数据层（关系类型常量、LOLLIPOP 处理） |
| markers.js | `mermaid-develop/packages/mermaid/src/rendering-util/rendering-elements/markers.js` | 5 种 class marker 的 SVG path 定义 |
| edgeMarker.ts | `mermaid-develop/packages/mermaid/src/rendering-util/rendering-elements/edgeMarker.ts` | arrowTypesMap 映射 + marker 运行时挂载 |
| styles.js | `mermaid-develop/packages/mermaid/src/diagrams/class/styles.js` | class 相关 CSS 样式 |
| common.ts | `mermaid-develop/packages/mermaid/src/common.ts` | parseGenericTypes 泛型解析 |

---

## 评审记录

- **创建时间**: 2026-07-03 10:30 (Asia/Shanghai)
- **文档定位**: 实现参考文档，为模块4 设计文档提供可复用具体值
- **数据来源**: mermaid-develop 仓库（通过 Read 实际读取源码确认）
- **关联设计文档**: [模块4 渲染器设计文档](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260703-classDiagram重构-模块4-渲染器.md)
- **修订历史**: 无（首次创建）
