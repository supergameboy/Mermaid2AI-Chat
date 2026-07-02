/**
 * dangling-activate 过滤逻辑单元测试
 *
 * 单一职责：验证 calculateLayout 阶段4.5 对 dangling-activate 的过滤行为
 *
 * 修复背景（对齐 docs/design/dangling-activate-render.md）:
 *   - mermaid 语法允许 `+` 不配对 `-`（dangling-activate），但官方 mermaid v11 实测
 *     对 dangling-activate 不渲染激活条
 *   - 修复前：阶段4.5 将 dangling 项的 stopy 延伸到 currentVerticalPos（画布底部），错误渲染
 *   - 修复后：阶段4.5 过滤掉 stopy===0 的 dangling 项，对齐官方行为
 *
 * 判据可靠性：
 *   - newActivation 创建时 stopy=0（占位）
 *   - endActivation 时 stopy 被设置为 message.stopy（正值，因 starty ≥ 35，即 messageMargin 累积下限）
 *   - dangling-activate 的 stopy 保持 0（endActivation 从未被调用）
 *   - 故 stopy===0 是 dangling-activate 的可靠判据
 *
 * 测试覆盖：
 *   1. 正常 +/- 配对：activation 保留（stopy=正值）
 *   2. 纯 dangling-activate：activation 被过滤（models.activations 长度为 0）
 *   3. 混合场景（用户报告 Case 1）：正常项保留，dangling 项过滤
 *   4. 多个 dangling：全部过滤
 *   5. 嵌套激活正常关闭：所有 activation 保留
 *   6. 空消息：无 activation
 *
 * 数据流：SequenceAST → calculateLayout(ast) → LayoutResult.models.activations
 */
import { describe, it, expect } from 'vitest';
import { calculateLayout } from '@/sequence/sequence-layout';
import { LINETYPE } from '@mermaid2aichat/serializer';
import type { SequenceAST, Actor, Message } from '@mermaid2aichat/serializer';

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

/** 构造双参与者 actors Map（Alice + John） */
function makeAliceJohnActors(): Map<string, Actor> {
  const actors = new Map<string, Actor>();
  const alice = makeActor('Alice');
  const john = makeActor('John');
  alice.nextActor = 'John';
  john.prevActor = 'Alice';
  actors.set('Alice', alice);
  actors.set('John', john);
  return actors;
}

/** 构造 AST */
function makeAst(actors: Map<string, Actor>, messages: Message[]): SequenceAST {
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

// ============================================================
// 测试用例
// ============================================================

describe('dangling-activate 过滤（阶段4.5）', () => {
  describe('正常 +/- 配对场景', () => {
    it('单条 +/- 配对应保留 1 个 activation（stopy 为正值）', () => {
      // Alice->>+John: Hello（激活 John）
      // John-->>-Alice: Hi（停用 John）
      const actors = makeAliceJohnActors();
      const messages: Message[] = [
        { id: 0, from: 'Alice', to: 'John', message: 'Hello', wrap: false, type: LINETYPE.SOLID, activate: true },
        { id: 1, from: 'John', to: 'Alice', message: 'Hi', wrap: false, type: LINETYPE.DOTTED, deactivate: true },
      ];
      const ast = makeAst(actors, messages);

      const layout = calculateLayout(ast);

      // 正常配对：1 个 activation 保留
      expect(layout.models.activations).toHaveLength(1);
      const activation = layout.models.activations[0];
      // actor 应为 John（`+` 激活 TARGET=John）
      expect(activation.actor).toBe('John');
      // stopy 应为正值（由 endActivation 设置为 msg2.starty，非 0）
      expect(activation.stopy).toBeGreaterThan(0);
      // stopy 应大于 starty（height 为正）
      expect(activation.stopy).toBeGreaterThan(activation.starty);
    });

    it('嵌套激活正常关闭应保留 2 个 activation', () => {
      // Alice->>+John: msg1（激活 John，stackedSize=1）
      // Alice->>+John: msg2（激活 John，stackedSize=2）
      // John-->>-Alice: msg3（停用 John，弹栈顶 act2）
      // John-->>-Alice: msg4（停用 John，弹栈顶 act1）
      const actors = makeAliceJohnActors();
      const messages: Message[] = [
        { id: 0, from: 'Alice', to: 'John', message: 'msg1', wrap: false, type: LINETYPE.SOLID, activate: true },
        { id: 1, from: 'Alice', to: 'John', message: 'msg2', wrap: false, type: LINETYPE.SOLID, activate: true },
        { id: 2, from: 'John', to: 'Alice', message: 'msg3', wrap: false, type: LINETYPE.DOTTED, deactivate: true },
        { id: 3, from: 'John', to: 'Alice', message: 'msg4', wrap: false, type: LINETYPE.DOTTED, deactivate: true },
      ];
      const ast = makeAst(actors, messages);

      const layout = calculateLayout(ast);

      // 嵌套激活正常关闭：2 个 activation 保留
      expect(layout.models.activations).toHaveLength(2);
      // 两个 activation 的 stopy 都应为正值（被 endActivation 设置）
      for (const activation of layout.models.activations) {
        expect(activation.stopy).toBeGreaterThan(0);
        expect(activation.stopy).toBeGreaterThan(activation.starty);
      }
    });
  });

  describe('纯 dangling-activate 场景（+ 无任何 -）', () => {
    it('单条 dangling-activate 应被过滤（models.activations 长度为 0）', () => {
      // Alice->>+John: Hello（激活 John）
      // Alice->>John: Bye（无 -，dangling）
      const actors = makeAliceJohnActors();
      const messages: Message[] = [
        { id: 0, from: 'Alice', to: 'John', message: 'Hello', wrap: false, type: LINETYPE.SOLID, activate: true },
        { id: 1, from: 'Alice', to: 'John', message: 'Bye', wrap: false, type: LINETYPE.SOLID },
      ];
      const ast = makeAst(actors, messages);

      const layout = calculateLayout(ast);

      // dangling-activate 应被过滤，无 activation 渲染
      expect(layout.models.activations).toHaveLength(0);
    });

    it('多个 dangling-activate 应全部被过滤', () => {
      // Alice->>+John: msg1（激活 John，dangling）
      // Alice->>+John: msg2（激活 John，dangling）
      // Alice->>John: msg3（无 -）
      const actors = makeAliceJohnActors();
      const messages: Message[] = [
        { id: 0, from: 'Alice', to: 'John', message: 'msg1', wrap: false, type: LINETYPE.SOLID, activate: true },
        { id: 1, from: 'Alice', to: 'John', message: 'msg2', wrap: false, type: LINETYPE.SOLID, activate: true },
        { id: 2, from: 'Alice', to: 'John', message: 'msg3', wrap: false, type: LINETYPE.SOLID },
      ];
      const ast = makeAst(actors, messages);

      const layout = calculateLayout(ast);

      // 多个 dangling-activate 全部过滤
      expect(layout.models.activations).toHaveLength(0);
    });
  });

  describe('混合场景（正常配对 + dangling-activate 共存）', () => {
    it('用户报告 Case 1：正常项保留，dangling 项过滤（仅 1 个 activation）', () => {
      // 复现用户报告的代码：
      //   Alice->>+John: Hello John, how are you?  （激活 John）
      //   John-->>-Alice: Hi Alice, I can hear you!（停用 John）
      //   Alice->>+John: John, can you hear me?     （激活 John，dangling）
      //   John-->>Alice: I feel great!              （无 -）
      //   Alice->>John: 啊啊啊                       （无 -）
      // 预期：仅第 1 个 activation 保留，第 3 个 dangling 过滤
      const actors = makeAliceJohnActors();
      const messages: Message[] = [
        { id: 0, from: 'Alice', to: 'John', message: 'Hello John, how are you?', wrap: false, type: LINETYPE.SOLID, activate: true },
        { id: 1, from: 'John', to: 'Alice', message: 'Hi Alice, I can hear you!', wrap: false, type: LINETYPE.DOTTED, deactivate: true },
        { id: 2, from: 'Alice', to: 'John', message: 'John, can you hear me?', wrap: false, type: LINETYPE.SOLID, activate: true },
        { id: 3, from: 'John', to: 'Alice', message: 'I feel great!', wrap: false, type: LINETYPE.DOTTED },
        { id: 4, from: 'Alice', to: 'John', message: '啊啊啊', wrap: false, type: LINETYPE.SOLID },
      ];
      const ast = makeAst(actors, messages);

      const layout = calculateLayout(ast);

      // 混合场景：仅 1 个 activation（正常配对项保留，dangling 项过滤）
      // 对齐官方 mermaid v11 实测（Case 1: 1 条激活条，class activation0）
      expect(layout.models.activations).toHaveLength(1);
      const activation = layout.models.activations[0];
      // 保留的应是第 1 个 activation（starty 对应 msg0）
      expect(activation.actor).toBe('John');
      expect(activation.stopy).toBeGreaterThan(0);
      expect(activation.stopy).toBeGreaterThan(activation.starty);
      // stopy 应小于 canvasHeight（正常配对，非延伸到末尾）
      expect(activation.stopy).toBeLessThan(layout.canvasHeight);
    });

    it('dangling 在前 + 正常配对在后：dangling 过滤，正常项保留', () => {
      // Alice->>+John: msg1（激活 John，dangling）
      // Alice->>+John: msg2（激活 John）
      // John-->>-Alice: msg3（停用 John）
      // 预期：仅 msg2 创建的 activation 保留，msg1 的 dangling 过滤
      // 注意：msg1 的 activation 仍在栈中（未被 endActivation 弹出），但 stopy=0
      //       msg2 的 activation 被 endActivation 设置 stopy
      // 注意：此场景下 msg2 的 `-` 实际弹出的可能是栈顶 msg1 的 activation（LIFO），
      //       但 endActivation 会设置被弹出 activation 的 stopy，使其非 0，从而保留
      //       所以最终结果是：1 个 activation 保留（被 endActivation 设置 stopy 的那个）
      const actors = makeAliceJohnActors();
      const messages: Message[] = [
        { id: 0, from: 'Alice', to: 'John', message: 'msg1', wrap: false, type: LINETYPE.SOLID, activate: true },
        { id: 1, from: 'Alice', to: 'John', message: 'msg2', wrap: false, type: LINETYPE.SOLID, activate: true },
        { id: 2, from: 'John', to: 'Alice', message: 'msg3', wrap: false, type: LINETYPE.DOTTED, deactivate: true },
      ];
      const ast = makeAst(actors, messages);

      const layout = calculateLayout(ast);

      // endActivation 弹出栈顶（msg2 的 activation），设置其 stopy 为正值
      // msg1 的 activation 仍在 models 中（未被弹出），stopy=0，被过滤
      // 最终：1 个 activation 保留
      expect(layout.models.activations).toHaveLength(1);
      const activation = layout.models.activations[0];
      expect(activation.stopy).toBeGreaterThan(0);
      expect(activation.stopy).toBeGreaterThan(activation.starty);
    });
  });

  describe('边界场景', () => {
    it('空消息数组应返回空 activations', () => {
      const actors = makeAliceJohnActors();
      const ast = makeAst(actors, []);

      const layout = calculateLayout(ast);

      expect(layout.models.activations).toHaveLength(0);
    });

    it('无 activate/deactivate 的普通消息应返回空 activations', () => {
      const actors = makeAliceJohnActors();
      const messages: Message[] = [
        makeMessage(0, 'Alice', 'John', 'hello'),
        makeMessage(1, 'John', 'Alice', 'hi'),
      ];
      const ast = makeAst(actors, messages);

      const layout = calculateLayout(ast);

      expect(layout.models.activations).toHaveLength(0);
    });
  });
});
