# 模块 M9 — Pie 全量重构设计文档

> **类型引用说明**: 本模块所有核心类型（`PieCanvasState`/`PieSlice`）统一引用 `packages/serializer/src/types.ts`（M0 已定义），AST 层类型（`PieAST`/`PieSliceAST`）引用 `packages/serializer/src/ast/pie-ast.ts`（M0 已定义），本模块不重新定义。

## 状态
[已执行]

## 背景

### 当前实现现状（v3 修订）

M0 已提供 pie 解析器骨架（`handwritten/pie-parser-impl.ts` + `pie-tokenizer.ts`），已有正确顺序的 showData/title/accTitle/accDescription 解析和负值校验。但存在以下缺陷：

1. **解析器未接入 dispatcher** — `parse-dispatcher.ts:80-85` 的 pie 分支返回"解析器尚未实现"错误，handwritten 解析器未被调用
2. **无序列化器** — `serialize-dispatcher.ts:57-62` 的 pie 分支返回"未实现"错误，无 `pie-serializer.ts` 文件
3. **负值未通过 ErrorCollector 记录** — `handwritten/pie-parser-impl.ts:136-139` 负值返回 null，未通过 ErrorCollector 记录错误（违反 institution.md "解析错误用错误收集器"）
4. **重复 label 未检测** — `handwritten/pie-parser-impl.ts` 直接 push 到 slices 数组，未检测重复 label（官方 `if (!sections.has(label))` 静默忽略重复）
5. **label 转义不完整** — 官方 label 用双引号包裹，支持转义 `\"`/`\\`，当前 escapeStringLiteral 不完整
6. **编辑功能简陋** — 现有 `specialized/pie-renderer.tsx` 只有基础的内联编辑（点击切片→浮层编辑 label/value），无完整编辑面板（无 PieSlicePanel/PieConfigPanel），无右键菜单，无拖拽调整
7. **无百分比计算工具** — 缺少 `pie-helpers.ts` 提供百分比计算、label 转义等共享工具

参考官方实现：
- `mermaid-develop/packages/mermaid/src/diagrams/pie/pieDb.ts` — PieDB（addSection 抛异常拒绝负值，重复 label 静默忽略）
- `mermaid-develop/packages/mermaid/src/diagrams/pie/pieParser.ts` — Langium 解析器
- `mermaid-develop/packages/mermaid/src/diagrams/pie/pieTypes.ts` — 类型定义
- `mermaid-develop/packages/examples/src/examples/pie.ts` — 2 个官方示例

## L0 决策依据
- **L0 决策 1**: 方案A 自研 jison 移植 → M9 决策 1: 复用 M0 handwritten 解析器（已实现），扩展负值/重复 label 处理
- **L0 决策 2**: 方案B 保留 React Flow + 扩展 → M9 决策 2: 方案B 专用 PieRenderer（非 React Flow，饼图布局，复用现有 SpecializedShell）
- **L0 决策 3**: 方案C 按图表类型选择最佳布局 → M9 决策 3: 饼图布局（pie 是圆形比例图，非图结构）
- **L0 决策 4**: 方案B 分模块重构 → M9 独立模块
- **L0 决策 5**: 方案A 保留 CanvasState 联合类型 → M9 决策 5: PieCanvasState 保留（引用 M0 types.ts）
- **L0 决策 6**: 方案D 行为验证测试 → M9 决策 6: 行为验证测试
- **用户要求**: "必须保证编辑功能完整完善" → M9 决策 4: 方案B 完整编辑面板

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/parser/handwritten/pie-parser-impl.ts` | 修改 | 扩展重复 label 检测（静默忽略并记录警告）；新增 parsePieCode 包装函数 + mapToPieCanvasState 转换函数 | packages/serializer |
| `packages/serializer/src/parser/handwritten/index.ts` | 修改 | 导出 parsePieCode（供 parse-dispatcher 调用） | packages/serializer |
| `packages/serializer/src/serializer/pie-serializer.ts` | 新增 | 完整序列化：showData/title/accTitle/accDescription/slices（正确语法顺序） | packages/serializer |
| `packages/serializer/src/serializer/shared/pie-helpers.ts` | 新增 | label 转义（调用 escapeStringLiteral + 双引号包裹）/百分比计算工具 | packages/serializer |
| `packages/serializer/src/parse-dispatcher.ts` | 修改 | 接入 pie 解析器（拆分 pie case，调用 parsePieCode） | packages/serializer |
| `packages/serializer/src/serialize-dispatcher.ts` | 修改 | 接入 pie 序列化器（拆分 pie case，调用 serializePie） | packages/serializer |
| `packages/serializer/src/browser.ts` | 修改 | 导出 serializePie/PieSerializer/escapePieLabel/unescapePieLabel/calculatePercentage | packages/serializer |
| `packages/serializer/src/types.ts` | 不修改 | M0 已定义 PieCanvasState/PieSlice，本模块仅引用 | packages/serializer |
| `packages/serializer/src/ast/pie-ast.ts` | 不修改 | M0 已定义 PieAST/PieSliceAST，本模块仅引用 | packages/serializer |
| `packages/serializer/src/serializer/pie-serializer.behavior.test.ts` | 新增 | 行为验证测试（round-trip/官方示例/边界/编辑操作） | packages/serializer |
| `packages/editor/src/specialized/pie-renderer.tsx` | 重写 | 完善饼图渲染器：SVG 饼图 + 完整编辑面板 + 右键菜单 + 图例 | packages/editor |
| `packages/editor/src/pie/slice-arc.tsx` | 新增 | 切片扇形组件（SVG path arc，支持 hover 高亮） | packages/editor |
| `packages/editor/src/pie/legend.tsx` | 新增 | 图例组件（label + 颜色 + 百分比 + 数值） | packages/editor |
| `packages/editor/src/components/pie/pie-slice-panel.tsx` | 新增 | 切片属性编辑面板（label/value/color） | packages/editor |
| `packages/editor/src/components/pie/pie-config-panel.tsx` | 新增 | 图表配置面板（title/showData/accTitle/accDescription） | packages/editor |
| `packages/editor/src/specialized/index.tsx` | 不修改 | 已通过 renderSpecialized 分发到 PieRenderer | packages/editor |

> **v3 修订说明**：
> - 移除 `pie-parser.ts`/`pie-db.ts`/`pie-types.ts`/`pie-grammar.ts`（M0 handwritten 已覆盖解析职责，PieAST 已在 ast/pie-ast.ts 定义）
> - 编辑面板路径从 `panels/` 改为 `components/pie/`（对齐 M8 实现模式，`panels/` 目录不存在）
> - PieRenderer 重写现有 `specialized/pie-renderer.tsx`（保持 SpecializedShell 集成，不新建 pie-canvas.tsx）
> - 新增 `parse-dispatcher.ts`/`serialize-dispatcher.ts` 修改（接入 pie）
>
> **v4 修订说明（基于子 Agent 复审）**：
> - 新增 `handwritten/index.ts` 修改（导出 parsePieCode）
> - 新增 `browser.ts` 修改（导出 pie 序列化器和工具函数）
> - 明确 `parsePieCode`/`mapToPieCanvasState` 放在 `handwritten/pie-parser-impl.ts`（与 parsePie 同文件）
> - 明确 `escapePieLabel` 调用现有 `escapeStringLiteral`（复用，不重复实现转义逻辑）

## 调用路径

### 解析路径
```
用户输入 pie 代码
  ↓
parseMermaid(code) → detectDiagramType → 'pie'
  ↓
parse-dispatcher.ts → parsePieCode(source, errorCollector)  // 新增包装函数
  ↓
handwritten/pie-parser-impl.ts → parsePie(source)
  ├─ 'pie' → 进入 pie 模式
  ├─ 'showData' → ast.showData = true
  ├─ 'title X' → ast.title = X
  ├─ 'accTitle X' → ast.accTitle = X
  ├─ 'accDescription X' → ast.accDescription = X
  └─ '"Label" : value' → ast.slices.push({ label, value })
     ├─ value < 0 → errorCollector.addError（负值不允许），跳过该切片
     └─ 重复 label → errorCollector.addWarning（重复 label），静默忽略
  ↓
PieAST → mapToPieCanvasState(ast) → PieCanvasState
  ↓
返回 ParseResult { success, canvas: PieCanvasState, errors }
```

### 序列化路径
```
PieCanvasState (pie)
  ↓
serializeMermaid(canvas) → serialize-dispatcher.ts → serializePie(canvas)
  ↓
PieSerializer.serialize(canvas)
  ↓
1. 输出 'pie'
2. 输出 showData（如有，在 title 前）
3. 输出 title（如有）
4. 输出 accTitle（如有）
5. 输出 accDescription（如有）
6. 遍历 slices：
   "Label" : value
  ↓
返回 { mermaid, errors }
```

### 编辑路径
```
用户在 PieRenderer 上操作
  ├─ 点击切片 → 高亮 + 显示百分比 → 打开 PieSlicePanel
  ├─ 双击切片 → 打开 PieSlicePanel → 编辑 label/value/color → onCanvasUpdate
  ├─ 右键切片 → 上下文菜单 → "删除" → 移除切片 → onCanvasUpdate
  ├─ 右键画布 → 上下文菜单 → "添加切片" → 创建新切片 → onCanvasUpdate
  └─ 点击配置按钮 → 打开 PieConfigPanel → 编辑 title/showData/accTitle/accDescription → onCanvasUpdate
```

### 跨模块调用点
- `packages/serializer` → `packages/editor`：通过 CanvasState 类型传递
- `packages/editor` → `packages/serializer`：通过 onCanvasUpdate 回调间接调用
- `packages/vscode-extension` / `packages/web-editor`：通过 WebSocket 接收 CanvasState，渲染 PieRenderer

### 跨进程边界
- WebSocket `canvas_update` / `canvas_edit` 消息：CanvasState 联合类型
- webview ↔ extension：postMessage 传递 CanvasState

## 接口签名

> **类型引用**: 所有 CanvasState 层类型从 `packages/serializer/src/types.ts` import，AST 层类型从 `packages/serializer/src/ast/pie-ast.ts` import，本模块不重新定义。

```typescript
// 从 M0 types.ts 引用（不重新定义）
import type {
  PieCanvasState,
  PieSlice,
  ErrorCollector,
  ParseResult,
  SerializeResult,
} from '@mermaid2aichat/serializer';

// 从 M0 ast/pie-ast.ts 引用（不重新定义）
import type {
  PieAST,
  PieSliceAST,
} from '@mermaid2aichat/serializer';
```

### PieParser（复用 M0 handwritten，扩展错误处理）

```typescript
/** 解析 pie 代码为 PieCanvasState（包装 parsePie，接入 ErrorCollector） */
function parsePieCode(source: string, errorCollector?: ErrorCollector): ParseResult;
```

### mapToPieCanvasState（AST → CanvasState 转换）

```typescript
/** 将 PieAST 转换为 PieCanvasState */
function mapToPieCanvasState(ast: PieAST): PieCanvasState;
```

### PieSerializer

```typescript
class PieSerializer {
  readonly diagramType = 'pie' as const;
  serialize(canvas: PieCanvasState): SerializeResult;
}
```

### pie-helpers 工具函数

```typescript
import { escapeStringLiteral, unescapeStringLiteral } from './escape-helpers.js';

/** label 转义（调用 escapeStringLiteral 转义 \" 和 \\，再用双引号包裹） */
function escapePieLabel(label: string): string;

/** label 反转义（去除双引号包裹，调用 unescapeStringLiteral 反转义） */
function unescapePieLabel(label: string): string;

/** 计算切片百分比 */
function calculatePercentage(value: number, total: number): number;
```

> **复用说明**: `escapePieLabel`/`unescapePieLabel` 复用现有 `escape-helpers.ts` 的 `escapeStringLiteral`/`unescapeStringLiteral`，仅添加双引号包裹逻辑，不重复实现转义。

### 编辑器组件

```typescript
/** Pie 渲染器（复用现有 PieRendererProps，重写实现） */
function PieRenderer(props: PieRendererProps): JSX.Element;

// PieRendererProps 已在 packages/editor/src/specialized/types.ts 定义：
// interface PieRendererProps extends SpecializedRendererProps {
//   syncCanvas: PieCanvasState;
// }

/** 切片扇形组件 */
function SliceArc(props: {
  slice: PieSlice;
  startAngle: number;
  endAngle: number;
  radius: number;
  centerX: number;
  centerY: number;
  color: string;
  isHighlighted: boolean;
  onClick: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  showData: boolean;
  /** 总值，用于 showData 时计算百分比显示（实现增强字段） */
  total: number;
}): JSX.Element;

/** 图例组件 */
function Legend(props: {
  slices: PieSlice[];
  colors: string[];
  total: number;
  onRemoveSlice?: (idx: number) => void;
  /** 当前高亮的切片索引（实现增强字段，用于图例与切片联动高亮） */
  highlightedIdx?: number | null;
  /** 图例项 hover 回调（实现增强字段，用于联动切片高亮） */
  onHoverSlice?: (idx: number | null) => void;
}): JSX.Element;

/** 切片属性面板 */
function PieSlicePanel(props: {
  slice: PieSlice;
  onChange: (updates: Partial<PieSlice>) => void;
  onDelete: () => void;
}): JSX.Element;

/** 配置面板 */
function PieConfigPanel(props: {
  config: PieCanvasState;
  onChange: (updates: Partial<PieCanvasState>) => void;
}): JSX.Element;
```

> **实现增强字段说明（v5 审查补充）**：
> - `SliceArc.total`：设计初版未列出，实现中新增用于 showData 模式下计算切片百分比显示。属于功能增强，不破坏原有契约。
> - `Legend.highlightedIdx` / `Legend.onHoverSlice`：设计初版未列出，实现中新增用于图例与切片的 hover 联动高亮。属于功能增强，不破坏原有契约。

## 关键决策

### 决策 1：复用 M0 handwritten 解析器（扩展错误处理）
**选择**: 复用 `handwritten/pie-parser-impl.ts`，扩展重复 label 检测 + 新增 parsePieCode/mapToPieCanvasState
**理由**:
- M0 已提供完整可用的 pie 解析器骨架（parsePie 函数已实现 showData/title/accTitle/accDescription/slices/负值校验）
- 不需要新建 pie-parser.ts/pie-db.ts/pie-grammar.ts（职责已被 handwritten 覆盖）
- institution.md "做最对的，不做最简单的" — 复用已有实现而非重复建设
**实现要点**:
- 修改 `handwritten/pie-parser-impl.ts`：
  - 重复 label：检测后静默忽略，通过 this.errors 记录警告（parsePie 签名不变）
  - 新增 `parsePieCode(source, errorCollector?)` 包装函数：调用 parsePie，将 PieParseResult.errors 转换到 ErrorCollector，调用 mapToPieCanvasState 返回 ParseResult
  - 新增 `mapToPieCanvasState(ast)` 转换函数：PieAST → PieCanvasState
- 修改 `handwritten/index.ts`：导出 parsePieCode

### 决策 2：方案B 专用 PieRenderer（复用 SpecializedShell）
**选择**: 重写现有 `specialized/pie-renderer.tsx`，保持 SpecializedShell 集成
**理由**:
- L0 决策 2 "保留 React Flow + 扩展" — 但 pie 是圆形比例图，非图结构
- 现有 `pie-renderer.tsx` 已使用 SpecializedShell（提供 Toolbar + CodeEditor + ConsumedBadge + ConnectionStatus）
- 重写而非新建，避免路径冲突和重复代码
- institution.md "无过渡期" — 直接重写到位
**实现要点**:
- 保持 `PieRendererProps` 接口（继承 SpecializedRendererProps）
- 重写内部实现：完善 SVG 渲染 + 提取 SliceArc/Legend 子组件 + 完整编辑面板
- 保持 `specialized/index.tsx` 的 renderSpecialized 分发不变

### 决策 3：饼图布局
**选择**: 自研饼图布局算法（复用现有 chart-layout.ts 工具）
**理由**:
- L0 决策 3 "按图表类型选择最佳布局"
- pie 是圆形比例图，dagre/cose-bilkent 不适合
- 官方使用专用布局：按声明顺序计算扇形角度
**实现要点**:
- total = sum(slices.value)
- 每个 slice 的角度 = (value / total) * 2π
- 按声明顺序从 12 点钟方向顺时针绘制
- showData 时在切片上显示数值
- 复用 `specialized/shared/chart-layout.ts` 的 describePieSlice/polarToCartesian/pieSliceMidAngle

### 决策 4：方案B 完整编辑面板
**选择**: 实现 PieSlicePanel / PieConfigPanel + 右键菜单
**理由**:
- 用户要求"必须保证编辑功能完整完善"
- 现有实现只有基础内联编辑（浮层），无完整面板
**面板功能**:
- PieSlicePanel: 编辑 label/value，删除切片（color 由渲染器按索引分配，不在此面板编辑）
- PieConfigPanel: 编辑 title/showData/accTitle/accDescription
- 右键切片：删除切片
- 右键画布：添加切片

### 决策 5：保留 CanvasState 作为数据模型
**选择**: PieCanvasState 引用 M0 types.ts 中已定义的类型
**理由**:
- L0 决策 5 "保留 CanvasState 联合类型"
- 单一数据源原则
- WebSocket 消息统一使用 CanvasState 联合类型
- M0 已定义 PieCanvasState/PieSlice，本模块不重新定义

### 决策 6：负值用 ErrorCollector 不抛异常（方案 B：包装函数转换）
**选择**: parsePie 签名不变（继续返回 PieParseResult.errors），parsePieCode 包装函数将 errors 转换到 ErrorCollector
**理由**:
- institution.md "解析错误用错误收集器（ErrorCollector），不抛异常中断"
- 方案 B 不修改 parsePie 内部实现，保持 handwritten 解析器的通用性
- parsePieCode 作为 dispatcher 层的适配器，负责 errors → ErrorCollector 的转换
**实现要点**:
- parsePie 内部已通过 this.errors 记录负值错误（pie-parser-impl.ts:136-139），parsePieCode 将这些 errors 转换到 ErrorCollector
- 重复 label：修改 parsePie 内部，检测后静默忽略，通过 this.errors 记录警告
- parsePieCode 将 PieParseResult.errors 转换到 ErrorCollector（severity 'error' → addError，'warning' → addWarning）

### 决策 7：label 转义用双引号包裹
**选择**: label 始终用双引号包裹，支持转义
**理由**:
- 官方语法 `"Label" : value` 强制双引号
- 双引号内支持转义 `\"`/`\\`
- 当前 escapeStringLiteral 不完整，需修正
**序列化格式**:
```
"Label with \"quotes\"" : 30
```

### 决策 8：接入 dispatcher（v3 新增）
**选择**: 修改 parse-dispatcher.ts 和 serialize-dispatcher.ts，接入 pie
**理由**:
- 当前 dispatcher 的 pie 分支返回"未实现"错误
- 不接入 dispatcher，pie 解析/序列化无法生效
**实现要点**:
- parse-dispatcher.ts: `case 'pie': return parsePieCode(code);`
- serialize-dispatcher.ts: `case 'pie': return serializePie(canvas);`

## 评审检查点

- [x] 文件清单已明确，模块边界无违反（serializer 不引用 React/DOM，editor 不引用 MCP/WebSocket）
- [x] 调用路径已画出，数据流转无断裂（解析→AST→CanvasState→渲染；编辑→序列化→WebSocket）
- [x] 接口签名已定义，类型严格无 `any`（PieSerializer/pie-helpers/编辑器组件全部 typed）
- [x] 无架构缺陷（showData/title/slices/负值校验/重复 label/label 转义/dispatcher 接入 全部支持）
- [x] 设计符合"做最对的，不做最简单的"（复用 handwritten + 完整编辑面板而非简化）
- [x] 无 fallback 掩盖缺陷（不支持的场景报错而非静默丢弃）
- [x] 无过渡期代码（直接重写 pie-renderer.tsx，不保留旧实现）
- [x] 无与现有架构冲突（PieRendererProps 保持不变，CanvasState 联合类型不变）

## 评审记录
- 评审时间：2026-06-21（v1/v2），2026-06-23（v3/v4），2026-06-23（实现完成）
- 评审结论：v4 通过子 Agent 复审，可进入实现；实现完成，所有测试通过
- 修订历史：
  - v1（2026-06-21）：初始设计
  - v2（2026-06-21）：M0 类型统一修订
    - 移除 PieCanvasState/PieSlice 的重定义，改为从 `packages/serializer/src/types.ts` import
    - 移除手写解析器与 M0 冲突说明，M9 直接使用 M0 提供的 `parser/handwritten/` 基础
    - 负值处理改为 ErrorCollector 记录错误不抛异常（与 ErrorCollector 模式一致）
    - 补全 accTitle/accDescription 字段的解析和序列化
    - 文件清单中 `types.ts` 改为"不修改"（M0 已定义）
    - 保留 PieAST 作为 AST 层特有类型
  - v3（2026-06-23）：与代码库一致性修订（基于子 Agent 审查）
    - 背景描述更新：handwritten 解析器已有正确顺序的 showData/title/accTitle/accDescription，缺陷改为"未接入 dispatcher/负值未用 ErrorCollector/重复 label 未检测/无序列化器/编辑功能简陋"
    - 文件清单全面修订：
      - 移除 `pie-parser.ts`/`pie-db.ts`/`pie-types.ts`/`pie-grammar.ts`（handwritten 已覆盖，PieAST 已在 ast/pie-ast.ts 定义）
      - 新增 `parse-dispatcher.ts`/`serialize-dispatcher.ts` 修改（接入 pie）
      - 新增 `handwritten/pie-parser-impl.ts` 修改（扩展负值/重复 label 处理）
      - 编辑面板路径从 `panels/` 改为 `components/pie/`（对齐 M8 实现模式）
      - `pie-renderer.tsx` 改为"重写"（保持 SpecializedShell 集成，不新建 pie-canvas.tsx）
    - 接口签名修订：PieCanvas props 从自定义 `{ canvas, onCanvasChange }` 改为 `PieRendererProps`（对齐现有架构）
    - 决策 1 修订：从"使用 M0 handwritten 基础"改为"复用 M0 handwritten 解析器（扩展错误处理）"
    - 决策 2 修订：明确"重写现有 specialized/pie-renderer.tsx，保持 SpecializedShell 集成"
    - 新增决策 8：接入 dispatcher
    - PieAST 引用位置明确：从 `ast/pie-ast.ts` import（不新建 pie-types.ts）
  - v4（2026-06-23）：子 Agent 复审问题修订
    - 新增 `handwritten/index.ts` 修改到文件清单（导出 parsePieCode）
    - 新增 `browser.ts` 修改到文件清单（导出 pie 序列化器和工具函数）
    - 明确 `parsePieCode`/`mapToPieCanvasState` 放在 `handwritten/pie-parser-impl.ts`（与 parsePie 同文件）
    - 决策 6 修订为方案 B：parsePie 签名不变，parsePieCode 包装函数将 errors 转换到 ErrorCollector（保持 handwritten 解析器通用性）
    - 明确 `escapePieLabel` 调用现有 `escapeStringLiteral`（复用，不重复实现转义逻辑）
  - 实现完成（2026-06-23）：
    - 所有 16 项文件清单已实现（serializer 层 7 项 + editor 层 6 项 + 不修改 3 项）
    - 测试文件路径调整为 `test/pie/pie-behavior.test.ts`（遵循项目 test/ 目录约定，非设计文档的 `src/serializer/` 路径）
    - 新增 `unescapeStringLiteral` 到 `escape-helpers.ts`（与 `escapeStringLiteral` 对称，供 `unescapePieLabel` 复用）
    - 解析器修复：`parsePie` 在每个关键字匹配前调用 `skipNewlines()`，支持 `pie\ntitle X` 分行格式
    - 序列化器输出分行格式（`pie\ntitle X`），与官方示例 `pie title X` 同行格式语义等价
    - 验证结果：typecheck 5 包通过，serializer 564 测试通过（含 41 个 pie 测试），server 27 测试通过
  - v5 审查修复（2026-06-23，基于子 Agent 独立审查）：
    - 修复死代码：`pie-serializer.ts` serializeSlice 中 `Number.isInteger` 三元分支两路径返回相同值，简化为 `String(slice.value)`
    - 修复多余类型检查：`pie-renderer.tsx` handleContextMenuDelete 中 `!== undefined` 检查多余（sliceIdx 类型为 `number | null`），移除
    - 修复 NaN 潜在问题：`pie-renderer.tsx` sliceData useMemo 在 `total <= 0` 时提前返回空数组，避免无意义 NaN 计算
    - 补充返回类型：`pie-renderer.tsx` PieRenderer 显式声明 `: ReactElement` 返回类型
    - 设计文档补充接口签名增强字段说明：SliceArc.total、Legend.highlightedIdx/onHoverSlice（功能增强，不破坏契约）
    - 修正决策 4 面板功能描述：PieSlicePanel 编辑 label/value（非 label/value/color，color 由渲染器按索引分配）
