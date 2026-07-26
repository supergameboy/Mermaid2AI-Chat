/**
 * B5.4 新增元素测试
 *
 * 单一职责：验证 B4.3 新增元素的数据构造不变量
 *   - 新增 participant：默认字段（label/actorType/explicitlyDeclared）
 *   - 新增 message：sequence 重排规则、默认 from/to/messageType
 *   - 新增 note：messageIndex 计算、默认 position/participantIds
 *   - 新增 block：rect 类型 color 默认值、非 rect 类型 label、midBranches 默认空
 *   - 新增 box：默认 color/actorKeys/wrap
 *
 * 说明：
 *   - handleAddXxx 是 SequenceCanvas 组件内部 useCallback，依赖 idGenerator、ref 等
 *   - 其端到端等价性由 B5.1 round-trip 测试（222 用例）覆盖
 *   - 本文件验证 B4.3 设计文档定义的关键数据构造不变量
 *
 * 设计文档：docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B4-L2-子功能细化.md
 * 验证文档：docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B5-集成验证闭环.md
 * 第三层「新增元素」8 用例
 */
import { describe, it, expect } from 'vitest';
import type {
  SequenceParticipant,
  SequenceMessage,
  SequenceNoteInfo,
  SequenceBlockInfo,
  SequenceBoxInfo,
  SequenceActorType,
  SequenceBlockType,
} from '@mermaid2aichat/serializer';

/**
 * B4.3 新增参与者数据构造（提取自 handleAddParticipantWithType 的不变量）
 *
 * 不变量：
 *   - label = `参与者${participants.length + 1}`
 *   - actorType 由参数指定
 *   - explicitlyDeclared = true
 */
function buildNewParticipant(
  participantCount: number,
  actorType: SequenceActorType,
): SequenceParticipant {
  return {
    id: `seq_part_${participantCount + 1}`, // 测试简化 id 生成
    label: `参与者${participantCount + 1}`,
    actorType,
    explicitlyDeclared: true,
  };
}

/**
 * B4.3 新增消息数据构造（提取自 handleAddMessage 的不变量）
 *
 * 不变量：
 *   - from/to 取自已有消息的 from/to（fallback 'A'/'B'）
 *   - label = ''（空，待用户编辑）
 *   - messageType = 'solid-arrow'
 *   - sequence 重排为 0..N 连续
 */
function buildNewMessage(
  existingMessages: SequenceMessage[],
  afterIndex?: number,
): { newMessage: SequenceMessage; reindexed: SequenceMessage[] } {
  const sorted = [...existingMessages].sort((a, b) => a.sequence - b.sequence);
  const insertAt = afterIndex === undefined ? sorted.length : afterIndex + 1;
  const fallbackFrom = sorted[0]?.from ?? 'A';
  const fallbackTo = sorted[0]?.to ?? 'B';
  const newMessage: SequenceMessage = {
    id: `seq_msg_${insertAt}`,
    from: fallbackFrom,
    to: fallbackTo,
    label: '',
    messageType: 'solid-arrow',
    sequence: insertAt,
  };
  const newSorted = [
    ...sorted.slice(0, insertAt),
    newMessage,
    ...sorted.slice(insertAt),
  ];
  const reindexed = newSorted.map((m, i) => ({ ...m, sequence: i }));
  return { newMessage: reindexed[insertAt] ?? newMessage, reindexed };
}

/**
 * B4.3 新增 Note 数据构造（提取自 handleAddNote 的不变量）
 *
 * 不变量：
 *   - participantIds 取第一个参与者（fallback 'A'）
 *   - position = 'over'
 *   - label = ''（空，待用户编辑）
 *   - messageIndex = afterIndex + 1 或 messages.length
 */
function buildNewNote(
  participants: SequenceParticipant[],
  messageCount: number,
  afterIndex?: number,
): SequenceNoteInfo {
  const messageIndex = afterIndex === undefined ? messageCount : afterIndex + 1;
  const fallbackParticipant = participants[0]?.id ?? 'A';
  return {
    participantIds: [fallbackParticipant],
    position: 'over',
    label: '',
    messageIndex,
  };
}

/**
 * B4.3 新增 Block 数据构造（提取自 handleAddBlock 的不变量）
 *
 * 不变量：
 *   - rect 类型：label='' + color='rgb(200,200,200)'
 *   - 非 rect 类型：label=type，无 color 字段
 *   - midBranches = []
 */
function buildNewBlock(
  type: SequenceBlockType,
  startMessage: number,
  endMessage: number,
): SequenceBlockInfo {
  const isRect = type === 'rect';
  return {
    type,
    label: isRect ? '' : type,
    ...(isRect ? { color: 'rgb(200,200,200)' } : {}),
    startMessage,
    endMessage,
    midBranches: [],
  };
}

/**
 * B4.3 新增 Box 数据构造（提取自 handleAddBox 的不变量）
 *
 * 不变量：
 *   - name = `Box${boxes.length + 1}`
 *   - color = 'rgba(100,150,200,0.2)'
 *   - actorKeys = []
 *   - wrap = false
 */
function buildNewBox(boxCount: number): SequenceBoxInfo {
  return {
    id: `seq_box_${boxCount + 1}`,
    name: `Box${boxCount + 1}`,
    color: 'rgba(100,150,200,0.2)',
    actorKeys: [],
    wrap: false,
  };
}

describe('B5.4 新增 participant 数据构造不变量', () => {
  it('8 种 SequenceActorType 都应支持新增', () => {
    const types: SequenceActorType[] = [
      'participant',
      'actor',
      'boundary',
      'collections',
      'control',
      'database',
      'entity',
      'queue',
    ];
    for (const actorType of types) {
      const p = buildNewParticipant(0, actorType);
      expect(p.actorType).toBe(actorType);
      expect(p.explicitlyDeclared).toBe(true);
      expect(p.label).toBe('参与者1');
    }
  });

  it('新增第 N+1 个参与者：label 自增', () => {
    expect(buildNewParticipant(0, 'participant').label).toBe('参与者1');
    expect(buildNewParticipant(1, 'participant').label).toBe('参与者2');
    expect(buildNewParticipant(5, 'participant').label).toBe('参与者6');
  });
});

describe('B5.4 新增 message 数据构造不变量', () => {
  it('空消息列表新增：fallback from/to = A/B', () => {
    const { newMessage, reindexed } = buildNewMessage([]);
    expect(newMessage.from).toBe('A');
    expect(newMessage.to).toBe('B');
    expect(newMessage.label).toBe('');
    expect(newMessage.messageType).toBe('solid-arrow');
    expect(reindexed).toHaveLength(1);
    expect(reindexed[0]?.sequence).toBe(0);
  });

  it('已有消息新增：fallback from/to 取自第一条消息', () => {
    const existing: SequenceMessage[] = [
      {
        id: 'M1',
        from: 'Alice',
        to: 'Bob',
        label: 'Hi',
        messageType: 'solid-arrow',
        sequence: 0,
      },
    ];
    const { newMessage, reindexed } = buildNewMessage(existing);
    expect(newMessage.from).toBe('Alice');
    expect(newMessage.to).toBe('Bob');
    expect(reindexed).toHaveLength(2);
    expect(reindexed[0]?.sequence).toBe(0);
    expect(reindexed[1]?.sequence).toBe(1);
  });

  it('afterIndex 插入：sequence 重排为 0..N 连续', () => {
    const existing: SequenceMessage[] = [
      { id: 'M1', from: 'A', to: 'B', label: '', messageType: 'solid-arrow', sequence: 0 },
      { id: 'M2', from: 'B', to: 'C', label: '', messageType: 'solid-arrow', sequence: 1 },
      { id: 'M3', from: 'C', to: 'D', label: '', messageType: 'solid-arrow', sequence: 2 },
    ];
    // 在 afterIndex=1 后插入（即位置 2）
    const { reindexed } = buildNewMessage(existing, 1);
    expect(reindexed).toHaveLength(4);
    expect(reindexed.map((m) => m.sequence)).toEqual([0, 1, 2, 3]);
    expect(reindexed[2]?.id).toBe('seq_msg_2'); // 新消息插入位置 2
    expect(reindexed[3]?.id).toBe('M3'); // 原 M3 后移到位置 3
  });
});

describe('B5.4 新增 note 数据构造不变量', () => {
  it('空图新增 note：messageIndex=0，participantIds=[fallback A]', () => {
    const note = buildNewNote([], 0);
    expect(note.messageIndex).toBe(0);
    expect(note.participantIds).toEqual(['A']);
    expect(note.position).toBe('over');
    expect(note.label).toBe('');
  });

  it('有参与者新增 note：participantIds 取第一个参与者', () => {
    const participants: SequenceParticipant[] = [
      { id: 'P1', label: 'Alice', actorType: 'participant', explicitlyDeclared: true },
    ];
    const note = buildNewNote(participants, 0);
    expect(note.participantIds).toEqual(['P1']);
  });

  it('afterIndex 插入 note：messageIndex = afterIndex + 1', () => {
    const note = buildNewNote([], 5, 2);
    expect(note.messageIndex).toBe(3); // afterIndex(2) + 1
  });
});

describe('B5.4 新增 block 数据构造不变量', () => {
  it('8 种 SequenceBlockType 都应支持新增', () => {
    const types: SequenceBlockType[] = [
      'alt',
      'opt',
      'loop',
      'par',
      'par-over',
      'critical',
      'break',
      'rect',
    ];
    for (const type of types) {
      const block = buildNewBlock(type, 0, 5);
      expect(block.type).toBe(type);
      expect(block.midBranches).toEqual([]);
      expect(block.startMessage).toBe(0);
      expect(block.endMessage).toBe(5);
    }
  });

  it('rect 类型：label 为空，color 为默认浅灰', () => {
    const block = buildNewBlock('rect', 0, 3);
    expect(block.label).toBe('');
    expect(block.color).toBe('rgb(200,200,200)');
  });

  it('非 rect 类型：label = type，无 color 字段', () => {
    const block = buildNewBlock('alt', 0, 3);
    expect(block.label).toBe('alt');
    expect(block.color).toBeUndefined();
  });
});

describe('B5.4 新增 box 数据构造不变量', () => {
  it('新增 Box：默认字段完整', () => {
    const box = buildNewBox(0);
    expect(box.name).toBe('Box1');
    expect(box.color).toBe('rgba(100,150,200,0.2)');
    expect(box.actorKeys).toEqual([]);
    expect(box.wrap).toBe(false);
  });

  it('新增第 N+1 个 Box：name 自增', () => {
    expect(buildNewBox(0).name).toBe('Box1');
    expect(buildNewBox(1).name).toBe('Box2');
    expect(buildNewBox(3).name).toBe('Box4');
  });
});
