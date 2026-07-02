# Sequence 重新设计 UI-UX 设计文档

## 文档信息

- **文档名称**: Sequence 重新设计 - UI-UX 设计文档
- **创建日期**: 2026-07-01
- **状态**: [未执行]
- **设计源**: 基于 B4 完整编辑功能闭环设计文档与 B4-L2 子功能细化文档汇总
- **所属项目**: mermaid 反向编辑器
- **设计原则来源**: [institution.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/institution.md) 核心原则 + [client-sync-standards.md](file:///c:/Users/super/Documents/trae_projects/mermaid反向编辑器/.trae/rules/client-sync-standards.md)

---

## 1. 用户交互设计原则

### 1.1 反向编辑器核心理念

mermaid 反向编辑器是 canvas↔code 双向编辑的 Mermaid 图表编辑器，与官方 mermaid（单向 code→SVG 渲染器）有本质区别。sequence 图重新设计的交互原则：

| 原则 | 说明 |
|------|------|
| 双向同步 | canvas 编辑 → 代码自动更新；代码编辑 → canvas 自动重渲染。所见即所得 |
| 单一数据源 | UI 编辑直接更新 CanvasState 单一字段，无中间状态、无双向同步分裂 |
| 位置上下文精准 | 新增元素时基于右键位置精准插入（在哪右键就在哪插入），不依赖工具栏全局插入 |
| 桌面级编辑器体验 | 右键上下文菜单 + 拖拽排序 + 键盘删除，符合主流桌面级图表编辑器习惯 |
| 反向编辑器正确架构 | 解析层保留原始文本（不 sanitize），渲染层 HTML 转义由 React JSX 自动处理 |
| 禁止 fallback 掩盖缺陷 | UI 不提供"估算值"或"默认值"掩盖主逻辑缺陷的兜底输入 |

### 1.2 与 Stage 7 架构的兼容性

sequence 重新设计保留 Stage 7 已修订架构：
- **Canvas 分发器**（canvas.tsx）：根据 diagramType 分发，sequenceDiagram → SequenceCanvas（专用 SVG）
- **服务层**（services/）：CodeConverter + CanvasEmitter 数据流不变
- **本地操作流**：内部 state → CanvasEmitter.emitCanvasChange → onCanvasChange

UI 改动仅在 SequenceCanvas 内部 + 5 件套编辑器组件层，不破坏 Stage 7 数据流。

### 1.3 交互场景总览

| 场景类别 | 触发方式 | 入口 |
|---------|---------|------|
| 选中元素 | 单击 | 画布元素 |
| 内联编辑 label | 双击 | participant/message/note/block/box |
| 属性面板编辑 | 单击选中 → 右侧栏 | 5 件套编辑器（sequence 唯一属性面板入口） |
| 新增元素 | 右键菜单 | 画布空白处 / 已有元素 |
| 拖拽排序 | 拖拽 | 5 类元素 |
| 删除元素 | Delete 键 / 右键菜单 | 选中后键盘 / 右键 |
| 图表设置 | 右键菜单 | 画布空白处 → 图表设置 |

---

## 2. 5 件套编辑器交互设计

5 件套编辑器（ParticipantEditor / MessageEditor / NoteEditor / BlockEditor / BoxEditor）是 sequence 画布的**唯一属性面板入口**（DEC-B4-04 移除通用 PropertyPanel 的 sequence 分支后明确）。

### 2.1 ParticipantEditor

**触发方式**：单击选中参与者节点 → 右侧栏显示 ParticipantEditor

**字段与控件**：

| 字段 | 控件类型 | 数据绑定 | 交互行为 |
|------|---------|---------|---------|
| sequenceActorType | 下拉（8 种） | `MermaidNodeData.sequenceActorType` | 切换类型后序列化输出对应关键字（actor/participant/boundary/collections/control/database/entity/queue） |
| label | 文本输入 | `MermaidNodeData.label` | 失焦后触发 onUpdate |
| alias | 文本输入 | `MermaidNodeData.alias`（独立字段，与 label 解耦） | 失焦后触发 onUpdate |
| wrap | checkbox | `MermaidNodeData.sequenceActorWrap`（participant 级别 wrap，与 Box.wrap 不同） | 切换后立即触发 onUpdate |
| box 归属 | 下拉（基于 boxes 列表） | 切换后更新对应 `SequenceBoxInfo.actorKeys` | 选择 boxId 触发 onUpdateBoxAssignment；选择 null 表示无 box 归属 |
| links | 结构化键值对编辑器（非 JSON textarea） | `MermaidNodeData.sequenceLinks` | 增删改键值对后触发 onUpdate |
| properties | 结构化键值对编辑器 | `MermaidNodeData.sequenceProperties` | 增删改键值对后触发 onUpdate |

**关键约束**：
- **移除 create/destroy**（P1-3 修复）：create/destroy 是消息修饰符（message modifier），仅在 MessageEditor 编辑
- 单一数据源：box 归属编辑时反向同步到 `SequenceBoxInfo.actorKeys`，不再更新已废弃的 `sequenceBoxName`

**单一数据源同步逻辑**：
```typescript
// ParticipantEditor 切换 box 归属时：
function handleUpdateBoxAssignment(boxId: string | null) {
  // 1. 从所有 box.actorKeys 中移除该 participant.id
  // 2. 若 boxId 不为 null，加入 boxId 对应的 box.actorKeys
  // 3. 不再更新 participant.sequenceBoxName（已废弃）
}
```

### 2.2 MessageEditor

**触发方式**：单击选中消息边 → 右侧栏显示 MessageEditor

**字段与控件**：

| 字段 | 控件类型 | 数据绑定 | 交互行为 |
|------|---------|---------|---------|
| source | 下拉 | `MermaidEdge.source` | 切换后触发 onUpdateSource |
| target | 下拉 | `MermaidEdge.target` | 切换后触发 onUpdateTarget |
| label | 文本输入 | `MermaidEdgeData.label` | 失焦后触发 onUpdate |
| messageType | 下拉（29 种） | `MermaidEdgeData.messageType` | 切换后序列化输出对应箭头语法 |
| activate | checkbox | `MermaidEdgeData.activate` | 与 deactivate 互斥：勾选 activate 自动取消 deactivate |
| deactivate | checkbox | `MermaidEdgeData.deactivate` | 与 activate 互斥 |
| create | checkbox | `MermaidEdgeData.create` | 与 destroy 互斥；表示此消息触发 target 参与者创建 |
| destroy | checkbox | `MermaidEdgeData.destroy` | 与 create 互斥；表示此消息触发 target 参与者销毁 |
| sequence | 只读展示 | `MermaidEdgeData.sequence` | 显示消息序号，不可编辑 |

**messageType 下拉分组**（29 种 = 26 非 central + 3 central-connection）：
- 基本箭头（8 种）：solid-arrow / dotted-arrow / solid-open / dotted-open / solid-cross / dotted-cross / solid-point / dotted-point
- 双向箭头（2 种）：bidirectional-solid / bidirectional-dotted
- 异步箭头（16 种）：solid-top / solid-bottom / stick-top / stick-bottom + dotted 变体 + reverse 变体
- **中心连接（3 种）**：central-connection / central-connection-reverse / central-connection-dual

**central-connection 交互关键约束**（P0-2/P0-3 修复决策）：
- 通过 messageType 下拉**直接区分**三种类型，**无额外 centralConnection 字段**
- 序列化时 ARROW_SYNTAX 直接映射：
  - `central-connection` → `A -->() B: msg`
  - `central-connection-reverse` → `A ()<-- B: msg`
  - `central-connection-dual` → `A ()<-->() B: msg`
- 无需子菜单或额外配置项

**create/destroy 交互**（DEC-B4-02 数据源迁移）：
- create/destroy 是消息修饰符 prefix（`create `/`destroy `）
- 仅在 MessageEditor 编辑，**不在 ParticipantEditor**（P1-3 修复）
- 单一数据源 = `edge.data.create` / `edge.data.destroy`

**互斥约束**：
- activate + deactivate 不能同时为 true（勾选 activate 自动取消 deactivate，反之亦然）
- create + destroy 不能同时为 true（语义互斥）

### 2.3 NoteEditor

**触发方式**：单击选中 Note → 右侧栏显示 NoteEditor

**字段与控件**：

| 字段 | 控件类型 | 数据绑定 | 交互行为 |
|------|---------|---------|---------|
| participantIds | 多选下拉 | `SequenceNoteInfo.participantIds` | 支持多选（Note over A,B）；选择后序列化为 `Note over A,B` |
| position | 下拉 | `SequenceNoteInfo.position` | left / right / over 三选一 |
| label | textarea | `SequenceNoteInfo.label` | 失焦后触发 onUpdate |
| messageIndex | 下拉 | `SequenceNoteInfo.messageIndex` | 选择附着到第几条消息后（可调） |

**关键约束**：
- **删除冗余 noteIndex prop**（C1 P3 修复）
- participantIds 多选支持 `Note over A,B,C` 跨参与者场景
- 单参与者时 participantIds 长度为 1（统一存储，无 participantId 单值字段，P2-2 修复）

### 2.4 BlockEditor

**触发方式**：单击选中 Block → 右侧栏显示 BlockEditor

**字段与控件**：

| 字段 | 控件类型 | 数据绑定 | 交互行为 |
|------|---------|---------|---------|
| type | 下拉（8 种） | `SequenceBlockInfo.type` | alt/opt/loop/par/par-over/critical/break/rect（移除 autonumber） |
| label | 文本输入 | `SequenceBlockInfo.label` | rect 类型时隐藏，改用 color |
| color | color picker | `SequenceBlockInfo.color` | 仅 rect 类型显示；输出 rgb 格式（如 `rgb(255,0,0)`） |
| startMessage | 下拉 | `SequenceBlockInfo.startMessage` | 选择起始消息索引 |
| endMessage | 下拉 | `SequenceBlockInfo.endMessage` | 选择结束消息索引（校验 > startMessage） |
| midBranches | 子分支列表编辑器 | `SequenceBlockInfo.midBranches` | 增删改中间分支 |

**midBranches 子分支编辑**：
- 每个分支字段：type（根据父块类型限定：alt→else, par/par-over→and, critical→option）/ label / startMessage / endMessage
- 增删改后立即触发 onUpdate

**关键约束**：
- **删除冗余 blockIndex prop**（C1 P3 修复）
- **移除 autonumber 类型**（autonumber 是 metadata 级开关，不是块类型）
- rect 颜色独立 `color` 字段，不再复用 `label`（语义清晰）

### 2.5 BoxEditor

**触发方式**：单击选中 Box → 右侧栏显示 BoxEditor

**字段与控件**：

| 字段 | 控件类型 | 数据绑定 | 交互行为 |
|------|---------|---------|---------|
| name | 文本输入 | `SequenceBoxInfo.name` | 失焦后触发 onUpdate |
| color | color picker | `SequenceBoxInfo.color` | 统一 rgba 格式输出（如 `rgba(255,0,0,0.2)`） |
| actorKeys | 多选下拉 | `SequenceBoxInfo.actorKeys` | 单一数据源：勾选后反向同步到 participant 节点 |
| wrap | checkbox | `SequenceBoxInfo.wrap` | 切换后立即触发 onUpdate |

**关键约束**：
- **删除冗余 boxIndex prop**（C1 P3 修复）
- actorKeys 多选是 Box 归属的**单一数据源**（DEC-B4-02 修复 A2 P0 缺陷）
- 反向同步逻辑：
  ```typescript
  // BoxEditor 修改 actorKeys 时：
  function handleUpdateBoxActorKeys(boxId: string, newActorKeys: string[]) {
    onUpdate({ actorKeys: newActorKeys });
    // participant.sequenceBoxName 已废弃，无需同步
  }
  ```

---

## 3. 右键上下文菜单设计

### 3.1 设计目标

提供 5 类元素的新增入口（DEC-B4-01），位置上下文精准（在哪右键就在哪插入），不占工具栏空间，符合桌面级编辑器习惯。

### 3.2 菜单结构

#### 画布空白处右键

```
├── 新增参与者 ▶ [participant | actor | boundary | collections | control | database | entity | queue]
├── 新增消息
├── 新增注释
├── 新增块 ▶ [alt | opt | loop | par | par-over | critical | break | rect]
├── 新增 Box
└── 图表设置 ▶ [autonumber 开关 | accTitle | accDescr]
```

#### 已有元素右键

```
├── 在此之后插入 ▶ [消息 | 注释 | 块 ▶ | ...]
├── 复制（占位，B4 不实现）
├── 粘贴（占位，B4 不实现）
└── 删除
```

### 3.3 ContextMenuItem 接口

```typescript
interface ContextMenuItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  submenu?: ContextMenuItem[];
  onClick?: () => void;
  disabled?: boolean;
  separator?: boolean;
}
```

### 3.4 菜单位置与上下文精准度

| 触发场景 | 菜单位置 | 上下文精准度 |
|---------|---------|-------------|
| 画布空白处右键 | 屏幕坐标 `{ x: event.clientX, y: event.clientY }` | 在画布末尾追加新元素 |
| 右键 participant | 同上 | 在该参与者之后插入新元素 |
| 右键 message | 同上 | 在该消息索引后插入新消息/Note/块 |
| 右键 note | 同上 | 在该 Note 后插入新 Note |
| 右键 block | 同上 | 在该块后插入新块 |
| 右键 box | 同上 | 在该 Box 后插入新 Box |

### 3.5 新增处理函数签名

```typescript
function handleAddParticipantWithType(actorType: SequenceParticipantType, boxId?: string): void;
function handleAddMessage(afterIndex?: number): void;
function handleAddNote(afterIndex?: number): void;
function handleAddBlock(type: SequenceBlockType, startMessage: number, endMessage: number): void;
function handleAddBox(): void;
function handleOpenChartSettings(): void;
function handleContextMenu(event: React.MouseEvent, target?: {
  type: 'participant' | 'message' | 'note' | 'block' | 'box';
  id: string | number;
}): void;
```

### 3.6 默认值约定

| 新增元素 | 默认值 |
|---------|--------|
| participant | label=`${actorType}_${n+1}`，sequenceActorType=选择的类型，无 box 归属 |
| message | from=第一个参与者，to=第二个参与者，messageType='solid-arrow'，label='New Message' |
| note | position='over'，participantIds=[第一个参与者]，label='New Note'，messageIndex=当前右键位置对应的消息索引 |
| block | type=选择的类型，label='New Block'，startMessage=当前消息索引，endMessage=末尾消息索引 |
| box | name='NewBox'，color='transparent'，actorKeys=[] |

---

## 4. 拖拽排序交互设计

### 4.1 设计目标

为 5 类元素提供完整拖拽排序能力（DEC-B4-03 方案C），实时反馈落点，拖拽完成后批量重排 + 副作用处理。

### 4.2 拖拽手柄与方向

| 元素 | 拖拽手柄 | 拖拽方向 | 落点计算依据 |
|------|---------|---------|-------------|
| participant | participant-row 整体（光标变为 `ew-resize`） | 横向 | `layout.participantLayouts[i].bounds.x` 范围 |
| message | message-row 整体（光标变为 `ns-resize`） | 纵向 | `layout.messageLayouts[i].bounds.y` 范围 |
| note | note-row 整体（光标变为 `ns-resize`） | 纵向 | `layout.noteLayouts[i].bounds.y` 范围 |
| block 上边缘 | block-frame 上边缘（光标变为 `ns-resize`） | 纵向 | `layout.messageLayouts[i].bounds.y` 范围（基于消息索引） |
| block 下边缘 | block-frame 下边缘（光标变为 `ns-resize`） | 纵向 | 同上 |
| participant 进/出 box | participant-row 整体（拖到 box-frame 上） | 任意 | `layout.boxLayouts[i].bounds` 范围 |

### 4.3 视觉反馈

| 阶段 | 视觉反馈 |
|------|---------|
| 拖拽开始 | 被拖元素半透明（opacity: 0.5） |
| 拖拽移动 | 实时显示拖拽指示线（dashed line）在落点位置 |
| 拖拽结束 | 重排完成后元素立即重排，无动画延迟 |
| 取消拖拽（ESC 键） | 元素回到原位置，无副作用 |

### 4.4 副作用提示

| 拖拽操作 | 副作用提示 |
|---------|-----------|
| 拖拽消息 | 提示"将同步重排 notes.messageIndex 和 blocks.start-endMessage" |
| 拖拽参与者 | 提示"将同步重排 box.actorKeys 顺序" |
| 拖拽 block 边缘 | 提示"将校验嵌套边界（父块不能超出子块）" |
| 拖拽 participant 进 box | 提示"将更新 box.actorKeys 单一数据源" |
| 拖拽 participant 出 box | 提示"将从 box.actorKeys 移除" |

### 4.5 DragType 与 DragState

```typescript
type DragType = 'participant-reorder' | 'message-reorder' | 'note-reorder'
              | 'block-resize-top' | 'block-resize-bottom'
              | 'participant-to-box';

interface DragState {
  type: DragType;
  dragId: string | number;
  startPos: { x: number; y: number };
  currentPos: { x: number; y: number };
  dropIndex: number | null;
}
```

### 4.6 重排副作用处理

- **消息重排**：同步 notes.messageIndex / blocks.startMessage / blocks.endMessage / midBranches 起止位置（夹紧到父块范围内）
- **参与者重排**：同步 box.actorKeys 顺序
- **block 范围调整**：校验嵌套边界（父块不能超出子块）

### 4.7 拖拽管理器接口

```typescript
interface DragManager {
  startDrag(type: DragType, id: string | number, pos: { x: number; y: number }): void;
  updateDrag(pos: { x: number; y: number }): void;  // requestAnimationFrame 节流
  endDrag(): void;
  cancelDrag(): void;
  getDragState(): DragState | null;
}
```

---

## 5. 删除副作用处理

### 5.1 设计目标

删除元素时统一处理关联清理逻辑（DEC-B4-03 修复 B3 删除副作用未处理 P1 问题），保证 CanvasState 完整性、无悬挂引用。

### 5.2 删除触发方式

- 选中元素 + **Delete 键**
- 右键元素 → **删除**菜单项

### 5.3 各类元素的删除副作用

#### 5.3.1 删除参与者（deleteParticipant）

| 步骤 | 处理逻辑 |
|------|---------|
| 1 | 删除参与者节点 `nodes.filter(n => n.id !== id)` |
| 2 | 删除相关消息（source 或 target 等于 id） |
| 3 | 重排剩余 message.sequence（连续编号） |
| 4 | 删除相关 Note（participantIds 含 id） |
| 5 | 清理 box.actorKeys（filter 移除 id） |
| 6 | 同步 notes.messageIndex / blocks.startMessage / endMessage（指向被删消息的调整为指向下一消息，过滤孤儿 notes/blocks） |

#### 5.3.2 删除消息（deleteMessage）

| 步骤 | 处理逻辑 |
|------|---------|
| 1 | 删除消息 `edges.filter(e => e.id !== id)` |
| 2 | 重排剩余 message.sequence（连续编号） |
| 3 | 同步 notes.messageIndex（指向被删消息的标记为 -1，外层 filter 清理孤儿 Note） |
| 4 | 同步 blocks.startMessage / endMessage / midBranches 起止位置（仅删孤儿块，保留合法空块如 `alt A\nend`，P3-NEW-4 修复） |

#### 5.3.3 删除块（deleteBlock）

| 步骤 | 处理逻辑 |
|------|---------|
| 1 | 校验嵌套：若含子块，连同子块一起删除（子块是块结构，非消息） |
| 2 | 删除块结构（**保留块内消息**——Mermaid 语义中 alt/loop 等块是消息的逻辑分组，删除块等于解散分组） |
| 3 | notes.messageIndex 与 blocks.startMessage/endMessage 不需调整（块删除不影响消息索引） |

**语义明确化**（P3 修复）：仅删除块结构保留块内消息。若用户期望删除块内消息，应先删除消息再删除块。

#### 5.3.4 删除 Box（deleteBox）

| 步骤 | 处理逻辑 |
|------|---------|
| 1 | 删除 Box |
| 2 | 参与者自动"解绑"（box.actorKeys 单一数据源，无需额外处理） |

### 5.4 索引调整规则（adjustIndexAfterDeletion）

| 原始索引 | 被删索引 | 调整结果 |
|---------|---------|---------|
| < 被删索引 | 任意 | 不变 |
| > 被删索引 | 任意 | 减 1 |
| = 被删索引（isEnd=false，即 startMessage） | = 被删索引 | 标记为 -1，外层 filter 清理孤儿块 |
| = 被删索引（isEnd=true，即 endMessage） | = 被删索引 | 保持 adjustment 不变，变为不含该消息的排他终点 |

---

## 6. central-connection 编辑交互

### 6.1 设计原则

central-connection 三种类型通过 messageType 下拉**直接区分**，无额外 centralConnection 字段（P0-2/P0-3 修复决策）。

### 6.2 MessageEditor 中的 central-connection 编辑

| 操作 | 交互行为 | 序列化输出 |
|------|---------|-----------|
| 选择 messageType='central-connection' | messageType 下拉直接选择 | `A -->() B: msg` |
| 选择 messageType='central-connection-reverse' | messageType 下拉直接选择 | `A ()<-- B: msg` |
| 选择 messageType='central-connection-dual' | messageType 下拉直接选择 | `A ()<-->() B: msg` |

### 6.3 不提供的交互

- **不提供** centralConnection 子字段或额外配置项（消除跨模块类型断裂风险）
- **不提供** "任意箭头 + ()"组合（jison 规则匹配时 signaltype 信息丢失，固定基线箭头 `-->`）

### 6.4 渲染层派生

CentralConnectionRender.type 由 messageType 在渲染时派生：

```typescript
const CENTRAL_CONNECTION_TYPE_MAP: Partial<Record<SequenceArrowType, 'forward' | 'reverse' | 'dual'>> = {
  'central-connection': 'forward',
  'central-connection-reverse': 'reverse',
  'central-connection-dual': 'dual',
};
```

### 6.5 自环边界场景

`A -->() A`（central-connection 自环）的交互预期：
- 解析/序列化/bounds 三层 round-trip 等价
- 渲染时圆形节点（r=5）与 actor A 中心点重叠（视觉边界场景，对齐官方 sequenceRenderer.ts:309-372 drawCircle 在 toCenter 位置的行为）
- 不抛错（视觉边界场景可接受）

---

## 7. create/destroy 编辑交互

### 7.1 设计原则

create/destroy 是消息的**修饰符 prefix**（`create `/`destroy `），仅在 MessageEditor 编辑（P1-3 修复，单一数据源 = `edge.data.create` / `edge.data.destroy`）。

### 7.2 MessageEditor 中的 create/destroy 编辑

| 操作 | 交互行为 | 序列化输出 |
|------|---------|-----------|
| 勾选 create | checkbox 切换为 true（与 destroy 互斥） | `create A->>B: msg` |
| 勾选 destroy | checkbox 切换为 true（与 create 互斥） | `destroy A->>B: msg` |
| 都不勾选 | create=false, destroy=false | `A->>B: msg`（无 prefix） |

### 7.3 不提供的交互

- **不在 ParticipantEditor 提供** create/destroy 编辑（P1-3 修复：会造成与 MessageEditor 的数据源分裂）
- **不提供** 独立语句 `create participant X` 输出（B4 决策2 数据源迁移：统一为消息修饰符 prefix 形式，消除 sequence-serializer 的独立输出避免双重输出）

### 7.4 语法规范化策略

Mermaid sequence 语法支持两种 create/destroy 形式：
1. 独立语句 `create participant B`（在消息前声明参与者创建）
2. 消息修饰符 `create A->>B: msg`（消息触发参与者创建）

两者在 jison 解析后语义等价（actor B 标记为 created）。本项目采用**消息修饰符形式作为单一规范化输出**（B2 message-serializer prefix 形式），消除 sequence-serializer 的独立输出，避免双重输出。round-trip 验证基于**语义等价**（解析后 CanvasState 结构等价），不要求字符串等价。

---

## 8. 通用 PropertyPanel 移除

### 8.1 设计目标

移除通用 PropertyPanel 中的 sequence 分支死代码（DEC-B4-04），明确 SequenceCanvas 的 5 件套编辑器为 sequence 唯一属性面板入口，消除架构冗余、单一数据源、单一职责。

### 8.2 移除内容

| 移除项 | 位置 | 原因 |
|--------|------|------|
| `SEQUENCE_MESSAGE_TYPE_OPTIONS` 常量 | `property-panel.tsx` | 死代码，仅 10 种箭头选项（5 件套已有 29 种） |
| `NodePropertyEditor` 中的 sequenceDiagram 分支 | `property-panel.tsx` | 旁路 SequenceCanvas，双套属性面板并存 |
| `EdgePropertyEditor` 中的 sequenceDiagram 分支 | `property-panel.tsx` | 同上 |
| 相关 import | `property-panel.tsx` | 死代码 |

### 8.3 保留内容

- `sequenceDiagram` 仍出现在 `diagramType` 联合类型中
- 但 PropertyPanel **不再为 sequenceDiagram 渲染任何编辑器**
- sequence 的属性编辑完全由 SequenceCanvas 的 5 件套负责

### 8.4 单一职责落实

| 画布 | 属性面板入口 |
|------|-------------|
| GraphCanvas（React Flow） | 通用 PropertyPanel |
| SequenceCanvas（专用 SVG） | 5 件套编辑器（ParticipantEditor / MessageEditor / NoteEditor / BlockEditor / BoxEditor） |
| GanttCanvas | GanttCanvas 专用调度 |
| 其他画布 | 通用 PropertyPanel / SpecializedShell |

### 8.5 handleAddParticipant 修复

```typescript
// 修复前（有 bug）：基于 shape 'rounded' 判断 isActor
function handleAddParticipant(shape: string) {
  const isActor = shape === 'rounded';  // seq-actor 的 shape 不是 'rounded'，bug
  // ...
}

// 修复后：基于 sequenceActorType 8 种类型直接构造
function handleAddParticipant(actorType: SequenceParticipantType) {
  const newNode: MermaidNode = {
    id: generateId(),
    type: 'sequenceParticipant',
    position: { x: 0, y: 0 },
    data: {
      label: `${actorType}_${nodes.length + 1}`,
      sequenceActorType: actorType,
      // 不再设置 participantType（已废弃）
      // 不再设置 sequenceBoxName（已废弃）
    },
  };
}
```

---

## 9. 评审记录

### v1 评审（2026-07-01）

**评审结论**：✅ 通过

**评审检查点**：
- [x] 反向编辑器核心理念明确（canvas↔code 双向同步、单一数据源）
- [x] 5 件套编辑器交互设计完整（字段/控件/交互行为/单一数据源同步逻辑）
- [x] ParticipantEditor 移除 create/destroy（P1-3 修复，消息修饰符仅属于 MessageEditor）
- [x] MessageEditor central-connection 通过 messageType 下拉直接区分（P0-2/P0-3 修复，无额外字段）
- [x] MessageEditor create/destroy 作为消息修饰符 prefix 编辑（DEC-B4-02 数据源迁移）
- [x] 右键上下文菜单结构完整（5 类元素新增入口 + 图表设置）
- [x] 拖拽排序交互设计完整（手柄/方向/视觉反馈/副作用提示）
- [x] 删除副作用处理覆盖 5 类元素（含嵌套子块校验、孤儿过滤）
- [x] central-connection 自环边界场景预期行为明确（不抛错，视觉边界场景可接受）
- [x] 通用 PropertyPanel sequence 分支移除（DEC-B4-04 单一职责）
- [x] handleAddParticipant shape 映射 bug 修复（统一基于 sequenceActorType）
- [x] 无 fallback 掩盖缺陷（central-connection 不使用 centralConnection 字段兜底）
- [x] 无过渡期代码（participantType/sequenceBoxName/createdActors/destroyedActors 直接废弃）

**修订历史**：
- v1（2026-07-01）：基于 B4 完整编辑功能闭环设计文档与 B4-L2 子功能细化文档汇总生成，交互设计与各模块设计一致
