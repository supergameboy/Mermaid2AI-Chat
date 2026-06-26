# 分形设计总规划 — 多标签页（AI输出历史）

> **设计目标**: 支持内部多标签页，应对 AI 一次对话输出多张图、历史临时存储、插件关闭重开不丢图，并区分不同项目来源。

---

## 任务信息

| 项目 | 内容 |
|------|------|
| 项目名称 | mermaid反向编辑器 — 多标签页功能 |
| 设计目标 | 多标签页 + AI输出历史 + 项目隔离 + 持久化恢复 |
| 开始时间 | 2026-06-20 06:32:58 (Asia/Shanghai) |
| 设计方法 | fractal-designer v2.0 分形递归设计 |
| 当前代码状态 | 单视图架构（与内存记录冲突，已确认全新设计） |

---

## 用户需求确认（L0 输入）

### 核心使用场景（用户确认全选）

1. **AI一次对话输出多张图** — AI 在一次对话中连续调用 create_view 输出多张图，每张图自动开新标签页，不覆盖
2. **关闭重开不丢图** — 插件/编辑器关闭重新打开后，所有标签页及其画布内容能从持久化文件恢复
3. **用户手动管理标签页** — 用户可手动新建空白标签页、切换标签页、关闭标签页、重命名标签页
4. **历史临时存储与回溯** — 标签页列表显示创建时间/标题，支持按时间倒序浏览历史 AI 输出

### 存储边界（用户确认）

- **服务端 Store 持久化** — 服务端为唯一真相源，views.json 持久化所有视图；客户端通过 WebSocket 同步，符合现有架构和单一数据源原则

### 额外约束（用户补充）

- **区分不同项目来源（位置）** — 需要区分不同项目来源（位置）

---

## L0 决策记录表

| 序号 | 时间戳 | 决策点 | 方案A | 方案B | 方案C | 用户选择 | 选择理由 |
|------|--------|--------|-------|-------|-------|----------|----------|
| 1 | 06:32:58 | 设计定位 | 全新设计 | 找回实现 | 仅文档 | 全新设计 | 当前代码为单视图，从零设计 |
| 2 | 06:32:58 | 核心场景 | — | — | — | 全选 | 四大场景均为核心需求 |
| 3 | 06:32:58 | 存储边界 | 服务端 | 客户端 | 双层 | 服务端 | 单一数据源原则 |
| 4 | 06:45:00 | 总体方案 | 保守稳健 | 平衡优化 | 前沿创新 | 方案B | 视图元数据与画布数据分离、懒加载、会话分组 |
| 5 | 06:45:00 | 项目隔离 | 物理隔离 | 逻辑隔离 | 物理+逻辑 | 物理隔离 | 每个工作区独立 views.json，与现有架构一致 |
| 6 | 06:45:00 | AI会话分组 | 不分组 | 按会话分组 | 覆盖当前 | 按会话分组 | 同一 AI 对话会话内的 create_view 分到同一分组 |
| 7 | 06:45:00 | 手动管理 | — | — | — | 必需 | 标签页/历史手动管理（新建/关闭/重命名/排序） |

---

## L0 总体方案设计（三套差异化方案）

### 方案A：保守稳健型 — "工作区物理隔离 + 独立画布快照"

- **设计理念**: 每个工作区独立 views.json，每个视图保存完整画布状态快照，与现有单视图模型自然扩展
- **标签页模型**: 横向标签页列表（类似浏览器标签），AI 每次 create_view 新建标签页
- **视图隔离**: 每个视图独立保存 nodes/edges/direction/viewport/consumed/title 完整状态
- **项目隔离**: 按工作区根目录**物理隔离**（每个项目独立 `.mermaid-editor/views.json`）
- **持久化策略**: 防抖写入（500ms）+ 进程关闭时强制 flush
- **优势**:
  - 架构清晰，与现有单视图模型自然扩展
  - 视图切换无加载延迟（全部在内存）
  - 回滚简单，单视图退化为多视图的子集
  - 项目隔离彻底，无跨项目污染
- **劣势**:
  - 标签页数量多时占用内存（每个视图完整快照）
  - 无跨项目视图统一查看能力
  - AI 对话分组需额外 UI 设计
- **适用场景**: 单项目内视图数量适中（<50），强调切换流畅性
- **技术建议**: 在现有 EditorStore 基础上扩展 views 数组，每个 View 包含完整 CanvasState

### 方案B：平衡优化型 — "工作区隔离 + 视图引用 + 懒加载 + 会话分组"

- **设计理念**: 视图元数据与画布数据分离，活动视图加载到内存，非活动视图仅存元数据；AI 对话会话作为分组维度
- **标签页模型**: 横向标签页列表 + 标签页分组（按 AI 对话会话 sessionId 分组）
- **视图隔离**: 活动视图完整状态在内存，非活动视图持久化在磁盘，切换时按需加载
- **项目隔离**: 按工作区根目录**物理隔离** + 视图元数据记录来源项目路径（projectId）
- **持久化策略**: 活动视图变化防抖写入（500ms），非活动视图关闭时即时写入
- **优势**:
  - 内存占用低，支持大量历史视图（100+）
  - AI 对话分组清晰，历史回溯直观
  - 项目隔离 + 来源标记双重保障
- **劣势**:
  - 切换非活动视图有加载延迟（需读磁盘）
  - 实现复杂度中等（需管理内存/磁盘两层状态）
  - 并发写入需处理冲突
- **适用场景**: 视图数量较多，强调历史回溯和 AI 对话上下文
- **技术建议**: ViewMetadata（轻量）+ ViewContent（重量）分离存储，Store 仅持有 activeView 完整状态

### 方案C：前沿创新型 — "全局视图库 + 项目标签过滤 + 时间线回溯"

- **设计理念**: 全局视图库统一存储所有项目的视图，按项目标签过滤展示，时间线维度回溯历史
- **标签页模型**: 双栏布局 — 顶部项目标签页 + 左侧视图时间线 + 右侧画布
- **视图隔离**: 所有视图统一存储在全局视图库，通过 projectId 元数据过滤
- **项目隔离**: **逻辑隔离**（projectId 字段），非物理隔离；支持跨项目搜索
- **持久化策略**: 全局视图库 + 索引文件，支持跨项目搜索和标签
- **优势**:
  - 跨项目视图统一管理，适合多项目并行开发
  - 时间线回溯直观，支持全局搜索
  - 扩展性强，支持未来协作场景
- **劣势**:
  - 架构改动大，与现有工作区模型冲突
  - 实现复杂度高，需重构存储层
  - 单项目场景下过度设计
- **适用场景**: 多项目并行开发，强调全局视图管理和搜索
- **技术建议**: 全局视图库（用户目录下）+ 项目索引文件，Store 按当前项目过滤

---

## 设计决策点（L0 层级）

### 设计层面决策点

1. **视图生命周期模型** — 标签页何时创建、何时销毁？AI 每次 create_view 是否新建？
2. **项目隔离边界** — 物理隔离（独立文件）vs 逻辑隔离（字段标记）？
3. **活动视图切换语义** — 每个视图独立保存完整画布状态 vs 共享画布状态？
4. **历史回溯交互模式** — 横向标签页 vs 纵向时间线 vs 侧边栏树状？
5. **AI 对话分组** — 是否按 AI 对话会话分组？如何标记 sessionId？
6. **持久化触发时机** — 即时写入 vs 防抖写入 vs 关闭时写入？

### 技术层面决策点（服务于设计）

1. **Store 数据结构** — views 数组 + activeViewId vs Map<viewId, View>？
2. **WebSocket 协议扩展** — viewId 字段如何注入现有消息类型？
3. **MCP create_view 改造** — 新建视图 vs 覆盖当前视图的语义边界？
4. **TabBar UI 组件** — 复用现有组件 vs 新建独立组件？

---

## L1 模块划分（基于方案B + 物理隔离 + 会话分组 + 手动管理）

### 模块清单

| 模块 | 职责 | 核心交付物 |
|------|------|-----------|
| **模块A：数据模型与 Store** | View/ViewSummary 类型定义、EditorStore 扩展（views 数组、activeViewId、会话分组）、内存/磁盘两层状态管理 | types.ts 扩展、store.ts 重构 |
| **模块B：持久化与项目隔离** | views.json 文件格式、工作区根目录识别、防抖写入 + 关闭 flush、懒加载机制 | persistence.ts、workspace-resolver.ts |
| **模块C：WebSocket 协议扩展** | viewId 字段注入、多视图同步语义、reconnect_sync 扩展、视图操作消息 | ws-server.ts 协议扩展 |
| **模块D：MCP create_view 改造** | 新建视图语义（不再覆盖）、sessionId 传递、视图标题生成 | create-view.ts 改造 |
| **模块E：TabBar UI 与交互** | TabBar 组件、分组展开/折叠、手动管理交互、历史回溯时间线 | tab-bar.tsx、history-panel.tsx |

### 模块依赖关系

```
模块A（数据模型与 Store）
   ↓ 被依赖
模块B（持久化）← 依赖A的View类型
模块C（WebSocket）← 依赖A的Store接口
模块D（MCP create_view）← 依赖A的Store + C的广播
模块E（TabBar UI）← 依赖A的类型 + C的协议
```

### 执行顺序

模块A → 模块B → 模块C → 模块D → 模块E（顺序执行，每个模块完成后暂停审查）

---

## 设计总览

### L1 模块设计完成状态

| 模块 | 方案 | 核心决策 | 文档 |
|------|------|----------|------|
| 模块A：数据模型与Store | 方案B（分离+懒加载） | ViewSummary/ViewContent分离、服务端sessionId、UUID v4 | [模块A文档](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260620-多标签页/fractal-design-20260620-多标签页-模块A-数据模型与Store.md) |
| 模块B：持久化与项目隔离 | 方案B（原子+防抖） | 原子写入、500ms防抖、环境变量工作区、立即多工作区支持 | [模块B文档](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260620-多标签页/fractal-design-20260620-多标签页-模块B-持久化与项目隔离.md) |
| 模块C：WebSocket协议扩展 | 方案B（状态+事件混合） | views_update+active_view_update、移除create_view/subscribe、多工作区路由 | [模块C文档](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260620-多标签页/fractal-design-20260620-多标签页-模块C-WebSocket协议扩展.md) |
| 模块D：MCP工具改造 | 方案B（+list_views） | create_view新建视图、list_views新增、get_input大改(支持viewId)、AI输出+时间标题 | [模块D文档](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260620-多标签页/fractal-design-20260620-多标签页-模块D-MCP工具改造.md) |
| 模块E：TabBar UI与交互 | 方案B（分组+管理） | AI会话分组、历史默认折叠、关闭确认框、仅同组内拖拽 | [模块E文档](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/docs/design/fractal-design-20260620-多标签页/fractal-design-20260620-多标签页-模块E-TabBarUI与交互.md) |

### 核心架构决策汇总

1. **数据模型**：ViewSummary（轻量元数据，全内存）+ ViewContent（重量内容，仅活动视图在内存）
2. **持久化**：每个工作区独立 views.json，原子写入（临时文件+rename）+ 500ms防抖 + 关闭flush
3. **持久化责任**：Store 订阅回调自动触发 `schedulePersist`（防抖合并），操作方法不显式调用 persistence
4. **多工作区**：单服务端 + WorkspaceRegistry（Map<workspaceRoot, Store>），HTTP header / WS query 路由
5. **WebSocket协议**：状态同步（views_update）+ 事件通知（active_view_update），画布操作无需viewId
6. **广播责任**：WsServer 显式调用广播方法（不同操作需不同广播组合），WsClientConnection 不通过 Store 订阅自动广播
7. **MCP工具**：create_view新建视图（不覆盖）、list_views查询、get_input支持viewId读取历史
8. **workspaceRoot 校验**：严格校验，无 fallback（缺失时返回错误）
9. **TabBar UI**：横向标签页 + AI会话分组折叠 + 完整手动管理 + 关闭确认框
10. **sessionId**：服务端按MCP连接生成（WeakMap<McpServer, string>），AI无感
11. **viewId**：UUID v4，全局唯一
12. **subscribe 消息**：移除（现有 subscribe 为空操作，多视图架构下无意义）
13. **视图数量限制**：最大 100 个视图，超限提示用户关闭旧视图

### 数据流转主路径

```
AI创建视图:
  AI → create_view MCP工具 → store.createView
    → Store 订阅回调自动触发 persistence.schedulePersist（防抖）
    → wsServer.broadcastViewsUpdate + broadcastActiveViewUpdate（显式广播）
    → 客户端 TabBar新增标签页 + Canvas切换

用户切换标签页:
  用户点击TabBar → sendSwitchView → wsServer → store.switchView
    → persistence.updateViewContent保存旧视图 + loadViewContent加载新视图
    → Store 订阅回调自动触发 persistence.schedulePersist（防抖）
    → wsServer.broadcastViewsUpdate + broadcastActiveViewUpdate（显式广播）
    → 客户端 Canvas切换

用户编辑画布:
  用户拖拽节点 → sendCanvasEdit → wsServer → store.updateActiveCanvas
    → Store 订阅回调自动触发 persistence.schedulePersist（防抖）
    → wsServer.broadcastCanvasUpdate(broadcastExcept) + broadcastConsumedUpdate（显式广播）
    → 其他客户端 Canvas更新

插件关闭重开:
  服务端启动 → persistence.loadAll → store恢复views+activeView
    → 客户端连接 → reconnect_sync（views列表+活动视图内容）
    → 客户端 TabBar+Canvas恢复
```

### 待验证项

- [ ] 各模块间接口一致性（Store接口、WebSocket协议、MCP工具签名）
- [ ] 数据流转无断裂（AI创建→持久化→恢复→切换全链路）
- [ ] 多工作区隔离无串扰
- [ ] 与现有架构兼容性（Canvas组件无需改造）
- [ ] 无 fallback 掩盖缺陷
