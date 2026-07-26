# B3 画布渲染重设计闭环 模块设计文档

## 状态
[已执行] — B3.1-B3.4 全部实现（B3-L2 v11 验证通过：348 tests → 448 editor tests 通过，typecheck 通过）

## 背景

B3 是 sequence 重新设计的第三个 L1 模块（功能闭环），聚焦"画布渲染重设计"——实现官方 bounds 动态包围盒算法，替换当前固定布局，保留 SVG 渲染（非 D3），保留 Stage 7 架构。

依赖：
- B1（标准形式识别）：mapAstToCanvasState 提供完整 CanvasState
- B2（双模型协同）：mapCanvasStateToAst 提供 AST 重建，为 bounds 算法提供输入

### 官方 bounds 算法分析（已完成）

#### 核心数据结构

**bounds 对象**维护两个关键状态：
1. `bounds.data`: `{startx, stopx, starty, stopy}` 全局边界框
2. `bounds.verticalPos`: 当前垂直推进位置（单调递增光标）

**bounds.models** 注册表：actors/loops/messages/notes/boxes 数组

#### 核心方法清单

| 方法 | 职责 |
|------|------|
| `init()` | 重置 sequenceItems/activations/models/data/verticalPos |
| `updateVal(obj, key, val, fun)` | 值合并原语（undefined 直接赋值，否则 fun(val, old)） |
| `updateBounds(startx, starty, stopx, stopy)` | 级联更新所有 sequenceItems（嵌套缩进 n*boxMargin） |
| `insert(startx, starty, stopx, stopy)` | 规范化坐标 + 更新 data + 调用 updateBounds |
| `newActivation(message, diagram, actors)` | 创建激活，push 到 activations |
| `endActivation(message)` | 弹出最近 activation |
| `createLoop(title, fill)` | 创建 loopModel（starty=verticalPos） |
| `newLoop(title, fill)` | push createLoop 到 sequenceItems |
| `endLoop()` | pop sequenceItems 顶部 |
| `addSectionToLoop(message)` | 给栈顶 loop 增加 section |
| `bumpVerticalPos(bump)` | verticalPos += bump，更新 data.stopy |
| `getBounds()` | 返回 {bounds: data, models} |

#### 布局常量（官方默认值）

| 常量 | 默认值 | 说明 |
|------|--------|------|
| activationWidth | 10 | 激活矩形宽度 |
| diagramMarginX | 50 | 图表左右边距 |
| diagramMarginY | 10 | 图表上下边距 |
| actorMargin | 50 | actor 之间间距 |
| width | 150 | actor 默认宽度 |
| height | 65 | actor 默认高度 |
| boxMargin | 10 | 循环 box 外边距（嵌套缩进系数） |
| boxTextMargin | 5 | 循环 box 文本边距 |
| noteMargin | 10 | note 边距 |
| messageMargin | 35 | 消息间距 |
| mirrorActors | true | 是否镜像底部 actor |
| wrap | false | 自动换行 |
| labelBoxWidth | 50 | 循环 label box 宽度 |
| labelBoxHeight | 20 | 循环 label box 高度 |

#### central-connection 渲染常量

| 常量 | 值 | 说明 |
|------|-----|------|
| CENTRAL_CONNECTION_CIRCLE_OFFSET | 16.5 | 中心连接圆位置偏移 |
| CENTRAL_CONNECTION_BASE_OFFSET | 4 | 中心连接基础偏移 |
| CENTRAL_CONNECTION_BIDIRECTIONAL_OFFSET | 6 | 双向中心连接额外偏移 |

#### 渲染顺序（z-order，从底到顶）

defs < boxes（lower） < rect 背景 < 顶部 actors/生命线 < 消息 < notes < activations < loops < 底部 actors < popup < title

### 当前实现分析（已完成）

#### 当前架构（Stage 7，保留）

```
syncCanvas → SequenceCanvas → useEffect → setNodes/setEdges/setMetadata
  → useMemo 派生数据 → SVG 固定布局 7 层渲染
本地操作 → notifyUpdate → canvasEmitter.emitCanvasChange → onCanvasChange
```

#### 当前固定布局常量

| 常量 | 值 | 用途 |
|------|-----|------|
| PARTICIPANT_WIDTH | 140 | 参与者框宽度 |
| PARTICIPANT_SPACING | 200 | 参与者中心间距 |
| MESSAGE_ROW_HEIGHT | 50 | 消息行高 |
| PARTICIPANT_TOP_Y | 40 | 参与者框顶部 Y |
| PARTICIPANT_HEIGHT | 48 | 参与者框高度 |
| ACTIVATION_BAR_WIDTH | 10 | 激活条宽度 |
| NOTE_WIDTH | 100 | Note 框宽度 |
| NOTE_HEIGHT | 36 | Note 框高度 |

#### 当前 7 层渲染

1. BoxFrame（虚线矩形 + 标签）
2. BlockFrame（9 种块类型颜色）
3. Lifeline（虚线）
4. ActivationBar（computeActivationRanges）
5. MessageRow（5 种箭头 marker）
6. NoteRow（黄色矩形 + 折角）
7. ParticipantRow（圆角矩形 + 图标）

#### 当前实现的差距

| 维度 | 当前（固定布局） | 官方（动态 bounds） | 差距性质 |
|------|-----------------|-------------------|---------|
| 参与者宽度 | 固定 140px | actorRect 动态（文本测量） | P1 渲染缺陷 |
| 参与者间距 | 固定 200px | stackedSize 动态 | P1 渲染缺陷 |
| 消息行高 | 固定 50px | updateVal 动态（note/block 嵌套） | P1 渲染缺陷 |
| 画布尺寸 | 固定公式 | configureSvgSize 自适应 | P1 渲染缺陷 |
| Block 边界 | 覆盖所有参与者 | 按实际涉及参与者 | P2 渲染偏差 |
| Note over 跨参与者 | 未传 overParticipantX（bug） | 支持跨参与者 | P2 bug |
| central-connection | 退化为默认 filled arrow | 圆形节点 + 偏移 | P1 渲染缺陷 |
| 箭头 marker | 仅 5 种 | 29 种 LINETYPE_TO_ARROW_TYPE | P1 渲染缺陷 |
| 消息 sequence 重排 | 删除后未重排 | 维护 sequenceIndex | P2 bug（B4 处理） |

## L1 设计分析

### 核心设计目标

1. **实现官方 bounds 动态算法** — 移植 SequenceBounds 类，替换固定布局
2. **保留 Stage 7 架构** — CodeConverter + CanvasEmitter + useSyncedMermaidCode 不变
3. **保留 SVG 渲染** — 不引入 D3，使用 React JSX + SVG
4. **保留 7 层渲染结构** — 坐标从固定改为 bounds 驱动
5. **补全 central-connection 渲染** — 圆形节点 + 偏移常量
6. **补全箭头 marker** — 29 种 LINETYPE_TO_ARROW_TYPE 完整渲染
7. **自适应画布尺寸** — configureSvgSize 等价实现

### 设计决策点与用户决策记录

#### 决策1：bounds 算法实现方式

| 方案 | 摘要 | 优劣 |
|------|------|------|
| **方案A：完整移植 SequenceBounds（用户选择 ✓）** | 移植官方 bounds 对象为 TypeScript 类，保留所有方法 | 完全对齐官方标准形式渲染 |
| 方案B：简化版 bounds | 仅 insert/bumpVerticalPos/getBounds | 无法处理嵌套循环缩进，属于 fallback |
| 方案C：保持固定布局 | 不实现 bounds | 违反 L0 决策2，长名称溢出 |

**用户选择**：方案A（05:36）—— 完整移植 SequenceBounds
**选择理由**：完全对齐官方标准形式渲染，避免简化版 fallback 掩盖嵌套循环缩进的缺失

#### 决策2：渲染层架构

| 方案 | 摘要 | 优劣 |
|------|------|------|
| **方案A：保留 7 层 + bounds 驱动（用户选择 ✓）** | 保留 7 层组件，坐标从固定改为 bounds 驱动 | 保留 Stage 7 架构，渐进式改造 |
| 方案B：重写为单层渲染 | 按官方 z-order 单层绘制 | 破坏现有结构和交互，工作量巨大 |
| 方案C：引入 D3 渲染 | D3 操作 SVG DOM | 与 React 声明式冲突，破坏 Stage 7 |

**用户选择**：方案A（05:36）—— 保留 7 层 + bounds 驱动
**选择理由**：保留 Stage 7 架构兼容性，渐进式改造降低风险，保留现有交互逻辑

#### 决策3：文本测量方式

| 方案 | 摘要 | 优劣 |
|------|------|------|
| **方案A：Canvas measureText（用户选择 ✓）** | canvas.getContext('2d').measureText() | 纯 JS 无 DOM 依赖，测量精确 |
| 方案B：SVG getBBox | 临时 SVG 元素 + getBBox | 最精确但依赖 DOM，SSR 不友好 |
| 方案C：固定字符宽度估算 | 字符数 * 固定宽度 | 不精确，属于 fallback |

**用户选择**：方案A（05:36）—— Canvas measureText
**选择理由**：纯 JS 方案无 DOM 依赖，测量精确，避免估算 fallback

#### 决策4：central-connection 渲染

| 方案 | 摘要 | 优劣 |
|------|------|------|
| **方案A：圆形节点 + 偏移常量（用户选择 ✓）** | 对齐官方圆形节点 + CENTRAL_CONNECTION_CIRCLE_OFFSET | 完全对齐官方标准形式 |
| 方案B：退化为普通消息 | 无圆形节点 | 丢失语义，属于 fallback |
| 方案C：不渲染 | 跳过 central-connection | 功能缺失 |

**用户选择**：方案A（05:36）—— 圆形节点 + 偏移常量
**选择理由**：完全对齐官方标准形式渲染，三种类型差异化（forward/reverse/dual）

## 用户交互设计

### B3 模块的用户交互特性

B3 是渲染层模块，**用户交互通过视觉反馈体现**：
- **输入侧**：用户编辑画布 → CanvasState 变更 → B3 重新计算 bounds → 渲染更新
- **输出侧**：用户看到自适应尺寸的 SVG（参与者宽度随名称长度变化，消息行高随内容变化）

### 交互场景（视觉反馈）

| 场景 | 用户操作 | B3 响应 | 预期视觉效果 |
|------|---------|---------|------------|
| 长名称参与者 | 输入长名称参与者 | measureTextWidth 测量 → actor 宽度增大 | 参与者框宽度自适应，不溢出 |
| 嵌套循环 | 创建嵌套 alt/loop | SequenceBounds.updateBounds 缩进 | 嵌套循环按 n*boxMargin 缩进 |
| central-connection | 创建 central-connection 消息 | 圆形节点渲染 | 消息线中点显示圆形节点 |
| 自适应尺寸 | 增减参与者/消息 | configureSvgSize 等价 | 画布尺寸随内容自适应 |
| Note over 跨参与者 | 创建 Note over A,B | bounds 计算 note 范围 | Note 横跨多个参与者 |

## L2 子功能划分

### B3 L2 划分方案

B3 是最复杂的模块，建议划分为 L2 子功能分阶段实现。

#### 方案A（推荐：按依赖链顺序划分）

| L2 子功能 | 内容 | 依赖 |
|----------|------|------|
| B3.1 | SequenceBounds 类移植 + sequence-constants + sequence-bounds.test | B2 mapCanvasStateToAst |
| B3.2 | text-measure + calculateLayout 入口 + LayoutResult + sequence-layout.test | B3.1 |
| B3.3 | 7 层组件改造（坐标从固定改为 layout prop） | B3.2 |
| B3.4 | central-connection 渲染 + 箭头 marker 补全（29 种） | B3.3 |

**特点**：按依赖链顺序，每个 L2 可独立验证

#### 方案B（按渲染层级划分）

| L2 子功能 | 内容 |
|----------|------|
| B3.1 | SequenceBounds + 文本测量 + calculateLayout（基础层） |
| B3.2 | ParticipantRow + Lifeline + ActivationBar 改造（参与者层） |
| B3.3 | MessageRow + NoteRow + BlockFrame + BoxFrame 改造（内容层） |
| B3.4 | central-connection + 箭头 marker 补全（增强层） |

**特点**：按渲染层级，但 B3.1 仍是基础

#### 方案C（不划分 L2，一次性实现）

- B3 作为整体实现，不分 L2
- **特点**：简单但风险高，难以分阶段验证

## 评审记录

### v1 评审（2026-07-01 05:36）

**评审结论**：✅ 通过（L1 层级）

**评审检查点**：
- [x] 文件清单已明确（8 个新增文件 + 8 个修改文件 + 1 个废弃文件）
- [x] 模块边界无违反（B3 仅修改 editor 包）
- [x] 调用路径已画出（bounds 驱动渲染数据流 + 不变的本地操作流）
- [x] 接口签名已定义（SequenceBounds 类 + calculateLayout + measureTextWidth）
- [x] 无架构缺陷（保留 Stage 7 架构，bounds 仅计算坐标不操作 DOM）
- [x] 不引入 fallback（决策1 完整移植 bounds，决策3 Canvas measureText 精确测量，决策4 central-connection 完整渲染）
- [x] 不破坏 Stage 7 架构（CodeConverter/CanvasEmitter/useSyncedMermaidCode 不变）
- [x] 对齐官方标准形式（bounds 算法 + central-connection + 布局常量）

**L2 划分待用户确认**：推荐方案A（按依赖链顺序 B3.1→B3.4）

**修订历史**：
- v1（05:36）：初版完成，4 个决策均通过用户确认，推荐 L2 方案A 划分
- v2（额外验证子 Agent 反馈修复）：
  - P1-3：MessageModel 接口字段补全（对齐官方 msgModel 完整字段：from/to/fromBounds/toBounds/width/height/wrap/sequenceIndex/sequenceVisible/id）；newActivation 签名补全 actors Map 参数（用于查询 actorRect.x/width）；endActivation 签名改为 Pick<MessageModel, 'from'>
  - P2-1：ActorLayout 接口补全 bottomY 字段（mirror actors 渲染用，对齐官方 drawActors(isFooter=true) 行为）
  - LoopModel 接口字段补全（对齐官方 createLoop 返回值）：title/wrap/width/height/fill/sections/sectionTitles 完整定义；sections 结构对齐官方 { y, height }[]
  - createLoop/newLoop 方法签名参数类型对齐官方（title 对象含 message/wrap/width）
  - addSectionToLoop 参数类型澄清（msg 对象含 message 字段，与官方一致；内部推入 message.message 字符串到 sectionTitles）
  - MessageModel 移除 centralConnection 字段（违反 P0-2/P0-3 决策，central-connection 三种类型通过 type/messageType 表达）
- v3（B3.1 实现期设计偏差修订，2026-07-02）：
  - SequenceLayoutConfig 类型从 `typeof SEQUENCE_LAYOUT_CONFIG`（readonly 字面量类型）改为 `interface`（readonly number 字段）
  - 原因：原 readonly 字面量类型过于严格，SequenceBounds 构造函数只能接受 SEQUENCE_LAYOUT_CONFIG 本身，无法注入自定义配置（测试时 boxMargin: 20、B3.2 运行时配置扩展）
  - 修订内容：接口签名部分（sequence-constants.ts 章节）已同步修订为 interface 定义
  - 附属清理：B3.1 顺手删除 sequence-canvas.tsx 中 B2 v7 修复5 遗留的死代码（readCreatedActors/readDestroyedActors，引用已删除的 GraphMetadata.createdActors/destroyedActors 字段，且从未被使用）
- v4（B3.2 实现期设计偏差修订，2026-07-02，待用户评审）：
  - 详见 B3-L2 子功能细化文档 v7 修订记录
  - 偏差1：buildMessageLayouts 实现中 `msg.signalType` 改为 `msg.type`（Message 类型字段名是 type）
  - 偏差2：移除 MessageLayoutItem.edgeId 字段（ast.messages 不保留原始 edge.id，sequence 字段已可唯一标识 edge）
  - 偏差3：新增 happy-dom devDependency + vitest.config.ts environment 改为 'happy-dom'（text-measure 需要 DOM 环境）
  - 同步修订：接口设计文档 + 详细设计文档中 MessageLayoutItem 定义（移除 edgeId 字段）

## 文件清单

### 新增文件

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/sequence/sequence-bounds.ts` | 新增 | SequenceBounds 类：移植官方 bounds 动态算法 | editor |
| `packages/editor/src/sequence/sequence-layout.ts` | 新增 | 布局计算入口：调用 SequenceBounds + 文本测量，产出 LayoutResult | editor |
| `packages/editor/src/sequence/text-measure.ts` | 新增 | measureTextWidth 纯函数：Canvas measureText 封装 | editor |
| `packages/editor/src/sequence/sequence-constants.ts` | 新增 | 官方布局常量（activationWidth/diagramMarginX/actorMargin/boxMargin 等） | editor |
| `packages/editor/src/sequence/central-connection-render.tsx` | 新增 | central-connection 圆形节点渲染组件 | editor |
| `packages/editor/src/sequence/arrow-markers.tsx` | 新增 | 完整 29 种箭头 marker 定义 | editor |
| `packages/editor/test/sequence/sequence-bounds.test.ts` | 新增 | SequenceBounds 算法行为验证测试 | editor |
| `packages/editor/test/sequence/sequence-layout.test.ts` | 新增 | 布局计算集成测试 | editor |

### 修改文件

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/sequence/sequence-canvas.tsx` | 修改 | 顶部调用 sequence-layout 计算 LayoutResult，传递给各层；画布尺寸改为 bounds 驱动 | editor |
| `packages/editor/src/sequence/participant-row.tsx` | 修改 | 坐标从固定常量改为接收 layout prop | editor |
| `packages/editor/src/sequence/message-row.tsx` | 修改 | 坐标从固定常量改为接收 layout prop；集成 central-connection 渲染 | editor |
| `packages/editor/src/sequence/note-row.tsx` | 修改 | 坐标从固定常量改为接收 layout prop；修复 over 跨参与者 | editor |
| `packages/editor/src/sequence/activation-bar.tsx` | 修改 | 坐标从固定常量改为接收 layout prop | editor |
| `packages/editor/src/sequence/lifeline.tsx` | 修改 | 坐标从固定常量改为接收 layout prop | editor |
| `packages/editor/src/sequence/block-frame.tsx` | 修改 | 坐标从固定常量改为接收 layout prop；边界按实际涉及参与者 | editor |
| `packages/editor/src/sequence/box-frame.tsx` | 修改 | 坐标从固定常量改为接收 layout prop | editor |

### 废弃文件

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/sequence/layout-constants.ts` | 废弃 | 固定布局常量被 sequence-constants.ts + SequenceBounds 替代 | editor |

## 调用路径

### 渲染数据流（bounds 驱动）

```
[输入] CanvasState (GraphCanvasState)
    ↓ mapCanvasStateToAst(canvas) 【B2 提供】
[AST] SequenceAST { actors, messages, notes, boxes, createdActors, destroyedActors, ... }
    ↓ calculateLayout(ast) 【B3 新增，位于 sequence-layout.ts】
    ↓   1. measureTextWidth(actors) → 动态 actor 宽度
    ↓   2. sequenceBounds.init()
    ↓   3. 遍历 actors → addActorRenderingData（横向布局）
    ↓   4. 遍历 messages → 分发到 newActivation/endActivation/newLoop/endLoop/drawMessage/drawNote
    ↓   5. sequenceBounds.getBounds() → { bounds: data, models }
[LayoutResult] { bounds, models, actors, messages, notes, loops, activations }
    ↓ SequenceCanvas 接收 LayoutResult，传递给各层组件
[渲染] 7 层 SVG 组件按 LayoutResult 坐标渲染
    ↓ configureSvgSize 等价（width/height/viewBox）
[输出] 自适应尺寸的 SVG
```

### 本地操作数据流（不变）

```
用户编辑（选中/内联编辑/属性面板/键盘删除）
    → notifyUpdate()
    → canvasEmitter.emitCanvasChange(canvas)
    → onCanvasChange（服务端同步 + 本地 mermaidCode 更新）
```

Stage 7 架构不变，仅渲染层从固定布局改为 bounds 驱动。

## 接口签名

### sequence-bounds.ts（新增）

```typescript
/**
 * SequenceBounds — 官方 mermaid sequenceRenderer bounds 算法的 TypeScript 移植
 *
 * 单一职责：动态计算 sequence 图的包围盒和布局坐标
 *
 * 数据流:
 *   SequenceAST → SequenceBounds.init() → 遍历 messages 调用 insert/newLoop/... → getBounds()
 *
 * 与官方的差异:
 *   - 移除 D3 依赖（bounds 仅计算坐标，不操作 DOM）
 *   - 移除 getConfig 依赖（使用 sequence-constants.ts 默认常量）
 *   - 适配 TypeScript 严格模式（禁止 any，禁止 ! 非空断言）
 */
import type { SequenceAST } from '@mermaid2aichat/serializer';
import type { SequenceLayoutConfig } from './sequence-constants.js';

/** bounds 全局边界框
 *  B3.1 实现修订（v3）：字段类型为 number | undefined（init 后未插入数据时为 undefined，
 *  对齐官方 mermaid bounds.data 初始化为 undefined 的行为）
 */
interface BoundsData {
  startx: number | undefined;
  stopx: number | undefined;
  starty: number | undefined;
  stopy: number | undefined;
}

/** 循环/块模型（对齐官方 sequenceRenderer.ts:170-181 createLoop 返回值） */
interface LoopModel {
  startx: number | undefined;
  starty: number;  // 初始化为 verticalPos
  stopx: number | undefined;
  stopy: number | undefined;
  /** 块标题（来自 createLoop title.message） */
  title: string | undefined;
  /** 是否自动换行（来自 createLoop title.wrap） */
  wrap: boolean;
  /** 块标题宽度（来自 createLoop title.width，由 text-measure 测量后填入） */
  width: number | undefined;
  /** 块高度（初始 0，renderLoop 时由 text-measure 派生） */
  height: number;
  /** 块填充色（rect 颜色，来自 createLoop fill 参数） */
  fill: string | undefined;
  /** 中间分支 sections（addSectionToLoop 推入，对齐官方 sequenceRenderer.ts:194-200） */
  sections: Array<{ y: number; height: number }>;
  /** 中间分支标题列表（addSectionToLoop 推入，与 sections 一一对应） */
  sectionTitles: string[];
}

/** 激活模型 */
interface ActivationModel {
  startx: number;
  starty: number;
  stopx: number;
  stopy: number;
  actor: string;
}

/** 消息模型（对齐官方 msgModel 完整字段，sequenceRenderer.ts:1318-1324 + 2006-2022） */
interface MessageModel {
  /** 消息线起点 x（含激活宽度调整后） */
  startx: number;
  /** 消息线终点 x（含激活宽度调整后） */
  stopx: number;
  /** 消息线起点 y */
  starty: number;
  /** 消息线终点 y */
  stopy: number;
  /** 消息文本（含 wrap 处理后的文本） */
  message: string;
  /** 信号类型（LINETYPE，对应 SequenceArrowType） */
  type: number;
  /** 是否换行 */
  wrap: boolean;
  /** 消息宽度（由 calculateTextDimensions 派生） */
  width: number;
  /** 消息高度（初始 0，boundMessage 时由 lineHeight 累加，sequenceRenderer.ts:445） */
  height: number;
  /** source actor 边界 x（Math.min(fromLeft, fromRight)，用于 bounds.insert，sequenceRenderer.ts:2020） */
  fromBounds: number;
  /** target actor 边界 x（Math.max(toLeft, toRight)，用于 bounds.insert，sequenceRenderer.ts:2021） */
  toBounds: number;
  /** source actor id（newActivation/endActivation 用，sequenceRenderer.ts:149/167） */
  from: string;
  /** target actor id */
  to: string;
  /** 消息序号（autonumber 启用时使用） */
  sequenceIndex: number;
  /** 是否显示消息序号 */
  sequenceVisible: boolean;
  /** 消息 id（对应 edge.id） */
  id: string;
  // P0-2/P0-3 修复：移除 centralConnection 字段
  // central-connection 三种类型通过 type（即 signalType，对应 SequenceArrowType）表达，
  // 渲染层（MessageRow）通过 messageType 派生 CentralConnectionRender.type，不引入独立字段
}

/** Note 模型 */
interface NoteModel {
  startx: number;
  starty: number;
  startx2: number;
  stopx: number;
  stopy: number;
  message: string;
  placement: number;
  actor: string;
}

/** bounds 模型注册表 */
interface BoundsModels {
  actors: ActorModel[];
  loops: LoopModel[];
  messages: MessageModel[];
  notes: NoteModel[];
  boxes: BoxModel[];
  addActor(model: ActorModel): void;
  addLoop(model: LoopModel): void;
  addMessage(model: MessageModel): void;
  addNote(model: NoteModel): void;
  addBox(model: BoxModel): void;
  lastActor(): ActorModel | undefined;
  lastLoop(): LoopModel | undefined;
  lastMessage(): MessageModel | undefined;
  lastNote(): NoteModel | undefined;
  getHeight(): number;
  clear(): void;
}

/** 参与者模型（bounds 计算用） */
interface ActorModel {
  startx: number;
  starty: number;
  stopx: number;
  stopy: number;
  width: number;
  height: number;
  actor: string;
  description: string;
  box: string | null;
}

/** Box 模型（bounds 计算用） */
interface BoxModel {
  startx: number;
  starty: number;
  stopx: number;
  stopy: number;
  fill: string;
  color: string;
  name: string;
  actorKeys: string[];
}

/** SequenceBounds 类 */
export class SequenceBounds {
  constructor(config: SequenceLayoutConfig);

  /** 重置状态 */
  init(): void;

  /** 值合并原语
   *  B3.1 实现修订（v3）：泛型参数从 <T> 改为 <T, K extends keyof T>，
   *  fun 参数类型用 NonNullable<T[K]>，使 Math.min/Math.max 等标准库函数可直接传入
   *  （标准库函数类型 (...values: number[]) => number 不接受 undefined）
   */
  updateVal<T, K extends keyof T>(
    obj: T,
    key: K,
    val: T[K],
    fun: (a: NonNullable<T[K]>, b: NonNullable<T[K]>) => NonNullable<T[K]>,
  ): void;

  /** 级联更新所有 sequenceItems（嵌套缩进 n*boxMargin） */
  updateBounds(startx: number, starty: number, stopx: number, stopy: number): void;

  /** 规范化坐标 + 更新 data + 调用 updateBounds */
  insert(startx: number, starty: number, stopx: number, stopy: number): void;

  /** 创建激活（对齐官方 sequenceRenderer.ts:148-159 newActivation）
   *  P1-3 修复：参数补全 actors Map（用于查询 actorRect.x/width 计算 activation x 坐标）
   *  本项目移除 D3 依赖，不需要官方的 diagram 参数
   *  message.from 用于查找 actorRect；activation.x = actorRect.x + actorRect.width/2 + (stackedSize-1)*activationWidth/2
   */
  newActivation(message: MessageModel, actors: Map<string, ActorModel>): void;

  /** 弹出最近 activation（对齐官方 sequenceRenderer.ts:161-168 endActivation）
   *  P1-3 修复：message.from 用于查找最后一个匹配的 activation（lastIndexOf）
   */
  endActivation(message: Pick<MessageModel, 'from'>): ActivationModel | undefined;

  /** 创建 loop model（对齐官方 sequenceRenderer.ts:170 createLoop 签名） */
  createLoop(
    title?: { message?: string; wrap: boolean; width?: number },
    fill?: string,
  ): LoopModel;

  /** push loop 到 sequenceItems */
  newLoop(
    title?: { message?: string; wrap: boolean; width?: number },
    fill?: string,
  ): void;

  /** pop sequenceItems 顶部 */
  endLoop(): LoopModel | undefined;

  /** 给栈顶 loop 增加 section（对齐官方 sequenceRenderer.ts:194-200，推入 sections + sectionTitles）
   *  P2-3 澄清：参数 message 是 msg 对象（含 message 字段），与官方一致
   *  （官方调用端 `(message) => bounds.addSectionToLoop(message)` 传入 msg 对象，非字符串）
   *  内部实现推入 message.message 字符串到 sectionTitles（对齐 LoopModel.sectionTitles: string[] 类型）：
   *    loop.sections.push({ y: this.getVerticalPos(), height: 0 });
   *    loop.sectionTitles.push(message.message ?? '');
   */
  addSectionToLoop(message: { message?: string }): void;

  /** 垂直推进 */
  bumpVerticalPos(bump: number): void;

  /** 获取当前垂直位置 */
  getVerticalPos(): number;

  /** 获取 bounds 和 models */
  getBounds(): { bounds: BoundsData; models: BoundsModels };
}
```

### sequence-layout.ts（新增）

```typescript
/**
 * Sequence 布局计算入口
 *
 * 单一职责：调用 SequenceBounds + 文本测量，产出 LayoutResult 供渲染层消费
 *
 * 数据流:
 *   SequenceAST → calculateLayout(ast) → LayoutResult
 */
import type { SequenceAST } from '@mermaid2aichat/serializer';
import type { SequenceBounds, BoundsData, BoundsModels } from './sequence-bounds.js';

/** 布局计算结果 */
interface LayoutResult {
  bounds: BoundsData;
  models: BoundsModels;
  /** 参与者布局 Map（key=actorId，便于按 id 查询） */
  actors: Map<string, ActorLayout>;
  /** 参与者布局有序数组（按画布从左到右顺序，供 B4.4 拖拽落点计算消费；元素类型详见 B3-L2 ParticipantLayoutItem） */
  participantLayouts: ParticipantLayoutItem[];
  /** 消息布局有序数组（按 sequence 顺序，供 B4.4 拖拽落点计算消费；元素类型详见 B3-L2 MessageLayoutItem） */
  messageLayouts: MessageLayoutItem[];
  /** Note 布局有序数组（供 B4.4 拖拽落点计算消费；元素类型详见 B3-L2 NoteLayoutItem） */
  noteLayouts: NoteLayoutItem[];
  /** Box 布局有序数组（供 B4.4 拖拽落点计算消费；元素类型详见 B3-L2 BoxLayoutItem） */
  boxLayouts: BoxLayoutItem[];
  canvasWidth: number;
  canvasHeight: number;
  viewBox: string;
}

/** 参与者布局信息（P2-1 修复：补全 bottomY 字段，供 mirror actors 渲染使用） */
interface ActorLayout {
  actorId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  bounds: { x: number; y: number; width: number; height: number };
  /** 底部镜像 actor 顶部 Y 坐标（mirrorActors=true 时由 calculateLayout 阶段4 填入，
   *  对齐官方 sequenceRenderer.ts:1391-1393 drawActors(isFooter=true) 行为；
   *  mirrorActors=false 时与 y 相同（无镜像） */
  bottomY: number;
}

/**
 * 计算 sequence 图布局
 *
 * 单一职责：调用 SequenceBounds + 文本测量，产出 LayoutResult
 * 注：MessageLayoutItem/NoteLayoutItem/BoxLayoutItem 类型定义详见 B3-L2（避免重复定义）
 *
 * @param ast - SequenceAST（来自 mapCanvasStateToAst）
 * @returns LayoutResult（供渲染层消费）
 */
export function calculateLayout(ast: SequenceAST): LayoutResult;
```

### text-measure.ts（新增）

```typescript
/**
 * 文本宽度测量 — Canvas measureText 封装
 *
 * 单一职责：测量文本在指定字体下的渲染宽度
 */

/**
 * 测量文本宽度
 *
 * @param text - 待测量文本
 * @param font - CSS font 字符串（如 '14px "Open Sans", sans-serif'）
 * @returns 文本宽度（像素）
 */
export function measureTextWidth(text: string, font?: string): number;

/**
 * 测量多行文本的最大宽度
 *
 * @param lines - 文本行数组
 * @param font - CSS font 字符串
 * @returns 最大宽度（像素）
 */
export function measureMaxTextWidth(lines: string[], font?: string): number;
```

### sequence-constants.ts（新增）

```typescript
/**
 * Sequence 布局常量 — 对齐官方 mermaid config.schema.yaml sequence 默认值
 */
export const SEQUENCE_LAYOUT_CONFIG = {
  activationWidth: 10,
  diagramMarginX: 50,
  diagramMarginY: 10,
  actorMargin: 50,
  width: 150,
  height: 65,
  boxMargin: 10,
  boxTextMargin: 5,
  noteMargin: 10,
  messageMargin: 35,
  mirrorActors: true, // 对齐官方默认值（P1-4 修复：从 false 改为 true，完全对齐官方标准形式渲染）
  wrap: false,
  labelBoxWidth: 50,
  labelBoxHeight: 20,
  bottomMarginAdj: 1, // 对齐官方默认值（mirrorActors=true 时 height 计算需要：height = boxHeight + 2*diagramMarginY - boxMargin + bottomMarginAdj）
} as const;

export const CENTRAL_CONNECTION_CIRCLE_OFFSET = 16.5;
export const CENTRAL_CONNECTION_BASE_OFFSET = 4;
export const CENTRAL_CONNECTION_BIDIRECTIONAL_OFFSET = 6;

/**
 * 布局配置类型（B3.1 实现修订：从 typeof 改为 interface）
 *
 * 原设计为 `typeof SEQUENCE_LAYOUT_CONFIG`（readonly 字面量类型），过于严格：
 *   - SequenceBounds 构造函数只能接受 SEQUENCE_LAYOUT_CONFIG 本身
 *   - 无法注入自定义配置（测试时 boxMargin: 20、B3.2 运行时配置扩展）
 *
 * 改为 interface，字段类型为 number（保留 readonly 性质），允许注入自定义配置。
 */
export interface SequenceLayoutConfig {
  readonly activationWidth: number;
  readonly diagramMarginX: number;
  readonly diagramMarginY: number;
  readonly actorMargin: number;
  readonly width: number;
  readonly height: number;
  readonly boxMargin: number;
  readonly boxTextMargin: number;
  readonly noteMargin: number;
  readonly messageMargin: number;
  readonly mirrorActors: boolean;
  readonly wrap: boolean;
  readonly labelBoxWidth: number;
  readonly labelBoxHeight: number;
  readonly bottomMarginAdj: number;
}
```

## 测试策略

### sequence-bounds.test.ts（算法行为验证）

```typescript
describe('SequenceBounds 算法行为验证', () => {
  describe('基本边界计算', () => {
    it('insert 应更新 data 边界', () => { /* insert(0,0,100,50) → data={0,100,0,50} */ });
    it('insert 应规范化坐标（start>stop）', () => { /* insert(100,50,0,0) → data={0,100,0,50} */ });
    it('bumpVerticalPos 应推进 verticalPos 和 stopy', () => { /* bump(10) → verticalPos+=10 */ });
  });

  describe('嵌套循环缩进', () => {
    it('updateBounds 应按栈深度 n*boxMargin 缩进', () => { /* 嵌套 2 层 loop → 缩进 2*boxMargin */ });
    it('endLoop 应弹出栈顶', () => { /* endLoop 后缩进恢复 */ });
  });

  describe('激活管理', () => {
    it('newActivation 应 push 到 activations', () => { /* activate A → activations.length=1 */ });
    it('endActivation 应弹出最近 activation', () => { /* deactivate A → activations.length=0 */ });
  });

  describe('getBounds', () => {
    it('应返回 bounds data 和 models', () => { /* getBounds() → {bounds, models} */ });
  });
});
```

### sequence-layout.test.ts（集成测试）

```typescript
describe('calculateLayout 集成验证', () => {
  it('应计算简单消息布局', () => { /* A->>B → actors 有 x 坐标，bounds 正确 */ });
  it('应计算嵌套循环布局', () => { /* loop+alt 嵌套 → 缩进正确 */ });
  it('应计算 central-connection 布局', () => { /* A->>()B → bounds 含圆形偏移 */ });
  it('应计算 note 布局', () => { /* Note left of A → bounds 含 note 宽度 */ });
  it('应自适应画布尺寸', () => { /* 长文本 → canvasWidth 增大 */ });
});
```

## L2 子功能划分

### B3 是否需要 L2 细化？

**结论**：B3 建议划分为 L2 子功能，分阶段实现。

**理由**：B3 是最复杂的模块，涉及 bounds 算法移植、7 层组件改造、文本测量、central-connection 渲染、箭头 marker 补全。一次性实现风险高，建议拆分为 L2 子功能。

**推荐 L2 划分**（顺序执行）：

| L2 子功能 | 内容 | 依赖 |
|----------|------|------|
| B3.1 | SequenceBounds 类移植 + sequence-constants + 测试 | B2 mapCanvasStateToAst |
| B3.2 | text-measure + calculateLayout 入口 + LayoutResult | B3.1 |
| B3.3 | 7 层组件改造（坐标从固定改为 layout prop） | B3.2 |
| B3.4 | central-connection 渲染 + 箭头 marker 补全 | B3.3 |

L2 细化将在 B3 用户决策确认后展开。

<!-- P3 修复：删除重复的空评审记录段落（Line 684-687），正式评审记录见 Line 228 -->
