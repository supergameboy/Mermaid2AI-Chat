# 模块 M8 — Gantt 全量重构设计文档

## 状态

\[已执行] — v4 根因修复完成（2026-06-23），编辑功能完善（2026-06-23）。子 Agent 审查发现 6 个架构缺陷 + 10 个逻辑漏洞，用户已决策全部根本修复。M0 类型已修订，M8 设计文档已修订并通过子 Agent 复审。实现完成：serializer 层（51 测试通过）、editor 层（GanttCanvas + 拖拽 + 右键菜单 + section 删除确认）、canvas.tsx 分发集成。typecheck 5 包通过，serializer 523 测试通过，server 27 测试通过。

## v4 根因修复说明（2026-06-23）

### 子 Agent 审查发现的问题

1. **架构缺陷 1**：click URL 数据流转断裂（GanttCanvasState 无 links 字段，GanttTask 无 clickUrl 字段）
2. **架构缺陷 2**：GanttTask 字段引用与 M0 实际定义不一致（startTime/endTime/taskId/section/clickUrl 错误）
3. **架构缺陷 3**：afterId/dependencies 字段语义冲突（单一数据源违反）
4. **架构缺陷 4**：status/tags 字段语义冲突（单一数据源违反）
5. **架构缺陷 5**：weekday 类型不一致（M0 是 7 天，设计接口只有 2 天）
6. **架构缺陷 6**：dateFormat 必填性矛盾（M0 可选，设计文档说必填）

### 用户决策（全选根本修复方案）

1. **字段冲突修复**：移除 GanttTask.afterId 和 GanttTask.status，统一使用 dependencies: string\[] 和 tags: string\[]
2. **click URL 存储**：在 GanttTask 中新增 clickUrl?: string 字段（task 是权威来源）
3. **dateFormat 必填**：M0 修改为必填 `dateFormat: string`（官方语法要求）

### M0 类型修订（已完成）

* `GanttTask`：移除 `status` 和 `afterId`，新增 `clickUrl?: string`

* `GanttCanvasState`：`dateFormat` 改为必填 `dateFormat: string`，`weekday` 收窄为 `'sunday' | 'monday'`

* `gantt-ast.ts`：同步修订，保持与 types.ts 一致

### M8 设计文档修订内容

1. 修正 GanttTask 字段引用（与 M0 实际定义对齐）
2. 修正 click URL 数据流转（使用 GanttTask.clickUrl）
3. 修正 jison 文件路径（统一为 `packages/serializer/jison/gantt.jison`）
4. 移除 gantt-jison-builder.ts（复用 M0 的 jison-parser.ts）
5. 补充 mapToGanttCanvasState 函数签名
6. 补充 GanttDB 接口缺失的方法（title/accTitle/accDescription）
7. 定义 addTask 完整参数类型
8. 补充完整的编辑路径
9. 补充 round-trip 一致性规则
10. 补充 compileTasks 边界处理策略
11. 明确 GanttCanvas 与现有架构的集成方式

## 类型引用说明

本模块类型引用 M0 `packages/serializer/src/types.ts`，不重新定义。GanttAST 层类型（GanttDBTask/GanttDBSection）为本模块特有，用于 DB 内部数据结构。M0 已统一定义 GanttTask（含 tags/dependencies/priority）和 GanttSection，M8 直接引用。

## 背景

当前 gantt 实现存在严重缺陷：

1. **依赖** **`@crafter/mermaid-parser`** — 与 L0 决策 1 "自研 jison 移植" 冲突
2. **语法不完整** — 缺失 `excludes`/`includes`/`todayMarker`/`tickInterval`/`axisFormat`/`excludes weekends`/`excludes monday` 等关键字
3. **任务状态简化** — 仅支持 done/active/crit/milestone，缺失多标签组合支持
4. **任务依赖不完整** — `after t1 t2`（多依赖）不支持，仅支持单依赖 `after t1`
5. **任务时间格式简化** — 不支持 `2024-01-01 until 2024-01-15`（起止日期）格式
6. **weekend/weekday 不支持** — `weekday monday`/`weekend friday` 不支持
7. **inclusiveEndDates 不支持** — `inclusiveEndDates` 关键字不支持
8. **topAxis 不支持** — `topAxis` 关键字不支持
9. **displayMode 不支持** — `displayMode compact`/`displayMode scaled` 不支持
10. **click 链接不支持** — `click task1 href "url"` 不支持
11. **序列化语法错误** — 任务序列化为 `label :status, id, start, duration`，但官方语法是 `label :status, id, start, duration`（冒号后空格），且 `until` 关键字错误（官方用 `until` 但当前用 `until` 替代 `endDate`，实际官方 endDate 直接写日期）
12. **任务多标签不支持** — 官方支持 `task :done, crit, id, ...`（多标签组合），当前仅支持单标签

参考官方实现：

* `mermaid-develop/packages/mermaid/src/diagrams/gantt/ganttDb.js` — GanttDB

* `mermaid-develop/packages/mermaid/src/diagrams/gantt/parser/gantt.jison` — jison 文法

* `mermaid-develop/packages/examples/src/examples/gantt.ts` — 2 个官方示例

## L0 决策依据

* **L0 决策 1**: 方案A 自研 jison 移植 → M8 决策 1: 方案B 移植官方 GanttDB

* **L0 决策 2**: 方案B 保留 React Flow + 扩展 → M8 决策 2: 方案B 专用 GanttCanvas（非 React Flow，时间轴布局）

* **L0 决策 3**: 方案C 按图表类型选择最佳布局 → M8 决策 3: 时间轴布局（gantt 是时间线，非图结构）

* **L0 决策 4**: 方案B 分模块重构 → M8 独立模块

* **L0 决策 5**: 方案A 保留 CanvasState 联合类型 → M8 决策 5: GanttCanvasState 扩展完整字段

* **L0 决策 6**: 方案D 行为验证测试 → M8 决策 6: 行为验证测试

* **用户要求**: "必须保证编辑功能完整完善" → M8 决策 4: 方案B 完整编辑面板

## 文件清单

| 文件路径                                                                   | 操作 | 职责                                                                                                                | 模块                  |
| ---------------------------------------------------------------------- | -- | ----------------------------------------------------------------------------------------------------------------- | ------------------- |
| `packages/serializer/src/parser/gantt-parser.ts`                       | 重写 | 移植官方 GanttDB，解析 gantt 完整语法                                                                                        | packages/serializer |
| `packages/serializer/src/parser/gantt-db.ts`                           | 新增 | 官方 GanttDB 移植（去除 DOM/D3/getConfig/dayjs 依赖，保留日期计算逻辑）                                                              | packages/serializer |
| `packages/serializer/src/parser/jison-parser.ts`                       | 修改 | v4：实现 parseGantt（导入 gantt-parser，替换 notImplemented 占位）                                                            | packages/serializer |
| `packages/serializer/jison/gantt.jison`                                | 新增 | 移植官方 gantt.jison 文法（v4 修正路径：与 M0 一致）                                                                              | packages/serializer |
| `packages/serializer/src/serializer/gantt-serializer.ts`               | 重写 | 完整序列化：title/dateFormat/axisFormat/excludes/includes/todayMarker/tickInterval/sections/tasks/click                 | packages/serializer |
| `packages/serializer/src/types.ts`                                     | 修改 | 引用 M0 已定义的 GanttTask（v4：移除 status/afterId，新增 clickUrl）/GanttSection/GanttCanvasState（v4：dateFormat 必填，weekday 收窄） | packages/serializer |
| `packages/serializer/src/ast/gantt-ast.ts`                             | 修改 | v4：同步 types.ts 修订（移除 status/afterId，新增 clickUrl，dateFormat 必填，weekday 收窄）                                         | packages/serializer |
| `packages/serializer/src/serializer/shared/gantt-helpers.ts`           | 新增 | 日期格式验证/任务依赖解析/标签组合验证                                                                                              | packages/serializer |
| `packages/serializer/src/serializer/gantt-serializer.behavior.test.ts` | 新增 | 行为验证测试（round-trip/官方示例/边界/编辑操作）                                                                                   | packages/serializer |
| `packages/editor/src/gantt-canvas.tsx`                                 | 新增 | Gantt 专用画布（非 React Flow，时间轴布局，任务条 + 依赖箭头）                                                                         | packages/editor     |
| `packages/editor/src/gantt/task-bar.tsx`                               | 新增 | 任务条组件（v4：根据 tags 渲染 done/active/crit/milestone 状态）                                                                | packages/editor     |
| `packages/editor/src/gantt/dependency-arrow.tsx`                       | 新增 | 依赖箭头组件（after 关系可视化，支持多依赖）                                                                                         | packages/editor     |
| `packages/editor/src/gantt/timeline-axis.tsx`                          | 新增 | 时间轴组件（日期刻度 + todayMarker + weekend 着色）                                                                            | packages/editor     |
| `packages/editor/src/panels/gantt-task-panel.tsx`                      | 新增 | 任务属性编辑面板（label/tags/id/start/dependencies/duration/end/clickUrl）                                                  | packages/editor     |
| `packages/editor/src/panels/gantt-section-panel.tsx`                   | 新增 | 分组编辑面板（添加/删除/重命名 section）                                                                                         | packages/editor     |
| `packages/editor/src/panels/gantt-config-panel.tsx`                    | 新增 | 图表配置面板（dateFormat/axisFormat/excludes/includes/todayMarker 等）                                                     | packages/editor     |

> **实现路径修订**：编辑面板实际创建于 `packages/editor/src/components/gantt/` 目录（与项目其他组件目录结构一致），非设计文档中的 `panels/`。
| `packages/editor/src/index.ts`                                         | 修改 | 导出 GanttCanvas                                                                                                    | packages/editor     |

**v4 修订说明**：

* 移除 `gantt-types.ts`（与 gantt-ast.ts 职责重叠，合并到 gantt-ast.ts）

* 移除 `gantt-jison-builder.ts`（复用 M0 的 jison-parser.ts）

* jison 文件路径从 `packages/serializer/src/parser/gantt.jison` 改为 `packages/serializer/jison/gantt.jison`（与 M0 一致）

* 删除旧测试文件 `gantt-parser.test.ts` 和 `gantt-serializer.test.ts`

## 调用路径

### 解析路径

```
用户输入 gantt 代码
  ↓
GanttParser.parse(source)
  ↓
jison-parser.parseGantt(source)  // 复用 M0 的 jison-parser.ts
  ↓
GanttDB.setDiagramTitle/setAccTitle/setAccDescription/setDateFormat/setAxisFormat/setExcludes/setIncludes/setTodayMarker/setTickInterval/...
  ├─ 'title X' → setDiagramTitle(X)
  ├─ 'accTitle X' → setAccTitle(X)
  ├─ 'accDescription X' → setAccDescription(X)
  ├─ 'dateFormat YYYY-MM-DD' → setDateFormat('YYYY-MM-DD')
  ├─ 'axisFormat %m/%d' → setAxisFormat('%m/%d')
  ├─ 'excludes weekends' → setExcludes('weekends')
  ├─ 'includes 2024-01-15' → setIncludes('2024-01-15')
  ├─ 'todayMarker stroke:#f00' → setTodayMarker('stroke:#f00')
  ├─ 'tickInterval 1week' → setTickInterval('1week')
  ├─ 'weekday monday' → setWeekday('monday')
  ├─ 'weekend friday' → setWeekend('friday')
  ├─ 'inclusiveEndDates' → enableInclusiveEndDates()
  ├─ 'topAxis' → enableTopAxis()
  ├─ 'displayMode compact' → setDisplayMode('compact')
  ├─ 'section X' → addSection('X')
  ├─ 'task :done, crit, id, 2024-01-01, 7d' → addTask(...)  // v4：tags=['done','crit']
  ├─ 'task :active, id, after t1 t2, 5d' → addTask(...)  // v4：dependencies=['t1','t2']
  ├─ 'task :milestone, id, after t1, 0d' → addTask(...)  // v4：tags=['milestone']
  └─ 'click task1 href "url"' → setLink('task1', 'url')  // v4：存储到 GanttTask.clickUrl
  ↓
GanttDB.getTasks()  // 编译任务（解析依赖、计算日期）
  ↓
GanttDB.getSections()/getDateFormat()/getExcludes()/getLinks()/...
  ↓
mapToGanttCanvasState(db)  // 转换为 GanttCanvasState
  ├─ dateFormat ← db.getDateFormat()  // 必填
  ├─ title ← db.getDiagramTitle()
  ├─ accTitle ← db.getAccTitle()
  ├─ accDescription ← db.getAccDescription()
  ├─ sections ← db.getSections().map(name => ({ name, tasks: db.getTasks().filter(t => t.section === name) }))
  └─ tasks[].clickUrl ← db.getLinks().get(task.id)  // v4：click URL 存储到 GanttTask.clickUrl
  ↓
返回 GanttCanvasState
```

### 序列化路径

```
GanttCanvasState (gantt)
  ↓
GanttSerializer.serialize(canvas)
  ↓
1. 输出 'gantt'
2. 输出 title（如有）
3. 输出 accTitle（如有）
4. 输出 accDescription（如有）
5. 输出 dateFormat（必填）
6. 输出 axisFormat（如有）
7. 输出 tickInterval（如有）
8. 输出 excludes（如有）
9. 输出 includes（如有）
10. 输出 todayMarker（如有）
11. 输出 weekday/weekend（如有非默认值）
12. 输出 inclusiveEndDates/topAxis/displayMode（如有）
13. 遍历 sections：
    section SectionName
    遍历 tasks：
      TaskLabel :tag1, tag2, id, start, duration  // v4：tags 多标签
      TaskLabel :active, id, after t1 t2, 5d        // v4：dependencies 多依赖
      TaskLabel :milestone, id, after t1, 0d        // v4：tags=['milestone']
14. 遍历 tasks：输出 click（如有 task.clickUrl）  // v4：从 GanttTask.clickUrl 读取
    click taskId href "url"
  ↓
返回 { mermaid, errors }
```

### 编辑路径

```
用户在 GanttCanvas 上操作
  ├─ 拖拽任务条 → 更新 startDate/duration → handleCodeChange → GanttSerializer → WebSocket canvas_edit
  ├─ 拖拽任务条右边缘 → 更新 duration → handleCodeChange
  ├─ 双击任务条 → 打开 GanttTaskPanel → 编辑 label/tags/id/startDate/dependencies/duration/endDate/clickUrl → handleCodeChange
  ├─ 右键任务 → "添加依赖" → 选择前置任务（多选）→ 设置 dependencies → handleCodeChange
  ├─ 右键任务 → "切换状态" → done/active/crit/milestone → 更新 tags → handleCodeChange
  ├─ 右键任务 → "删除任务" → 从 section.tasks 移除 → handleCodeChange
  ├─ 右键任务 → "编辑 click URL" → 输入 URL → 设置 clickUrl → handleCodeChange
  ├─ 右键 section → 打开 GanttSectionPanel → 重命名/删除/添加任务 → handleCodeChange
  ├─ 右键 section → "删除 section" → 选择"递归删除任务"或"提升任务到其他 section" → handleCodeChange
  ├─ 拖拽任务到其他 section → 移动任务 → handleCodeChange
  ├─ 右键画布 → "添加任务" → 选择 section → 创建新任务 → handleCodeChange
  ├─ 右键画布 → "添加 section" → 创建新 section → handleCodeChange
  └─ 点击配置按钮 → 打开 GanttConfigPanel → 编辑 dateFormat/axisFormat/excludes/includes/todayMarker/tickInterval/weekday/weekend/inclusiveEndDates/topAxis/displayMode → handleCodeChange
```

### GanttCanvas 与现有架构集成

```
canvas.tsx（入口，Canvas 组件）
  ↓
根据 syncCanvas.diagramType 分发：
  ├─ sequenceDiagram → SequenceCanvas（专用 SVG 渲染器）
  ├─ flowchart/classDiagram/erDiagram/mindmap/stateDiagram/architecture → GraphCanvas（React Flow）
  ├─ pie/timeline/quadrantChart/xychart → SpecializedRenderer
  └─ gantt → GanttCanvas（专用画布，非 React Flow）  // v4 新增
  ↓
GanttCanvas 接收 CanvasDispatcherProps（与 SequenceCanvas/SpecializedRenderer 相同的 props 接口）
  ├─ syncCanvas: GanttCanvasState（从服务端同步的画布状态）
  ├─ onCanvasUpdate?: (canvas: CanvasState) => void（画布更新回调）
  └─ 其他 CanvasDispatcherProps 字段（consumed/canvasSource/connectionStatus 等）
  ↓
GanttCanvas 内部状态：
  ├─ sections: GanttSection[]（从 syncCanvas.sections 派生）
  ├─ selectedTaskId: string | null
  ├─ selectedSectionId: string | null
  └─ editingPanel: 'task' | 'section' | 'config' | null
  ↓
用户操作 → 更新内部状态 → onCanvasUpdate(GanttCanvasState) → 外部发送到服务端
```

### 跨模块调用点

* `packages/serializer` → `packages/editor`：通过 CanvasState 类型传递

* `packages/editor` → `packages/serializer`：通过 onCodeChange 回调间接调用

* `packages/vscode-extension` / `packages/web-editor`：通过 WebSocket 接收 CanvasState，渲染 GanttCanvas

### 跨进程边界

* WebSocket `canvas_update` / `canvas_edit` 消息：CanvasState 联合类型

* webview ↔ extension：postMessage 传递 CanvasState

## 接口签名

### GanttDB（移植官方）

```typescript
// 类型引用自 M0 types.ts
import type {
  GanttTask,
  GanttSection,
  GanttCanvasState,
} from 'packages/serializer/src/types';

// v4 根因修复：GanttTask 移除 status/afterId，新增 clickUrl
// - tags: string[]（多标签组合，如 ['done', 'crit']）
// - dependencies: string[]（多依赖，如 ['t1', 't2']）
// - clickUrl?: string（click href URL）

/** GanttDB 移植版 */
class GanttDB {
  clear(): void;
  setDiagramId(id: string): void;

  // title/accTitle/accDescription（v4 补充）
  setDiagramTitle(txt: string): void;
  getDiagramTitle(): string;
  setAccTitle(txt: string): void;
  getAccTitle(): string;
  setAccDescription(txt: string): void;
  getAccDescription(): string;

  setDateFormat(txt: string): void;
  getDateFormat(): string;  // 必填
  setAxisFormat(txt: string): void;
  getAxisFormat(): string;
  setTickInterval(txt: string): void;
  getTickInterval(): string | undefined;
  setTodayMarker(txt: string): void;
  getTodayMarker(): string;
  setIncludes(txt: string): void;
  getIncludes(): string[];
  setExcludes(txt: string): void;
  getExcludes(): string[];

  // v4 修正：weekday 类型收窄为 'sunday' | 'monday'（官方只支持这两个值）
  setWeekday(day: 'sunday' | 'monday'): void;
  getWeekday(): 'sunday' | 'monday' | undefined;
  setWeekend(day: 'friday' | 'saturday'): void;
  getWeekend(): 'friday' | 'saturday' | undefined;

  enableInclusiveEndDates(): void;
  endDatesAreInclusive(): boolean;
  enableTopAxis(): void;
  topAxisEnabled(): boolean;
  setDisplayMode(mode: 'compact' | 'regular'): void;
  getDisplayMode(): 'compact' | 'regular' | undefined;

  addSection(txt: string): void;
  getSections(): string[];

  // v4：addTask 完整参数类型（对齐官方 ganttDb.js）
  addTask(
    label: string,        // 任务标签
    tags: string[],      // v4：多标签（如 ['done', 'crit']），替代旧 status 参数
    id: string,          // 任务 ID
    start: string,       // 开始日期或 after 表达式
    end: string,         // 结束日期或 duration
    ...args: unknown[]   // 其他参数（duration、after 等）
  ): void;

  getTasks(): GanttTask[];  // 返回编译后的任务（含计算出的 startDate/endDate）

  // v4：click URL 存储（通过 setLink 设置，mapToGanttCanvasState 时映射到 GanttTask.clickUrl）
  setLink(id: string, url: string): void;
  getLinks(): Map<string, string>;

  // 日期验证（v4：明确 date 参数类型为 string）
  isInvalidDate(date: string, dateFormat: string, excludes: string[], includes: string[]): boolean;
}
```

### GanttParser

```typescript
class GanttParser implements DiagramParser<GanttCanvasState> {
  readonly diagramType = 'gantt' as const;
  parse(source: string, errorCollector?: ErrorCollector): TypedParseResult<GanttCanvasState>;
}
```

### GanttSerializer

```typescript
class GanttSerializer implements DiagramSerializer<GanttCanvasState> {
  readonly diagramType = 'gantt' as const;
  serialize(canvas: GanttCanvasState): SerializeResult;
}
```

### 类型扩展（types.ts）

> M0 已统一定义 `GanttTask`/`GanttSection`/`GanttCanvasState`，M8 直接引用，不重新定义。
> v4 根因修复：GanttTask 移除 status/afterId，新增 clickUrl；GanttCanvasState dateFormat 必填，weekday 收窄。

```typescript
// M8 不新增 types.ts 类型，全部引用 M0 已定义类型：
import type {
  GanttTask,
  GanttSection,
  GanttCanvasState,
} from 'packages/serializer/src/types';

// M0 已定义的 Gantt 相关类型（v4 修订后，供 M8 使用）：
// - GanttTask.id?: string
// - GanttTask.label: string
// - GanttTask.tags?: string[]  // v4：多标签（如 ['done', 'crit']），移除 status
// - GanttTask.dependencies?: string[]  // v4：多依赖（如 ['t1', 't2']），移除 afterId
// - GanttTask.priority?: 'high' | 'medium' | 'low'
// - GanttTask.startDate?: string
// - GanttTask.endDate?: string
// - GanttTask.duration?: string
// - GanttTask.clickUrl?: string  // v4 新增：click href URL
// - GanttSection.name: string
// - GanttSection.tasks: GanttTask[]
// - GanttCanvasState.diagramType: 'gantt'
// - GanttCanvasState.title?: string
// - GanttCanvasState.accTitle?: string
// - GanttCanvasState.accDescription?: string
// - GanttCanvasState.dateFormat: string  // v4：必填
// - GanttCanvasState.axisFormat?: string
// - GanttCanvasState.tickInterval?: string
// - GanttCanvasState.todayMarker?: string
// - GanttCanvasState.excludes?: string[]
// - GanttCanvasState.includes?: string[]
// - GanttCanvasState.weekday?: 'sunday' | 'monday'  // v4：收窄
// - GanttCanvasState.weekend?: 'friday' | 'saturday'
// - GanttCanvasState.inclusiveEndDates?: boolean
// - GanttCanvasState.topAxis?: boolean
// - GanttCanvasState.displayMode?: 'compact' | 'regular'
// - GanttCanvasState.sections: GanttSection[]
```

### mapToGanttCanvasState（v4 补充）

```typescript
/**
 * 将 GanttDB 转换为 GanttCanvasState
 * v4：明确数据映射路径，确保 click URL 数据流转畅通
 *
 * 注意：GanttDB 内部使用 GanttDBTask（含 section 字段），转换为 GanttTask 时丢弃 section
 * （section 信息已通过 sections 结构表达，不需要冗余存储在 task 中）
 */

/** GanttDB 内部任务类型（含 section 字段，用于按 section 分组） */
interface GanttDBTask extends GanttTask {
  section: string;  // 所属 section 名称
}

function mapToGanttCanvasState(db: GanttDB): GanttCanvasState;

// 实现要点：
// 1. dateFormat ← db.getDateFormat()（必填，如果为空则报错）
// 2. title ← db.getDiagramTitle()
// 3. accTitle ← db.getAccTitle()
// 4. accDescription ← db.getAccDescription()
// 5. const dbTasks = db.getTasks() as GanttDBTask[]  // GanttDB 内部任务（含 section）
// 6. sections ← db.getSections().map(name => ({
//      name,
//      tasks: dbTasks
//        .filter(t => t.section === name)
//        .map(({ section, ...task }) => ({
//          ...task,
//          clickUrl: db.getLinks().get(task.id ?? '')  // v4：click URL 映射到 GanttTask.clickUrl
//        }))  // 丢弃 section 字段，转换为 GanttTask
//    }))
// 7. excludes/includes/todayMarker/tickInterval/weekday/weekend/inclusiveEndDates/topAxis/displayMode ← db 对应 getter
```

### 编辑器组件

```typescript
// v4：GanttCanvas 使用 CanvasDispatcherProps（与 SequenceCanvas/SpecializedRenderer 一致）
import type { CanvasDispatcherProps } from '../types.js';

/** Gantt 专用画布（非 React Flow，接收 CanvasDispatcherProps） */
function GanttCanvas(props: CanvasDispatcherProps): JSX.Element;
// 内部从 props.syncCanvas 读取 GanttCanvasState，通过 props.onCanvasUpdate 回传更新

/** 任务条组件（v4：根据 tags 渲染状态） */
function TaskBar(props: {
  task: GanttTask;
  x: number;
  y: number;
  width: number;
  height: number;
  onDrag: (deltaX: number) => void;
  onResize: (deltaWidth: number) => void;
  onClick: () => void;
}): JSX.Element;
// v4：渲染逻辑根据 task.tags 判断状态：
// - tags 包含 'milestone' → 菱形渲染
// - tags 包含 'done' → 已完成样式（绿色）
// - tags 包含 'active' → 进行中样式（蓝色）
// - tags 包含 'crit' → 关键任务样式（红色边框）
// - 多标签组合（如 ['done', 'crit']）→ 组合样式

/** 依赖箭头组件（v4：支持多依赖） */
function DependencyArrow(props: {
  from: { x: number; y: number };
  to: { x: number; y: number };
}): JSX.Element;
// v4：渲染 task.dependencies 中所有依赖关系（每个依赖一条箭头）

/** 时间轴组件 */
function TimelineAxis(props: {
  startDate: Date;
  endDate: Date;
  dateFormat: string;
  todayMarker?: string;
  excludes: string[];
}): JSX.Element;

/** 任务属性面板（v4：使用 tags/dependencies/clickUrl） */
function GanttTaskPanel(props: {
  task: GanttTask;
  allTasks: GanttTask[];  // 用于选择依赖任务（多选下拉框）
  onChange: (updates: Partial<GanttTask>) => void;
  onDelete: () => void;
}): JSX.Element;
// v4 编辑字段：
// - label: 文本输入
// - tags: 多标签选择器（done/active/crit/milestone 复选框）
// - id: 文本输入
// - startDate: 日期输入
// - dependencies: 多选下拉框（从 allTasks 中选择，对应 after t1 t2 语法）
// - duration: 文本输入（如 7d、1w）
// - endDate: 日期输入（可选）
// - clickUrl: URL 输入（对应 click href 语法）

/** 分组面板 */
function GanttSectionPanel(props: {
  section: GanttSection;
  onRename: (name: string) => void;
  onDelete: () => void;
  onAddTask: () => void;
}): JSX.Element;

/** 配置面板 */
function GanttConfigPanel(props: {
  config: GanttCanvasState;
  onChange: (updates: Partial<GanttCanvasState>) => void;
}): JSX.Element;
```

## 关键决策

### 决策 1：方案B 移植官方 GanttDB

**选择**: 移植官方 `ganttDb.js`，去除 DOM/D3/getConfig 依赖，保留 dayjs 日期计算
**理由**:

* L0 决策 1 已定"自研 jison 移植"

* 官方 GanttDB 完整支持 dateFormat/axisFormat/excludes/includes/todayMarker/tickInterval/weekday/weekend/inclusiveEndDates/topAxis/displayMode/sections/tasks/click

* 自研简化版必然丢失日期计算逻辑（当前实现就是反例，丢失 excludes/includes/todayMarker 等）

* institution.md "做最对的，不做最简单的"
  **实现要点**:

* 复制 `ganttDb.js`，删除 `getConfig`/`utils`/`commonClear` 依赖

* 保留 `dayjs` 及其插件（日期计算核心）

* `sanitizeUrl` 保留（URL 处理）

* `compileTasks` 逻辑保留（解析依赖、计算日期）

### 决策 2：方案B 专用 GanttCanvas（非 React Flow）

**选择**: 不使用 React Flow，自研时间轴布局
**理由**:

* L0 决策 2 "保留 React Flow + 扩展" — 但 gantt 是时间轴布局，非图结构

* React Flow 的节点+边模型不适合 gantt 的任务条+时间轴模型

* 官方 gantt 也是专用渲染器（非 dagre/d3-graphviz）

* institution.md "做最对的，不做最简单的" — 强行用 React Flow 会造成更大问题
  **实现要点**:

* 时间轴：水平 X 轴显示日期，垂直 Y 轴显示 section/task

* 任务条：矩形条，宽度 = duration，位置 = startDate

* 依赖箭头：从前置任务结束点 → 后置任务起始点

* todayMarker：垂直线标记今天

* weekend：背景着色

### 决策 3：时间轴布局

**选择**: 自研时间轴布局算法
**理由**:

* L0 决策 3 "按图表类型选择最佳布局"

* gantt 是时间线，dagre/cose-bilkent 不适合

* 官方使用专用布局：按 section 分组，task 按顺序垂直排列，水平位置由日期决定
  **实现要点**:

* 计算所有任务的最早开始日期和最晚结束日期 → 时间轴范围

* 按 section 顺序垂直排列，每个 section 内 task 按声明顺序

* 任务条 X = (startDate - minDate) / (maxDate - minDate) \* canvasWidth

* 任务条宽度 = duration / (maxDate - minDate) \* canvasWidth

### 决策 4：方案B 完整编辑面板

**选择**: 实现 GanttTaskPanel / GanttSectionPanel / GanttConfigPanel
**理由**:

* 用户要求"必须保证编辑功能完整完善"

* 当前实现"编辑功能也是残次品"
  **面板功能**:

* GanttTaskPanel: 编辑 label/tags/id/startDate/dependencies/duration/endDate/clickUrl，支持多标签和多依赖

* GanttSectionPanel: 重命名/删除 section，添加任务到 section

* GanttConfigPanel: 编辑 dateFormat/axisFormat/excludes/includes/todayMarker/tickInterval/weekday/weekend/inclusiveEndDates/topAxis/displayMode

### 决策 5：保留 CanvasState 作为数据模型

**选择**: GanttCanvasState 扩展完整字段
**理由**:

* L0 决策 5 "保留 CanvasState 联合类型"

* 单一数据源原则

* WebSocket 消息统一使用 CanvasState 联合类型

### 决策 6：任务多标签支持（v4 根因修复）

**选择**: GanttTask.tags 类型为 `string[]`，支持多标签组合（如 `['done', 'crit']`），不限制具体值
**理由**:

* 官方语法 `task :done, crit, id, ...` 支持多标签

* 当前实现仅支持单标签，丢失 `crit` + `done` 组合

* **移除 GanttTag 枚举的 vert 值** — 子Agent验证发现官方没有 vert 值，GanttTag 枚举不正确

* M0 已将 GanttTask.tags 定义为 `string[]`（不限制具体值），M8 直接引用
  **v4 根因修复**:

* **移除 GanttTask.status 字段** — 与 tags 语义冲突，违反单一数据源原则

* 统一使用 tags: string\[] 表达任务状态/标签

* TaskBar 渲染根据 tags 判断状态（tags 包含 'milestone' → 菱形，包含 'done' → 绿色等）
  **序列化格式**:

```
TaskLabel :done, crit, id, 2024-01-01, 7d
```

### 决策 7：任务多依赖支持（v4 根因修复）

**选择**: GanttTask.dependencies 数组支持多依赖（如 `['t1', 't2']`）
**理由**:

* 官方语法 `task :active, id, after t1 t2, 5d` 支持多依赖

* 当前实现仅支持单依赖，丢失 `after t1 t2` 组合

* M0 已将 GanttTask.dependencies 定义为 `string[]`，M8 直接引用
  **v4 根因修复**:

* **移除 GanttTask.afterId 字段** — 与 dependencies 语义冲突，违反单一数据源原则

* 统一使用 dependencies: string\[] 表达任务依赖

* DependencyArrow 渲染 dependencies 中所有依赖关系
  **序列化格式**:

```
TaskLabel :active, id, after t1 t2, 5d
```

### 决策 8：保留 dayjs 日期计算

**选择**: 保留 dayjs 及其插件用于日期计算
**理由**:

* 官方 GanttDB 依赖 dayjs 进行日期解析、格式化、加减、周末判断

* 自研日期库会引入大量复杂度且容易出错

* dayjs 是轻量级库，符合"做最对的"原则
  **实现要点**:

* 保留 `dayjs`/`dayjsIsoWeek`/`dayjsCustomParseFormat`/`dayjsAdvancedFormat`

* 日期计算逻辑（compileTasks）完整移植
  **打包配置**（v4 补充）:

* tsup 配置：dayjs 及其插件标记为 external（不打包进产物）

* esbuild 配置（VSCode 插件）：dayjs 及其插件标记为 external

* 参考 M7 经验：esbuild 打包第三方库时需检查属性 setter 是否丢失

### 决策 9：click URL 数据存储（v4 新增）

**选择**: click URL 存储在 GanttTask.clickUrl 字段
**理由**:

* 子 Agent 审查发现 click URL 数据流转断裂（GanttCanvasState 无 links 字段）

* click URL 与任务关联，存储在 GanttTask 中符合单一数据源原则（task 是权威来源）

* 序列化时遍历 tasks 输出 click 语句，无需额外的 links 字段
  **实现要点**:

* GanttDB.setLink(id, url) 设置链接

* mapToGanttCanvasState 时：task.clickUrl = db.getLinks().get(task.id)

* 序列化时：遍历 tasks，如有 clickUrl 则输出 `click taskId href "url"`

### 决策 10：round-trip 一致性规则（v4 新增）

**选择**: 明确解析和序列化的 round-trip 规则
**规则**:

1. **多标签 round-trip**:

   * 解析：`task :done, crit, id, ...` → tags: \['done', 'crit']

   * 序列化：tags: \['done', 'crit'] → `task :done, crit, id, ...`

   * milestone 特殊处理：tags: \['milestone'] → `task :milestone, id, after t1, 0d`
2. **多依赖 round-trip**:

   * 解析：`task :active, id, after t1 t2, 5d` → dependencies: \['t1', 't2']

   * 序列化：dependencies: \['t1', 't2'] → `task :active, id, after t1 t2, 5d`

   * 单依赖：dependencies: \['t1'] → `task :active, id, after t1, 5d`

   * 无依赖：dependencies: \[] 或 undefined → 不输出 after
3. **click URL round-trip**:

   * 解析：`click task1 href "url"` → task1.clickUrl = 'url'

   * 序列化：task.clickUrl 存在 → `click taskId href "url"`
4. **dateFormat round-trip**:

   * 解析：`dateFormat YYYY-MM-DD` → dateFormat: 'YYYY-MM-DD'

   * 序列化：dateFormat: 'YYYY-MM-DD' → `dateFormat YYYY-MM-DD`（必填，缺失则报错）

### 决策 11：compileTasks 边界处理（v4 新增）

**选择**: 明确 compileTasks 的边界处理策略
**规则**:

1. **任务依赖循环**（A after B, B after A）→ 报错，不进入无限循环
2. **任务依赖缺失**（A after X, X 不存在）→ 报错，A 的依赖被忽略
3. **日期格式无效**（startDate 不符合 dateFormat）→ 报错，任务被跳过
4. **duration 格式无效**（如 "7x" 不支持）→ 报错，任务被跳过
5. **excludes/includes 日期格式验证**:

   * `excludes weekends`（关键字）→ 识别为周末排除

   * `excludes 2024-01-15`（具体日期）→ 按 dateFormat 验证格式

   * `excludes monday`（星期几）→ 识别为星期排除
6. **错误收集**：所有错误通过 ErrorCollector 收集，不抛异常中断解析

## 评审检查点

* [x] 文件清单已明确，模块边界无违反（serializer 不引用 React/DOM，editor 不引用 MCP/WebSocket）

* [x] 调用路径已画出，数据流转无断裂（v4 修复：click URL 通过 GanttTask.clickUrl 畅通；解析→DB→getTasks→mapToGanttCanvasState→渲染；编辑→序列化→WebSocket）

* [x] 接口签名已定义，类型严格无 `any`（v4 修复：addTask 参数已定义，isInvalidDate date 参数改为 string）

* [x] 无架构缺陷（v4 修复：移除 status/afterId 字段冲突，click URL 数据流转畅通，dateFormat 必填，weekday 类型一致）

* [x] 设计符合"做最对的，不做最简单的"（移植官方 DB + 专用画布而非简化）

* [x] 无 fallback 掩盖缺陷（不支持的场景报错而非静默丢弃）

* [x] 无过渡期代码（直接重写，不保留旧实现）

* [x] 无与现有架构冲突（CanvasState 联合类型不变，仅扩展字段）

* [x] 单一数据源原则（v4 修复：tags 替代 status，dependencies 替代 afterId，clickUrl 存储在 task）

* [x] round-trip 一致性规则已明确（v4 新增决策 10）

* [x] compileTasks 边界处理已明确（v4 新增决策 11）

## 评审记录

* 评审时间：2026-06-21（v1/v2）、2026-06-23（v4 根因修复）、2026-06-23（v4 编辑功能完善）

* 评审结论：v4 编辑功能完善完成，所有缺陷和风险已修复，typecheck 5 包通过，serializer 523 测试通过（含 51 gantt），server 27 测试通过。设计文档与代码一致。

* 修订历史：

  * v1（2026-06-21）：初始设计

  * v2（2026-06-21）：M0 类型统一后修订

    * 移除 GanttTag 重定义（M0 已将 GanttTask.tags 定义为 string\[]）

    * **移除 GanttTag 的 vert 值** — 子Agent验证发现官方没有 vert 值，GanttTag 枚举不正确

    * 移除 GanttTask 重定义，改为从 M0 types.ts import（M0 已定义含 tags/dependencies/priority）

    * 移除 GanttSection 重定义，改为从 M0 types.ts import

    * 移除 GanttCanvasState 重定义，改为从 M0 types.ts import

    * 决策 7 字段名从 afterIds 改为 dependencies（与 M0 定义一致）

    * 背景中"缺失 vert 标签"改为"缺失多标签组合支持"（vert 不是官方标签）

    * 所有 Gantt 专用类型（GanttTask/GanttSection/GanttCanvasState）引用 M0 定义

  * v4 根因修复（2026-06-23）：子 Agent 审查 + 用户决策根本修复

    * **触发原因**：子 Agent 审查发现 6 个架构缺陷 + 10 个逻辑漏洞

    * **M0 类型修订**：GanttTask 移除 status/afterId，新增 clickUrl；GanttCanvasState dateFormat 必填，weekday 收窄

    * **字段冲突修复**：移除 status（统一用 tags），移除 afterId（统一用 dependencies）

    * **click URL 数据流转修复**：新增 GanttTask.clickUrl，mapToGanttCanvasState 映射 links 到 clickUrl

    * **接口完善**：补充 title/accTitle/accDescription 方法，定义 addTask 参数类型，补充 mapToGanttCanvasState 函数签名

    * **文件清单修订**：移除 gantt-types.ts（合并到 gantt-ast.ts），移除 gantt-jison-builder.ts（复用 M0 jison-parser.ts），jison 路径统一

    * **编辑路径完善**：补充删除任务/删除 section/移动任务/编辑 click URL 等操作

    * **新增决策**：决策 9（click URL 存储）、决策 10（round-trip 一致性）、决策 11（compileTasks 边界处理）

    * **GanttCanvas 集成方式明确**：graph-canvas.tsx 根据 diagramType 分发到 GanttCanvas

    * **子 Agent 复审修复**（4 个新发现问题）：

      1. 修正 GanttCanvas 集成路径（graph-canvas.tsx → canvas.tsx，与现有架构一致）
      2. 统一 GanttCanvas props 接口（使用 CanvasDispatcherProps，与 SequenceCanvas/SpecializedRenderer 一致）
      3. 文件清单补充 jison-parser.ts 修改（实现 parseGantt，替换 notImplemented 占位）
      4. 明确 GanttDBTask 内部类型（含 section 字段），mapToGanttCanvasState 转换时丢弃 section

  * v4 编辑功能完善（2026-06-23）：子 Agent 审查发现 4 个缺陷 + 5 个风险，全部修复

    * **触发原因**：子 Agent 审查发现编辑功能不完整（缺失拖拽、右键菜单、section 删除任务处理），违反设计文档编辑路径规范

    * **P0 缺陷修复**：gantt-helpers.ts 移除 6 处非空断言（`!`），改用解构 + 类型守卫；有 tags 无 id 时抛异常（程序错误不可包容，保证 round-trip 一致性）

    * **P1 编辑功能完善**：
      * TaskBar 拖拽：添加 pointer events 拖拽逻辑（move/resize），GanttCanvas 添加 handleTaskDrag/handleTaskResize 回调，拖拽主体更新 startDate，拖拽右边缘更新 duration
      * 右键上下文菜单：添加 contextMenu state + handleContextMenu/handleToggleTag/handleDeleteTask 回调，渲染任务/区段/画布右键菜单 UI（编辑任务/切换状态/删除任务/编辑区段/添加任务/添加区段）
      * section 删除确认：添加 deleteSectionConfirm state + handleSectionDeleteRequest/handleSectionDeleteAndMerge，渲染确认对话框（递归删除任务/提升到其他 section）

    * **P2 风险修复**：
      * getTaskStartDay 添加循环依赖保护（path Set 检测当前递归路径上的循环依赖，检测到时 console.warn 并返回 0）
      * 缓存 getEarliestDate 结果（earliestDate 改用 useMemo，传入 getTaskStartDay/getTotalDays 避免 O(n²) 重复计算）

    * **代码规范修复**：handleSectionRename/handleSectionDelete/handleAddTask 改为接受 sectionIdx 参数，不再依赖 editingPanel（单一职责，可复用）

    * **验证结果**：typecheck 5 包通过，serializer 523 测试通过（含 51 gantt），server 27 测试通过

