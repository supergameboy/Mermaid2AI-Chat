# erDiagram 重构 — 模块4 渲染器 L2 细化设计文档

## 状态
[已执行] — L2-1 至 L2-9 全部完成。决策1方案C（flex+固定宽度）已落地于 er-box.tsx 4 列分栏；决策2方案A（D3 curveBasis）已落地于 er-curve-path.ts。editor 包测试 443/443 通过。

---

## 背景

本文档是 [模块4 渲染器 L1 设计](./fractal-design-20260707-erDiagram重构-模块4-渲染器.md) 的 L2 子功能级细化。L1 决策已确认方案B（套用 class 模式 + ER 特化），本文档对 L2 阶段的 2 个关键架构决策点提供三套方案，其他实现细节基于"最干净做法"原则直接选择。

### L2 子功能清单（来自 L1 文档）

| L2 子功能 | 职责 | 文件 | 关键决策点 |
|----------|------|------|-----------|
| L2-1 ErBoxComponent 重写 | 4 列分栏 + CSS 变量 + applyNodeStyle | er-box.tsx | **决策1：4列分栏布局策略** |
| L2-2 er-box-constants.ts 新增 | 渲染参数常量 | er-box-constants.ts | 直接基于 class-box-constants 模式 |
| L2-3 er-box-size.ts 新增 | dagre 布局估算 | er-box-size.ts | 直接基于 class-box-size 模式 |
| L2-4 ErEdgeComponent 重写 | curveBasis + 10 marker + relationshipLabelBox | er-edge.tsx | **决策2：curveBasis 实现策略** |
| L2-5 er-edge-markers.tsx 新增 | 10 个 ER marker 定义 | er-edge-markers.tsx | 直接复用官方 erMarkers.js path |
| L2-6 ErSubgraphComponent 优化 | CSS 变量 + 共享常量 | er-subgraph.tsx | 直接基于 NamespaceNode 模式 |
| L2-7 er-subgraph-constants.ts 新增 | subgraph 渲染参数常量 | er-subgraph-constants.ts | 直接基于 class 模式 |
| L2-8 graph-canvas.tsx 接入 | marker defs 注册 + dagre 接入 | graph-canvas.tsx | 直接基于 class 接入模式 |
| L2-9 CSS 变量定义 | er-box/er-edge/er-subgraph 变量 | styles.css | 直接基于 class CSS 变量模式 |

### 调研结论（L2 阶段）

1. **d3-shape 已在 packages/editor 依赖中**（^3.2.0，含 @types/d3-shape）
   - 可直接用 `import { line, curveBasis } from 'd3-shape'` 生成 curveBasis 路径
   - 无需新增依赖，与官方 erRenderer.js 同款实现
2. **项目无 CSS Grid 使用**（styles.css 有一处，节点组件全部用 flex）
   - class-box 用 flex + 固定宽度（CLASS_BOX_CONSTANTS 模式）
   - ER 4 列分栏是首个多列对齐场景，CSS Grid 更适合
3. **class-box-size.ts 的 dagre 估算模式**：基于 CLASS_BOX_CONSTANTS 静态估算（label + members.length × line_height），无 DOM 测量
4. **styles.css CSS 变量命名模式**：`--class-box-stroke` / `--class-edge-stroke` 等，亮色 + 暗色两套

---

## 决策1：4列分栏布局策略（L2-1 ErBoxComponent）

### 背景
ErBoxComponent 需要渲染 4 列属性分栏（type/name/keys/comment），对齐官方 erRenderer.js 的 `drawAttributes` 函数（rect + text 分栏结构）。React Flow 节点用 div 渲染，需选择布局策略。

### 方案A：CSS Grid 布局（推荐）

- **设计理念**：用 `display: grid` + `grid-template-columns` 实现 4 列分栏，语义清晰，自动等高
- **优势**：
  - CSS 原生多列布局，语义最清晰（`grid-template-columns: auto 1fr auto auto`）
  - 行自动等高，无需手动计算 alignY
  - dagre 估算简单（行高 × 属性数 + 列宽最大值）
  - 行交替背景用 `:nth-child(odd/even)` 或 CSS 类名
  - 现代 CSS 标准，浏览器支持好
- **劣势**：
  - 项目首个使用 CSS Grid 的节点组件（与其他节点 flex 模式不一致）
  - 需在 er-box-constants.ts 新增列宽常量
- **技术建议**：
  ```tsx
  <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr auto auto' }}>
    {attributes.map((attr, i) => (
      <>
        <div className={i % 2 === 0 ? 'er-attribute-box-odd' : 'er-attribute-box-even'}>{attr.type}</div>
        <div className={i % 2 === 0 ? 'er-attribute-box-odd' : 'er-attribute-box-even'}>{attr.name}</div>
        <div className={i % 2 === 0 ? 'er-attribute-box-odd' : 'er-attribute-box-even'}>{attr.keys?.join(',')}</div>
        <div className={i % 2 === 0 ? 'er-attribute-box-odd' : 'er-attribute-box-even'}>{attr.comment}</div>
      </>
    ))}
  </div>
  ```

### 方案B：HTML table 布局

- **设计理念**：用 `<table>` + `<tr>` + `<td>` 实现 4 列分栏，语义贴合官方 drawAttributes 的 rect+text 结构
- **优势**：
  - HTML 原生表格语义，列宽自动等高
  - 对齐官方 drawAttributes 的"每行 4 个 rect"结构
  - 行交替用 `:nth-child(odd/even)` CSS 选择器
- **劣势**：
  - React 中用 table 不够现代，且 table 默认样式需重置
  - table 元素与 React Flow 节点 div 容器嵌套，样式隔离复杂
  - table 的 border-collapse/border-spacing 需额外处理
  - dagre 估算需考虑 table 默认 padding
- **技术建议**：
  ```tsx
  <table style={{ borderCollapse: 'collapse' }}>
    <tbody>
      {attributes.map((attr, i) => (
        <tr className={i % 2 === 0 ? 'er-attribute-box-odd' : 'er-attribute-box-even'}>
          <td>{attr.type}</td>
          <td>{attr.name}</td>
          <td>{attr.keys?.join(',')}</td>
          <td>{attr.comment}</td>
        </tr>
      ))}
    </tbody>
  </table>
  ```

### 方案C：flex + 固定宽度布局

- **设计理念**：用 `display: flex` + 固定列宽实现 4 列分栏，对齐 CLASS_BOX_CONSTANTS 模式
- **优势**：
  - 与项目其他节点（class-box/flowchart-rect）布局模式一致
  - 复用 CLASS_BOX_CONSTANTS 的常量管理模式
  - dagre 估算与 class-box-size.ts 算法一致
- **劣势**：
  - 4 列 flex 需手动计算列宽和 alignY，代码复杂
  - 行交替背景需每列单独设置，易出错
  - 列宽固定不够灵活（长文本溢出需额外处理）
- **技术建议**：
  ```tsx
  {attributes.map((attr, i) => (
    <div style={{ display: 'flex', flexDirection: 'row' }}>
      <div style={{ width: COLUMN_TYPE_WIDTH }} className={i % 2 === 0 ? 'odd' : 'even'}>{attr.type}</div>
      <div style={{ width: COLUMN_NAME_WIDTH }} className={i % 2 === 0 ? 'odd' : 'even'}>{attr.name}</div>
      <div style={{ width: COLUMN_KEYS_WIDTH }} className={i % 2 === 0 ? 'odd' : 'even'}>{attr.keys?.join(',')}</div>
      <div style={{ width: COLUMN_COMMENT_WIDTH }} className={i % 2 === 0 ? 'odd' : 'even'}>{attr.comment}</div>
    </div>
  ))}
  ```

---

## 决策2：curveBasis 实现策略（L2-4 ErEdgeComponent）

### 背景
ErEdgeComponent 需要生成 curveBasis 曲线路径，对齐官方 erRenderer.js 的 `line().curve(curveBasis)` 实现。React Flow 无内置 curveBasis 路径生成器，需选择实现策略。

### 方案A：直接用 D3 line().curve(curveBasis)（推荐）

- **设计理念**：直接调用 d3-shape 的 `line().curve(curveBasis)` 生成路径，与官方 erRenderer.js 同款实现
- **优势**：
  - **d3-shape 已在 packages/editor 依赖中**（^3.2.0，含 @types/d3-shape），无需新增依赖
  - 路径精度 100% 对齐官方 erRenderer.js（同款 curveBasis 算法）
  - 实现最简单（`line().curve(curveBasis)(points)` 一行代码）
  - 支持多点曲线（boundary-connection 产生的中间点可平滑过渡）
- **劣势**：
  - 引入 d3-shape 运行时调用（虽已在依赖中，但首次在边组件中使用）
  - curveBasis 需要至少 3 个点才能生成曲线（2 点时退化为直线，需处理）
- **技术建议**：
  ```typescript
  import { line, curveBasis } from 'd3-shape';
  
  export function getErCurvePath(params: {
    sourceX: number; sourceY: number; sourcePosition: Position;
    targetX: number; targetY: number; targetPosition: Position;
  }): [string, number, number] {
    // 基于 boundary-connection 的 source/target 坐标，生成 curveBasis 路径
    // 2 点时补充中间控制点，确保曲线平滑
    const points = computeCurvePoints(params); // 含 source/中间控制点/target
    const path = line().curve(curveBasis)(points) ?? '';
    const labelX = (params.sourceX + params.targetX) / 2;
    const labelY = (params.sourceY + params.targetY) / 2;
    return [path, labelX, labelY];
  }
  ```

### 方案B：用 React Flow getBezierPath 近似

- **设计理念**：用 React Flow 内置 `getBezierPath` 生成贝塞尔曲线，近似 curveBasis 视觉效果
- **优势**：
  - 无 D3 调用，与 class-edge.tsx / note-edge.tsx 实现一致
  - React Flow 内置，无需额外依赖
  - 单段贝塞尔曲线，性能略好
- **劣势**：
  - **不是真正的 curveBasis**（getBezierPath 是单段贝塞尔，curveBasis 是多段贝塞尔通过控制点平滑连接）
  - 视觉与官方 erRenderer 有差异（曲率不同，端点切线方向不同）
  - 不支持多点曲线（boundary-connection 产生的中间点无法平滑过渡）
- **技术建议**：
  ```typescript
  import { getBezierPath } from '@xyflow/react';
  
  export function getErCurvePath(params: { ... }): [string, number, number] {
    return getBezierPath(params);
  }
  ```

### 方案C：自行实现 curveBasis 算法

- **设计理念**：手动实现 D3 curveBasis 算法（Bezier 控制点计算 + 多段曲线拼接）
- **优势**：
  - 无任何外部依赖（纯 TypeScript 实现）
  - 完全控制曲线生成逻辑
- **劣势**：
  - **重复造轮子**（d3-shape 已在依赖中，自行实现是浪费）
  - curveBasis 算法复杂（需实现 basis spline 控制点计算 + Catmull-Rom 转换）
  - 易出错（曲线精度难以保证与官方一致）
  - 维护成本高（需自行维护算法正确性）
- **技术建议**：
  ```typescript
  // 自行实现 curveBasis 算法（约 50-80 行代码）
  function curveBasisPath(points: [number, number][]): string {
    // 1. 计算 basis spline 控制点
    // 2. 转换为 Bezier 控制点
    // 3. 拼接多段 Bezier 曲线
    // ...
  }
  ```

---

## 非关键决策点（直接选择最干净方案）

以下 L2 子功能的实现策略明确，无需用户决策，基于"最干净做法"原则直接选择：

### L2-2 er-box-constants.ts
- **策略**：直接基于 class-box-constants.ts 模式
- **常量**：LABEL_HEIGHT / LABEL_PADDING_Y / ATTRIBUTE_LINE_HEIGHT / ATTRIBUTE_PADDING_Y / COLUMN_TYPE_WIDTH / COLUMN_NAME_WIDTH / COLUMN_KEYS_WIDTH / COLUMN_COMMENT_WIDTH / MIN_WIDTH / EMPTY_HINT_HEIGHT
- **命名**：UPPER_SNAKE_CASE + `as const`

### L2-3 er-box-size.ts
- **策略**：直接基于 class-box-size.ts 模式
- **算法**：`height = LABEL_HEIGHT + LABEL_PADDING_Y + attributes.length × ATTRIBUTE_LINE_HEIGHT + ATTRIBUTE_PADDING_Y`
- **宽度**：`max(MIN_WIDTH, labelWidth, longestAttributeWidth)`

### L2-5 er-edge-markers.tsx
- **策略**：直接复用官方 erMarkers.js 的 SVG path 定义
- **marker ID**：加 `er-` 前缀（`er-only-one-start` 等），避免与其他图表冲突
- **颜色**：用 CSS 变量 `var(--er-edge-stroke)`，适配暗色模式
- **10 个 marker**：ONLY_ONE_START/END, ZERO_OR_ONE_START/END, ONE_OR_MORE_START/END, ZERO_OR_MORE_START/END, MD_PARENT_START/END

### L2-6 ErSubgraphComponent 优化
- **策略**：直接基于 NamespaceNodeComponent 模式
- **改动**：硬编码颜色 → CSS 变量（`var(--er-subgraph-stroke)` 等）

### L2-7 er-subgraph-constants.ts
- **策略**：直接基于 class 模式
- **常量**：TITLE_HEIGHT / MIN_WIDTH / MIN_HEIGHT

### L2-8 graph-canvas.tsx 接入
- **策略**：直接基于 class marker 接入模式
- **改动**：`<defs>` 新增 `<ErEdgeMarkers color="var(--er-edge-stroke)" />` + dagre 布局增加 er-box 分支调用 computeErBoxSize

### L2-9 CSS 变量定义
- **策略**：直接基于 class CSS 变量模式
- **变量**：`--er-box-stroke` / `--er-box-bg` / `--er-box-text` / `--er-box-header-bg` / `--er-box-selected-stroke` / `--er-edge-stroke` / `--er-edge-selected-stroke` / `--er-edge-label-bg` / `--er-edge-label-text` / `--er-subgraph-stroke` / `--er-subgraph-bg` / `--er-subgraph-title-bg` / `--er-subgraph-selected-stroke` / `--er-attribute-box-odd-bg` / `--er-attribute-box-even-bg`
- **暗色模式**：在 `:root[data-theme='dark']` 中定义对应暗色值

---

## L2 决策记录

| 序号 | 时间戳 | 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|------|--------|--------|-------|-------|-------|----------|----------|
| 1 | 01:45 | 4列分栏布局策略 | CSS Grid | HTML table | flex+固定宽度 | 方案C | 与项目其他节点（class-box/flowchart-rect）布局模式一致；复用 CLASS_BOX_CONSTANTS 的常量管理模式；dagre 估算与 class-box-size.ts 算法一致 |
| 2 | 01:45 | curveBasis 实现策略 | D3 line().curve(curveBasis) | getBezierPath 近似 | 自行实现 | 方案A | d3-shape 已在依赖中无需新增；路径精度 100% 对齐官方 erRenderer.js 同款实现；实现最简单；支持多点曲线 |

---

## 评审记录

- **评审时间**：2026-07-07 01:42
- **评审结论**：用户确认 L2 关键决策（决策1方案C + 决策2方案A）
- **修订历史**：
  - 2026-07-07 01:42 — 创建 L2 细化文档，识别 2 个关键决策点
  - 2026-07-07 01:45 — 用户确认 L2 决策，更新决策记录

---

## 备注

- L2 决策已确认：决策1方案C（flex+固定宽度）+ 决策2方案A（D3 line().curve(curveBasis)）
- 决策1用户选择方案C而非推荐的方案A（CSS Grid），理由：与项目其他节点（class-box/flowchart-rect）布局模式一致，复用 CLASS_BOX_CONSTANTS 的常量管理模式，dagre 估算与 class-box-size.ts 算法一致
- 决策2用户选择方案A（D3 curveBasis），d3-shape 已在 packages/editor 依赖中（^3.2.0），无需新增依赖
- 下一步：进入实现阶段（按 L2 子功能划分表逐个实现），或进入 L3 组件级细化（接口签名 + 实现细节）
