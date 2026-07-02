/**
 * B3.1 遗漏修复测试 — BoundsModels 新增 activations 字段
 *
 * 单一职责：验证 BoundsModels 接口包含 activations 字段，且 newActivation 同步 push 到 models.activations
 *
 * 背景（设计文档 v9 问题2）：
 *   - B3.1 实现时遗漏了 BoundsModels.activations 字段
 *   - ActivationModel 仅在 SequenceBounds 私有栈 this.activations 中
 *   - endActivation 会 splice 弹出私有栈，渲染层无法访问
 *   - B3.3 改造需要 layout.models.activations 作为渲染数据源
 *   - 修复：BoundsModels 新增 activations 字段，newActivation 同步 push 到 models.activations
 *
 * Red 阶段说明：
 *   - 当前 BoundsModels 接口无 activations 字段
 *   - TypeScript 编译失败（models.activations 属性不存在）= Red 状态
 *   - Green 阶段新增字段后，测试通过
 */
import { describe, it, expect } from 'vitest';
import { SequenceBounds } from '@/sequence/sequence-bounds';
import { SEQUENCE_LAYOUT_CONFIG } from '@/sequence/sequence-constants';
import type { ActivationModel, MessageModel, ActorModel } from '@/sequence/sequence-bounds';

describe('BoundsModels activations 字段（B3.1 遗漏修复）', () => {
  it('BoundsModels 应包含 activations 字段（初始为空数组）', () => {
    const bounds = new SequenceBounds(SEQUENCE_LAYOUT_CONFIG);
    bounds.init();
    const { models } = bounds.getBounds();

    // 当前无 activations 字段 → Red 失败
    expect(models.activations).toBeDefined();
    expect(Array.isArray(models.activations)).toBe(true);
    expect(models.activations.length).toBe(0);
  });

  it('newActivation 应同步 push 到 models.activations（持久记录，不随 endActivation 弹出）', () => {
    const bounds = new SequenceBounds(SEQUENCE_LAYOUT_CONFIG);
    bounds.init();

    // 准备 actors（newActivation 需要查 actor.startx/width）
    const actors = new Map<string, ActorModel>();
    const actor: ActorModel = {
      startx: 100,
      starty: 50,
      stopx: 250,
      stopy: 115,
      width: 150,
      height: 65,
      actor: 'actor-1',
      description: 'Alice',
      box: null,
    };
    actors.set('actor-1', actor);

    // 构造 message（newActivation 需要 message.from）
    const message: MessageModel = {
      startx: 100,
      stopx: 250,
      starty: 150,
      stopy: 150,
      message: 'hello',
      type: 0,
      wrap: false,
      width: 35,
      height: 0,
      fromBounds: 100,
      toBounds: 250,
      from: 'actor-1',
      to: 'actor-2',
      sequenceIndex: 0,
      sequenceVisible: false,
      id: 'msg-1',
    };

    // 调用 newActivation
    bounds.newActivation(message, actors);

    const { models } = bounds.getBounds();
    // models.activations 应有 1 个记录（持久记录）
    expect(models.activations.length).toBe(1);
    expect(models.activations[0].actor).toBe('actor-1');
    expect(models.activations[0].startx).toBeDefined();
    expect(models.activations[0].stopx).toBeDefined();
  });

  it('endActivation 应仅 splice 私有栈，不影响 models.activations 持久记录', () => {
    const bounds = new SequenceBounds(SEQUENCE_LAYOUT_CONFIG);
    bounds.init();

    const actors = new Map<string, ActorModel>();
    actors.set('actor-1', {
      startx: 100, starty: 50, stopx: 250, stopy: 115,
      width: 150, height: 65, actor: 'actor-1', description: 'Alice', box: null,
    });

    const msg: MessageModel = {
      startx: 100, stopx: 250, starty: 150, stopy: 150,
      message: 'hello', type: 0, wrap: false, width: 35, height: 0,
      fromBounds: 100, toBounds: 250, from: 'actor-1', to: 'actor-2',
      sequenceIndex: 0, sequenceVisible: false, id: 'msg-1',
    };

    bounds.newActivation(msg, actors);
    bounds.endActivation({ from: 'actor-1', stopy: 150 });

    const { models } = bounds.getBounds();
    // endActivation 仅 splice 私有栈，models.activations 仍保留 1 个记录
    // 对齐 newLoop/endLoop 模式（endLoop pop 栈，models.loops 仍保留）
    expect(models.activations.length).toBe(1);
    expect(models.activations[0].actor).toBe('actor-1');
    // stopy 应在 endActivation 时被填入传入的 message.stopy（对齐官方 activeEnd 语义）
    expect(models.activations[0].stopy).toBe(150);
  });

  it('多次 newActivation 应累积到 models.activations', () => {
    const bounds = new SequenceBounds(SEQUENCE_LAYOUT_CONFIG);
    bounds.init();

    const actors = new Map<string, ActorModel>();
    actors.set('actor-1', {
      startx: 100, starty: 50, stopx: 250, stopy: 115,
      width: 150, height: 65, actor: 'actor-1', description: 'Alice', box: null,
    });

    const makeMsg = (id: string): MessageModel => ({
      startx: 100, stopx: 250, starty: 150, stopy: 150,
      message: 'hello', type: 0, wrap: false, width: 35, height: 0,
      fromBounds: 100, toBounds: 250, from: 'actor-1', to: 'actor-2',
      sequenceIndex: 0, sequenceVisible: false, id,
    });

    bounds.newActivation(makeMsg('msg-1'), actors);
    bounds.newActivation(makeMsg('msg-2'), actors);
    bounds.newActivation(makeMsg('msg-3'), actors);

    const { models } = bounds.getBounds();
    // 3 次 newActivation 累积到 models.activations
    expect(models.activations.length).toBe(3);
  });

  it('clear 应重置 models.activations 为空数组', () => {
    const bounds = new SequenceBounds(SEQUENCE_LAYOUT_CONFIG);
    bounds.init();

    const actors = new Map<string, ActorModel>();
    actors.set('actor-1', {
      startx: 100, starty: 50, stopx: 250, stopy: 115,
      width: 150, height: 65, actor: 'actor-1', description: 'Alice', box: null,
    });

    const msg: MessageModel = {
      startx: 100, stopx: 250, starty: 150, stopy: 150,
      message: 'hello', type: 0, wrap: false, width: 35, height: 0,
      fromBounds: 100, toBounds: 250, from: 'actor-1', to: 'actor-2',
      sequenceIndex: 0, sequenceVisible: false, id: 'msg-1',
    };

    bounds.newActivation(msg, actors);
    expect(bounds.getBounds().models.activations.length).toBe(1);

    bounds.init();
    expect(bounds.getBounds().models.activations.length).toBe(0);
  });
});
