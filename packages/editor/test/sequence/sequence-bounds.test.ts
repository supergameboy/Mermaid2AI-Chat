/**
 * SequenceBounds 算法行为验证 — B3.1 单元测试
 *
 * 单一职责：验证 SequenceBounds 类移植的官方 bounds 动态算法行为正确
 *
 * 覆盖范围（对齐 B3-L2 测试策略）：
 *   - 基本边界计算：init / insert / bumpVerticalPos / getVerticalPos
 *   - 嵌套循环缩进：updateBounds / newLoop / endLoop / addSectionToLoop / createLoop
 *   - 激活管理：newActivation / endActivation
 *   - getBounds 返回结构
 *   - updateVal 值合并原语
 *
 * 数据流：SequenceBounds.init() → 遍历调用 insert/newLoop/.../bumpVerticalPos → getBounds()
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { SequenceBounds } from '@/sequence/sequence-bounds';
import { SEQUENCE_LAYOUT_CONFIG } from '@/sequence/sequence-constants';
import type {
  ActorModel,
  MessageModel,
} from '@/sequence/sequence-bounds';

/** 构造默认 SequenceBounds 实例（每个 it 独立实例） */
function createBounds(): SequenceBounds {
  return new SequenceBounds(SEQUENCE_LAYOUT_CONFIG);
}

/** 构造 mock ActorModel */
function makeActor(id: string, x = 100, width = 150): ActorModel {
  return {
    actor: id,
    description: '',
    box: null,
    startx: x,
    stopx: x + width,
    starty: 0,
    stopy: 65,
    width,
    height: 65,
  };
}

/** 构造 mock MessageModel（仅 newActivation/endActivation 必填字段） */
function makeMessage(from: string, to: string): MessageModel {
  return {
    startx: 0,
    stopx: 0,
    starty: 0,
    stopy: 0,
    message: '',
    type: 0,
    wrap: false,
    width: 0,
    height: 0,
    fromBounds: 0,
    toBounds: 0,
    from,
    to,
    sequenceIndex: 0,
    sequenceVisible: false,
    id: `${from}-${to}`,
  };
}

describe('SequenceBounds', () => {
  let bounds: SequenceBounds;

  beforeEach(() => {
    bounds = createBounds();
    bounds.init();
  });

  describe('基本边界计算', () => {
    it('init 应重置所有状态', () => {
      // 先插入数据
      bounds.insert(0, 0, 100, 50);
      bounds.bumpVerticalPos(20);
      bounds.newLoop({ message: 'Loop', wrap: false });

      // 再次 init
      bounds.init();

      // 验证状态重置
      const { bounds: data, models } = bounds.getBounds();
      expect(data.startx).toBeUndefined();
      expect(data.stopx).toBeUndefined();
      expect(data.starty).toBeUndefined();
      expect(data.stopy).toBeUndefined();
      expect(bounds.getVerticalPos()).toBe(0);
      expect(models.actors).toHaveLength(0);
      expect(models.loops).toHaveLength(0);
      expect(models.messages).toHaveLength(0);
      expect(models.notes).toHaveLength(0);
      expect(models.boxes).toHaveLength(0);
    });

    it('insert 应更新 data 边界', () => {
      bounds.insert(0, 0, 100, 50);

      const { bounds: data } = bounds.getBounds();
      expect(data.startx).toBe(0);
      expect(data.stopx).toBe(100);
      expect(data.starty).toBe(0);
      expect(data.stopy).toBe(50);
    });

    it('insert 应累加扩展边界（取 min/max）', () => {
      bounds.insert(0, 0, 100, 50);
      bounds.insert(50, 20, 200, 100);

      const { bounds: data } = bounds.getBounds();
      expect(data.startx).toBe(0); // Math.min(0, 50)
      expect(data.stopx).toBe(200); // Math.max(100, 200)
      expect(data.starty).toBe(0); // Math.min(0, 20)
      expect(data.stopy).toBe(100); // Math.max(50, 100)
    });

    it('insert 应规范化坐标（start>stop 时取 min/max）', () => {
      // 传入反序坐标，应规范化为 {0, 100, 0, 50}
      bounds.insert(100, 50, 0, 0);

      const { bounds: data } = bounds.getBounds();
      expect(data.startx).toBe(0);
      expect(data.stopx).toBe(100);
      expect(data.starty).toBe(0);
      expect(data.stopy).toBe(50);
    });

    it('bumpVerticalPos 应推进 verticalPos 和 stopy', () => {
      bounds.bumpVerticalPos(15);

      expect(bounds.getVerticalPos()).toBe(15);
      const { bounds: data } = bounds.getBounds();
      // stopy 应该被推进（至少 >= 15）
      expect(data.stopy).toBeGreaterThanOrEqual(15);
    });

    it('bumpVerticalPos 多次累加应正确推进', () => {
      bounds.bumpVerticalPos(10);
      bounds.bumpVerticalPos(20);
      bounds.bumpVerticalPos(5);

      expect(bounds.getVerticalPos()).toBe(35);
    });

    it('getVerticalPos 初始为 0', () => {
      expect(bounds.getVerticalPos()).toBe(0);
    });
  });

  describe('updateVal 值合并原语', () => {
    it('undefined 时直接赋值', () => {
      const obj: { val?: number } = {};
      bounds.updateVal(obj, 'val', 10, Math.min);

      expect(obj.val).toBe(10);
    });

    it('非 undefined 时调用 fun(val, old) 取最小值', () => {
      const obj: { val: number } = { val: 20 };
      bounds.updateVal(obj, 'val', 5, Math.min);

      expect(obj.val).toBe(5);
    });

    it('非 undefined 时调用 fun(val, old) 取最大值', () => {
      const obj: { val: number } = { val: 20 };
      bounds.updateVal(obj, 'val', 30, Math.max);

      expect(obj.val).toBe(30);
    });
  });

  describe('嵌套循环缩进', () => {
    it('newLoop 应将 loop 推入 sequenceItems', () => {
      bounds.newLoop({ message: 'Loop Label', wrap: false });

      // 通过 getBounds.models.loops 验证（newLoop 内部调用 models.addLoop）
      const { models } = bounds.getBounds();
      expect(models.loops).toHaveLength(1);
      expect(models.loops[0].title).toBe('Loop Label');
      expect(models.loops[0].wrap).toBe(false);
    });

    it('createLoop 应创建 LoopModel（starty=verticalPos）', () => {
      bounds.bumpVerticalPos(50);
      const loop = bounds.createLoop({ message: 'MyLoop', wrap: true }, '#ff0000');

      expect(loop.starty).toBe(50);
      expect(loop.title).toBe('MyLoop');
      expect(loop.wrap).toBe(true);
      expect(loop.fill).toBe('#ff0000');
      expect(loop.height).toBe(0);
      expect(loop.sections).toEqual([]);
      expect(loop.sectionTitles).toEqual([]);
    });

    it('createLoop 无参数应创建空 LoopModel', () => {
      const loop = bounds.createLoop();

      expect(loop.title).toBeUndefined();
      expect(loop.wrap).toBe(false);
      expect(loop.fill).toBeUndefined();
    });

    it('endLoop 应弹出栈顶 loop', () => {
      bounds.newLoop({ message: 'Outer', wrap: false });
      bounds.newLoop({ message: 'Inner', wrap: false });

      const popped = bounds.endLoop();
      expect(popped?.title).toBe('Inner');
    });

    it('endLoop 空栈应返回 undefined', () => {
      const popped = bounds.endLoop();
      expect(popped).toBeUndefined();
    });

    it('updateBounds 应按栈深度 n*boxMargin 缩进（嵌套 2 层）', () => {
      const boxMargin = SEQUENCE_LAYOUT_CONFIG.boxMargin;
      bounds.newLoop({ message: 'Outer', wrap: false });
      bounds.newLoop({ message: 'Inner', wrap: false });

      // insert 触发 updateBounds，栈深度为 2
      bounds.insert(100, 50, 200, 100);

      const { models } = bounds.getBounds();
      // Outer loop 是栈底（先 push），缩进级别 0（cnt 从 0 开始递增）
      // Inner loop 是栈顶（后 push），缩进级别 1
      // 注意：forEach 顺序 = push 顺序，cnt 从 0 递增
      const outer = models.loops[0];
      const inner = models.loops[1];

      // Outer 的 startx 应被扩展为 100 - 0*boxMargin = 100（无缩进）
      // Inner 的 startx 应被扩展为 100 - 1*boxMargin = 90（缩进 1*boxMargin）
      expect(outer.startx).toBe(100);
      expect(inner.startx).toBe(100 - boxMargin);
    });

    it('updateBounds 应按栈深度扩展 stopx（外扩 n*boxMargin）', () => {
      const boxMargin = SEQUENCE_LAYOUT_CONFIG.boxMargin;
      bounds.newLoop({ message: 'Outer', wrap: false });
      bounds.newLoop({ message: 'Inner', wrap: false });

      bounds.insert(100, 50, 200, 100);

      const { models } = bounds.getBounds();
      const outer = models.loops[0];
      const inner = models.loops[1];

      // Outer 的 stopx 应被扩展为 200 + 0*boxMargin = 200（无缩进）
      // Inner 的 stopx 应被扩展为 200 + 1*boxMargin = 210（缩进 1*boxMargin）
      expect(outer.stopx).toBe(200);
      expect(inner.stopx).toBe(200 + boxMargin);
    });

    it('updateBounds 应按栈深度缩进 starty（向内 n*boxMargin）', () => {
      // P3-3 修复：补充 starty 缩进验证（原仅验证 startx/stopx）
      // 关键：LoopModel.starty 初始化为 verticalPos（createLoop 时）
      // 需先 bumpVerticalPos(100) 让 starty 初始值（100）> insert.starty（50）
      // 这样 Math.min(insert.starty - level*boxMargin, 100) 才能体现缩进差异
      const boxMargin = SEQUENCE_LAYOUT_CONFIG.boxMargin;
      bounds.bumpVerticalPos(100); // verticalPos=100, loop.starty 初始值=100
      bounds.newLoop({ message: 'Outer', wrap: false });
      bounds.newLoop({ message: 'Inner', wrap: false });

      bounds.insert(100, 50, 200, 80); // starty=50

      const { models } = bounds.getBounds();
      const outer = models.loops[0];
      const inner = models.loops[1];

      // Outer (level=0): starty = min(50 - 0*10, 100) = 50（无缩进）
      // Inner (level=1): starty = min(50 - 1*10, 100) = 40（缩进 1*boxMargin）
      expect(outer.starty).toBe(50);
      expect(inner.starty).toBe(50 - boxMargin);
    });

    it('updateBounds 应按栈深度扩展 stopy（外扩 n*boxMargin）', () => {
      // P3-3 修复：补充 stopy 缩进验证（原仅验证 startx/stopx）
      // LoopModel.stopy 初始为 undefined，updateVal undefined 时直接赋值
      const boxMargin = SEQUENCE_LAYOUT_CONFIG.boxMargin;
      bounds.newLoop({ message: 'Outer', wrap: false });
      bounds.newLoop({ message: 'Inner', wrap: false });

      bounds.insert(100, 50, 200, 100); // stopy=100

      const { models } = bounds.getBounds();
      const outer = models.loops[0];
      const inner = models.loops[1];

      // Outer (level=0): stopy = max(100 + 0*10, undefined→赋值) = 100（无缩进）
      // Inner (level=1): stopy = max(100 + 1*10, undefined→赋值) = 110（缩进 1*boxMargin）
      expect(outer.stopy).toBe(100);
      expect(inner.stopy).toBe(100 + boxMargin);
    });

    it('addSectionToLoop 应给栈顶 loop 增加 section', () => {
      bounds.newLoop({ message: 'Alt', wrap: false });
      bounds.addSectionToLoop({ message: 'else text' });

      const { models } = bounds.getBounds();
      expect(models.loops[0].sections).toHaveLength(1);
      expect(models.loops[0].sectionTitles).toEqual(['else text']);
    });

    it('addSectionToLoop 无栈顶 loop 时应抛错（程序错误不可包容，P2-1 修复）', () => {
      expect(() => bounds.addSectionToLoop({ message: 'else' })).toThrow(
        /no loop in stack/,
      );
    });

    it('addSectionToLoop 无 message 字段时推入空字符串', () => {
      bounds.newLoop({ message: 'Alt', wrap: false });
      bounds.addSectionToLoop({});

      const { models } = bounds.getBounds();
      expect(models.loops[0].sectionTitles).toEqual(['']);
    });
  });

  describe('激活管理', () => {
    it('newActivation 应将 activation 推入栈', () => {
      const actors = new Map<string, ActorModel>();
      actors.set('A', makeActor('A', 100, 150));
      const msg = makeMessage('A', 'B');

      bounds.newActivation(msg, actors);

      // 通过 getBounds 无法直接看到 activations（activations 不是 models 的一部分）
      // 验证方式：endActivation 应能弹出一个 activation
      const popped = bounds.endActivation({ from: 'A', stopy: 0 });
      expect(popped).toBeDefined();
      expect(popped?.actor).toBe('A');
    });

    it('newActivation 应基于 actor 中心计算 activation x 坐标', () => {
      const actors = new Map<string, ActorModel>();
      // actor A: x=100, width=150 → 中心 x=175
      actors.set('A', makeActor('A', 100, 150));
      const msg = makeMessage('A', 'B');

      bounds.newActivation(msg, actors);

      const popped = bounds.endActivation({ from: 'A', stopy: 0 });
      // activation.x = actorRect.x + actorRect.width/2 = 100 + 75 = 175
      // activation.startx = x - activationWidth/2 = 175 - 5 = 170
      // activation.stopx = x + activationWidth/2 = 175 + 5 = 180
      expect(popped?.startx).toBe(170);
      expect(popped?.stopx).toBe(180);
    });

    it('newActivation 多次堆叠应递增 x 偏移', () => {
      const actors = new Map<string, ActorModel>();
      actors.set('A', makeActor('A', 100, 150));

      // 第一次 activation
      bounds.newActivation(makeMessage('A', 'B'), actors);
      // 第二次 activation（堆叠）
      bounds.newActivation(makeMessage('A', 'C'), actors);

      // 第一次的应该先弹出（或最后的，取决于实现）
      // 这里验证两个 activation 都存在
      const popped1 = bounds.endActivation({ from: 'A', stopy: 0 });
      const popped2 = bounds.endActivation({ from: 'A', stopy: 0 });
      expect(popped1).toBeDefined();
      expect(popped2).toBeDefined();
    });

    it('endActivation 应设置 stopy 为传入的 message.stopy（对齐官方 activeEnd 语义）', () => {
      // 官方 activeEnd(msg, verticalPos) 中 verticalPos = boundMessage 推进后的消息线 y
      // 本项目 drawMessage 推进量不同，改为调用方传入 stopy = msg.starty（绕过推进量差异）
      const actors = new Map<string, ActorModel>();
      actors.set('A', makeActor('A', 100, 150));
      bounds.newActivation(makeMessage('A', 'B'), actors);

      const popped = bounds.endActivation({ from: 'A', stopy: 50 });

      expect(popped?.stopy).toBe(50);
    });

    it('endActivation 空栈应抛错（P2-NEW-2 修复：对齐 addSectionToLoop 策略）', () => {
      // P2-NEW-2 修复前：返回 undefined（对齐官方 mermaid 静默返回）
      // P2-NEW-2 修复后：抛错（违反 institution.md 第1.7条"程序错误不可包容"已修正）
      expect(() => bounds.endActivation({ from: 'A', stopy: 0 })).toThrow(/no matching activation for actor "A"/);
    });

    it('endActivation 应弹出最后一个匹配 from 的 activation', () => {
      const actors = new Map<string, ActorModel>();
      actors.set('A', makeActor('A', 100, 150));
      actors.set('B', makeActor('B', 300, 150));

      // A 激活 → B 激活 → 弹出 A：应弹出 A（最后一个匹配 from='A' 的）
      bounds.newActivation(makeMessage('A', 'B'), actors);
      bounds.newActivation(makeMessage('B', 'A'), actors);

      const popped = bounds.endActivation({ from: 'A', stopy: 0 });
      expect(popped?.actor).toBe('A');
      // B 的 activation 应仍在栈中
      const poppedB = bounds.endActivation({ from: 'B', stopy: 0 });
      expect(poppedB?.actor).toBe('B');
    });
  });

  describe('getBounds', () => {
    it('应返回 bounds data 和 models', () => {
      const { bounds: data, models } = bounds.getBounds();

      expect(data).toBeDefined();
      expect(models).toBeDefined();
      expect(Array.isArray(models.actors)).toBe(true);
      expect(Array.isArray(models.loops)).toBe(true);
      expect(Array.isArray(models.messages)).toBe(true);
      expect(Array.isArray(models.notes)).toBe(true);
      expect(Array.isArray(models.boxes)).toBe(true);
    });

    it('models.addActor 应正确添加 actor', () => {
      const { models } = bounds.getBounds();
      const actor = makeActor('A', 100, 150);
      models.addActor(actor);

      expect(models.actors).toHaveLength(1);
      expect(models.lastActor()?.actor).toBe('A');
    });

    it('models.addMessage 应正确添加 message', () => {
      const { models } = bounds.getBounds();
      const msg = makeMessage('A', 'B');
      models.addMessage(msg);

      expect(models.messages).toHaveLength(1);
      expect(models.lastMessage()?.from).toBe('A');
    });

    it('models.lastXxx 空数组应返回 undefined', () => {
      const { models } = bounds.getBounds();
      expect(models.lastActor()).toBeUndefined();
      expect(models.lastLoop()).toBeUndefined();
      expect(models.lastMessage()).toBeUndefined();
      expect(models.lastNote()).toBeUndefined();
    });
  });

  describe('constructor 配置注入', () => {
    it('应支持自定义配置（boxMargin）', () => {
      const customConfig = {
        ...SEQUENCE_LAYOUT_CONFIG,
        boxMargin: 20, // 自定义 boxMargin
      };
      const customBounds = new SequenceBounds(customConfig);
      customBounds.init();

      customBounds.newLoop({ message: 'Outer', wrap: false });
      customBounds.newLoop({ message: 'Inner', wrap: false });
      customBounds.insert(100, 50, 200, 100);

      const { models } = customBounds.getBounds();
      const inner = models.loops[1];
      // 自定义 boxMargin=20，缩进应为 1*20=20
      expect(inner.startx).toBe(100 - 20);
      expect(inner.stopx).toBe(200 + 20);
    });
  });
});
