/**
 * Sequence AST 逆向映射器 — CanvasState → SequenceAST
 *
 * 单一职责：将 GraphCanvasState (diagramType='sequenceDiagram') 重建为 SequenceAST
 * 为 B3 渲染层的 bounds 算法提供输入
 *
 * 数据流:
 *   GraphCanvasState → mapCanvasStateToAst(canvas) → SequenceAST → B3 bounds 计算
 *
 * 与 mapAstToCanvasState 的对称关系:
 *   mapAstToCanvasState: SequenceAST → GraphCanvasState（解析层，B1 已完成）
 *   mapCanvasStateToAst: GraphCanvasState → SequenceAST（渲染层入口，B2 新增）
 *
 * B2 实现（P1-1 修复：MermaidEdgeData.create/destroy 字段扩展已前置到 B2）：
 *   - actors: nodes → actors Map（按顺序构建 prevActor/nextActor 双向链表）
 *   - messages: edges + metadata.blocks + metadata.notes → messages[]（事件排序策略）
 *   - notes: metadata.notes → notes[]
 *   - boxes: metadata.sequenceBoxes → boxes[]（同时建立 actor.box 引用）
 *   - createdActors/destroyedActors: 遍历 edges，从 edge.data.create/destroy 派生
 *   - sequenceNumbersEnabled: metadata.autonumber
 *   - accTitle/accDescr: metadata.accTitle/accDescription
 *
 * messages 数组顺序重建（与正向映射等价）：
 *   - 收集所有事件（普通消息、Note、块开始、块结束）
 *   - 按 messageSequence + priority 排序（块标记=0, Note=1, 普通消息=2）
 *   - AUTONUMBER 消息插入到 messages 数组开头（如果 metadata.autonumber === true）
 *
 * 限制（B2 范围）：
 *   - 不处理 mid 分支（alt/else, par/and, critical/option）— 归 B4.1（与 midBranches 字段扩展一起）
 *   - 不重建 ACTIVE_START/ACTIVE_END 消息 — deactivate 信息在 edge.data 中保留
 *   - wrap 字段设置为 false（B2 阶段不处理 wrap）
 */
import type {
  GraphCanvasState,
  MermaidEdge,
  MermaidNode,
  SequenceBlockInfo,
  SequenceBlockType,
  SequenceBoxInfo,
  SequenceNoteInfo,
} from '../../types.js';
import type { SequenceAST } from '../../ast/sequence-ast.js';
import type { Actor, Box, Message, Note } from './types.js';
import {
  LINETYPE,
  PLACEMENT,
  LINETYPE_TO_ARROW_TYPE,
  PARTICIPANT_TYPE,
} from './constants.js';

// ============================================================
// 反向映射表
// ============================================================

/**
 * SequenceArrowType → LINETYPE 反向映射
 *
 * 从 LINETYPE_TO_ARROW_TYPE 反转构建，避免硬编码重复
 */
const ARROW_TYPE_TO_LINETYPE: Readonly<Record<string, number>> = (() => {
  const result: Record<string, number> = {};
  for (const [linetypeStr, arrowType] of Object.entries(LINETYPE_TO_ARROW_TYPE)) {
    result[arrowType as string] = Number(linetypeStr);
  }
  return result;
})();

/**
 * SequenceBlockType → 块开始 LINETYPE 映射
 *
 * autonumber 不是真正的块类型，但为了 Record 完整性必须包含（不会被实际使用）
 */
const BLOCK_TYPE_TO_START_LINETYPE: Readonly<Record<SequenceBlockType, number>> = {
  loop: LINETYPE.LOOP_START,
  alt: LINETYPE.ALT_START,
  opt: LINETYPE.OPT_START,
  par: LINETYPE.PAR_START,
  'par-over': LINETYPE.PAR_OVER_START,
  critical: LINETYPE.CRITICAL_START,
  break: LINETYPE.BREAK_START,
  rect: LINETYPE.RECT_START,
  autonumber: LINETYPE.AUTONUMBER,
};

/**
 * SequenceBlockType → 块结束 LINETYPE 映射
 *
 * par-over 的 end 复用 PAR_END（对齐正向映射 LINETYPE_TO_BLOCK_TYPE）
 * autonumber 不是真正的块类型，但为了 Record 完整性必须包含（不会被实际使用）
 */
const BLOCK_TYPE_TO_END_LINETYPE: Readonly<Record<SequenceBlockType, number>> = {
  loop: LINETYPE.LOOP_END,
  alt: LINETYPE.ALT_END,
  opt: LINETYPE.OPT_END,
  par: LINETYPE.PAR_END,
  'par-over': LINETYPE.PAR_END,
  critical: LINETYPE.CRITICAL_END,
  break: LINETYPE.BREAK_END,
  rect: LINETYPE.RECT_END,
  autonumber: LINETYPE.AUTONUMBER,
};

/**
 * Note position → PLACEMENT 映射
 *
 * 类型说明：PLACEMENT 常量是 number，但 Message.placement/Note.placement 类型是 string
 * （对齐官方 mermaid 类型定义，jison 运行时赋值为 number）
 * 此处使用 `as unknown as string` 类型断言绕过 TypeScript 检查，保持与正向映射一致
 * （正向映射时 jison 也将 number 赋值给 string 类型的 placement 字段）
 */
const POSITION_TO_PLACEMENT: Readonly<Record<'left' | 'right' | 'over', string>> = {
  left: PLACEMENT.LEFTOF as unknown as string,
  right: PLACEMENT.RIGHTOF as unknown as string,
  over: PLACEMENT.OVER as unknown as string,
};

// ============================================================
// 内部类型
// ============================================================

/**
 * 事件插入策略（用于 messages 数组顺序重建）
 *
 * 与正向映射 mapAstToCanvasState 的 messageSequence 语义等价：
 *   - 普通消息（edges）按 sequence 排序
 *   - Note 按 messageIndex 插入（priority=1，在普通消息之前）
 *   - 块标记按 startMessage/endMessage 插入（priority=0，最前）
 */
interface InsertionEvent {
  /** 消息序号（对应正向映射的 messageSequence） */
  seq: number;
  /** 同 seq 时的优先级（0=块标记, 1=Note, 2=普通消息） */
  priority: number;
  /** 要插入的 Message */
  message: Message;
  /** 关联的 edge（如果是普通消息事件，用于 createdActors/destroyedActors 派生） */
  edge?: MermaidEdge;
}

// ============================================================
// 构建辅助函数
// ============================================================

/**
 * 从 MermaidNode 构建 Actor
 *
 * 按 nodes 顺序构建 prevActor/nextActor 双向链表
 * box 通过 sequenceBoxes.actorKeys 单一数据源查找
 */
function buildActorFromNode(
  node: MermaidNode,
  box: Box | undefined,
  prevActor: string | undefined,
): Actor {
  const label = node.data.label ?? node.id;
  return {
    name: label,
    description: label,
    wrap: node.data.sequenceActorWrap ?? false,
    type: node.data.sequenceActorType ?? PARTICIPANT_TYPE.PARTICIPANT,
    box,
    prevActor,
    nextActor: undefined,
    links: node.data.sequenceLinks ?? {},
    properties: node.data.sequenceProperties ?? {},
    actorCnt: null,
    rectData: null,
    // UI 创建的 node（sequenceExplicitlyDeclared undefined）视为显式声明
    explicitlyDeclared: node.data.sequenceExplicitlyDeclared ?? true,
  };
}

/**
 * 从 MermaidEdge 构建 Message（普通消息）
 *
 * messageType 必须存在且合法（P2-6 修复：程序错误不可包容）
 * LINETYPE 通过 ARROW_TYPE_TO_LINETYPE 反向映射
 */
function buildMessageFromEdge(edge: MermaidEdge, id: number): Message {
  const messageType = edge.data.messageType;
  if (!messageType) {
    throw new Error(`mapCanvasStateToAst: edge.data.messageType is required (edge id: ${edge.id})`);
  }
  const linetype = ARROW_TYPE_TO_LINETYPE[messageType];
  if (linetype === undefined) {
    throw new Error(`mapCanvasStateToAst: unknown messageType "${messageType}" (edge id: ${edge.id})`);
  }
  return {
    id,
    from: edge.source,
    to: edge.target,
    message: edge.data.label ?? '',
    wrap: false,
    type: linetype,
    activate: edge.data.activate === true ? true : undefined,
    // `-` 简写停用信号：从 edge.data.deactivate 派生（对齐 `+` activate 派生路径）
    // 官方 jison +/- 语义：`+` 激活 TARGET(msg.to)，`-` 停用 SOURCE(msg.from)
    deactivate: edge.data.deactivate === true ? true : undefined,
    // 设计取舍（P2-2，v7 循环验证记录）：centralConnection 字段硬编码为 0
    //   GraphCanvasState 层面双向映射对称（messageType 完整还原），
    //   仅 AST 层面 msg.type 字段从 signalType 变为 CENTRAL_CONNECTION_*。
    //   B3 渲染层应使用 `msg.type === LINETYPE.CENTRAL_CONNECTION_*` 判定，不依赖 centralConnection 字段。
    //   原始 jison 输出：{type: signalType(如 6), centralConnection: 59}
    //   mapCanvasStateToAst 输出：{type: 59, centralConnection: 0}
    //   round-trip 后 mapAstToCanvasState 仍正确派生 messageType（msg.type=59 直接映射为 'central-connection'）
    centralConnection: 0,
  };
}

/**
 * 从 SequenceNoteInfo 构建 Note Message（插入到 messages 数组）
 *
 * Note 消息的 from/to 都是 participantId（对齐正向映射 addNote 的行为）
 */
function buildNoteMessage(note: SequenceNoteInfo, id: number): Message {
  return {
    id,
    from: note.participantId,
    to: note.participantId,
    message: note.label,
    wrap: false,
    type: LINETYPE.NOTE,
    placement: POSITION_TO_PLACEMENT[note.position],
  };
}

/**
 * 从 SequenceNoteInfo 构建 Note（ast.notes 元素）
 */
function buildNote(note: SequenceNoteInfo): Note {
  return {
    actor: { actor: note.participantId },
    placement: POSITION_TO_PLACEMENT[note.position],
    message: note.label,
    wrap: false,
  };
}

/**
 * 从 SequenceBoxInfo 构建 Box
 *
 * actorKeys 是单一数据源（不从 ParticipantEditor 派生）
 */
function buildBox(boxInfo: SequenceBoxInfo): Box {
  return {
    name: boxInfo.name,
    fill: boxInfo.color,
    wrap: false,
    actorKeys: [...boxInfo.actorKeys],
  };
}

/**
 * 从 SequenceBlockInfo 构建块开始 Message
 */
function buildBlockStartMessage(block: SequenceBlockInfo, id: number): Message {
  return {
    id,
    message: block.label ?? '',
    wrap: false,
    type: BLOCK_TYPE_TO_START_LINETYPE[block.type],
  };
}

/**
 * 从 SequenceBlockInfo 构建块结束 Message
 */
function buildBlockEndMessage(block: SequenceBlockInfo, id: number): Message {
  return {
    id,
    message: '',
    wrap: false,
    type: BLOCK_TYPE_TO_END_LINETYPE[block.type],
  };
}

/**
 * 构建 AUTONUMBER Message
 *
 * 对齐正向映射：message 字段是 { start, step, visible } 对象
 */
function buildAutonumberMessage(id: number): Message {
  return {
    id,
    message: { start: 1, step: 1, visible: true },
    wrap: false,
    type: LINETYPE.AUTONUMBER,
  };
}

// ============================================================
// 主函数：mapCanvasStateToAst
// ============================================================

/**
 * 将 CanvasState 重建为 SequenceAST
 *
 * @param canvas - GraphCanvasState（必须 diagramType === 'sequenceDiagram'）
 * @returns SequenceAST（供 B3 bounds 算法消费）
 *
 * 字段派生逻辑（与 B4 决策2 数据源迁移一致；P1-1 修复：MermaidEdgeData.create/destroy 字段扩展已前置到 B2）：
 *   - actors: nodes → actors Map（id → Actor），按顺序构建双向链表
 *   - messages: edges + metadata.blocks + metadata.notes → messages[]（事件排序策略）
 *   - notes: metadata.notes → notes[]
 *   - boxes: metadata.sequenceBoxes → boxes[]（基于 actorKeys 单一数据源）
 *   - createdActors: 遍历 edges，对 edge.data.create === true 的，将 target 加入 Map（值为消息序号）
 *   - destroyedActors: 遍历 edges，对 edge.data.destroy === true 的，将 target 加入 Map（值为消息序号）
 *   - sequenceNumbersEnabled: metadata.autonumber === true
 *   - accTitle/accDescr: metadata.accTitle/accDescription
 */
export function mapCanvasStateToAst(canvas: GraphCanvasState): SequenceAST {
  const metadata = canvas.metadata ?? {};

  // ============================================================
  // 1. 构建 boxes[]
  // ============================================================
  const boxes: Box[] = [];
  const sequenceBoxes = (metadata.sequenceBoxes ?? []) as SequenceBoxInfo[];
  for (const boxInfo of sequenceBoxes) {
    boxes.push(buildBox(boxInfo));
  }

  // ============================================================
  // 2. 构建 actors Map（按 nodes 顺序，建立双向链表）
  // ============================================================
  const actors = new Map<string, Actor>();
  let prevActorId: string | undefined;

  for (const node of canvas.nodes) {
    // 查找 actor 所属的 box（通过 actorKeys 单一数据源）
    let actorBox: Box | undefined;
    for (const box of boxes) {
      if (box.actorKeys.includes(node.id)) {
        actorBox = box;
        break;
      }
    }

    const actor = buildActorFromNode(node, actorBox, prevActorId);
    actors.set(node.id, actor);

    // 设置前一个 actor 的 nextActor
    if (prevActorId !== undefined) {
      const prevActor = actors.get(prevActorId);
      if (prevActor) {
        prevActor.nextActor = node.id;
      }
    }

    prevActorId = node.id;
  }

  // ============================================================
  // 3. 构建 messages[]（事件排序策略）
  // ============================================================
  const events: InsertionEvent[] = [];

  // 3.1 普通消息事件（来自 edges）
  for (const edge of canvas.edges) {
    const seq = edge.data.sequence ?? 0;
    events.push({
      seq,
      priority: 2,
      message: buildMessageFromEdge(edge, 0), // id 后续重新分配
      edge,
    });
  }

  // 3.2 Note 事件（来自 metadata.notes）
  const notes = (metadata.notes ?? []) as SequenceNoteInfo[];
  for (const note of notes) {
    events.push({
      seq: note.messageIndex,
      priority: 1,
      message: buildNoteMessage(note, 0),
    });
  }

  // 3.3 块标记事件（来自 metadata.blocks）
  const blocks = (metadata.blocks ?? []) as SequenceBlockInfo[];
  for (const block of blocks) {
    events.push({
      seq: block.startMessage,
      priority: 0,
      message: buildBlockStartMessage(block, 0),
    });
    if (block.endMessage !== undefined) {
      events.push({
        seq: block.endMessage,
        priority: 0,
        message: buildBlockEndMessage(block, 0),
      });
    }
  }

  // 3.4 排序事件（按 seq 升序，同 seq 时按 priority 升序）
  events.sort((a, b) => {
    if (a.seq !== b.seq) return a.seq - b.seq;
    return a.priority - b.priority;
  });

  // 3.5 构建 messages 数组，记录 edge → msgIndex 映射
  const messages: Message[] = [];

  // AUTONUMBER 消息（如果启用，插入到开头）
  if (metadata.autonumber === true) {
    messages.push(buildAutonumberMessage(0));
  }

  // 按事件顺序构建 messages
  const edgeToMsgIndex = new Map<string, number>();
  for (const event of events) {
    const msgIndex = messages.length;
    messages.push({ ...event.message, id: msgIndex });
    if (event.edge !== undefined) {
      edgeToMsgIndex.set(event.edge.id, msgIndex);
    }
  }

  // ============================================================
  // 4. 构建 notes[]
  // ============================================================
  const astNotes: Note[] = notes.map(buildNote);

  // ============================================================
  // 5. 派生 createdActors/destroyedActors（从 edge.data.create/destroy）
  // ============================================================
  const createdActors = new Map<string, number>();
  const destroyedActors = new Map<string, number>();

  for (const edge of canvas.edges) {
    const msgIndex = edgeToMsgIndex.get(edge.id);
    if (msgIndex !== undefined) {
      if (edge.data.create === true) {
        createdActors.set(edge.target, msgIndex);
      }
      if (edge.data.destroy === true) {
        destroyedActors.set(edge.target, msgIndex);
      }
    }
  }

  // ============================================================
  // 6. 构建 SequenceAST
  // ============================================================
  return {
    actors,
    messages,
    notes: astNotes,
    boxes,
    createdActors,
    destroyedActors,
    sequenceNumbersEnabled: metadata.autonumber === true,
    accTitle: metadata.accTitle as string | undefined,
    accDescr: metadata.accDescription as string | undefined,
  };
}
