# M0 基础设施模块设计文档

## 状态
[已执行]

## 背景

M0 是全量重构的第一个模块，解决跨所有图类型的基础设施问题。这些问题不解决，后续各图模块的重构无法正确验证。

### 解决的问题清单

| 问题 # | 描述 | 根因 |
|--------|------|------|
| 1 | Mermaid 代码自动识别图类型功能丢失 | handleCodeChange 基于当前 diagramType 调用专用解析器，不调用 detectDiagramType；detectDiagramType 只做简单首词匹配，不支持 frontmatter/指令/注释预处理 |
| 2 | 更新代码自动重渲染、排序功能丢失 | handleCodeChange 只支持 flowchart/mindmap/architecture，其他类型无代码编辑能力 |
| 3 | 清空 Mermaid 代码没有清空画布，并且报错 | detectDiagramType 对空代码返回 null，handleCodeChange 不处理空代码 |
| 4 | Mermaid 代码应该放到右侧面板最上方 | CodeEditor 当前在 left-panel，与 PropertyPanel 分离 |
| 5 | 流程图节点库图标与实际图形不符 | NodeLibrary 使用 Unicode 字符作为图标，与实际形状不符 |
| 9/16 | 所有图的 icon 都没有正确识别和渲染 | 仅 architecture 有 icon 实现，mindmap 等其他图无；无统一 icon 注册机制 |
| 19（基础） | 代码序列化不应该改原来的代码 | 当前序列化器完全重新生成代码，不保留原始格式 |

### 不解决的问题（留给后续模块）

- 各图类型的具体解析/序列化/渲染问题 → M1-M12 各图模块
- 画布编辑功能完善 → M1-M12 各图模块
- icon 的具体图标库内容 → M0 建立框架，各图模块填充图标

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/serializer/src/detector/index.ts` | 新增 | detector 注册和调度入口，导出 detectDiagramType | serializer |
| `packages/serializer/src/detector/detector-registry.ts` | 新增 | detector 注册表，参考官方 detectType.ts | serializer |
| `packages/serializer/src/detector/preprocessor.ts` | 新增 | 代码预处理（去 frontmatter/指令/注释），参考官方 regexes.ts | serializer |
| `packages/serializer/src/detector/builtin-detectors.ts` | 新增 | 12 种图表类型 detector 定义（合并带后缀/不带后缀关键字，使用 multiKeywordDetector） | serializer |
| `packages/serializer/src/serialize-dispatcher.ts` | 修改 | 移除旧 detectDiagramType，改用 detector 注册机制 | serializer |
| `packages/serializer/src/types.ts` | 修改 | CanvasState 各子类型新增 rawCode?: string 字段 | serializer |
| `packages/serializer/src/index.ts` | 修改 | 导出新 detector API | serializer |
| `packages/editor/src/components/code-editor.tsx` | 修改 | 增强空代码处理；图类型检测内化（基于 localCode 实时检测，显示类型变更提示）；新增 diagramType 显示 | editor |
| `packages/editor/src/components/shape-preview.tsx` | 新增 | SVG 形状预览组件，复用 path-generators.ts | editor |
| `packages/editor/src/components/node-library.tsx` | 修改 | 使用 ShapePreview 替换 Unicode 字符图标；onAddNode 签名增加 icon 参数 | editor |
| `packages/editor/src/components/icon-picker.tsx` | 新增 | 可搜索 icon 选择器，从 IconRegistry 获取列表 | editor |
| `packages/editor/src/components/icon-registry.ts` | 新增 | 统一 icon 注册表，按 diagramType 分组；IconDefinition 支持 viewBox 字段 | editor |
| `packages/editor/src/components/architecture-icon-registration.ts` | 新增 | architecture 12 个 icon 自动注册到 IconRegistry（模块加载副作用） | editor |
| `packages/editor/src/components/architecture/service-panel.tsx` | 修改 | icon 选择从 select 下拉改为 IconPicker 可视化选择 | editor |
| `packages/editor/src/components/architecture/group-panel.tsx` | 修改 | icon 选择从 select 下拉改为 IconPicker 可视化选择 | editor |
| `packages/editor/src/nodes/architecture-icons.tsx` | 修改 | 导出 getArchitectureIconRenderer 供 IconRegistry 注册使用 | editor |
| `packages/editor/src/graph-canvas.tsx` | 修改 | handleCodeChange 统一调用 parseMermaid；CodeEditor 移到右侧面板；mermaidCode 统一调用 serializeMermaid；移除冗余 detectedDiagramType 计算（已内化到 CodeEditor） | editor |
| `packages/editor/src/sequence/sequence-canvas.tsx` | 修改 | 同 graph-canvas；类型断言改为 isGraphCanvasState 类型守卫 | editor |
| `packages/editor/src/specialized/shared/specialized-shell.tsx` | 修改 | 同 graph-canvas，CodeEditor 移到右侧面板，handleCodeChange 统一 | editor |
| `packages/editor/src/styles.css` | 修改 | 新增 right-panel 布局；code-editor-type-badge/code-editor-hint 样式；icon-picker 网格样式 | editor |

## 调用路径

### 1. 图类型识别数据流

```
用户输入 Mermaid 代码
  ↓
CodeEditor.handleBlur / Ctrl+Enter
  ↓
GraphCanvas.handleCodeChange(code)
  ↓
parseMermaid(code)  ← 统一入口
  ↓
detectDiagramType(code)  ← 新 detector 注册机制
  ↓
preprocessCode(code)  ← 去 frontmatter/指令/注释
  ↓
DetectorRegistry.match(preprocessed)  ← 按优先级正则匹配
  ↓
返回 DiagramType | null
  ↓
null → 空代码 → createEmptyCanvasState('flowchart')
非 null → 调用对应专用解析器
  ↓
返回 ParseResult { canvas, errors }
  ↓
canvas.rawCode = code  ← 保留原始代码
  ↓
更新画布状态
```

### 2. 代码编辑器布局数据流

```
GraphCanvas render
  ↓
<div className="main-content">
  <div className="left-panel">
    <NodeLibrary />  ← 节点库留在左侧
    {图专用面板}
  </div>
  <div className="canvas-container">
    <ReactFlow />  ← 画布在中间
  </div>
  <div className="right-panel">
    <CodeEditor />  ← 代码编辑器移到右侧顶部
    <PropertyPanel />  ← 属性面板在下方
  </div>
</div>
```

### 3. icon 识别和渲染数据流

```
节点库面板渲染
  ↓
IconRegistry.getIcons(diagramType)  ← 按图类型获取 icon 列表
  ↓
IconPicker 渲染可搜索列表
  ↓
用户选择 icon
  ↓
onAddNode(shape, icon?)  ← 携带 icon 信息
  ↓
节点 data.archIcon / data.mindmapIcon 填充
  ↓
节点渲染组件读取 icon 字段
  ↓
ArchitectureIcon / MindmapIcon 渲染 SVG
```

### 4. 原始代码保留机制数据流（为问题19打基础）

```
解析阶段:
  parseMermaid(code)
    ↓
  ParseResult.canvas.rawCode = code  ← 保留原始代码
    ↓
  CanvasState 携带 rawCode 进入画布

序列化阶段（M0 基础，各图模块实现具体增量逻辑）:
  serializeMermaid(canvas)
    ↓
  if (canvas.rawCode && 未修改部分) {
    基于原始代码增量修改  ← 各图模块实现
  } else {
    完全重新生成  ← 兜底（新增节点等场景）
  }
    ↓
  返回 SerializeResult { mermaid, errors }
```

## 接口签名

### 1. detector 模块

```typescript
// packages/serializer/src/detector/detector-registry.ts

/** DiagramDetector 函数类型，参考官方 DiagramDetector */
export type DiagramDetector = (text: string) => boolean;

/** Detector 注册记录 */
export interface DetectorRecord {
  /** 图表类型 */
  type: DiagramType;
  /** detector 函数 */
  detector: DiagramDetector;
  /** 优先级（数字越小优先级越高，默认 100） */
  priority?: number;
}

/** Detector 注册表（单一数据源） */
export class DetectorRegistry {
  /** 注册 detector */
  register(record: DetectorRecord): void;
  /** 批量注册 */
  registerAll(records: DetectorRecord[]): void;
  /** 匹配图表类型（按优先级顺序） */
  match(text: string): DiagramType | null;
  /** 获取所有已注册 detector（用于调试/测试） */
  getAll(): readonly DetectorRecord[];
}

/** 全局 detector 注册表实例 */
export const detectorRegistry: DetectorRegistry;
```

```typescript
// packages/serializer/src/detector/preprocessor.ts

/** 预处理 Mermaid 代码（去 frontmatter/指令/注释），参考官方 regexes.ts */
export function preprocessCode(code: string): string;
```

```typescript
// packages/serializer/src/detector/index.ts

/** 从代码检测图表类型（统一入口） */
export function detectDiagramType(code: string): DiagramType | null;

/** 注册所有内置 detector（模块初始化时调用） */
export function registerBuiltinDetectors(): void;
```

### 2. CanvasState 扩展

```typescript
// packages/serializer/src/types.ts（修改）

/** GraphCanvasState 新增 rawCode 字段 */
export interface GraphCanvasState {
  diagramType: GraphDiagramType;
  nodes: MermaidNode[];
  edges: MermaidEdge[];
  direction?: FlowchartDirection;
  metadata?: GraphMetadata;
  /** M0 新增：原始 Mermaid 代码（用于增量序列化保持格式） */
  rawCode?: string;
}

/** GanttCanvasState 新增 rawCode 字段 */
export interface GanttCanvasState {
  // ... 现有字段
  /** M0 新增：原始 Mermaid 代码 */
  rawCode?: string;
}

// ... 其他 CanvasState 子类型同样新增 rawCode?: string
```

### 3. 编辑器组件接口

```typescript
// packages/editor/src/components/shape-preview.tsx

export interface ShapePreviewProps {
  /** 形状类型 */
  shape: MermaidShapeType;
  /** 预览尺寸（宽=高） */
  size?: number;
  /** 颜色 */
  color?: string;
}

/** SVG 形状预览组件（参考官方 shapes.ts 路径生成） */
export function ShapePreview({ shape, size, color }: ShapePreviewProps): ReactElement;
```

```typescript
// packages/editor/src/components/icon-registry.ts

/** Icon 定义 */
export interface IconDefinition {
  /** icon 唯一标识 */
  name: string;
  /** 显示名称 */
  label: string;
  /** SVG 渲染函数 */
  render: (color: string) => JSX.Element;
}

/** Icon 注册表（按 diagramType 分组） */
export class IconRegistry {
  /** 注册 icon 集 */
  register(diagramType: DiagramType, icons: IconDefinition[]): void;
  /** 获取图类型的 icon 列表 */
  getIcons(diagramType: DiagramType): readonly IconDefinition[];
  /** 按名称搜索 icon */
  search(diagramType: DiagramType, keyword: string): IconDefinition[];
}

/** 全局 icon 注册表实例 */
export const iconRegistry: IconRegistry;
```

```typescript
// packages/editor/src/components/icon-picker.tsx

export interface IconPickerProps {
  /** 当前图类型 */
  diagramType: DiagramType;
  /** 当前选中的 icon（null 表示未选中） */
  value: string | null;
  /** 选择 icon 回调 */
  onChange: (icon: string | null) => void;
  /** 是否允许清除（选择 null） */
  allowClear?: boolean;
}

/** 可搜索的 icon 选择器 */
export function IconPicker({ diagramType, value, onChange, allowClear }: IconPickerProps): ReactElement;
```

### 4. 修改后的 CodeEditor 接口

```typescript
// packages/editor/src/components/code-editor.tsx（修改）

export interface CodeEditorProps {
  /** Mermaid 代码（由 Canvas 序列化后传入） */
  code: string;
  /** 代码编辑回调（失焦或 Ctrl+Enter 时触发） */
  onCodeChange?: (code: string) => void;
  /** 解析错误信息（null 表示无错误） */
  error?: string | null;
  /** M0 新增：当前图表类型（用于显示提示） */
  diagramType?: DiagramType;
  // 注：detectedType 已移除，图类型检测内化到 CodeEditor 基于 localCode 实时计算
}
```

### 5. 修改后的 NodeLibrary 接口

```typescript
// packages/editor/src/components/node-library.tsx（修改）

export interface NodeLibraryProps {
  /** 当前图表类型 */
  diagramType: DiagramType;
  /** 添加节点回调（M0 新增 icon 参数） */
  onAddNode: (shape: MermaidShapeType, icon?: string) => void;
}
```

## 设计决策

### 决策 1: detector 优先级
- flowchart detector 优先级最高（graph/flowchart 别名最常见）
- architecture-beta、xychart-beta 等带后缀的 detector 优先级高于无后缀
- 所有 detector 使用 `^\s*keyword` 正则，支持前导空格

### 决策 2: 预处理顺序
参考官方 detectType.ts：
1. 移除 frontmatter（`---...---`）
2. 移除指令（`%%{...}%%`）
3. 移除注释（`%%...`）替换为换行
4. 然后按优先级匹配 detector

### 决策 3: 空代码处理
- `detectDiagramType('')` 返回 `null`
- `parseMermaid('')` 返回成功结果，canvas 为 `createEmptyCanvasState('flowchart')`
- `handleCodeChange('')` 清空画布，不报错

### 决策 4: rawCode 字段
- 可选字段，不破坏现有数据
- 解析器填充 rawCode = 输入 code
- 序列化器优先使用 rawCode 增量修改（各图模块实现）
- 画布编辑后 rawCode 置为 undefined（强制重新生成）

### 决策 5: CodeEditor 位置
- 从 left-panel 移到 right-panel 顶部
- PropertyPanel 在 CodeEditor 下方
- left-panel 保留 NodeLibrary 和图专用面板

### 决策 6: ShapePreview 实现
- 参考官方 `packages/mermaid/src/diagrams/flowchart/flowChartShapes.js` 和 `shapes.ts`
- 用 SVG path 生成实际形状预览
- 复用现有 `packages/editor/src/nodes/flowchart/shapes/path-generators.ts` 的路径生成逻辑

### 决策 7: icon 注册机制
- 全局 IconRegistry 单例
- 各图模块通过 `register(diagramType, icons)` 注册
- M0 阶段注册 architecture 的 12 个 icon（已有实现）
- mindmap 等其他图的 icon 在各图模块注册

## 评审记录

- 评审时间：2026-06-23
- 评审结论：用户确认通过，状态标记为 [已执行]
- 子 Agent 独立审查：发现 6 个问题（✗-1 ~ ✗-6），全部修复

### v4 审查问题修复记录

| 问题 # | 描述 | 修复方案 |
|--------|------|---------|
| ✗-1 | detector 重复注册导致优先级失效（stateDiagram/architecture/xychart 带后缀和不带后缀各注册一次，Map 覆盖） | 创建 multiKeywordDetector 函数合并关键字，12 种类型各只注册一次 |
| ✗-2 | detectedDiagramType 基于 mermaidCode（序列化后代码）计算，永远匹配当前 diagramType，类型变更提示永不显示 | 将 detectDiagramType 调用从父组件移到 CodeEditor 内部，基于 localCode（用户编辑文本）实时检测 |
| ✗-3 | graph-canvas.tsx 导入 deriveGroupMembers 但未使用 | 移除未使用导入 |
| ✗-4 | sequence-canvas.tsx 使用 `as GraphCanvasState` 类型断言 | 改为 `isGraphCanvasState()` 类型守卫 |
| ✗-5 | 设计文档文件清单与实现不一致（设计列 12 个独立 detector 文件，实现合并为 1 个 builtin-detectors.ts） | 更新文件清单与实现一致 |
| ✗-6 | IconPicker 组件已创建但未集成到任何组件 | 集成到 architecture service-panel.tsx 和 group-panel.tsx，替换原 select 下拉 |

### 验证结果

- typecheck：5 个包全部通过（serializer/editor/server/vscode-extension/web-editor）
- 测试：serializer 879 tests passed, editor 110 tests passed, server 42 tests passed（共 1031 tests）
- 设计文档：已更新文件清单、接口签名、评审记录，状态标记为 [已执行]
