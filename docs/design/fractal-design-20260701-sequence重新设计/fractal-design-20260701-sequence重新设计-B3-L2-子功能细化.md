# B3 L2 画布渲染重设计 子功能设计文档

## 状态
[已执行] — B3.1 已实现（33 tests 通过，循环验证通过；B3.3 设计补充时发现 B3.1 遗漏：BoundsModels 缺 activations 字段，已在 B3.3 实现期修复）；B3.2 已实现（v9 循环验证发现 B3.2 设计未覆盖未关闭 activation 边界场景，P2-2 修复补齐 calculateLayout 阶段4.5 兜底；v9 边界场景完整审查发现 3 个设计偏差：P2-NEW-1 未关闭 loop 兜底、P2-NEW-2 endActivation 抛错策略不一致、P3-NEW-1 processMessages ACTIVE_START/ACTIVE_END 死代码，v10 修订设计文档并修复：阶段4.6 增加 models.loops 兜底、endActivation 改为抛错（对齐 addSectionToLoop）、删除 processMessages/calculateActorWidths/buildMessageLayouts 中 ACTIVE_START/ACTIVE_END 死代码；253 tests 通过，typecheck 通过）；B3.3 已实现（v9 设计补充完整：完整调用路径 + 8 个组件接口签名 + layout-constants 清理决策 + 双数据源处理决策 + 架构审查 P1/P2/P3 修复 + 接口验证 P0/P1 修复；252 tests 通过，循环验证通过：架构审查 [有条件通过]、图论分析 [通过]，无 P0/P1）；B3.4 已实现（marker 部分：策略B 多类型共用 marker，新增 4 个 marker 对齐官方 svgDraw.js:1944-2008，反向箭头 top/bottom 反转对齐 sequenceRenderer.ts:606-624，新增 arrow-markers.tsx 集中管理 9 个 marker 定义 + getArrowMarkerConfig 映射，改造 sequence-canvas.tsx 引用 SequenceArrowMarkers，改造 message-row.tsx 删除 getArrowMarkerId 改用 getArrowMarkerConfig，line/path 同时设置 markerStart + markerEnd；central-connection 部分 v11 TDD 全流程：Red 阶段 central-connection-render.test.tsx 46 tests + components.test.tsx 扩展 8 个 MessageRow 接入测试，Green 阶段新增 central-connection-render.tsx 集中管理派生映射 + 渲染组件，圆形 r=5 对齐官方 sequenceRenderer.ts:322，fill="#333"/stroke="none" 显式优于官方默认值，selected 时 fill="#1890ff"，dual 渲染顺序对齐官方先 from 后 to，改造 message-row.tsx 普通 + 自环两分支在 text 后条件渲染 CentralConnectionRender 顶层覆盖；348 tests 通过，typecheck 通过）

## 背景

B3 L1 设计已完成（4 个决策均通过用户确认）。本文档细化 B3 的 L2 子功能（按依赖链顺序 B3.1→B3.4），用户已选择方案A（按依赖链顺序划分）。

L1 决策已确定架构方向，L2 聚焦实现细节：
- L1 决策1：完整移植 SequenceBounds 类
- L1 决策2：保留 7 层 + bounds 驱动
- L1 决策3：Canvas measureText
- L1 决策4：central-connection 圆形节点

## L2 子功能清单

| 子功能 | 内容 | 依赖 | 状态 |
|--------|------|------|------|
| B3.1 | SequenceBounds 类移植 + sequence-constants | B2 | ✅ 已实现（33 tests 通过） |
| B3.2 | text-measure + calculateLayout 入口 + LayoutResult | B3.1 | ✅ 已实现（253 tests 通过） |
| B3.3 | 7 层组件改造（坐标从固定改为 layout prop） | B3.2 | ✅ 已实现（252 tests 通过） |
| B3.4 | central-connection 渲染 + 箭头 marker 补全 | B3.3 | ✅ 已实现（marker + central-connection 圆形节点全部实现，348 tests 通过，typecheck 通过） |

---

## B3.1 SequenceBounds 类移植

### 文件清单

| 文件路径 | 操作 | 职责 |
|---------|------|------|
| `packages/editor/src/sequence/sequence-bounds.ts` | 新增 | SequenceBounds 类 + BoundsData/LoopModel/ActivationModel/MessageModel/NoteModel/BoundsModels 类型 |
| `packages/editor/src/sequence/sequence-constants.ts` | 新增 | 官方布局常量 + central-connection 偏移常量 |
| `packages/editor/test/sequence/sequence-bounds.test.ts` | 新增 | SequenceBounds 算法行为验证 |
| `packages/editor/src/sequence/sequence-canvas.tsx` | 修改 | B3.1 附属清理：删除 B2 v7 修复5 遗留死代码（readCreatedActors/readDestroyedActors，引用已删除的 GraphMetadata.createdActors/destroyedActors 字段） |

### 实现要点

**SequenceBounds 类核心方法**（对齐官方 sequenceRenderer.ts:17-222）：

```typescript
export class SequenceBounds {
  private data: BoundsData;
  private verticalPos: number;
  private sequenceItems: LoopModel[];  // 嵌套循环栈
  private activations: ActivationModel[];  // 激活栈
  private models: BoundsModels;
  private config: SequenceLayoutConfig;

  init(): void  // 重置所有状态
  updateVal<T>(obj, key, val, fun): void  // 值合并原语
  updateBounds(startx, starty, stopx, stopy): void  // 级联更新（n*boxMargin 缩进）
  insert(startx, starty, stopx, stopy): void  // 规范化 + 更新 data + updateBounds
  // P1-3 修复：newActivation 补全 actors 参数（用于查询 actorRect.x/width）
  // message 参数含 from 字段（MessageModel.from）；本项目移除 D3 依赖，不需要 diagram 参数
  newActivation(message: MessageModel, actors: Map<string, ActorModel>): void  // push activation
  // P2-NEW-2 修复（B3.2 边界场景审查）：找不到匹配时抛错（对齐 addSectionToLoop 策略）
  //   原设计返回 ActivationModel | undefined（对齐官方 mermaid 静默返回 undefined）
  //   违反 institution.md 第1.7条"程序错误不可包容"，统一改为抛错
  //   返回类型从 ActivationModel | undefined 改为 ActivationModel
  endActivation(message: Pick<MessageModel, 'from'>): ActivationModel  // pop activation
  // title 参数对齐官方 createLoop(title = { message, wrap, width }, fill) 签名
  // wrap 必填（boolean），message/width 可选（由 text-measure 派生）
  createLoop(
    title?: { message?: string; wrap: boolean; width?: number },
    fill?: string,
  ): LoopModel
  newLoop(
    title?: { message?: string; wrap: boolean; width?: number },
    fill?: string,
  ): void  // push sequenceItems
  endLoop(): LoopModel | undefined  // pop sequenceItems
  // P2-3 澄清：参数 message 是 msg 对象（含 message 字段），与官方一致
  // 内部实现推入 message.message 字符串到 sectionTitles（对齐 LoopModel.sectionTitles: string[] 类型）
  addSectionToLoop(message: { message?: string }): void  // 栈顶 loop 推入 sections + sectionTitles
  bumpVerticalPos(bump): void  // verticalPos += bump
  getVerticalPos(): number
  getBounds(): { bounds: BoundsData; models: BoundsModels }
}
```

**LoopModel 接口字段**（对齐官方 sequenceRenderer.ts:170-181 createLoop 返回值，P2 修复：补全 title/wrap/width/height 字段）：

```typescript
interface LoopModel {
  startx: number | undefined;
  starty: number;                  // 初始化为 verticalPos
  stopx: number | undefined;
  stopy: number | undefined;
  title: string | undefined;       // 来自 createLoop title.message
  wrap: boolean;                   // 来自 createLoop title.wrap
  width: number | undefined;       // 来自 createLoop title.width（text-measure 测量后填入）
  height: number;                   // 初始 0，renderLoop 时由 text-measure 派生
  fill: string | undefined;         // rect 块颜色（来自 createLoop fill 参数）
  sections: Array<{ y: number; height: number }>;       // addSectionToLoop 推入
  sectionTitles: string[];          // addSectionToLoop 推入，与 sections 一一对应
}
```

**与官方的差异**（对齐 B1 决策2 设计原则）：
- 移除 D3 依赖（bounds 仅计算坐标，不操作 DOM）
- 移除 getConfig 依赖（使用 sequence-constants.ts 默认常量）
- 适配 TypeScript 严格模式（禁止 any，禁止 ! 非空断言）
- 移除 saveVerticalPos/resetVerticalPos（**官方代码中为 no-op 死代码**，详见下方分析）

**saveVerticalPos/resetVerticalPos 移除分析**（P1-2 修复）：

官方 `sequenceRenderer.ts` 中：
- `createLoop(title, fill)` 返回的对象**不包含 overlap 字段**
- `isLoopOverlap()` 检查 `sequenceItems[length-1].overlap`，但 overlap 字段从未被任何代码设置
- 因此 `isLoopOverlap()` 总是返回 `undefined`（falsy），`saveVerticalPos()`/`resetVerticalPos()` 中的 `if (this.isLoopOverlap())` 条件永远为 false
- 这两个方法在官方代码中是 **no-op（空操作）**，移除它们不会丢失任何功能

**结论**：移除 saveVerticalPos/resetVerticalPos 不是"过渡期代码"或"可后续补全"，而是"移除官方死代码"。与"禁止过渡期代码"原则一致，不存在功能缺失。PAR_OVER_START 与 PAR_START 在官方实现中行为完全相同（都走同一个 case 分支，saveVerticalPos 为 no-op）。

### 测试策略

```typescript
describe('SequenceBounds', () => {
  describe('基本边界计算', () => {
    it('insert 应更新 data 边界')
    it('insert 应规范化坐标（start>stop 时交换）')
    it('bumpVerticalPos 应推进 verticalPos 和 stopy')
  });
  describe('嵌套循环缩进', () => {
    it('updateBounds 应按栈深度 n*boxMargin 缩进')
    it('newLoop/endLoop 应正确管理栈')
    it('addSectionToLoop 应给栈顶 loop 增加 section')
  });
  describe('激活管理', () => {
    it('newActivation/endActivation 应管理激活栈')
  });
  describe('getBounds', () => {
    it('应返回 bounds data 和 models')
  });
});
```

---

## B3.2 text-measure + calculateLayout

### 文件清单

| 文件路径 | 操作 | 职责 |
|---------|------|------|
| `packages/editor/src/sequence/text-measure.ts` | 新增 | measureTextWidth + measureMaxTextWidth（Canvas measureText 封装） |
| `packages/editor/src/sequence/sequence-layout.ts` | 新增 | calculateLayout 入口 + LayoutResult 类型 + ActorLayout 类型 + buildXxxLayouts 派生函数 + isBlockSignal/isNoteSignal 辅助函数 + layoutBoxes（v8 新增）+ drawMessage/drawNote（v8 抛错策略） |
| `packages/editor/test/sequence/sequence-layout.test.ts` | 新增 | 布局计算集成测试 |
| `packages/editor/test/sequence/setup.ts` | 新增 | v8 新增：happy-dom Canvas 2D context polyfill（happy-dom 不实现 getContext('2d')，setup.ts 提供 measureText mock，每字符 7px 估算） |
| `packages/editor/package.json` | 修改 | v7 新增：添加 happy-dom devDependency（text-measure 测试需要 DOM 环境，document.createElement('canvas')） |
| `packages/editor/vitest.config.ts` | 修改 | v7 新增：environment 从 'node' 改为 'happy-dom'；v8 新增：setupFiles: ['test/sequence/setup.ts']（Canvas 2D context polyfill） |

### 实现要点

**text-measure.ts**：

```typescript
const DEFAULT_FONT = '14px "Open Sans", sans-serif';
let canvasCache: HTMLCanvasElement | null = null;

function getCanvas(): HTMLCanvasElement {
  if (!canvasCache) canvasCache = document.createElement('canvas');
  return canvasCache;
}

export function measureTextWidth(text: string, font: string = DEFAULT_FONT): number {
  const ctx = getCanvas().getContext('2d');
  // P2-1 修复：移除 fallback（text.length * 8），canvas.getContext('2d') 在浏览器环境不会返回 null
  // 如果返回 null 说明环境异常，应抛错而非用不准确的 fallback 掩盖缺陷
  if (!ctx) throw new Error('Canvas 2D context unavailable: measureText requires browser environment');
  ctx.font = font;
  return ctx.measureText(text).width;
}

export function measureMaxTextWidth(lines: string[], font?: string): number {
  return Math.max(...lines.map(line => measureTextWidth(line, font)));
}
```

**v7 测试环境配置说明**：
- `document.createElement('canvas')` 需要 DOM 环境
- 生产环境（浏览器）天然支持
- 测试环境（vitest）需要 happy-dom 提供 DOM 实现
- vitest.config.ts 的 environment 从 'node' 改为 'happy-dom'（已验证现有 5 个测试文件均不依赖 node 环境）
- happy-dom 提供 Canvas 2D context 的 measureText 实现（返回基于字符数的估算宽度，足够布局测试使用）

**LayoutResult 接口定义**（P2-NEW-1 修复：补充有序数组，为 B4.4 拖拽落点计算提供单一数据源）：

```typescript
/** 单个元素的布局矩形（拖拽落点计算用） */
interface LayoutRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 参与者布局项（有序，按 participants 顺序） */
interface ParticipantLayoutItem {
  participantId: string;
  bounds: LayoutRect;
}

/** 消息布局项（有序，按 sequence 顺序） */
interface MessageLayoutItem {
  /**
   * 消息序号（renderIndex，跳过非渲染信号后的索引）
   * P3-NEW-5 一致性：renderIndex === CanvasState.edges 数组索引 === edge.data.sequence
   * B4.4 拖拽落点计算通过此 sequence 字段查找对应 edge（edge.data.sequence）
   *
   * v7 修订（B3.2 实现期设计偏差）：移除 edgeId 字段
   * 原设计 edgeId: string 对应 edge.id，但 ast.messages 不保留原始 edge.id
   * （mapCanvasStateToAst 中 Message.id 被重新分配为 msgIndex: number）
   * sequence 字段已可唯一标识 edge（通过 edge.data.sequence 查找），edgeId 冗余违反单一数据源
   */
  sequence: number;
  bounds: LayoutRect;
  /** 消息箭头类型（含 central-connection 三种，用于渲染层派生圆形节点） */
  messageType: SequenceArrowType;
}

/** Note 布局项（有序，按 messageIndex 顺序） */
interface NoteLayoutItem {
  noteIndex: number;
  bounds: LayoutRect;
}

/** Box 布局项（有序，按 boxes 顺序） */
interface BoxLayoutItem {
  boxIndex: number;
  bounds: LayoutRect;
}

export interface LayoutResult {
  bounds: BoundsData;
  models: BoundsModels;
  /** 参与者布局 Map（id → ActorLayout，供 ParticipantRow 等组件查询坐标） */
  actors: Map<string, ActorLayout>;
  /** 有序参与者布局数组（P2-NEW-1：供 B4.4 拖拽落点横向计算） */
  participantLayouts: ParticipantLayoutItem[];
  /** 有序消息布局数组（P2-NEW-1：供 B4.4 拖拽落点纵向计算） */
  messageLayouts: MessageLayoutItem[];
  /** 有序 Note 布局数组（P2-NEW-1：供 B4.4 拖拽落点纵向计算） */
  noteLayouts: NoteLayoutItem[];
  /** 有序 Box 布局数组（P2-NEW-1：供 B4.4 拖拽参与者进出 box 判断） */
  boxLayouts: BoxLayoutItem[];
  canvasWidth: number;
  canvasHeight: number;
  viewBox: string;
}
```

**calculateLayout 入口**（对齐官方 draw() 阶段 1-7）：

```typescript
export function calculateLayout(ast: SequenceAST): LayoutResult {
  const bounds = new SequenceBounds(SEQUENCE_LAYOUT_CONFIG);
  bounds.init();

  // 阶段1：计算 actor 动态宽度（getMaxMessageWidthPerActor 等价）
  const actorWidths = calculateActorWidths(ast.actors, ast.messages);

  // 阶段2：构建 actor 横向布局（addActorRenderingData 等价）
  const actorLayouts = layoutActors(ast.actors, actorWidths, bounds);

  // 阶段2.5：构建 Box 布局（基于已布局的 actor bounds）
  // v8 新增：layoutBoxes 对齐官方 addBoxRenderingData，基于 actorLayouts 计算 box bounds
  layoutBoxes(ast.boxes, actorLayouts, bounds);

  // 阶段3：遍历 messages，累积 bounds
  // v8 修订：移除 ast.actors 参数（processMessages 不直接读 actors Map，actorLayouts 已包含全部信息）
  processMessages(ast.messages, bounds, actorLayouts);

  // 阶段4：mirror actors bounds 更新（对齐官方 drawActors(isFooter=true) 阶段）
  // P1 修复（验证子 Agent 发现）：mirrorActors=true 时必须显式更新 bounds.data.stopy
  // 以包含底部 actor 高度，否则 ParticipantRow 镜像位置与 canvasHeight 计算错误
  // v8 修订：maxActorHeight 从 actorLayouts 派生（layoutActors 使用固定 config.height，对齐官方）
  // P2-3 修复：空图场景（actorLayouts 为空）使用 DEFAULT_ACTOR_HEIGHT = 0
  const { mirrorActors, boxMargin } = SEQUENCE_LAYOUT_CONFIG;
  const DEFAULT_ACTOR_HEIGHT = 0;  // 空图场景边界值：无 actor 时高度为 0（P2-3 修复，与详细设计文档一致）
  if (mirrorActors) {
    const maxActorHeight = actorLayouts.size > 0
      ? Math.max(...Array.from(actorLayouts.values()).map(l => l.height))
      : DEFAULT_ACTOR_HEIGHT;
    bounds.bumpVerticalPos(2 * boxMargin);
    const footerActorTopY = bounds.getVerticalPos();
    actorLayouts.forEach(layout => {
      layout.bottomY = footerActorTopY;  // 底部镜像 actor 顶部 Y 坐标
    });
    bounds.bumpVerticalPos(maxActorHeight + boxMargin);
  }

  // 阶段4.5：未关闭 activation 兜底（P2-2 修复，v9 循环验证发现 B3.2 设计未覆盖边界场景）
  //
  // 背景：B2 解析器允许 `activate A` 独立语句或 `+` 简写不配对 `deactivate`/`-`
  //   （mermaid 语法规定 activation 应延伸到 sequence 末尾，属合法语法非程序错误）
  //   newActivation 创建时 stopy=0（占位），endActivation 时填入实际 verticalPos
  //   若无匹配 endActivation，stopy 保持 0，ActivationBar 渲染 height = 0 - starty = 负值
  //
  // 兜底策略：遍历 models.activations，对 stopy===0 项设置 stopy = bounds.getVerticalPos()
  //   此时 verticalPos 已含阶段4 mirror actors 推进，对齐 mermaid 官方"activation 延伸到 sequence 末尾"语义
  //   阶段5 getBounds 返回的 models.activations 已含正确 stopy，ActivationBar 渲染 height 为正值
  //
  // 单一职责：兜底逻辑放在 calculateLayout（布局入口对 LayoutResult 负全责），
  //   不污染 SequenceBounds（bounds 类只关心算法移植，不关心 mermaid 语法语义）
  //
  // 实现说明：getBounds() 返回 bounds 实例私有字段 this.models 的引用（非拷贝），
  //   此处解构 models 后阶段5 仍可重新解构（同一引用，不会丢失数据）
  const currentVerticalPos = bounds.getVerticalPos();
  const { models } = bounds.getBounds();
  for (const activation of models.activations) {
    if (activation.stopy === 0) {
      activation.stopy = currentVerticalPos;
    }
  }

  // 阶段4.6：未关闭 loop 兜底（P2-NEW-1 修复，v9 边界场景完整审查发现 B3.2 设计未覆盖边界场景）
  //
  // 背景：createLoop 初始化时 startx=undefined, stopx=undefined, stopy=undefined（仅 starty=verticalPos 已定）
  //   loop 内有普通消息时，insert 触发 updateBounds → loop 的 startx/stopx/stopy 通过 updateVal 更新为实际值
  //   loop 内无普通消息时（loop 完全空，或仅含 activate/deactivate/note 不触发 insert 的消息），
  //   startx/stopx/stopy 保持 undefined，BlockFrame 渲染：
  //     * stopY = (undefined ?? 0) = 0, startY = verticalPos（≥10） → height = 0 - 10 = -10（负高度）
  //     * stopX = (undefined ?? 0) = 0, startX = (undefined ?? 0) = 0 → width = 0
  //   SVG `<rect height={-10}>` 会翻转绘制，破坏视觉
  //
  // 触发条件（B2 输入下不会触发，B4.1 后可能触发）：
  //   - B2 mapper 反向映射 ast.messages 不重建 ACTIVE_START/ACTIVE_END，loop 内若有 activate/deactivate
  //     信号，正向映射时已走 continue 不触发 insert
  //   - 但若用户在画布上手动创建一个空 loop 块（仅 loop start/end，无消息），mapCanvasStateToAst
  //     会重建 LOOP_START/LOOP_END → ast.messages 包含这两个块标记，processMessages 调用 newLoop/endLoop
  //     但中间无 insert 触发，loop 的 stopx/stopy 保持 undefined
  //
  // 兜底策略：遍历 models.loops，对未关闭字段 fallback
  //   - stopy === undefined → stopy = currentVerticalPos（对齐 P2-2 语义"延伸到 sequence 末尾"）
  //   - stopx === undefined → stopx = bounds.data.stopx ?? 0（已布局的全局最右值）
  //   - startx === undefined → startx = bounds.data.startx ?? 0（已布局的全局最左值）
  //   注意：已关闭 loop（endLoop 之前的最后一个 insert 已设置 stopx/stopy）不会被兜底，因为字段已非 undefined
  //
  // 单一职责：与阶段4.5 一致，兜底逻辑放在 calculateLayout，不污染 SequenceBounds
  //   bounds.data 此时已含阶段4 mirror actors 推进，stopx/startx 包含所有 actor 的最左/最右
  for (const loop of models.loops) {
    if (loop.stopy === undefined) {
      loop.stopy = currentVerticalPos;
    }
    // 阶段4.6 内获取 bounds.data（loop 兜底需要全局最左/最右值）
    // 注意：getBounds() 返回引用，此处获取后阶段5 仍可重新解构
    const { bounds: boundsData } = bounds.getBounds();
    if (loop.stopx === undefined) {
      loop.stopx = boundsData.stopx ?? 0;
    }
    if (loop.startx === undefined) {
      loop.startx = boundsData.startx ?? 0;
    }
  }

  // 阶段5：获取最终 bounds（含 mirror actors 推进后的 stopy）
  const { bounds: data } = bounds.getBounds();

  // 阶段6：计算画布尺寸（configureSvgSize 等价）
  // P2-NEW-2 修复：canvasHeight 计算统一在 calculateLayout 内完成（考虑 mirrorActors），
  // SequenceCanvas 直接使用 layout.canvasHeight，消除双数据源
  // P1 修复：阶段4 已显式推进 bounds.stopy 含底部 actor，boxHeight 现包含底部 actor 高度
  const canvasWidth = (data.stopx - data.startx) + 2 * SEQUENCE_LAYOUT_CONFIG.diagramMarginX;
  const boxHeight = data.stopy - data.starty;
  const { diagramMarginX, diagramMarginY, bottomMarginAdj } = SEQUENCE_LAYOUT_CONFIG;
  const canvasHeight = mirrorActors
    ? boxHeight + 2 * diagramMarginY - boxMargin + bottomMarginAdj
    : boxHeight + 2 * diagramMarginY;
  const viewBox = `${data.startx - diagramMarginX} ${-diagramMarginY} ${canvasWidth} ${canvasHeight}`;

  // 阶段7：构建有序布局数组（P2-NEW-1 修复：从 bounds.models 派生，供 B4.4 拖拽落点计算）
  const participantLayouts = buildParticipantLayouts(ast, actorLayouts);
  const messageLayouts = buildMessageLayouts(ast, models);
  const noteLayouts = buildNoteLayouts(ast, models);
  const boxLayouts = buildBoxLayouts(ast, models);

  return {
    bounds: data, models, actors: actorLayouts,
    participantLayouts, messageLayouts, noteLayouts, boxLayouts,
    canvasWidth, canvasHeight, viewBox,
  };
}

/**
 * 构建有序参与者布局数组（P2-NEW-1）
 * P3-2 修复：遍历 ast.actors（按 participants 定义顺序）而非 actorLayouts Map，
 * 确保顺序严格对齐 ast.actors（不依赖 Map 插入顺序的隐含假设）
 *
 * v8 修订：移除 if(layout) fallback，actor 缺失即 layoutActors bug，抛错（程序错误不可包容）
 */
function buildParticipantLayouts(
  ast: SequenceAST,
  actorLayouts: Map<string, ActorLayout>,
): ParticipantLayoutItem[] {
  const result: ParticipantLayoutItem[] = [];
  // 遍历 ast.actors.keys() 保证顺序对齐 participants 定义顺序（ast.actors 是 Map）
  for (const actorId of ast.actors.keys()) {
    const layout = actorLayouts.get(actorId);
    if (!layout) {
      throw new Error(`buildParticipantLayouts: actor "${actorId}" not found in actorLayouts`);
    }
    result.push({
      participantId: actorId,
      bounds: { x: layout.x, y: layout.y, width: layout.width, height: layout.height },
    });
  }
  return result;
}

/**
 * 构建有序消息布局数组（P2-NEW-1）
 * 按 ast.messages 顺序遍历，跳过块标记/activate/NOTE 等非渲染消息，
 * 从 models.messages 取 bounds，messageType 透传（P2-NEW-3：供渲染层派生 central-connection）
 *
 * P2-NEW-A 修复：NOTE 信号的 bounds 在 models.notes 中（非 models.messages），必须跳过
 * 否则 renderIndex 错位，导致后续消息取到错误的 bounds（note 的 bounds 不在 models.messages 数组中）
 *
 * P3-NEW-5 一致性说明：renderIndex（跳过非渲染信号后的索引）=== CanvasState.edges 数组索引 === edge.data.sequence
 *   - ast.messages 包含所有信号（块标记/activate/NOTE/真实消息）
 *   - CanvasState.edges 只包含真实消息（解析时已过滤非渲染信号）
 *   - buildMessageLayouts 的 renderIndex 是 ast.messages 中真实消息的索引（从 0 开始）
 *   - B4 handleReorderMessages 中 `edge.data.sequence = i` 的 i 是 CanvasState.edges 索引（从 0 开始）
 *   - 两者一致：都是真实消息的连续索引，拖拽落点计算可直接用 renderIndex 对应 edge.data.sequence
 *
 * v7 修订（B3.2 实现期设计偏差）：
 *   - msg.signalType → msg.type（Message 类型字段名是 type，非 signalType）
 *   - 移除 edgeId: msg.id（ast.messages 不保留原始 edge.id，sequence 字段已可唯一标识 edge）
 */
function buildMessageLayouts(
  ast: SequenceAST,
  models: BoundsModels,
): MessageLayoutItem[] {
  const result: MessageLayoutItem[] = [];
  let renderIndex = 0;
  for (const msg of ast.messages) {
    // 跳过块标记信号（ALT_START/LOOP_END 等）、activate/deactivate 信号、NOTE 信号
    // P2-NEW-A 修复：NOTE 信号由 drawNote 处理，bounds 在 models.notes 中，不在 models.messages 中
    // v7 修订：msg.type（非 msg.signalType）
    if (isBlockSignal(msg.type)
        || msg.type === LINETYPE.ACTIVE_START
        || msg.type === LINETYPE.ACTIVE_END
        || isNoteSignal(msg.type)) {
      continue;
    }
    // v8 修订（P2-2 修复）：移除 if(model) fallback，model 缺失即 desync bug，抛错
    //   原实现 if(model) 静默跳过，导致 renderIndex 与 models.messages 索引错位
    const model = models.messages[renderIndex];
    if (!model) {
      throw new Error(`buildMessageLayouts: model missing at renderIndex=${renderIndex} — desync`);
    }
    result.push({
      // v7 修订：移除 edgeId（ast.messages 不保留原始 edge.id，sequence 已可唯一标识 edge）
      sequence: renderIndex,  // === edge.data.sequence（CanvasState.edges 索引）
      bounds: { x: model.startx, y: model.starty, width: model.stopx - model.startx, height: model.stopy - model.starty },
      messageType: LINETYPE_TO_ARROW_TYPE[msg.type],  // P2-NEW-3：透传 messageType，渲染层据此派生（v7：msg.type）
    });
    renderIndex++;
  }
  return result;
}

/** 判断是否为 NOTE 类型信号（P2-NEW-A 修复）
 *  v7 修订：参数名 signalType → linetype（对齐 Message.type 字段语义，type 即 LINETYPE） */
function isNoteSignal(linetype: number | undefined): boolean {
  return linetype === LINETYPE.NOTE;
}

/** 判断是否为块标记信号（v7 新增：buildMessageLayouts 跳过块标记用）
 *  块标记包括：LOOP_START/END、ALT_START/ELSE/END、OPT_START/END、PAR_START/AND/END、
 *  PAR_OVER_START、CRITICAL_START/OPTION/END、BREAK_START/END、RECT_START/END、AUTONUMBER */
function isBlockSignal(linetype: number | undefined): boolean {
  if (linetype === undefined) return false;
  return linetype === LINETYPE.LOOP_START
      || linetype === LINETYPE.LOOP_END
      || linetype === LINETYPE.ALT_START
      || linetype === LINETYPE.ALT_ELSE
      || linetype === LINETYPE.ALT_END
      || linetype === LINETYPE.OPT_START
      || linetype === LINETYPE.OPT_END
      || linetype === LINETYPE.PAR_START
      || linetype === LINETYPE.PAR_AND
      || linetype === LINETYPE.PAR_END
      || linetype === LINETYPE.PAR_OVER_START
      || linetype === LINETYPE.CRITICAL_START
      || linetype === LINETYPE.CRITICAL_OPTION
      || linetype === LINETYPE.CRITICAL_END
      || linetype === LINETYPE.BREAK_START
      || linetype === LINETYPE.BREAK_END
      || linetype === LINETYPE.RECT_START
      || linetype === LINETYPE.RECT_END
      || linetype === LINETYPE.AUTONUMBER;
}

/**
 * 构建有序 Note 布局数组（P2-NEW-1）
 * 按 ast.notes 顺序，从 models.notes 取 bounds
 */
function buildNoteLayouts(ast: SequenceAST, models: BoundsModels): NoteLayoutItem[] {
  return models.notes.map((model, index) => ({
    noteIndex: index,
    bounds: { x: model.startx, y: model.starty, width: model.stopx - model.startx, height: model.stopy - model.starty },
  }));
}

/**
 * 构建有序 Box 布局数组（P2-NEW-1）
 * 按 ast.boxes 顺序，从 models.boxes 取 bounds
 */
function buildBoxLayouts(ast: SequenceAST, models: BoundsModels): BoxLayoutItem[] {
  return models.boxes.map((model, index) => ({
    boxIndex: index,
    bounds: { x: model.startx, y: model.starty, width: model.stopx - model.startx, height: model.stopy - model.starty },
  }));
}
```

### 测试策略

```typescript
describe('calculateLayout', () => {
  it('应计算简单消息布局（A->>B）')
  it('应计算嵌套循环布局（loop+alt）')
  it('应计算 central-connection 布局')
  it('应计算 note 布局（left of/right of/over）')
  it('应自适应画布尺寸（长文本 → 宽度增大）')
  it('应处理激活（activate/deactivate）')
  // P2-NEW-1 修复：有序数组验证
  it('应产出有序 participantLayouts（按 participants 顺序，bounds 非空）')
  it('应产出有序 messageLayouts（按 sequence 顺序，跳过块标记/activate/NOTE 信号）')
  it('messageLayouts 应正确跳过 NOTE 信号（P2-NEW-A：NOTE bounds 在 models.notes 中，不在 models.messages 中，跳过否则 renderIndex 错位）')
  it('应产出有序 noteLayouts（按 notes 顺序，bounds 非空）')
  it('应产出有序 boxLayouts（按 boxes 顺序，bounds 非空）')
  it('messageLayouts 应透传 messageType（含 central-connection 三种）')
  // P2-NEW-2 修复：canvasHeight 单一数据源验证
  it('canvasHeight 应在 mirrorActors=true 时包含 -boxMargin + bottomMarginAdj')
  it('canvasHeight 应在 mirrorActors=false 时不包含 -boxMargin + bottomMarginAdj')
  it('SequenceCanvas 应直接使用 layout.canvasHeight，不重复计算')
});
```

### v10 修订记录（B3.2 边界场景完整审查，2026-07-02）

**背景**：v9 循环验证仅覆盖 P2-2（未关闭 activation 兜底）。Task #54 推进 B3.4 前启动 B3.2 边界场景完整审查（架构审查 + 图论分析两个子 Agent 并行），发现 3 个设计未覆盖边界场景。用户决策：P2-NEW-1 立即修复（同 P2-2 流程）、P2-NEW-2 改为抛错、P3-NEW-1 立即删除死代码。

**修复1（P2-NEW-1）：未关闭 loop 兜底** — calculateLayout 新增阶段4.6（在阶段4.5 activation 兜底之后、阶段5 获取最终 bounds 之前）：
- 触发条件：loop 内无普通消息（loop 完全空，或仅含 activate/deactivate/note 不触发 insert 的消息），createLoop 初始化的 `stopy=undefined`、`stopx=undefined`、`startx=undefined` 未被 updateBounds 更新
- 兜底策略：遍历 models.loops，对 `stopy===undefined` 设为 `currentVerticalPos`，对 `stopx===undefined` 设为 `bounds.data.stopx ?? 0`，对 `startx===undefined` 设为 `bounds.data.startx ?? 0`
- 与 P2-2 一致：兜底逻辑放在 calculateLayout（单一职责），不污染 SequenceBounds

**修复2（P2-NEW-2）：endActivation 改为抛错** — B3.1 设计 `endActivation: ActivationModel | undefined`（对齐官方 mermaid 静默返回 undefined）违反 institution.md 第1.7条"程序错误不可包容"：
- 修改签名：返回类型从 `ActivationModel | undefined` 改为 `ActivationModel`
- 修改实现：找不到匹配时 `throw new Error('SequenceBounds.endActivation: no matching activation for actor "${message.from}"')`（对齐 addSectionToLoop 策略）
- 触发条件：当前 B2 输入下不会触发（B2 mapper 不重建 ACTIVE_END），B4.1 后可能触发

**修复3（P3-NEW-1）：删除 processMessages 中 ACTIVE_START/ACTIVE_END 死代码** — B3 渲染流程中是死代码：
- 触发原因：mapCanvasStateToAst 不重建 ACTIVE_START/ACTIVE_END 消息类型（注释明确说明），calculateLayout 接收的 ast.messages 不包含这两种类型
- 删除范围：processMessages 中 `if (msg.type === LINETYPE.ACTIVE_START)` 分支（line 478-493）和 `if (msg.type === LINETYPE.ACTIVE_END)` 分支（line 496-502）
- 同步清理：calculateActorWidths 中 `if (msg.type === LINETYPE.ACTIVE_START || msg.type === LINETYPE.ACTIVE_END) continue` 判断（line 237-239）— calculateActorWidths 只处理普通消息文本宽度，块标记已通过 isBlockSignal 跳过
- 测试影响：现有 ACTIVE_START/ACTIVE_END 边界测试（P2-2 验证用）改走 `+` 简写路径（msg.activate=true）触发 newActivation

### v11 修订记录（B3.4 central-connection 设计补充，2026-07-02）

**背景**：B3.4 marker 部分已实现并通过验证（292 tests 通过）。继续推进 central-connection 圆形节点渲染部分前，发现设计文档存在 12 处缺失/错误细节，需先补充完整再进入 TDD 实现。遵循 design-first.md "设计是契约，实现是填充"原则。

**用户决策点**（4 项，AskUserQuestion 已确认）：
1. **圆形 fill/stroke 样式**：选项A（`fill="#333" stroke="none"`，与消息线颜色一致 + 显式优于依赖默认值）
2. **autonumber 偏移量**：暂不实现（与现有 B3 渲染一致，未来扩展点保留）
3. **central-connection 自环渲染分支**：走 isSelfCall 半圆分支（与普通自环一致）
4. **CentralConnectionRender selected 状态**：需要（selected 时 fill 改为 #1890ff，与消息线一致）

**修复1（P1-NEW-3）：圆形 fill/stroke 样式错误**
- 原设计：`fill="white" stroke="black" strokeWidth={1}`（基于推测，无源码依据）
- 官方实际：`drawCircle` 未设置 fill/stroke（依赖 SVG 默认值 fill=black, stroke=none）
- 修订为：`fill={selected ? '#1890ff' : '#333'} stroke="none"`
- 理由：显式设置优于依赖默认值（institution.md "禁止 fallback 掩盖缺陷"）；与消息线 stroke 颜色统一便于 selected 状态处理

**修复2（P3-NEW-2）：autonumber 偏移量决策**
- 官方 sequenceRenderer.ts:309-358 在 autonumber 启用时调整圆形位置（`CENTRAL_CONNECTION_CIRCLE_OFFSET=16.5`）和消息线起止点（lineStartX/lineStopX 调整 -7.5/-5）
- 决策：暂不实现（用户确认）
- 理由：现有 B3 消息线渲染未实现 autonumber 偏移，central-connection 保持一致；未来扩展点：MessageRow 判断 `autonumber + isLeftToRight + isReverse` 调整

**修复3（P3-NEW-3）：不设置 width/height 属性**
- 官方 drawCircle 设置 `width=10, height=10`（SVG circle 无意义属性，circle 用 r 定义大小）
- 决策：不设置 width/height（对齐 SVG 标准）

**修复4（P1-NEW-4）：CentralConnectionRender 新增 selected prop**
- 原设计：无 selected prop（固定 fill 颜色）
- 修订：新增 `selected: boolean` prop
- selected 时 fill 改为 `#1890ff`（与消息线 selected 颜色一致）

**补充1：完整文件清单**
- 原清单只有 central-connection-render.tsx + arrow-markers.tsx
- 补充：message-row.tsx（修改：接入 CentralConnectionRender + deriveCentralConnectionType）+ index.ts（修改：导出新模块）

**补充2：完整接口签名**
- 原设计只有 CentralConnectionRenderProps 接口 + 组件伪代码（且 fill/stroke 错误）
- 补充完整签名：
  - `CentralConnectionType = 'forward' | 'reverse' | 'dual'` 类型
  - `CENTRAL_CONNECTION_TYPE_MAP` 映射表
  - `deriveCentralConnectionType(messageType): CentralConnectionType | null` 函数
  - `CentralConnectionRenderProps` 接口（含 selected）
  - `CentralConnectionRender` 组件
  - `CENTRAL_CIRCLE_RADIUS=5` / `DEFAULT_CIRCLE_FILL='#333'` / `SELECTED_CIRCLE_FILL='#1890ff'` 常量

**补充3：完整调用路径**
- 原设计无调用路径图
- 补充：SequenceCanvas → MessageRow → deriveCentralConnectionType + getArrowMarkerConfig + CentralConnectionRender 数据流转图

**补充4：MessageRow 接入细节**
- 原设计用 `<MessageLine ... />` 占位（伪代码，不对应实际 JSX）
- 补充实际 JSX 结构：
  - 普通消息分支（非自环）：line + text + CentralConnectionRender（条件渲染）
  - 自环分支（sourceX === targetX）：path（半圆） + text + CentralConnectionRender
- 渲染顺序：消息线（底） → 标签 → 圆形节点（顶，覆盖在消息线终点/起点上方）

**补充5：自环边界场景处理**
- 原设计：仅说明圆形位置，未明确消息线渲染分支
- 补充决策：走 isSelfCall 半圆分支（用户确认），与普通自环一致
- 渲染：半圆路径 + 标签 + CentralConnectionRender

**补充6：central-connection 消息线和标签渲染**
- 原设计：未明确是否仍渲染消息线和标签
- 补充决策：仍渲染消息线（line/path 元素，不渲染 marker）+ 标签（text 元素，位置与普通消息一致）

**补充7：设计约束补充**
- `CENTRAL_CONNECTION_TYPE_MAP` 不引入到 serializer 包（与 P0-2/P0-3 一致）
- `CENTRAL_CIRCLE_RADIUS` / `DEFAULT_CIRCLE_FILL` / `SELECTED_CIRCLE_FILL` 是渲染层常量，放在 central-connection-render.tsx（非 sequence-constants.ts）

**补充8：完整测试策略**
- 原设计：仅一句话"central-connection 三种类型渲染验证"
- 补充分层测试策略：
  - arrow-markers.test.tsx（已实现，39 tests 通过）
  - central-connection-render.test.tsx（待实现）：deriveCentralConnectionType 派生测试 + CentralConnectionRender 组件测试
  - components.test.tsx 扩展：MessageRow 接入测试（central-connection 渲染圆形节点 + 不渲染 marker + 自环走 isSelfCall 分支）

**修复5（P3-1，子 Agent 审查发现）：dual 圆形渲染顺序对齐官方**
- 原设计 JSX 顺序：`drawCircle(toX) + drawCircle(fromX)`（forward 在前，reverse 在后）
- 官方 sequenceRenderer.ts:368-371 顺序：`drawCircle(fromCenter) + drawCircle(toCenter)`（from 在前，to 在后）
- 修订 JSX 顺序：`drawCircle(fromX) + drawCircle(toX)`（reverse/dual 在前，forward/dual 在后）
- 视觉无影响（两圆位置不重叠；自环重叠但 fill 不透明），但严格"做最对的，对齐官方"原则下修正，使注释、JSX、官方源码三者一致

**修复6（P3-NEW-4，最终架构审查发现）：L2 子功能清单状态标签失实**
- 原 line 20-23 状态：B3.2/B3.3/B3.4 全部 `⏳`，与状态行 line 4 描述（已实现）矛盾
- 修订：B3.1 `✅ 已实现`、B3.2 `✅ 已实现`、B3.3 `✅ 已实现`、B3.4 `🟡 部分执行`（marker 已实现 + central-connection 待 TDD）

**修复7（P3-NEW-5，最终架构审查发现）：测试策略遗漏"仍渲染消息线"显式验证**
- 原测试策略 line 1593-1598 未列出"central-connection 仍渲染消息线"测试用例
- 修订：补充 `central-connection 类型仍渲染消息线（line/path 元素存在，验证 line 1385 决策"仍渲染消息线"）`

**最终架构审查**（2026-07-02，子 Agent 独立审查）：
- 检查项 28 项全部 PASS（A 文件清单 3 + B 接口签名 6 + C 调用路径 4 + D MessageRow 接入点 4 + E 边界场景 4 + F 官方源码对齐 5 + G 设计约束 3 + H 测试策略 4）
- 核心结论：设计文档 v11 补充完整、无架构缺陷、与现有代码接入点完全一致（接入点零偏差）、官方源码对齐完整、数据流转无断裂、边界场景覆盖完整、设计约束遵守
- 修复 2 项 P3（P3-NEW-4 状态标签 + P3-NEW-5 测试策略遗漏），P3-NEW-2 描述精度问题未来实现时再补充
- B3.4 central-connection 部分 TDD 实现已完成（2026-07-02）：Red 阶段 46 + 8 tests 全部失败 → Green 阶段 central-connection-render.tsx 创建 + message-row.tsx 接入 + index.ts 导出 → 348 tests 全部通过，typecheck 通过，状态升级为 [已执行]

---

## B3.3 7 层组件改造

### 状态
[已执行] — v9 设计补充完成 + 实现完成：8 个组件改造接收 layout prop（ParticipantRow/Lifeline/ActivationBar/MessageRow/NoteRow/BlockFrame/BoxFrame + SequenceCanvas 整合）；layout-constants 清理 14 项（12 常量 + 2 函数）保留 4 个渲染尺寸；252 tests 通过，循环验证通过（架构审查 [有条件通过]、图论分析 [通过]，无 P0/P1）；P2-2 修复（B3.2 设计偏差：未关闭 activation 兜底）已在 B3.2 同步修复

### 文件清单

| 文件路径 | 操作 | 职责 |
|---------|------|------|
| `packages/editor/src/sequence/sequence-canvas.tsx` | 修改 | 顶部调用 mapCanvasStateToAst + calculateLayout 产出 LayoutResult；canvasWidth/canvasHeight/viewBox 直接来自 layout（单一数据源）；删除 computeActivationRanges（改用 layout.models.activations）；删除原 canvasWidth/canvasHeight useMemo（重复计算） |
| `packages/editor/src/sequence/participant-row.tsx` | 修改 | 接收 layout prop（ActorLayout）；**P1-4 修复：mirrorActors=true 时渲染顶部 + 底部镜像两组**（底部镜像在 layout.bounds.stopy 位置，对称） |
| `packages/editor/src/sequence/lifeline.tsx` | 修改 | 接收 layout prop（ActorLayout.centerX + bottomY=bounds.stopy，生命线 y2 改为 bounds.stopy） |
| `packages/editor/src/sequence/activation-bar.tsx` | 修改 | 接收 ActivationModel（从 layout.models.activations 派生，删除 computeActivationRanges）；P1-2 修复：ActivationModel 无 width 字段，渲染坐标全部从 activation.startx/stopx/starty/stopy 派生 |
| `packages/editor/src/sequence/message-row.tsx` | 修改 | 接收 MessageLayoutItem + fromActorLayout + toActorLayout（messageType 从 layout 取，不再从 edge.data 读） |
| `packages/editor/src/sequence/note-row.tsx` | 修改 | 接收 NoteLayoutItem + participantLayout + overParticipantLayout（修复 over 跨参与者位置计算） |
| `packages/editor/src/sequence/block-frame.tsx` | 修改 | 接收 LoopModel（从 layout.models.loops 取，含 startx/stopx/starty/stopy/sections/title） |
| `packages/editor/src/sequence/box-frame.tsx` | 修改 | 接收 BoxLayoutItem（从 layout.boxLayouts 取） |
| `packages/editor/src/sequence/sequence-bounds.ts` | 修改 | **B3.1 遗漏修复（v9 发现）**：BoundsModels 接口新增 `activations: ActivationModel[]` 字段；createBoundsModels 初始化 activations=[]；newActivation 同步 push 到 models.activations（保留所有激活供渲染，endActivation 仍从私有栈弹出管理激活栈，不从 models.activations 弹出） |
| `packages/editor/src/sequence/layout-constants.ts` | 修改 | **v9 新增决策**：删除被 layout 取代的坐标常量与函数；保留渲染尺寸常量（详见"layout-constants 清理决策"） |
| `packages/editor/src/sequence/index.ts` | 修改 | 更新导出清单（删除已删除的常量） |

### 调用路径（数据流转图）

```
[业务数据源] GraphCanvasState (nodes/edges/metadata)
    │
    │ mapCanvasStateToAst(canvas) ← @mermaid2aichat/serializer（B2 已实现）
    ↓
[派生视图] SequenceAST (actors/messages/notes/boxes)
    │
    │ calculateLayout(ast) ← packages/editor/src/sequence/sequence-layout.ts（B3.2 已实现）
    ↓
[布局结果] LayoutResult
    ├── bounds: BoundsData              (startx/starty/stopx/stopy)
    ├── models: BoundsModels
    │   ├── actors: ActorModel[]        (id→startx/stopx/starty/stopy/width/height/description/box)
    │   ├── messages: MessageModel[]    (from/to/startx/stopx/starty/stopy/width/message/sequenceIndex/...)
    │   ├── notes: NoteModel[]          (startx/stopx/starty/stopy/message)
    │   ├── boxes: BoxModel[]           (startx/stopx/starty/stopy/fill/color/name/actorKeys)
    │   ├── loops: LoopModel[]          (startx/stopx/starty/stopy/title/sections/sectionTitles/fill)
    │   └── activations: ActivationModel[] (actor/startx/stopx/starty/stopy)  ← B3.1 遗漏修复：BoundsModels 新增字段
    ├── actors: Map<id, ActorLayout>    (x/y/width/height/centerX/centerY/bounds/bottomY)
    ├── participantLayouts: ParticipantLayoutItem[]  (按 ast.actors 顺序)
    ├── messageLayouts: MessageLayoutItem[]          (跳过非渲染信号，sequence=renderIndex)
    ├── noteLayouts: NoteLayoutItem[]                (按 ast.notes 顺序)
    ├── boxLayouts: BoxLayoutItem[]                 (按 ast.boxes 顺序)
    ├── canvasWidth/canvasHeight/viewBox             (单一数据源)
    ↓
[渲染层] SequenceCanvas 派生 → 传递 layout prop 给 8 个子组件
    ├── BoxFrame × N         (layout.boxLayouts[i] + layout.bounds.stopy)
    ├── BlockFrame × N       (layout.models.loops[i] + computeBlockDepth)
    ├── Lifeline × N         (layout.actors.get(id) + layout.bounds.stopy)
    ├── ActivationBar × N    (layout.models.activations[i] + layout.actors.get(actor))
    ├── MessageRow × N       (layout.messageLayouts[i] + layout.actors.get(from/to))
    ├── NoteRow × N          (layout.noteLayouts[i] + layout.actors.get(participantId))
    └── ParticipantRow × N   (layout.actors.get(id) + mirrorActors + layout.bounds.stopy)
```

### 跨模块调用点

| 调用点 | 来源 | 目标 | 跨包 |
|--------|------|------|------|
| mapCanvasStateToAst | SequenceCanvas | @mermaid2aichat/serializer | ✓ editor → serializer |
| calculateLayout | SequenceCanvas | packages/editor/src/sequence/sequence-layout.ts | ✗ 包内 |
| SEQUENCE_LAYOUT_CONFIG.mirrorActors | ParticipantRow | packages/editor/src/sequence/sequence-constants.ts | ✗ 包内 |
| LayoutResult 类型 | 各子组件 | packages/editor/src/sequence/sequence-layout.ts | ✗ 包内 |
| LoopModel/ActivationModel/MessageModel/NoteModel/BoxModel | 各子组件 | packages/editor/src/sequence/sequence-bounds.ts | ✗ 包内 |

### 接口签名（8 个组件完整 props）

#### 1. ParticipantRow

```typescript
interface ParticipantRowProps {
  /** 参与者节点数据（业务数据源，用于 label/participantType） */
  participant: MermaidNode;
  /** 参与者布局（来自 layout.actors.get(id)，含 x/y/width/height/centerX/centerY/bottomY） */
  layout: ActorLayout;
  /** 是否渲染底部镜像 actor（来自 SEQUENCE_LAYOUT_CONFIG.mirrorActors） */
  mirrorActors: boolean;
  /** 是否被选中 */
  selected: boolean;
  /** 点击选中回调 */
  onSelect: (id: string) => void;
  /** 双击编辑回调 */
  onEdit: (id: string) => void;
}
```

渲染逻辑（P1-1 修复：bottomY 从 ActorLayout.bottomY 取，不单独传 prop）：
- 顶部 actor：`transform=translate(layout.x, layout.y)`，宽=layout.width，高=layout.height
- 底部镜像 actor（mirrorActors=true）：`transform=translate(layout.x, layout.bottomY)`，宽高同顶部
  - layout.bottomY = calculateLayout 阶段4 设置的 footerActorTopY（对齐官方 drawActors(isFooter=true)）
  - 注意：layout.bottomY ≠ layout.bounds.stopy（后者含 maxActorHeight + boxMargin 推进，会比 bottomY 大约 75px）
- 文本：`participant.data.label`，居中在 layout.centerX/layout.centerY

#### 2. Lifeline

```typescript
interface LifelineProps {
  /** 参与者布局（含 centerX） */
  layout: ActorLayout;
  /** 生命线终点 Y 坐标（来自 layout.bounds.stopy，含 mirrorActors 推进） */
  bottomY: number;
  /** 是否被选中 */
  selected?: boolean;
}
```

渲染逻辑：
- `x1=x2=layout.centerX`
- `y1=layout.y + layout.height`（参与者框底部）
- `y2=bottomY`（生命线终点，含 mirrorActors 推进）

#### 3. ActivationBar

```typescript
interface ActivationBarProps {
  /** 激活模型（来自 layout.models.activations[i]，含 actor/startx/stopx/starty/stopy）
   *  P1-2 修复：ActivationModel 无 width 字段（见 sequence-bounds.ts:52-58），
   *  激活条宽度由 SEQUENCE_LAYOUT_CONFIG.activationWidth 在 newActivation 中编码为 startx/stopx，
   *  渲染时用 (stopx - startx) 派生 width，无需额外 actorLayout prop（单一数据源 = activation） */
  activation: ActivationModel;
  /** 是否被选中 */
  selected?: boolean;
}
```

渲染逻辑（P1-2 修复：删除冗余 actorLayout prop，全部从 activation 派生）：
- `x = activation.startx`
- `y = activation.starty`
- `width = activation.stopx - activation.startx`（等价于 SEQUENCE_LAYOUT_CONFIG.activationWidth）
- `height = activation.stopy - activation.starty`

#### 4. MessageRow

```typescript
interface MessageRowProps {
  /** 消息边数据（业务数据源，用于 id/label/sequence/activate/deactivate） */
  message: MermaidEdge;
  /** 消息布局项（来自 layout.messageLayouts[i]，含 bounds/sequence/messageType） */
  layout: MessageLayoutItem;
  /** 起始参与者布局（含 centerX） */
  fromActorLayout: ActorLayout;
  /** 目标参与者布局（含 centerX） */
  toActorLayout: ActorLayout;
  /** 是否被选中 */
  selected: boolean;
  /** 是否显示序号（autonumber，来自 metadata.autonumber） */
  showSequenceNumber: boolean;
  /** 点击选中回调 */
  onSelect: (id: string) => void;
  /** 双击编辑回调 */
  onEdit: (id: string) => void;
}
```

渲染逻辑：
- `sourceX = fromActorLayout.centerX`，`targetX = toActorLayout.centerX`
- `y = layout.bounds.y`（消息 Y 坐标，来自 layout）
- `messageType = layout.messageType`（不再从 edge.data.messageType 读，单一数据源 = layout）
- 自调用处理（source === target）：保持原半圆路径逻辑
- 激活指示（+/-）：仍从 message.data.activate/deactivate 读取（业务数据源）
- 序号显示：仍从 message.data.sequence 读取（业务数据源）

#### 5. NoteRow

```typescript
interface NoteRowProps {
  /** 注释信息（业务数据源，含 participantId/position/label/messageIndex） */
  note: SequenceNoteInfo;
  /** 注释在 notes 数组中的索引 */
  noteIndex: number;
  /** 注释布局项（来自 layout.noteLayouts[i]，含 bounds） */
  layout: NoteLayoutItem;
  /** 关联参与者布局（含 centerX/x/width） */
  participantLayout: ActorLayout;
  /** 是否被选中 */
  selected: boolean;
  /** 点击选中回调（传递 noteIndex） */
  onSelect: (noteIndex: number) => void;
}
```

渲染逻辑（P3-3 修复：删除 overParticipantLayout 冗余 prop，B4.x 支持 over 跨双参与者时再扩展）：
- `y = layout.bounds.y`（注释 Y 坐标，来自 layout）
- `noteX` 计算：
  - `position='left'`：`participantLayout.x - NOTE_WIDTH - 8`（注释框在参与者左侧）
  - `position='right'`：`participantLayout.x + participantLayout.width + 8`（注释框在参与者右侧）
  - `position='over'`（单参与者）：`participantLayout.centerX - NOTE_WIDTH / 2`
- 注释框宽度/高度仍用 NOTE_WIDTH/NOTE_HEIGHT 渲染尺寸常量
- **B4.x 扩展点**：当 SequenceNoteInfo 类型扩展支持 overParticipantId 时，新增 overParticipantLayout prop

#### 6. BlockFrame

```typescript
interface BlockFrameProps {
  /** 块信息（业务数据源，含 type/label/startMessage/endMessage） */
  block: SequenceBlockInfo;
  /** 块在 blocks 数组中的索引 */
  blockIndex: number;
  /** 循环模型（来自 layout.models.loops[i]，含 startx/stopx/starty/stopy/sections/title） */
  loopModel: LoopModel;
  /** 嵌套深度（从 layout.models.loops 派生，0=顶层） */
  depth: number;
  /** 是否被选中 */
  selected: boolean;
  /** 点击选中回调 */
  onSelect: (blockIndex: number) => void;
}
```

渲染逻辑（LoopModel.startx/stopx/stopy 类型为 `number | undefined`，渲染层统一 `?? 0` 收敛，与 SequenceCanvas 顶部 `bottomY = layout.bounds.stopy ?? 0` 策略一致；空块/未布局场景下 SVG 矩形退化为 0 尺寸，不抛错以保留块标签渲染）：
- `x = loopModel.startx ?? 0`
- `y = loopModel.starty - BLOCK_LABEL_HEIGHT`（starty 类型为 number，初始化为 verticalPos，无 undefined 风险）
- `width = (loopModel.stopx ?? 0) - (loopModel.startx ?? 0)`
- `height = (loopModel.stopy ?? 0) - loopModel.starty`
- 嵌套缩进：`depth * 6`（仍保留缩进视觉）
- section 分支标签：遍历 `loopModel.sections[]` + `loopModel.sectionTitles[]`，在每个 section y 位置渲染分支标签

#### 7. BoxFrame

```typescript
interface BoxFrameProps {
  /** Box 信息（业务数据源，含 id/name/color/actorKeys） */
  box: SequenceBoxInfo;
  /** Box 在 sequenceBoxes 数组中的索引 */
  boxIndex: number;
  /** Box 布局项（来自 layout.boxLayouts[i]，含 bounds） */
  layout: BoxLayoutItem;
  /** 框底部 Y 坐标（来自 layout.bounds.stopy，覆盖到生命线底部） */
  bottomY: number;
  /** 是否被选中 */
  selected: boolean;
  /** 点击选中回调 */
  onSelect: (boxIndex: number) => void;
}
```

渲染逻辑：
- `x = layout.bounds.x`，`y = layout.bounds.y - BOX_LABEL_HEIGHT`（标签条在框上方）
- `width = layout.bounds.width`
- `height = bottomY - layout.bounds.y`（延伸到生命线底部）

### SequenceCanvas 改造细节

```typescript
export function SequenceCanvas(props: SequenceCanvasProps) {
  // 业务数据源（不变）
  const [nodes, setNodes] = useState<MermaidNode[]>(syncCanvas.nodes);
  const [edges, setEdges] = useState<MermaidEdge[]>(syncCanvas.edges);
  const [metadata, setMetadata] = useState<GraphMetadata | undefined>(syncCanvas.metadata);

  // 构造 GraphCanvasState（用于 mapCanvasStateToAst 输入）
  const graphCanvas: GraphCanvasState = useMemo(() => ({
    diagramType: 'sequenceDiagram',
    nodes, edges, metadata,
  }), [nodes, edges, metadata]);

  // 派生 SequenceAST + LayoutResult（单一数据源）
  const ast = useMemo(() => mapCanvasStateToAst(graphCanvas), [graphCanvas]);
  const layout = useMemo(() => calculateLayout(ast), [ast]);

  // canvasWidth/canvasHeight/viewBox 直接来自 layout（删除原 useMemo 重复计算）
  const { canvasWidth, canvasHeight, viewBox } = layout;
  // P3-2 修复：bottomY 提取为顶部一次性变量（stopy 类型为 number | undefined，空图场景可能 undefined）
  // 与 calculateLayout 阶段6 的 (data.stopy ?? 0) 策略一致，避免在多处重复 ?? 0
  const bottomY = layout.bounds.stopy ?? 0;

  // 删除：computeActivationRanges（改用 layout.models.activations）
  // 删除：lastMessageY（改用 bottomY）
  // 删除：participantIndexMap（B3.3 改造后不再需要，各组件直接用 layout.actors.get(id)）
  // 保留：participants/blocks/notes/boxes（用于属性面板回调，业务数据源）
  // 保留：sortedEdges（用于 MessageRow 渲染遍历，业务数据源）

  // 消息布局查找性能优化（O(1) 查找）
  const messageLayoutMap = useMemo(() => {
    const m = new Map<number, MessageLayoutItem>();
    for (const item of layout.messageLayouts) m.set(item.sequence, item);
    return m;
  }, [layout.messageLayouts]);

  // 渲染：从 layout 派生各组件 props
  return (
    <svg
      width={canvasWidth}
      height={canvasHeight}
      viewBox={viewBox}
      style={{ display: 'block', background: '#fafafa' }}  // P3-4 修复：保留原 style
    >
      {/* 1. Box 分组框 */}
      {boxes.map((box, idx) => {
        const layoutItem = layout.boxLayouts[idx];
        if (!layoutItem) return null;
        return (
          <BoxFrame
            key={`box-${idx}`}
            box={box}
            boxIndex={idx}
            layout={layoutItem}
            bottomY={bottomY}
            selected={...}
            onSelect={handleSelectBox}
          />
        );
      })}

      {/* 2. Block 块结构框 */}
      {blocks.map((block, idx) => {
        const loopModel = layout.models.loops[idx];  // 从 layout.models.loops 取
        if (!loopModel) return null;
        const depth = computeBlockDepth(block, blocks);  // 保留：渲染层缩进控制，参数仍是 SequenceBlockInfo[]
        return (
          <BlockFrame
            key={`block-${idx}`}
            block={block}
            blockIndex={idx}
            loopModel={loopModel}
            depth={depth}
            selected={...}
            onSelect={handleSelectBlock}
          />
        );
      })}

      {/* 3. 生命线 */}
      {layout.participantLayouts.map((p) => {
        const actorLayout = layout.actors.get(p.participantId);
        if (!actorLayout) return null;
        return (
          <Lifeline
            key={`lifeline-${p.participantId}`}
            layout={actorLayout}
            bottomY={bottomY}
            selected={...}
          />
        );
      })}

      {/* 4. 激活条（P1-2 修复：删除 actorLayout prop，只用 activation） */}
      {layout.models.activations.map((activation, idx) => (
        <ActivationBar
          key={`activation-${idx}`}
          activation={activation}
          selected={false}
        />
      ))}

      {/* 5. 消息箭头 */}
      {sortedEdges.map((edge) => {
        const seq = typeof edge.data.sequence === 'number' ? edge.data.sequence : 0;
        const layoutItem = messageLayoutMap.get(seq);  // O(1) 查找
        if (!layoutItem) return null;
        const fromActorLayout = layout.actors.get(edge.source);
        const toActorLayout = layout.actors.get(edge.target);
        if (!fromActorLayout || !toActorLayout) return null;
        return (
          <MessageRow
            key={edge.id}
            message={edge}
            layout={layoutItem}
            fromActorLayout={fromActorLayout}
            toActorLayout={toActorLayout}
            selected={...}
            showSequenceNumber={autonumber}
            onSelect={handleSelectMessage}
            onEdit={handleEditMessage}
          />
        );
      })}

      {/* 6. 注释框（P3-3 修复：删除 overParticipantLayout prop） */}
      {notes.map((note, idx) => {
        const layoutItem = layout.noteLayouts[idx];
        if (!layoutItem) return null;
        const participantLayout = layout.actors.get(note.participantId);
        if (!participantLayout) return null;
        return (
          <NoteRow
            key={`note-${idx}`}
            note={note}
            noteIndex={idx}
            layout={layoutItem}
            participantLayout={participantLayout}
            selected={...}
            onSelect={handleSelectNote}
          />
        );
      })}

      {/* 7. 参与者框（顶层 + 底部镜像，P1-4 + P1-1 修复） */}
      {layout.participantLayouts.map((p) => {
        const actorLayout = layout.actors.get(p.participantId);
        if (!actorLayout) return null;
        const node = nodes.find((n) => n.id === p.participantId);
        if (!node) return null;
        return (
          <ParticipantRow
            key={p.participantId}
            participant={node}
            layout={actorLayout}  // P1-1 修复：bottomY 从 actorLayout.bottomY 取，不单独传 prop
            mirrorActors={SEQUENCE_LAYOUT_CONFIG.mirrorActors}
            selected={...}
            onSelect={handleSelectParticipant}
            onEdit={handleEditParticipant}
          />
        );
      })}
    </svg>
  );
}
```

**消息布局查找性能优化**：`messageLayoutMap`（SequenceCanvas 顶部构建的 `Map<sequence, MessageLayoutItem>`）将消息查找从 O(N) find 优化为 O(1) get。详见上方渲染伪代码。

### layout-constants 清理决策（v9 新增）

| 常量/函数 | 处理 | 理由 |
|----------|------|------|
| PARTICIPANT_TOP_Y | 删除 | 被 layout.y 取代 |
| PARTICIPANT_HEIGHT | 删除 | 被 layout.height 取代 |
| PARTICIPANT_WIDTH | 删除 | 被 layout.width 取代 |
| PARTICIPANT_SPACING | 删除 | 被 layout.actors 坐标取代 |
| PARTICIPANT_LEFT_PADDING | 删除 | 被 layout.actors 坐标取代 |
| PARTICIPANT_CENTER_Y | 删除 | 被 layout.centerY 取代 |
| PARTICIPANT_BOTTOM_Y | 删除 | 被 (layout.y + layout.height) 取代 |
| FIRST_MESSAGE_Y | 删除 | 被 layout.models.messages[i].starty 取代 |
| MESSAGE_ROW_HEIGHT | 删除 | 被 layout.models.messages 坐标取代 |
| LIFELINE_BOTTOM_PADDING | 删除 | 被 layout.bounds.stopy 取代 |
| ACTIVATION_BAR_WIDTH | 删除 | 被 (activation.stopx - activation.startx) 取代（P1-2 修复：ActivationModel 无 width 字段） |
| ACTIVATION_BAR_HEIGHT | 删除 | 被 (activation.stopy - activation.starty) 取代 |
| getParticipantX | 删除 | 被 layout.actors.get(id).centerX 取代 |
| getMessageY | 删除 | 被 layout.models.messages[i].starty 取代 |
| NOTE_WIDTH | 保留 | 注释框渲染尺寸（非布局坐标） |
| NOTE_HEIGHT | 保留 | 注释框渲染尺寸（非布局坐标） |
| BLOCK_LABEL_HEIGHT | 保留 | 块标签条高度（非布局坐标） |
| BLOCK_PADDING | 删除 | P2-3 修复：新设计用 loopModel.starty（已含 boxMargin 缩进），不再需要 BLOCK_PADDING |
| BOX_LABEL_HEIGHT | 保留 | Box 标签条高度（非布局坐标） |
| BOX_PADDING | 删除 | P3-1 修复：新设计用 layout.bounds.y（已含 boxTextMargin），不再需要 BOX_PADDING |

**index.ts 导出清单更新**：删除已删除常量的导出，仅保留 NOTE_WIDTH/NOTE_HEIGHT/BLOCK_LABEL_HEIGHT/BOX_LABEL_HEIGHT。

### 双数据源处理决策（v9 新增）

**问题1：metadata.participants vs ast.actors**
- 旧：metadata.participants → SequenceCanvas 渲染 participants
- 新：layout.participantLayouts（从 ast.actors 派生）→ 渲染
- **决策**：渲染统一用 layout.participantLayouts（单一数据源 = layout）；metadata.participants 仍用于属性面板回调（ParticipantEditor）和 sortedEdges 派生，业务数据源不变。ast 是派生视图，不是新业务数据源。
- **不变量**：metadata.participants 顺序 === layout.participantLayouts 顺序（mapCanvasStateToAst 保证）。顺序一致性是 B2 边界问题，B3.3 改造后通过删除 participantIndexMap 自动消解渲染层顺序依赖（详见问题4）。

**问题2：computeActivationRanges(edges) vs layout.models.activations**
- 旧：computeActivationRanges 从 edges 派生活动范围
- 新：layout.models.activations 已包含活动范围（calculateLayout 阶段3 processMessages 调用 newActivation 推入）
- **决策**：删除 computeActivationRanges 函数及其调用，ActivationBar 改用 layout.models.activations（单一数据源）

**问题3：participantIndexMap 删除（v9 新增）**
- 旧：participantIndexMap = Map<id, index>，用于根据 participantId 查找参与者索引，进而用 getParticipantX(idx) 计算 X 坐标
- 新：layout.actors.get(id) 直接返回 ActorLayout（含 centerX/x/width），无需中间索引查找
- **决策**：删除 participantIndexMap。B3.3 改造后各组件直接用 layout.actors.get(id) 查询布局，不再需要索引→坐标的间接层。这同时消解了问题1中"metadata.participants 顺序与 nodes 顺序不一致导致渲染错位"的风险（渲染不再依赖 participantIndexMap）

**问题4：computeBlockDepth(block, blocks) vs layout.models.loops**
- 旧：computeBlockDepth 从 blocks 派生深度
- 新：layout.models.loops 不含 depth 字段
- **决策（P2-1 修订）**：B3.3 保留 computeBlockDepth(block, blocks) 不变，参数仍是 SequenceBlockInfo[]。理由：
  1. computeBlockDepth 用 block.startMessage/endMessage（来自 SequenceBlockInfo）判断嵌套关系，属于渲染层缩进控制
  2. LoopModel 没有 startMessage/endMessage 字段（只有 startx/stopx/starty/stopy 等布局坐标），无法用 layout.models.loops 替代
  3. computeBlockDepth 与 layout 布局计算无关，保留原签名最干净

### 保留的交互逻辑（不变）

- 选中（handleSelectParticipant/Message/Note/Block/Box）
- 内联编辑（InlineEditor overlay + confirmParticipantEdit/confirmMessageEdit）
- 属性面板更新（handleUpdateParticipant/Message/Note/Block/Box）
- 添加参与者（handleAddParticipant）
- 键盘删除（useEffect keydown Delete/Backspace）
- 代码编辑（handleCodeChange + CodeConverter）
- 服务同步（useSyncedMermaidCode + emitCanvasChange）
- notifyUpdate（CanvasEmitter）

### 测试策略

- **单元测试**：各组件接收 layout prop 渲染正确坐标（snapshot 或断言 SVG 属性）
- **集成测试**：SequenceCanvas 端到端渲染（构造 GraphCanvasState → 验证 LayoutResult 传递到子组件）
- **交互回归测试**：选中/编辑/删除行为不变（验证回调触发、状态更新、notifyUpdate 调用）
- **mirrorActors 测试**：mirrorActors=true 时 ParticipantRow 渲染顶部 + 底部镜像两组
- **canvasHeight 单一数据源测试**：SequenceCanvas 不再重复计算 canvasHeight，直接使用 layout.canvasHeight

---

## B3.4 central-connection 渲染 + 箭头 marker 补全

### 状态
[已执行] — marker 部分已实现（策略B 多类型共用 marker：新增 4 个 marker 对齐官方 svgDraw.js:1944-2008，反向箭头 top/bottom 反转对齐 sequenceRenderer.ts:606-624；新增 arrow-markers.tsx 集中管理 9 个 marker 定义 + getArrowMarkerConfig 映射；改造 sequence-canvas.tsx 引用 SequenceArrowMarkers，改造 message-row.tsx 删除 getArrowMarkerId 改用 getArrowMarkerConfig，line/path 同时设置 markerStart + markerEnd）；central-connection 圆形节点渲染部分已实现（v11 TDD 全流程：Red 阶段 central-connection-render.test.tsx 46 tests + components.test.tsx 扩展 8 个 MessageRow 接入测试；Green 阶段新增 central-connection-render.tsx 集中管理派生映射 CENTRAL_CONNECTION_TYPE_MAP + deriveCentralConnectionType + CentralConnectionRender 渲染组件，圆形 r=5 对齐官方 sequenceRenderer.ts:322，fill="#333"/stroke="none" 显式优于官方默认值，selected 时 fill="#1890ff"，dual 类型渲染顺序对齐官方 sequenceRenderer.ts:368-371 先 from 后 to；改造 message-row.tsx 普通 + 自环两分支在 text 后条件渲染 CentralConnectionRender 顶层覆盖；348 tests 通过，typecheck 通过）

### 文件清单

| 文件路径 | 操作 | 职责 |
|---------|------|------|
| `packages/editor/src/sequence/central-connection-render.tsx` | 新增 | CentralConnectionRender 组件 + CENTRAL_CONNECTION_TYPE_MAP + deriveCentralConnectionType |
| `packages/editor/src/sequence/arrow-markers.tsx` | 已实现 | 完整 9 个箭头 marker 定义 + getArrowMarkerConfig（B3.4 marker 部分） |
| `packages/editor/src/sequence/message-row.tsx` | 修改 | 接入 CentralConnectionRender + deriveCentralConnectionType（条件渲染圆形节点） |
| `packages/editor/src/sequence/index.ts` | 修改 | 导出 CentralConnectionRender + deriveCentralConnectionType + CentralConnectionType 类型 |

### 实现要点

**central-connection 圆形节点**（对齐官方 sequenceRenderer.ts:318-372 drawCircle 实现）：

**P1-NEW-2/P1-2 修复**：
- 圆形半径 r=5（官方 sequenceRenderer.ts:322 `r: 5`），不是 CENTRAL_CONNECTION_CIRCLE_OFFSET=16.5（后者是 autonumber 启用时的圆心 x 偏移量，非半径）
- 接口接收 fromX 和 toX 两个圆形位置（官方 forward 在 toCenter 画圆、reverse 在 fromCenter 画圆、dual 在 fromCenter+toCenter 各画一个圆，sequenceRenderer.ts:362-371）
- 移除 dual 的"内圈黑色填充"实现（官方无此实现，dual 是两个独立圆形）

**P1-NEW-3 修复（v11 修订）：圆形 fill/stroke 样式**
- 当前设计错误（基于推测）："白色填充+黑色描边"（`fill="white" stroke="black" strokeWidth={1}`）
- 官方实际实现：`drawCircle` 未设置 fill/stroke，依赖 SVG 默认值（fill=black, stroke=none）
- 修订决策（用户确认）：显式 `fill="#333" stroke="none"`
  - `fill="#333"` 与消息线 stroke 颜色一致（项目内颜色统一）
  - `stroke="none"` 不描边（对齐官方渲染视觉）
  - selected 时改为 `fill="#1890ff"`（与消息线 selected 颜色一致）
- 理由：显式设置优于依赖默认值（institution.md "禁止 fallback 掩盖缺陷"），与消息线颜色统一便于 selected 状态处理

**P3-NEW-2 决策（v11 修订）：autonumber 偏移量暂不实现**
- 官方 sequenceRenderer.ts:309-358 在 autonumber 启用时调整圆形位置（`CENTRAL_CONNECTION_CIRCLE_OFFSET=16.5`）和消息线起止点（lineStartX/lineStopX 调整 -7.5/-5）
- 决策：暂不实现（用户确认）
- 理由：现有 B3 消息线渲染未实现 autonumber 偏移，central-connection 保持一致；如需对齐官方渲染，可在后续阶段统一处理 autonumber 偏移逻辑
- 未来扩展点：MessageRow 判断 `autonumber + isLeftToRight + isReverse` 调整圆形位置和消息线起止点

**P3-NEW-3 决策（v11 修订）：不设置 width/height 属性**
- 官方 drawCircle 设置 `width=10, height=10`（SVG circle 无意义属性，circle 用 r 定义大小）
- 决策：不设置 width/height（对齐 SVG 标准）

**P1-NEW-4 决策（v11 修订）：CentralConnectionRender 需要 selected 状态**
- 决策：需要 selected prop（用户确认）
- selected 时 fill 改为 `#1890ff`（与消息线 selected 颜色一致）
- 理由：选中视觉反馈完整，与消息线 selected 状态一致

### 接口签名

**central-connection-render.tsx 完整接口签名**：

```typescript
import type { SequenceArrowType } from '@mermaid2aichat/serializer';

// ============================================================
// 常量
// ============================================================

/** 圆形半径（对齐官方 sequenceRenderer.ts:322 r: 5） */
const CENTRAL_CIRCLE_RADIUS = 5;

/** 默认圆形填充颜色（与消息线 stroke 颜色一致） */
const DEFAULT_CIRCLE_FILL = '#333';

/** 选中时圆形填充颜色（与消息线 selected 颜色一致） */
const SELECTED_CIRCLE_FILL = '#1890ff';

// ============================================================
// 类型定义
// ============================================================

/** central-connection 渲染类型（由 messageType 派生，对齐官方 msg.centralConnection） */
export type CentralConnectionType = 'forward' | 'reverse' | 'dual';

// ============================================================
// 派生函数
// ============================================================

/** messageType → central-connection 渲染类型映射表（P2-NEW-3 修复）
 *
 * 单一数据源 = messageType，不新增 centralConnection 字段到 CanvasState/edge.data
 * 与 B2 ARROW_SYNTAX 直接映射一致，与 P0-2/P0-3 修复决策一致
 */
const CENTRAL_CONNECTION_TYPE_MAP: Partial<Record<SequenceArrowType, CentralConnectionType>> = {
  'central-connection': 'forward',
  'central-connection-reverse': 'reverse',
  'central-connection-dual': 'dual',
};

/** 根据 messageType 派生 central-connection 渲染类型
 *
 * @returns 'forward' | 'reverse' | 'dual'（central-connection 三种类型）或 null（其他 26 种类型）
 */
export function deriveCentralConnectionType(
  messageType: SequenceArrowType,
): CentralConnectionType | null {
  return CENTRAL_CONNECTION_TYPE_MAP[messageType] ?? null;
}

// ============================================================
// 渲染组件
// ============================================================

/** CentralConnectionRender Props */
export interface CentralConnectionRenderProps {
  /** 消息线起点 x（source actor 中心，对应官方 fromCenter） */
  fromX: number;
  /** 消息线终点 x（target actor 中心，对应官方 toCenter） */
  toX: number;
  /** 消息线 y 坐标（圆形 cy，对应官方 lineStartY） */
  y: number;
  /** central-connection 渲染类型（由 messageType 派生） */
  type: CentralConnectionType;
  /** 是否被选中（P1-NEW-4：selected 时 fill 改为 #1890ff） */
  selected: boolean;
}

/** CentralConnectionRender — central-connection 圆形节点渲染组件
 *
 * 单一职责：在指定 cx 位置渲染圆形节点（fill=#333 stroke=none，selected 时 fill=#1890ff）
 *
 * 渲染逻辑（对齐官方 sequenceRenderer.ts:361-372 switch (msg.centralConnection)）：
 *   - forward: drawCircle(toX) → 在 toX 位置画一个圆
 *   - reverse: drawCircle(fromX) → 在 fromX 位置画一个圆
 *   - dual: drawCircle(fromX) + drawCircle(toX) → 画两个独立圆形
 */
export function CentralConnectionRender({ fromX, toX, y, type, selected }: CentralConnectionRenderProps) {
  const fill = selected ? SELECTED_CIRCLE_FILL : DEFAULT_CIRCLE_FILL;
  const drawCircle = (cx: number) => (
    <circle
      cx={cx}
      cy={y}
      r={CENTRAL_CIRCLE_RADIUS}
      fill={fill}
      stroke="none"
    />
  );

  return (
    <g>
      {/* 渲染顺序对齐官方 sequenceRenderer.ts:368-371：
          - forward: drawCircle(toX)
          - reverse: drawCircle(fromX)
          - dual: drawCircle(fromX) + drawCircle(toX)（先 from 后 to，对齐官方） */}
      {(type === 'reverse' || type === 'dual') && drawCircle(fromX)}
      {(type === 'forward' || type === 'dual') && drawCircle(toX)}
    </g>
  );
}
```

### 调用路径

**完整数据流路径**（SequenceCanvas → MessageRow → CentralConnectionRender）：

```
SequenceCanvas
  └─ sortedEdges.map(edge => {
       const layout = messageLayoutMap.get(edge.data.sequence);
       const fromActorLayout = layout.actors.get(edge.source);
       const toActorLayout = layout.actors.get(edge.target);
       return <MessageRow
         message={edge}
         layout={layout}
         fromActorLayout={fromActorLayout}
         toActorLayout={toActorLayout}
         selected={...}
         ...
       />;
     })

MessageRow
  ├─ deriveCentralConnectionType(layout.messageType) → CentralConnectionType | null
  │    （central-connection 三种类型返回 'forward'/'reverse'/'dual'，其他 26 种返回 null）
  ├─ getArrowMarkerConfig(layout.messageType) → ArrowMarkerConfig
  │    （central-connection 三种类型返回空对象 {}，不渲染 markerStart/markerEnd）
  ├─ <line> 或 <path>（消息线，markerStart/markerEnd 都为 undefined）
  ├─ <text>（标签，位置与普通消息一致）
  └─ {centralType && (
        <CentralConnectionRender
          fromX={fromActorLayout.centerX}
          toX={toActorLayout.centerX}
          y={layout.bounds.y}
          type={centralType}
          selected={selected}
        />
      )}
```

**渲染顺序**（z-index 从底到顶）：
1. 消息线（line/path 元素）
2. 标签（text 元素）
3. 圆形节点（CentralConnectionRender，覆盖在消息线终点/起点上方）

### MessageRow 接入细节

**改造点**（message-row.tsx）：

1. **导入**：`import { CentralConnectionRender, deriveCentralConnectionType } from './central-connection-render.js';`

2. **派生 centralType**：
   ```typescript
   const centralType = deriveCentralConnectionType(messageType);
   ```

3. **JSX 结构**（实际结构，非伪代码）：

   **普通消息分支**（非自环，sourceX !== targetX）：
   ```tsx
   <g onClick={handleClick} onDoubleClick={handleDoubleClick} style={{ cursor: 'pointer' }}>
     <line
       x1={sourceX} y1={y} x2={targetX} y2={y}
       stroke={stroke} strokeWidth={...} strokeDasharray={...}
       markerStart={markerConfig.markerStart}
       markerEnd={markerConfig.markerEnd}
     />
     <text x={labelX} y={labelY} textAnchor="middle" fontSize={12} fill={...}>
       {sequenceLabel}{displayLabel}
     </text>
     {centralType && (
       <CentralConnectionRender
         fromX={sourceX} toX={targetX} y={y}
         type={centralType} selected={selected}
       />
     )}
   </g>
   ```

   **自环分支**（sourceX === targetX，包括 central-connection 自环 `A -->() A`）：
   - 决策：走 isSelfCall 半圆分支（用户确认）
   - 半圆路径 + 标签 + CentralConnectionRender（圆形节点覆盖在 actor 中心）
   ```tsx
   <g onClick={...} onDoubleClick={...} style={{ cursor: 'pointer' }}>
     <path d={半圆路径} fill="none" stroke={stroke} ... markerStart={...} markerEnd={...} />
     <text x={sourceX + 30} y={y - 4} fontSize={12} fill={...}>
       {sequenceLabel}{displayLabel}
     </text>
     {centralType && (
       <CentralConnectionRender
         fromX={sourceX} toX={targetX} y={y}
         type={centralType} selected={selected}
       />
     )}
   </g>
   ```
   - 自环时 fromX === toX，圆形节点位置与 actor 中心重叠（视觉边界场景可接受，不抛错）

### central-connection 类型的消息线和标签渲染

**消息线渲染**（决策：仍渲染消息线）：
- 仍渲染 line/path 元素（与普通消息一致）
- 消息线方向：从 fromX 到 toX（与普通消息一致）
- 消息线 marker：getArrowMarkerConfig 返回空对象（不渲染 markerStart/markerEnd）
- 圆形节点覆盖在消息线终点（forward）或起点（reverse）或两端（dual）上方

**标签渲染**（决策：仍渲染标签）：
- 仍渲染 text 元素（与普通消息一致）
- 标签位置：箭头中点上方（与普通消息一致）
- central-connection 类型仍可带标签（如 `A -(text)-> B`）

### 自环边界场景处理

**central-connection 自环 `A -->() A`**（fromX === toX，source === target === 'A'）：
- 决策：走 isSelfCall 半圆分支（用户确认），与普通自环一致
- 渲染：半圆路径 + 标签 + CentralConnectionRender
- 圆形节点位置：
  - forward 类型：在 toX 位置画一个圆（与 actor A 中心重叠）
  - reverse 类型：在 fromX 位置画一个圆（与 actor A 中心重叠）
  - dual 类型：在 fromX 和 toX 位置各画一个圆（实际两个圆完全重叠，视觉上仍为一个圆）
- 不抛错，视觉边界场景可接受

### 设计约束

- `CENTRAL_CONNECTION_TYPE_MAP` 是渲染层派生映射，不引入到 serializer 包的类型定义，与 P0-2/P0-3 修复决策一致——central-connection 三种类型通过 `messageType` 直接表达，不新增 `centralConnection` 字段
- `CENTRAL_CIRCLE_RADIUS` / `DEFAULT_CIRCLE_FILL` / `SELECTED_CIRCLE_FILL` 是渲染层常量（非布局层），放在 central-connection-render.tsx，不放入 sequence-constants.ts

**箭头 marker 补全**（v10 修订：策略B + 4 个新增 marker，2026-07-02）：

**marker 策略**（策略B：多类型共用 marker）：
- 同一 marker 覆盖 solid/dotted 两种线型，线型由 `stroke-dasharray` 控制（与当前实现一致）
- 正向箭头用 `marker-end`，反向箭头用 `marker-start`（`orient="auto-start-reverse"` 确保方向正确）
- central-connection 三种类型由 CentralConnectionRender 渲染圆形节点，**不使用 marker**（从 marker 补全中移除）

**marker 总览**（9 个 marker 覆盖 26 种箭头类型，3 种 central-connection 不使用 marker）：

| marker id | 状态 | 覆盖的 SequenceArrowType |
|-----------|------|--------------------------|
| seq-arrow-filled | 现有 | solid-arrow, dotted-arrow |
| seq-arrow-open | 现有 | solid-open, dotted-open |
| seq-arrow-cross | 现有 | solid-cross, dotted-cross |
| seq-arrow-point | 现有 | solid-point, dotted-point |
| seq-arrow-bidirectional | 现有 | bidirectional-solid, bidirectional-dotted |
| seq-arrow-solid-top | **新增** | solid-top, solid-top-dotted, solid-arrow-bottom-reverse, solid-arrow-bottom-reverse-dotted |
| seq-arrow-solid-bottom | **新增** | solid-bottom, solid-bottom-dotted, solid-arrow-top-reverse, solid-arrow-top-reverse-dotted |
| seq-arrow-stick-top | **新增** | stick-top, stick-top-dotted, stick-arrow-bottom-reverse, stick-arrow-bottom-reverse-dotted |
| seq-arrow-stick-bottom | **新增** | stick-bottom, stick-bottom-dotted, stick-arrow-top-reverse, stick-arrow-top-reverse-dotted |

**4 个新增 marker 的 SVG 定义**（对齐官方 mermaid `svgDraw.js` line 1944-2008，refX/refY/markerWidth/markerHeight/orient/path 完全对齐官方源码）：

```typescript
// 1. seq-arrow-solid-top（对齐官方 insertSolidTopArrowHead）
// 覆盖：solid-top（marker-end）、solid-arrow-bottom-reverse（marker-start）
// 形状：三角形，底部水平边（箭头尖在右侧顶部）
<marker
  id="seq-arrow-solid-top"
  refX={7.9} refY={7.25}
  markerWidth={12} markerHeight={12}
  orient="auto-start-reverse"
  markerUnits="userSpaceOnUse"
>
  <path d="M 0 0 L 10 8 L 0 8 z" fill="#333" />
</marker>

// 2. seq-arrow-solid-bottom（对齐官方 insertSolidBottomArrowHead）
// 覆盖：solid-bottom（marker-end）、solid-arrow-top-reverse（marker-start）
// 形状：三角形，顶部水平边（箭头尖在右侧底部）
<marker
  id="seq-arrow-solid-bottom"
  refX={7.9} refY={0.75}
  markerWidth={12} markerHeight={12}
  orient="auto-start-reverse"
  markerUnits="userSpaceOnUse"
>
  <path d="M 0 0 L 10 0 L 0 8 z" fill="#333" />
</marker>

// 3. seq-arrow-stick-top（对齐官方 insertStickTopArrowHead）
// 覆盖：stick-top（marker-end）、stick-arrow-bottom-reverse（marker-start）
// 形状：单条斜线（左上到右下），非填充三角形
<marker
  id="seq-arrow-stick-top"
  refX={7.5} refY={7}
  markerWidth={12} markerHeight={12}
  orient="auto-start-reverse"
  markerUnits="userSpaceOnUse"
>
  <path d="M 0 0 L 7 7" stroke="black" strokeWidth={1.5} fill="none" />
</marker>

// 4. seq-arrow-stick-bottom（对齐官方 insertStickBottomArrowHead）
// 覆盖：stick-bottom（marker-end）、stick-arrow-top-reverse（marker-start）
// 形状：单条斜线（左下到右上），非填充三角形
<marker
  id="seq-arrow-stick-bottom"
  refX={7.5} refY={0}
  markerWidth={12} markerHeight={12}
  orient="auto-start-reverse"
  markerUnits="userSpaceOnUse"
>
  <path d="M 0 7 L 7 0" stroke="black" strokeWidth={1.5} fill="none" />
</marker>
```

**反向箭头 top/bottom 反转说明**（关键设计点）：
- `solid-arrow-top-reverse` 使用 `seq-arrow-solid-bottom` marker（marker-start）— 反向时"top"对应底部箭头
- `solid-arrow-bottom-reverse` 使用 `seq-arrow-solid-top` marker（marker-start）— 反向时"bottom"对应顶部箭头
- stick 系列同理
- 这是官方 mermaid sequenceRenderer.ts line 606-624 的既定逻辑，非本项目设计偏差

**getArrowMarkerConfig 接口签名**（扩展 getArrowMarkerId，返回 marker-end + marker-start 配置）：

```typescript
/**
 * 箭头 marker 配置（marker-end + marker-start）
 *
 * 扩展点：原 getArrowMarkerId 只返回 marker-end url，无法表达反向箭头（marker-start）
 *   新增 getArrowMarkerConfig 返回 { markerEnd?, markerStart? } 配置
 *   central-connection 三种类型返回空对象（CentralConnectionRender 渲染圆形节点，不使用 marker）
 *
 * 策略B：solid/dotted 共用 marker，线型由调用方通过 stroke-dasharray 控制
 */
interface ArrowMarkerConfig {
  /** 结束端点 marker url（正向箭头） */
  markerEnd?: string;
  /** 起始端点 marker url（反向箭头、双向箭头起点） */
  markerStart?: string;
}

function getArrowMarkerConfig(messageType: SequenceArrowType): ArrowMarkerConfig {
  switch (messageType) {
    // === 基本箭头（marker-end）===
    case 'solid-arrow': case 'dotted-arrow':
      return { markerEnd: 'url(#seq-arrow-filled)' };
    case 'solid-open': case 'dotted-open':
      return { markerEnd: 'url(#seq-arrow-open)' };
    case 'solid-cross': case 'dotted-cross':
      return { markerEnd: 'url(#seq-arrow-cross)' };
    case 'solid-point': case 'dotted-point':
      return { markerEnd: 'url(#seq-arrow-point)' };
    // === 双向箭头（marker-start + marker-end）===
    case 'bidirectional-solid': case 'bidirectional-dotted':
      return { markerStart: 'url(#seq-arrow-bidirectional)', markerEnd: 'url(#seq-arrow-filled)' };
    // === 异步箭头-正向（marker-end）===
    case 'solid-top': case 'solid-top-dotted':
      return { markerEnd: 'url(#seq-arrow-solid-top)' };
    case 'solid-bottom': case 'solid-bottom-dotted':
      return { markerEnd: 'url(#seq-arrow-solid-bottom)' };
    case 'stick-top': case 'stick-top-dotted':
      return { markerEnd: 'url(#seq-arrow-stick-top)' };
    case 'stick-bottom': case 'stick-bottom-dotted':
      return { markerEnd: 'url(#seq-arrow-stick-bottom)' };
    // === 异步箭头-反向（marker-start，top/bottom 反转）===
    case 'solid-arrow-top-reverse': case 'solid-arrow-top-reverse-dotted':
      return { markerStart: 'url(#seq-arrow-solid-bottom)' };
    case 'solid-arrow-bottom-reverse': case 'solid-arrow-bottom-reverse-dotted':
      return { markerStart: 'url(#seq-arrow-solid-top)' };
    case 'stick-arrow-top-reverse': case 'stick-arrow-top-reverse-dotted':
      return { markerStart: 'url(#seq-arrow-stick-bottom)' };
    case 'stick-arrow-bottom-reverse': case 'stick-arrow-bottom-reverse-dotted':
      return { markerStart: 'url(#seq-arrow-stick-top)' };
    // === central-connection（圆形节点，不使用 marker）===
    case 'central-connection': case 'central-connection-reverse': case 'central-connection-dual':
      return {};
    default:
      throw new Error(`getArrowMarkerConfig: unknown messageType "${String(messageType)}"`);
  }
}
```

**marker 渲染层归属**（arrow-markers.tsx 新文件）：
- 新增 `packages/editor/src/sequence/arrow-markers.tsx`，导出 `SequenceArrowMarkers` 组件
- 渲染全部 9 个 marker（5 现有 + 4 新增）的 SVG `<defs>` 定义
- `SequenceCanvas` 删除现有 5 个 marker 的内联定义（line 661-719），改为 `<SequenceArrowMarkers />` 引用
- 单一职责：marker 定义集中在 arrow-markers.tsx，sequence-canvas.tsx 只负责布局

**getArrowMarkerId 废弃策略**：
- 删除 `message-row.tsx` 中 `getArrowMarkerId` 函数（仅返回 marker-end，无法表达反向箭头）
- 改用 `getArrowMarkerConfig`（返回 { markerEnd?, markerStart? }）
- `MessageRow` 组件从 `getArrowMarkerId(messageType)` 改为 `getArrowMarkerConfig(messageType)`，line 元素同时设置 `markerStart` 和 `markerEnd` 属性

### 测试策略

**B3.4 测试分层**（marker + central-connection 全部实现，348 tests 通过）：

#### 1. arrow-markers.test.tsx（已实现，39 tests 通过）
- getArrowMarkerConfig 映射测试：29 种 SequenceArrowType 全覆盖
  - 8 基本箭头（marker-end）+ 2 双向（marker-start + marker-end）
  - 8 异步正向（marker-end）+ 8 异步反向（marker-start，top/bottom 反转）
  - 3 central-connection（空对象，不使用 marker）
  - 未知类型抛错
- SequenceArrowMarkers 组件测试：9 个 marker 渲染 + 4 个新增 marker SVG 属性验证

#### 2. central-connection-render.test.tsx（已实现，46 tests 通过）
- **deriveCentralConnectionType 派生测试**：
  - `central-connection` → `'forward'`
  - `central-connection-reverse` → `'reverse'`
  - `central-connection-dual` → `'dual'`
  - 其他 26 种 SequenceArrowType → `null`（覆盖完整性验证）
- **CentralConnectionRender 组件测试**：
  - forward 类型：在 toX 位置渲染 1 个圆形（circle cx=toX）
  - reverse 类型：在 fromX 位置渲染 1 个圆形（circle cx=fromX）
  - dual 类型：在 fromX 和 toX 位置各渲染 1 个圆形（共 2 个 circle）
  - 圆形 SVG 属性：`r=5`、`fill="#333"`（默认）、`stroke="none"`
  - selected 状态：`fill="#1890ff"`
  - 自环边界场景（fromX === toX）：forward/reverse/dual 三种类型渲染正确
- **MessageRow 接入测试**（在 components.test.tsx 中扩展）：
  - central-connection 三种类型渲染圆形节点（circle 元素存在）
  - 其他 26 种 SequenceArrowType 不渲染圆形节点（circle 元素不存在）
  - central-connection 类型仍渲染消息线（line/path 元素存在，验证 line 1385 决策"仍渲染消息线"）
  - central-connection 类型不渲染 marker（line/path 元素无 markerStart/markerEnd 属性）
  - central-connection 自环走 isSelfCall 半圆分支（path 元素 + circle 元素）
  - central-connection 类型仍渲染标签（text 元素存在）

#### 3. 测试覆盖完整性
- 单元测试：deriveCentralConnectionType + CentralConnectionRender 组件
- 集成测试：MessageRow 接入 CentralConnectionRender（在 components.test.tsx 中扩展）
- 策略B 线型验证（solid/dotted 共用 marker，stroke-dasharray 控制线型）— 已在 arrow-markers.test.tsx 覆盖

---

## L2 评审记录

### v1 评审（2026-07-01 05:38）

**评审结论**：✅ 通过

**评审检查点**：
- [x] B3.1-B3.4 文件清单已明确
- [x] 依赖链顺序正确（B3.1→B3.2→B3.3→B3.4）
- [x] 每个 L2 可独立验证（各有测试文件）
- [x] 接口签名已定义（SequenceBounds + calculateLayout + measureTextWidth + CentralConnectionRender）
- [x] L1 决策在 L2 中正确落实
- [x] 保留 Stage 7 架构（交互逻辑不变）

**修订历史**：
- v1（05:38）：L2 细化完成，4 个子功能按依赖链顺序定义
- v2（P1-2/P1-4/P2-1 修复）：B3.1 补充 saveVerticalPos 死代码移除分析；B3.3 ParticipantRow mirrorActors 渲染 + canvasHeight 公式；B3.2 text-measure 移除 fallback
- v3（P2-NEW-1/P2-NEW-2/P2-NEW-3 修复）：
  - P2-NEW-1：B3.2 LayoutResult 接口补充 participantLayouts/messageLayouts/noteLayouts/boxLayouts 有序数组定义 + buildXxxLayouts 派生逻辑
  - P2-NEW-2：B3.2 calculateLayout 统一 canvasHeight 计算（考虑 mirrorActors），B3.3 SequenceCanvas 移除重复计算，直接使用 layout.canvasHeight（单一数据源）
  - P2-NEW-3：B3.4 补充 messageType → CentralConnectionRender.type 派生映射（CENTRAL_CONNECTION_TYPE_MAP），不新增 centralConnection 字段，与 P0-2/P0-3 一致
- v4（P2-NEW-A 修复）：buildMessageLayouts 跳过条件补充 NOTE 类型信号（isNoteSignal），防止 NOTE 信号导致 renderIndex 错位（NOTE bounds 在 models.notes 中，不在 models.messages 中）
- v5（额外验证子 Agent 反馈修复）：
  - P1-NEW-2/P1-2：B3.4 CentralConnectionRender 修复——圆形半径 r=5（非 16.5，后者是 autonumber 偏移量）；接口改为接收 fromX/toX 两个圆形位置（对齐官方 forward→toCenter/reverse→fromCenter/dual→两者各画一个圆）；移除 dual 的"内圈黑色填充"错误实现；MessageRow 传入 fromActorLayout.centerX 和 toActorLayout.centerX
  - P1-3：B3 L1 MessageModel 接口字段补全（from/to/fromBounds/toBounds/width/height/wrap/sequenceIndex/sequenceVisible/id）；newActivation 签名补全 actors Map 参数；endActivation 签名改为 Pick<MessageModel, 'from'>
  - P2-1：ActorLayout 接口补全 bottomY 字段（mirror actors 渲染用）
  - P2-2：calculateLayout 阶段4 maxActorHeight 改为从 actorLayouts 派生实际渲染高度最大值（消除"简化：使用默认值"过渡期代码注释）
  - P2-3：addSectionToLoop 参数类型澄清（msg 对象含 message 字段，与官方一致；内部推入 message.message 字符串到 sectionTitles，对齐 LoopModel.sectionTitles: string[] 类型）
  - P3-2：buildParticipantLayouts 改为遍历 ast.actors（非 Map 迭代顺序），确保顺序严格对齐 participants 定义顺序
  - P3-NEW-5：buildMessageLayouts 添加 renderIndex === edge.data.sequence 一致性说明（都是真实消息的连续索引，拖拽落点计算可直接对应）
  - LoopModel 接口字段补全（对齐官方 createLoop 返回值）：title/wrap/width/height/fill/sections/sectionTitles 完整定义；sections 结构对齐官方 { y, height }[]
- v6（B3.1 实现期设计偏差修订，2026-07-02）：
  - SequenceLayoutConfig 类型从 `typeof SEQUENCE_LAYOUT_CONFIG` 改为 interface（readonly number 字段）—— 原类型过于严格，无法注入测试配置
  - BoundsData 字段类型从 `number` 改为 `number | undefined`（对齐官方 init 后 undefined 初始状态）
  - updateVal 方法签名从 `<T>(obj, key: keyof T, ...)` 改为 `<T, K extends keyof T>(obj, key: K, ..., fun: (a: NonNullable<T[K]>, b: NonNullable<T[K]>) => NonNullable<T[K]>)` —— 使 Math.min/Math.max 等标准库函数可直接传入
  - P2-1 修复（循环验证）：addSectionToLoop 无栈顶 loop 时改为抛错（对齐 newActivation 策略，符合"程序错误不可包容"原则）
  - 文件清单补充 sequence-canvas.tsx（B3.1 附属清理 B2 v7 修复5 遗留死代码 readCreatedActors/readDestroyedActors）
  - B3.1 状态更新为 ✅ 已实现（33 tests 通过，循环验证通过）
- v7（B3.2 实现期设计偏差修订，2026-07-02，待用户评审）：
  - **偏差1：Message 字段名修订** — buildMessageLayouts 实现中 `msg.signalType` 改为 `msg.type`（Message 类型字段是 type，非 signalType，见 serializer/src/parser/sequence/types.ts:44）；isNoteSignal 参数名 signalType → linetype
  - **偏差2：移除 MessageLayoutItem.edgeId 字段** — 原设计 edgeId: string 对应 edge.id，但 mapCanvasStateToAst 中 Message.id 被重新分配为 msgIndex: number（不保留原始 edge.id）；sequence 字段（renderIndex）已可唯一标识 edge（通过 edge.data.sequence 查找，P3-NEW-5 一致性说明），edgeId 冗余违反单一数据源。用户决策：移除 edgeId，仅用 sequence
  - **偏差3：DOM 环境配置** — text-measure.ts 需要 document.createElement('canvas')，但 vitest.config.ts 的 environment: 'node' 无 DOM。新增 happy-dom devDependency + vitest.config.ts environment 改为 'happy-dom'。已验证现有 5 个测试文件均不依赖 node 环境，可安全迁移
  - **新增 isBlockSignal 辅助函数** — buildMessageLayouts 跳过块标记信号用，判断 LINETYPE 是否为块标记类型（LOOP/ALT/OPT/PAR/CRITICAL/BREAK/RECT/AUTONUMBER 的 START/ELSE/AND/OPTION/END）
  - B3.2 文件清单新增 package.json（happy-dom devDependency）+ vitest.config.ts（environment 改为 happy-dom）
  - B3.2 状态保持 ⏳（待用户评审通过后进入实现）
- v8（B3.2 循环验证 P1/P2 修复修订，2026-07-02）：
  - **偏差4：新增 layoutBoxes 函数（阶段2.5）** — 原设计缺少 Box 处理阶段，实现中发现 boxLayouts 为空。新增 layoutBoxes 函数对齐官方 addBoxRenderingData，基于 actorLayouts 计算 box bounds 并注册 BoxModel
  - **偏差5：新增 setup.ts Canvas 2D context polyfill** — happy-dom 不实现 getContext('2d')，text-measure.ts 测试失败。新增 test/sequence/setup.ts polyfill HTMLCanvasElement.prototype.getContext，返回带 measureText 的 mock context（每字符 7px 估算）。text-measure.ts 生产代码不变，仅测试环境 polyfill。文件清单新增 test/sequence/setup.ts
  - **偏差6：layoutActors textHeight 公式改为固定 config.height** — 原设计 `textHeight = measureTextWidth(actor.name) * 0.6 + 20` 从文本宽度派生高度不正确，官方 drawActor 使用固定 config.height（65）。v8 改为 `height = SEQUENCE_LAYOUT_CONFIG.height`，移除 textHeight 计算
  - **偏差7：layoutActors actor.name → actor.description** — 与 calculateActorWidths 一致，渲染显示文本统一使用 actor.description（actor.name 仅在 layoutActors 的 textHeight 计算中使用，P2-4 修复移除 textHeight 后 actor.name 不再被引用）
  - **偏差8：drawMessage/drawNote 早返回改为抛错** — 原设计 `if (!fromLayout || !toLayout) return` 静默返回违反"程序错误不可包容"原则，且导致 renderIndex 与 models.messages 索引错位（图论分析 P1 断裂）。v8 改为 `throw new Error(...)`，保证每次进入 drawMessage/drawNote 都会调用 models.addMessage/addNote
  - **偏差9：drawMessage/drawNote 签名移除 actors 参数** — drawMessage/drawNote 仅依赖 actorLayouts，不直接读 actors Map，移除未使用的 `actors: Map<string, Actor>` 参数
  - **偏差10：processMessages 签名移除 ast.actors 参数** — 同偏差9，processMessages 不直接读 actors Map
  - **偏差11：processMessages ACTIVE_START 移除 if(actorModel) 拦截** — 原设计 `if (actorModel)` 静默跳过不存在的 actor，v8 移除拦截让 newActivation 内部抛错（对齐 addSectionToLoop 策略）
  - **偏差12：processMessages actorsMap 入口构建一次** — 原设计每次 newActivation 调用 `new Map(models.actors.map(...))` 重建 Map，v8 改为入口构建一次复用
  - **偏差13：buildMessageLayouts 移除 if(model) fallback** — 原设计 `if (model)` 静默跳过缺失的 model，导致 renderIndex 错位。v8 改为 `throw new Error(...)`，让 desync 显式暴露
  - **偏差14：buildParticipantLayouts 移除 if(layout) fallback** — 同偏差13，actorLayouts 缺失即 layoutActors bug，抛错
  - **偏差15：layoutBoxes 移除 if(layout) fallback** — 同偏差13，box.actorKeys 引用不存在的 actor 是 AST 一致性错误，抛错
  - **偏差16：ACTIVE_START/ACTIVE_END 消息必须包含 from 字段** — 原测试数据 makeBlockMessage 不带 from，v8 修复后 processMessages 抛错。新增 makeActivateMessage 测试辅助函数，ACTIVE_START/ACTIVE_END 必须指定被激活的 actor
  - B3.2 状态更新为 ✅ 已实现（23 tests 通过 + 188 全量回归通过，循环验证 v8 修复完成）
- v9（B3.3 设计补充，2026-07-02，待用户评审）：
  - **背景**：B3.3 是组件改造（固定常量 → layout prop），涉及 8 个组件接口签名变更，属非平凡改动。design-first.md 要求先完成设计（调用路径 + 接口签名），通过评审后才能进入 TDD 实现。原 B3.3 部分仅有文件清单和伪代码片段，缺完整接口签名和调用路径
  - **补充1：完整调用路径** — 数据流转图：GraphCanvasState → mapCanvasStateToAst → SequenceAST → calculateLayout → LayoutResult → 8 个子组件。标注跨模块调用点（mapCanvasStateToAst 跨 editor→serializer 包）
  - **补充2：8 个组件完整 props 接口签名** — ParticipantRow/Lifeline/ActivationBar/MessageRow/NoteRow/BlockFrame/BoxFrame 各自的完整 props 定义（含字段类型、职责说明、来源标注）。SequenceCanvas 改造细节含完整渲染伪代码
  - **补充3：layout-constants 清理决策** — 14 个坐标常量/函数被 layout 取代删除（PARTICIPANT_TOP_Y/PARTICIPANT_HEIGHT/PARTICIPANT_WIDTH/PARTICIPANT_SPACING/PARTICIPANT_LEFT_PADDING/PARTICIPANT_CENTER_Y/PARTICIPANT_BOTTOM_Y/FIRST_MESSAGE_Y/MESSAGE_ROW_HEIGHT/LIFELINE_BOTTOM_PADDING/ACTIVATION_BAR_WIDTH/ACTIVATION_BAR_HEIGHT/getParticipantX/getMessageY）；P2-3/P3-1 新增删除 BLOCK_PADDING/BOX_PADDING；4 个渲染尺寸常量保留（NOTE_WIDTH/NOTE_HEIGHT/BLOCK_LABEL_HEIGHT/BOX_LABEL_HEIGHT）。index.ts 导出清单同步更新
  - **补充4：双数据源处理决策** — 问题1（metadata.participants vs ast.actors）：渲染统一用 layout.participantLayouts，metadata 仍用于属性面板回调，ast 是派生视图非新业务数据源；问题2（computeActivationRanges vs layout.models.activations）：删除 computeActivationRanges，改用 layout.models.activations（单一数据源，**注：依赖 BoundsModels 新增 activations 字段，见 v9 问题2 修复**）；问题3（participantIndexMap 删除）：B3.3 改造后各组件直接用 layout.actors.get(id)，删除索引查找层；问题4（computeBlockDepth vs layout.models.loops）：P2-1 修订为保留 computeBlockDepth(block, blocks) 原签名（LoopModel 无 startMessage/endMessage 字段，无法替代）
  - **补充5：性能优化** — 消息布局查找改用 Map<sequence, MessageLayoutItem>（O(1) 查找替代 O(N) find）
  - **补充6：mirrorActors 渲染** — ParticipantRow 接收 mirrorActors prop，true 时渲染顶部 + 底部镜像两组（P1-4 修复对齐官方 drawActors(isFooter=true) 行为）
  - **架构审查子 Agent 发现的 P1/P2/P3 问题修复**（2026-07-02）：
    - **P1-1 修复：ParticipantRow.bottomY 数据源混淆** — 原设计用 layout.bounds.stopy 作为底部镜像 actor 的 Y 坐标，但 stopy 含 maxActorHeight + boxMargin 推进（比 footerActorTopY 大约 75px）。修正为从 ActorLayout.bottomY 字段取（即 footerActorTopY，对齐官方 drawActors(isFooter=true)）。同时删除冗余的 bottomY prop（ActorLayout 已含 bottomY 字段）
    - **P1-2 修复：ActivationBar.activation.width 字段不存在** — ActivationModel 类型只有 startx/starty/stopx/stopy/actor，没有 width 字段（见 sequence-bounds.ts:52-58）。修正渲染逻辑为用 (stopx - startx) 派生 width，同时删除冗余的 actorLayout prop（activation 已含全部坐标，单一数据源）
    - **P2-1 修复：computeBlockDepth 决策矛盾** — 原决策"参数改为 layout.models.loops"不可行（LoopModel 无 startMessage/endMessage 字段）。修正为保留 computeBlockDepth(block, blocks) 原签名，参数仍是 SequenceBlockInfo[]
    - **P2-3 修复：BLOCK_PADDING 死代码** — 新设计用 loopModel.starty（已含 boxMargin 缩进），不再需要 BLOCK_PADDING，加入删除清单
    - **P3-1 修复：BOX_PADDING 死代码** — 新设计用 layout.bounds.y（已含 boxTextMargin），不再需要 BOX_PADDING，加入删除清单
    - **P3-2 修复：提取 bottomY 为顶部变量** — 原设计在多处重复 `?? 0` fallback，提取为 SequenceCanvas 顶部 `const bottomY = layout.bounds.stopy ?? 0`（stopy 类型为 number | undefined，空图场景可能 undefined，与 calculateLayout 阶段6 策略一致）
    - **P3-3 修复：NoteRow.overParticipantLayout 冗余** — SequenceNoteInfo 类型只有单个 participantId，不支持 over 跨双参与者。删除冗余 prop，B4.x 扩展 SequenceNoteInfo 时再添加
    - **P3-4 修复：SequenceCanvas svg 保留 style** — 原伪代码丢失 style 属性，补回 `style={{ display: 'block', background: '#fafafa' }}`
    - **P3-5 修复：ACTIVATION_BAR_WIDTH 取代说明** — 与 P1-2 一并修正为"被 (activation.stopx - activation.startx) 取代"
    - **新增问题3：participantIndexMap 删除** — B3.3 改造后各组件直接用 layout.actors.get(id)，不再需要 participantIndexMap 索引查找层。删除该 useMemo，同时消解 metadata.participants 与 nodes 顺序不一致导致渲染错位的风险
  - **接口验证子 Agent 发现的 P0/P1 问题修复**（2026-07-02）：
    - **问题2（P0）：BoundsModels 无 activations 字段（B3.1 遗漏修复）** — 数据流图声称 `layout.models.activations: ActivationModel[]` 是渲染数据源，但实际 BoundsModels 接口（sequence-bounds.ts:137-154）只有 actors/loops/messages/notes/boxes，无 activations 字段。ActivationModel 仅在 SequenceBounds 私有栈 `this.activations` 中，endActivation 会 splice 弹出，渲染层无法访问。**修复**：文件清单新增 sequence-bounds.ts 修改项，BoundsModels 接口新增 `activations: ActivationModel[]` 字段 + `addActivation(model)` 方法 + `lastActivation()` 方法；newActivation 同时 push 到 `this.activations`（栈）和 `this.models.activations`（持久记录），endActivation 仅 splice 私有栈（不影响 models.activations 持久记录，对齐 newLoop/endLoop 模式）
    - **问题3（P1）：BlockFrame 渲染逻辑未处理 LoopModel 的 `number | undefined` 字段** — LoopModel 的 startx/stopx/stopy 类型为 `number | undefined`（见 sequence-bounds.ts:30-49），BlockFrame 渲染逻辑原直接用 `loopModel.startx`/`loopModel.stopx - loopModel.startx`/`loopModel.stopy - loopModel.starty`，TypeScript 编译错误（`undefined` 不能赋值给 SVG `x` 属性，`undefined - undefined` 运算非法）。**修复**：渲染层统一用 `?? 0` 收敛（`x = loopModel.startx ?? 0`、`width = (loopModel.stopx ?? 0) - (loopModel.startx ?? 0)`、`height = (loopModel.stopy ?? 0) - loopModel.starty`），与 SequenceCanvas 顶部 `bottomY = layout.bounds.stopy ?? 0` 策略一致；starty 类型为 number（初始化为 verticalPos），无 undefined 风险，不需收敛。空块/未布局场景下 SVG 矩形退化为 0 尺寸，不抛错以保留块标签渲染（layout 阶段保证正常流程下 startx/stopx/stopy 会被填充，undefined 仅出现在异常分支）
  - B3.3 状态保持 [已执行]（用户评审通过后已完成 TDD 实现，252 tests 通过，循环验证通过）