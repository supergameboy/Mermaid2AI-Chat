# 模块 M12 — XYChart 全量重构设计文档

> **类型引用说明**: 本模块所有核心类型（`XYChartCanvasState`/`XYAxis`/`XYSeries`/`StateClassDefInfo`）统一引用 `packages/serializer/src/types.ts`（M0 已定义），本模块不重新定义。仅保留 AST 层特有的 `XYChartAST` 类型。

## 状态
[已执行]

## 背景
当前 xychart 实现存在严重缺陷：
1. **x-axis 语法部分错误** — 当前支持 `[cat1, cat2]` 和 `0 --> 100`，但官方 x-axis 仅支持 band（类别）和 linear（数值范围），当前 type 字段用 'category' 而非 'band'
2. **y-axis 语法部分错误** — 当前支持 `0 --> 100`，但官方 y-axis 仅支持 linear（数值范围），不支持 band
3. **line/bar 系列名可选性错误** — 官方 `line [10, 20, 30]`（无名）和 `line "Name" [10, 20, 30]`（有名）都支持，当前强制要求名称
4. **多系列支持不完整** — 官方支持多个 line/bar 系列（如 `line [120, 260]` + `line [40, 60]`），当前虽支持但未处理颜色分配
5. **plotColorPalette 不支持** — 官方通过 config.plotColorPalette 分配多系列颜色，当前完全丢失
6. **chartOrientation 不支持** — 官方 `x-axis ... horizontal`/`vertical` 设置方向，当前完全丢失
7. **showDataLabel 不支持** — 官方 config.showDataLabel 显示数据标签，当前完全丢失
8. **title 引号处理错误** — 官方 title 用双引号包裹，当前解析时去除引号但序列化时加引号，round-trip 不幂等
9. **无编辑器画布** — 当前无 XYChartCanvas 组件
10. **无编辑面板** — 当前无 XYChartSeriesPanel/XYChartConfigPanel
11. **配置（frontmatter）不支持** — 官方支持 YAML frontmatter 配置（如 `config.xyChart.showDataLabel`），当前完全丢失

参考官方实现：
- `mermaid-develop/packages/mermaid/src/diagrams/xychart/xychartDb.ts` — XYChartDB
- `mermaid-develop/packages/mermaid/src/diagrams/xychart/chartBuilder/` — 图表构建器（axis/plot/legend/orchestrator）
- `mermaid-develop/packages/mermaid/src/diagrams/xychart/parser/xychart.jison` — jison 文法
- `mermaid-develop/packages/examples/src/examples/xychart.ts` — 3 个官方示例

## L0 决策依据
- **L0 决策 1**: 方案A 自研 jison 移植 → M12 决策 1: 方案B 移植官方 XYChartDB
- **L0 决策 2**: 方案B 保留 React Flow + 扩展 → M12 决策 2: 方案B 专用 XYChartCanvas（非 React Flow，坐标系布局）
- **L0 决策 3**: 方案C 按图表类型选择最佳布局 → M12 决策 3: 坐标系布局（xychart 是笛卡尔坐标系图，非图结构）
- **L0 决策 4**: 方案B 分模块重构 → M12 独立模块
- **L0 决策 5**: 方案A 保留 CanvasState 联合类型 → M12 决策 5: XYChartCanvasState 引用 M0 types.ts（已使用 'band'|'linear' 轴类型）
- **L0 决策 6**: 方案D 行为验证测试 → M12 决策 6: 行为验证测试
- **用户要求**: "必须保证编辑功能完整完善" → M12 决策 4: 方案B 完整编辑面板

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/jison/xychart.jison` | 新增 | 移植官方 xychart.jison 文法，修改：`yy.getCommonDb().setDiagramTitle/setAccTitle/setAccDescription` → `yy.setDiagramTitle/setAccTitle/setAccDescription`；移除 `getConfig`/`sanitizeText`/`commonClear` 依赖 | packages/serializer |
| `packages/serializer/src/parser/xychart-db.ts` | 新增 | 官方 XYChartDB 移植（去除 DOM/D3/getConfig/sanitizeText 依赖，去除 setTmpSVGG，DB 直接存储数据；构造函数接收外部 ErrorCollector，对齐 M10/M11） | packages/serializer |
| `packages/serializer/src/parser/xychart-parser.ts` | 新增 | 解析器入口：调用 jison parser + XYChartDB + mapToXYChartCanvasState（独立函数 parseXYChartCode，对齐 M9/M10/M11） | packages/serializer |
| `packages/serializer/src/serializer/xychart-serializer.ts` | 新增 | 完整序列化：title/x-axis/y-axis/line/bar（含可选名称）（独立函数 serializeXYChart，对齐 M9/M10/M11） | packages/serializer |
| `packages/serializer/src/serializer/shared/xychart-helpers.ts` | 新增 | 坐标轴类型验证/数据系列颜色分配/范围自动计算 | packages/serializer |
| `packages/serializer/src/parse-dispatcher.ts` | 修改 | 接入 xychart 解析器（case 'xychart' 调用 parseXYChartCode，从 buildParseFailure 改为真实解析） | packages/serializer |
| `packages/serializer/src/serialize-dispatcher.ts` | 修改 | 接入 xychart 序列化器（case 'xychart' 调用 serializeXYChart） | packages/serializer |
| `packages/serializer/src/browser.ts` | 修改 | 导出 parseXYChartCode/serializeXYChart/XYChartSerializer/XYChartDB | packages/serializer |
| `packages/serializer/src/types.ts` | 不修改 | M0 已定义 XYChartCanvasState/XYAxis/XYSeries（XYAxis.type 使用 'band'\|'linear'），本模块仅引用 | packages/serializer |
| `packages/serializer/test/xychart/xychart-behavior.test.ts` | 新增 | 行为验证测试（round-trip/官方示例/边界/编辑操作） | packages/serializer |
| `packages/editor/src/specialized/xychart-renderer.tsx` | 重写 | 完善坐标图渲染器：修复 band/linear 轴类型 + 完整编辑面板 + 右键菜单 + 多系列颜色分配 + chartOrientation/showDataLabel 支持（保持 SpecializedShell 集成） | packages/editor |
| `packages/editor/src/components/xychart/xychart-series-panel.tsx` | 新增 | 数据系列编辑面板（name/type/data/color） | packages/editor |
| `packages/editor/src/components/xychart/xychart-config-panel.tsx` | 新增 | 图表配置面板（title/x-axis/y-axis/orientation/showDataLabel/plotColorPalette） | packages/editor |
| `packages/editor/src/specialized/index.tsx` | 不修改 | 已通过 renderSpecialized 分发到 XYChartRenderer | packages/editor |

> **v3 修订说明（基于代码库一致性 + M7/M8/M9/M10/M11 实现经验）**：
> - 移除 `xychart-types.ts`（XYChartDB 内部类型 AxisData/PlotData/XYChartData/XYChartConfig 定义在 xychart-db.ts）
> - 移除 `xychart-jison-builder.ts`（jison 编译产物由 `scripts/compile-jison.mts` 自动生成）
> - `xychart.jison` 位置改为 `jison/xychart.jison`（对齐 M1-M6/M8/M10/M11）
> - 测试文件路径改为 `test/xychart/xychart-behavior.test.ts`（遵循项目 test/ 目录约定，对齐 M7/M8/M9/M10/M11）
> - 编辑器组件路径从 `panels/` 改为 `components/xychart/`（对齐 M8/M9/M10/M11 实现模式，`panels/` 目录不存在）
> - 渲染器改为重写现有 `specialized/xychart-renderer.tsx`（保持 SpecializedShell 集成，不新建 `xychart-canvas.tsx`，对齐 M8/M9/M10/M11 模式）
> - 新增 `parse-dispatcher.ts`/`serialize-dispatcher.ts`/`browser.ts` 修改（接入 xychart，对齐 M9/M10/M11 模式）
> - 移除 `index.ts` 修改（specialized/index.tsx 已分发，不需要修改 editor index.ts）
> - 移除 `migrate/canvas-state-migrator.ts` 引用（M0 已在 types.ts 中实现 migrateXYChartCanvasState，含 'category' → 'band' 迁移）
> - 移除旧测试文件删除项（`xychart-parser.test.ts`/`xychart-serializer.test.ts` 不存在，无需删除）
> - 移除子组件 `axis.tsx`/`bar-plot.tsx`/`line-plot.tsx`/`legend.tsx`/`svg-measure.ts`（渲染器内部直接渲染 SVG，不需要拆分子组件，对齐 M9/M10/M11 pie/timeline/quadrant-renderer 模式；SVG 测量功能不需要，渲染器使用固定布局）
> - 接口签名修订：移除 XYChartParser/XYChartSerializer 类的 DiagramParser/DiagramSerializer 接口（对齐 M8/M9/M10/M11 独立函数模式），新增 parseXYChartCode/serializeXYChart 独立函数
> - XYChartDB 构造函数接收外部 ErrorCollector（对齐 M10/M11，单一数据源原则）
> - 渲染器修复：band/linear 轴类型严格区分（当前实现错误地允许 y-axis 为 band）

## 调用路径

### 解析路径
```
用户输入 xychart-beta 代码（可能含 YAML frontmatter）
  ↓
parseXYChartCode(source, errorCollector?)  // 独立函数入口
  ↓
（每次调用创建新 XYChartDB 实例，不调用 clear()，对齐 M11 模式）
  ↓
1. 提取 YAML frontmatter（如有）→ 解析 config.xyChart 配置
2. jison parser.parse(source)  // 调用 jison 编译产物（内部实现）
  ↓
XYChartDB.setDiagramTitle/setXAxisTitle/setXAxisBand/setXAxisRangeData/setYAxisTitle/setYAxisRangeData/addLinePlot/addBarPlot
  ├─ 'title "X"' → setDiagramTitle('X')
  ├─ 'x-axis "Label" [A, B, C]' → setXAxisTitle('Label') + setXAxisBand([{text:'A'}, {text:'B'}, {text:'C'}])
  ├─ 'x-axis "Label" 0 --> 100' → setXAxisTitle('Label') + setXAxisRangeData(0, 100)
  ├─ 'y-axis "Label" 0 --> 100' → setYAxisTitle('Label') + setYAxisRangeData(0, 100)
  ├─ 'line [10, 20, 30]' → addLinePlot(null, [10, 20, 30])（无名）
  ├─ 'line "Name" [10, 20, 30]' → addLinePlot('Name', [10, 20, 30])
  ├─ 'bar [10, 20, 30]' → addBarPlot(null, [10, 20, 30])
  └─ 'bar "Name" [10, 20, 30]' → addBarPlot('Name', [10, 20, 30])
  ↓
从 XYChartDB 各个 getter 组装 XYChartCanvasState:
  - getDiagramTitle() → canvas.title
  - getAccTitle()/getAccDescription() → canvas.accTitle/accDescription
  - getOrientation() → canvas.orientation
  - getShowDataLabel() → canvas.showDataLabel
  - getPlotColorPalette() → canvas.plotColorPalette
  - getXAxisTitle()/getXAxisType()/getXAxisBand()/getXAxisRangeData() → canvas.xAxis
  - getYAxisTitle()/getYAxisRangeData() → canvas.yAxis（强制 linear）
  - getLinePlots()/getBarPlots() → canvas.series
  - getClasses() → canvas.classDefs
  ↓
私有方法调用时机（在组装 CanvasState 之前）:
  - transformDataWithoutCategory: 当 x-axis 为 linear 时，将 series.data 转换为坐标点
  - setYAxisRangeFromPlotData: 当用户未显式设置 y-axis 范围时，从 series.data 自动计算
  - assignSeriesColor: 为每个 series 分配颜色（若 series.color 未指定）
  ↓
返回 ParseResult { canvas: XYChartCanvasState, errors }
```

### 序列化路径
```
XYChartCanvasState (xychart)
  ↓
serializeXYChart(canvas)  // 独立函数入口
  ↓
1. 输出 YAML frontmatter（如有 config.xyChart 非默认配置）
2. 输出 'xychart-beta'
3. 输出 title（如有，用双引号包裹）
4. 输出 x-axis：
   x-axis "Label" [A, B, C]           // band 轴
   x-axis "Label" 0 --> 100           // linear 轴
   x-axis [A, B, C]                   // 无标题 band 轴
5. 输出 y-axis：
   y-axis "Label" 0 --> 100           // linear 轴（y-axis 不支持 band）
   y-axis 0 --> 100                   // 无标题
6. 输出系列：
   line [10, 20, 30]                  // 无名
   line "Name" [10, 20, 30]           // 有名
   bar [10, 20, 30]
   bar "Name" [10, 20, 30]
  ↓
返回 SerializeResult { mermaid, errors }
```

### 编辑路径
```
用户在 XYChartRenderer 上操作
  ├─ 拖拽数据点 → 更新 data 值 → onCanvasUpdate → serializeXYChart → WebSocket canvas_edit
  ├─ 双击数据点 → 打开 XYChartSeriesPanel → 编辑 name/type/data/color → onCanvasUpdate
  ├─ 右键系列 → "删除" → 移除系列 → onCanvasUpdate
  ├─ 右键画布 → "添加 line 系列"/"添加 bar 系列" → 创建新系列 → onCanvasUpdate
  ├─ 点击配置按钮 → 打开 XYChartConfigPanel → 编辑 title/x-axis/y-axis/orientation/showDataLabel/plotColorPalette → onCanvasUpdate
  └─ 双击坐标轴标签 → 编辑标签 → onCanvasUpdate
```

### 跨模块调用点
- `packages/serializer` → `packages/editor`：通过 CanvasState 类型传递
- `packages/editor` → `packages/serializer`：通过 onCodeChange 回调间接调用
- `packages/vscode-extension` / `packages/web-editor`：通过 WebSocket 接收 CanvasState，渲染 XYChartCanvas

### 跨进程边界
- WebSocket `canvas_update` / `canvas_edit` 消息：CanvasState 联合类型
- webview ↔ extension：postMessage 传递 CanvasState

## 接口签名

> **类型引用**: 所有 CanvasState 层类型从 `packages/serializer/src/types.ts` import，本模块不重新定义。M0 已定义 XYChartCanvasState 使用 `XYAxis`（type: 'band'|'linear'）和 `XYSeries` 类型。

```typescript
// 从 types.ts 引用（不重新定义）
import type {
  XYChartCanvasState,
  XYAxis,
  XYSeries,
  StateClassDefInfo,
  ParseResult,
  SerializeResult,
} from '../types.js';
import type { ErrorCollector } from '../error-collector.js';
```

### XYChartDB 内部类型（定义在 xychart-db.ts）

```typescript
/** 坐标轴数据（DB 内部类型，联合类型） */
type AxisData =
  | { type: 'band'; title: string; categories: string[] }
  | { type: 'linear'; title: string; min: number; max: number };

/** 数据系列（DB 内部类型） */
interface PlotData {
  type: 'line' | 'bar';
  name?: string;  // 可选
  data: number[];
  color?: string;  // 由 plotColorPalette 分配
}

/** XYChart 数据（DB 内部类型） */
interface XYChartData {
  title: string;
  xAxis: AxisData;
  yAxis: AxisData;
  plots: PlotData[];
}

/** XYChart 配置（DB 内部类型） */
interface XYChartConfig {
  chartOrientation: 'vertical' | 'horizontal';
  showDataLabel: boolean;
  plotColorPalette?: string;
}

/** jison 传入的文本对象（对齐官方 LexTextObj） */
export interface LexTextObj {
  text: string;
  type: 'text' | 'markdown';
}

/** XYChart classDef 样式（DB 内部类型） */
export interface XYChartClassDef {
  styles: string[];
}
```

### XYChartDB（移植官方，去除 setTmpSVGG）

```typescript
/**
 * XYChartDB — 官方 XYChartDB 移植版
 *
 * 移植修改:
 *   - 去除 commonDb 依赖（setDiagramTitle/setAccTitle/setAccDescription 直接定义在类中）
 *   - 去除 getConfig/sanitizeText 依赖（text 直接 trim，不调用 sanitizeText）
 *   - 去除 setTmpSVGG（DOM 引用违反 serializer 模块边界，渲染器自己处理布局）
 *   - 去除 configApi/getThemeVariables/SVGGroup/cleanAndMerge 依赖
 *   - getChartDefaultConfig/getChartDefaultThemeConfig 替换为常量
 *   - transformDataWithoutCategory/setYAxisRangeFromPlotData 逻辑保留（自动计算轴范围）
 *   - 构造函数接收外部 ErrorCollector（对齐 M10/M11，单一数据源原则）
 *   - 构造函数中 bind 所有方法（jison parser 遍历 this.yy 的 own 属性）
 *
 * 数据流:
 *   jison 解析器 → XYChartDB.setDiagramTitle/setXAxisTitle/addLinePlot/... → XYChartDB getters → mapToXYChartCanvasState
 */
export class XYChartDB {
  constructor(errorCollector?: ErrorCollector);

  clear(): void;
  getErrorCollector(): ErrorCollector;

  // title / accTitle / accDescription（从 commonDb 移植）
  setDiagramTitle(txt: string): void;
  getDiagramTitle(): string;
  setAccTitle(txt: string): void;
  getAccTitle(): string;
  setAccDescription(txt: string): void;
  getAccDescription(): string;

  // chartOrientation / showDataLabel / plotColorPalette
  setOrientation(orientation: 'horizontal' | 'vertical'): void;
  getOrientation(): 'horizontal' | 'vertical';
  setShowDataLabel(show: boolean): void;
  getShowDataLabel(): boolean;
  setPlotColorPalette(palette: string): void;
  getPlotColorPalette(): string;

  // x-axis（支持 band/linear）
  setXAxisTitle(title: { text: string }): void;
  getXAxisTitle(): string;
  setXAxisRangeData(min: number, max: number): void;
  getXAxisRangeData(): { min: number; max: number };
  setXAxisBand(categories: { text: string }[]): void;
  getXAxisBand(): string[];
  /**
   * 推断 x-axis 类型
   * - 若调用过 setXAxisBand() → 'band'
   * - 若调用过 setXAxisRangeData() → 'linear'
   * - 都未调用 → 默认 'band'（对齐 createEmptyCanvasState）
   */
  getXAxisType(): 'band' | 'linear';

  // y-axis（仅 linear，jison 文法层面禁止 y-axis band 语法，DB 层不定义 setYAxisBand）
  setYAxisTitle(title: { text: string }): void;
  getYAxisTitle(): string;
  setYAxisRangeData(min: number, max: number): void;
  getYAxisRangeData(): { min: number; max: number };

  // 数据系列
  addLinePlot(name: string | null, data: number[]): void;
  addBarPlot(name: string | null, data: number[]): void;
  getLinePlots(): PlotData[];
  getBarPlots(): PlotData[];

  // classDef
  addClass(className: string, styles: string[]): void;
  getClasses(): Record<string, XYChartClassDef>;
}
```

### parseXYChartCode（独立函数，对齐 M9/M10/M11）

```typescript
/**
 * 解析 xychart-beta 代码为 XYChartCanvasState
 *
 * @param source - Mermaid xychart-beta 源代码（可能含 YAML frontmatter）
 * @param errorCollector - 可选的错误收集器，未提供时内部创建
 * @returns ParseResult，成功时 canvas 为 XYChartCanvasState
 */
export function parseXYChartCode(
  source: string,
  errorCollector?: ErrorCollector,
): ParseResult;
```

### serializeXYChart（独立函数，对齐 M9/M10/M11）

```typescript
/**
 * 序列化 XYChartCanvasState 为 Mermaid xychart-beta 代码
 *
 * @param canvas - XYChartCanvasState
 * @returns SerializeResult，包含 mermaid 代码和错误
 */
export function serializeXYChart(canvas: XYChartCanvasState): SerializeResult;

/** XYChartSerializer 类（对齐其他序列化器的类形式） */
export class XYChartSerializer {
  readonly diagramType = 'xychart' as const;
  serialize(canvas: XYChartCanvasState): SerializeResult;
}
```

### xychart-helpers 辅助函数（颜色分配）

```typescript
/** 默认颜色调色板（对齐官方 plotColorPalette 默认值） */
export const DEFAULT_PLOT_COLOR_PALETTE: readonly string[];

/**
 * 为数据系列分配颜色
 * - 若 series.color 已指定 → 使用指定颜色
 * - 否则按系列索引从 plotColorPalette 分配
 * - plotColorPalette 为预定义名称（如 "default"）或 CSV 颜色列表
 *
 * 调用时机: 在 mapToXYChartCanvasState 中调用（解析时分配），渲染器直接读取 series.color
 */
export function assignSeriesColor(
  series: XYSeries,
  index: number,
  palette?: string,
): string;
```

### 编辑器组件

```typescript
/** 数据系列编辑面板 */
export function XYChartSeriesPanel(props: {
  plot: XYSeries;
  classes: StateClassDefInfo[];
  onChange: (updates: Partial<XYSeries>) => void;
  onDelete: () => void;
}): ReactElement;

/** 配置面板 */
export function XYChartConfigPanel(props: {
  config: XYChartCanvasState;
  onChange: (updates: Partial<XYChartCanvasState>) => void;
}): ReactElement;
```

## 关键决策

### 决策 1：方案B 移植官方 XYChartDB
**选择**: 移植官方 `xychartDb.ts`，去除 DOM/D3/getConfig 依赖，移除 setTmpSVGG
**理由**: 
- L0 决策 1 已定"自研 jison 移植"
- 官方 XYChartDB 完整支持 band/linear 轴/line/bar 系列/多系列颜色分配/chartOrientation/showDataLabel/plotColorPalette
- 自研简化版必然丢失轴类型区分和颜色分配（当前实现就是反例）
- institution.md "做最对的，不做最简单的"
- 子Agent验证发现 setTmpSVGG 引用 DOM 违反模块边界（serializer 层禁止引用 DOM），必须移除
**实现要点**:
- 复制 `xychartDb.ts`，删除 `configApi`/`getThemeVariables`/`SVGGroup`/`cleanAndMerge` 依赖
- 移除 `setTmpSVGG` 函数（DOM 引用违反 serializer 模块边界，渲染器使用固定布局，不需要 SVG 测量）
- `getChartDefaultConfig`/`getChartDefaultThemeConfig` 替换为常量
- `transformDataWithoutCategory` 逻辑保留（自动计算轴范围，私有方法，在 mapToXYChartCanvasState 之前调用）
- `setYAxisRangeFromPlotData` 逻辑保留（从数据计算 y 轴范围，私有方法，在 mapToXYChartCanvasState 之前调用）

### 决策 2：方案B 重写 XYChartRenderer（保持 SpecializedShell 集成）
**选择**: 重写现有 `specialized/xychart-renderer.tsx`，保持 SpecializedShell 集成，不新建独立画布
**理由**:
- L0 决策 2 "保留 React Flow + 扩展" — 但 xychart 是笛卡尔坐标系图，非图结构
- React Flow 的节点+边模型不适合 xychart 的坐标轴+数据点模型
- 官方 xychart 也是专用渲染器（SVG axis + plot）
- institution.md "做最对的，不做最简单的" — 强行用 React Flow 会造成更大问题
- **对齐 M8/M9/M10/M11**: 专用渲染器统一使用 SpecializedShell 外壳 + 自定义内容区
**实现要点**:
- SVG 渲染：坐标轴（band/linear）+ 柱状图（rect）+ 折线图（path）+ 图例
- **chartOrientation 布局逻辑**:
  - vertical（默认）：x 轴水平（categories 沿 x 轴），y 轴垂直（数值沿 y 轴）
  - horizontal：x 轴垂直（categories 沿 y 轴），y 轴水平（数值沿 x 轴）— 即坐标轴交换
  - 渲染器根据 canvas.orientation 选择布局函数
- **拖拽逻辑根据 orientation 区分**:
  - vertical 时拖拽 y 像素 → 更新 data 值
  - horizontal 时拖拽 x 像素 → 更新 data 值
- 多系列：bar 分组并排，line 用不同颜色
- **band/linear 轴类型严格区分**: 当前实现错误地允许 y-axis 为 band，修复为 y-axis 强制 linear

### 决策 3：坐标系布局
**选择**: 自研坐标系布局算法
**理由**:
- L0 决策 3 "按图表类型选择最佳布局"
- xychart 是笛卡尔坐标系图，dagre/cose-bilkent 不适合
- 官方使用专用布局：按轴范围映射数据点到像素坐标
**实现要点**:
- band 轴：每个 category 占据相等宽度，x_pixel = (index + 0.5) * categoryWidth
- linear 轴：按 min/max 范围线性映射，x_pixel = (value - min) / (max - min) * axisLength
- y 轴翻转：y_pixel = axisLength - (value - min) / (max - min) * axisLength（SVG y 轴向下）

### 决策 4：方案B 完整编辑面板
**选择**: 实现 XYChartSeriesPanel / XYChartConfigPanel
**理由**:
- 用户要求"必须保证编辑功能完整完善"
- 当前实现编辑能力弱（仅点击数据点编辑数值，无系列管理/配置面板）
**面板功能**:
- XYChartSeriesPanel: 编辑 name/type(line/bar)/data/color，删除系列
- XYChartConfigPanel: 编辑 title/x-axis（title/type/categories 或 min-max）/y-axis（title/min-max）/chartOrientation/showDataLabel/plotColorPalette

### 决策 5：保留 CanvasState 作为数据模型
**选择**: XYChartCanvasState 引用 M0 types.ts 中已定义的类型（XYAxis.type 使用 'band'|'linear'）
**理由**:
- L0 决策 5 "保留 CanvasState 联合类型"
- 单一数据源原则
- WebSocket 消息统一使用 CanvasState 联合类型
- M0 已定义 XYChartCanvasState 使用 XYAxis（type: 'band'|'linear'）和 XYSeries 类型
**注意**: 此模块的 CanvasState 字段与当前实现不兼容，需破坏性重构（符合"无过渡期"原则）
**迁移策略**: M0 已在 types.ts 中实现 migrateXYChartCanvasState 函数（含 'category' → 'band' 轴类型迁移），M12 在破坏性重构时自动调用此函数迁移旧数据（特别是 'category' → 'band' 的迁移，以及 series → series 字段对齐）

### 决策 6：轴类型严格区分
**选择**: x-axis 支持 band/linear，y-axis 仅支持 linear
**理由**:
- 官方语法：x-axis 可以是 band（类别）或 linear（数值范围），y-axis 仅 linear
- 当前实现错误地允许 y-axis 为 category 类型
- institution.md "程序错误不可包容 — 必须修复"
**实现要点**:
- 解析时：y-axis 尝试解析为 band → 报错
- 类型系统：yAxis 类型强制为 `{ type: 'linear'; ... }`

### 决策 7：系列名可选
**选择**: line/bar 系列名可选，无名时自动分配颜色
**理由**:
- 官方语法 `line [10, 20, 30]`（无名）和 `line "Name" [10, 20, 30]`（有名）都支持
- 无名系列按顺序从 plotColorPalette 分配颜色
- 有名系列在图例中显示名称
**实现要点**:
- 解析时：name 可选，null 时自动分配 "Series N"
- 序列化时：无名系列输出 `line [data]`，有名系列输出 `line "Name" [data]`

### 决策 8：YAML frontmatter 配置支持
**选择**: 解析 YAML frontmatter 中的 config.xyChart 配置
**理由**:
- 官方示例 2 和 3 使用 YAML frontmatter 配置 showDataLabel 和 plotColorPalette
- 当前实现完全丢失 frontmatter 配置
**实现要点**:
- YAML 解析使用 `js-yaml` 库（项目已有依赖，若无则新增）
- parseXYChartCode 预处理：检测 `---\n...\n---` frontmatter，提取后从 source 中移除，再传给 jison parser
- config.xyChart 字段映射表：
  - `config.xyChart.showDataLabel` → canvas.showDataLabel
  - `config.xyChart.chartOrientation` → canvas.orientation
  - `config.xyChart.plotColorPalette` → canvas.plotColorPalette
- 序列化时：仅当 showDataLabel/orientation/plotColorPalette 有非默认值时输出 frontmatter

## 评审检查点

- [x] 文件清单已明确，模块边界无违反（serializer 不引用 React/DOM，editor 不引用 MCP/WebSocket）
- [x] 调用路径已画出，数据流转无断裂（解析→DB→各个 getter→mapToCanvasState→渲染；编辑→序列化→WebSocket）
- [x] 接口签名已定义，类型严格无 `any`（XYChartDB/parseXYChartCode/serializeXYChart/编辑器组件全部 typed）
- [x] 无架构缺陷（band/linear 轴/line/bar 系列/多系列颜色/chartOrientation/showDataLabel/plotColorPalette/frontmatter 全部支持）
- [x] 设计符合"做最对的，不做最简单的"（移植官方 DB + 重写专用渲染器而非简化）
- [x] 无 fallback 掩盖缺陷（不支持的场景报错而非静默丢弃）
- [x] 无过渡期代码（直接重写，不保留旧实现）
- [x] 无与现有架构冲突（CanvasState 联合类型不变，仅重构字段）

## 评审记录
- 评审时间：2026-06-21（v1/v2），2026-06-23（v3/v3.1/v4）
- 评审结论：v4 实现完成，子 Agent 独立审查发现的必须修复项已全部修复
- 修订历史：
  - v1（2026-06-21）：初始设计
  - v2（2026-06-21）：M0 类型统一修订
    - 移除 XYChartCanvasState/XYAxis/XYSeries 的重定义，改为从 `packages/serializer/src/types.ts` import
    - 移除 setTmpSVGG DOM 引用（违反 serializer 模块边界），SVG 测量功能移至 editor 层实现
    - 确保 XYAxis.type 使用 'band'|'linear'（M0 已改用这两个值）
    - 添加 migrateCanvasState 迁移函数引用（M0 已提供，破坏性重构时调用，特别是 'category' → 'band' 的迁移）
    - 文件清单中 `types.ts` 改为"不修改"（M0 已定义）
    - 保留 XYChartAST 作为 AST 层特有类型
  - v3（2026-06-23）：与代码库一致性修订（基于 M7/M8/M9/M10/M11 实现经验 + 代码库现状检查）
    - 文件清单全面修订：
      - 移除 `xychart-types.ts`（AxisData/PlotData/XYChartData/XYChartConfig/LexTextObj 定义在 xychart-db.ts）
      - 移除 `xychart-jison-builder.ts`（jison 编译产物由 `scripts/compile-jison.mts` 自动生成）
      - `xychart.jison` 位置改为 `jison/xychart.jison`（对齐 M1-M6/M8/M10/M11）
      - 测试文件路径改为 `test/xychart/xychart-behavior.test.ts`（遵循项目 test/ 目录约定）
      - 编辑器组件路径从 `panels/` 改为 `components/xychart/`（对齐 M8/M9/M10/M11）
      - 渲染器改为重写现有 `specialized/xychart-renderer.tsx`（保持 SpecializedShell，不新建 `xychart-canvas.tsx`）
      - 新增 `parse-dispatcher.ts`/`serialize-dispatcher.ts`/`browser.ts` 修改（接入 xychart，对齐 M9/M10/M11 模式）
      - 移除 `index.ts` 修改（specialized/index.tsx 已分发，不需要修改 editor index.ts）
      - 移除 `migrate/canvas-state-migrator.ts` 引用（M0 已在 types.ts 中实现 migrateXYChartCanvasState）
      - 移除旧测试文件删除项（不存在，无需删除）
      - 移除 `axis.tsx`/`bar-plot.tsx`/`line-plot.tsx`/`legend.tsx`/`svg-measure.ts` 子组件（渲染器内部直接渲染 SVG，不需要拆分子组件，对齐 M9/M10/M11 pie/timeline/quadrant-renderer 模式；SVG 测量功能不需要，渲染器使用固定布局）
    - 接口签名修订：
      - 移除 XYChartParser/XYChartSerializer 类的 DiagramParser/DiagramSerializer 接口（对齐 M8/M9/M10/M11 独立函数模式）
      - 新增 parseXYChartCode/serializeXYChart 独立函数（对齐 M9/M10/M11 模式，含 errorCollector 可选参数）
      - XYChartDB 构造函数接收外部 ErrorCollector（对齐 M10/M11，单一数据源原则）
      - XYChartDB 去除 setTmpSVGG（DOM 引用违反 serializer 模块边界）
      - XYChartDB 去除 getXYChartData()/getXYChartConfig() 聚合 getter，改为各个独立 getter（对齐 M11 QuadrantDB 模式）
      - 移除 XYChartAST 类型定义（M0 ast/index.ts 已定义 XYChartAST/XYAxisAST/XYPlotAST）
      - 移除 Axis/BarPlot/LinePlot/Legend/measureSvgText 子组件接口（渲染器内部直接渲染）
      - 编辑器组件返回类型从 JSX.Element 改为 ReactElement
      - import 路径从 `@mermaid-serializer/types` 改为相对路径 `../types.js`（对齐 M11）
      - 移除 TypedParseResult（实际是 ParseResult）、MigrateCanvasStateFn（实际是 migrateCanvasState）引用
    - 调用路径修订：解析路径对齐 parseXYChartCode 模式，移除 xychart-jison-builder.parse（内部实现细节），getXYChartData()/getXYChartConfig() → 各个 getter 组装；序列化路径 XYChartSerializer.serialize → serializeXYChart；编辑路径 XYChartCanvas → XYChartRenderer，handleCodeChange → onCanvasUpdate
    - 决策 2 修订：从"新建 XYChartCanvas"改为"重写现有 xychart-renderer.tsx"（对齐 M8/M9/M10/M11）
    - 决策 4 修订：补充 plotColorPalette 编辑功能
    - 决策 5 修订：迁移策略引用 migrateXYChartCanvasState（M0 已在 types.ts 实现，非 canvas-state-migrator.ts）
    - 代码库现状确认：
      - types.ts 已定义 XYChartCanvasState/XYAxis/XYSeries（XYAxis.type 使用 'band'|'linear'）
      - migrateXYChartCanvasState 已实现（含 'category' → 'band' 轴类型迁移）
      - xychart-renderer.tsx 已存在（322 行，但编辑能力弱，仅点击数据点编辑数值，无系列管理/配置面板；且 y-axis 错误地允许 band 类型）
      - specialized/index.tsx 已分发 xychart
      - parse-dispatcher/serialize-dispatcher 已有 xychart case（返回 buildParseFailure/空 mermaid，需改为真实解析/序列化）
      - compile-jison.mts 已配置 xychart.jison 编译支持（已确认）
      - browser.ts 已导出类型和 parseXYChart（jison-parser 占位 notImplemented）
      - jison-parser.ts 中 parseXYChart 返回 notImplemented（需改为真实 jison parser）
  - v3.1（2026-06-23）：子 Agent 独立审查问题修复
    - C1 修复：getXAxisType() 判断逻辑明确化（setXAxisBand → 'band'，setXAxisRangeData → 'linear'，都未调用 → 默认 'band'）
    - C2 修复：y-axis 强制 linear 约束明确为 jison 文法层面禁止 y-axis band 语法（路径 A），DB 层不定义 setYAxisBand 方法，移除接口签名矛盾注释
    - C3 修复：新增 xychart-helpers 辅助函数 assignSeriesColor 签名，明确颜色分配时机（在 mapToXYChartCanvasState 中调用，解析时分配）
    - C4 修复：决策 8 补充 YAML frontmatter 解析实现细节（js-yaml 库、预处理流程、字段映射表、序列化条件）
    - C5 修复：决策 2 补充 chartOrientation 渲染逻辑（vertical/horizontal 布局差异、拖拽逻辑区分）
    - C6 修复：调用路径补充私有方法调用时机（transformDataWithoutCategory/setYAxisRangeFromPlotData/assignSeriesColor 在组装 CanvasState 之前调用）
    - S1 修复：getClasses() 返回类型从 Record<string, unknown> 改为 Record<string, XYChartClassDef>（新增 XYChartClassDef 类型）
    - S2 修复：XYChartSeriesPanel 添加 classes: StateClassDefInfo[] 字段（对齐 M11 QuadrantPointPanel）
    - S5 修复：调用路径明确"每次调用创建新 XYChartDB 实例，不调用 clear()，对齐 M11 模式"
    - S6 修复：决策 1 移除 svg-measure.ts 矛盾描述，统一为"渲染器使用固定布局，不需要 SVG 测量功能"
  - v4（2026-06-23）：子 Agent 独立审查必须修复项（架构缺陷）
    - 问题 A+B 修复：渲染器移除本地 `formatNumber`/`getDefaultColor` 重复定义，改为从 `@mermaid2aichat/serializer` 导入 `formatDataValue`/`DEFAULT_PLOT_COLOR_PALETTE`（单一数据源原则）
    - 问题 C 修复：XYChartDB 移除本地 `DEFAULT_PLOT_COLOR_PALETTE` 字符串常量，改为从 `xychart-helpers.ts` 导入 `DEFAULT_PLOT_COLOR_PALETTE_STR`（单一数据源原则）
    - 问题 D 修复：xychart-parser.ts 移除本地 `DEFAULT_PLOT_COLOR_PALETTE_STR` 常量，改为从 `xychart-helpers.ts` 导入（单一数据源原则）
    - 问题 E 修复：`extractFrontmatter` YAML 解析失败时返回错误而非静默丢弃（禁止 fallback 掩盖缺陷），新增 ParseError 返回通道
    - 问题 F+G 修复：重构 `serializeFrontmatter` 使用结构化对象构建（避免字符串拼接 filter 匹配错误），统一使用 `config.xyChart.plotColorPalette` 路径（对齐设计文档决策 8 字段映射表，单一数据源）
    - 新增 4 个测试用例：showDataLabel+plotColorPalette 同时序列化、YAML 解析失败错误返回、config.xyChart.plotColorPalette 路径 round-trip、showDataLabel+plotColorPalette 同时 round-trip
    - 验证结果：serializer typecheck 通过、editor typecheck 通过、772 tests passed（含 85 个 xychart 测试）、27 server tests passed
