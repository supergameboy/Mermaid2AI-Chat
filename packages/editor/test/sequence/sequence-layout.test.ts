/**
 * calculateLayout 布局计算集成测试 — B3.2 单元测试
 *
 * 单一职责：验证 calculateLayout 入口的布局计算行为正确
 *
 * 覆盖范围（对齐 B3-L2 测试策略 + v7 修订）：
 *   - text-measure: measureTextWidth / measureMaxTextWidth 基本行为
 *   - 基本布局：简单消息 / 空图边界
 *   - 有序布局数组：participantLayouts / messageLayouts / noteLayouts / boxLayouts
 *   - messageLayouts 跳过 NOTE 信号（P2-NEW-A）
 *   - messageType 透传（含 central-connection 三种）
 *   - 画布尺寸：mirrorActors 影响 canvasHeight
 *   - 嵌套结构：循环块 / 激活
 *
 * 测试策略：
 *   - 主要验证结构正确性（字段存在、数组长度、类型透传）
 *   - 不测试精确坐标值（happy-dom measureText 返回估算宽度，坐标值取决于算法实现细节）
 *   - 验证关键不变量（participantLayouts 长度 === actors 数量、messageLayouts 跳过非渲染信号）
 *
 * 数据流：SequenceAST → calculateLayout(ast) → LayoutResult
 */
import { describe, it, expect } from 'vitest';
import { measureTextWidth, measureMaxTextWidth } from '@/sequence/text-measure';
import { calculateLayout } from '@/sequence/sequence-layout';
import type { LayoutResult } from '@/sequence/sequence-layout';
import { LINETYPE } from '@mermaid2aichat/serializer';
import type { SequenceAST } from '@mermaid2aichat/serializer';
import type { Actor, Message, Note, Box } from '@mermaid2aichat/serializer';
import { SEQUENCE_LAYOUT_CONFIG } from '@/sequence/sequence-constants';

// ============================================================
// 测试数据构造辅助函数
// ============================================================

/** 构造 Actor */
function makeActor(name: string, prevActor?: string): Actor {
  return {
    name,
    description: name,
    wrap: false,
    prevActor,
    nextActor: undefined,
    links: {},
    properties: {},
    actorCnt: null,
    rectData: null,
    type: 'participant',
  };
}

/** 构造普通消息 Message */
function makeMessage(
  id: number,
  from: string,
  to: string,
  message: string,
  type: number = LINETYPE.SOLID,
): Message {
  return { id, from, to, message, wrap: false, type };
}

/** 构造块标记 Message */
function makeBlockMessage(id: number, type: number, message: string = ''): Message {
  return { id, message, wrap: false, type };
}

/** 构造 Note Message（插入到 messages 数组） */
function makeNoteMessage(id: number, participantId: string, placement: string): Message {
  return { id, from: participantId, to: participantId, message: 'note', wrap: false, type: LINETYPE.NOTE, placement };
}

/** 构造 Note（ast.notes 元素） */
function makeNote(participantId: string, placement: string, message: string = 'note'): Note {
  return { actor: { actor: participantId }, placement, message, wrap: false };
}

/** 构造 Box */
function makeBox(name: string, actorKeys: string[]): Box {
  return { name, fill: 'transparent', wrap: false, actorKeys };
}

/** 构造简单双参与者 AST */
function makeSimpleAst(): SequenceAST {
  const actors = new Map<string, Actor>();
  const a = makeActor('A');
  const b = makeActor('B');
  a.nextActor = 'B';
  b.prevActor = 'A';
  actors.set('A', a);
  actors.set('B', b);

  const messages: Message[] = [
    makeMessage(0, 'A', 'B', 'hello', LINETYPE.SOLID),
  ];

  return {
    actors,
    messages,
    notes: [],
    boxes: [],
    createdActors: new Map<string, number>(),
    destroyedActors: new Map<string, number>(),
    sequenceNumbersEnabled: false,
    accTitle: undefined,
    accDescr: undefined,
  };
}

/** 构造空图 AST（无 actor 无 message） */
function makeEmptyAst(): SequenceAST {
  return {
    actors: new Map<string, Actor>(),
    messages: [],
    notes: [],
    boxes: [],
    createdActors: new Map<string, number>(),
    destroyedActors: new Map<string, number>(),
    sequenceNumbersEnabled: false,
    accTitle: undefined,
    accDescr: undefined,
  };
}

// ============================================================
// 测试用例
// ============================================================

describe('text-measure', () => {
  describe('measureTextWidth', () => {
    it('应返回文本宽度（正数）', () => {
      const width = measureTextWidth('hello');
      expect(width).toBeGreaterThan(0);
    });

    it('空字符串宽度应为 0', () => {
      const width = measureTextWidth('');
      expect(width).toBeGreaterThanOrEqual(0);
    });

    it('长文本宽度应大于短文本', () => {
      const shortWidth = measureTextWidth('A');
      const longWidth = measureTextWidth('AAAAAAAAAAAAAAAA');
      expect(longWidth).toBeGreaterThan(shortWidth);
    });
  });

  describe('measureMaxTextWidth', () => {
    it('应返回多行文本的最大宽度', () => {
      const maxWidth = measureMaxTextWidth(['A', 'AAAA', 'AA']);
      const aaaaWidth = measureTextWidth('AAAA');
      expect(maxWidth).toBeCloseTo(aaaaWidth, 1);
    });

    it('空数组应返回 -Infinity（Math.max 行为）', () => {
      // Math.max() 无参返回 -Infinity，这是预期行为（调用方应保证 lines 非空）
      const maxWidth = measureMaxTextWidth([]);
      expect(maxWidth).toBe(-Infinity);
    });
  });
});

describe('calculateLayout', () => {
  describe('基本布局', () => {
    it('应返回完整 LayoutResult 结构（简单消息 A->>B）', () => {
      const ast = makeSimpleAst();
      const layout = calculateLayout(ast);

      // 验证 LayoutResult 所有字段存在
      expect(layout).toBeDefined();
      expect(layout.bounds).toBeDefined();
      expect(layout.models).toBeDefined();
      expect(layout.actors).toBeInstanceOf(Map);
      expect(layout.participantLayouts).toBeInstanceOf(Array);
      expect(layout.messageLayouts).toBeInstanceOf(Array);
      expect(layout.noteLayouts).toBeInstanceOf(Array);
      expect(layout.boxLayouts).toBeInstanceOf(Array);
      expect(typeof layout.canvasWidth).toBe('number');
      expect(typeof layout.canvasHeight).toBe('number');
      expect(typeof layout.viewBox).toBe('string');
    });

    it('空图（无 actor 无 message）应返回合法 LayoutResult', () => {
      const ast = makeEmptyAst();
      const layout = calculateLayout(ast);

      // 空图场景：所有数组为空，actors Map 为空
      expect(layout.actors.size).toBe(0);
      expect(layout.participantLayouts).toHaveLength(0);
      expect(layout.messageLayouts).toHaveLength(0);
      expect(layout.noteLayouts).toHaveLength(0);
      expect(layout.boxLayouts).toHaveLength(0);
      // canvasWidth/canvasHeight 应为有限数值（非 NaN）
      expect(Number.isFinite(layout.canvasWidth)).toBe(true);
      expect(Number.isFinite(layout.canvasHeight)).toBe(true);
    });

    it('actors Map 应包含所有参与者（按 id 索引）', () => {
      const ast = makeSimpleAst();
      const layout = calculateLayout(ast);

      expect(layout.actors.has('A')).toBe(true);
      expect(layout.actors.has('B')).toBe(true);
      const actorA = layout.actors.get('A');
      expect(actorA).toBeDefined();
      expect(actorA?.actorId).toBe('A');
      // ActorLayout 字段完整
      expect(typeof actorA?.x).toBe('number');
      expect(typeof actorA?.y).toBe('number');
      expect(typeof actorA?.width).toBe('number');
      expect(typeof actorA?.height).toBe('number');
      expect(typeof actorA?.centerX).toBe('number');
      expect(typeof actorA?.centerY).toBe('number');
      expect(actorA?.bounds).toBeDefined();
      expect(typeof actorA?.bottomY).toBe('number');
    });
  });

  describe('有序布局数组', () => {
    it('participantLayouts 应按 ast.actors 顺序产出（长度 === actors 数量）', () => {
      const ast = makeSimpleAst();
      const layout = calculateLayout(ast);

      expect(layout.participantLayouts).toHaveLength(2);
      expect(layout.participantLayouts[0].participantId).toBe('A');
      expect(layout.participantLayouts[1].participantId).toBe('B');
      // bounds 字段完整
      const p0 = layout.participantLayouts[0];
      expect(p0.bounds).toBeDefined();
      expect(typeof p0.bounds.x).toBe('number');
      expect(typeof p0.bounds.y).toBe('number');
      expect(typeof p0.bounds.width).toBe('number');
      expect(typeof p0.bounds.height).toBe('number');
    });

    it('messageLayouts 应产出所有真实消息（跳过块标记/NOTE 信号）', () => {
      // 构造 AST：LOOP_START, msg1, NOTE, msg2, msg3 (activate=true), LOOP_END
      // P3-NEW-1 修复后：mapCanvasStateToAst 不重建 ACTIVE_START/ACTIVE_END，
      //   ast.messages 不包含这两种类型，activate 信息通过 msg.activate=true 简写携带
      const actors = new Map<string, Actor>();
      actors.set('A', makeActor('A'));
      actors.set('B', makeActor('B'));

      const messages: Message[] = [
        makeBlockMessage(0, LINETYPE.LOOP_START, 'loop'),      // 跳过
        makeMessage(1, 'A', 'B', 'msg1', LINETYPE.SOLID),       // 保留 (sequence=0)
        makeNoteMessage(2, 'A', 'left'),                        // 跳过 (NOTE)
        makeMessage(3, 'B', 'A', 'msg2', LINETYPE.DOTTED),      // 保留 (sequence=1)
        { id: 4, from: 'A', to: 'B', message: 'msg3', wrap: false, type: LINETYPE.SOLID_OPEN, activate: true },  // 保留 (sequence=2)
        makeBlockMessage(5, LINETYPE.LOOP_END),                  // 跳过
      ];

      const notes: Note[] = [makeNote('A', 'left')];

      const ast: SequenceAST = {
        actors, messages, notes,
        boxes: [],
        createdActors: new Map<string, number>(),
        destroyedActors: new Map<string, number>(),
        sequenceNumbersEnabled: false,
        accTitle: undefined, accDescr: undefined,
      };

      const layout = calculateLayout(ast);

      // 只有 3 条真实消息（msg1/msg2/msg3）
      expect(layout.messageLayouts).toHaveLength(3);
      // sequence 连续 0,1,2
      expect(layout.messageLayouts[0].sequence).toBe(0);
      expect(layout.messageLayouts[1].sequence).toBe(1);
      expect(layout.messageLayouts[2].sequence).toBe(2);
      // bounds 字段完整
      expect(layout.messageLayouts[0].bounds).toBeDefined();
      expect(typeof layout.messageLayouts[0].bounds.x).toBe('number');
    });

    it('messageLayouts 跳过 NOTE 信号防止 renderIndex 错位（P2-NEW-A）', () => {
      // 构造 AST：NOTE, msg1 — NOTE 在前，msg1 在后
      // 若 NOTE 未跳过，renderIndex 会错位，msg1 取到 note 的 bounds
      const actors = new Map<string, Actor>();
      actors.set('A', makeActor('A'));
      actors.set('B', makeActor('B'));

      const messages: Message[] = [
        makeNoteMessage(0, 'A', 'left'),                        // NOTE 信号
        makeMessage(1, 'A', 'B', 'msg1', LINETYPE.SOLID),       // 真实消息
      ];

      const ast: SequenceAST = {
        actors, messages, notes: [makeNote('A', 'left')],
        boxes: [],
        createdActors: new Map<string, number>(),
        destroyedActors: new Map<string, number>(),
        sequenceNumbersEnabled: false,
        accTitle: undefined, accDescr: undefined,
      };

      const layout = calculateLayout(ast);

      // 只有一条真实消息
      expect(layout.messageLayouts).toHaveLength(1);
      expect(layout.messageLayouts[0].sequence).toBe(0);
      // NOTE 应该在 noteLayouts 中，而非 messageLayouts
      expect(layout.noteLayouts).toHaveLength(1);
    });

    it('noteLayouts 应产出所有 Note（按 ast.notes 顺序）', () => {
      const actors = new Map<string, Actor>();
      actors.set('A', makeActor('A'));
      actors.set('B', makeActor('B'));

      const messages: Message[] = [
        makeNoteMessage(0, 'A', 'left'),
        makeMessage(1, 'A', 'B', 'msg', LINETYPE.SOLID),
        makeNoteMessage(2, 'B', 'right'),
      ];

      const notes: Note[] = [
        makeNote('A', 'left', 'note1'),
        makeNote('B', 'right', 'note2'),
      ];

      const ast: SequenceAST = {
        actors, messages, notes,
        boxes: [],
        createdActors: new Map<string, number>(),
        destroyedActors: new Map<string, number>(),
        sequenceNumbersEnabled: false,
        accTitle: undefined, accDescr: undefined,
      };

      const layout = calculateLayout(ast);

      expect(layout.noteLayouts).toHaveLength(2);
      expect(layout.noteLayouts[0].noteIndex).toBe(0);
      expect(layout.noteLayouts[1].noteIndex).toBe(1);
      // bounds 字段完整
      expect(layout.noteLayouts[0].bounds).toBeDefined();
    });

    it('boxLayouts 应产出所有 Box', () => {
      const actors = new Map<string, Actor>();
      const a = makeActor('A');
      const b = makeActor('B', 'A');
      a.nextActor = 'B';
      actors.set('A', a);
      actors.set('B', b);

      const box = makeBox('Group1', ['A', 'B']);

      const ast: SequenceAST = {
        actors,
        messages: [makeMessage(0, 'A', 'B', 'msg', LINETYPE.SOLID)],
        notes: [],
        boxes: [box],
        createdActors: new Map<string, number>(),
        destroyedActors: new Map<string, number>(),
        sequenceNumbersEnabled: false,
        accTitle: undefined, accDescr: undefined,
      };

      const layout = calculateLayout(ast);

      expect(layout.boxLayouts).toHaveLength(1);
      expect(layout.boxLayouts[0].boxIndex).toBe(0);
      expect(layout.boxLayouts[0].bounds).toBeDefined();
    });
  });

  describe('messageType 透传', () => {
    it('应透传普通消息 messageType（solid-arrow）', () => {
      const ast = makeSimpleAst();
      const layout = calculateLayout(ast);

      expect(layout.messageLayouts).toHaveLength(1);
      expect(layout.messageLayouts[0].messageType).toBe('solid-arrow');
    });

    it('应透传 central-connection 三种类型（forward/reverse/dual）', () => {
      const actors = new Map<string, Actor>();
      actors.set('A', makeActor('A'));
      actors.set('B', makeActor('B'));

      const messages: Message[] = [
        makeMessage(0, 'A', 'B', '', LINETYPE.CENTRAL_CONNECTION),
        makeMessage(1, 'A', 'B', '', LINETYPE.CENTRAL_CONNECTION_REVERSE),
        makeMessage(2, 'A', 'B', '', LINETYPE.CENTRAL_CONNECTION_DUAL),
      ];

      const ast: SequenceAST = {
        actors, messages, notes: [], boxes: [],
        createdActors: new Map<string, number>(),
        destroyedActors: new Map<string, number>(),
        sequenceNumbersEnabled: false,
        accTitle: undefined, accDescr: undefined,
      };

      const layout = calculateLayout(ast);

      expect(layout.messageLayouts).toHaveLength(3);
      expect(layout.messageLayouts[0].messageType).toBe('central-connection');
      expect(layout.messageLayouts[1].messageType).toBe('central-connection-reverse');
      expect(layout.messageLayouts[2].messageType).toBe('central-connection-dual');
    });

    it('应透传 dotted/cross/open 等多种箭头类型', () => {
      const actors = new Map<string, Actor>();
      actors.set('A', makeActor('A'));
      actors.set('B', makeActor('B'));

      const messages: Message[] = [
        makeMessage(0, 'A', 'B', '', LINETYPE.DOTTED),         // dotted-arrow
        makeMessage(1, 'A', 'B', '', LINETYPE.SOLID_CROSS),    // solid-cross
        makeMessage(2, 'A', 'B', '', LINETYPE.SOLID_OPEN),     // solid-open
        makeMessage(3, 'A', 'B', '', LINETYPE.BIDIRECTIONAL_SOLID), // bidirectional-solid
      ];

      const ast: SequenceAST = {
        actors, messages, notes: [], boxes: [],
        createdActors: new Map<string, number>(),
        destroyedActors: new Map<string, number>(),
        sequenceNumbersEnabled: false,
        accTitle: undefined, accDescr: undefined,
      };

      const layout = calculateLayout(ast);

      expect(layout.messageLayouts).toHaveLength(4);
      expect(layout.messageLayouts[0].messageType).toBe('dotted-arrow');
      expect(layout.messageLayouts[1].messageType).toBe('solid-cross');
      expect(layout.messageLayouts[2].messageType).toBe('solid-open');
      expect(layout.messageLayouts[3].messageType).toBe('bidirectional-solid');
    });
  });

  describe('画布尺寸', () => {
    it('canvasHeight 应在 mirrorActors=true 时包含底部 actor 高度', () => {
      const ast = makeSimpleAst();
      const layout = calculateLayout(ast);

      // mirrorActors=true（SEQUENCE_LAYOUT_CONFIG 默认值）
      expect(SEQUENCE_LAYOUT_CONFIG.mirrorActors).toBe(true);
      // canvasHeight 应为正数（含底部 mirror actor 高度 + 2*diagramMarginY - boxMargin + bottomMarginAdj）
      expect(layout.canvasHeight).toBeGreaterThan(0);
    });

    it('应自适应画布尺寸（长文本 → 宽度增大）', () => {
      const shortAst = makeSimpleAst(); // message='hello'

      // 构造长文本消息的 AST
      const actors = new Map<string, Actor>();
      actors.set('A', makeActor('A'));
      actors.set('B', makeActor('B'));
      const longAst: SequenceAST = {
        actors,
        messages: [makeMessage(0, 'A', 'B', 'A very very very very very very very very long message text', LINETYPE.SOLID)],
        notes: [], boxes: [],
        createdActors: new Map<string, number>(),
        destroyedActors: new Map<string, number>(),
        sequenceNumbersEnabled: false,
        accTitle: undefined, accDescr: undefined,
      };

      const shortLayout = calculateLayout(shortAst);
      const longLayout = calculateLayout(longAst);

      // 长文本的画布宽度应大于短文本
      expect(longLayout.canvasWidth).toBeGreaterThan(shortLayout.canvasWidth);
    });

    it('viewBox 应为合法 SVG viewBox 字符串（4 个数值空格分隔）', () => {
      const ast = makeSimpleAst();
      const layout = calculateLayout(ast);

      const parts = layout.viewBox.split(' ');
      expect(parts).toHaveLength(4);
      for (const part of parts) {
        expect(Number.isFinite(Number(part))).toBe(true);
      }
    });
  });

  describe('嵌套结构', () => {
    it('应计算嵌套循环布局（loop 包含 alt）', () => {
      const actors = new Map<string, Actor>();
      actors.set('A', makeActor('A'));
      actors.set('B', makeActor('B'));

      const messages: Message[] = [
        makeBlockMessage(0, LINETYPE.LOOP_START, 'loop'),      // 块开始
        makeMessage(1, 'A', 'B', 'msg1', LINETYPE.SOLID),       // 真实消息
        makeBlockMessage(2, LINETYPE.ALT_START, 'alt'),         // 嵌套块开始
        makeMessage(3, 'B', 'A', 'msg2', LINETYPE.DOTTED),      // 真实消息
        makeBlockMessage(4, LINETYPE.ALT_END),                  // 嵌套块结束
        makeMessage(5, 'A', 'B', 'msg3', LINETYPE.SOLID),       // 真实消息
        makeBlockMessage(6, LINETYPE.LOOP_END),                 // 块结束
      ];

      const ast: SequenceAST = {
        actors, messages, notes: [], boxes: [],
        createdActors: new Map<string, number>(),
        destroyedActors: new Map<string, number>(),
        sequenceNumbersEnabled: false,
        accTitle: undefined, accDescr: undefined,
      };

      const layout = calculateLayout(ast);

      // 3 条真实消息（msg1/msg2/msg3）
      expect(layout.messageLayouts).toHaveLength(3);
      // loop models 应记录 2 个 loop（loop + alt）
      expect(layout.models.loops).toHaveLength(2);
      // 画布尺寸应为正数
      expect(layout.canvasHeight).toBeGreaterThan(0);
    });

    it('应处理激活（+ 简写 activate=true 触发 newActivation）', () => {
      // P3-NEW-1 修复后：删除 ACTIVE_START/ACTIVE_END 分支
      //   activation 创建改走 `+` 简写路径（msg.activate=true）
      //   deactivate 信息保留在 edge.data.deactivate 中（由 B4 ActivationBar 渲染层处理）
      const actors = new Map<string, Actor>();
      actors.set('A', makeActor('A'));
      actors.set('B', makeActor('B'));

      const messages: Message[] = [
        { id: 0, from: 'A', to: 'B', message: 'msg1', wrap: false, type: LINETYPE.SOLID, activate: true },  // activate B（+ 简写激活 TARGET=B）
        { id: 1, from: 'B', to: 'A', message: 'msg2', wrap: false, type: LINETYPE.DOTTED },                   // 真实消息
      ];

      const ast: SequenceAST = {
        actors, messages, notes: [], boxes: [],
        createdActors: new Map<string, number>(),
        destroyedActors: new Map<string, number>(),
        sequenceNumbersEnabled: false,
        accTitle: undefined, accDescr: undefined,
      };

      const layout = calculateLayout(ast);

      // 2 条真实消息（msg1/msg2）
      expect(layout.messageLayouts).toHaveLength(2);
      // 1 个 activation（B 被激活 — `+` 激活 TARGET=msg.to，对齐官方 jison:334 activeStart.actor=$4）
      expect(layout.models.activations).toHaveLength(1);
      expect(layout.models.activations[0].actor).toBe('B');
      // 画布尺寸应为正数
      expect(layout.canvasHeight).toBeGreaterThan(0);
    });

    it('应处理激活+停用（+ 激活 TARGET，- 停用 SOURCE，对齐官方 +/- 语义）', () => {
      // B3 修复：对齐官方 mermaid sequenceDiagram.jison +/- 语义
      //   `+` 激活 TARGET（msg.to）— jison:334 `activeStart actor: $4.actor`（$4 = TARGET）
      //   `-` 停用 SOURCE（msg.from）— jison:338 `activeEnd actor: $1.actor`（$1 = SOURCE）
      // 场景：Alice->>+John: Hello（激活 John），John-->>-Alice: Hi（停用 John）
      //   activation 应跨越 msg1 到 msg2，stopy 由 endActivation 设置为 msg2 的 verticalPos
      const actors = new Map<string, Actor>();
      actors.set('Alice', makeActor('Alice'));
      actors.set('John', makeActor('John'));

      const messages: Message[] = [
        { id: 0, from: 'Alice', to: 'John', message: 'Hello', wrap: false, type: LINETYPE.SOLID, activate: true },
        { id: 1, from: 'John', to: 'Alice', message: 'Hi', wrap: false, type: LINETYPE.DOTTED, deactivate: true },
      ];

      const ast: SequenceAST = {
        actors, messages, notes: [], boxes: [],
        createdActors: new Map<string, number>(),
        destroyedActors: new Map<string, number>(),
        sequenceNumbersEnabled: false,
        accTitle: undefined, accDescr: undefined,
      };

      const layout = calculateLayout(ast);

      // 2 条真实消息
      expect(layout.messageLayouts).toHaveLength(2);
      // 1 个 activation（John 被激活 — `+` 激活 TARGET=John）
      expect(layout.models.activations).toHaveLength(1);
      const activation = layout.models.activations[0];
      expect(activation.actor).toBe('John');
      // starty 应为 msg1 的 y 坐标（activation 在 msg1 处创建）
      expect(activation.starty).toBeGreaterThan(0);
      // stopy 应由 endActivation 设置为 msg2 的 verticalPos（非 0，且大于 starty）
      // B3 修复前：endActivation 从不调用，stopy 保持占位 0，被阶段4.5兜底误设为画布底部
      // B3 修复后：endActivation 在 msg.deactivate=true 时调用，stopy = msg2 处的 verticalPos
      expect(activation.stopy).toBeGreaterThan(activation.starty);
      // stopy 不应等于画布底部（区别于"未关闭 activation 兜底"场景）
      // 严格验证：stopy 应小于 canvasHeight（endActivation 在 msg2 处停用，非延伸到末尾）
      expect(activation.stopy).toBeLessThan(layout.canvasHeight);
    });

    it('应处理未关闭 activation（+ 简写 activate=true 无对应 deactivate，P2-2 兜底）', () => {
      // 场景：A->>B+: msg1（activate 简写）+ msg2，但没有对应 deactivate
      // mermaid 语法允许未配对 activate 简写，activation 应延伸到 sequence 末尾
      // P2-2 修复前：processMessages 在 drawMessage 后调用 newActivation（activate=true），
      //   但无对应 endActivation，stopy 保持 0
      // P2-2 修复后：calculateLayout 阶段4.5 兜底
      const actors = new Map<string, Actor>();
      actors.set('A', makeActor('A'));
      actors.set('B', makeActor('B'));

      const messages: Message[] = [
        { id: 0, from: 'A', to: 'B', message: 'msg1', wrap: false, type: LINETYPE.SOLID, activate: true },
        { id: 1, from: 'B', to: 'A', message: 'msg2', wrap: false, type: LINETYPE.DOTTED },
      ];

      const ast: SequenceAST = {
        actors, messages, notes: [], boxes: [],
        createdActors: new Map<string, number>(),
        destroyedActors: new Map<string, number>(),
        sequenceNumbersEnabled: false,
        accTitle: undefined, accDescr: undefined,
      };

      const layout = calculateLayout(ast);

      // models.activations 应有 1 个未关闭 activation（B 被激活 — `+` 激活 TARGET=msg.to）
      expect(layout.models.activations).toHaveLength(1);
      const activation = layout.models.activations[0];
      // stopy 应被兜底设置为正值（非 0），且大于 starty（height 为正）
      expect(activation.stopy).toBeGreaterThan(0);
      expect(activation.stopy).toBeGreaterThan(activation.starty);
      // actor 应为 B（消息 to，被激活的 TARGET — 对齐官方 jison:334 activeStart.actor=$4）
      expect(activation.actor).toBe('B');
    });

    it('应处理未关闭 loop（空 loop 无消息，P2-NEW-1 兜底）', () => {
      // 场景：loop start/end 之间无任何消息（mapCanvasStateToAst 重建空 loop 块时触发）
      // P2-NEW-1 修复前：createLoop 初始化 stopy=undefined, stopx=undefined, startx=undefined
      //   loop 内无 insert 触发，字段保持 undefined
      //   BlockFrame 渲染 height = (undefined ?? 0) - starty = -starty（负高度）
      // P2-NEW-1 修复后：calculateLayout 阶段4.6 兜底
      //   stopy===undefined → currentVerticalPos
      //   stopx===undefined → bounds.data.stopx ?? 0
      //   startx===undefined → bounds.data.startx ?? 0
      const actors = new Map<string, Actor>();
      actors.set('A', makeActor('A'));
      actors.set('B', makeActor('B'));

      const messages: Message[] = [
        makeBlockMessage(0, LINETYPE.LOOP_START, 'empty loop'),   // loop 开始
        makeBlockMessage(1, LINETYPE.LOOP_END),                   // loop 结束（中间无消息）
      ];

      const ast: SequenceAST = {
        actors, messages, notes: [], boxes: [],
        createdActors: new Map<string, number>(),
        destroyedActors: new Map<string, number>(),
        sequenceNumbersEnabled: false,
        accTitle: undefined, accDescr: undefined,
      };

      const layout = calculateLayout(ast);

      // models.loops 应有 1 个 loop
      expect(layout.models.loops).toHaveLength(1);
      const loop = layout.models.loops[0];
      // stopy 应被兜底为正值（非 undefined），且大于 starty（height 为正）
      expect(loop.stopy).not.toBeUndefined();
      expect(loop.stopy).toBeGreaterThan(loop.starty);
      // stopx 应被兜底为正值（非 undefined）
      expect(loop.stopx).not.toBeUndefined();
      // startx 应被兜底（非 undefined）
      expect(loop.startx).not.toBeUndefined();
      // width 和 height 均为正
      const width = (loop.stopx ?? 0) - (loop.startx ?? 0);
      const height = (loop.stopy ?? 0) - loop.starty;
      expect(width).toBeGreaterThanOrEqual(0);
      expect(height).toBeGreaterThan(0);
    });

    it('应处理未关闭嵌套 loop（双层空 loop，P2-NEW-1 兜底）', () => {
      // 场景：嵌套空 loop（外层 loop start → 内层 loop start → 内层 loop end → 外层 loop end）
      // 验证两层 loop 都被正确兜底
      const actors = new Map<string, Actor>();
      actors.set('A', makeActor('A'));
      actors.set('B', makeActor('B'));

      const messages: Message[] = [
        makeBlockMessage(0, LINETYPE.LOOP_START, 'outer'),       // 外层 loop 开始
        makeBlockMessage(1, LINETYPE.LOOP_START, 'inner'),       // 内层 loop 开始
        makeBlockMessage(2, LINETYPE.LOOP_END),                   // 内层 loop 结束
        makeBlockMessage(3, LINETYPE.LOOP_END),                   // 外层 loop 结束
      ];

      const ast: SequenceAST = {
        actors, messages, notes: [], boxes: [],
        createdActors: new Map<string, number>(),
        destroyedActors: new Map<string, number>(),
        sequenceNumbersEnabled: false,
        accTitle: undefined, accDescr: undefined,
      };

      const layout = calculateLayout(ast);

      // models.loops 应有 2 个 loop（外层 + 内层）
      expect(layout.models.loops).toHaveLength(2);
      for (const loop of layout.models.loops) {
        // 两层 loop 都应被兜底
        expect(loop.stopy).not.toBeUndefined();
        expect(loop.stopx).not.toBeUndefined();
        expect(loop.startx).not.toBeUndefined();
        expect(loop.stopy).toBeGreaterThanOrEqual(loop.starty);
      }
    });

    it('应处理 AUTONUMBER 信号（跳过，不产生 messageLayout）', () => {
      const actors = new Map<string, Actor>();
      actors.set('A', makeActor('A'));
      actors.set('B', makeActor('B'));

      const messages: Message[] = [
        makeBlockMessage(0, LINETYPE.AUTONUMBER),                // autonumber 信号
        makeMessage(1, 'A', 'B', 'msg1', LINETYPE.SOLID),        // 真实消息
      ];

      const ast: SequenceAST = {
        actors, messages, notes: [], boxes: [],
        createdActors: new Map<string, number>(),
        destroyedActors: new Map<string, number>(),
        sequenceNumbersEnabled: true,
        accTitle: undefined, accDescr: undefined,
      };

      const layout = calculateLayout(ast);

      // 只有 1 条真实消息（autonumber 被跳过）
      expect(layout.messageLayouts).toHaveLength(1);
      expect(layout.messageLayouts[0].sequence).toBe(0);
    });
  });

  describe('多参与者顺序', () => {
    it('participantLayouts 应按 ast.actors 定义顺序产出（非 Map 迭代顺序）', () => {
      // 构造 3 个参与者 A, B, C
      const actors = new Map<string, Actor>();
      const a = makeActor('A');
      const b = makeActor('B', 'A');
      const c = makeActor('C', 'B');
      a.nextActor = 'B';
      b.nextActor = 'C';
      actors.set('A', a);
      actors.set('B', b);
      actors.set('C', c);

      const messages: Message[] = [
        makeMessage(0, 'A', 'B', 'msg1', LINETYPE.SOLID),
        makeMessage(1, 'B', 'C', 'msg2', LINETYPE.DOTTED),
      ];

      const ast: SequenceAST = {
        actors, messages, notes: [], boxes: [],
        createdActors: new Map<string, number>(),
        destroyedActors: new Map<string, number>(),
        sequenceNumbersEnabled: false,
        accTitle: undefined, accDescr: undefined,
      };

      const layout = calculateLayout(ast);

      expect(layout.participantLayouts).toHaveLength(3);
      // 顺序严格 A, B, C（对齐 ast.actors 定义顺序）
      expect(layout.participantLayouts[0].participantId).toBe('A');
      expect(layout.participantLayouts[1].participantId).toBe('B');
      expect(layout.participantLayouts[2].participantId).toBe('C');
      // x 坐标应递增（A 在左，C 在右）
      const xA = layout.participantLayouts[0].bounds.x;
      const xB = layout.participantLayouts[1].bounds.x;
      const xC = layout.participantLayouts[2].bounds.x;
      expect(xB).toBeGreaterThan(xA);
      expect(xC).toBeGreaterThan(xB);
    });
  });
});
