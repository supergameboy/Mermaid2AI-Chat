# 模块 M10 — Timeline 全量重构设计文档

> **类型引用说明**: 本模块所有核心类型（`TimelineCanvasState`/`TimelineSection`/`TimelinePeriod`/`TimelineEvent`）统一引用 `packages/serializer/src/types.ts`（M0 已定义），本模块不重新定义。仅保留 AST 层特有的 `TimelineAST` 类型。

## 状态
[已执行]

## 背景
当前 timeline 实现存在严重缺陷：
1. **section 完全不支持** — 官方 `section Q1 Foundations` 语法完全丢失，当前仅支持 title + periods
2. **多事件语法错误** — 官方 `January : Team hired : Tech stack chosen`（同时间段多事件用 `:` 分隔），当前序列化为 `period : event1 : event2` 但解析时仅取第一个 `:` 后的内容
3. **续行事件不支持** — 官方 `2004 : Facebook` 后续行 `: Google`（空时间段表示追加事件到上一时间段），当前解析逻辑错误
4. **direction 不支持** — 官方 `direction LR`/`direction TB` 不支持
5. **依赖关系简化** — 官方 addTask(period, length, event) 三参数，当前仅用 period + event
6. **score/length 字段丢失** — 官方 task.score 表示时间段长度，当前完全丢失
7. **无编辑器画布** — 当前无 TimelineCanvas 组件
8. **无编辑面板** — 当前无 TimelinePeriodPanel/TimelineEventPanel
9. **布局简化** — 当前无布局算法，官方使用专用时间轴布局（水平/垂直）

参考官方实现：
- `mermaid-develop/packages/mermaid/src/diagrams/timeline/timelineDb.js` — TimelineDB
- `mermaid-develop/packages/mermaid/src/diagrams/timeline/parser/timeline.jison` — jison 文法
- `mermaid-develop/packages/mermaid/src/diagrams/timeline/timelineRenderer.ts` — 水平渲染器
- `mermaid-develop/packages/mermaid/src/diagrams/timeline/timelineRendererVertical.ts` — 垂直渲染器
- `mermaid-develop/packages/examples/src/examples/timeline.ts` — 2 个官方示例

## L0 决策依据
- **L0 决策 1**: 方案A 自研 jison 移植 → M10 决策 1: 方案B 移植官方 TimelineDB
- **L0 决策 2**: 方案B 保留 React Flow + 扩展 → M10 决策 2: 方案B 专用 TimelineCanvas（非 React Flow，时间轴布局）
- **L0 决策 3**: 方案C 按图表类型选择最佳布局 → M10 决策 3: 时间轴布局（水平 LR / 垂直 TB，按 direction 选择）
- **L0 决策 4**: 方案B 分模块重构 → M10 独立模块
- **L0 决策 5**: 方案A 保留 CanvasState 联合类型 → M10 决策 5: TimelineCanvasState 引用 M0 types.ts（已含 direction/sections 字段）
- **L0 决策 6**: 方案D 行为验证测试 → M10 决策 6: 行为验证测试
- **用户要求**: "必须保证编辑功能完整完善" → M10 决策 4: 方案B 完整编辑面板

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/jison/timeline.jison` | 新增 | 移植官方 timeline.jison 文法，修改：`yy.getCommonDb().setDiagramTitle/setAccTitle/setAccDescription` → `yy.setDiagramTitle/setAccTitle/setAccDescription`（4处）；`yy.setDirection('TD')` → `yy.setDirection('TB')`（1处，TD→TB 映射） | packages/serializer |
| `packages/serializer/src/parser/timeline-db.ts` | 新增 | 官方 TimelineDB 移植（去除 DOM/D3/getConfig 依赖，TimelineTask 类型定义于此） | packages/serializer |
| `packages/serializer/src/parser/timeline-parser.ts` | 新增 | 解析器入口：调用 jison parser + TimelineDB + mapToTimelineCanvasState | packages/serializer |
| `packages/serializer/src/serializer/timeline-serializer.ts` | 新增 | 完整序列化：title/direction/sections/periods/events（续行事件/多事件） | packages/serializer |
| `packages/serializer/src/serializer/shared/timeline-helpers.ts` | 新增 | 续行事件检测/多事件分割/section 嵌套深度计算 | packages/serializer |
| `packages/serializer/src/parse-dispatcher.ts` | 修改 | 接入 timeline 解析器（case 'timeline' 调用 parseTimelineCode） | packages/serializer |
| `packages/serializer/src/serialize-dispatcher.ts` | 修改 | 接入 timeline 序列化器（case 'timeline' 调用 serializeTimeline） | packages/serializer |
| `packages/serializer/src/browser.ts` | 修改 | 导出 parseTimelineCode/serializeTimeline/TimelineSerializer | packages/serializer |
| `packages/serializer/src/types.ts` | 修改 | 移除 TimelineEvent.time 字段（决策 9：官方不支持，无法 round-trip） | packages/serializer |
| `packages/serializer/src/ast/timeline-ast.ts` | 不修改 | M0 已定义 TimelineAST/TimelineSectionAST/TimelinePeriodAST/TimelineEventAST | packages/serializer |
| `packages/serializer/test/timeline/timeline-behavior.test.ts` | 新增 | 行为验证测试（round-trip/官方示例/边界/编辑操作） | packages/serializer |
| `packages/editor/src/specialized/timeline-renderer.tsx` | 重写 | 完善时间线渲染器：水平/垂直布局 + 完整编辑面板 + 右键菜单（保持 SpecializedShell 集成） | packages/editor |
| `packages/editor/src/timeline/period-node.tsx` | 新增 | 时间段节点组件（显示 period label + 关联事件） | packages/editor |
| `packages/editor/src/timeline/event-node.tsx` | 新增 | 事件节点组件（显示事件 label） | packages/editor |
| `packages/editor/src/timeline/section-group.tsx` | 新增 | Section 分组组件（虚线框 + section 标题） | packages/editor |
| `packages/editor/src/components/timeline/timeline-period-panel.tsx` | 新增 | 时间段属性编辑面板（label） | packages/editor |
| `packages/editor/src/components/timeline/timeline-event-panel.tsx` | 新增 | 事件属性编辑面板（label） | packages/editor |
| `packages/editor/src/components/timeline/timeline-section-panel.tsx` | 新增 | Section 属性编辑面板（name/重命名/删除） | packages/editor |
| `packages/editor/src/specialized/index.tsx` | 不修改 | 已通过 renderSpecialized 分发到 TimelineRenderer | packages/editor |

> **v3 修订说明（基于代码库一致性）**：
> - 移除 `timeline-jison-builder.ts`（jison 编译产物由 `scripts/compile-jison.mts` 自动生成，M0 已预留 timeline.jison 编译支持）
> - 移除 `timeline-types.ts`（TimelineTask 类型定义在 `timeline-db.ts`，TimelineAST 已在 `ast/timeline-ast.ts` 定义）
> - `timeline.jison` 位置改为 `jison/timeline.jison`（对齐 M1-M6/M8 的 jison 文件位置）
> - 测试文件路径从 `src/serializer/timeline-serializer.behavior.test.ts` 改为 `test/timeline/timeline-behavior.test.ts`（遵循项目 test/ 目录约定，对齐 M7/M8/M9）
> - 编辑器组件路径从 `panels/` 改为 `components/timeline/`（对齐 M8/M9 实现模式，`panels/` 目录不存在）
> - 渲染器改为重写现有 `specialized/timeline-renderer.tsx`（保持 SpecializedShell 集成，不新建 `timeline-canvas.tsx`，对齐 M8/M9 模式）
> - 新增 `parse-dispatcher.ts`/`serialize-dispatcher.ts`/`browser.ts` 修改（接入 timeline，对齐 M9 模式）
> - direction 映射：官方 jison 用 `timeline TD`，types.ts 用 `'LR' | 'TB'`，jison 文法中 `timeline_td` 映射为 `direction: 'TB'`

## 调用路径

### 解析路径
```
用户输入 timeline 代码
  ↓
parseMermaid(code) → detectDiagramType → 'timeline'
  ↓
parse-dispatcher.ts → parseTimelineCode(source, errorCollector)
  ↓
timeline-parser.ts → 创建 TimelineDB 实例，作为 yy 传入 jison parser
  ├─ 'timeline' → 进入 timeline 模式
  ├─ 'timeline LR' → db.setDirection('LR')
  ├─ 'timeline TD' → db.setDirection('TB')  // TD→TB 映射
  ├─ 'title X' → db.setDiagramTitle(X)
  ├─ 'accTitle: X' → db.setAccTitle(X)
  ├─ 'accDescription: X' → db.setAccDescription(X)
  ├─ 'section Q1' → db.addSection('Q1')
  ├─ 'January'（period） → db.addTask('January', 0, '')
  ├─ ': Team hired'（event） → db.addEvent('Team hired')
  └─ ': Tech stack chosen'（event） → db.addEvent('Tech stack chosen')
  ↓
db.getTasks() → TimelineTask[]
  ↓
mapToTimelineCanvasState(db) → TimelineCanvasState
  ├─ 按 section 分组 tasks
  └─ 每个 task = { label: period, events: [...], score: length }
  ↓
返回 ParseResult { success, canvas: TimelineCanvasState, errors }
```

### 序列化路径
```
TimelineCanvasState (timeline)
  ↓
serializeMermaid(canvas) → serialize-dispatcher.ts → serializeTimeline(canvas)
  ↓
1. 输出 'timeline'
2. 输出 title（如有）
3. 输出 direction（如有非默认值 LR）
4. 输出 accTitle/accDescription（如有）
5. 遍历 sections：
   section SectionName（如有 name）
   遍历 periods：
     PeriodLabel : Event1 : Event2 : ...
     （续行事件用 `: Event` 格式，无 period label）
  ↓
返回 { mermaid, errors }
```

### 编辑路径
```
用户在 TimelineRenderer 上操作
  ├─ 点击事件 → 高亮 + 打开 TimelineEventPanel → 编辑 label → onCanvasUpdate
  ├─ 双击时间段 → 打开 TimelinePeriodPanel → 编辑 label → onCanvasUpdate
  ├─ 右键时间段 → 上下文菜单 → "添加事件"/"删除时间段" → onCanvasUpdate
  ├─ 右键 section → 打开 TimelineSectionPanel → 重命名/删除 → onCanvasUpdate
  ├─ 右键画布 → 上下文菜单 → "添加时间段"/"添加 section" → onCanvasUpdate
  └─ 切换方向按钮 → 更新 direction（LR/TB） → onCanvasUpdate
       → SpecializedShell → serializeMermaid → CodeEditor
```

### 跨模块调用点
- `packages/serializer` → `packages/editor`：通过 CanvasState 类型传递
- `packages/editor` → `packages/serializer`：通过 onCodeChange 回调间接调用
- `packages/vscode-extension` / `packages/web-editor`：通过 WebSocket 接收 CanvasState，渲染 TimelineCanvas

### 跨进程边界
- WebSocket `canvas_update` / `canvas_edit` 消息：CanvasState 联合类型
- webview ↔ extension：postMessage 传递 CanvasState

## 接口签名

> **类型引用**: 所有 CanvasState 层类型从 `packages/serializer/src/types.ts` import，AST 层类型从 `packages/serializer/src/ast/timeline-ast.ts` import，本模块不重新定义。

```typescript
// 从 M0 types.ts 引用（不重新定义）
import type {
  TimelineCanvasState,
  TimelineSection,
  TimelinePeriod,
  TimelineEvent,
  ParseResult,
  SerializeResult,
  ParseError,
} from '../types.js';

// 从 M0 ast/timeline-ast.ts 引用（不重新定义）
import type {
  TimelineAST,
  TimelineSectionAST,
  TimelinePeriodAST,
  TimelineEventAST,
} from '../ast/timeline-ast.js';

// 从 error-collector.ts 引用
import { ErrorCollector } from '../error-collector.js';
```

### TimelineDB（移植官方，对齐 M8 gantt-db.ts 模式）

```typescript
/** Timeline 任务（时间段 + 事件，AST 层内部类型，定义于 timeline-db.ts） */
interface TimelineTask {
  id: number;
  section: string;  // 所属 section
  type: string;  // = section
  task: string;  // 时间段标签（如 'January'）
  score: number;  // 时间段长度（可选）
  events: string[];  // 事件列表
  processed?: boolean;
}

/** TimelineDB 移植版（去除 DOM/D3/getConfig 依赖） */
class TimelineDB {
  clear(): void;
  setDirection(dir: 'LR' | 'TB'): void;
  getDirection(): 'LR' | 'TB';
  addSection(txt: string): void;
  getSections(): string[];
  addTask(period: string, length: number | undefined, event: string | undefined): void;
  addEvent(event: string): void;  // 追加事件到当前 task
  getTasks(): TimelineTask[];
  /** accTitle/accDescription 由 commonDb 等价处理 */
  setDiagramTitle(title: string): void;
  getDiagramTitle(): string;
  setAccTitle(title: string): void;
  getAccTitle(): string;
  setAccDescription(desc: string): void;
  getAccDescription(): string;
}
```

### 解析器入口（对齐 M8 gantt-parser.ts / M9 parsePieCode 模式）

```typescript
/** 解析 timeline 代码为 TimelineCanvasState（接入 ErrorCollector） */
function parseTimelineCode(source: string, errorCollector?: ErrorCollector): ParseResult;

/** 将 TimelineDB 数据转换为 TimelineCanvasState */
function mapToTimelineCanvasState(db: TimelineDB): TimelineCanvasState;
```

### 序列化器（对齐 M8/M9 模式）

```typescript
/** 序列化 TimelineCanvasState 为 Mermaid timeline 代码 */
function serializeTimeline(canvas: TimelineCanvasState): SerializeResult;

class TimelineSerializer {
  readonly diagramType = 'timeline' as const;
  serialize(canvas: TimelineCanvasState): SerializeResult;
}
```

### timeline-helpers 工具函数

```typescript
/** 检测续行事件（行首为 `:` 表示追加到上一时间段） */
function isContinuationEvent(line: string): boolean;

/** 分割多事件行（`Period : Event1 : Event2` → { period, events }） */
function splitPeriodAndEvents(line: string): { period: string; events: string[] };

/** 计算 section 嵌套深度（用于布局） */
function calculateSectionDepth(sections: TimelineSection[]): number;
```

### 编辑器组件

```typescript
/** Timeline 渲染器（复用现有 TimelineRendererProps，重写实现） */
function TimelineRenderer(props: TimelineRendererProps): ReactElement;

// TimelineRendererProps 已在 packages/editor/src/specialized/types.ts 定义：
// interface TimelineRendererProps extends SpecializedRendererProps {
//   syncCanvas: TimelineCanvasState;
// }

/** 时间段节点组件 */
function PeriodNode(props: {
  period: TimelinePeriod;
  direction: 'LR' | 'TB';
  onClick: () => void;
  onContextMenu?: (e: MouseEvent) => void;
}): ReactElement;

/** 事件节点组件 */
function EventNode(props: {
  event: TimelineEvent;
  direction: 'LR' | 'TB';
  onClick: () => void;
}): ReactElement;

/** Section 分组组件 */
function SectionGroup(props: {
  section: TimelineSection;
  direction: 'LR' | 'TB';
  children: ReactNode;
}): ReactElement;

/** 时间段属性面板 */
function TimelinePeriodPanel(props: {
  period: TimelinePeriod;
  onChange: (updates: Partial<TimelinePeriod>) => void;
  onDelete: () => void;
}): ReactElement;

/** 事件属性面板 */
function TimelineEventPanel(props: {
  event: TimelineEvent;
  onChange: (updates: Partial<TimelineEvent>) => void;
  onDelete: () => void;
}): ReactElement;

/** Section 属性面板 */
function TimelineSectionPanel(props: {
  section: TimelineSection;
  onRename: (name: string) => void;
  onDelete: () => void;
}): ReactElement;
```

## 关键决策

### 决策 1：方案B 移植官方 TimelineDB
**选择**: 移植官方 `timelineDb.js`，去除 DOM/D3/getConfig 依赖
**理由**: 
- L0 决策 1 已定"自研 jison 移植"
- 官方 TimelineDB 完整支持 direction/section/task/event/score/续行事件
- 自研简化版必然丢失续行事件和 section 语义（当前实现就是反例）
- institution.md "做最对的，不做最简单的"
**实现要点**:
- 复制 `timelineDb.js`，删除 `commonDb` 依赖
- **jison 文法修改**（对齐 M8 gantt.jison 模式）：
  - `yy.getCommonDb().setDiagramTitle(...)` → `yy.setDiagramTitle(...)`（title/accTitle/accDescription 共 4 处）
  - `yy.setDirection('TD')` → `yy.setDirection('TB')`（1 处，TD→TB 映射，对齐 types.ts 的 `'LR' | 'TB'`）
- **TimelineDB 移植**（对齐 M8 gantt-db.ts 模式）：
  - setDiagramTitle/getDiagramTitle/setAccTitle/getAccTitle/setAccDescription/getAccDescription 方法从 commonDb 移植到 TimelineDB 类
  - 构造函数中 bind 所有方法（jison parser 遍历 this.yy 的 own 属性，方法在原型链上不会被复制）
  - 不需要 getCommonDb() 方法（jison 文法已修改为直接调用 yy）
- `compileTasks` 逻辑保留（官方实现是空操作，仅标记 processed，保留以对齐官方结构）
- `addTask(period, length, event)` 三参数完整支持

### 决策 2：方案B 专用 TimelineCanvas（非 React Flow）
**选择**: 不使用 React Flow，自研时间轴布局
**理由**:
- L0 决策 2 "保留 React Flow + 扩展" — 但 timeline 是时间轴布局，非图结构
- React Flow 的节点+边模型不适合 timeline 的时间段+事件模型
- 官方 timeline 也是专用渲染器（水平/垂直）
- institution.md "做最对的，不做最简单的" — 强行用 React Flow 会造成更大问题
**实现要点**:
- 水平布局（LR）：时间段从左到右排列，事件在时间段下方/上方
- 垂直布局（TB）：时间段从上到下排列，事件在时间段左侧/右侧
- section 用背景色/边框分组

### 决策 3：时间轴布局（水平/垂直）
**选择**: 自研时间轴布局算法，按 direction 选择水平/垂直
**理由**:
- L0 决策 3 "按图表类型选择最佳布局"
- timeline 是时间线，dagre/cose-bilkent 不适合
- 官方使用专用布局：按 section 分组，period 按顺序排列，event 按声明顺序
**实现要点**:
- 水平（LR）：X 轴 = period 顺序，Y 轴 = event 顺序（交错上下）
- 垂直（TB）：Y 轴 = period 顺序，X 轴 = event 顺序（交错左右）
- section 用虚线框分组，section 标题在框顶部

### 决策 4：方案B 完整编辑面板
**选择**: 实现 TimelinePeriodPanel / TimelineEventPanel / TimelineSectionPanel
**理由**:
- 用户要求"必须保证编辑功能完整完善"
- 当前实现无编辑面板
**面板功能**:
- TimelinePeriodPanel: 编辑 label，删除时间段（TimelinePeriod 类型无 score 字段，score 是 DB 内部字段不映射到 CanvasState）
- TimelineEventPanel: 编辑 label，删除事件
- TimelineSectionPanel: 重命名/删除 section，添加时间段到 section

### 决策 5：保留 CanvasState 作为数据模型
**选择**: TimelineCanvasState 引用 M0 types.ts 中已定义的类型（使用 sections 字段，不保留 periods 兼容字段）
**理由**:
- L0 决策 5 "保留 CanvasState 联合类型"
- 单一数据源原则
- WebSocket 消息统一使用 CanvasState 联合类型
- M0 已定义 TimelineCanvasState 使用 sections 字段
- 子Agent验证发现 periods transition 字段违反"禁止过渡期代码"规则，不保留 periods 兼容字段
**实现要点**:
- 无 section 的 periods 放在默认 section（name 为 undefined）
- 解析器和序列化器统一使用 sections 字段

### 决策 6：续行事件解析（`: Event` 格式）
**选择**: 续行事件（行首为 `:`）解析为 addEvent 调用，追加到当前 period
**理由**:
- 官方语法：`2004 : Facebook` 后续行 `: Google` 表示追加 Google 到 2004 的事件列表
- 当前解析逻辑错误：续行被当作新 period
**实现要点**:
- jison event 正则 `:\s(?:[^:\n]|":"(?!\s))+` 匹配 `: Event` 格式
- 续行事件调用 `db.addEvent(event)` 追加到当前 task
- **序列化策略**：续行事件格式仅用于解析，序列化时统一使用多事件同行格式（决策 7）

### 决策 7：多事件序列化用 `: Event1 : Event2` 格式
**选择**: 同一 period 的所有事件在一行用 `:` 分隔序列化
**理由**:
- 官方语法：`January : Team hired : Tech stack chosen` 表示 January 有两个事件
- 当前序列化正确但解析错误（仅取第一个 `:` 后的内容）
- **序列化统一用多事件同行格式**（不使用续行事件格式），续行事件格式仅用于解析（决策 6）
**实现要点**:
- 解析时：jison period 匹配 `[^#:\n]+`，event 匹配 `:\s...`，多个 event 分别调用 addEvent
- 序列化时：`PeriodLabel : Event1 : Event2 : ...`（所有 events 同行）
- round-trip 等价：`2004 : Facebook\n: Google` 解析后序列化为 `2004 : Facebook : Google`（语义等价）

### 决策 8：section 用虚线框分组
**选择**: section 用虚线框 + 标题视觉分组
**理由**:
- 官方渲染器用背景色/边框区分 section
- 视觉上清晰显示 section 边界
**实现要点**:
- 每个 section 用虚线框包裹其 periods
- section 标题在框顶部
- 无 section 的 periods 放在默认区域（无框）

### 决策 9：移除 TimelineEvent.time 字段（v3 新增）
**选择**: 修改 types.ts，移除 TimelineEvent.time 字段
**理由**:
- 官方 mermaid timeline 语法不支持 event.time 字段
- time 字段无法 round-trip（解析时获取不到，序列化时丢失），违反 institution.md "数据流转必须畅通"
- time 字段仅在现有 timeline-renderer.tsx 中使用（将被重写），无其他依赖
- institution.md "做最对的，不做最简单的" — 保留无法 round-trip 的字段是 fallback 掩盖缺陷
**实现要点**:
- 修改 `packages/serializer/src/types.ts`：移除 `TimelineEvent.time` 字段
- 修改文件清单中 `types.ts` 从"不修改"改为"修改"
- 重写 timeline-renderer.tsx 时不显示 time 字段

## 评审检查点

- [x] 文件清单已明确，模块边界无违反（serializer 不引用 React/DOM，editor 不引用 MCP/WebSocket）
- [x] 调用路径已画出，数据流转无断裂（解析→DB→getTasks→mapToCanvasState→渲染；编辑→序列化→WebSocket）
- [x] 接口签名已定义，类型严格无 `any`（TimelineDB/TimelineParser/TimelineSerializer/编辑器组件全部 typed）
- [x] 无架构缺陷（direction/section/task/event/score/续行事件/多事件 全部支持）
- [x] 设计符合"做最对的，不做最简单的"（移植官方 DB + 专用画布而非简化）
- [x] 无 fallback 掩盖缺陷（不支持的场景报错而非静默丢弃）
- [x] 无过渡期代码（直接重写，不保留旧实现）
- [x] 无与现有架构冲突（CanvasState 联合类型不变，仅扩展字段）

## 评审记录
- 评审时间：2026-06-21（v1/v2），2026-06-23（v3/v4）
- 评审结论：v3 已通过用户确认，v4 实现完成
- 修订历史：
  - v1（2026-06-21）：初始设计
  - v2（2026-06-21）：M0 类型统一修订
    - 移除 TimelineCanvasState/TimelineSection/TimelinePeriod/TimelineEvent 的重定义，改为从 `packages/serializer/src/types.ts` import
    - 移除 periods transition 字段（违反"禁止过渡期代码"规则），统一使用 M0 定义的 sections 字段
    - 文件清单中 `types.ts` 改为"不修改"（M0 已定义）
    - 保留 TimelineAST 作为 AST 层特有类型
  - v3（2026-06-23）：与代码库一致性修订（基于 M7/M8/M9 实现经验 + 子 Agent 审查）
    - 文件清单全面修订：
      - 移除 `timeline-jison-builder.ts`（jison 编译产物由 `scripts/compile-jison.mts` 自动生成，M0 已预留 timeline.jison 编译支持）
      - 移除 `timeline-types.ts`（TimelineTask 定义在 `timeline-db.ts`，TimelineAST 已在 `ast/timeline-ast.ts` 定义）
      - `timeline.jison` 位置改为 `jison/timeline.jison`（对齐 M1-M6/M8）
      - 测试文件路径改为 `test/timeline/timeline-behavior.test.ts`（遵循项目 test/ 目录约定）
      - 编辑器组件路径从 `panels/` 改为 `components/timeline/`（对齐 M8/M9）
      - 渲染器改为重写 `specialized/timeline-renderer.tsx`（保持 SpecializedShell，不新建 `timeline-canvas.tsx`）
      - 新增 `parse-dispatcher.ts`/`serialize-dispatcher.ts`/`browser.ts` 修改（接入 timeline）
      - 移除 `index.ts` 修改（specialized/index.tsx 已分发，不需要修改 editor index.ts）
      - `types.ts` 从"不修改"改为"修改"（移除 TimelineEvent.time 字段，决策 9）
    - 接口签名修订：
      - 移除 TimelineAST 重定义（引用 ast/timeline-ast.ts）
      - 移除 TimelineParser/TimelineSerializer 类的 DiagramParser/DiagramSerializer 接口（对齐 M8/M9 独立函数模式）
      - 新增 parseTimelineCode/serializeTimeline 独立函数（对齐 M9 parsePieCode 模式，含 errorCollector 可选参数）
      - TimelineDB 新增 setDiagramTitle/getDiagramTitle/setAccTitle/getAccTitle/setAccDescription/getAccDescription 方法（从 commonDb 移植）
      - 编辑器组件返回类型从 JSX.Element 改为 ReactElement，移除 x/y/onDrag（布局由渲染器内部计算）
    - 调用路径修订：解析路径对齐 parseTimelineCode 模式，编辑路径对齐 onCanvasUpdate + SpecializedShell
    - direction 映射：官方 jison `timeline TD` → types.ts `'TB'`（TD→TB 映射）
    - 决策 1 实现要点明确 jison 文法修改（getCommonDb→直接调用，TD→TB）和 TimelineDB 移植方式（bind 方法，对齐 M8 gantt-db.ts）
    - 决策 6/7 明确序列化策略：续行事件格式仅用于解析，序列化统一用多事件同行格式
    - 新增决策 9：移除 TimelineEvent.time 字段（官方不支持，无法 round-trip）
  - v4（2026-06-23）：实现完成，根因修复记录
    - TimelineDB.addEvent 添加 `.trim()`：jison event 正则 `":"\s(?:[^:\n]|":"(?!\s))+` 会捕获尾随空格，对齐官方 timelineDb.js 的 trim 行为
    - 序列化器 direction 输出映射：内部 `'TB'` → 官方语法 `'TD'`（`timeline TD`），确保 round-trip 与官方 mermaid 语法一致
    - 测试修正：`timeline TB` 输入改为 `timeline TD`（官方语法），序列化期望从 `timeline TB` 改为 `timeline TD`
    - 子 Agent 审查修复（有条件通过 → 通过）：
      - 必须修复：ErrorCollector 错误传递断裂 — TimelineDB 构造函数接收外部 ErrorCollector，确保内部错误传递到外部（单一数据源原则）
      - getTasks() 清空 rawTasks 避免重复调用导致任务重复
      - jison accDescription 规则补分号保持风格一致
      - 设计文档修正：TimelinePeriodPanel 从"编辑 label/score"改为"编辑 label"（TimelinePeriod 类型无 score 字段）
    - 验证结果：typecheck 5 包通过，serializer 613 测试通过（含 49 timeline 测试），server 27 测试通过
