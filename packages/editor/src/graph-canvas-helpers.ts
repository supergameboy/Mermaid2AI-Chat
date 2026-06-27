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
 * - readField：安全读取扩展字段
 * - centerNodeAt：计算节点左上角位置
 * - getViewportCenterFlowPosition：viewport 中心 flow 坐标
 */
import type {
  MermaidNode,
  MermaidShapeType,
} from '@mermaid2aichat/serializer';
import { computeNodeSize } from './nodes/flowchart/shapes/node-size.js';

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
  return node.type === 'subgraph' || readField<boolean>(node.data, 'isSubgraph') === true;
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
 */
export function mapNodeTypeForFlowchart(node: MermaidNode): MermaidNode {
  const isSubgraph = readField<boolean>(node.data, 'isSubgraph');
  if (isSubgraph) {
    return { ...node, type: 'subgraph' };
  }
  // 普通节点：type 设为 'default'，由 FlowchartNodeComponent 根据 data.shape 分发
  const shape = readField<MermaidShapeType>(node.data, 'shape') ?? 'rect';
  const label = readField<string>(node.data, 'label') ?? '';
  const { width, height } = computeNodeSize(shape, label);
  return { ...node, type: 'default', width, height };
}

/** 安全读取 MermaidNodeData 的扩展字段 */
export function readField<T>(data: MermaidNode['data'], key: string): T | undefined {
  const value = (data as Record<string, unknown>)[key];
  if (value === undefined || value === null) {
    return undefined;
  }
  return value as T;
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
