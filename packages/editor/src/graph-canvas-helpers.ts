/**
 * graph-canvas 辅助纯函数 — 从 graph-canvas.tsx 提取的可复用工具
 *
 * 单一职责：提供 graph-canvas 所需的纯函数（无 React 依赖、无副作用）
 *
 * 包含：
 * - sortNodesByParentOrder：按 parentId 拓扑排序
 * - getSubgraphAbsolutePosition：计算节点绝对坐标
 * - isSubgraphNode：判断 subgraph 节点
 * - mapNodeTypeForFlowchart：subgraph 节点类型映射
 * - centerNodeAt：计算节点左上角位置
 * - getViewportCenterFlowPosition：viewport 中心 flow 坐标
 * - findStartNode：查找流程图逻辑起点节点（无入边的顶层节点）
 */
import type {
  MermaidEdge,
  MermaidNode,
  MermaidShapeType,
} from '@mermaid2aichat/serializer';
import { computeNodeSize } from './nodes/flowchart/shapes/node-size.js';
import { SUBGRAPH_DEFAULT_WIDTH, SUBGRAPH_DEFAULT_HEIGHT } from './layouts/dagre-layout.js';

/**
 * 按 parentId 拓扑排序节点数组，确保父节点排在子节点之前
 * React Flow 要求 parent nodes 必须在 children 之前处理
 */
export function sortNodesByParentOrder<T extends { id: string; parentId?: string | null }>(nodes: T[]): T[] {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const visited = new Set<string>();
  const result: T[] = [];

  function visit(node: T) {
    if (visited.has(node.id)) return;
    visited.add(node.id);
    if (node.parentId) {
      const parent = nodeMap.get(node.parentId);
      if (parent) visit(parent);
    }
    result.push(node);
  }

  for (const node of nodes) {
    visit(node);
  }
  return result;
}

/**
 * 计算 subgraph 节点的绝对坐标（累加所有祖先 subgraph 的 position）
 * 用于将子节点从 subgraph 中移出时做坐标转换
 *
 * @param node 目标节点
 * @param allNodes 画布所有节点（用于查找祖先）
 */
export function getSubgraphAbsolutePosition(
  node: MermaidNode,
  allNodes: MermaidNode[],
): { x: number; y: number } {
  let x = node.position.x;
  let y = node.position.y;
  let currentParentId = node.parentId;
  const visited = new Set<string>();
  while (currentParentId && !visited.has(currentParentId)) {
    visited.add(currentParentId);
    const parent = allNodes.find((p) => p.id === currentParentId);
    if (!parent) break;
    x += parent.position.x;
    y += parent.position.y;
    currentParentId = parent.parentId;
  }
  return { x, y };
}

/** 判断节点是否为 subgraph 类型 */
export function isSubgraphNode(node: MermaidNode): boolean {
  return node.type === 'subgraph' || node.data.isSubgraph === true;
}

/**
 * 将 CanvasState 中的 subgraph 节点映射为 React Flow 'subgraph' 类型
 * 解析器输出的 subgraph 节点 type 为 'rect'，data.isSubgraph 为 true
 * React Flow 需要单独的 'subgraph' 节点类型才能使用 SubgraphNodeComponent 渲染
 *
 * 同时对非 subgraph 节点重新计算 width/height：
 * - computeNodeSize 是 ShapeRenderer 渲染尺寸的单一数据源
 * - 服务端发来的 node.width/height 可能是旧值或布局算法的产物
 * - 若不重算，React Flow 容器尺寸（.react-flow__node inline style）与
 *   ShapeRenderer 渲染尺寸（.mermaid-shape）会不一致，导致边起终点偏离形状边缘
 *
 * subgraph 节点的 width/height 由 layout 计算，但 parseMermaid 直出的 subgraph 节点不带 width/height。
 * 当 syncCanvas.needsLayout !== true（已布局过或服务端透传未布局状态）时，syncNodes useEffect 不触发 layout，
 * 直接 setNodes 会导致 React Flow NodeWrapper 对无尺寸节点设置 visibility:hidden，
 * 内层 subgraph 的 .mermaid-subgraph div 坍缩为 0×0，背景色不可见。
 * 此处兜底 SUBGRAPH_DEFAULT_WIDTH/HEIGHT，保证节点始终可渲染，layout 触发后真实尺寸覆盖默认值。
 */
export function mapNodeTypeForFlowchart(node: MermaidNode): MermaidNode {
  if (node.data.isSubgraph) {
    return {
      ...node,
      type: 'subgraph',
      ...(node.width === undefined ? { width: SUBGRAPH_DEFAULT_WIDTH } : {}),
      ...(node.height === undefined ? { height: SUBGRAPH_DEFAULT_HEIGHT } : {}),
    };
  }
  // 普通节点：type 设为 'default'，由 FlowchartNodeComponent 根据 data.shape 分发
  // shape/label 为 optional（边规则节点不携带），用默认值 resolve（与 shape-boundary.ts / 序列化层一致）
  const { width, height } = computeNodeSize(node.data.shape ?? 'rect', node.data.label ?? node.id);
  return { ...node, type: 'default', width, height };
}

/**
 * 计算新节点左上角位置，使其中心对齐给定 flow 坐标
 */
export function centerNodeAt(
  shape: MermaidShapeType,
  label: string,
  center: { x: number; y: number },
): { x: number; y: number } {
  const { width, height } = computeNodeSize(shape, label);
  return {
    x: center.x - width / 2,
    y: center.y - height / 2,
  };
}

/**
 * 计算当前 viewport 中心对应的 flow 坐标
 */
export function getViewportCenterFlowPosition(
  reactFlow: {
    getViewport: () => { x: number; y: number; zoom: number };
    screenToFlowPosition: (pos: { x: number; y: number }) => { x: number; y: number };
  },
): { x: number; y: number } {
  const container = document.querySelector('.canvas-container') as HTMLElement | null;
  const containerW = container?.clientWidth ?? 800;
  const containerH = container?.clientHeight ?? 600;
  return reactFlow.screenToFlowPosition({
    x: containerW / 2,
    y: containerH / 2,
  });
}

/**
 * 查找流程图逻辑起点节点
 *
 * 算法：无入边的顶层节点（flowchart 起始节点）
 *   - 顶层节点 = 无 parentId 的节点
 *   - 无入边 = 不在任何 edge.target 中
 *   - 取第一个（按 nodes 数组顺序，保持解析顺序）
 *   - fallback 1：循环图（所有顶层节点都有入边）→ 任意无入边节点（含 subgraph 内部）
 *     场景：顶层是环（所有顶层节点都有入边），但某 subgraph 内部存在无入边节点，
 *     此时用该节点作为布局参考起点，避免布局器从环中任意节点起步导致顺序错乱
 *   - fallback 2：全有入边 → 第一个顶层节点
 *   - fallback 3：全嵌套（无顶层节点）→ nodes[0]
 *
 * @param nodes - 画布节点数组
 * @param edges - 画布边数组
 * @returns 逻辑起点节点，空画布返回 undefined
 */
export function findStartNode(
  nodes: MermaidNode[],
  edges: MermaidEdge[],
): MermaidNode | undefined {
  if (nodes.length === 0) return undefined;

  // 顶层节点（无 parentId）
  const topLevelNodes = nodes.filter((n) => !n.parentId);
  if (topLevelNodes.length === 0) {
    // 全嵌套 fallback：所有节点都在 subgraph 内
    return nodes[0];
  }

  // 有入边的节点 ID 集合
  const nodesWithIncoming = new Set(edges.map((e) => e.target));

  // 无入边的顶层节点（逻辑起点）
  const startNodes = topLevelNodes.filter((n) => !nodesWithIncoming.has(n.id));
  if (startNodes.length > 0) {
    return startNodes[0];
  }

  // 循环图 fallback：顶层节点全部有入边时，尝试任意无入边节点（含 subgraph 内部）
  const anyNodeWithoutIncoming = nodes.find((n) => !nodesWithIncoming.has(n.id));
  if (anyNodeWithoutIncoming !== undefined) {
    return anyNodeWithoutIncoming;
  }

  // 全有入边 fallback：第一个顶层节点
  return topLevelNodes[0];
}
