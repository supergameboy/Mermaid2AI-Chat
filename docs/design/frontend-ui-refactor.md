# 前端 UI 重构设计文档

## 状态
[已执行]

## 背景

当前 Mermaid2AIChat 前端 UI 存在以下问题：

### 视觉层面
1. **配色不统一**：混用 Ant Design 色系（`#1890ff`、`#52c41a`、`#ff4d4f`、`#faad14`）与 Vercel 设计系统（`#0a0a0a`、`#171717`、`#e5e5e5`），视觉语言割裂
2. **模态对话框样式不一致**：TabBar 关闭确认框和 TypeSwitchDialog 使用 VSCode CSS 变量（`var(--vscode-*)`），与 web-editor 的白色主题冲突
3. **缺乏设计系统一致性**：没有统一的间距、圆角、阴影、字体层级规范，各组件各自为政
4. **内联样式泛滥**：GraphCanvas 中 `deleteGroupConfirm` 弹窗使用大量内联 style，难以维护

### 布局层面
5. **三栏布局固定宽度**：左侧面板 220px、右侧面板 280px 固定死，无法调整，大屏浪费空间、小屏挤压画布
6. **工具栏信息密度低**：工具栏高度 48px 但只有少量控件，标题居中占据大量空间
7. **面板切换不灵活**：左侧面板（节点库 + 专用面板）和右侧面板（代码编辑器 + 属性面板）无法折叠/展开

### 交互层面
8. **无暗色模式支持**：仅 web-editor 有白色背景，VSCode webview 中模态框使用暗色变量但 web-editor 不适配
9. **节点库交互单一**：只有点击添加和拖拽，缺少搜索/分类/收藏功能
10. **属性面板无动画**：面板内容切换生硬，无过渡效果
11. **代码编辑器体验差**：纯 textarea，无语法高亮、无行号、无代码折叠

### 功能层面
12. **无快捷键面板**：用户不知道有哪些快捷键可用
13. **无画布缩放指示器**：MiniMap 存在但无缩放百分比显示
14. **无撤销/重做 UI**：虽然有 Ctrl+Z/Ctrl+Y 功能但无 UI 指示
15. **Toast 通知缺失**：复制代码等操作无反馈

## 设计目标

以 Vercel 设计系统为风格约束，打造一个专业、简洁、高效的 Mermaid 图表编辑器界面。

### 核心原则
- **Vercel 风格**：黑白灰为主色调，极简设计，微妙的边框和阴影
- **信息密度优先**：工具栏紧凑，面板可折叠，画布空间最大化
- **一致性**：所有组件遵循统一的设计 token（颜色、间距、圆角、字体）
- **响应式**：面板宽度可调整，支持折叠，适配不同屏幕尺寸

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/styles.css` | 修改 | 全局样式重构，引入 CSS 变量设计 token，统一所有组件样式 | editor |
| `packages/editor/src/components/toolbar.tsx` | 修改 | 工具栏 UI 重构：紧凑布局、Vercel 风格按钮、logo 替换标题 | editor |
| `packages/editor/src/components/tab-bar.tsx` | 修改 | TabBar 样式重构：Vercel 风格标签页、统一模态框样式 | editor |
| `packages/editor/src/components/property-panel.tsx` | 修改 | 属性面板样式重构：统一输入框/选择器/按钮样式 | editor |
| `packages/editor/src/components/node-library.tsx` | 修改 | 节点库样式重构：Vercel 风格卡片列表 | editor |
| `packages/editor/src/components/code-editor.tsx` | 修改 | 代码编辑器样式重构：等宽字体、行号区域、语法高亮准备 | editor |
| `packages/editor/src/components/connection-status.tsx` | 修改 | 连接状态指示器样式重构 | editor |
| `packages/editor/src/components/consumed-badge.tsx` | 修改 | 消费状态徽章样式重构 | editor |
| `packages/editor/src/components/type-switch-dialog.tsx` | 修改 | 类型切换弹窗样式重构：移除 VSCode 变量，统一为 Vercel 风格 | editor |
| `packages/editor/src/components/inline-editor.tsx` | 修改 | 内联编辑器样式重构 | editor |
| `packages/editor/src/components/flowchart/context-menu.tsx` | 修改 | 右键菜单样式重构 | editor |
| `packages/editor/src/components/flowchart/shape-switcher.tsx` | 修改 | 形状切换器样式重构 | editor |
| `packages/editor/src/components/flowchart/style-editor.tsx` | 修改 | 样式编辑器样式重构 | editor |
| `packages/editor/src/components/flowchart/edge-style-editor.tsx` | 修改 | 边样式编辑器样式重构 | editor |
| `packages/editor/src/components/flowchart/subgraph-editor.tsx` | 修改 | 子图编辑器样式重构 | editor |
| `packages/editor/src/components/flowchart/acc-editor.tsx` | 修改 | 点击事件编辑器样式重构 | editor |
| `packages/editor/src/components/flowchart/click-editor.tsx` | 修改 | 点击编辑器样式重构 | editor |
| `packages/editor/src/components/class/class-editor.tsx` | 修改 | 类编辑器样式重构 | editor |
| `packages/editor/src/components/class/member-editor.tsx` | 修改 | 成员编辑器样式重构 | editor |
| `packages/editor/src/components/class/namespace-editor.tsx` | 修改 | 命名空间编辑器样式重构 | editor |
| `packages/editor/src/components/class/note-editor.tsx` | 修改 | 注释编辑器样式重构 | editor |
| `packages/editor/src/components/class/relation-editor.tsx` | 修改 | 关系编辑器样式重构 | editor |
| `packages/editor/src/components/er/entity-editor.tsx` | 修改 | 实体编辑器样式重构 | editor |
| `packages/editor/src/components/er/attribute-editor.tsx` | 修改 | 属性编辑器样式重构 | editor |
| `packages/editor/src/components/er/relationship-editor.tsx` | 修改 | 关系编辑器样式重构 | editor |
| `packages/editor/src/components/state/state-property-editor.tsx` | 修改 | 状态属性编辑器样式重构 | editor |
| `packages/editor/src/components/state/state-relation-editor.tsx` | 修改 | 状态关系编辑器样式重构 | editor |
| `packages/editor/src/components/mindmap/mindmap-property-editor.tsx` | 修改 | 思维导图属性编辑器样式重构 | editor |
| `packages/editor/src/components/mindmap/mindmap-tree-panel.tsx` | 修改 | 思维导图树面板样式重构 | editor |
| `packages/editor/src/components/architecture/*.tsx` | 修改 | 架构图所有面板样式重构 | editor |
| `packages/editor/src/components/gantt/*.tsx` | 修改 | 甘特图面板样式重构 | editor |
| `packages/editor/src/components/pie/*.tsx` | 修改 | 饼图面板样式重构 | editor |
| `packages/editor/src/components/quadrant/*.tsx` | 修改 | 四象限图面板样式重构 | editor |
| `packages/editor/src/components/sequence/*.tsx` | 修改 | 时序图面板样式重构 | editor |
| `packages/editor/src/components/timeline/*.tsx` | 修改 | 时间线面板样式重构 | editor |
| `packages/editor/src/components/xychart/*.tsx` | 修改 | 坐标图面板样式重构 | editor |
| `packages/editor/src/graph-canvas.tsx` | 修改 | 布局重构：可调整面板宽度、面板折叠、移除内联样式 | editor |
| `packages/editor/src/specialized/specialized-shell.tsx` | 修改 | 专用图表外壳样式重构 | editor |
| `packages/editor/src/components/icon-picker.tsx` | 修改 | 图标选择器样式重构 | editor |
| `packages/editor/src/index.ts` | 修改 | 导出新增的 Toast 组件（如需要） | editor |

## 调用路径

### 数据流（不变）
```
服务端 → WebSocket → Store → Canvas/TabBar 渲染
用户操作 → Canvas/TabBar 回调 → WebSocket → 服务端
```

### 样式数据流（新增）
```
Vercel Design Library (colors_and_type.css)
    ↓
styles.css (CSS 变量定义 :root)
    ↓
所有组件通过 CSS 变量消费统一 token
```

### 面板布局数据流（新增）
```
GraphCanvas state: { leftPanelWidth, rightPanelWidth, leftCollapsed, rightCollapsed }
    ↓
CSS inline style (width) + CSS class (collapsed)
    ↓
面板渲染
```

## 接口签名

### 1. CSS 变量 Token（styles.css 新增）

```css
:root {
  /* === Vercel 色彩系统 === */
  /* 背景 */
  --color-bg: #ffffff;
  --color-bg-muted: #f5f5f5;
  --color-bg-card: #ffffff;
  --color-bg-popover: #ffffff;

  /* 文字 */
  --color-text: #0a0a0a;
  --color-text-muted: #858585;
  --color-text-secondary: #525252;

  /* 边框 */
  --color-border: #e5e5e5;
  --color-border-hover: #d4d4d4;

  /* 主色（Vercel 黑色系） */
  --color-primary: #171717;
  --color-primary-hover: #0a0a0a;
  --color-primary-foreground: #fafafa;

  /* 次色 */
  --color-secondary: #f5f5f5;
  --color-secondary-hover: #e5e5e5;

  /* 危险 */
  --color-destructive: #e7000b;
  --color-destructive-hover: #c5000a;

  /* 状态色 */
  --color-success: #22c55e;
  --color-warning: #eab308;
  --color-info: #3b82f6;

  /* === 间距系统 === */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --space-6: 24px;

  /* === 圆角 === */
  --radius-sm: 4px;
  --radius-md: 6px;
  --radius-lg: 8px;

  /* === 阴影 === */
  --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.05);
  --shadow-md: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
  --shadow-lg: 0 10px 15px -3px rgba(0, 0, 0, 0.1);

  /* === 字体 === */
  --font-sans: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif;
  --font-mono: 'JetBrains Mono', 'Fira Code', 'Consolas', 'Monaco', 'Courier New', monospace;

  --text-xs: 11px;
  --text-sm: 13px;
  --text-base: 14px;
  --text-lg: 16px;
  --text-xl: 18px;

  /* === 布局 === */
  --toolbar-height: 40px;
  --tabbar-height: 36px;
  --left-panel-width: 220px;
  --right-panel-width: 280px;
  --panel-min-width: 180px;
  --panel-max-width: 400px;

  /* === 过渡 === */
  --transition-fast: 150ms ease;
  --transition-normal: 200ms ease;
}
```

### 2. GraphCanvas 新增状态（面板折叠/调整）

```typescript
// 新增到 GraphCanvasInner 内部 state
interface PanelState {
  leftWidth: number;       // 左侧面板宽度（可拖拽调整）
  rightWidth: number;      // 右侧面板宽度（可拖拽调整）
  leftCollapsed: boolean;  // 左侧面板是否折叠
  rightCollapsed: boolean; // 右侧面板是否折叠
}
```

### 3. Toast 组件（新增，可选）

```typescript
interface ToastProps {
  message: string;
  type: 'success' | 'error' | 'info';
  duration?: number; // ms, 默认 2000
}
```

## 重构方案详细设计

### 阶段一：设计 Token 统一（基础层）

**目标**：建立统一的 CSS 变量体系，替换所有硬编码颜色值

**具体变更**：
1. 在 `styles.css` 顶部定义 `:root` CSS 变量（如上接口签名）
2. 全局替换硬编码颜色：
   - `#1890ff` / `#e6f7ff` / `#91d5ff` → `var(--color-info)` / `var(--color-bg-muted)` / `var(--color-border)`
   - `#52c41a` / `#f6ffed` / `#b7eb8f` → `var(--color-success)` 系列
   - `#ff4d4f` / `#fff2f0` / `#ffccc7` → `var(--color-destructive)` 系列
   - `#faad14` / `#fffbe6` / `#ffe58f` → `var(--color-warning)` 系列
   - `#333` / `#666` / `#999` → `var(--color-text)` / `var(--color-text-secondary)` / `var(--color-text-muted)`
   - `#d9d9d9` / `#e8e8e8` / `#f0f0f0` → `var(--color-border)` / `var(--color-border-hover)` / `var(--color-bg-muted)`
   - `#f5f5f5` / `#fafafa` → `var(--color-bg-muted)` / `var(--color-bg)`
3. 统一间距：所有 `padding`/`margin`/`gap` 使用 `var(--space-*)`
4. 统一圆角：所有 `border-radius` 使用 `var(--radius-*)`
5. 统一阴影：所有 `box-shadow` 使用 `var(--shadow-*)`
6. 统一字体：`font-family` 使用 `var(--font-sans)` / `var(--font-mono)`

### 阶段二：布局优化（结构层）

**目标**：面板可折叠、可调整宽度，画布空间最大化

**具体变更**：

#### 2.1 工具栏精简
- 高度从 48px 降到 40px（`--toolbar-height`）
- 移除居中标题 "Mermaid2AIChat"，替换为左侧小 logo/图标
- 类型选择器使用更紧凑的样式（Vercel secondary button 风格）
- "复制代码" 按钮改为 ghost 风格图标按钮（使用 Vercel 图标库的 copy 图标）
- 方向/连线选择器使用 Vercel 风格的下拉框

#### 2.2 面板可折叠
- 左侧面板和右侧面板各增加折叠/展开按钮（面板边缘的小箭头）
- 折叠时面板宽度收缩为 0（带动画过渡）
- 折叠状态存储在组件内部 state

#### 2.3 面板宽度可拖拽调整
- 面板边缘增加拖拽手柄（resize handle）
- 拖拽时实时调整面板宽度
- 限制最小宽度（`--panel-min-width`）和最大宽度（`--panel-max-width`）

#### 2.4 TabBar 优化
- 标签页样式改为 Vercel 风格：更紧凑、更清晰的选中态
- 新建按钮改为 "+" 图标按钮
- 关闭按钮仅在 hover 时显示
- 分组折叠箭头使用 Vercel chevron 图标

### 阶段三：组件样式美化（组件层）

**目标**：所有组件统一为 Vercel 风格

#### 3.1 按钮系统
- **Primary**: 黑底白字（`--color-primary` + `--color-primary-foreground`），hover 加深
- **Secondary**: 灰底（`--color-secondary`），hover 加深
- **Ghost**: 透明底，hover 显示灰色背景
- **Destructive**: 红色（`--color-destructive`），用于删除操作
- 统一圆角 `var(--radius-sm)`，统一 padding `var(--space-2) var(--space-3)`
- 统一 transition `var(--transition-fast)`

#### 3.2 输入框/选择器
- 边框 `1px solid var(--color-border)`
- focus 时边框变为 `var(--color-primary)` + `box-shadow: 0 0 0 2px rgba(23,23,23,0.1)`
- 统一圆角 `var(--radius-sm)`
- 统一 padding `var(--space-2) var(--space-3)`
- 统一字体 `var(--text-sm)`

#### 3.3 模态对话框
- 移除所有 `var(--vscode-*)` 变量引用
- 统一使用白色背景 + `var(--shadow-lg)`
- 标题使用 `var(--text-lg)` + `font-weight: 600`
- 按钮使用统一的 Primary/Secondary 样式
- overlay 使用 `rgba(0, 0, 0, 0.5)` + `backdrop-filter: blur(4px)`

#### 3.4 代码编辑器
- 使用 `var(--font-mono)` 等宽字体
- 增加行号区域（左侧灰色背景）
- 编辑器区域增加微妙的内边框
- 错误/提示区域使用统一的 status 样式

#### 3.5 节点库
- 节点项改为更精致的卡片样式
- hover 时显示微妙的边框高亮（而非背景色变化）
- 拖拽时显示半透明效果

#### 3.6 属性面板
- 面板标题使用 `var(--text-sm)` + `font-weight: 500` + `color: var(--color-text-muted)`
- 输入组间距统一为 `var(--space-3)`
- 分隔线使用 `border-bottom: 1px solid var(--color-border)`
- 颜色选择器改为更精致的样式

#### 3.7 状态徽章
- ConsumedBadge：使用 pill 形状（更大圆角），颜色更柔和
- ConnectionStatus：使用更小的 pill 形状，半透明背景
- DiagramTypeBadge：使用 Vercel 风格的 tag 样式

#### 3.8 右键菜单
- 使用 Vercel 风格的 dropdown 样式
- 白色背景 + `var(--shadow-lg)` + 细边框
- 菜单项 hover 时灰色背景
- 危险操作（删除）使用红色文字

### 阶段四：交互增强（体验层）

**目标**：提升操作反馈和交互流畅度

#### 4.1 Toast 通知
- 复制代码成功时显示 toast 提示
- 类型切换成功时显示 toast
- 使用 Vercel 风格的 toast（底部居中，自动消失）

#### 4.2 面板过渡动画
- 面板折叠/展开使用 `width` transition（`var(--transition-normal)`）
- 属性面板内容切换使用 `opacity` + `transform` 微动画

#### 4.3 画布操作反馈
- 节点添加时微妙的 scale 动画
- 删除时 fade-out 动画

### 阶段五：暗色模式准备（扩展层）

**目标**：为暗色模式预留 CSS 变量覆盖能力

**具体变更**：
- 所有颜色通过 CSS 变量消费，暗色模式只需覆盖 `:root` 变量
- 在 `styles.css` 中预留 `@media (prefers-color-scheme: dark)` 或 `.dark` class 覆盖
- 本阶段不实现暗色模式，仅确保架构可扩展

## 评审记录

- 评审时间：待定
- 评审结论：待定
- 修订历史：无
