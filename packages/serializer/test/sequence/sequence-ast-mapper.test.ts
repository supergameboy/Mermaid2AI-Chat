/**
 * mapCanvasStateToAst 逆向映射行为验证测试
 *
 * TC-B2-001 验证点：
 *   1. nodes → actors Map 正确
 *   2. edges → messages[] 正确（含 activate/create/destroy）
 *   3. metadata.notes → notes[] 正确
 *   4. metadata.sequenceBoxes → boxes[] 正确
 *   5. metadata.blocks → messages[] 块标记正确
 *   6. edge.data.create/destroy → createdActors/destroyedActors Map 正确
 *   7. metadata.autonumber → sequenceNumbersEnabled 正确
 *   8. metadata.accTitle/accDescription → accTitle/accDescr 正确
 *
 * 数据流对称性验证：mapCanvasStateToAst 是 mapAstToCanvasState 的逆向映射，
 * messages 数组顺序应与正向映射等价（普通消息/Note/块标记按 messageSequence 排序）。
 */
import { describe, it, expect } from 'vitest';
import { mapCanvasStateToAst } from '../../src/parser/sequence/sequence-ast-mapper.js';
import { LINETYPE, PLACEMENT } from '../../src/parser/sequence/constants.js';
import type {
  GraphCanvasState,
  MermaidNode,
  MermaidEdge,
  SequenceArrowType,
  SequenceBlockInfo,
  SequenceNoteInfo,
  SequenceBoxInfo,
} from '../../src/types.js';

// ============================================================
// 测试辅助函数
// ============================================================

function createSequenceCanvas(
  nodes: MermaidNode[] = [],
  edges: MermaidEdge[] = [],
  metadata: Record<string, unknown> = {},
): GraphCanvasState {
  return {
    diagramType: 'sequenceDiagram',
    nodes,
    edges,
    metadata,
  };
}

function createParticipantNode(
  id: string,
  label?: string,
  actorType: 'participant' | 'actor' = 'participant',
): MermaidNode {
  return {
    id,
    type: 'sequence-participant',
    position: { x: 0, y: 0 },
    data: {
      label: label ?? id,
      shape: 'rect',
      participantType: actorType,
      sequenceActorType: actorType === 'actor' ? 'actor' : 'participant',
      sequenceActorWrap: false,
    },
  };
}

function createMessageEdge(
  id: string,
  source: string,
  target: string,
  message: string,
  messageType: SequenceArrowType = 'solid-arrow',
  sequence = 0,
  extra: { activate?: boolean; deactivate?: boolean; create?: boolean; destroy?: boolean } = {},
): MermaidEdge {
  return {
    id,
    source,
    target,
    type: 'sequence-message',
    data: {
      edgeStyle: messageType.startsWith('dotted') ? 'dotted-arrow' : 'arrow',
      label: message,
      messageType,
      sequence,
      ...extra,
    },
  };
}

// ============================================================
// 测试用例
// ============================================================

describe('mapCanvasStateToAst 逆向映射验证', () => {
  // ----------------------------------------------------------
  // 验证点 1: nodes → actors Map
  // ----------------------------------------------------------
  describe('验证点1: nodes → actors Map', () => {
    it('应将 nodes 映射为 actors Map（id → Actor）', () => {
      const canvas = createSequenceCanvas([
        createParticipantNode('A', 'Alice'),
        createParticipantNode('B', 'Bob'),
      ]);

      const ast = mapCanvasStateToAst(canvas);

      expect(ast.actors.size).toBe(2);
      const actorA = ast.actors.get('A');
      const actorB = ast.actors.get('B');
      expect(actorA).toBeDefined();
      expect(actorB).toBeDefined();
      expect(actorA?.name).toBe('Alice');
      expect(actorB?.name).toBe('Bob');
      expect(actorA?.description).toBe('Alice');
      expect(actorB?.description).toBe('Bob');
    });

    it('应按 nodes 顺序构建 prevActor/nextActor 双向链表', () => {
      const canvas = createSequenceCanvas([
        createParticipantNode('A', 'Alice'),
        createParticipantNode('B', 'Bob'),
        createParticipantNode('C', 'Carol'),
      ]);

      const ast = mapCanvasStateToAst(canvas);

      const actorA = ast.actors.get('A');
      const actorB = ast.actors.get('B');
      const actorC = ast.actors.get('C');
      expect(actorA?.prevActor).toBeUndefined();
      expect(actorA?.nextActor).toBe('B');
      expect(actorB?.prevActor).toBe('A');
      expect(actorB?.nextActor).toBe('C');
      expect(actorC?.prevActor).toBe('B');
      expect(actorC?.nextActor).toBeUndefined();
    });

    it('应保留参与者类型（actor/participant）', () => {
      const canvas = createSequenceCanvas([
        createParticipantNode('A', 'Alice', 'actor'),
        createParticipantNode('B', 'Bob', 'participant'),
      ]);

      const ast = mapCanvasStateToAst(canvas);

      expect(ast.actors.get('A')?.type).toBe('actor');
      expect(ast.actors.get('B')?.type).toBe('participant');
    });
  });

  // ----------------------------------------------------------
  // 验证点 2: edges → messages[]
  // ----------------------------------------------------------
  describe('验证点2: edges → messages[]', () => {
    it('应将 edges 映射为 messages[]（含 from/to/message/type）', () => {
      const canvas = createSequenceCanvas(
        [createParticipantNode('A'), createParticipantNode('B')],
        [createMessageEdge('e1', 'A', 'B', 'Hello', 'solid-arrow', 0)],
      );

      const ast = mapCanvasStateToAst(canvas);

      // 普通消息（非块标记/Note/AUTONUMBER）
      const normalMessages = ast.messages.filter(
        (m) =>
          m.type !== LINETYPE.NOTE &&
          m.type !== LINETYPE.AUTONUMBER &&
          !isBlockLinetype(m.type),
      );
      expect(normalMessages.length).toBe(1);
      expect(normalMessages[0]?.from).toBe('A');
      expect(normalMessages[0]?.to).toBe('B');
      expect(normalMessages[0]?.message).toBe('Hello');
      expect(normalMessages[0]?.type).toBe(LINETYPE.SOLID);
    });

    it('应将 messageType 反向映射为 LINETYPE', () => {
      const canvas = createSequenceCanvas(
        [createParticipantNode('A'), createParticipantNode('B')],
        [
          createMessageEdge('e1', 'A', 'B', 'msg1', 'solid-arrow', 0),
          createMessageEdge('e2', 'A', 'B', 'msg2', 'dotted-arrow', 1),
          createMessageEdge('e3', 'A', 'B', 'msg3', 'solid-open', 2),
        ],
      );

      const ast = mapCanvasStateToAst(canvas);

      const normalMessages = ast.messages.filter((m) => m.type === LINETYPE.SOLID);
      expect(normalMessages.length).toBe(1);
      expect(normalMessages[0]?.message).toBe('msg1');

      const dottedMessages = ast.messages.filter((m) => m.type === LINETYPE.DOTTED);
      expect(dottedMessages.length).toBe(1);
      expect(dottedMessages[0]?.message).toBe('msg2');

      const openMessages = ast.messages.filter((m) => m.type === LINETYPE.SOLID_OPEN);
      expect(openMessages.length).toBe(1);
      expect(openMessages[0]?.message).toBe('msg3');
    });

    it('应将 central-connection messageType 映射为对应 LINETYPE', () => {
      const canvas = createSequenceCanvas(
        [createParticipantNode('A'), createParticipantNode('B')],
        [
          createMessageEdge('e1', 'A', 'B', 'msg1', 'central-connection', 0),
          createMessageEdge('e2', 'A', 'B', 'msg2', 'central-connection-reverse', 1),
          createMessageEdge('e3', 'A', 'B', 'msg3', 'central-connection-dual', 2),
        ],
      );

      const ast = mapCanvasStateToAst(canvas);

      expect(ast.messages.filter((m) => m.type === LINETYPE.CENTRAL_CONNECTION).length).toBe(1);
      expect(ast.messages.filter((m) => m.type === LINETYPE.CENTRAL_CONNECTION_REVERSE).length).toBe(1);
      expect(ast.messages.filter((m) => m.type === LINETYPE.CENTRAL_CONNECTION_DUAL).length).toBe(1);
    });

    it('应保留 activate 字段', () => {
      const canvas = createSequenceCanvas(
        [createParticipantNode('A'), createParticipantNode('B')],
        [createMessageEdge('e1', 'A', 'B', 'Hello', 'solid-arrow', 0, { activate: true })],
      );

      const ast = mapCanvasStateToAst(canvas);

      const normalMessages = ast.messages.filter((m) => m.type === LINETYPE.SOLID);
      expect(normalMessages[0]?.activate).toBe(true);
    });

    it('应按 sequence 排序 messages', () => {
      const canvas = createSequenceCanvas(
        [createParticipantNode('A'), createParticipantNode('B')],
        [
          createMessageEdge('e2', 'A', 'B', 'second', 'solid-arrow', 1),
          createMessageEdge('e1', 'A', 'B', 'first', 'solid-arrow', 0),
          createMessageEdge('e3', 'A', 'B', 'third', 'solid-arrow', 2),
        ],
      );

      const ast = mapCanvasStateToAst(canvas);

      const normalMessages = ast.messages.filter((m) => m.type === LINETYPE.SOLID);
      expect(normalMessages[0]?.message).toBe('first');
      expect(normalMessages[1]?.message).toBe('second');
      expect(normalMessages[2]?.message).toBe('third');
    });
  });

  // ----------------------------------------------------------
  // 验证点 3: metadata.notes → notes[]
  // ----------------------------------------------------------
  describe('验证点3: metadata.notes → notes[]', () => {
    it('应将 metadata.notes 映射为 notes[]', () => {
      const notes: SequenceNoteInfo[] = [
        { participantId: 'B', position: 'left', label: 'Note text', messageIndex: 0 },
      ];
      const canvas = createSequenceCanvas(
        [createParticipantNode('A'), createParticipantNode('B')],
        [createMessageEdge('e1', 'A', 'B', 'Hello', 'solid-arrow', 0)],
        { notes },
      );

      const ast = mapCanvasStateToAst(canvas);

      expect(ast.notes.length).toBe(1);
      expect(ast.notes[0]?.actor.actor).toBe('B');
      expect(ast.notes[0]?.message).toBe('Note text');
      expect(ast.notes[0]?.placement).toBe(PLACEMENT.LEFTOF);
    });

    it('应将 Note position 映射为 PLACEMENT 常量', () => {
      const notes: SequenceNoteInfo[] = [
        { participantId: 'A', position: 'right', label: 'right note', messageIndex: 0 },
        { participantId: 'B', position: 'over', label: 'over note', messageIndex: 0 },
      ];
      const canvas = createSequenceCanvas(
        [createParticipantNode('A'), createParticipantNode('B')],
        [],
        { notes },
      );

      const ast = mapCanvasStateToAst(canvas);

      expect(ast.notes[0]?.placement).toBe(PLACEMENT.RIGHTOF);
      expect(ast.notes[1]?.placement).toBe(PLACEMENT.OVER);
    });

    it('应将 Note 作为消息插入到 messages 数组（按 messageIndex 位置）', () => {
      const notes: SequenceNoteInfo[] = [
        { participantId: 'B', position: 'left', label: 'Note1', messageIndex: 1 },
      ];
      const canvas = createSequenceCanvas(
        [createParticipantNode('A'), createParticipantNode('B')],
        [
          createMessageEdge('e1', 'A', 'B', 'first', 'solid-arrow', 0),
          createMessageEdge('e2', 'A', 'B', 'second', 'solid-arrow', 1),
        ],
        { notes },
      );

      const ast = mapCanvasStateToAst(canvas);

      // Note1.messageIndex=1 指向 sequence=1 的普通消息（second）
      // Note 应插入到 second 之前、first 之后
      const noteMessage = ast.messages.find((m) => m.type === LINETYPE.NOTE);
      expect(noteMessage).toBeDefined();
      expect(noteMessage?.from).toBe('B');
      expect(noteMessage?.message).toBe('Note1');

      // 验证顺序：first, Note1, second
      const firstIdx = ast.messages.findIndex((m) => m.message === 'first');
      const noteIdx = ast.messages.findIndex((m) => m.type === LINETYPE.NOTE);
      const secondIdx = ast.messages.findIndex((m) => m.message === 'second');
      expect(firstIdx).toBeLessThan(noteIdx);
      expect(noteIdx).toBeLessThan(secondIdx);
    });
  });

  // ----------------------------------------------------------
  // 验证点 4: metadata.sequenceBoxes → boxes[]
  // ----------------------------------------------------------
  describe('验证点4: metadata.sequenceBoxes → boxes[]', () => {
    it('应将 metadata.sequenceBoxes 映射为 boxes[]', () => {
      const sequenceBoxes: SequenceBoxInfo[] = [
        { id: 'box-0', name: 'Group1', color: 'rgba(0,255,0,0.5)', actorKeys: ['A', 'B'] },
      ];
      const canvas = createSequenceCanvas(
        [createParticipantNode('A'), createParticipantNode('B')],
        [],
        { sequenceBoxes },
      );

      const ast = mapCanvasStateToAst(canvas);

      expect(ast.boxes.length).toBe(1);
      expect(ast.boxes[0]?.name).toBe('Group1');
      expect(ast.boxes[0]?.fill).toBe('rgba(0,255,0,0.5)');
      expect(ast.boxes[0]?.actorKeys).toEqual(['A', 'B']);
    });

    it('应将 box 关联到 actor.box（通过 actorKeys）', () => {
      const sequenceBoxes: SequenceBoxInfo[] = [
        { id: 'box-0', name: 'Group1', color: 'transparent', actorKeys: ['A', 'B'] },
      ];
      const canvas = createSequenceCanvas(
        [
          createParticipantNode('A'),
          createParticipantNode('B'),
          createParticipantNode('C'),
        ],
        [],
        { sequenceBoxes },
      );

      const ast = mapCanvasStateToAst(canvas);

      // A 和 B 应关联到 box-0
      expect(ast.actors.get('A')?.box).toBe(ast.boxes[0]);
      expect(ast.actors.get('B')?.box).toBe(ast.boxes[0]);
      // C 不在任何 box 中
      expect(ast.actors.get('C')?.box).toBeUndefined();
    });
  });

  // ----------------------------------------------------------
  // 验证点 5: metadata.blocks → messages[] 块标记
  // ----------------------------------------------------------
  describe('验证点5: metadata.blocks → messages[] 块标记', () => {
    it('应将 block start/end 映射为 messages 中的块标记消息', () => {
      const blocks: SequenceBlockInfo[] = [
        { type: 'loop', label: '3 times', startMessage: 0, endMessage: 1 },
      ];
      const canvas = createSequenceCanvas(
        [createParticipantNode('A'), createParticipantNode('B')],
        [createMessageEdge('e1', 'A', 'B', 'Hello', 'solid-arrow', 0)],
        { blocks },
      );

      const ast = mapCanvasStateToAst(canvas);

      // 应包含 LOOP_START 和 LOOP_END 两个块标记
      const loopStart = ast.messages.find((m) => m.type === LINETYPE.LOOP_START);
      const loopEnd = ast.messages.find((m) => m.type === LINETYPE.LOOP_END);
      expect(loopStart).toBeDefined();
      expect(loopEnd).toBeDefined();
      expect(typeof loopStart?.message === 'string' ? loopStart.message : '').toBe('3 times');
    });

    it('应按 startMessage/endMessage 正确插入块标记（顺序验证）', () => {
      // ast.messages 期望顺序: [LOOP_START, Msg1, LOOP_END, Msg2]
      const blocks: SequenceBlockInfo[] = [
        { type: 'loop', label: 'loop', startMessage: 0, endMessage: 1 },
      ];
      const canvas = createSequenceCanvas(
        [createParticipantNode('A'), createParticipantNode('B')],
        [
          createMessageEdge('e1', 'A', 'B', 'inside', 'solid-arrow', 0),
          createMessageEdge('e2', 'A', 'B', 'outside', 'solid-arrow', 1),
        ],
        { blocks },
      );

      const ast = mapCanvasStateToAst(canvas);

      const loopStartIdx = ast.messages.findIndex((m) => m.type === LINETYPE.LOOP_START);
      const insideIdx = ast.messages.findIndex((m) => m.message === 'inside');
      const loopEndIdx = ast.messages.findIndex((m) => m.type === LINETYPE.LOOP_END);
      const outsideIdx = ast.messages.findIndex((m) => m.message === 'outside');

      expect(loopStartIdx).toBeLessThan(insideIdx);
      expect(insideIdx).toBeLessThan(loopEndIdx);
      expect(loopEndIdx).toBeLessThan(outsideIdx);
    });

    it('应将 alt 块映射为 ALT_START/ALT_END', () => {
      const blocks: SequenceBlockInfo[] = [
        { type: 'alt', label: 'Yes', startMessage: 0, endMessage: 1 },
      ];
      const canvas = createSequenceCanvas(
        [createParticipantNode('A'), createParticipantNode('B')],
        [createMessageEdge('e1', 'A', 'B', 'msg', 'solid-arrow', 0)],
        { blocks },
      );

      const ast = mapCanvasStateToAst(canvas);

      expect(ast.messages.find((m) => m.type === LINETYPE.ALT_START)).toBeDefined();
      expect(ast.messages.find((m) => m.type === LINETYPE.ALT_END)).toBeDefined();
    });

    it('应将 rect 块映射为 RECT_START/RECT_END（含 label 作为颜色）', () => {
      const blocks: SequenceBlockInfo[] = [
        { type: 'rect', label: 'rgb(255,0,0)', startMessage: 0, endMessage: 1 },
      ];
      const canvas = createSequenceCanvas(
        [createParticipantNode('A'), createParticipantNode('B')],
        [createMessageEdge('e1', 'A', 'B', 'msg', 'solid-arrow', 0)],
        { blocks },
      );

      const ast = mapCanvasStateToAst(canvas);

      const rectStart = ast.messages.find((m) => m.type === LINETYPE.RECT_START);
      expect(rectStart).toBeDefined();
      expect(typeof rectStart?.message === 'string' ? rectStart.message : '').toBe('rgb(255,0,0)');
    });
  });

  // ----------------------------------------------------------
  // 验证点 6: edge.data.create/destroy → createdActors/destroyedActors
  // ----------------------------------------------------------
  describe('验证点6: edge.data.create/destroy → createdActors/destroyedActors', () => {
    it('应从 edge.data.create 派生 createdActors Map', () => {
      const canvas = createSequenceCanvas(
        [createParticipantNode('A'), createParticipantNode('B')],
        [
          createMessageEdge('e1', 'A', 'B', 'Hello', 'solid-arrow', 0, { create: true }),
        ],
      );

      const ast = mapCanvasStateToAst(canvas);

      expect(ast.createdActors.size).toBe(1);
      expect(ast.createdActors.has('B')).toBe(true);
      // 值为消息序号（edge 对应 Message 在 messages 数组中的索引）
      const msgIndex = ast.createdActors.get('B');
      expect(msgIndex).toBeDefined();
      expect(typeof msgIndex).toBe('number');
    });

    it('应从 edge.data.destroy 派生 destroyedActors Map', () => {
      const canvas = createSequenceCanvas(
        [createParticipantNode('A'), createParticipantNode('B')],
        [
          createMessageEdge('e1', 'A', 'B', 'Hello', 'solid-arrow', 0, { destroy: true }),
        ],
      );

      const ast = mapCanvasStateToAst(canvas);

      expect(ast.destroyedActors.size).toBe(1);
      expect(ast.destroyedActors.has('B')).toBe(true);
      const msgIndex = ast.destroyedActors.get('B');
      expect(msgIndex).toBeDefined();
      expect(typeof msgIndex).toBe('number');
    });

    it('应正确派生多个 create/destroy', () => {
      const canvas = createSequenceCanvas(
        [createParticipantNode('A'), createParticipantNode('B'), createParticipantNode('C')],
        [
          createMessageEdge('e1', 'A', 'B', 'msg1', 'solid-arrow', 0, { create: true }),
          createMessageEdge('e2', 'A', 'C', 'msg2', 'solid-arrow', 1, { destroy: true }),
        ],
      );

      const ast = mapCanvasStateToAst(canvas);

      expect(ast.createdActors.size).toBe(1);
      expect(ast.createdActors.has('B')).toBe(true);
      expect(ast.destroyedActors.size).toBe(1);
      expect(ast.destroyedActors.has('C')).toBe(true);
    });

    it('create 和 destroy 同时存在时应正确派生', () => {
      const canvas = createSequenceCanvas(
        [createParticipantNode('A'), createParticipantNode('B')],
        [
          createMessageEdge('e1', 'A', 'B', 'msg', 'solid-arrow', 0, {
            create: true,
            destroy: true,
          }),
        ],
      );

      const ast = mapCanvasStateToAst(canvas);

      expect(ast.createdActors.has('B')).toBe(true);
      expect(ast.destroyedActors.has('B')).toBe(true);
    });
  });

  // ----------------------------------------------------------
  // 验证点 7: metadata.autonumber → sequenceNumbersEnabled
  // ----------------------------------------------------------
  describe('验证点7: metadata.autonumber → sequenceNumbersEnabled', () => {
    it('autonumber=true 时 sequenceNumbersEnabled 应为 true', () => {
      const canvas = createSequenceCanvas(
        [createParticipantNode('A'), createParticipantNode('B')],
        [createMessageEdge('e1', 'A', 'B', 'Hello', 'solid-arrow', 0)],
        { autonumber: true },
      );

      const ast = mapCanvasStateToAst(canvas);

      expect(ast.sequenceNumbersEnabled).toBe(true);
    });

    it('autonumber=false 时 sequenceNumbersEnabled 应为 false', () => {
      const canvas = createSequenceCanvas(
        [createParticipantNode('A'), createParticipantNode('B')],
        [createMessageEdge('e1', 'A', 'B', 'Hello', 'solid-arrow', 0)],
        { autonumber: false },
      );

      const ast = mapCanvasStateToAst(canvas);

      expect(ast.sequenceNumbersEnabled).toBe(false);
    });

    it('autonumber 未设置时 sequenceNumbersEnabled 应为 false', () => {
      const canvas = createSequenceCanvas(
        [createParticipantNode('A'), createParticipantNode('B')],
        [createMessageEdge('e1', 'A', 'B', 'Hello', 'solid-arrow', 0)],
        {},
      );

      const ast = mapCanvasStateToAst(canvas);

      expect(ast.sequenceNumbersEnabled).toBe(false);
    });

    it('autonumber=true 时应在 messages 数组开头插入 AUTONUMBER 消息', () => {
      const canvas = createSequenceCanvas(
        [createParticipantNode('A'), createParticipantNode('B')],
        [createMessageEdge('e1', 'A', 'B', 'Hello', 'solid-arrow', 0)],
        { autonumber: true },
      );

      const ast = mapCanvasStateToAst(canvas);

      const autonumberMsg = ast.messages.find((m) => m.type === LINETYPE.AUTONUMBER);
      expect(autonumberMsg).toBeDefined();
      // AUTONUMBER 应在 messages 数组开头
      expect(ast.messages[0]?.type).toBe(LINETYPE.AUTONUMBER);
    });
  });

  // ----------------------------------------------------------
  // 验证点 8: metadata.accTitle/accDescription → accTitle/accDescr
  // ----------------------------------------------------------
  describe('验证点8: metadata.accTitle/accDescription → accTitle/accDescr', () => {
    it('应映射 accTitle 和 accDescription', () => {
      const canvas = createSequenceCanvas(
        [createParticipantNode('A')],
        [],
        { accTitle: 'My Title', accDescription: 'My Description' },
      );

      const ast = mapCanvasStateToAst(canvas);

      expect(ast.accTitle).toBe('My Title');
      expect(ast.accDescr).toBe('My Description');
    });

    it('未设置时应为 undefined', () => {
      const canvas = createSequenceCanvas([createParticipantNode('A')], [], {});

      const ast = mapCanvasStateToAst(canvas);

      expect(ast.accTitle).toBeUndefined();
      expect(ast.accDescr).toBeUndefined();
    });
  });

  // ----------------------------------------------------------
  // 综合验证：完整 CanvasState → AST 重建
  // ----------------------------------------------------------
  describe('综合验证: 完整 CanvasState → AST', () => {
    it('应正确重建包含所有元素的 CanvasState', () => {
      const canvas = createSequenceCanvas(
        [
          createParticipantNode('A', 'Alice'),
          createParticipantNode('B', 'Bob'),
        ],
        [
          createMessageEdge('e1', 'A', 'B', 'Hello', 'solid-arrow', 0, { activate: true }),
          createMessageEdge('e2', 'B', 'A', 'Hi', 'dotted-arrow', 1, { create: true }),
        ],
        {
          autonumber: true,
          accTitle: 'Test Title',
          accDescription: 'Test Description',
          notes: [
            { participantId: 'B', position: 'left', label: 'Note1', messageIndex: 0 },
          ] as SequenceNoteInfo[],
          blocks: [
            { type: 'loop', label: '3 times', startMessage: 0, endMessage: 2 },
          ] as SequenceBlockInfo[],
          sequenceBoxes: [
            { id: 'box-0', name: 'Group1', color: 'transparent', actorKeys: ['A'] },
          ] as SequenceBoxInfo[],
        },
      );

      const ast = mapCanvasStateToAst(canvas);

      // actors
      expect(ast.actors.size).toBe(2);
      expect(ast.actors.get('A')?.box?.name).toBe('Group1');
      expect(ast.actors.get('B')?.box).toBeUndefined();

      // messages（含 AUTONUMBER/LOOP_START/普通消息/Note/LOOP_END）
      expect(ast.messages.length).toBeGreaterThan(2);
      expect(ast.messages[0]?.type).toBe(LINETYPE.AUTONUMBER);

      // notes
      expect(ast.notes.length).toBe(1);
      expect(ast.notes[0]?.actor.actor).toBe('B');

      // boxes
      expect(ast.boxes.length).toBe(1);
      expect(ast.boxes[0]?.name).toBe('Group1');

      // createdActors
      expect(ast.createdActors.has('A')).toBe(true);

      // sequenceNumbersEnabled
      expect(ast.sequenceNumbersEnabled).toBe(true);

      // accTitle/accDescr
      expect(ast.accTitle).toBe('Test Title');
      expect(ast.accDescr).toBe('Test Description');
    });

    it('应处理空 CanvasState', () => {
      const canvas = createSequenceCanvas([], [], {});

      const ast = mapCanvasStateToAst(canvas);

      expect(ast.actors.size).toBe(0);
      expect(ast.messages.length).toBe(0);
      expect(ast.notes.length).toBe(0);
      expect(ast.boxes.length).toBe(0);
      expect(ast.createdActors.size).toBe(0);
      expect(ast.destroyedActors.size).toBe(0);
      expect(ast.sequenceNumbersEnabled).toBe(false);
      expect(ast.accTitle).toBeUndefined();
      expect(ast.accDescr).toBeUndefined();
    });
  });
});

// ============================================================
// 辅助函数
// ============================================================

/** 判断 LINETYPE 是否为块标记 */
function isBlockLinetype(type: number | undefined): boolean {
  if (type === undefined) return false;
  const blockTypes: readonly number[] = [
    LINETYPE.LOOP_START, LINETYPE.LOOP_END,
    LINETYPE.ALT_START, LINETYPE.ALT_ELSE, LINETYPE.ALT_END,
    LINETYPE.OPT_START, LINETYPE.OPT_END,
    LINETYPE.PAR_START, LINETYPE.PAR_AND, LINETYPE.PAR_END, LINETYPE.PAR_OVER_START,
    LINETYPE.CRITICAL_START, LINETYPE.CRITICAL_OPTION, LINETYPE.CRITICAL_END,
    LINETYPE.BREAK_START, LINETYPE.BREAK_END,
    LINETYPE.RECT_START, LINETYPE.RECT_END,
  ];
  return blockTypes.includes(type);
}
