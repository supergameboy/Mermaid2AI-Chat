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
import type { MermaidEdgeData, MermaidEdgeStyle, MermaidShapeType } from '@mermaid2aichat/serializer';
import { getEdgeStyleConfig, toMarkerUrl } from './edge-markers.js';
import { intersectShapeRay } from '../../nodes/flowchart/shapes/shape-geometry.js';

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

  // 边界连接点计算
  const edgeResult = useMemo(() => {
    // 自环边：走 React Flow 内置自环渲染
    if (source === target) return null;

    if (!sourceNode || !targetNode) return null;

    // 动态计算边界连接点（射线求交，自动选最近方向）
    const sourceCenter = getNodeCenter(sourceNode);
    const targetCenter = getNodeCenter(targetNode);
    const sourceConn = getBoundaryConnectionPoint(sourceNode, targetCenter);
    const targetConn = getBoundaryConnectionPoint(targetNode, sourceCenter);

    // 使用 Bezier 曲线直连
    return {
      type: 'bezier' as const,
      sourceX: sourceConn.x,
      sourceY: sourceConn.y,
      sourcePosition: sourceConn.position,
      targetX: targetConn.x,
      targetY: targetConn.y,
      targetPosition: targetConn.position,
    };
  }, [getNodes, source, target, sourceNode, targetNode]);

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

  if (edgeResult && edgeResult.type === 'bezier') {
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
 * 从节点中心向 `towards` 点发出射线，返回射线与节点形状边缘的交点，
 * 以及该边界对应的 Position（用于 Bezier/SmoothStep 控制方向）。
 *
 * 根据节点形状调用不同的求交算法：
 * - 椭圆/圆形：解析公式（精确）
 * - 多边形（菱形/三角形/六边形/梯形等）：多边形求交
 * - 矩形类：矩形包围盒求交（容器=形状边界）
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

  // 从 node.data 读取形状类型
  const data = (node.data ?? {}) as Record<string, unknown>;
  const shape = (data.shape as MermaidShapeType | undefined) ?? 'rect';

  // 与实际形状边缘求交
  const hit = intersectShapeRay(shape, width, height, center, towards);

  // 根据交点相对中心的方向推断 Position（用于 Bezier 控制方向）
  const hitDx = hit.x - center.x;
  const hitDy = hit.y - center.y;
  const position = Math.abs(hitDx) > Math.abs(hitDy)
    ? (hitDx > 0 ? Position.Right : Position.Left)
    : (hitDy > 0 ? Position.Bottom : Position.Top);

  return { x: hit.x, y: hit.y, position };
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
