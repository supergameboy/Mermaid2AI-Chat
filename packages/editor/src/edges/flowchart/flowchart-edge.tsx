/**
 * flowchart 边组件 — A* 正交栅格路由 + 贝塞尔回退
 *
 * 单一职责：
 *   1. 自环边 → React Flow 内置自环渲染
 *   2. 非自环边 → A* 栅格路径规划绕开中间节点
 *   3. A* 失败 → 回退 Bezier/SmoothStep/Straight 直连
 *
 * 数据流:
 *   allNodes（useReactFlow）→ 收集障碍物包围盒（排除端点）
 *     → routeEdge(sourcePoint, targetPoint, obstacles)
 *     → 成功: 正交路由 SVG path + label point
 *     → 失败: getCurvePath(interpolate) 贝塞尔回退
 */
import { memo, useMemo } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  getSmoothStepPath,
  getStraightPath,
  Position,
  useInternalNode,
  useReactFlow,
  type EdgeProps,
  type InternalNode,
} from '@xyflow/react';
import type { MermaidEdgeData, MermaidEdgeStyle } from '@mermaid2aichat/serializer';
import { getEdgeStyleConfig, toMarkerUrl } from './edge-markers.js';
import { routeEdge } from '../routing/index.js';
import { useIsDragging } from '../drag-context.js';

// ============================================================
// 类型
// ============================================================

/** 曲线类型联合（对齐官方 13 种） */
export type EdgeCurveType =
  | 'basis'
  | 'cardinal'
  | 'step'
  | 'stepAfter'
  | 'stepBefore'
  | 'monotoneX'
  | 'monotoneY'
  | 'natural'
  | 'linear'
  | 'bumpX'
  | 'bumpY'
  | 'catmullRom'
  | 'rounded';

// ============================================================
// 常量
// ============================================================

const DEFAULT_STROKE_COLOR = '#333333';
const SELECTED_STROKE_COLOR = '#1890ff';
const DEFAULT_FONT_SIZE = 12;

// ============================================================
// 曲线类型 → React Flow path 生成函数映射（回退用）
// ============================================================

function getCurvePath(
  curveType: string | undefined,
  params: {
    sourceX: number;
    sourceY: number;
    sourcePosition: Parameters<typeof getBezierPath>[0]['sourcePosition'];
    targetX: number;
    targetY: number;
    targetPosition: Parameters<typeof getBezierPath>[0]['targetPosition'];
  },
): [path: string, labelX: number, labelY: number, offsetX: number, offsetY: number] {
  switch (curveType) {
    case 'step':
    case 'stepAfter':
    case 'stepBefore':
    case 'rounded':
      return getSmoothStepPath(params);
    case 'linear':
      return getStraightPath(params);
    case 'basis':
    case 'cardinal':
    case 'monotoneX':
    case 'monotoneY':
    case 'natural':
    case 'bumpX':
    case 'bumpY':
    case 'catmullRom':
    default:
      return getBezierPath(params);
  }
}

// ============================================================
// 边组件
// ============================================================

export const FlowchartEdgeComponent = memo(function FlowchartEdgeComponent({
  id,
  source,
  target,
  sourceX,
  sourceY,
  sourcePosition,
  targetX,
  targetY,
  targetPosition,
  data,
  selected,
}: EdgeProps) {
  const edgeData = data as MermaidEdgeData | undefined;
  const edgeStyle: MermaidEdgeStyle = edgeData?.edgeStyle ?? 'arrow';
  const config = getEdgeStyleConfig(edgeStyle);

  const { getNodes } = useReactFlow();
  const sourceNode = useInternalNode(source);
  const targetNode = useInternalNode(target);
  const isDragging = useIsDragging();

  // 边界连接点计算 + A* 路由
  const edgeResult = useMemo(() => {
    // 自环边：走 React Flow 内置自环渲染，跳过 A*
    if (source === target) return null;

    // 拖动期间跳过 A* 路由：使用 React Flow 默认坐标走 Bezier 回退
    // 拖动结束后 isDragging 变 false 自动触发 A* 重算
    if (isDragging) return null;

    if (!sourceNode || !targetNode) return null;

    // 动态计算边界连接点（射线求交，自动选最近方向）
    const sourceCenter = getNodeCenter(sourceNode);
    const targetCenter = getNodeCenter(targetNode);
    const sourceConn = getBoundaryConnectionPoint(sourceNode, targetCenter);
    const targetConn = getBoundaryConnectionPoint(targetNode, sourceCenter);

    // 收集障碍物节点包围盒（排除 source/target）
    const allNodes = getNodes();
    const obstacles = allNodes
      .filter((n) => n.id !== source && n.id !== target)
      .map((n) => ({
        x: n.position.x,
        y: n.position.y,
        width: n.measured?.width ?? n.width ?? 0,
        height: n.measured?.height ?? n.height ?? 0,
      }));

    // A* 路径规划
    const route = routeEdge(
      { x: sourceConn.x, y: sourceConn.y },
      { x: targetConn.x, y: targetConn.y },
      obstacles,
    );

    if (route) {
      // A* 成功：使用正交路由路径
      return {
        type: 'routed' as const,
        path: route.svgPath,
        labelX: route.labelX,
        labelY: route.labelY,
      };
    }

    // A* 失败：回退 Bezier
    return {
      type: 'bezier' as const,
      sourceX: sourceConn.x,
      sourceY: sourceConn.y,
      sourcePosition: sourceConn.position,
      targetX: targetConn.x,
      targetY: targetConn.y,
      targetPosition: targetConn.position,
    };
  }, [getNodes, source, target, sourceNode, targetNode, isDragging]);

  // 不可见线 — 仅布局占位，不渲染视觉元素
  if (config.stroke === 'invisible') {
    return null;
  }

  // 线型样式
  const linkStyles = readField<string[]>(edgeData, 'styles');
  const parsedLinkStyle = parseLinkStyle(linkStyles);
  const strokeColor = selected
    ? SELECTED_STROKE_COLOR
    : (parsedLinkStyle.stroke ?? DEFAULT_STROKE_COLOR);
  const interpolate = readField<string>(edgeData, 'interpolate');
  const animate = readField<boolean>(edgeData, 'animate');

  const style: React.CSSProperties = {
    stroke: strokeColor,
    strokeWidth: parsedLinkStyle.strokeWidth ?? config.strokeWidth,
  };

  if (parsedLinkStyle.strokeDasharray || config.strokeDasharray) {
    style.strokeDasharray = parsedLinkStyle.strokeDasharray || config.strokeDasharray;
  }

  if (animate) {
    style.animation = 'dashdraw 0.5s linear infinite';
    if (!style.strokeDasharray) {
      style.strokeDasharray = '5,5';
    }
  }

  // 端点 marker
  const markerEnd = toMarkerUrl(config.markerEnd);
  const markerStart = toMarkerUrl(config.markerStart);

  // 路径生成
  let edgePath: string;
  let labelX = 0;
  let labelY = 0;

  if (edgeResult && edgeResult.type === 'routed') {
    edgePath = edgeResult.path;
    labelX = edgeResult.labelX;
    labelY = edgeResult.labelY;
  } else if (edgeResult && edgeResult.type === 'bezier') {
    [edgePath, labelX, labelY] = getCurvePath(interpolate, {
      sourceX: edgeResult.sourceX,
      sourceY: edgeResult.sourceY,
      sourcePosition: edgeResult.sourcePosition,
      targetX: edgeResult.targetX,
      targetY: edgeResult.targetY,
      targetPosition: edgeResult.targetPosition,
    });
  } else {
    // 自环边或节点未挂载：使用 React Flow 默认坐标
    [edgePath, labelX, labelY] = getCurvePath(interpolate, {
      sourceX,
      sourceY,
      sourcePosition: sourcePosition as Position,
      targetX,
      targetY,
      targetPosition: targetPosition as Position,
    });
  }

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        style={style}
        markerEnd={markerEnd}
        markerStart={markerStart}
      />
      {edgeData?.label && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              background: '#fff',
              padding: '2px 8px',
              borderRadius: '4px',
              fontSize: `${DEFAULT_FONT_SIZE}px`,
              border: `1px solid ${selected ? SELECTED_STROKE_COLOR : '#d9d9d9'}`,
              pointerEvents: 'all',
            }}
            className="edge-label"
          >
            {edgeData.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
});

// ============================================================
// 边类型注册
// ============================================================

export const flowchartEdgeTypes = {
  default: FlowchartEdgeComponent,
  smoothstep: FlowchartEdgeComponent,
};

// ============================================================
// 辅助函数
// ============================================================

/** 计算节点几何中心（绝对坐标） */
function getNodeCenter(node: InternalNode): { x: number; y: number } {
  const nodeX = node.internals.positionAbsolute.x;
  const nodeY = node.internals.positionAbsolute.y;
  const width = node.measured.width ?? 0;
  const height = node.measured.height ?? 0;
  return { x: nodeX + width / 2, y: nodeY + height / 2 };
}

/**
 * 计算节点边界上、沿指定方向的连接点
 *
 * 从节点中心向 `towards` 点发出射线，返回射线与节点包围盒的交点，
 * 以及该边界对应的 Position（用于 Bezier/SmoothStep 控制方向）。
 */
function getBoundaryConnectionPoint(
  node: InternalNode,
  towards: { x: number; y: number },
): { x: number; y: number; position: Position } {
  const center = getNodeCenter(node);
  const nodeX = node.internals.positionAbsolute.x;
  const nodeY = node.internals.positionAbsolute.y;
  const width = node.measured.width ?? 0;
  const height = node.measured.height ?? 0;

  const dx = towards.x - center.x;
  const dy = towards.y - center.y;

  if (dx === 0 && dy === 0) {
    return { x: center.x, y: nodeY + height, position: Position.Bottom };
  }

  const halfWidth = width / 2;
  const halfHeight = height / 2;
  const tx = dx > 0 ? halfWidth / dx : dx < 0 ? -halfWidth / dx : Infinity;
  const ty = dy > 0 ? halfHeight / dy : dy < 0 ? -halfHeight / dy : Infinity;
  const t = Math.min(tx, ty);

  const position = t === tx
    ? (dx > 0 ? Position.Right : Position.Left)
    : (dy > 0 ? Position.Bottom : Position.Top);

  return { x: center.x + dx * t, y: center.y + dy * t, position };
}

/** 安全读取扩展字段 */
function readField<T>(data: Record<string, unknown> | undefined, key: string): T | undefined {
  if (!data) return undefined;
  const value = data[key];
  if (value === undefined || value === null) return undefined;
  return value as T;
}

/** 解析 linkStyle 字符串数组，提取 stroke / stroke-width / stroke-dasharray */
function parseLinkStyle(styles: string[] | undefined): {
  stroke?: string;
  strokeWidth?: number;
  strokeDasharray?: string;
} {
  if (!styles || styles.length === 0) return {};
  const result: { stroke?: string; strokeWidth?: number; strokeDasharray?: string } = {};
  for (const s of styles) {
    const colonIndex = s.indexOf(':');
    if (colonIndex === -1) continue;
    const key = s.substring(0, colonIndex).trim();
    const value = s.substring(colonIndex + 1).trim();
    switch (key) {
      case 'stroke':
        result.stroke = value;
        break;
      case 'stroke-width':
      case 'strokeWidth': {
        const num = Number(value);
        if (Number.isFinite(num)) {
          result.strokeWidth = num;
        } else {
          const loose = Number(value.replace(/[^0-9.]/g, ''));
          if (Number.isFinite(loose)) {
            result.strokeWidth = loose;
          }
        }
        break;
      }
      case 'stroke-dasharray':
        result.strokeDasharray = value;
        break;
    }
  }
  return result;
}
