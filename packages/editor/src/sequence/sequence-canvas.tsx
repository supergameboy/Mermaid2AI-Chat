/**
 * SequenceCanvas — 时序图画布（专用渲染器，不使用 React Flow）
 *
 * 单一职责：管理时序图画布状态，渲染参与者/生命线/消息/注释/块结构/Box 分组
 *
 * 数据流设计（单向，无循环）：
 * - 服务端同步：syncCanvas → useEffect → 内部 state（nodes/edges/metadata）
 * - 本地操作：内部 state → CanvasEmitter.emitCanvasChange(canvas)
 *   → CodeConverter.canvasToCode 生成 mermaid → onCanvasChange(payload) → 外部发送到服务端
 *
 * Stage 7 修订（2026-06-30）：
 *   - 删除直接调用 serializeMermaid/parseMermaid，改用 CodeConverter + CanvasEmitter
 *   - 删除 mermaidCode useMemo（由 emitCanvasChange 返回值更新 state）
 *   - 删除 onCanvasUpdate 出口，统一走 onCanvasChange（携带 fullState + mermaid）
 *
 * 渲染层次（从底到顶）：
 *   1. Box 分组框（背景层）
 *   2. Block 块结构框（背景层）
 *   3. 生命线（虚线）
 *   4. 激活条
 *   5. 消息箭头
 *   6. 注释框
 *   7. 参与者框（顶层）
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  isSequenceCanvasState,
  mapCanvasStateToAst,
  type CanvasState,
  type SequenceCanvasState,
  type SequenceParticipant,
  type SequenceMessage,
  type SequenceActorType,
  type SequenceBlockInfo,
  type SequenceBoxInfo,
  type SequenceNoteInfo,
  type DiagramType,
  type FlowchartDirection,
  type MermaidShapeType,
} from '@mermaid2aichat/serializer';
import type { CanvasProps } from '../types.js';
import { idGenerator, createCodeChangeHandler } from '../services/index.js';
import { useCanvasServices } from '../hooks/use-canvas-services.js';
import { Toolbar } from '../components/toolbar.js';
import { NodeLibrary } from '../components/node-library.js';
import { ConsumedBadge } from '../components/consumed-badge.js';
import { ConnectionStatus } from '../components/connection-status.js';
import { CodeEditor } from '../components/code-editor.js';
import { InlineEditor } from '../components/inline-editor.js';
import { showToast } from '../components/toast.js';
import type { ConnectionMode } from '../nodes/index.js';
import {
  ParticipantRow,
  MessageRow,
  NoteRow,
  BlockFrame,
  BoxFrame,
  Lifeline,
  ActivationBar,
  SequenceArrowMarkers,
  SequenceBackground,
  SequenceMiniMap,
  type SequenceMiniMapRect,
} from './index.js';
import {
  calculateLayout,
  type ActorLayout,
  type MessageLayoutItem,
} from './sequence-layout.js';
import { SEQUENCE_LAYOUT_CONFIG } from './sequence-constants.js';
import { screenToSvg } from './svg-coords.js';
import { useSequenceConnect } from './use-sequence-connect.js';
import { useSequenceReorder } from './use-sequence-reorder.js';
import { useSequenceViewport } from './use-sequence-viewport.js';
import { validateActivationPairing } from './validate-activation-pairing.js';
import {
  ParticipantEditor,
  MessageEditor,
  NoteEditor,
  BlockEditor,
  BoxEditor,
} from '../components/sequence/index.js';
import '../styles.css';

// ============================================================
// 类型定义
// ============================================================

/** SequenceCanvas Props — 继承 CanvasProps，syncCanvas 为时序图专用
 *
 * SequenceCanvasState 解耦：syncCanvas 类型从 GraphCanvasState 改为 SequenceCanvasState。
 * 时序图不再借用 nodes/edges/metadata，使用独立的 participants/messages/notes/blocks/boxes/autonumber。
 */
export interface SequenceCanvasProps extends CanvasProps {
  /** syncCanvas 是 SequenceCanvasState（diagramType='sequenceDiagram'） */
  syncCanvas: SequenceCanvasState;
}

/** 选中项类型 */
type SelectedType = 'participant' | 'message' | 'note' | 'block' | 'box';

/** 选中项标识 */
interface Selection {
  type: SelectedType;
  /** participant/message 使用 id，note/block/box 使用数组索引 */
  id: string | number;
}

// ============================================================
// 辅助函数
// ============================================================

/**
 * SequenceCanvasState 解耦：删除 readSequenceBoxes 辅助函数
 *   - 原因：boxes 现在是 SequenceCanvasState 的独立字段，不再从 metadata.sequenceBoxes 读取
 *   - 单一数据源：canvas.boxes 直接使用，无需 helper
 */

/**
 * B2 v7 修复5 遗留死代码清理（B3.1 顺手修复）：
 *   - readCreatedActors / readDestroyedActors 已删除
 *   - 原因：B2 v7 修复5 删除了 GraphMetadata.createdActors/destroyedActors 字段定义
 *     （数据源迁移到 message.create/destroy，单一数据源原则）
 *   - 这两个 helper 函数引用已删除的字段，且从未被使用（grep 验证仅定义处出现）
 *   - 删除死代码符合"禁止过渡期代码"和"架构缺陷必须解决"原则
 */

/**
 * B3.3 改造（v9）：删除 computeActivationRanges / ActivationRange
 *   - 原因：被 layout.models.activations 取代（calculateLayout 阶段3 processMessages
 *     调用 newActivation 推入，BoundsModels.activations 持久保留所有激活记录）
 *   - ActivationBar 渲染改用 layout.models.activations[i]（单一数据源）
 *   - 详见 B3-L2 设计文档 v9 双数据源处理决策问题2
 */

/** 计算块结构嵌套深度 */
function computeBlockDepth(block: SequenceBlockInfo, allBlocks: SequenceBlockInfo[]): number {
  let depth = 0;
  for (const other of allBlocks) {
    if (other === block) continue;
    const otherStart = other.startMessage;
    const otherEnd = other.endMessage ?? Number.MAX_SAFE_INTEGER;
    if (block.startMessage >= otherStart && block.startMessage < otherEnd) {
      depth++;
    }
  }
  return depth;
}

// ============================================================
// 主组件
// ============================================================

export function SequenceCanvas(props: SequenceCanvasProps) {
  const {
    syncCanvas,
    syncViewport,
    consumed,
    canvasSource,
    lastConsumedAt,
    connectionStatus,
    onCanvasChange,
    onResetConsumed,
    onViewportChange,
    onDiagramTypeChange,
  } = props;

  // ============================================================
  // 内部状态（SequenceCanvasState 解耦：用专用字段替代 nodes/edges/metadata）
  // ============================================================

  const [participants, setParticipants] = useState<SequenceParticipant[]>(syncCanvas.participants);
  const [messages, setMessages] = useState<SequenceMessage[]>(syncCanvas.messages);
  const [notes, setNotes] = useState<SequenceNoteInfo[]>(syncCanvas.notes);
  const [blocks, setBlocks] = useState<SequenceBlockInfo[]>(syncCanvas.blocks);
  const [boxes, setBoxes] = useState<SequenceBoxInfo[]>(syncCanvas.boxes);
  const [autonumber, setAutonumber] = useState<boolean>(syncCanvas.autonumber);
  const [accTitle, setAccTitle] = useState<string | undefined>(syncCanvas.accTitle);
  const [accDescription, setAccDescription] = useState<string | undefined>(syncCanvas.accDescription);

  const [selection, setSelection] = useState<Selection | null>(null);
  const [editingParticipantId, setEditingParticipantId] = useState<string | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [connectionMode] = useState<ConnectionMode>('direction');
  const [localDirection] = useState<FlowchartDirection>('TB');

  // refs 用于回调中读取最新值
  const participantsRef = useRef(participants);
  const messagesRef = useRef(messages);
  const notesRef = useRef(notes);
  const blocksRef = useRef(blocks);
  const boxesRef = useRef(boxes);
  const autonumberRef = useRef(autonumber);
  const accTitleRef = useRef(accTitle);
  const accDescriptionRef = useRef(accDescription);
  participantsRef.current = participants;
  messagesRef.current = messages;
  notesRef.current = notes;
  blocksRef.current = blocks;
  boxesRef.current = boxes;
  autonumberRef.current = autonumber;
  accTitleRef.current = accTitle;
  accDescriptionRef.current = accDescription;

  // ============================================================
  // Stage 7：CodeConverter + CanvasEmitter 服务实例（通过 useCanvasServices 统一管理）
  // ============================================================
  // CodeConverter：封装 parseMermaid + serializeMermaid，管理 rawCode/previousCanvas 缓存
  // CanvasEmitter：统一画布变更出口，内部调用 canvasToCode 生成 mermaid
  // 实例生命周期与 SequenceCanvas 一致（useRef 持有，组件卸载时自动 GC）
  const { codeConverter, canvasEmitter, mermaidCode, setMermaidCode } = useCanvasServices({
    syncCanvas,
    onCanvasChange,
  });

  // ============================================================
  // 同步外部状态（SequenceCanvasState 解耦：从 syncCanvas 专用字段同步）
  // ============================================================

  useEffect(() => {
    setParticipants(syncCanvas.participants);
  }, [syncCanvas.participants]);

  useEffect(() => {
    setMessages(syncCanvas.messages);
  }, [syncCanvas.messages]);

  useEffect(() => {
    setNotes(syncCanvas.notes);
  }, [syncCanvas.notes]);

  useEffect(() => {
    setBlocks(syncCanvas.blocks);
  }, [syncCanvas.blocks]);

  useEffect(() => {
    setBoxes(syncCanvas.boxes);
  }, [syncCanvas.boxes]);

  useEffect(() => {
    setAutonumber(syncCanvas.autonumber);
  }, [syncCanvas.autonumber]);

  useEffect(() => {
    setAccTitle(syncCanvas.accTitle);
  }, [syncCanvas.accTitle]);

  useEffect(() => {
    setAccDescription(syncCanvas.accDescription);
  }, [syncCanvas.accDescription]);

  // ============================================================
  // 派生数据（SequenceCanvasState 解耦：直接使用 state，无需从 metadata 派生）
  // ============================================================

  const sortedMessages = useMemo(() => {
    return [...messages].sort((a, b) => a.sequence - b.sequence);
  }, [messages]);

  // ============================================================
  // B3.3 改造（v9）：派生 SequenceAST + LayoutResult（单一数据源）
  // ============================================================
  // 数据流：SequenceCanvasState → mapCanvasStateToAst → SequenceAST → calculateLayout → LayoutResult
  // 渲染层（8 个子组件）从 layout 派生 props，删除原 lastMessageY/activationRanges/
  // participantIndexMap/canvasWidth/canvasHeight 等重复计算
  // 详见 B3-L2 设计文档 v9 调用路径 + SequenceCanvas 改造细节

  const canvasState = useMemo<SequenceCanvasState>(() => ({
    diagramType: 'sequenceDiagram',
    participants,
    messages,
    notes,
    blocks,
    boxes,
    autonumber,
    ...(accTitle !== undefined ? { accTitle } : {}),
    ...(accDescription !== undefined ? { accDescription } : {}),
  }), [participants, messages, notes, blocks, boxes, autonumber, accTitle, accDescription]);

  const ast = useMemo(() => mapCanvasStateToAst(canvasState), [canvasState]);
  const layout = useMemo(() => calculateLayout(ast), [ast]);

  // MiniMap 缩略 rect 聚合（box → block → participant → note，大容器在下层避免遮挡）
  // 对齐 React Flow <MiniMap/> 只接收 nodes 数组、按顺序渲染的设计
  // block 从 models.loops 派生，字段可空用 ?? 0 收敛，跳过尺寸 ≤ 0 的无效块
  const minimapRects: SequenceMiniMapRect[] = useMemo(() => {
    const rects: SequenceMiniMapRect[] = [];
    for (const box of layout.boxLayouts) {
      rects.push(box.bounds);
    }
    for (const loop of layout.models.loops) {
      const x = loop.startx ?? 0;
      const y = loop.starty ?? 0;
      const w = (loop.stopx ?? 0) - x;
      const h = (loop.stopy ?? 0) - y;
      if (w > 0 && h > 0) {
        rects.push({ x, y, width: w, height: h });
      }
    }
    for (const p of layout.participantLayouts) {
      rects.push(p.bounds);
    }
    for (const n of layout.noteLayouts) {
      rects.push(n.bounds);
    }
    return rects;
  }, [layout.boxLayouts, layout.models.loops, layout.participantLayouts, layout.noteLayouts]);

  // canvasWidth/canvasHeight/viewBox 直接来自 layout（单一数据源，删除原 useMemo 重复计算）
  const { canvasWidth, canvasHeight, viewBox } = layout;
  // P3-2 修复：bottomY 提取为顶部一次性变量（stopy 类型为 number | undefined，空图场景可能 undefined）
  // 与 calculateLayout 阶段6 的 (data.stopy ?? 0) 策略一致，避免在多处重复 ?? 0
  const bottomY = layout.bounds.stopy ?? 0;

  // 消息布局查找性能优化（O(1) 查找）：sequence → MessageLayoutItem
  const messageLayoutMap = useMemo(() => {
    const m = new Map<number, MessageLayoutItem>();
    for (const item of layout.messageLayouts) m.set(item.sequence, item);
    return m;
  }, [layout.messageLayouts]);

  // ============================================================
  // 统一画布变更入口（对齐 GraphCanvas 的 applyCanvasChange 模式）
  // ============================================================

  /**
   * 统一时序画布变更入口
   *
   * 接收 Partial<SequenceCanvasState>，与 ref 镜像合并成完整 canvas，
   * 同步 setXxx + emitCanvasChange + setMermaidCode。
   *
   * 数据流（设计文档 §调用路径1）：
   *   handler 同步计算 nextXxx → applySequenceCanvasChange({ xxx: nextXxx })
   *     ├─ 用 ref 兜底未变更字段，合并成完整 SequenceCanvasState
   *     ├─ 同步 setXxx（React state 更新）
   *     └─ canvasEmitter.emitCanvasChange(nextCanvas) → onCanvasChange(payload) + setMermaidCode
   *
   * 对比原 notifyUpdate + setTimeout(0) 模式：无跨事件循环时序依赖，消除 13 处 setTimeout。
   */
  const applySequenceCanvasChange = useCallback((changes: Partial<SequenceCanvasState>) => {
    const nextCanvas: SequenceCanvasState = {
      diagramType: 'sequenceDiagram',
      participants: changes.participants ?? participantsRef.current,
      messages: changes.messages ?? messagesRef.current,
      notes: changes.notes ?? notesRef.current,
      blocks: changes.blocks ?? blocksRef.current,
      boxes: changes.boxes ?? boxesRef.current,
      autonumber: changes.autonumber ?? autonumberRef.current,
      ...((changes.accTitle !== undefined
        ? { accTitle: changes.accTitle }
        : accTitleRef.current !== undefined
          ? { accTitle: accTitleRef.current }
          : {})),
      ...((changes.accDescription !== undefined
        ? { accDescription: changes.accDescription }
        : accDescriptionRef.current !== undefined
          ? { accDescription: accDescriptionRef.current }
          : {})),
    };
    if (changes.participants !== undefined) setParticipants(changes.participants);
    if (changes.messages !== undefined) setMessages(changes.messages);
    if (changes.notes !== undefined) setNotes(changes.notes);
    if (changes.blocks !== undefined) setBlocks(changes.blocks);
    if (changes.boxes !== undefined) setBoxes(changes.boxes);
    if (changes.autonumber !== undefined) setAutonumber(changes.autonumber);
    if (changes.accTitle !== undefined) setAccTitle(changes.accTitle);
    if (changes.accDescription !== undefined) setAccDescription(changes.accDescription);
    // emitCanvasChange 内部调用 canvasToCode 生成 mermaid + 组装 payload + 调用 onCanvasChange
    // 返回值 mermaid 用于更新本地 mermaidCode state（喂 CodeEditor）
    const newMermaid = canvasEmitter.emitCanvasChange(nextCanvas);
    setMermaidCode(newMermaid);
  }, [canvasEmitter]);

  /**
   * 校验 messages 并在非法时 Toast 提示（源头拦截统一入口）
   *
   * 算法：
   *   1. 调用 validateActivationPairing(messages) 模拟 newActivation/endActivation 栈操作
   *   2. valid=true → return true（调用方负责 applySequenceCanvasChange({ messages })）
   *   3. valid=false → showToast(issues[0].message, 'error') + return false（调用方不写入）
   *
   * 注意：本函数不负责 setMessages/applySequenceCanvasChange，仅负责校验 + Toast。
   * 调用方根据返回值决定是否写入，便于复合场景（如 Delete key 复合删除
   * 需要同时变更 participants/messages/notes，校验失败时全部不写入）。
   *
   * @returns 是否合法（true=可以写入，false=已 Toast 提示，不要写入）
   */
  const validateAndToast = useCallback((messages: SequenceMessage[]): boolean => {
    const result = validateActivationPairing(messages);
    if (!result.valid) {
      const firstIssue = result.issues[0];
      if (firstIssue) {
        showToast(firstIssue.message, 'error');
      }
      return false;
    }
    return true;
  }, []);

  // ============================================================
  // 代码编辑
  // ============================================================

  // 图类型变更检查 + 解析失败处理由 createCodeChangeHandler 统一封装（根因 A 修复）
  // onSameTypeUpdate 保留 SequenceCanvas 专属逻辑：isSequenceCanvasState 守卫 + 激活配对校验 + 字段写入
  const handleCodeChange = useCallback(
    createCodeChangeHandler({
      codeConverter,
      canvasEmitter,
      setMermaidCode,
      setCodeError,
      currentType: syncCanvas.diagramType,
      onSameTypeUpdate: (newCanvas: CanvasState) => {
        // 同类型更新：isSequenceCanvasState 守卫
        // （SequenceCanvasState 解耦后 isGraphCanvasState 对 sequence 永远 false）
        if (!isSequenceCanvasState(newCanvas)) {
          setCodeError('内部错误：解析结果不是 SequenceCanvasState');
          return;
        }
        // 源头拦截：校验激活/停用配对，非法时不写入并保持上一份合法状态
        if (!validateAndToast(newCanvas.messages)) {
          setCodeError('代码中存在激活/停用配对失配，画布保持上一份合法状态');
          return;
        }
        setCodeError(null);
        setSelection(null);
        // 走统一变更入口（同步 setXxx + emitCanvasChange + setMermaidCode）
        applySequenceCanvasChange({
          participants: newCanvas.participants,
          messages: newCanvas.messages,
          notes: newCanvas.notes,
          blocks: newCanvas.blocks,
          boxes: newCanvas.boxes,
          autonumber: newCanvas.autonumber,
          ...(newCanvas.accTitle !== undefined ? { accTitle: newCanvas.accTitle } : {}),
          ...(newCanvas.accDescription !== undefined ? { accDescription: newCanvas.accDescription } : {}),
        });
      },
    }),
    [codeConverter, canvasEmitter, setMermaidCode, setCodeError, validateAndToast, applySequenceCanvasChange, syncCanvas.diagramType],
  );

  // ============================================================
  // 选中和编辑
  // ============================================================

  const handleSelectParticipant = useCallback((id: string) => {
    setSelection({ type: 'participant', id });
  }, []);

  const handleEditParticipant = useCallback((id: string) => {
    setEditingParticipantId(id);
    setSelection({ type: 'participant', id });
  }, []);

  const handleSelectMessage = useCallback((id: string) => {
    setSelection({ type: 'message', id });
  }, []);

  const handleEditMessage = useCallback((id: string) => {
    setEditingMessageId(id);
    setSelection({ type: 'message', id });
  }, []);

  const handleSelectNote = useCallback((noteIndex: number) => {
    setSelection({ type: 'note', id: noteIndex });
  }, []);

  const handleSelectBlock = useCallback((blockIndex: number) => {
    setSelection({ type: 'block', id: blockIndex });
  }, []);

  const handleSelectBox = useCallback((boxIndex: number) => {
    setSelection({ type: 'box', id: boxIndex });
  }, []);

  const handleClearSelection = useCallback(() => {
    setSelection(null);
  }, []);

  // ============================================================
  // 内联编辑确认
  // ============================================================

  const confirmParticipantEdit = useCallback((id: string, newLabel: string) => {
    const nextParticipants = participantsRef.current.map((p) =>
      p.id === id ? { ...p, label: newLabel } : p
    );
    setEditingParticipantId(null);
    applySequenceCanvasChange({ participants: nextParticipants });
  }, [applySequenceCanvasChange]);

  const confirmMessageEdit = useCallback((id: string, newLabel: string) => {
    const nextMessages = messagesRef.current.map((m) =>
      m.id === id ? { ...m, label: newLabel } : m
    );
    setEditingMessageId(null);
    applySequenceCanvasChange({ messages: nextMessages });
  }, [applySequenceCanvasChange]);

  // ============================================================
  // 属性面板更新
  // ============================================================

  const handleUpdateParticipant = useCallback((id: string, data: Partial<SequenceParticipant>) => {
    const nextParticipants = participantsRef.current.map((p) =>
      p.id === id ? { ...p, ...data } : p
    );
    applySequenceCanvasChange({ participants: nextParticipants });
  }, [applySequenceCanvasChange]);

  const handleUpdateMessage = useCallback((id: string, data: Partial<SequenceMessage>) => {
    const nextMessages = messagesRef.current.map((m) =>
      m.id === id ? { ...m, ...data } : m
    );
    if (!validateAndToast(nextMessages)) return;
    applySequenceCanvasChange({ messages: nextMessages });
  }, [validateAndToast, applySequenceCanvasChange]);

  const handleUpdateMessageSource = useCallback((id: string, source: string) => {
    const nextMessages = messagesRef.current.map((m) =>
      m.id === id ? { ...m, from: source } : m
    );
    if (!validateAndToast(nextMessages)) return;
    applySequenceCanvasChange({ messages: nextMessages });
  }, [validateAndToast, applySequenceCanvasChange]);

  const handleUpdateMessageTarget = useCallback((id: string, target: string) => {
    const nextMessages = messagesRef.current.map((m) =>
      m.id === id ? { ...m, to: target } : m
    );
    if (!validateAndToast(nextMessages)) return;
    applySequenceCanvasChange({ messages: nextMessages });
  }, [validateAndToast, applySequenceCanvasChange]);

  const handleUpdateNote = useCallback((noteIndex: number, data: Partial<SequenceNoteInfo>) => {
    const nextNotes = notesRef.current.map((n, i) =>
      i === noteIndex ? { ...n, ...data } : n
    );
    applySequenceCanvasChange({ notes: nextNotes });
  }, [applySequenceCanvasChange]);

  const handleUpdateBlock = useCallback((blockIndex: number, data: Partial<SequenceBlockInfo>) => {
    const nextBlocks = blocksRef.current.map((b, i) =>
      i === blockIndex ? { ...b, ...data } : b
    );
    applySequenceCanvasChange({ blocks: nextBlocks });
  }, [applySequenceCanvasChange]);

  const handleUpdateBox = useCallback((boxIndex: number, data: Partial<SequenceBoxInfo>) => {
    const nextBoxes = boxesRef.current.map((b, i) =>
      i === boxIndex ? { ...b, ...data } : b
    );
    applySequenceCanvasChange({ boxes: nextBoxes });
  }, [applySequenceCanvasChange]);

  // ============================================================
  // 添加参与者
  // ============================================================

  const handleAddParticipant = useCallback((_shape: MermaidShapeType) => {
    const newId = idGenerator.generate('seq_part');
    // shape → actorType 映射：seq-actor → 'actor'，其他（seq-participant 等）→ 'participant'
    // 未来若节点库扩展更多 seq-* 模板，可在此映射到对应 SequenceActorType
    const actorType: SequenceActorType = _shape === 'seq-actor' ? 'actor' : 'participant';
    const newParticipant: SequenceParticipant = {
      id: newId,
      label: `参与者${participantsRef.current.length + 1}`,
      actorType,
      explicitlyDeclared: true,
    };
    const nextParticipants = [...participantsRef.current, newParticipant];
    applySequenceCanvasChange({ participants: nextParticipants });
  }, [applySequenceCanvasChange]);

  // ============================================================
  // 删除选中项
  // ============================================================

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA') {
        return;
      }
      if (!selection) return;
      e.preventDefault();

      const changes: Partial<SequenceCanvasState> = {};

      if (selection.type === 'participant') {
        const id = selection.id as string;
        // 源头拦截：删除参与者会移除相关 message，可能断裂其他参与者的激活/停用配对
        // 构造 nextParticipants/nextMessages/nextNotes → 校验 nextMessages → 通过才原子写入
        const nextParticipants = participantsRef.current.filter((p) => p.id !== id);
        const nextMessages = messagesRef.current.filter((m) => m.from !== id && m.to !== id);
        const nextNotes = notesRef.current.filter((n) => n.participantId !== id);
        if (!validateAndToast(nextMessages)) return; // 拦截，不删除
        changes.participants = nextParticipants;
        changes.messages = nextMessages;
        changes.notes = nextNotes;
      } else if (selection.type === 'message') {
        const id = selection.id as string;
        // 源头拦截：删除带 activate/deactivate 的消息会断裂配对
        const nextMessages = messagesRef.current.filter((m) => m.id !== id);
        if (!validateAndToast(nextMessages)) return; // 拦截，不删除
        changes.messages = nextMessages;
      } else if (selection.type === 'note') {
        const idx = selection.id as number;
        changes.notes = notesRef.current.filter((_, i) => i !== idx);
      } else if (selection.type === 'block') {
        const idx = selection.id as number;
        changes.blocks = blocksRef.current.filter((_, i) => i !== idx);
      } else if (selection.type === 'box') {
        const idx = selection.id as number;
        changes.boxes = boxesRef.current.filter((_, i) => i !== idx);
      }

      setSelection(null);
      applySequenceCanvasChange(changes);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selection, validateAndToast, applySequenceCanvasChange]);

  // ============================================================
  // 当前选中项的数据
  // ============================================================

  const selectedParticipant = useMemo(() => {
    if (!selection || selection.type !== 'participant') return null;
    const id = selection.id as string;
    return participants.find((p) => p.id === id) ?? null;
  }, [selection, participants]);

  const selectedMessage = useMemo(() => {
    if (!selection || selection.type !== 'message') return null;
    const id = selection.id as string;
    return messages.find((m) => m.id === id) ?? null;
  }, [selection, messages]);

  const selectedNote = useMemo(() => {
    if (!selection || selection.type !== 'note') return null;
    const idx = selection.id as number;
    return notes[idx] ?? null;
  }, [selection, notes]);

  const selectedBlock = useMemo(() => {
    if (!selection || selection.type !== 'block') return null;
    const idx = selection.id as number;
    return blocks[idx] ?? null;
  }, [selection, blocks]);

  const selectedBox = useMemo(() => {
    if (!selection || selection.type !== 'box') return null;
    const idx = selection.id as number;
    return boxes[idx] ?? null;
  }, [selection, boxes]);

  const editingParticipant = editingParticipantId
    ? participants.find((p) => p.id === editingParticipantId) ?? null
    : null;
  const editingMessage = editingMessageId
    ? messages.find((m) => m.id === editingMessageId) ?? null
    : null;

  // ============================================================
  // B4 编辑模式升级：拖拽连线 + 拖拽排序 + 画布平移缩放
  // ============================================================
  // 设计文档：docs/design/sequence-editing-mode-upgrade.md
  // 三个独立 hook 各管一种拖拽状态机，通过回调通知 Canvas 修改 state

  // SVG 元素 ref（viewport hook 用于 wheel 监听 + 坐标转换）
  const svgRef = useRef<SVGSVGElement | null>(null);
  // transform 容器 ref（用于空白区域判断）
  const transformGroupRef = useRef<SVGGElement | null>(null);

  // 画布平移缩放 hook
  const { viewport, isPanning, startPan, updatePan, endPan, fitView } = useSequenceViewport({
    svgRef,
    syncViewport,
    onViewportChange,
  });

  // 切换图表类型进入时序图时 fitView（对齐 GraphCanvas React Flow fitView prop 行为）
  // hasFitViewRef 保证只在首次有效 layout 后触发一次：
  //   - mount 时若 syncCanvas 已有内容 → 立即 fitView
  //   - mount 时若 syncCanvas 为空图 → 等首次有内容时 fitView
  //   - 后续编辑（添加/删除元素）不重置视图，避免干扰用户平移/缩放
  // 组件卸载（切到 flowchart）再挂载（切回 sequence）时 ref 重置，重新 fitView
  const hasFitViewRef = useRef(false);
  useEffect(() => {
    if (hasFitViewRef.current) return;
    const boundsW = (layout.bounds.stopx ?? 0) - (layout.bounds.startx ?? 0);
    const boundsH = (layout.bounds.stopy ?? 0) - (layout.bounds.starty ?? 0);
    if (boundsW <= 0 || boundsH <= 0) return; // 空图不 fitView，等首次有内容
    fitView(layout.bounds, { width: canvasWidth, height: canvasHeight });
    hasFitViewRef.current = true;
  }, [layout.bounds, canvasWidth, canvasHeight, fitView]);

  // 平移 window 监听器（isPanning 时注册，endPan 后自动移除）
  useEffect(() => {
    if (!isPanning) return;
    const handleMouseMove = (e: MouseEvent) => {
      updatePan(e.clientX, e.clientY);
    };
    const handleMouseUp = () => {
      endPan();
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isPanning, updatePan, endPan]);

  // 屏幕坐标 → SVG 坐标转换（供 connect/reorder hook 使用）
  const toSvgCoords = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } => {
      if (svgRef.current === null) return { x: 0, y: 0 };
      return screenToSvg(clientX, clientY, svgRef.current, viewport);
    },
    [viewport],
  );

  // 命中检测：SVG 坐标 → 参与者 id（覆盖整个参与者列：顶部 actor 到底部 mirror）
  const hitTestParticipant = useCallback(
    (svgX: number, svgY: number): string | null => {
      for (const p of layout.participantLayouts) {
        const actorLayout = layout.actors.get(p.participantId);
        if (!actorLayout) continue;
        const xMin = actorLayout.x;
        const xMax = actorLayout.x + actorLayout.width;
        const yMin = actorLayout.y;
        const yMax = actorLayout.bottomY + actorLayout.height;
        if (svgX >= xMin && svgX <= xMax && svgY >= yMin && svgY <= yMax) {
          return p.participantId;
        }
      }
      return null;
    },
    [layout],
  );

  // 命中检测：SVG Y 坐标 → dropIndex（消息插入位置 0..N）
  const hitTestDropIndex = useCallback(
    (svgY: number): number => {
      const sorted = [...layout.messageLayouts].sort((a, b) => a.sequence - b.sequence);
      for (let i = 0; i < sorted.length; i++) {
        if (svgY < sorted[i].bounds.y) {
          return i;
        }
      }
      return sorted.length;
    },
    [layout.messageLayouts],
  );

  // 创建新消息（拖拽连线完成时调用）
  const handleCreateMessage = useCallback(
    (sourceId: string, targetId: string) => {
      const newMessage: SequenceMessage = {
        // ID 冲突 bug 修复：原 `seq-msg-${messagesRef.current.length}` 在删除消息后会与已存在 ID 冲突
        // 改用 idGenerator.generate('seq_msg') 保证全局唯一
        id: idGenerator.generate('seq_msg'),
        from: sourceId,
        to: targetId,
        label: '',
        messageType: 'solid-arrow',
        sequence: messagesRef.current.length,
      };
      const nextMessages = [...messagesRef.current, newMessage];
      // 自动选中新 message + 进入编辑状态
      setSelection({ type: 'message', id: newMessage.id });
      setEditingMessageId(newMessage.id);
      applySequenceCanvasChange({ messages: nextMessages });
    },
    [applySequenceCanvasChange],
  );

  // 重排消息（拖拽排序完成时调用）
  const handleReorderMessage = useCallback(
    (messageId: string, fromIndex: number, toIndex: number) => {
      // 不可变更新：sort by sequence → splice out → splice in → re-assign sequence 0..N
      const sorted = [...messagesRef.current].sort((a, b) => a.sequence - b.sequence);
      if (fromIndex < 0 || fromIndex >= sorted.length) return;
      const clampedTo = Math.max(0, Math.min(toIndex, sorted.length));
      const [moved] = sorted.splice(fromIndex, 1);
      sorted.splice(clampedTo, 0, moved);
      // 重新分配 sequence = index（0..N 连续整数，保证 sortedMessages 索引一致）
      const newMessages = sorted.map((m, i) => ({ ...m, sequence: i }));
      // 源头拦截：重排后 `-` 可能出现在 `+` 之前，校验非法则不写入
      if (!validateAndToast(newMessages)) return;
      applySequenceCanvasChange({ messages: newMessages });
    },
    [validateAndToast, applySequenceCanvasChange],
  );

  // 连线拖拽 hook
  const { dragState: connectDragState, startConnectionDrag } = useSequenceConnect({
    onCreateMessage: handleCreateMessage,
    hitTestParticipant,
    toSvgCoords,
  });

  // 排序拖拽 hook
  const { dragState: reorderDragState, startReorderDrag } = useSequenceReorder({
    onReorderMessage: handleReorderMessage,
    hitTestDropIndex,
    toSvgCoords,
  });

  // 画布 mousedown：空白区域 + 中键触发平移
  const handleCanvasMouseDown = useCallback(
    (e: React.MouseEvent<SVGSVGElement>) => {
      // 中键（button === 1）：任意位置触发平移，preventDefault 阻止浏览器自动滚动
      if (e.button === 1) {
        e.preventDefault();
        startPan(e.clientX, e.clientY);
        return;
      }
      // 左键（button === 0）：仅空白区域触发平移
      if (e.button === 0) {
        const isEmptyArea =
          e.target === svgRef.current || e.target === transformGroupRef.current;
        if (isEmptyArea) {
          startPan(e.clientX, e.clientY);
        }
        // 非空白区域不处理，让子元素自己的 onClick/onMouseDown 处理
      }
    },
    [startPan],
  );

  // drop indicator Y 坐标（拖拽排序时渲染蓝色横线）
  const dropIndicatorY = useMemo(() => {
    if (reorderDragState.type !== 'reordering') return 0;
    const sorted = [...layout.messageLayouts].sort((a, b) => a.sequence - b.sequence);
    if (sorted.length === 0) return 0;
    if (reorderDragState.dropIndex <= 0) {
      return sorted[0].bounds.y - SEQUENCE_LAYOUT_CONFIG.messageMargin / 2;
    }
    if (reorderDragState.dropIndex >= sorted.length) {
      return sorted[sorted.length - 1].bounds.y + SEQUENCE_LAYOUT_CONFIG.messageMargin / 2;
    }
    return (
      (sorted[reorderDragState.dropIndex - 1].bounds.y +
        sorted[reorderDragState.dropIndex].bounds.y) /
      2
    );
  }, [reorderDragState, layout.messageLayouts]);

  // ============================================================
  // 渲染
  // ============================================================

  return (
    <div className="app-container">
      <Toolbar
        diagramType="sequenceDiagram"
        direction={localDirection}
        mermaidCode={mermaidCode}
        connectionMode={connectionMode}
        onConnectionModeChange={() => {
          // 时序图不支持连线模式切换
        }}
        onDiagramTypeChange={onDiagramTypeChange as (newType: DiagramType) => void}
        onDirectionChange={() => {
          // 时序图不支持方向切换
        }}
        darkMode={props.darkMode}
        onDarkModeToggle={props.onDarkModeToggle}
      />

      <div className="main-content">
        <div className="left-panel">
          <NodeLibrary diagramType="sequenceDiagram" onAddNode={handleAddParticipant} />
        </div>

        <div
          className="canvas-container"
          onClick={handleClearSelection}
          style={{
            overflow: 'hidden',
            cursor: isPanning ? 'grabbing' : 'default',
            // 拖拽时屏蔽文本选中（连线/排序/平移操作触发）
            userSelect: 'none',
          }}
        >
          <svg
            ref={svgRef}
            onMouseDown={handleCanvasMouseDown}
            width="100%"
            height="100%"
            viewBox={viewBox}
            // xMinYMin meet：左上对齐 + 保持宽高比 + 整体可见
            // 使 SVG 铺满 canvas-container 容器，viewBox 自动缩放
            preserveAspectRatio="xMinYMin meet"
            // 底色由 CSS 变量提供（亮色 #fafafa / 暗色由 .dark 覆盖）
            // SequenceBackground 仅负责斑点 pattern，底色在 SVG 元素层
            style={{ display: 'block', background: 'var(--seq-canvas-bg)' }}
          >
            <defs>
              {/* B3.4：箭头 marker 定义集中管理（9 个 marker，策略B 多类型共用）
                  - 5 个现有 marker（filled/open/cross/point/bidirectional）
                  - 4 个新增 marker（solid-top/solid-bottom/stick-top/stick-bottom)
                  - 详见 arrow-markers.tsx */}
              <SequenceArrowMarkers />
            </defs>

            {/* viewport transform 容器：所有画布内容 + 拖拽临时元素受 transform 影响 */}
            <g
              ref={transformGroupRef}
              transform={`translate(${viewport.x}, ${viewport.y}) scale(${viewport.zoom})`}
            >

            {/* 画布斑点背景（transform group 内部第一个子元素，跟随 viewport 平移缩放）
                对齐 React Flow <Background/> Dots variant：pan 时 dots 跟随移动，zoom 时 dots 间距和大小跟随变化
                底色由 SVG 元素 style.background 提供（固定不跟随缩放），此处仅斑点 pattern 跟随 */}
            <SequenceBackground />

            {/* 1. Box 分组框（背景层） */}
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
                  selected={selection?.type === 'box' && selection.id === idx}
                  onSelect={handleSelectBox}
                />
              );
            })}

            {/* 2. Block 块结构框（背景层） */}
            {blocks.map((block, idx) => {
              const loopModel = layout.models.loops[idx];
              if (!loopModel) return null;
              const depth = computeBlockDepth(block, blocks);
              return (
                <BlockFrame
                  key={`block-${idx}`}
                  block={block}
                  blockIndex={idx}
                  loopModel={loopModel}
                  depth={depth}
                  selected={selection?.type === 'block' && selection.id === idx}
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
                  selected={selection?.type === 'participant' && selection.id === p.participantId}
                />
              );
            })}

            {/* 4. 激活条（P1-2 修复：删除冗余 actorLayout prop，全部从 activation 派生） */}
            {layout.models.activations.map((activation, idx) => (
              <ActivationBar
                key={`activation-${idx}`}
                activation={activation}
                selected={false}
              />
            ))}

            {/* 5. 消息箭头 */}
            {sortedMessages.map((message) => {
              const layoutItem = messageLayoutMap.get(message.sequence);
              if (!layoutItem) return null;
              const fromActorLayout = layout.actors.get(message.from);
              const toActorLayout = layout.actors.get(message.to);
              if (!fromActorLayout || !toActorLayout) return null;
              return (
                <MessageRow
                  key={message.id}
                  message={message}
                  layout={layoutItem}
                  fromActorLayout={fromActorLayout}
                  toActorLayout={toActorLayout}
                  selected={selection?.type === 'message' && selection.id === message.id}
                  showSequenceNumber={autonumber}
                  onSelect={handleSelectMessage}
                  onEdit={handleEditMessage}
                  onReorderStart={startReorderDrag}
                />
              );
            })}

            {/* 6. 注释框（P3-3 修复：删除 overParticipantLayout 冗余 prop） */}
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
                  selected={selection?.type === 'note' && selection.id === idx}
                  onSelect={handleSelectNote}
                />
              );
            })}

            {/* 7. 参与者框（顶层 + 底部镜像，P1-4 + P1-1 修复） */}
            {layout.participantLayouts.map((p) => {
              const actorLayout = layout.actors.get(p.participantId);
              if (!actorLayout) return null;
              const participant = participants.find((pa) => pa.id === p.participantId);
              if (!participant) return null;
              return (
                <ParticipantRow
                  key={p.participantId}
                  participant={participant}
                  layout={actorLayout}
                  mirrorActors={SEQUENCE_LAYOUT_CONFIG.mirrorActors}
                  selected={selection?.type === 'participant' && selection.id === p.participantId}
                  onSelect={handleSelectParticipant}
                  onEdit={handleEditParticipant}
                  onConnectionStart={startConnectionDrag}
                />
              );
            })}

            {/* 拖拽临时连线（位于 <g transform> 内部，使用 SVG 坐标，受 viewport transform 影响） */}
            {connectDragState.type === 'connecting' && (
              <line
                x1={connectDragState.sourceX}
                y1={connectDragState.sourceY}
                x2={connectDragState.currentX}
                y2={connectDragState.currentY}
                // SVG stroke 属性形式不支持 var()，用 inline style
                style={{ stroke: 'var(--seq-drag-indicator-stroke)' }}
                strokeWidth={2}
                strokeDasharray="4,4"
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
              />
            )}

            {/* 拖拽排序 drop indicator（位于 <g transform> 内部，使用 SVG 坐标） */}
            {reorderDragState.type === 'reordering' && (
              <line
                x1={0}
                y1={dropIndicatorY}
                x2={canvasWidth}
                y2={dropIndicatorY}
                style={{ stroke: 'var(--seq-drag-indicator-stroke)' }}
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
              />
            )}
            </g>
          </svg>

          {/* MiniMap（仅展示，对齐 GraphCanvas React Flow <MiniMap/> 视觉）
              - 绝对定位浮层（.seq-minimap-container: right/bottom 10px, 150x100）
              - 不响应交互（pointer-events: none），渲染节点 rect + viewport mask（evenodd 挖空 viewport） */}
          <SequenceMiniMap
            bounds={layout.bounds}
            viewport={viewport}
            viewBoxSize={{ width: canvasWidth, height: canvasHeight }}
            rects={minimapRects}
          />

          {/* 内联编辑器：参与者 */}
          {editingParticipant && (
            <div
              className="inline-editor-overlay"
              style={{
                position: 'absolute',
                top: (() => {
                  // B3.3 改造：从 layout 派生位置（原 PARTICIPANT_TOP_Y + PARTICIPANT_HEIGHT + 8）
                  const actorLayout = layout.actors.get(editingParticipant.id);
                  return actorLayout ? actorLayout.y + actorLayout.height + 8 : 80;
                })(),
                left: '50%',
                transform: 'translateX(-50%)',
                zIndex: 1000,
                background: 'var(--seq-inline-editor-bg)',
                padding: '8px',
                borderRadius: '4px',
                boxShadow: '0 2px 8px var(--seq-inline-editor-shadow)',
                width: 240,
              }}
            >
              <InlineEditor
                value={editingParticipant.label ?? editingParticipant.id}
                onConfirm={(value) => confirmParticipantEdit(editingParticipant.id, value)}
                onCancel={() => setEditingParticipantId(null)}
              />
            </div>
          )}

          {/* 内联编辑器：消息 */}
          {editingMessage && (
            <div
              className="inline-editor-overlay"
              style={{
                position: 'absolute',
                top: 80,
                left: '50%',
                transform: 'translateX(-50%)',
                zIndex: 1000,
                background: 'var(--seq-inline-editor-bg)',
                padding: '8px',
                borderRadius: '4px',
                boxShadow: '0 2px 8px var(--seq-inline-editor-shadow)',
                width: 320,
              }}
            >
              <InlineEditor
                value={editingMessage.label ?? ''}
                onConfirm={(value) => confirmMessageEdit(editingMessage.id, value)}
                onCancel={() => setEditingMessageId(null)}
              />
            </div>
          )}

          <ConsumedBadge
            consumed={consumed}
            canvasSource={canvasSource}
            lastConsumedAt={lastConsumedAt}
            onReset={onResetConsumed}
          />

          <ConnectionStatus status={connectionStatus} />
        </div>

        <div className="right-panel">
          <CodeEditor
            code={mermaidCode}
            onCodeChange={handleCodeChange}
            error={codeError}
            diagramType="sequenceDiagram"
          />
          {/* 属性面板：根据选中类型显示不同编辑器 */}
          <div className="property-panel">
            <h3 className="panel-title">属性面板</h3>
            {!selection && (
              <p className="panel-hint">选中参与者/消息/注释/块/Box 以编辑属性</p>
            )}
            {selectedParticipant && (
              <ParticipantEditor
                participant={selectedParticipant}
                boxes={boxes}
                onUpdate={(data) => handleUpdateParticipant(selectedParticipant.id, data)}
              />
            )}
            {selectedMessage && (
              <MessageEditor
                message={selectedMessage}
                participants={participants}
                onUpdate={(data) => handleUpdateMessage(selectedMessage.id, data)}
                onUpdateSource={(source) => handleUpdateMessageSource(selectedMessage.id, source)}
                onUpdateTarget={(target) => handleUpdateMessageTarget(selectedMessage.id, target)}
              />
            )}
          {selectedNote && (
            <NoteEditor
              note={selectedNote}
              participants={participants}
              noteIndex={selection?.type === 'note' ? selection.id as number : 0}
              onUpdate={(data) => {
                const idx = selection?.type === 'note' ? selection.id as number : 0;
                handleUpdateNote(idx, data);
              }}
            />
          )}
          {selectedBlock && (
            <BlockEditor
              block={selectedBlock}
              blockIndex={selection?.type === 'block' ? selection.id as number : 0}
              onUpdate={(data) => {
                const idx = selection?.type === 'block' ? selection.id as number : 0;
                handleUpdateBlock(idx, data);
              }}
            />
          )}
          {selectedBox && (
            <BoxEditor
              box={selectedBox}
              boxIndex={selection?.type === 'box' ? selection.id as number : 0}
              participants={participants}
              onUpdate={(data) => {
                const idx = selection?.type === 'box' ? selection.id as number : 0;
                handleUpdateBox(idx, data);
              }}
            />
          )}
          </div>
        </div>
      </div>
    </div>
  );
}
