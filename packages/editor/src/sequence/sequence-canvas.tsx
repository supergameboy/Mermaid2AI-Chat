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
  isGraphCanvasState,
  mapCanvasStateToAst,
  type CanvasState,
  type GraphCanvasState,
  type GraphMetadata,
  type MermaidEdge,
  type MermaidNode,
  type SequenceBlockInfo,
  type SequenceBoxInfo,
  type SequenceNoteInfo,
  type SequenceParticipantInfo,
  type DiagramType,
  type FlowchartDirection,
} from '@mermaid2aichat/serializer';
import type { CanvasProps } from '../types.js';
import { createCodeConverter, createCanvasEmitter, type CodeConverter, type CanvasEmitter } from '../services/index.js';
import { Toolbar } from '../components/toolbar.js';
import { NodeLibrary } from '../components/node-library.js';
import { ConsumedBadge } from '../components/consumed-badge.js';
import { ConnectionStatus } from '../components/connection-status.js';
import { CodeEditor } from '../components/code-editor.js';
import { InlineEditor } from '../components/inline-editor.js';
import { showToast } from '../components/toast.js';
import type { ConnectionMode } from '../nodes/index.js';
import { useSyncedMermaidCode } from '../hooks/use-synced-mermaid-code.js';
import {
  ParticipantRow,
  MessageRow,
  NoteRow,
  BlockFrame,
  BoxFrame,
  Lifeline,
  ActivationBar,
  SequenceArrowMarkers,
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
 * Stage 7 修订：删除 onCanvasUpdate 字段，统一走 CanvasProps.onCanvasChange。
 * 时序图的 fullState（携带 metadata）通过 payload.fullState 传出。
 */
export interface SequenceCanvasProps extends CanvasProps {
  /** syncCanvas 是 GraphCanvasState 且 diagramType='sequenceDiagram' */
  syncCanvas: GraphCanvasState;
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

let participantIdCounter = 0;
function generateParticipantId(): string {
  return `seq_part_${Date.now()}_${participantIdCounter++}`;
}

let messageIdCounter = 0;
function generateMessageId(): string {
  return `seq_msg_${Date.now()}_${messageIdCounter++}`;
}

/** 从 metadata 安全读取 SequenceBoxInfo[] */
function readSequenceBoxes(metadata: GraphMetadata | undefined): SequenceBoxInfo[] {
  if (!metadata) return [];
  const v = metadata.sequenceBoxes;
  if (!Array.isArray(v)) return [];
  return v;
}

/**
 * B2 v7 修复5 遗留死代码清理（B3.1 顺手修复）：
 *   - readCreatedActors / readDestroyedActors 已删除
 *   - 原因：B2 v7 修复5 删除了 GraphMetadata.createdActors/destroyedActors 字段定义
 *     （数据源迁移到 edge.data.create/destroy，单一数据源原则）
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
  // 内部状态
  // ============================================================

  const [nodes, setNodes] = useState<MermaidNode[]>(syncCanvas.nodes);
  const [edges, setEdges] = useState<MermaidEdge[]>(syncCanvas.edges);
  const [metadata, setMetadata] = useState<GraphMetadata | undefined>(syncCanvas.metadata);

  const [selection, setSelection] = useState<Selection | null>(null);
  const [editingParticipantId, setEditingParticipantId] = useState<string | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [connectionMode] = useState<ConnectionMode>('direction');
  const [localDirection] = useState<FlowchartDirection>('TD');

  // refs 用于回调中读取最新值
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  const metadataRef = useRef(metadata);
  nodesRef.current = nodes;
  edgesRef.current = edges;
  metadataRef.current = metadata;

  // ============================================================
  // Stage 7：CodeConverter + CanvasEmitter 服务实例
  // ============================================================
  // CodeConverter：封装 parseMermaid + serializeMermaid，管理 rawCode/previousCanvas 缓存
  // CanvasEmitter：统一画布变更出口，内部调用 canvasToCode 生成 mermaid
  // 实例生命周期与 SequenceCanvas 一致（useRef 持有，组件卸载时自动 GC）
  const codeConverterRef = useRef<CodeConverter | null>(null);
  if (codeConverterRef.current === null) {
    codeConverterRef.current = createCodeConverter();
  }
  const codeConverter = codeConverterRef.current;

  // onCanvasChange 可能随 App.tsx 重渲染而变化，用 ref 持有最新回调避免闭包过期
  const onCanvasChangeRef = useRef(onCanvasChange);
  onCanvasChangeRef.current = onCanvasChange;

  const canvasEmitterRef = useRef<CanvasEmitter | null>(null);
  if (canvasEmitterRef.current === null) {
    canvasEmitterRef.current = createCanvasEmitter(
      (payload) => onCanvasChangeRef.current(payload),
      codeConverter,
    );
  }
  const canvasEmitter = canvasEmitterRef.current;

  /** mermaidCode state — 服务端同步（syncCanvas.rawCode）+ 本地操作（emitCanvasChange 返回值） */
  const { mermaidCode, setMermaidCode } = useSyncedMermaidCode(syncCanvas, codeConverter);

  // ============================================================
  // 同步外部状态
  // ============================================================

  useEffect(() => {
    setNodes(syncCanvas.nodes);
  }, [syncCanvas.nodes]);

  useEffect(() => {
    setEdges(syncCanvas.edges);
  }, [syncCanvas.edges]);

  useEffect(() => {
    setMetadata(syncCanvas.metadata);
  }, [syncCanvas.metadata]);

  // ============================================================
  // 派生数据
  // ============================================================

  const participants: SequenceParticipantInfo[] = useMemo(() => {
    return metadata?.participants ?? nodes.map((n) => ({
      id: n.id,
      label: n.data.label ?? n.id,
      participantType: (n.data.participantType ?? 'participant') as 'participant' | 'actor',
    }));
  }, [metadata, nodes]);

  const blocks = useMemo(() => metadata?.blocks ?? [], [metadata]);
  const notes = useMemo(() => metadata?.notes ?? [], [metadata]);
  const boxes = useMemo(() => readSequenceBoxes(metadata), [metadata]);
  const autonumber = useMemo(() => metadata?.autonumber === true, [metadata]);

  const sortedEdges = useMemo(() => {
    return [...edges].sort((a, b) => {
      const sa = typeof a.data.sequence === 'number' ? a.data.sequence : 0;
      const sb = typeof b.data.sequence === 'number' ? b.data.sequence : 0;
      return sa - sb;
    });
  }, [edges]);

  // ============================================================
  // B3.3 改造（v9）：派生 SequenceAST + LayoutResult（单一数据源）
  // ============================================================
  // 数据流：GraphCanvasState → mapCanvasStateToAst → SequenceAST → calculateLayout → LayoutResult
  // 渲染层（8 个子组件）从 layout 派生 props，删除原 lastMessageY/activationRanges/
  // participantIndexMap/canvasWidth/canvasHeight 等重复计算
  // 详见 B3-L2 设计文档 v9 调用路径 + SequenceCanvas 改造细节

  const graphCanvas = useMemo<GraphCanvasState>(() => ({
    diagramType: 'sequenceDiagram',
    nodes,
    edges,
    metadata,
  }), [nodes, edges, metadata]);

  const ast = useMemo(() => mapCanvasStateToAst(graphCanvas), [graphCanvas]);
  const layout = useMemo(() => calculateLayout(ast), [ast]);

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
  // 通知外部更新（Stage 7：统一走 CanvasEmitter）
  // ============================================================

  const notifyUpdate = useCallback(() => {
    const canvas: GraphCanvasState = {
      diagramType: 'sequenceDiagram',
      nodes: nodesRef.current,
      edges: edgesRef.current,
      metadata: metadataRef.current,
    };
    // emitCanvasChange 内部调用 canvasToCode 生成 mermaid + 组装 payload + 调用 onCanvasChange
    // 返回值 mermaid 用于更新本地 mermaidCode state（喂 CodeEditor）
    const newMermaid = canvasEmitter.emitCanvasChange(canvas);
    setMermaidCode(newMermaid);
  }, [canvasEmitter]);

  /**
   * 校验 edges 并在非法时 Toast 提示（源头拦截统一入口）
   *
   * 算法：
   *   1. 调用 validateActivationPairing(edges) 模拟 newActivation/endActivation 栈操作
   *   2. valid=true → return true（调用方负责 setEdges + setTimeout notifyUpdate）
   *   3. valid=false → showToast(issues[0].message, 'error') + return false（调用方不写入）
   *
   * 注意：本函数不负责 setEdges/notifyUpdate，仅负责校验 + Toast。
   * 调用方根据返回值决定是否写入，便于复合场景（如 handleDeleteParticipant
   * 需要同时 setNodes/setEdges/setMetadata，校验失败时全部不写入）。
   *
   * @returns 是否合法（true=可以写入，false=已 Toast 提示，不要写入）
   */
  const validateAndToast = useCallback((edges: MermaidEdge[]): boolean => {
    const result = validateActivationPairing(edges);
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

  const handleCodeChange = useCallback((code: string) => {
    // Stage 7：使用 CodeConverter.codeToCanvas（封装 parseMermaid + 缓存 rawCode）
    const result = codeConverter.codeToCanvas(code);
    if (!result.success) {
      setCodeError(result.errors.map((e) => e.message).join('; '));
      return;
    }

    const newCanvas = result.canvas;
    if (newCanvas.diagramType !== 'sequenceDiagram') {
      // 图类型变更：通过 emitCanvasChange 通知外部（payload.fullState 携带新 canvas）
      // 外部（App.tsx）从 payload 获取新 canvas，切换画布类型
      setCodeError(null);
      const newMermaid = canvasEmitter.emitCanvasChange(newCanvas);
      setMermaidCode(newMermaid);
      return;
    }

    // 同类型更新：应用解析结果（使用类型守卫而非类型断言）
    if (!isGraphCanvasState(newCanvas)) {
      setCodeError('内部错误：解析结果不是 GraphCanvasState');
      return;
    }
    // 源头拦截：校验激活/停用配对，非法时不写入并保持上一份合法状态
    if (!validateAndToast(newCanvas.edges)) {
      setCodeError('代码中存在激活/停用配对失配，画布保持上一份合法状态');
      return;
    }
    setNodes(newCanvas.nodes);
    setEdges(newCanvas.edges);
    setMetadata(newCanvas.metadata);
    setCodeError(null);
    setSelection(null);
    // Stage 7：同步调用 emitCanvasChange（无 setTimeout）
    const newMermaid = canvasEmitter.emitCanvasChange(newCanvas);
    setMermaidCode(newMermaid);
  }, [codeConverter, canvasEmitter, validateAndToast]);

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
    setNodes((nds) => nds.map((n) =>
      n.id === id ? { ...n, data: { ...n.data, label: newLabel } } : n
    ));
    // 同步更新 metadata.participants
    setMetadata((prev) => {
      if (!prev?.participants) return prev;
      return {
        ...prev,
        participants: prev.participants.map((p) =>
          p.id === id ? { ...p, label: newLabel } : p
        ),
      };
    });
    setEditingParticipantId(null);
    setTimeout(() => notifyUpdate(), 0);
  }, [notifyUpdate]);

  const confirmMessageEdit = useCallback((id: string, newLabel: string) => {
    setEdges((eds) => eds.map((e) =>
      e.id === id ? { ...e, data: { ...e.data, label: newLabel || undefined } } : e
    ));
    setEditingMessageId(null);
    setTimeout(() => notifyUpdate(), 0);
  }, [notifyUpdate]);

  // ============================================================
  // 属性面板更新
  // ============================================================

  const handleUpdateParticipant = useCallback((id: string, data: Partial<MermaidNode['data']>) => {
    setNodes((nds) => nds.map((n) =>
      n.id === id ? { ...n, data: { ...n.data, ...data } } : n
    ));
    // 同步 metadata.participants
    setMetadata((prev) => {
      if (!prev?.participants) return prev;
      return {
        ...prev,
        participants: prev.participants.map((p) =>
          p.id === id
            ? {
                ...p,
                ...(data.label !== undefined ? { label: data.label } : {}),
                ...(data.participantType !== undefined ? { participantType: data.participantType as 'participant' | 'actor' } : {}),
              }
            : p
        ),
      };
    });
    setTimeout(() => notifyUpdate(), 0);
  }, [notifyUpdate]);

  const handleUpdateMessage = useCallback((id: string, data: Partial<MermaidEdge['data']>) => {
    const nextEdges = edgesRef.current.map((e) =>
      e.id === id ? { ...e, data: { ...e.data, ...data } } : e
    );
    if (!validateAndToast(nextEdges)) return;
    setEdges(nextEdges);
    setTimeout(() => notifyUpdate(), 0);
  }, [validateAndToast, notifyUpdate]);

  const handleUpdateMessageSource = useCallback((id: string, source: string) => {
    const nextEdges = edgesRef.current.map((e) =>
      e.id === id ? { ...e, source } : e
    );
    if (!validateAndToast(nextEdges)) return;
    setEdges(nextEdges);
    setTimeout(() => notifyUpdate(), 0);
  }, [validateAndToast, notifyUpdate]);

  const handleUpdateMessageTarget = useCallback((id: string, target: string) => {
    const nextEdges = edgesRef.current.map((e) =>
      e.id === id ? { ...e, target } : e
    );
    if (!validateAndToast(nextEdges)) return;
    setEdges(nextEdges);
    setTimeout(() => notifyUpdate(), 0);
  }, [validateAndToast, notifyUpdate]);

  const handleUpdateNote = useCallback((noteIndex: number, data: Partial<SequenceNoteInfo>) => {
    setMetadata((prev) => {
      if (!prev?.notes) return prev;
      const newNotes = prev.notes.map((n, i) =>
        i === noteIndex ? { ...n, ...data } : n
      );
      return { ...prev, notes: newNotes };
    });
    setTimeout(() => notifyUpdate(), 0);
  }, [notifyUpdate]);

  const handleUpdateBlock = useCallback((blockIndex: number, data: Partial<SequenceBlockInfo>) => {
    setMetadata((prev) => {
      if (!prev?.blocks) return prev;
      const newBlocks = prev.blocks.map((b, i) =>
        i === blockIndex ? { ...b, ...data } : b
      );
      return { ...prev, blocks: newBlocks };
    });
    setTimeout(() => notifyUpdate(), 0);
  }, [notifyUpdate]);

  const handleUpdateBox = useCallback((boxIndex: number, data: Partial<SequenceBoxInfo>) => {
    setMetadata((prev) => {
      const currentBoxes = readSequenceBoxes(prev);
      if (currentBoxes.length === 0) return prev;
      const newBoxes = currentBoxes.map((b, i) =>
        i === boxIndex ? { ...b, ...data } : b
      );
      return { ...prev, sequenceBoxes: newBoxes } as GraphMetadata;
    });
    setTimeout(() => notifyUpdate(), 0);
  }, [notifyUpdate]);

  // ============================================================
  // 添加参与者
  // ============================================================

  const handleAddParticipant = useCallback((_shape: MermaidNode['data']['shape']) => {
    const newId = generateParticipantId();
    const isActor = _shape === 'rounded';
    const newNode: MermaidNode = {
      id: newId,
      type: 'sequence-participant',
      position: { x: 0, y: 0 },
      data: {
        label: `参与者${participants.length + 1}`,
        shape: _shape,
        participantType: isActor ? 'actor' : 'participant',
      },
    };
    setNodes((nds) => [...nds, newNode]);
    setMetadata((prev) => {
      const newParticipant: SequenceParticipantInfo = {
        id: newId,
        label: newNode.data.label ?? newNode.id,
        participantType: isActor ? 'actor' : 'participant',
      };
      return {
        ...prev,
        participants: [...(prev?.participants ?? []), newParticipant],
      };
    });
    setTimeout(() => notifyUpdate(), 0);
  }, [participants.length, notifyUpdate]);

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

      if (selection.type === 'participant') {
        const id = selection.id as string;
        // 源头拦截：删除参与者会移除相关 edge，可能断裂其他参与者的激活/停用配对
        // 构造 nextNodes/nextEdges/nextMetadata → 校验 nextEdges → 通过才原子写入
        const nextNodes = nodesRef.current.filter((n) => n.id !== id);
        const nextEdges = edgesRef.current.filter((e) => e.source !== id && e.target !== id);
        const nextMetadata: GraphMetadata | undefined = {
          ...metadataRef.current,
          participants: metadataRef.current?.participants?.filter((p) => p.id !== id) ?? [],
          notes: metadataRef.current?.notes?.filter((n) => n.participantId !== id) ?? [],
        };
        if (!validateAndToast(nextEdges)) return; // 拦截，不删除
        setNodes(nextNodes);
        setEdges(nextEdges);
        setMetadata(nextMetadata);
      } else if (selection.type === 'message') {
        const id = selection.id as string;
        // 源头拦截：删除带 activate/deactivate 的消息会断裂配对
        const nextEdges = edgesRef.current.filter((e) => e.id !== id);
        if (!validateAndToast(nextEdges)) return; // 拦截，不删除
        setEdges(nextEdges);
      } else if (selection.type === 'note') {
        const idx = selection.id as number;
        setMetadata((prev) => ({
          ...prev,
          notes: prev?.notes?.filter((_, i) => i !== idx) ?? [],
        }));
      } else if (selection.type === 'block') {
        const idx = selection.id as number;
        setMetadata((prev) => ({
          ...prev,
          blocks: prev?.blocks?.filter((_, i) => i !== idx) ?? [],
        }));
      } else if (selection.type === 'box') {
        const idx = selection.id as number;
        const currentBoxes = readSequenceBoxes(metadataRef.current);
        const newBoxes = currentBoxes.filter((_, i) => i !== idx);
        setMetadata((prev) => ({
          ...prev,
          sequenceBoxes: newBoxes,
        } as GraphMetadata));
      }

      setSelection(null);
      setTimeout(() => notifyUpdate(), 0);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selection, notifyUpdate, validateAndToast]);

  // ============================================================
  // 当前选中项的数据
  // ============================================================

  const selectedParticipant = useMemo(() => {
    if (!selection || selection.type !== 'participant') return null;
    const id = selection.id as string;
    return nodes.find((n) => n.id === id) ?? null;
  }, [selection, nodes]);

  const selectedMessage = useMemo(() => {
    if (!selection || selection.type !== 'message') return null;
    const id = selection.id as string;
    return edges.find((e) => e.id === id) ?? null;
  }, [selection, edges]);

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
    ? nodes.find((n) => n.id === editingParticipantId) ?? null
    : null;
  const editingMessage = editingMessageId
    ? edges.find((e) => e.id === editingMessageId) ?? null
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
  const { viewport, isPanning, startPan, updatePan, endPan } = useSequenceViewport({
    svgRef,
    syncViewport,
    onViewportChange,
  });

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
      const newEdge: MermaidEdge = {
        id: `edge-${Date.now()}`,
        source: sourceId,
        target: targetId,
        type: 'sequence-message',
        data: {
          edgeStyle: 'arrow',
          messageType: 'solid-arrow',
          sequence: edgesRef.current.length,
          label: undefined,
        },
      };
      setEdges((eds) => [...eds, newEdge]);
      // 自动选中新 edge + 进入编辑状态
      setSelection({ type: 'message', id: newEdge.id });
      setEditingMessageId(newEdge.id);
      setTimeout(() => notifyUpdate(), 0);
    },
    [notifyUpdate],
  );

  // 重排消息（拖拽排序完成时调用）
  const handleReorderMessage = useCallback(
    (messageId: string, fromIndex: number, toIndex: number) => {
      // 不可变更新：sort by sequence → splice out → splice in → re-assign sequence 0..N
      const sorted = [...edgesRef.current].sort((a, b) => {
        const sa = typeof a.data.sequence === 'number' ? a.data.sequence : 0;
        const sb = typeof b.data.sequence === 'number' ? b.data.sequence : 0;
        return sa - sb;
      });
      if (fromIndex < 0 || fromIndex >= sorted.length) return;
      const clampedTo = Math.max(0, Math.min(toIndex, sorted.length));
      const [moved] = sorted.splice(fromIndex, 1);
      sorted.splice(clampedTo, 0, moved);
      // 重新分配 sequence = index（0..N 连续整数，保证 sortedEdges 索引一致）
      const newEdges = sorted.map((e, i) => ({
        ...e,
        data: { ...e.data, sequence: i },
      }));
      // 源头拦截：重排后 `-` 可能出现在 `+` 之前，校验非法则不写入
      if (!validateAndToast(newEdges)) return;
      setEdges(newEdges);
      setTimeout(() => notifyUpdate(), 0);
    },
    [validateAndToast, notifyUpdate],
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
            style={{ display: 'block', background: '#fafafa' }}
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
            {sortedEdges.map((edge) => {
              const seq = typeof edge.data.sequence === 'number' ? edge.data.sequence : 0;
              const layoutItem = messageLayoutMap.get(seq);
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
                  selected={selection?.type === 'message' && selection.id === edge.id}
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
              const node = nodes.find((n) => n.id === p.participantId);
              if (!node) return null;
              return (
                <ParticipantRow
                  key={p.participantId}
                  participant={node}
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
                stroke="#1890ff"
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
                stroke="#1890ff"
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
              />
            )}
            </g>
          </svg>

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
                background: '#fff',
                padding: '8px',
                borderRadius: '4px',
                boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
                width: 240,
              }}
            >
              <InlineEditor
                value={editingParticipant.data.label ?? editingParticipant.id}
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
                background: '#fff',
                padding: '8px',
                borderRadius: '4px',
                boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
                width: 320,
              }}
            >
              <InlineEditor
                value={editingMessage.data.label ?? ''}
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
