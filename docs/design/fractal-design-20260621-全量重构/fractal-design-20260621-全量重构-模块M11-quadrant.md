# 模块 M11 — Quadrant Chart 全量重构设计文档

> **类型引用说明**: 本模块所有核心类型（`QuadrantCanvasState`/`QuadrantPoint`/`StateClassDefInfo`/`NodeStyle`）统一引用 `packages/serializer/src/types.ts`（M0 已定义），本模块不重新定义。仅保留 AST 层特有的 `QuadrantAST` 类型。

## 状态
[已执行]

## 背景
当前 quadrantChart 实现存在严重缺陷（语法完全错误，与官方语法不兼容）：
1. **x-axis 语法错误** — 当前 `x-axis 标签 [0, 100]`，官方 `x-axis Low Reach --> High Reach`（用 `-->` 分隔左右标签，无 min/max）
2. **y-axis 语法错误** — 当前 `y-axis 标签 [0, 100]`，官方 `y-axis Low Engagement --> High Engagement`（同 x-axis）
3. **坐标范围错误** — 当前用 0-100，官方用 0-1（归一化坐标）
4. **quadrant 编号错误** — 当前 quadrant-1=右上，官方 quadrant-1=右上（正确），但当前未明确象限布局
5. **point 样式不支持** — 官方 `Campaign A: [0.3, 0.6] radius: 9`（radius/color/stroke-color/stroke-width 样式），当前完全丢失
6. **classDef 不支持** — 官方 `classDef urgent color: #ff3300` 定义样式类，当前完全丢失
7. **class 应用不支持** — 官方 `Book dentist appointment:::urgent: [0.72, 0.62]` 应用样式类，当前完全丢失
8. **无编辑器画布** — 当前无 QuadrantCanvas 组件
9. **无编辑面板** — 当前无 QuadrantPointPanel/QuadrantConfigPanel

> **注**: width/height 是渲染器配置项（通过 mermaid config 设置），非 quadrantChart 语法。官方 jison 文法不含 width/height token。本模块渲染器自管理 SVG 尺寸，不映射到 CanvasState。

参考官方实现：
- `mermaid-develop/packages/mermaid/src/diagrams/quadrant-chart/quadrantDb.ts` — QuadrantDB
- `mermaid-develop/packages/mermaid/src/diagrams/quadrant-chart/quadrantBuilder.ts` — QuadrantBuilder
- `mermaid-develop/packages/mermaid/src/diagrams/quadrant-chart/parser/quadrant.jison` — jison 文法
- `mermaid-develop/packages/mermaid/src/diagrams/quadrant-chart/utils.ts` — 样式验证
- `mermaid-develop/packages/examples/src/examples/quadrant-chart.ts` — 2 个官方示例

## L0 决策依据
- **L0 决策 1**: 方案A 自研 jison 移植 → M11 决策 1: 方案B 移植官方 QuadrantDB
- **L0 决策 2**: 方案B 保留 React Flow + 扩展 → M11 决策 2: 方案B 专用 QuadrantCanvas（非 React Flow，2x2 矩阵布局）
- **L0 决策 3**: 方案C 按图表类型选择最佳布局 → M11 决策 3: 2x2 矩阵布局（quadrant 是象限图，非图结构）
- **L0 决策 4**: 方案B 分模块重构 → M11 独立模块
- **L0 决策 5**: 方案A 保留 CanvasState 联合类型 → M11 决策 5: QuadrantCanvasState 引用 M0 types.ts（已使用 leftText/rightText/topText/bottomText 字段）
- **L0 决策 6**: 方案D 行为验证测试 → M11 决策 6: 行为验证测试
- **用户要求**: "必须保证编辑功能完整完善" → M11 决策 4: 方案B 完整编辑面板

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/jison/quadrant.jison` | 新增 | 移植官方 quadrant.jison 文法，修改：`yy.getCommonDb().setDiagramTitle/setAccTitle/setAccDescription` → `yy.setDiagramTitle/setAccTitle/setAccDescription`；移除 `getConfig`/`sanitizeText`/`commonClear` 依赖 | packages/serializer |
| `packages/serializer/src/parser/quadrant-db.ts` | 新增 | 官方 QuadrantDB 移植（去除 DOM/D3/getConfig/sanitizeText 依赖，去除 QuadrantBuilder 中间层，DB 直接存储数据；构造函数接收外部 ErrorCollector，对齐 M10 timeline-db.ts） | packages/serializer |
| `packages/serializer/src/parser/quadrant-utils.ts` | 新增 | validateHexCode/validateSizeInPixels/validateNumber/InvalidStyleError 样式验证（移植官方 utils.ts） | packages/serializer |
| `packages/serializer/src/parser/quadrant-parser.ts` | 新增 | 解析器入口：调用 jison parser + QuadrantDB + mapToQuadrantCanvasState（独立函数 parseQuadrantCode，对齐 M9/M10） | packages/serializer |
| `packages/serializer/src/serializer/quadrant-serializer.ts` | 新增 | 完整序列化：title/x-axis/y-axis/quadrants/points/classDef/class（独立函数 serializeQuadrant，对齐 M9/M10） | packages/serializer |
| `packages/serializer/src/serializer/shared/quadrant-helpers.ts` | 新增 | 坐标归一化验证/样式序列化/classDef 合并 | packages/serializer |
| `packages/serializer/src/parse-dispatcher.ts` | 修改 | 接入 quadrant 解析器（case 'quadrantChart' 调用 parseQuadrantCode，从 buildParseFailure 改为真实解析） | packages/serializer |
| `packages/serializer/src/serialize-dispatcher.ts` | 修改 | 接入 quadrant 序列化器（case 'quadrantChart' 调用 serializeQuadrant） | packages/serializer |
| `packages/serializer/src/browser.ts` | 修改 | 导出 parseQuadrantCode/serializeQuadrant/QuadrantSerializer/QuadrantDB | packages/serializer |
| `packages/serializer/src/types.ts` | 不修改 | M0 已定义 QuadrantCanvasState/QuadrantPoint（含归一化坐标和 leftText/rightText 字段） | packages/serializer |
| `packages/serializer/test/quadrant/quadrant-behavior.test.ts` | 新增 | 行为验证测试（round-trip/官方示例/边界/编辑操作） | packages/serializer |
| `packages/editor/src/specialized/quadrant-renderer.tsx` | 重写 | 完善四象限渲染器：修复坐标范围（0-100→0-1）+ 完整编辑面板 + 右键菜单 + point 样式 + classDef 支持（保持 SpecializedShell 集成） | packages/editor |
| `packages/editor/src/components/quadrant/quadrant-point-panel.tsx` | 新增 | 数据点属性编辑面板（label/x/y/className/radius/color/strokeColor/strokeWidth） | packages/editor |
| `packages/editor/src/components/quadrant/quadrant-config-panel.tsx` | 新增 | 图表配置面板（title/x-axis/y-axis/quadrants/classDef） | packages/editor |
| `packages/editor/src/specialized/index.tsx` | 不修改 | 已通过 renderSpecialized 分发到 QuadrantRenderer | packages/editor |

> **v3 修订说明（基于代码库一致性 + M7/M8/M9/M10 实现经验）**：
> - 移除 `quadrant-builder.ts`（简化：QuadrantDB 直接存储数据，不需要 QuadrantBuilder 中间层；渲染器自己处理布局，不需要 D3 scaleLinear）
> - 移除 `quadrant-types.ts`（QuadrantDB 内部类型 StylesObject/QuadrantData 定义在 quadrant-db.ts）
> - 移除 `quadrant-jison-builder.ts`（jison 编译产物由 `scripts/compile-jison.mts` 自动生成，M0 已预留 quadrant.jison 编译支持）
> - `quadrant.jison` 位置改为 `jison/quadrant.jison`（对齐 M1-M6/M8/M10）
> - 测试文件路径改为 `test/quadrant/quadrant-behavior.test.ts`（遵循项目 test/ 目录约定，对齐 M7/M8/M9/M10）
> - 编辑器组件路径从 `panels/` 改为 `components/quadrant/`（对齐 M8/M9/M10 实现模式，`panels/` 目录不存在）
> - 渲染器改为重写现有 `specialized/quadrant-renderer.tsx`（保持 SpecializedShell 集成，不新建 `quadrant-canvas.tsx`，对齐 M8/M9/M10 模式）
> - 新增 `parse-dispatcher.ts`/`serialize-dispatcher.ts`/`browser.ts` 修改（接入 quadrant，对齐 M9/M10 模式）
> - 移除 `index.ts` 修改（specialized/index.tsx 已分发，不需要修改 editor index.ts）
> - 移除 `migrate/canvas-state-migrator.ts` 引用（M0 已在 types.ts 中实现 migrateQuadrantCanvasState，含 0-100→0-1 坐标迁移）
> - 移除旧测试文件删除项（`quadrant-parser.test.ts`/`quadrant-serializer.test.ts` 不存在，无需删除）
> - 接口签名修订：移除 QuadrantParser/QuadrantSerializer 类（对齐 M8/M9/M10 独立函数模式），新增 parseQuadrantCode/serializeQuadrant 独立函数
> - QuadrantDB 构造函数接收外部 ErrorCollector（对齐 M10 timeline-db.ts，单一数据源原则）
> - 渲染器修复：坐标范围从 0-100 改为 0-1（对齐 types.ts QuadrantPoint 定义）

## 调用路径

### 解析路径
```
用户输入 quadrantChart 代码
  ↓
parseQuadrantCode(source, errorCollector?)  // 独立函数入口
  ↓
jison parser.parse(source)  // 调用 jison 编译产物（内部实现）
  ↓
QuadrantDB.setQuadrant1Text/setXAxisLeftText/addPoint/addClass/...
  ├─ 'title X' → setDiagramTitle(X)
  ├─ 'x-axis Low Reach --> High Reach' → setXAxisLeftText('Low Reach') + setXAxisRightText('High Reach')
  ├─ 'y-axis Low Engagement --> High Engagement' → setYAxisBottomText('Low Engagement') + setYAxisTopText('High Engagement')
  ├─ 'quadrant-1 We should expand' → setQuadrant1Text('We should expand')
  ├─ 'quadrant-2 Need to promote' → setQuadrant2Text('Need to promote')
  ├─ 'quadrant-3 Re-evaluate' → setQuadrant3Text('Re-evaluate')
  ├─ 'quadrant-4 May be improved' → setQuadrant4Text('May be improved')
  ├─ 'Campaign A: [0.3, 0.6]' → addPoint({text:'Campaign A'}, '', 0.3, 0.6, [])
  ├─ 'Campaign A: [0.3, 0.6] radius: 9' → addPoint({text:'Campaign A'}, '', 0.3, 0.6, ['radius: 9'])
  ├─ 'classDef urgent color: #ff3300' → addClass('urgent', ['color: #ff3300'])
  └─ 'Book dentist appointment:::urgent: [0.72, 0.62]' → addPoint({text:'Book dentist appointment'}, 'urgent', 0.72, 0.62, [])
  ↓
从 QuadrantDB 各个 getter 组装 QuadrantCanvasState:
  - getDiagramTitle() → canvas.title
  - getXAxisLeftText()/getXAxisRightText() → canvas.xAxis
  - getYAxisTopText()/getYAxisBottomText() → canvas.yAxis
  - getQuadrant1Text()~getQuadrant4Text() → canvas.quadrants
  - getPoints() → canvas.points（含 x/y/label/className/style）
  - getClasses() → canvas.classDefs
  ↓
返回 ParseResult { canvas: QuadrantCanvasState, errors }
```

### 序列化路径
```
QuadrantCanvasState (quadrantChart)
  ↓
serializeQuadrant(canvas)  // 独立函数入口
  ↓
1. 输出 'quadrantChart'
2. 输出 title（如有）
3. 输出 x-axis：x-axis LeftText --> RightText
4. 输出 y-axis：y-axis BottomText --> TopText
5. 输出 quadrant-1 ~ quadrant-4
6. 输出 classDef（如有）
7. 输出 points：
   Label: [x, y]                          // 无样式
   Label: [x, y] radius: 9                // 有样式
   Label:::className: [x, y]              // 应用 class
  ↓
返回 SerializeResult { mermaid, errors }
```

### 编辑路径
```
用户在 QuadrantRenderer 上操作
  ├─ 拖拽数据点 → 更新 x/y（归一化坐标 0-1） → onCanvasUpdate → serializeQuadrant → WebSocket canvas_edit
  ├─ 双击数据点 → 打开 QuadrantPointPanel → 编辑 label/x/y/className/radius/color/strokeColor/strokeWidth → onCanvasUpdate
  ├─ 右键数据点 → "删除" → 移除点 → onCanvasUpdate
  ├─ 右键画布 → "添加数据点" → 创建新点（默认 [0.5, 0.5]） → onCanvasUpdate
  ├─ 点击配置按钮 → 打开 QuadrantConfigPanel → 编辑 title/x-axis/y-axis/quadrants/classDef → onCanvasUpdate
  └─ 双击象限标题 → 编辑象限文本 → onCanvasUpdate
```

### 跨模块调用点
- `packages/serializer` → `packages/editor`：通过 CanvasState 类型传递
- `packages/editor` → `packages/serializer`：通过 onCodeChange 回调间接调用
- `packages/vscode-extension` / `packages/web-editor`：通过 WebSocket 接收 CanvasState，渲染 QuadrantCanvas

### 跨进程边界
- WebSocket `canvas_update` / `canvas_edit` 消息：CanvasState 联合类型
- webview ↔ extension：postMessage 传递 CanvasState

## 接口签名

> **类型引用**: 所有 CanvasState 层类型从 `packages/serializer/src/types.ts` import，本模块不重新定义。M0 已定义 QuadrantCanvasState 使用 `xAxis: { leftText, rightText }` 和 `yAxis: { topText, bottomText }` 字段，QuadrantPoint 的 x/y 为 0-1 归一化坐标。

```typescript
// 从 types.ts 引用（不重新定义）
import type {
  QuadrantCanvasState,
  QuadrantPoint,
  StateClassDefInfo,
  NodeStyle,
  ParseResult,
  SerializeResult,
} from '../types.js';
import type { ErrorCollector } from '../error-collector.js';
```

### QuadrantDB 内部类型（定义在 quadrant-db.ts）

```typescript
/** 样式对象（DB 内部类型，对应官方 StylesObject） */
export interface StylesObject {
  radius?: number;
  color?: string;
  strokeColor?: string;
  strokeWidth?: string;
}

/** jison 传入的文本对象（对齐官方 LexTextObj） */
export interface LexTextObj {
  text: string;
  type: 'text' | 'markdown';
}
```

### QuadrantDB（移植官方，去除 QuadrantBuilder 中间层）

```typescript
/**
 * QuadrantDB — 官方 QuadrantDB 移植版
 *
 * 移植修改:
 *   - 去除 commonDb 依赖（setDiagramTitle/setAccTitle/setAccDescription 直接定义在类中）
 *   - 去除 getConfig/sanitizeText 依赖（text 直接 trim，不调用 sanitizeText）
 *   - 去除 QuadrantBuilder 中间层（DB 直接存储数据，渲染器自己处理布局）
 *   - 去除 themeVariables/themeConfig（渲染器自己管理颜色）
 *   - 构造函数接收外部 ErrorCollector（对齐 M10 timeline-db.ts，单一数据源原则）
 *   - 构造函数中 bind 所有方法（jison parser 遍历 this.yy 的 own 属性）
 *
 * 数据流:
 *   jison 解析器 → QuadrantDB.setQuadrant1Text/addPoint/addClass/... → QuadrantDB getters → mapToQuadrantCanvasState
 */
export class QuadrantDB {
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

  // 象限文本
  setQuadrant1Text(textObj: LexTextObj): void;
  setQuadrant2Text(textObj: LexTextObj): void;
  setQuadrant3Text(textObj: LexTextObj): void;
  setQuadrant4Text(textObj: LexTextObj): void;
  getQuadrant1Text(): string;
  getQuadrant2Text(): string;
  getQuadrant3Text(): string;
  getQuadrant4Text(): string;

  // 坐标轴标签
  setXAxisLeftText(textObj: LexTextObj): void;
  setXAxisRightText(textObj: LexTextObj): void;
  setYAxisTopText(textObj: LexTextObj): void;
  setYAxisBottomText(textObj: LexTextObj): void;
  getXAxisLeftText(): string;
  getXAxisRightText(): string;
  getYAxisTopText(): string;
  getYAxisBottomText(): string;

  // 数据点
  addPoint(textObj: LexTextObj, className: string, x: number, y: number, styles: string[]): void;
  getPoints(): Array<{ x: number; y: number; text: string; className?: string; style?: StylesObject }>;

  // classDef
  addClass(className: string, styles: string[]): void;
  getClasses(): Record<string, StylesObject>;

  // 样式解析
  parseStyles(styles: string[]): StylesObject;
}
```

### parseQuadrantCode（独立函数，对齐 M9/M10）

```typescript
/**
 * 解析 quadrantChart 代码为 QuadrantCanvasState
 *
 * @param source - Mermaid quadrantChart 源代码
 * @param errorCollector - 可选的错误收集器，未提供时内部创建
 * @returns ParseResult，成功时 canvas 为 QuadrantCanvasState
 */
export function parseQuadrantCode(
  source: string,
  errorCollector?: ErrorCollector,
): ParseResult;
```

### serializeQuadrant（独立函数，对齐 M9/M10）

```typescript
/**
 * 序列化 QuadrantCanvasState 为 Mermaid quadrantChart 代码
 *
 * @param canvas - QuadrantCanvasState
 * @returns SerializeResult，包含 mermaid 代码和错误
 */
export function serializeQuadrant(canvas: QuadrantCanvasState): SerializeResult;

/** QuadrantSerializer 类（对齐其他序列化器的类形式） */
export class QuadrantSerializer {
  readonly diagramType = 'quadrantChart' as const;
  serialize(canvas: QuadrantCanvasState): SerializeResult;
}
```

### 编辑器组件

```typescript
/** 数据点属性面板 */
export function QuadrantPointPanel(props: {
  point: QuadrantPoint;
  classes: StateClassDefInfo[];
  onChange: (updates: Partial<QuadrantPoint>) => void;
  onDelete: () => void;
}): ReactElement;

/** 配置面板 */
export function QuadrantConfigPanel(props: {
  config: QuadrantCanvasState;
  onChange: (updates: Partial<QuadrantCanvasState>) => void;
}): ReactElement;
```

## 关键决策

### 决策 1：方案B 移植官方 QuadrantDB（去除 QuadrantBuilder 中间层）
**选择**: 移植官方 `quadrantDb.ts`，去除 DOM/D3/getConfig/sanitizeText 依赖，去除 QuadrantBuilder 中间层
**理由**: 
- L0 决策 1 已定"自研 jison 移植"
- 官方 QuadrantDB 完整支持 x-axis（左右标签）/y-axis（上下标签）/quadrant-1~4/points/classDef/class/width/height/样式验证
- 自研简化版必然丢失样式验证和 classDef 语义（当前实现就是反例）
- institution.md "做最对的，不做最简单的"
- **去除 QuadrantBuilder 理由**: 官方 QuadrantBuilder（623 行）包含 D3 scaleLinear 布局计算、themeConfig 主题色管理，这些在我们的架构中由渲染器自己处理（SVG 固定布局 + 自管理颜色）。QuadrantDB 直接存储数据即可，不需要 Builder 中间层
**实现要点**:
- 复制 `quadrantDb.ts` 的 setX/addPoint/addClass/parseStyles 逻辑
- 删除 `getConfig`/`sanitizeText`/`commonClear` 依赖（text 直接 trim）
- 删除 `QuadrantBuilder` 依赖（DB 直接用类字段存储数据）
- 删除 `themeVariables`/`themeConfig`（渲染器自己管理颜色）
- `parseStyles` 逻辑保留（含 validateHexCode/validateSizeInPixels/validateNumber）
- 构造函数接收外部 ErrorCollector（对齐 M10 timeline-db.ts）
- 构造函数中 bind 所有方法（jison parser 遍历 this.yy 的 own 属性）

### 决策 2：方案B 重写 QuadrantRenderer（保持 SpecializedShell 集成）
**选择**: 重写现有 `specialized/quadrant-renderer.tsx`，保持 SpecializedShell 集成，不新建独立画布
**理由**:
- L0 决策 2 "保留 React Flow + 扩展" — 但 quadrant 是 2x2 矩阵，非图结构
- React Flow 的节点+边模型不适合 quadrant 的象限+数据点模型
- 官方 quadrant 也是专用渲染器（SVG）
- institution.md "做最对的，不做最简单的" — 强行用 React Flow 会造成更大问题
- **对齐 M8/M9/M10**: 专用渲染器统一使用 SpecializedShell 外壳 + 自定义内容区
**实现要点**:
- SVG 渲染：4 个象限单元格（2x2 网格）+ 数据点（circle）+ 坐标轴标签
- 象限布局：quadrant-1=右上，quadrant-2=左上，quadrant-3=左下，quadrant-4=右下
- 数据点位置：x = (point.x * width), y = ((1 - point.y) * height)（y 轴翻转）
- **坐标范围修复**: 从 0-100 改为 0-1（对齐 types.ts QuadrantPoint 定义）
- 支持 point 样式（radius/color/strokeColor/strokeWidth）
- 支持 classDef 样式合并（classDef 优先级低，point 自身样式覆盖）

### 决策 3：2x2 矩阵布局
**选择**: 自研 2x2 矩阵布局算法
**理由**:
- L0 决策 3 "按图表类型选择最佳布局"
- quadrant 是 2x2 矩阵，dagre/cose-bilkent 不适合
- 官方使用专用布局：4 个象限固定位置，数据点按归一化坐标定位
**实现要点**:
- 画布尺寸：width × height（默认 400×400）
- 象限尺寸：width/2 × height/2
- quadrant-1（右上）：x ∈ [width/2, width], y ∈ [0, height/2]
- quadrant-2（左上）：x ∈ [0, width/2], y ∈ [0, height/2]
- quadrant-3（左下）：x ∈ [0, width/2], y ∈ [height/2, height]
- quadrant-4（右下）：x ∈ [width/2, width], y ∈ [height/2, height]

### 决策 4：方案B 完整编辑面板
**选择**: 实现 QuadrantPointPanel / QuadrantConfigPanel
**理由**:
- 用户要求"必须保证编辑功能完整完善"
- 当前实现无编辑面板
**面板功能**:
- QuadrantPointPanel: 编辑 label/x/y/className/radius/color/strokeColor/strokeWidth，删除点
- QuadrantConfigPanel: 编辑 title/x-axis（左右标签）/y-axis（上下标签）/quadrant-1~4/classDef

### 决策 5：保留 CanvasState 作为数据模型
**选择**: QuadrantCanvasState 引用 M0 types.ts 中已定义的类型（使用 leftText/rightText/topText/bottomText 字段）
**理由**:
- L0 决策 5 "保留 CanvasState 联合类型"
- 单一数据源原则
- WebSocket 消息统一使用 CanvasState 联合类型
- M0 已定义 QuadrantCanvasState 使用 leftText/rightText/topText/bottomText 字段
**注意**: 此模块的 CanvasState 字段与当前实现不兼容，需破坏性重构（符合"无过渡期"原则）
**迁移策略**: M0 已提供 migrateCanvasState 函数，M11 在破坏性重构时调用此函数迁移旧数据（如 `xAxis.label` → `xAxis.leftText`/`xAxis.rightText`，`xAxis.min`/`xAxis.max` 丢弃，坐标 0-100 → 0-1 归一化）

### 决策 6：坐标归一化（0-1）
**选择**: 数据点坐标使用 0-1 归一化值
**理由**:
- 官方语法 `Campaign A: [0.3, 0.6]` 使用归一化坐标
- 当前实现用 0-100 是错误的
- 归一化坐标与画布尺寸解耦，便于缩放
**实现要点**:
- 解析时：直接读取 0-1 值
- 渲染时：x_pixel = point.x * width, y_pixel = (1 - point.y) * height（y 轴翻转，因为 SVG y 轴向下）

### 决策 7：样式验证移植
**选择**: 移植官方 validateHexCode/validateSizeInPixels/validateNumber
**理由**:
- 官方对样式值有严格验证（hex 颜色、像素值、数字）
- 无效样式抛 InvalidStyleError（程序错误不可包容）
- institution.md "程序错误不可包容 — 必须修复"
**实现要点**:
- validateHexCode: 验证 `#RRGGBB` 格式
- validateSizeInPixels: 验证 `Npx` 格式
- validateNumber: 验证纯数字
- 无效样式 → ErrorCollector 记录错误

### 决策 8：classDef 和 class 应用
**选择**: 支持 classDef 定义样式类 + `:::className` 应用到数据点
**理由**:
- 官方语法 `classDef urgent color: #ff3300` + `Label:::urgent: [x, y]`
- 当前实现完全丢失 classDef 和 class 应用
**实现要点**:
- 解析时：addClass(name, styles) 存储到 classes Map
- 解析时：addPoint 时 className 参数关联到 classDef
- 渲染时：合并 point 自身样式和 classDef 样式（classDef 优先级低，point 自身样式覆盖）
- 序列化时：先输出 classDef，再输出 points（含 `:::className`）

## 评审检查点

- [x] 文件清单已明确，模块边界无违反（serializer 不引用 React/DOM，editor 不引用 MCP/WebSocket）
- [x] 调用路径已画出，数据流转无断裂（解析→DB→getQuadrantData→mapToCanvasState→渲染；编辑→序列化→WebSocket）
- [x] 接口签名已定义，类型严格无 `any`（QuadrantDB/QuadrantParser/QuadrantSerializer/编辑器组件全部 typed）
- [x] 无架构缺陷（x-axis/y-axis/quadrants/points/classDef/class/width/height/样式验证/归一化坐标 全部支持）
- [x] 设计符合"做最对的，不做最简单的"（移植官方 DB + 专用画布而非简化）
- [x] 无 fallback 掩盖缺陷（不支持的场景报错而非静默丢弃）
- [x] 无过渡期代码（直接重写，不保留旧实现）
- [x] 无与现有架构冲突（CanvasState 联合类型不变，仅重构字段）

## 评审记录
- 评审时间：2026-06-21（v1/v2），2026-06-23（v3/v3.1/v4 实现）
- 评审结论：v3.1 用户已确认，v4 实现完成并通过验证
- 修订历史：
  - v1（2026-06-21）：初始设计
  - v2（2026-06-21）：M0 类型统一修订
    - 移除 QuadrantCanvasState/QuadrantPoint 的重定义，改为从 `packages/serializer/src/types.ts` import
    - 确保坐标归一化（M0 已将 QuadrantPoint 的 x/y 改为 0-1 归一化）
    - 确保 xAxis/yAxis 使用 leftText/rightText/topText/bottomText（M0 已改用这些字段）
    - 添加 migrateCanvasState 迁移函数引用（M0 已提供，破坏性重构时调用）
    - 文件清单中 `types.ts` 改为"不修改"（M0 已定义）
    - 保留 QuadrantAST 作为 AST 层特有类型
  - v3（2026-06-23）：与代码库一致性修订（基于 M7/M8/M9/M10 实现经验 + 代码库现状检查）
    - 文件清单全面修订：
      - 移除 `quadrant-builder.ts`（简化：QuadrantDB 直接存储数据，不需要 QuadrantBuilder 中间层；渲染器自己处理布局，不需要 D3 scaleLinear）
      - 移除 `quadrant-types.ts`（StylesObject/LexTextObj 定义在 quadrant-db.ts）
      - 移除 `quadrant-jison-builder.ts`（jison 编译产物由 `scripts/compile-jison.mts` 自动生成，M0 已预留 quadrant.jison 编译支持）
      - `quadrant.jison` 位置改为 `jison/quadrant.jison`（对齐 M1-M6/M8/M10）
      - 测试文件路径改为 `test/quadrant/quadrant-behavior.test.ts`（遵循项目 test/ 目录约定）
      - 编辑器组件路径从 `panels/` 改为 `components/quadrant/`（对齐 M8/M9/M10）
      - 渲染器改为重写现有 `specialized/quadrant-renderer.tsx`（保持 SpecializedShell，不新建 `quadrant-canvas.tsx`）
      - 新增 `parse-dispatcher.ts`/`serialize-dispatcher.ts`/`browser.ts` 修改（接入 quadrant，对齐 M9/M10 模式）
      - 移除 `index.ts` 修改（specialized/index.tsx 已分发，不需要修改 editor index.ts）
      - 移除 `migrate/canvas-state-migrator.ts` 引用（M0 已在 types.ts 中实现 migrateQuadrantCanvasState）
      - 移除旧测试文件删除项（不存在，无需删除）
      - 移除 `quadrant-cell.tsx`/`point-marker.tsx`/`axis-label.tsx` 子组件（渲染器内部直接渲染 SVG，不需要拆分子组件，对齐 M9 pie-renderer 模式）
    - 接口签名修订：
      - 移除 QuadrantParser/QuadrantSerializer 类的 DiagramParser/DiagramSerializer 接口（对齐 M8/M9/M10 独立函数模式）
      - 新增 parseQuadrantCode/serializeQuadrant 独立函数（对齐 M9/M10 模式，含 errorCollector 可选参数）
      - QuadrantDB 构造函数接收外部 ErrorCollector（对齐 M10 timeline-db.ts，单一数据源原则）
      - QuadrantDB 去除 QuadrantBuilder 依赖（直接用类字段存储数据）
      - QuadrantDB 去除 setWidth/setHeight（渲染器自己管理尺寸，不映射到 CanvasState）
      - 编辑器组件返回类型从 JSX.Element 改为 ReactElement
      - 移除 QuadrantCanvas/QuadrantCell/PointMarker/AxisLabel 子组件接口（渲染器内部直接渲染）
    - 调用路径修订：解析路径对齐 parseQuadrantCode 模式，编辑路径对齐 onCanvasUpdate + SpecializedShell
    - 决策 1 修订：明确去除 QuadrantBuilder 中间层的理由（渲染器自己处理布局）
    - 决策 2 修订：从"新建 QuadrantCanvas"改为"重写现有 quadrant-renderer.tsx"（对齐 M8/M9/M10）
    - 代码库现状确认：
      - types.ts 已定义 QuadrantCanvasState/QuadrantPoint（0-1 归一化坐标）
      - migrateQuadrantCanvasState 已实现（含 0-100→0-1 坐标迁移）
      - quadrant-renderer.tsx 已存在（235 行，但坐标范围错误使用 0-100，需修复为 0-1）
      - specialized/index.tsx 已分发 quadrantChart
      - parse-dispatcher/serialize-dispatcher 已有 quadrantChart case（返回 buildParseFailure，需改为真实解析）
      - compile-jison.mts 已配置 quadrant.jison 编译
      - browser.ts 已导出类型和 parseQuadrant（jison-parser 占位）
  - v3.1（2026-06-23）：调用路径与接口签名内部一致性修复
    - 背景第 8 条修正：width/height 是渲染器配置项（通过 mermaid config），非 quadrantChart 语法。官方 jison 文法不含 width/height token。本模块渲染器自管理 SVG 尺寸，不映射到 CanvasState
    - 解析路径修订：`QuadrantParser.parse` → `parseQuadrantCode`；移除 `quadrant-jison-builder.parse`（内部实现细节）；移除 `setWidth`/`setHeight`；`QuadrantDB.getQuadrantData()` → 各个 getter 组装 QuadrantCanvasState
    - 序列化路径修订：`QuadrantSerializer.serialize` → `serializeQuadrant`；移除 width/height 输出
    - 编辑路径修订：`QuadrantCanvas` → `QuadrantRenderer`；`handleCodeChange` → `onCanvasUpdate`；移除 width/height 编辑
    - 决策 4 修订：QuadrantConfigPanel 移除 width/height 编辑
  - v4（2026-06-23）：实现完成修复记录
    - types.ts 修订：QuadrantPoint 新增 `radius?: number` 字段（支持官方 `radius: N` 语法）；migrateQuadrantCanvasState 保留 radius 字段
    - quadrant-db.ts 修复：addPoint 的 x/y 参数类型从 `number` 改为 `number | string`，内部用 parseFloat 转换（jison 文法 point_x/point_y 规则返回字符串，需转换为数字确保 CanvasState 中 x/y 为 number 类型）
    - quadrant-renderer.tsx 重写：坐标范围从 0-100 修复为 0-1 归一化（dataToSvg/svgToData 函数）；添加 QuadrantPointPanel/QuadrantConfigPanel 编辑面板；添加右键上下文菜单（删除/添加数据点）；支持 point 样式（radius/color/strokeColor/strokeWidth）；支持 classDef 样式合并（使用 mergeClassDefStyle，point 自身样式覆盖 classDef 基础样式）；添加拖拽数据点更新坐标；添加选中高亮环；添加空状态提示
    - 子 Agent 审查修复（4 个 Critical + 4 个 Suggested）：
      - C1 修复：jison 文法 `.` → `\.` 转义（point_x/point_y 规则中 `.` 是正则通配符，会匹配任意字符，修复为 `\.` 只匹配小数点）
      - C2 修复：serializeQuadrant 添加坐标范围验证（调用 isValidNormalizedCoordinate，超出 0-1 范围时记录到 errors，不 fallback 不静默丢弃）
      - C3 修复：quadrant-renderer.tsx 拖拽坐标转换添加 CSS 缩放比例计算（getBoundingClientRect 返回 CSS 像素，需转换为 SVG 逻辑像素）
      - C4 修复：formatCoordinate 添加浮点精度处理（toFixed(6) 截断精度噪声如 0.30000000000000004，parseFloat 去除尾随零）
      - S1 修复：addPoint 添加 NaN 检查（parseFloat 返回 NaN 时通过 ErrorCollector 记录错误并跳过该数据点）
      - S2 修复：parseStyles 改用 indexOf(':') + slice 替代 split，避免值中含冒号时被过度分割
      - S3 修复：mergeClassDefStyle 简化冗余赋值逻辑（移除 `...point.style` 展开后又被覆盖的冗余代码）
      - S8 修复：quadrant-renderer.tsx 添加 useEffect 监听 points.length 变化，selectedIdx 越界时重置为 null
    - 验证结果：typecheck 5 个包通过；serializer 测试 687 个通过（含 74 个 quadrant 测试）；server 测试 27 个通过
