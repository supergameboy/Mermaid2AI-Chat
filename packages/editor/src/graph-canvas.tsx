/**
 * GraphCanvas — 图结构类型画布（React Flow）
 *
 * 单一职责：管理 React Flow 画布状态，处理用户交互，通过回调通知外部
 * 支持 7 种图结构类型：flowchart/sequenceDiagram/classDiagram/erDiagram/mindmap/stateDiagram/architecture
 *
 * 数据流设计（单向，无循环）：
 * - 服务端同步：syncNodes/syncEdges/syncDirection → useEffect → React Flow state
 * - 本地操作：React Flow state → ref → onCanvasEdit 回调 → 外部发送到服务端
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  addEdge,
  useUpdateNodeInternals,
  type Connection,
  type EdgeChange,
  type NodeChange,
  type Node,
  type Edge,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import {
  parseMermaid,
  serializeMermaid,
  isGraphCanvasState,
  detectCycle,
  applyIncrementalChanges,
  type CanvasState,
  type MermaidShapeType,
  type MermaidNode,
  type MermaidEdge,
  type FlowchartDirection,
  type GraphDiagramType,
  type GraphCanvasState,
  type GraphMetadata,
  type ArchitectureGroupInfo,
  type ArchitectureLayoutHint,
  type ArchitectureEdgeInfo,
} from '@mermaid2aichat/serializer';
import type { CanvasDispatcherProps } from './canvas.js';
import type { CanvasProps, CanvasSnapshot } from './types.js';
import { getNodeTypes, DirectionContext, ConnectionModeContext, type ConnectionMode } from './nodes/index.js';
import { getEdgeTypes } from './edges/index.js';
import { FlowchartEdgeMarkers } from './edges/flowchart/index.js';
import { getLayoutFn } from './layouts/index.js';
import { recalculateSubgraphSizes, markSelfLoopEdges, SUBGRAPH_TITLE_HEIGHT } from './layouts/dagre-layout.js';
import {
  sortNodesByParentOrder,
  mapNodeTypeForFlowchart,
  centerNodeAt,
  getViewportCenterFlowPosition,
  isSubgraphNode,
  getSubgraphAbsolutePosition,
} from './graph-canvas-helpers.js';
import { Toolbar } from './components/toolbar.js';
import { NodeLibrary } from './components/node-library.js';
import { getTemplate } from './components/node-templates.js';
import { ConsumedBadge } from './components/consumed-badge.js';
import { ConnectionStatus } from './components/connection-status.js';
import { PropertyPanel, type SelectedId } from './components/property-panel.js';
import { ContextMenu } from './components/flowchart/context-menu.js';
import { InlineEditor } from './components/inline-editor.js';
import { CodeEditor } from './components/code-editor.js';
import { MindmapTreePanel, collectDescendantIds } from './components/mindmap/index.js';
import { ArchitectureTreePanel } from './components/architecture/architecture-tree-panel.js';
import { ArchitectureLayoutPanel } from './components/architecture/architecture-layout-panel.js';
// M0: 触发 architecture icon 自动注册到 IconRegistry
import './components/architecture-icon-registration.js';
import './styles.css';

let nodeIdCounter = 0;
function generateNodeId(): string {
  return `node_${Date.now()}_${nodeIdCounter++}`;
}

// React Flow 内部测量变化类型（非用户操作，不应触发 canvas_edit）
const INTERNAL_CHANGE_TYPES = new Set(['measured', 'dimensions']);

/** 默认新节点标签 */
const DEFAULT_NODE_LABEL = '新节点';

/** GraphCanvas Props — 继承 CanvasDispatcherProps，增加 diagramType */
export interface GraphCanvasProps extends CanvasDispatcherProps {
  /** 图表类型（决定节点/边组件和布局算法） */
  diagramType: GraphDiagramType;
}

function GraphCanvasInner(props: GraphCanvasProps) {
  const {
    syncNodes,
    syncEdges,
    syncDirection,
    syncViewport,
    syncMetadata,
    // syncCanvas 由 Canvas 分发器透传，用于读取 rawCode 等完整状态
    syncCanvas,
    consumed,
    canvasSource,
    lastConsumedAt,
    connectionStatus,
    onCanvasEdit,
    onCanvasUpdate,
    onDirectionChange,
    onResetConsumed,
    onViewportChange,
    onDiagramTypeChange,
    diagramType,
  } = props;

  const reactFlow = useReactFlow();
  const updateNodeInternals = useUpdateNodeInternals();

  const [nodes, setNodes, onNodesChange] = useNodesState<MermaidNode>(syncNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<MermaidEdge>(syncEdges);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [editingEdgeId, setEditingEdgeId] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  /** v4：architecture 选中状态联合类型（替代 selectedGroupId） */
  const [archSelectedId, setArchSelectedId] = useState<SelectedId>(null);
  /** v4：architecture 删除 group 确认对话框状态 */
  const [deleteGroupConfirm, setDeleteGroupConfirm] = useState<{ groupId: string; groupName: string } | null>(null);
  /** M1：flowchart 右键菜单状态 */
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; nodeIds: string[]; targetNodeId?: string } | null>(null);

  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  const directionRef = useRef(syncDirection);
  /** architecture: metadata 状态（groups 等） */
  const [metadata, setMetadata] = useState<GraphMetadata | undefined>(syncMetadata);
  const metadataRef = useRef(metadata);
  nodesRef.current = nodes;
  edgesRef.current = edges;
  directionRef.current = syncDirection;
  metadataRef.current = metadata;

  /**
   * Bug7: 原始代码保留 — 用于增量序列化保留用户代码格式（注释、空行、缩进、顺序）
   * - handleCodeChange 解析后更新此 ref 为解析器输出的 rawCode
   * - mermaidCode useMemo 优先使用增量序列化，保留 rawCode 格式
   * - 结构级变更（增删节点/边）回退到全量序列化，更新此 ref 为全量序列化结果
   */
  const rawCodeRef = useRef<string | undefined>(undefined);
  /**
   * Bug7: 前一次画布状态 — 用于增量序列化判断变更类型（属性级 vs 结构级）
   * - mermaidCode useMemo 每次执行后更新此 ref 为当前画布状态
   * - 下次执行时与当前画布状态比较，判断是否可增量序列化
   */
  const previousCanvasRef = useRef<GraphCanvasState | undefined>(undefined);

  /** 拖动状态标记 — 拖动期间跳过 mermaidCode 序列化，避免每帧 O(n·m) 计算 */
  const isDraggingRef = useRef(false);
  /** mermaidCode 缓存 — 拖动期间返回上次结果，保持相同引用避免 CodeEditor 不必要重渲染 */
  const mermaidCodeCache = useRef<string>('');

  const [localDirection, setLocalDirection] = useState<FlowchartDirection>(syncDirection);

  useEffect(() => {
    setLocalDirection(syncDirection);
  }, [syncDirection]);

  const [connectionMode, setConnectionMode] = useState<ConnectionMode>('direction');

  // 面板折叠/调整宽度状态
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [leftWidth, setLeftWidth] = useState(220);
  const [rightWidth, setRightWidth] = useState(280);
  const [resizing, setResizing] = useState<'left' | 'right' | null>(null);

  // 根据 diagramType 选择节点/边类型和布局函数
  const nodeTypes = useMemo(() => getNodeTypes(diagramType), [diagramType]);
  const edgeTypes = useMemo(() => getEdgeTypes(diagramType), [diagramType]);
  const layoutFn = useMemo(() => getLayoutFn(diagramType), [diagramType]);

  const handleConnectionModeChange = useCallback(
    (mode: ConnectionMode) => {
      setConnectionMode(mode);
      const edgeType = mode === 'nearest' ? 'floating' : 'smoothstep';
      setEdges((eds) => eds.map((e) => ({ ...e, type: edgeType })));
      setTimeout(() => {
        nodesRef.current.forEach((node) => updateNodeInternals(node.id));
      }, 0);
    },
    [setEdges, updateNodeInternals]
  );

  // 面板拖拽调整宽度
  const handleResizeStart = useCallback((panel: 'left' | 'right') => (e: React.MouseEvent) => {
    e.preventDefault();
    setResizing(panel);
    const startX = e.clientX;
    const startWidth = panel === 'left' ? leftWidth : rightWidth;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const delta = panel === 'left'
        ? moveEvent.clientX - startX
        : startX - moveEvent.clientX;
      const minWidth = 180;
      const maxWidth = 400;
      const newWidth = Math.min(maxWidth, Math.max(minWidth, startWidth + delta));
      if (panel === 'left') {
        setLeftWidth(newWidth);
      } else {
        setRightWidth(newWidth);
      }
    };

    const handleMouseUp = () => {
      setResizing(null);
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  }, [leftWidth, rightWidth]);

  const isApplyingRemoteViewport = useRef(false);
  /** 记录上一次 syncViewport 的值，防止本地 viewport 回传触发的重复 setViewport */
  const prevSyncViewportRef = useRef<{ x: number; y: number; zoom: number } | null>(null);



  // architecture: 同步 metadata（groups 等）
  useEffect(() => {
    setMetadata(syncMetadata);
  }, [syncMetadata]);

  // Bug7: 服务端同步 rawCode 时更新 ref，确保刷新/重连后增量序列化仍保留原格式
  // 依赖 syncedRawCode 值而非 syncCanvas 对象，避免方向/节点等字段变化时
  // 误触发此 effect 用旧 rawCode 覆盖增量序列化已更新的 rawCodeRef
  const syncedRawCode = isGraphCanvasState(syncCanvas) ? syncCanvas.rawCode : undefined;
  useEffect(() => {
    if (syncedRawCode !== undefined && syncedRawCode !== rawCodeRef.current) {
      rawCodeRef.current = syncedRawCode;
      // rawCode 来自外部同步，与当前画布状态可能不一致，重置 previousCanvas 避免错误增量
      previousCanvasRef.current = undefined;
    }
  }, [syncedRawCode]);

  // mindmap: 从 nodes 的 parentId 派生 edges（用于 React Flow 渲染，不存储在 CanvasState.edges）
  useEffect(() => {
    if (diagramType !== 'mindmap') return;
    const derivedEdges: MermaidEdge[] = nodes
      .filter((n): n is MermaidNode & { parentId: string } => Boolean(n.parentId))
      .map((n) => ({
        id: `mindmap-edge-${n.id}`,
        source: n.parentId,
        target: n.id,
        type: 'smoothstep',
        data: { edgeStyle: 'line' as const },
      }));
    setEdges(derivedEdges);
  }, [nodes, diagramType, setEdges]);

  useEffect(() => {
    if (syncViewport === null) return;
    // 防止本地 viewport 回传触发的循环：
    // onMove → onViewportChange → sendViewportEdit → store.setViewportSync
    // → syncViewport 变化 → setViewport → onMove（循环）
    // 如果新值与上次应用的值相同，跳过 setViewport
    const prev = prevSyncViewportRef.current;
    if (
      prev !== null &&
      prev.x === syncViewport.x &&
      prev.y === syncViewport.y &&
      prev.zoom === syncViewport.zoom
    ) {
      return;
    }
    prevSyncViewportRef.current = { x: syncViewport.x, y: syncViewport.y, zoom: syncViewport.zoom };
    isApplyingRemoteViewport.current = true;
    reactFlow.setViewport({ x: syncViewport.x, y: syncViewport.y, zoom: syncViewport.zoom });
    // setTimeout(0) 确保 onMove 回调在同一个事件循环中被守卫拦截
    setTimeout(() => {
      isApplyingRemoteViewport.current = false;
    }, 0);
  }, [syncViewport, reactFlow]);

  const getCanvasSnapshot = useCallback((): CanvasSnapshot => {
    const rawCode = rawCodeRef.current;
    // mindmap 的 edges 从 parentId 派生，不存储在 CanvasState.edges 中
    if (diagramType === 'mindmap') {
      return {
        nodes: nodesRef.current,
        edges: [],
        direction: directionRef.current,
        ...(rawCode !== undefined ? { rawCode } : {}),
        needsLayout: false,
      };
    }
    // architecture 需要传递 metadata（groups 等）
    if (diagramType === 'architecture') {
      return {
        nodes: nodesRef.current,
        edges: edgesRef.current,
        direction: directionRef.current,
        ...(metadataRef.current ? { metadata: metadataRef.current } : {}),
        ...(rawCode !== undefined ? { rawCode } : {}),
        needsLayout: false,
      };
    }
    return {
      nodes: nodesRef.current,
      edges: edgesRef.current,
      direction: directionRef.current,
      ...(rawCode !== undefined ? { rawCode } : {}),
      needsLayout: false,
    };
  }, [diagramType]);

  interface CanvasChangeOptions {
    /** 新的节点数组（已包含本次变更） */
    nodes: MermaidNode[];
    /** 新的边数组（如果边也变了；不传则使用 edgesRef.current） */
    edges?: MermaidEdge[];
    /**
     * 计算类别（可组合，互不冲突）：
     * - layout: 重布局，调用 layoutFn 重新计算所有节点位置（最重，包含子图和边）
     * - subgraph: 重算子图，根据子节点位置重算 subgraph 尺寸和位置（仅 flowchart 生效）
     * - edges: 重算连线，根据节点位置重新计算边的回路边状态和自环标记（仅 flowchart 生效）
     *
     * layout 为 true 时忽略 subgraph/edges（layoutFn 已包含二者）
     * 全为 false/undefined 时仅 sortNodesByParentOrder + 通知外部
     */
    recalculate?: {
      layout?: boolean;
      subgraph?: boolean;
      edges?: boolean;
    };
  }

  /** 统一画布变更入口：所有 flowchart 结构/位置/属性变更都走此函数 */
  const applyCanvasChange = useCallback((options: CanvasChangeOptions) => {
    let { nodes: newNodes, edges: newEdges, recalculate } = options;
    // Bug10: parentId 变更后必须保证父节点排在子节点之前，否则 React Flow 无法识别父子关系
    newNodes = sortNodesByParentOrder(newNodes);
    const currentEdges = newEdges ?? edgesRef.current;
    const rec = recalculate ?? {};

    if (rec.layout) {
      // 重布局：layoutFn 已包含子图尺寸和回路边标记计算
      // 使用 directionRef.current 而非 localDirection state，确保 setLocalDirection 后立即调用也能读到最新方向
      const layouted = layoutFn(newNodes, currentEdges, directionRef.current, metadataRef.current);
      newNodes = layouted.nodes;
      newEdges = layouted.edges;
    } else {
      // 非重布局：按标志独立执行重算子图和重算连线
      if (rec.subgraph && diagramType === 'flowchart') {
        newNodes = recalculateSubgraphSizes(newNodes);
      }
      if (rec.edges && diagramType === 'flowchart') {
        newEdges = markSelfLoopEdges(currentEdges);
      }
    }

    setNodes(newNodes);
    if (newEdges !== undefined) setEdges(newEdges);
    setTimeout(() => onCanvasEdit(getCanvasSnapshot()), 0);
  }, [diagramType, layoutFn, setNodes, setEdges, onCanvasEdit, getCanvasSnapshot]);

  // ============================================================
  // 统一画布渲染管线
  // ============================================================

  // syncCanvas ref：用于 needsLayout 检查，但不作为 effect 依赖
  // 避免方向等字段变化时误触 syncNodes/syncEdges effect 覆盖布局结果
  const syncCanvasRef = useRef(syncCanvas);
  syncCanvasRef.current = syncCanvas;

  // 修复 6：服务端同步节点后，若 syncCanvas.needsLayout 为 true，说明尚未布局，
  // 自动触发 structural 布局，避免 MCP create_view 后节点重叠。
  // 依赖 syncNodes/syncEdges 而非 syncCanvas，防止方向变更等场景误触
  useEffect(() => {
    // flowchart 类型需要映射 subgraph 节点类型
    const mappedNodes = diagramType === 'flowchart'
      ? syncNodes.map(mapNodeTypeForFlowchart)
      : syncNodes;
    setNodes(mappedNodes);

    // 仅在 syncCanvas 显式需要布局时触发，防止覆盖用户手动调整的布局
    if (isGraphCanvasState(syncCanvasRef.current) && syncCanvasRef.current.needsLayout === true) {
      applyCanvasChange({ nodes: mappedNodes, edges: syncEdges, recalculate: { layout: true } });
    }
  }, [syncNodes, setNodes, diagramType, syncEdges, applyCanvasChange]);

  useEffect(() => {
    // 需要布局时由 applyCanvasChange 统一设置 edges，避免覆盖布局结果
    if (isGraphCanvasState(syncCanvasRef.current) && syncCanvasRef.current.needsLayout === true) return;
    setEdges(syncEdges);
  }, [syncEdges, setEdges]);

  // 当从其他图类型切换回 flowchart 时，触发一次自动布局
  // 否则节点可能仍沿用其他类型的坐标，导致全部挤在一起
  const prevDiagramTypeRef = useRef(diagramType);
  useEffect(() => {
    if (prevDiagramTypeRef.current !== diagramType && diagramType === 'flowchart') {
      const mappedNodes = syncNodes.map(mapNodeTypeForFlowchart);
      applyCanvasChange({ nodes: mappedNodes, edges: syncEdges, recalculate: { layout: true } });
    }
    prevDiagramTypeRef.current = diagramType;
  }, [diagramType, syncNodes, syncEdges, applyCanvasChange]);

  const handleNodesChange = useCallback(
    (changes: NodeChange<MermaidNode>[]) => {
      onNodesChange(changes);
      // 注意：所有用户触发的结构/位置变更统一通过 applyCanvasChange 处理并通知外部
      // handleNodesChange 只负责 React Flow 内部状态同步，不再直接触发 onCanvasEdit
    },
    [onNodesChange]
  );

  /** 拖动开始：标记 isDragging，后续 mermaidCode useMemo 跳过序列化 */
  const handleNodeDragStart = useCallback(() => {
    isDraggingRef.current = true;
  }, []);

  /** 拖拽结束后重算子图尺寸和位置，并恢复 mermaidCode 序列化 */
  const handleNodeDragStop = useCallback(
    (_event: MouseEvent | TouchEvent, node: Node) => {
      isDraggingRef.current = false;
      const draggedNode = node as MermaidNode;
      if (!draggedNode.parentId) {
        // 非子节点拖拽：强制 mermaidCode 重算（拖动期间跳过了序列化）
        setNodes((nds) => [...nds]);
        return;
      }
      applyCanvasChange({ nodes: nodesRef.current, recalculate: { subgraph: true, edges: true } });
    },
    [applyCanvasChange, setNodes]
  );

  const handleEdgesChange = useCallback(
    (changes: EdgeChange<MermaidEdge>[]) => {
      onEdgesChange(changes);
      // 注意：所有用户触发的结构/位置变更统一通过 applyCanvasChange 处理并通知外部
      // handleEdgesChange 只负责 React Flow 内部状态同步，不再直接触发 onCanvasEdit
    },
    [onEdgesChange]
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      // v4 修复#7：architecture 模式下创建 archEdge 数据，确保新边可序列化
      if (diagramType === 'architecture') {
        const handleIdToDir = (handleId: string | null | undefined): 'L' | 'R' | 'T' | 'B' => {
          switch (handleId) {
            case 'left': return 'L';
            case 'right': return 'R';
            case 'top': return 'T';
            case 'bottom': return 'B';
            default: return 'L';
          }
        };
        const archEdge: ArchitectureEdgeInfo = {
          lhsId: connection.source,
          lhsDir: handleIdToDir(connection.sourceHandle),
          lhsInto: false,
          rhsId: connection.target,
          rhsDir: handleIdToDir(connection.targetHandle),
          rhsInto: true, // 默认有箭头
        };
        const newEdge: MermaidEdge = {
          ...connection,
          id: `edge_${Date.now()}`,
          type: connectionMode === 'nearest' ? 'floating' : 'smoothstep',
          data: { edgeStyle: 'arrow', archEdge },
        };
        setEdges((eds) => addEdge(newEdge, eds));
        setTimeout(() => {
          onCanvasEdit(getCanvasSnapshot());
        }, 0);
        return;
      }
      const newEdge: MermaidEdge = {
        ...connection,
        id: `edge_${Date.now()}`,
        type: connectionMode === 'nearest' ? 'floating' : 'smoothstep',
        data: { edgeStyle: 'arrow' },
      };
      const newEdges = addEdge(newEdge, edgesRef.current);
      applyCanvasChange({ nodes: nodesRef.current, edges: newEdges, recalculate: { edges: true } });
    },
    [connectionMode, diagramType, applyCanvasChange, onCanvasEdit, getCanvasSnapshot]
  );

  // ============================================================
  // architecture 节点添加回调（v4 新增）
  // 注意：必须在 addNodeFromLibrary/onDrop 之前定义，因为它们被引用
  // ============================================================

  /** v4：architecture 添加 group（可选父 group ID 实现嵌套） */
  const handleAddGroup = useCallback((parentId?: string) => {
    const groupId = `group_${Date.now()}`;
    const newNode: MermaidNode = {
      id: groupId,
      type: 'arch-group',
      position: { x: Math.random() * 200 + 100, y: Math.random() * 200 + 100 },
      data: {
        label: '新分组',
        shape: 'arch-group',
      },
      ...(parentId ? { parentId, extent: 'parent' as const } : {}),
    };
    // v4 根因修复：group 属性全部通过 nodes[] 表达
    //   - title → node.data.label（已在 newNode.data 中设置）
    //   - in（父 group）→ node.parentId（已在 newNode 中设置）
    //   - metadata.groups 仅保留 id 和可选 icon（作为 group 索引）
    setMetadata((prev) => {
      const newGroup: ArchitectureGroupInfo = { id: groupId };
      const newGroups = [...(prev?.groups ?? []), newGroup];
      return { ...prev, groups: newGroups };
    });
    setNodes((nds) => {
      const newNodes = [...nds, newNode];
      setTimeout(() => {
        onCanvasEdit(getCanvasSnapshot());
      }, 0);
      return newNodes;
    });
    setArchSelectedId({ type: 'group', id: groupId });
  }, [setNodes, setMetadata, onCanvasEdit, getCanvasSnapshot]);

  /** v4：architecture 添加 service（可选所属 group ID） */
  const handleAddService = useCallback((groupId?: string) => {
    const newNode: MermaidNode = {
      id: generateNodeId(),
      type: 'arch-service',
      position: { x: Math.random() * 200 + 100, y: Math.random() * 200 + 100 },
      data: {
        label: '新服务',
        shape: 'arch-service',
        archIcon: 'server',
      },
      ...(groupId ? { parentId: groupId, extent: 'parent' as const } : {}),
    };
    setNodes((nds) => {
      const newNodes = [...nds, newNode];
      setTimeout(() => {
        onCanvasEdit(getCanvasSnapshot());
      }, 0);
      return newNodes;
    });
    setArchSelectedId({ type: 'node', id: newNode.id });
  }, [setNodes, onCanvasEdit, getCanvasSnapshot]);

  /** v4：architecture 添加 junction（可选所属 group ID） */
  const handleAddJunction = useCallback((groupId?: string) => {
    const newNode: MermaidNode = {
      id: generateNodeId(),
      type: 'arch-junction',
      position: { x: Math.random() * 200 + 100, y: Math.random() * 200 + 100 },
      data: {
        label: '连接点',
        shape: 'arch-junction',
        archIsJunction: true,
      },
      ...(groupId ? { parentId: groupId, extent: 'parent' as const } : {}),
    };
    setNodes((nds) => {
      const newNodes = [...nds, newNode];
      setTimeout(() => {
        onCanvasEdit(getCanvasSnapshot());
      }, 0);
      return newNodes;
    });
    setArchSelectedId({ type: 'node', id: newNode.id });
  }, [setNodes, onCanvasEdit, getCanvasSnapshot]);

  const addNodeFromLibrary = useCallback(
    (shape: MermaidShapeType) => {
      // mindmap: 画布为空时创建 root 节点，画布非空时通过树形面板添加子节点
      if (diagramType === 'mindmap') {
        if (nodesRef.current.length > 0) {
          setCodeError('mindmap 已有根节点，请通过树形面板添加子节点');
          return;
        }
        const newNode: MermaidNode = {
          id: generateNodeId(),
          type: 'mindmap-default',
          position: { x: 100, y: 200 },
          data: {
            label: '根节点',
            shape: 'mindmap-default',
            mindmapType: 'default',
            isRoot: true,
          },
        };
        setNodes((nds) => {
          const newNodes = [...nds, newNode];
          setTimeout(() => {
            // mindmap 的 edges 从 parentId 派生，不存储在 CanvasState.edges 中
            onCanvasEdit({
              nodes: newNodes,
              edges: [],
              direction: directionRef.current,
            });
          }, 0);
          return newNodes;
        });
        setCodeError(null);
        return;
      }

      // v4 修复#8：architecture 模式下根据 shape 创建对应类型节点
      if (diagramType === 'architecture') {
        if (shape === 'arch-group') {
          handleAddGroup();
        } else if (shape === 'arch-junction') {
          handleAddJunction();
        } else {
          // arch-service 或其他 shape 统一作为 service
          handleAddService();
        }
        return;
      }

      // 计算 viewport 中心对应的 flow 坐标
      const viewportCenter = getViewportCenterFlowPosition(reactFlow);
      const position = centerNodeAt(shape, DEFAULT_NODE_LABEL, viewportCenter);

      const newNode: MermaidNode = {
        id: generateNodeId(),
        type: shape,
        position,
        data: {
          label: DEFAULT_NODE_LABEL,
          shape,
        },
      };
      applyCanvasChange({ nodes: [...nodesRef.current, newNode], recalculate: { subgraph: true, edges: true } });
    },
    [diagramType, reactFlow, applyCanvasChange, handleAddGroup, handleAddService, handleAddJunction]
  );

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      const shape = event.dataTransfer.getData('application/mermaid-shape') as MermaidShapeType;
      if (!shape) return;

      // v4 修复#8：architecture 模式下委托给专用处理函数
      // 注意：architecture 节点位置由布局算法决定，不使用拖放位置
      if (diagramType === 'architecture') {
        if (shape === 'arch-group') {
          handleAddGroup();
        } else if (shape === 'arch-junction') {
          handleAddJunction();
        } else {
          handleAddService();
        }
        return;
      }

      const flowPosition = reactFlow.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });
      const position = centerNodeAt(shape, DEFAULT_NODE_LABEL, flowPosition);

      const newNode: MermaidNode = {
        id: generateNodeId(),
        type: shape,
        position,
        data: { label: DEFAULT_NODE_LABEL, shape },
      };
      applyCanvasChange({ nodes: [...nodesRef.current, newNode], recalculate: { subgraph: true, edges: true } });
    },
    [reactFlow, diagramType, applyCanvasChange, handleAddGroup, handleAddService, handleAddJunction]
  );

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  const onCanvasDoubleClick = useCallback(
    (event: React.MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target.classList.contains('react-flow__pane')) return;

      // mindmap: 画布为空时创建 root 节点，画布非空时通过树形面板添加子节点
      if (diagramType === 'mindmap') {
        if (nodesRef.current.length > 0) {
          setCodeError('mindmap 已有根节点，请通过树形面板添加子节点');
          return;
        }
        const position = reactFlow.screenToFlowPosition({
          x: event.clientX,
          y: event.clientY,
        });
        const newNode: MermaidNode = {
          id: generateNodeId(),
          type: 'mindmap-default',
          position,
          data: {
            label: '根节点',
            shape: 'mindmap-default',
            mindmapType: 'default',
            isRoot: true,
          },
        };
        setNodes((nds) => {
          const newNodes = [...nds, newNode];
          setTimeout(() => {
            // mindmap 的 edges 从 parentId 派生，不存储在 CanvasState.edges 中
            onCanvasEdit({
              nodes: newNodes,
              edges: [],
              direction: directionRef.current,
            });
          }, 0);
          return newNodes;
        });
        setCodeError(null);
        return;
      }

      // v4 修复#8：architecture 模式下不通过双击创建节点
      // architecture 节点类型有特殊语义（service/junction/group），需通过节点库或树形面板创建
      if (diagramType === 'architecture') {
        setCodeError('architecture 请通过左侧节点库或树形面板添加节点');
        return;
      }

      const flowPosition = reactFlow.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });
      const position = centerNodeAt('rect', DEFAULT_NODE_LABEL, flowPosition);
      const newNode: MermaidNode = {
        id: generateNodeId(),
        type: 'rect',
        position,
        data: { label: DEFAULT_NODE_LABEL, shape: 'rect' },
      };
      applyCanvasChange({ nodes: [...nodesRef.current, newNode], recalculate: { subgraph: true, edges: true } });
    },
    [reactFlow, diagramType, applyCanvasChange]
  );

  const onNodeDoubleClick = useCallback((_: React.MouseEvent, node: Node) => {
    setEditingNodeId(node.id);
    setEditingEdgeId(null);
  }, []);

  const onEdgeDoubleClick = useCallback((_: React.MouseEvent, edge: Edge) => {
    setEditingEdgeId(edge.id);
    setEditingNodeId(null);
  }, []);

  const confirmNodeEdit = useCallback((nodeId: string, newLabel: string) => {
    const newNodes = nodesRef.current.map((n) =>
      n.id === nodeId ? { ...n, data: { ...n.data, label: newLabel } } : n
    );
    setEditingNodeId(null);
    applyCanvasChange({ nodes: newNodes, recalculate: { subgraph: true } });
  }, [applyCanvasChange]);

  const confirmEdgeEdit = useCallback((edgeId: string, newLabel: string) => {
    const newEdges = edgesRef.current.map((e) =>
      e.id === edgeId ? { ...e, data: { ...e.data, label: newLabel || undefined } } : e
    );
    setEditingEdgeId(null);
    applyCanvasChange({ nodes: nodesRef.current, edges: newEdges });
  }, [applyCanvasChange]);

  const handleCodeChange = useCallback((code: string) => {
    // M0: 统一使用 parseMermaid（自动检测图类型，支持空代码）
    const result = parseMermaid(code);
    if (!result.success) {
      setCodeError(result.errors.map((e) => e.message).join('; '));
      return;
    }

    const newCanvas = result.canvas;

    // 图类型变更：交给 onCanvasUpdate 处理（切换画布）
    if (newCanvas.diagramType !== diagramType) {
      if (onCanvasUpdate) {
        onCanvasUpdate(newCanvas);
        setCodeError(null);
      } else {
        setCodeError(`图表类型变更需要 onCanvasUpdate 回调`);
      }
      return;
    }

    // 同类型更新：应用解析结果到当前画布
    if (isGraphCanvasState(newCanvas)) {
      const { nodes, edges, direction, metadata: newMetadata } = newCanvas;
      const safeDirection = direction ?? 'TD';

      // Bug7: 保留原始代码用于增量序列化（保留注释、空行、缩进、顺序）
      rawCodeRef.current = newCanvas.rawCode;
      // 重置 previousCanvas，使下次 mermaidCode useMemo 跳过增量序列化（解析后画布已与代码一致）
      previousCanvasRef.current = undefined;

      // flowchart 需要映射 subgraph 节点类型
      const mappedNodes = diagramType === 'flowchart'
        ? nodes.map(mapNodeTypeForFlowchart)
        : nodes;

      // 统一走画布渲染管线：structural 变更会调用 layoutFn 并触发 onCanvasEdit
      setLocalDirection(safeDirection);
      directionRef.current = safeDirection;
      if (newMetadata) {
        setMetadata(newMetadata);
      }
      setCodeError(null);

      applyCanvasChange({ nodes: mappedNodes, edges, recalculate: { layout: true } });
    } else {
      setCodeError('内部错误：类型守卫不匹配');
    }
  }, [parseMermaid, setLocalDirection, setMetadata, setCodeError, diagramType, onCanvasUpdate, applyCanvasChange]);

  const onSelectionChange = useCallback(({ nodes: selNodes, edges: selEdges }: { nodes: Node[]; edges: Edge[] }) => {
    setSelectedNodeId(selNodes.length === 1 ? selNodes[0].id : null);
    setSelectedEdgeId(selEdges.length === 1 ? selEdges[0].id : null);

    // v4：architecture 使用联合类型选中状态
    if (diagramType === 'architecture') {
      if (selNodes.length === 1) {
        const selectedNode = selNodes[0];
        // 检测是否为 group 节点（arch-group 类型或 shape === 'arch-group'）
        const isGroup = selectedNode.type === 'arch-group'
          || (selectedNode.data as Record<string, unknown>).shape === 'arch-group';
        if (isGroup) {
          setArchSelectedId({ type: 'group', id: selectedNode.id });
        } else {
          setArchSelectedId({ type: 'node', id: selectedNode.id });
        }
      } else if (selEdges.length === 1) {
        setArchSelectedId({ type: 'edge', id: selEdges[0].id });
      } else {
        setArchSelectedId(null);
      }
    }
  }, [diagramType]);

  const onMove = useCallback(
    (_event: unknown, viewport: { x: number; y: number; zoom: number }) => {
      if (isApplyingRemoteViewport.current) return;
      onViewportChange({ x: viewport.x, y: viewport.y, zoom: viewport.zoom });
    },
    [onViewportChange]
  );

  const handleUpdateNode = useCallback((id: string, data: Partial<MermaidNode['data']>) => {
    const newNodes = nodesRef.current.map((n) => {
      if (n.id !== id) return n;
      const newData = { ...n.data, ...data };
      const newType = data.shape ?? n.type;
      return { ...n, type: newType, data: newData };
    });
    applyCanvasChange({ nodes: newNodes, recalculate: { subgraph: true } });
  }, [applyCanvasChange]);

  const handleUpdateEdge = useCallback((id: string, data: Partial<MermaidEdge['data']>) => {
    const newEdges = edgesRef.current.map((e) =>
      e.id === id ? { ...e, data: { ...e.data, ...data } } : e
    );
    applyCanvasChange({ nodes: nodesRef.current, edges: newEdges });
  }, [applyCanvasChange]);

  // ============================================================
  // mindmap 树形操作（M6 新增）
  // ============================================================

  /** 添加子节点：在选中节点下创建新子节点 */
  const handleAddChild = useCallback((parentId: string) => {
    const parentNode = nodesRef.current.find((n) => n.id === parentId);
    const parentX = parentNode?.position.x ?? 0;
    const parentY = parentNode?.position.y ?? 0;
    const newNode: MermaidNode = {
      id: generateNodeId(),
      type: 'mindmap-default',
      position: { x: parentX + 200, y: parentY + (Math.random() * 100 - 50) },
      data: {
        label: '新节点',
        shape: 'mindmap-default',
        mindmapType: 'default',
      },
      parentId,
      extent: 'parent',
    };
    setNodes((nds) => {
      const newNodes = [...nds, newNode];
      setTimeout(() => {
        // mindmap 的 edges 从 parentId 派生，不存储在 CanvasState.edges 中
        onCanvasEdit({
          nodes: newNodes,
          edges: [],
          direction: directionRef.current,
        });
      }, 0);
      return newNodes;
    });
    setSelectedNodeId(newNode.id);
  }, [setNodes, onCanvasEdit]);

  /** 添加兄弟节点：在选中节点的父节点下创建新子节点 */
  const handleAddSibling = useCallback((nodeId: string) => {
    const currentNode = nodesRef.current.find((n) => n.id === nodeId);
    if (!currentNode) return;
    const parentId = currentNode.parentId;
    if (!parentId) {
      // 根节点没有兄弟节点（mindmap 只能有一个根）
      return;
    }
    const newNode: MermaidNode = {
      id: generateNodeId(),
      type: 'mindmap-default',
      position: {
        x: currentNode.position.x + 50,
        y: currentNode.position.y + 80,
      },
      data: {
        label: '新节点',
        shape: 'mindmap-default',
        mindmapType: 'default',
      },
      parentId,
      extent: 'parent',
    };
    setNodes((nds) => {
      const newNodes = [...nds, newNode];
      setTimeout(() => {
        // mindmap 的 edges 从 parentId 派生，不存储在 CanvasState.edges 中
        onCanvasEdit({
          nodes: newNodes,
          edges: [],
          direction: directionRef.current,
        });
      }, 0);
      return newNodes;
    });
    setSelectedNodeId(newNode.id);
  }, [setNodes, onCanvasEdit]);

  /** 删除 mindmap 节点：递归删除选中节点及其所有子节点 */
  const handleDeleteMindmapNode = useCallback((nodeId: string) => {
    // 构建 parentId → children[] 的映射
    const childrenMap = new Map<string, MermaidNode[]>();
    for (const node of nodesRef.current) {
      const pid = node.parentId ?? '';
      if (pid) {
        const children = childrenMap.get(pid);
        if (children) {
          children.push(node);
        } else {
          childrenMap.set(pid, [node]);
        }
      }
    }
    // 递归收集要删除的节点 ID
    const idsToDelete = collectDescendantIds(nodeId, childrenMap);
    const idSet = new Set(idsToDelete);
    setNodes((nds) => {
      const newNodes = nds.filter((n) => !idSet.has(n.id));
      setTimeout(() => {
        // mindmap 的 edges 从 parentId 派生，不存储在 CanvasState.edges 中
        onCanvasEdit({
          nodes: newNodes,
          edges: [],
          direction: directionRef.current,
        });
      }, 0);
      return newNodes;
    });
    setSelectedNodeId(null);
  }, [setNodes, onCanvasEdit]);

  /** 选中 mindmap 节点 */
  const handleSelectMindmapNode = useCallback((nodeId: string) => {
    setSelectedNodeId(nodeId);
    // 同步 React Flow 选中状态
    setNodes((nds) => nds.map((n) => ({ ...n, selected: n.id === nodeId })));
  }, [setNodes]);

  // ============================================================
  // architecture 操作（M7 新增）
  // ============================================================

  /** architecture: 完整节点更新（含 parentId 等） */
  const handleUpdateNodeFull = useCallback((id: string, updates: Partial<MermaidNode>) => {
    setNodes((nds) => nds.map((n) => (n.id === id ? { ...n, ...updates } : n)));
    setTimeout(() => {
      onCanvasEdit(getCanvasSnapshot());
    }, 0);
  }, [setNodes, onCanvasEdit, getCanvasSnapshot]);

  /** architecture: 完整边更新（含 sourceHandle 等） */
  const handleUpdateEdgeFull = useCallback((id: string, updates: Partial<MermaidEdge>) => {
    setEdges((eds) => eds.map((e) => (e.id === id ? { ...e, ...updates } : e)));
    setTimeout(() => {
      onCanvasEdit(getCanvasSnapshot());
    }, 0);
  }, [setEdges, onCanvasEdit, getCanvasSnapshot]);

  /** architecture: 删除节点（v4：统一回调，支持 options.recursive）
   * v4 决策 11：废弃 handleDeleteNode/handleDeleteGroup/handleRemoveGroupMember，统一到此回调
   * v4 决策 7：group 删除支持两种模式
   *   - recursive=true：递归删除子节点
   *   - recursive=false（默认）：删除 group，子节点 parentId 清除（提升为顶层）
   * group 删除时由 GraphCanvas 弹出确认对话框让用户选择
   *
   * v4 根因修复：合并为单次 onCanvasEdit 调用，避免 stale refs 竞态
   */
  const handleDeleteNodeRecursive = useCallback((id: string, options?: { recursive?: boolean }) => {
    const targetNode = nodesRef.current.find((n) => n.id === id);
    if (!targetNode) return;

    const isGroup = targetNode.type === 'arch-group'
      || (targetNode.data as Record<string, unknown>).shape === 'arch-group';

    // group 删除：检查是否需要弹出确认对话框
    if (isGroup && options === undefined) {
      // 检查是否有子节点
      const hasChildren = nodesRef.current.some((n) => n.parentId === id);
      if (hasChildren) {
        // 弹出确认对话框（由 UI 渲染）
        const groupName = (targetNode.data as Record<string, unknown>).label as string ?? targetNode.id;
        setDeleteGroupConfirm({ groupId: id, groupName });
        return;
      }
      // 无子节点，直接删除
    }

    const recursive = options?.recursive ?? false;

    // 收集要删除的节点 ID
    const idsToDelete = new Set<string>([id]);
    if (recursive) {
      // 递归收集所有后代
      const childrenMap = new Map<string, MermaidNode[]>();
      for (const node of nodesRef.current) {
        const pid = node.parentId ?? '';
        if (pid) {
          const children = childrenMap.get(pid);
          if (children) {
            children.push(node);
          } else {
            childrenMap.set(pid, [node]);
          }
        }
      }
      const descendantIds = collectDescendantIds(id, childrenMap);
      for (const descId of descendantIds) {
        idsToDelete.add(descId);
      }
    }

    // v4 根因修复：同步计算所有新状态，避免多次 onCanvasEdit 竞态
    let newNodes = nodesRef.current.filter((n) => !idsToDelete.has(n.id));
    // 非 recursive 模式：清除子节点的 parentId（提升为顶层）
    if (!recursive) {
      newNodes = newNodes.map((n) => {
        if (n.parentId === id) {
          const { parentId: _p, extent: _e, ...rest } = n;
          void _p;
          void _e;
          return rest;
        }
        return n;
      });
    }
    const newEdges = edgesRef.current.filter(
      (e) => !idsToDelete.has(e.source) && !idsToDelete.has(e.target)
    );
    let newMetadata = metadataRef.current;
    if (isGroup && newMetadata?.groups) {
      newMetadata = { ...newMetadata, groups: newMetadata.groups.filter((g) => g.id !== id) };
    }

    // 一次性更新所有状态
    setNodes(newNodes);
    setEdges(newEdges);
    if (isGroup) {
      setMetadata(newMetadata);
    }
    setArchSelectedId(null);
    setDeleteGroupConfirm(null);

    // 单次 onCanvasEdit 调用，使用计算后的新状态
    setTimeout(() => {
      const snapshot: CanvasSnapshot = {
        nodes: newNodes,
        edges: newEdges,
        direction: directionRef.current,
        ...(newMetadata ? { metadata: newMetadata } : {}),
      };
      onCanvasEdit(snapshot);
    }, 0);
  }, [setNodes, setEdges, setMetadata, onCanvasEdit]);

  /** architecture: 删除边 */
  const handleDeleteEdge = useCallback((id: string) => {
    setEdges((eds) => {
      const newEdges = eds.filter((e) => e.id !== id);
      setTimeout(() => {
        onCanvasEdit(getCanvasSnapshot());
      }, 0);
      return newEdges;
    });
    setSelectedEdgeId(null);
    setArchSelectedId(null);
  }, [setEdges, onCanvasEdit, getCanvasSnapshot]);

  /** v4：architecture 移动节点到其他 group（含循环引用检测）
   * v4 决策 11：替代 handleRemoveGroupMember
   * targetGroupId 为 null 表示移出 group（提升为顶层）
   */
  const handleMoveToGroup = useCallback((nodeId: string, targetGroupId: string | null) => {
    // v4：循环引用检测
    if (detectCycle(nodesRef.current, nodeId, targetGroupId)) {
      setCodeError('无法移动节点到后代 group：会形成循环引用');
      return;
    }

    setNodes((nds) => {
      const newNodes = nds.map((n) => {
        if (n.id !== nodeId) return n;
        if (targetGroupId === null) {
          // 移出 group：清除 parentId 和 extent
          const { parentId: _p, extent: _e, ...rest } = n;
          void _p;
          void _e;
          return rest;
        }
        // 移入 group：设置 parentId 和 extent
        return { ...n, parentId: targetGroupId, extent: 'parent' as const };
      });
      setTimeout(() => {
        onCanvasEdit(getCanvasSnapshot());
      }, 0);
      // Bug10: parentId 变更后必须保证父节点排在子节点之前
      return sortNodesByParentOrder(newNodes);
    });
    setCodeError(null);
  }, [setNodes, onCanvasEdit, getCanvasSnapshot]);

  // ============================================================
  // architecture 树形编辑回调（v3 新增，v4 修订）
  // 注意：handleAddGroup/handleAddService/handleAddJunction 已移至 addNodeFromLibrary 之前
  // ============================================================

  // ============================================================
  // architecture layout hints 回调（v4 新增）
  // ============================================================

  /** v4：添加 layout hint */
  const handleAddLayoutHint = useCallback((direction: 'row' | 'column', members: string[]) => {
    // v4 修复：同步计算 newMetadata，避免 metadataRef.current 时序问题
    const prev = metadataRef.current;
    const newHint: ArchitectureLayoutHint = { direction, members };
    const newHints = [...(prev?.layoutHints ?? []), newHint];
    const newMetadata = { ...prev, layoutHints: newHints };
    setMetadata(newMetadata);
    setTimeout(() => {
      const snapshot: CanvasSnapshot = {
        nodes: nodesRef.current,
        edges: edgesRef.current,
        direction: directionRef.current,
        metadata: newMetadata,
      };
      onCanvasEdit(snapshot);
    }, 0);
  }, [setMetadata, onCanvasEdit]);

  /** v4：更新 layout hint */
  const handleUpdateLayoutHint = useCallback((index: number, updates: Partial<ArchitectureLayoutHint>) => {
    // v4 修复：同步计算 newMetadata，避免 metadataRef.current 时序问题
    const prev = metadataRef.current;
    if (!prev?.layoutHints) return;
    const newHints = prev.layoutHints.map((h, i) => (i === index ? { ...h, ...updates } : h));
    const newMetadata = { ...prev, layoutHints: newHints };
    setMetadata(newMetadata);
    setTimeout(() => {
      const snapshot: CanvasSnapshot = {
        nodes: nodesRef.current,
        edges: edgesRef.current,
        direction: directionRef.current,
        metadata: newMetadata,
      };
      onCanvasEdit(snapshot);
    }, 0);
  }, [setMetadata, onCanvasEdit]);

  /** v4：删除 layout hint */
  const handleDeleteLayoutHint = useCallback((index: number) => {
    // v4 修复：同步计算 newMetadata，避免 metadataRef.current 时序问题
    const prev = metadataRef.current;
    if (!prev?.layoutHints) return;
    const newHints = prev.layoutHints.filter((_, i) => i !== index);
    const newMetadata = { ...prev, layoutHints: newHints };
    setMetadata(newMetadata);
    setTimeout(() => {
      const snapshot: CanvasSnapshot = {
        nodes: nodesRef.current,
        edges: edgesRef.current,
        direction: directionRef.current,
        metadata: newMetadata,
      };
      onCanvasEdit(snapshot);
    }, 0);
  }, [setMetadata, onCanvasEdit]);

  /** v4：切换成员是否在 layout hint 中 */
  const handleToggleLayoutMember = useCallback((hintIndex: number, nodeId: string) => {
    // v4 修复：同步计算 newMetadata，避免 metadataRef.current 时序问题
    const prev = metadataRef.current;
    if (!prev?.layoutHints) return;
    const newHints = prev.layoutHints.map((h, i) => {
      if (i !== hintIndex) return h;
      const isMember = h.members.includes(nodeId);
      return {
        ...h,
        members: isMember
          ? h.members.filter((id) => id !== nodeId)
          : [...h.members, nodeId],
      };
    });
    const newMetadata = { ...prev, layoutHints: newHints };
    setMetadata(newMetadata);
    setTimeout(() => {
      const snapshot: CanvasSnapshot = {
        nodes: nodesRef.current,
        edges: edgesRef.current,
        direction: directionRef.current,
        metadata: newMetadata,
      };
      onCanvasEdit(snapshot);
    }, 0);
  }, [setMetadata, onCanvasEdit]);

  /** v4：architecture 树形面板选中节点 */
  const handleSelectArchNode = useCallback((nodeId: string) => {
    setArchSelectedId({ type: 'node', id: nodeId });
    setNodes((nds) => nds.map((n) => ({ ...n, selected: n.id === nodeId })));
  }, [setNodes]);

  /** v4：architecture 树形面板选中 group */
  const handleSelectArchGroup = useCallback((groupId: string) => {
    setArchSelectedId({ type: 'group', id: groupId });
    setNodes((nds) => nds.map((n) => ({ ...n, selected: n.id === groupId })));
  }, [setNodes]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const target = e.target as HTMLElement;
        if (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA') {
          return;
        }
        const selectedNodes = nodesRef.current.filter((n) => n.selected);
        const selectedEdges = edgesRef.current.filter((e) => e.selected);
        if (selectedNodes.length > 0 || selectedEdges.length > 0) {
          e.preventDefault();
          // v4 修复#6：architecture 模式下，group 节点删除走 handleDeleteNodeRecursive
          if (diagramType === 'architecture' && selectedNodes.length === 1) {
            const node = selectedNodes[0];
            const isGroup = node.type === 'arch-group'
              || (node.data as Record<string, unknown>).shape === 'arch-group';
            if (isGroup) {
              // group 删除走 v4 逻辑（会弹出确认对话框）
              handleDeleteNodeRecursive(node.id);
              return;
            }
            // 非 group 节点也走 handleDeleteNodeRecursive（统一删除逻辑）
            handleDeleteNodeRecursive(node.id);
            return;
          }
          // 其他情况使用 reactFlow.deleteElements
          // 删除前捕获被删 subgraph 的绝对位置，用于子节点坐标转换
          const deletedSubgraphAbsPos = new Map<string, { x: number; y: number }>();
          for (const node of selectedNodes) {
            if (isSubgraphNode(node)) {
              deletedSubgraphAbsPos.set(node.id, getSubgraphAbsolutePosition(node, nodesRef.current));
            }
          }
          const deletedNodeIds = new Set(selectedNodes.map((n) => n.id));
          reactFlow.deleteElements({
            nodes: selectedNodes.map((n) => ({ id: n.id })),
            edges: selectedEdges.map((e) => ({ id: e.id })),
          });
          setTimeout(() => {
            // Bug9: 显式过滤与被删节点关联的边，避免 reactFlow 遗漏导致悬挂边
            const nextEdges = edgesRef.current.filter(
              (e) => !deletedNodeIds.has(e.source) && !deletedNodeIds.has(e.target),
            );
            // 清理孤儿 parentId：将被删 subgraph 的子节点提升为顶层，并做坐标转换
            const nextNodes = nodesRef.current.map((n) => {
              if (!n.parentId || !deletedNodeIds.has(n.parentId)) return n;
              const subgraphAbsPos = deletedSubgraphAbsPos.get(n.parentId);
              const { parentId: _p, extent: _e, ...rest } = n;
              void _p;
              void _e;
              return {
                ...rest,
                position: subgraphAbsPos
                  ? {
                    x: n.position.x + subgraphAbsPos.x,
                    y: n.position.y + subgraphAbsPos.y - SUBGRAPH_TITLE_HEIGHT,
                  }
                  : n.position,
              };
            });
            applyCanvasChange({ nodes: nextNodes, edges: nextEdges, recalculate: { subgraph: true, edges: true } });
          }, 0);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [reactFlow, onCanvasEdit, getCanvasSnapshot, diagramType, handleDeleteNodeRecursive, applyCanvasChange]);

  // ============================================================
  // M1: flowchart 右键菜单 + subgraph 创建/管理
  // ============================================================

  /** 右键节点 — 显示上下文菜单 */
  const handleNodeContextMenu = useCallback((event: React.MouseEvent, node: Node) => {
    if (diagramType !== 'flowchart') return;
    event.preventDefault();
    // 获取当前选中的节点 ID 列表
    const selectedIds = nodesRef.current
      .filter((n) => n.selected)
      .map((n) => n.id);
    const nodeIds = selectedIds.length > 0 ? selectedIds : [node.id];
    setContextMenu({ x: event.clientX, y: event.clientY, nodeIds, targetNodeId: node.id });
  }, [diagramType]);

  /** 右键画布空白 — 显示上下文菜单（无选中节点） */
  const handlePaneContextMenu = useCallback((event: React.MouseEvent | MouseEvent) => {
    if (diagramType !== 'flowchart') return;
    event.preventDefault();
    setContextMenu({ x: event.clientX, y: event.clientY, nodeIds: [], targetNodeId: undefined });
  }, [diagramType]);

  /** 创建空 subgraph */
  const handleCreateSubgraph = useCallback(() => {
    const subgraphId = `subgraph_${Date.now()}`;
    const newNode: MermaidNode = {
      id: subgraphId,
      type: 'subgraph',
      position: { x: Math.random() * 200 + 100, y: Math.random() * 200 + 100 },
      data: {
        label: '新子图',
        shape: 'rect',
        isSubgraph: true,
        subgraphNodes: [],
      },
    };
    applyCanvasChange({ nodes: [...nodesRef.current, newNode], recalculate: { subgraph: true } });
    setSelectedNodeId(subgraphId);
  }, [applyCanvasChange]);

  /** 创建 subgraph 包含选中节点 */
  const handleCreateSubgraphWithSelected = useCallback(() => {
    if (!contextMenu || contextMenu.nodeIds.length === 0) return;
    const subgraphId = `subgraph_${Date.now()}`;
    const selectedNodeIds = contextMenu.nodeIds;

    // 计算选中节点的边界框，定位 subgraph
    const selectedNodes = nodesRef.current.filter((n) => selectedNodeIds.includes(n.id));
    if (selectedNodes.length === 0) return;

    const minX = Math.min(...selectedNodes.map((n) => n.position.x));
    const minY = Math.min(...selectedNodes.map((n) => n.position.y));

    // Bug4 修复：subgraph 的绝对位置（考虑子节点位置的包围盒）
    const subgraphAbsPos = { x: minX - 20, y: minY - 40 };

    const newNode: MermaidNode = {
      id: subgraphId,
      type: 'subgraph',
      position: subgraphAbsPos,
      data: {
        label: '新子图',
        shape: 'rect',
        isSubgraph: true,
        subgraphNodes: selectedNodeIds,
      },
    };

    // 将选中节点的绝对坐标转换为相对于 subgraph 的坐标
    // dagre 约定子节点 Y 坐标包含 SUBGRAPH_TITLE_HEIGHT 偏移
    const newNodes = nodesRef.current.map((n) => {
      if (!selectedNodeIds.includes(n.id)) return n;
      let absX = n.position.x;
      let absY = n.position.y;
      let currentParentId = n.parentId;
      const visited = new Set<string>();
      while (currentParentId && !visited.has(currentParentId)) {
        visited.add(currentParentId);
        const parent = nodesRef.current.find((p) => p.id === currentParentId);
        if (!parent) break;
        absX += parent.position.x;
        absY += parent.position.y;
        currentParentId = parent.parentId;
      }
      return {
        ...n,
        parentId: subgraphId,
        position: {
          x: absX - subgraphAbsPos.x,
          y: absY - subgraphAbsPos.y + SUBGRAPH_TITLE_HEIGHT,
        },
      };
    });
    newNodes.push(newNode);

    applyCanvasChange({ nodes: newNodes, recalculate: { subgraph: true, edges: true } });
    setSelectedNodeId(subgraphId);
  }, [contextMenu, applyCanvasChange]);

  /** 右键菜单切换形状 */
  const handleSwitchShapeFromMenu = useCallback((shape: MermaidShapeType) => {
    if (!contextMenu || contextMenu.nodeIds.length === 0) return;
    const ids = contextMenu.nodeIds;
    const newNodes = nodesRef.current.map((n) =>
      ids.includes(n.id)
        ? { ...n, data: { ...n.data, shape } }
        : n,
    );
    applyCanvasChange({ nodes: newNodes, recalculate: { subgraph: true } });
  }, [contextMenu, applyCanvasChange]);





  /** 移动节点到 subgraph（subgraphId 为 null 表示移出到顶层）
   *
   * 坐标转换说明：
   * - React Flow Parent Node 机制下，子节点 position 是相对于父节点的坐标
   * - 移入子图：绝对坐标 → 相对坐标（减去目标 subgraph 的绝对坐标）
   * - 移出子图：相对坐标 → 绝对坐标（累加所有祖先 subgraph 的 position）
   * - 不设置 extent:'parent'，允许子节点自由移动（用户要求去除移动限制）
   *
   * 嵌套子图处理：
   * - 移出多层嵌套子图时，需要累加所有祖先的 position 才能得到绝对坐标
   * - 移入嵌套子图时，需要计算目标 subgraph 的绝对坐标（累加其所有祖先）
   */
  const handleMoveToSubgraph = useCallback((nodeId: string, subgraphId: string | null) => {
    // 计算节点的绝对坐标（累加所有祖先 subgraph 的 position）
    const getAbsolutePosition = (node: MermaidNode): { x: number; y: number } => {
      let x = node.position.x;
      let y = node.position.y;
      let currentParentId = node.parentId;
      const visited = new Set<string>();
      while (currentParentId && !visited.has(currentParentId)) {
        visited.add(currentParentId);
        const parent = nodesRef.current.find((p) => p.id === currentParentId);
        if (!parent) break;
        x += parent.position.x;
        y += parent.position.y;
        currentParentId = parent.parentId;
      }
      return { x, y };
    };

    const moved = nodesRef.current.map((n) => {
      if (n.id !== nodeId) return n;
      if (subgraphId === null) {
        // 移出子图：相对坐标 → 绝对坐标
        const { parentId, extent, ...rest } = n;
        const absolutePos = getAbsolutePosition(n);
        return {
          ...rest,
          position: {
            x: absolutePos.x,
            y: absolutePos.y,
          },
        };
      }
      // 移入子图：绝对坐标 → 相对坐标
      const subgraph = nodesRef.current.find((p) => p.id === subgraphId);
      if (!subgraph) return n;  // 目标 subgraph 不存在，保持原状态
      const nodeAbsPos = getAbsolutePosition(n);
      const subgraphAbsPos = getAbsolutePosition(subgraph);
      return {
        ...n,
        parentId: subgraphId,
        position: {
          x: nodeAbsPos.x - subgraphAbsPos.x,
          y: nodeAbsPos.y - subgraphAbsPos.y + SUBGRAPH_TITLE_HEIGHT,
        },
      };
    });

    applyCanvasChange({ nodes: moved, recalculate: { subgraph: true, edges: true } });
  }, [applyCanvasChange]);

  /** 删除 subgraph 节点（子节点移出到顶层） */
  const handleDeleteSubgraph = useCallback((id: string) => {
    // Bug4 修复：先获取被删除 subgraph 的绝对位置，用于子节点坐标转换
    const subgraph = nodesRef.current.find((n) => n.id === id);
    const subgraphAbsPos = subgraph ? (() => {
      let x = subgraph.position.x;
      let y = subgraph.position.y;
      let currentParentId = subgraph.parentId;
      const visited = new Set<string>();
      while (currentParentId && !visited.has(currentParentId)) {
        visited.add(currentParentId);
        const parent = nodesRef.current.find((p) => p.id === currentParentId);
        if (!parent) break;
        x += parent.position.x;
        y += parent.position.y;
        currentParentId = parent.parentId;
      }
      return { x, y };
    })() : { x: 0, y: 0 };

    const filtered = nodesRef.current
      .filter((n) => n.id !== id)
      .map((n) => {
        if (n.parentId === id) {
          // Bug4 修复：相对坐标 → 绝对坐标
          const { parentId, extent, ...rest } = n;
          return {
            ...rest,
            position: {
              x: n.position.x + subgraphAbsPos.x,
              y: n.position.y + subgraphAbsPos.y - SUBGRAPH_TITLE_HEIGHT,
            },
          };
        }
        return n;
      });

    // Bug9: 删除与子图关联的边
    const nextEdges = edgesRef.current.filter(
      (e) => e.source !== id && e.target !== id,
    );
    applyCanvasChange({ nodes: filtered, edges: nextEdges, recalculate: { subgraph: true, edges: true } });
    setSelectedNodeId(null);
  }, [applyCanvasChange]);

  /** 右键菜单删除选中节点（子图节点会被过滤，避免子图被 reactFlow 直接删除导致子节点孤立） */
  const handleDeleteNodeFromMenu = useCallback(() => {
    if (!contextMenu || contextMenu.nodeIds.length === 0) return;
    const idsToDelete = contextMenu.nodeIds.filter((id) => {
      const node = nodesRef.current.find((n) => n.id === id);
      return (node?.data as Record<string, unknown>)?.isSubgraph !== true;
    });
    if (idsToDelete.length === 0) return;
    const deletedNodeIds = new Set(idsToDelete);
    reactFlow.deleteElements({
      nodes: idsToDelete.map((id) => ({ id })),
    });
    setTimeout(() => {
      // Bug9: 显式过滤与被删节点关联的边，避免 reactFlow 遗漏导致悬挂边
      const nextEdges = edgesRef.current.filter(
        (e) => !deletedNodeIds.has(e.source) && !deletedNodeIds.has(e.target),
      );
      applyCanvasChange({ nodes: nodesRef.current, edges: nextEdges, recalculate: { subgraph: true, edges: true } });
    }, 0);
  }, [contextMenu, reactFlow, applyCanvasChange]);

  /** 右键菜单删除子图 */
  const handleDeleteSubgraphFromMenu = useCallback(() => {
    if (!contextMenu?.targetNodeId) return;
    handleDeleteSubgraph(contextMenu.targetNodeId);
  }, [contextMenu, handleDeleteSubgraph]);

  const editingNode = editingNodeId ? nodes.find((n) => n.id === editingNodeId) : null;
  const editingEdge = editingEdgeId ? edges.find((e) => e.id === editingEdgeId) : null;
  const selectedNode = selectedNodeId ? nodes.find((n) => n.id === selectedNodeId) ?? null : null;
  const selectedEdge = selectedEdgeId ? edges.find((e) => e.id === selectedEdgeId) ?? null : null;

  /**
   * 序列化画布为 Mermaid 代码
   *
   * Bug7: 优先使用增量序列化保留用户原始代码格式（注释、空行、缩进、顺序）
   * Bug8: 方向变更时通过增量序列化更新 `flowchart XXX` 行的方向标志
   *
   * 序列化策略:
   * 1. 增量序列化（属性级变更）：基于 rawCode 定位行替换，保留原始格式
   * 2. 全量序列化（结构级变更/首次序列化）：从画布状态全量生成代码
   *
   * rawCode 来源:
   * - handleCodeChange 解析后存储解析器输出的 rawCode
   * - 全量序列化后存储全量序列化结果
   */
  const mermaidCode = useMemo(() => {
    // 拖动期间跳过序列化，返回缓存值（保持相同引用，避免 CodeEditor 不必要重渲染）
    if (isDraggingRef.current) {
      return mermaidCodeCache.current;
    }

    const canvas: GraphCanvasState = {
      diagramType,
      nodes,
      edges,
      direction: localDirection,
      ...(metadata ? { metadata } : {}),
    };

    // Bug7: 尝试增量序列化（保留原始代码格式）
    // 注意：applyIncrementalChanges 是 flowchart 专用增量序列化器
    // 非 flowchart 图类型（class/er/state 等）跳过增量，使用全量序列化
    if (rawCodeRef.current && previousCanvasRef.current && diagramType === 'flowchart') {
      const incrementalResult = applyIncrementalChanges(
        rawCodeRef.current,
        canvas,
        previousCanvasRef.current,
      );
      if (incrementalResult !== null) {
        // 增量序列化成功，更新 rawCode 为最新代码（保持行号映射一致性）
        rawCodeRef.current = incrementalResult;
        previousCanvasRef.current = canvas;
        mermaidCodeCache.current = incrementalResult;
        return incrementalResult;
      }
    }

    // Bug7: handleCodeChange 刚执行 — rawCode 已与画布一致，直接返回保留格式
    // 此时 previousCanvas 为 undefined（handleCodeChange 重置），设置后下次可走增量路径
    // 仅对 flowchart 类型生效（其他类型无增量序列化器，走全量）
    if (rawCodeRef.current && !previousCanvasRef.current && diagramType === 'flowchart') {
      previousCanvasRef.current = canvas;
      mermaidCodeCache.current = rawCodeRef.current;
      return rawCodeRef.current;
    }

    // 全量序列化（结构级变更或首次序列化）
    const result = serializeMermaid(canvas);
    rawCodeRef.current = result.mermaid;
    previousCanvasRef.current = canvas;
    mermaidCodeCache.current = result.mermaid;
    return result.mermaid;
  }, [diagramType, nodes, edges, localDirection, metadata]);

  return (
    <div className="app-container">
      <Toolbar
        diagramType={diagramType}
        direction={localDirection}
        mermaidCode={mermaidCode}
        connectionMode={connectionMode}
        onConnectionModeChange={handleConnectionModeChange}
        onDiagramTypeChange={onDiagramTypeChange}
        darkMode={props.darkMode}
        onDarkModeToggle={props.onDarkModeToggle}
        onDirectionChange={(dir) => {
          setLocalDirection(dir);
          directionRef.current = dir;
          onDirectionChange(dir);
          applyCanvasChange({ nodes: nodesRef.current, edges: edgesRef.current, recalculate: { layout: true } });
          setTimeout(() => {
            nodesRef.current.forEach((node) => updateNodeInternals(node.id));
          }, 0);
        }}
      />

      <div className="main-content">
        <div
          className={`left-panel ${leftCollapsed ? 'collapsed' : ''}`}
          style={{ position: 'relative', width: leftCollapsed ? 0 : leftWidth, transition: resizing ? 'none' : 'width var(--transition-normal)' }}
        >
          {/* 拖拽调整宽度手柄 */}
          {!leftCollapsed && (
            <div
              className={`panel-resize-handle panel-resize-handle-left ${resizing === 'left' ? 'active' : ''}`}
              onMouseDown={handleResizeStart('left')}
            />
          )}
          {/* 折叠按钮 */}
          <button
            className={`panel-collapse-btn panel-collapse-btn-left`}
            onClick={() => setLeftCollapsed(!leftCollapsed)}
            title={leftCollapsed ? '展开面板' : '折叠面板'}
            style={{ position: 'absolute', top: '50%', transform: 'translateY(-50%)', right: leftCollapsed ? -16 : -16 }}
          >
            {leftCollapsed ? '›' : '‹'}
          </button>
          <NodeLibrary diagramType={diagramType} onAddNode={addNodeFromLibrary} />
          {diagramType === 'mindmap' && (
            <MindmapTreePanel
              nodes={nodes}
              selectedNodeId={selectedNodeId}
              onAddChild={handleAddChild}
              onAddSibling={handleAddSibling}
              onDeleteNode={handleDeleteMindmapNode}
              onSelectNode={handleSelectMindmapNode}
            />
          )}
          {diagramType === 'architecture' && (
            <>
              <ArchitectureTreePanel
                nodes={nodes}
                groups={metadata?.groups ?? []}
                selectedId={archSelectedId?.type === 'edge' ? null : archSelectedId}
                onAddGroup={handleAddGroup}
                onAddService={handleAddService}
                onAddJunction={handleAddJunction}
                onDeleteNode={handleDeleteNodeRecursive}
                onMoveToGroup={handleMoveToGroup}
                onSelectNode={handleSelectArchNode}
                onSelectGroup={handleSelectArchGroup}
              />
              <ArchitectureLayoutPanel
                nodes={nodes}
                layoutHints={metadata?.layoutHints ?? []}
                onAddLayoutHint={handleAddLayoutHint}
                onUpdateLayoutHint={handleUpdateLayoutHint}
                onDeleteLayoutHint={handleDeleteLayoutHint}
                onToggleLayoutMember={handleToggleLayoutMember}
              />
            </>
          )}
        </div>

        <div className="canvas-container" onDoubleClick={onCanvasDoubleClick}>
          <svg width="0" height="0" style={{ position: 'absolute' }}>
            <defs>
              {/* flowchart 边 marker（M1 新增，16 种边样式） */}
              <FlowchartEdgeMarkers color="#333333" />

              {/* 旧 marker（其他图表类型使用，将在 M2-M5 替换） */}
              <marker
                id="mermaid-arrow-marker"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#333" />
              </marker>
              <marker
                id="mermaid-circle-marker"
                viewBox="0 0 10 10"
                refX="5"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto"
              >
                <circle cx="5" cy="5" r="4" stroke="#333" strokeWidth="1.5" fill="none" />
              </marker>
              <marker
                id="mermaid-cross-marker"
                viewBox="0 0 10 10"
                refX="5"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto"
              >
                <path d="M 0 0 L 10 10 M 10 0 L 0 10" stroke="#333" strokeWidth="2" fill="none" />
              </marker>
              {/* class 关系专用 marker */}
              <marker
                id="mermaid-hollow-triangle-marker"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="8"
                markerHeight="8"
                orient="auto"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#fff" stroke="#333" strokeWidth="1" />
              </marker>
              <marker
                id="mermaid-filled-diamond-marker"
                viewBox="0 0 10 10"
                refX="0"
                refY="5"
                markerWidth="8"
                markerHeight="8"
                orient="auto"
              >
                <path d="M 0 5 L 5 0 L 10 5 L 5 10 z" fill="#333" />
              </marker>
              <marker
                id="mermaid-hollow-diamond-marker"
                viewBox="0 0 10 10"
                refX="0"
                refY="5"
                markerWidth="8"
                markerHeight="8"
                orient="auto"
              >
                <path d="M 0 5 L 5 0 L 10 5 L 5 10 z" fill="#fff" stroke="#333" strokeWidth="1" />
              </marker>
            </defs>
          </svg>
          <DirectionContext.Provider value={localDirection}>
            <ConnectionModeContext.Provider value={connectionMode}>
              <ReactFlow
                nodes={nodes}
                edges={edges}
                onNodesChange={handleNodesChange}
                onEdgesChange={handleEdgesChange}
                onConnect={onConnect}
                onNodeDoubleClick={onNodeDoubleClick}
                onEdgeDoubleClick={onEdgeDoubleClick}
                onSelectionChange={onSelectionChange}
                onMove={onMove}
                onDrop={onDrop}
                onDragOver={onDragOver}
                onNodeContextMenu={handleNodeContextMenu}
                onPaneContextMenu={handlePaneContextMenu}
                onNodeDragStart={handleNodeDragStart}
                onNodeDragStop={handleNodeDragStop}
                nodeTypes={nodeTypes}
                edgeTypes={edgeTypes}
                deleteKeyCode={null}
                zoomOnDoubleClick={false}
                fitView
                defaultEdgeOptions={{
                  type: connectionMode === 'nearest' ? 'floating' : 'smoothstep',
                }}
              >
                <Background />
                <Controls />
                <MiniMap />
              </ReactFlow>
            </ConnectionModeContext.Provider>
          </DirectionContext.Provider>

          {contextMenu && (() => {
            const targetNode = contextMenu.targetNodeId
              ? nodesRef.current.find((n) => n.id === contextMenu.targetNodeId)
              : undefined;
            const isTargetSubgraph = targetNode
              ? (targetNode.data as Record<string, unknown>).isSubgraph === true
              : false;
            return (
              <ContextMenu
                position={{ x: contextMenu.x, y: contextMenu.y }}
                selectedNodeIds={contextMenu.nodeIds}
                onCreateSubgraph={handleCreateSubgraph}
                onCreateSubgraphWithSelected={handleCreateSubgraphWithSelected}
                onSwitchShape={handleSwitchShapeFromMenu}
                onDeleteNode={isTargetSubgraph ? undefined : handleDeleteNodeFromMenu}
                onDeleteSubgraph={isTargetSubgraph ? handleDeleteSubgraphFromMenu : undefined}
                onClose={() => setContextMenu(null)}
              />
            );
          })()}

          {editingNode && (
            <div
              className="inline-editor-overlay"
              style={{ position: 'absolute', top: 50, left: '50%', transform: 'translateX(-50%)', zIndex: 1000 }}
            >
              <InlineEditor
                value={editingNode.data.label}
                onConfirm={(value) => confirmNodeEdit(editingNode.id, value)}
                onCancel={() => setEditingNodeId(null)}
              />
            </div>
          )}

          {editingEdge && (
            <div
              className="inline-editor-overlay"
              style={{ position: 'absolute', top: 50, left: '50%', transform: 'translateX(-50%)', zIndex: 1000 }}
            >
              <InlineEditor
                value={editingEdge.data.label ?? ''}
                onConfirm={(value) => confirmEdgeEdit(editingEdge.id, value)}
                onCancel={() => setEditingEdgeId(null)}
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

        <div
          className={`right-panel ${rightCollapsed ? 'collapsed' : ''}`}
          style={{ position: 'relative', width: rightCollapsed ? 0 : rightWidth, transition: resizing ? 'none' : 'width var(--transition-normal)' }}
        >
          {/* 拖拽调整宽度手柄 */}
          {!rightCollapsed && (
            <div
              className={`panel-resize-handle panel-resize-handle-right ${resizing === 'right' ? 'active' : ''}`}
              onMouseDown={handleResizeStart('right')}
            />
          )}
          {/* 折叠按钮 */}
          <button
            className="panel-collapse-btn panel-collapse-btn-right"
            onClick={() => setRightCollapsed(!rightCollapsed)}
            title={rightCollapsed ? '展开面板' : '折叠面板'}
            style={{ position: 'absolute', top: '50%', transform: 'translateY(-50%)', left: -16 }}
          >
            {rightCollapsed ? '‹' : '›'}
          </button>
          <CodeEditor
            code={mermaidCode}
            onCodeChange={handleCodeChange}
            error={codeError}
            diagramType={diagramType}
          />
          <PropertyPanel
            diagramType={diagramType}
            selectedNode={selectedNode}
            selectedEdge={selectedEdge}
            onUpdateNode={handleUpdateNode}
            onUpdateEdge={handleUpdateEdge}
            nodes={nodes}
            groups={metadata?.groups}
            selectedId={archSelectedId}
            onUpdateNodeFull={handleUpdateNodeFull}
            onUpdateEdgeFull={handleUpdateEdgeFull}
            onDeleteNode={handleDeleteNodeRecursive}
            onDeleteEdge={handleDeleteEdge}
            onMoveToGroup={handleMoveToGroup}
            onMoveToSubgraph={handleMoveToSubgraph}
            onDeleteSubgraph={handleDeleteSubgraph}
          />
        </div>

        {deleteGroupConfirm && (
          <div
            className="tab-modal-overlay"
            onClick={() => setDeleteGroupConfirm(null)}
          >
            <div className="tab-modal">
              <h3 className="type-switch-title">
                删除分组「{deleteGroupConfirm.groupName}」
              </h3>
              <p className="type-switch-message">
                该分组下有子节点，请选择删除方式：
              </p>
              <ul style={{ margin: '0 0 16px 0', fontSize: 13, color: '#555', paddingLeft: 20 }}>
                <li>递归删除：删除分组及其所有子节点</li>
                <li>保留子节点：仅删除分组，子节点提升为顶层</li>
              </ul>
              <div className="tab-modal-actions">
                <button
                  type="button"
                  className="tab-modal-btn tab-modal-cancel"
                  onClick={() => setDeleteGroupConfirm(null)}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="tab-modal-btn tab-modal-confirm"
                  onClick={() => handleDeleteNodeRecursive(deleteGroupConfirm.groupId, { recursive: false })}
                >
                  保留子节点
                </button>
                <button
                  type="button"
                  className="tab-modal-btn tab-modal-confirm"
                  onClick={() => handleDeleteNodeRecursive(deleteGroupConfirm.groupId, { recursive: true })}
                >
                  递归删除
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * GraphCanvas 组件 — 包裹 ReactFlowProvider
 * 图结构类型专用画布，根据 diagramType 选择节点/边组件和布局算法
 */
export function GraphCanvas(props: GraphCanvasProps) {
  return (
    <ReactFlowProvider>
      <GraphCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
