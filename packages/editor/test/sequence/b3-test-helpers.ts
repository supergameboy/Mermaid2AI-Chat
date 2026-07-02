/**
 * B3.3 测试辅助函数 — 构造 layout prop 和测试数据
 *
 * 单一职责：为组件单元测试和集成测试提供 layout prop 构造工厂
 *
 * 设计依据：
 *   - 接口签名对齐 B3-L2 子功能细化文档 v9（8 个组件完整 props）
 *   - 类型对齐 sequence-layout.ts 的 ActorLayout/MessageLayoutItem/NoteLayoutItem/BoxLayoutItem
 *   - 类型对齐 sequence-bounds.ts 的 ActivationModel/LoopModel
 */
import type { MermaidNode, MermaidEdge, SequenceNoteInfo, SequenceBlockInfo, SequenceBoxInfo } from '@mermaid2aichat/serializer';
import type { ActorLayout, MessageLayoutItem, NoteLayoutItem, BoxLayoutItem } from '@/sequence/sequence-layout';
import type { ActivationModel, LoopModel } from '@/sequence/sequence-bounds';

// ============================================================
// ActorLayout 工厂
// ============================================================

export function makeActorLayout(overrides: Partial<ActorLayout> = {}): ActorLayout {
  return {
    actorId: 'actor-1',
    x: 100,
    y: 50,
    width: 150,
    height: 65,
    centerX: 175,
    centerY: 82.5,
    bounds: { x: 100, y: 50, width: 150, height: 65 },
    bottomY: 400,
    ...overrides,
  };
}

// ============================================================
// MessageLayoutItem 工厂
// ============================================================

export function makeMessageLayout(overrides: Partial<MessageLayoutItem> = {}): MessageLayoutItem {
  return {
    sequence: 0,
    bounds: { x: 175, y: 150, width: 200, height: 30 },
    messageType: 'solid' as never, // 测试用，具体类型由各测试覆盖
    ...overrides,
  };
}

// ============================================================
// NoteLayoutItem 工厂
// ============================================================

export function makeNoteLayout(overrides: Partial<NoteLayoutItem> = {}): NoteLayoutItem {
  return {
    noteIndex: 0,
    bounds: { x: 50, y: 150, width: 80, height: 40 },
    ...overrides,
  };
}

// ============================================================
// BoxLayoutItem 工厂
// ============================================================

export function makeBoxLayout(overrides: Partial<BoxLayoutItem> = {}): BoxLayoutItem {
  return {
    boxIndex: 0,
    bounds: { x: 80, y: 30, width: 400, height: 100 },
    ...overrides,
  };
}

// ============================================================
// ActivationModel 工厂
// ============================================================

export function makeActivation(overrides: Partial<ActivationModel> = {}): ActivationModel {
  return {
    startx: 170,
    starty: 150,
    stopx: 180,
    stopy: 300,
    actor: 'actor-1',
    ...overrides,
  };
}

// ============================================================
// LoopModel 工厂
// ============================================================

export function makeLoopModel(overrides: Partial<LoopModel> = {}): LoopModel {
  return {
    startx: 90,
    starty: 140,
    stopx: 410,
    stopy: 350,
    title: 'Loop',
    wrap: false,
    width: undefined,
    height: 0,
    fill: undefined,
    sections: [],
    sectionTitles: [],
    ...overrides,
  };
}

// ============================================================
// MermaidNode 工厂（参与者节点）
// ============================================================

export function makeParticipantNode(overrides: Partial<MermaidNode> = {}): MermaidNode {
  return {
    id: 'actor-1',
    type: 'sequenceParticipant',
    position: { x: 0, y: 0 },
    data: {
      label: 'Alice',
      participantType: 'actor',
      ...overrides.data,
    },
    ...overrides,
  } as MermaidNode;
}

// ============================================================
// MermaidEdge 工厂（消息边）
// ============================================================

export function makeMessageEdge(overrides: Partial<MermaidEdge> = {}): MermaidEdge {
  return {
    id: 'msg-1',
    source: 'actor-1',
    target: 'actor-2',
    type: 'sequenceMessage',
    data: {
      label: 'hello',
      sequence: 0,
      messageType: 'solid',
      ...overrides.data,
    },
    ...overrides,
  } as MermaidEdge;
}

// ============================================================
// SequenceNoteInfo 工厂
// ============================================================

export function makeNote(overrides: Partial<SequenceNoteInfo> = {}): SequenceNoteInfo {
  return {
    participantId: 'actor-1',
    position: 'left',
    label: 'note text',
    messageIndex: 0,
    ...overrides,
  } as SequenceNoteInfo;
}

// ============================================================
// SequenceBlockInfo 工厂
// ============================================================

export function makeBlock(overrides: Partial<SequenceBlockInfo> = {}): SequenceBlockInfo {
  return {
    type: 'loop',
    label: 'loop condition',
    startMessage: 0,
    endMessage: 2,
    ...overrides,
  } as SequenceBlockInfo;
}

// ============================================================
// SequenceBoxInfo 工厂
// ============================================================

export function makeBox(overrides: Partial<SequenceBoxInfo> = {}): SequenceBoxInfo {
  return {
    id: 'box-1',
    name: 'Group',
    color: '#f0f0f0',
    actorKeys: ['actor-1', 'actor-2'],
    ...overrides,
  } as SequenceBoxInfo;
}
