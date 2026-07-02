/**
 * Canvas — Mermaid2AIChat 主画布组件（分发器）
 *
 * 职责：根据 diagramType 分发到对应渲染器
 * - sequenceDiagram → SequenceCanvas（专用 SVG 渲染器，时序图专用）
 * - gantt → GanttCanvas（专用画布，时间轴布局，非 React Flow）
 * - 其他图结构类型（6种）→ GraphCanvas（React Flow）
 * - 数据图表类型（4种）→ SpecializedRenderer（专用 SVG/HTML 渲染器）
 *
 * 数据流设计（单向，无循环）：
 * - 服务端同步：syncCanvas → 各渲染器内部 useEffect → 内部 state
 * - 本地操作（Stage 7 统一）：
 *   - 图结构类型（graph/sequence）：渲染器内部持有 CodeConverter + CanvasEmitter，
 *     通过 onCanvasChange(payload) 出口
 *   - 数据图表类型 + gantt：通过 SpecializedShell 包装，SpecializedShell 持有
 *     CodeConverter + CanvasEmitter，renderer 通过 useCanvasChange hook 获取回调
 *
 * Stage 7 修订（2026-06-30）：
 *   - 删除 onCanvasUpdate 字段，统一走 CanvasProps.onCanvasChange
 *   - gantt/数据图表分支统一用 SpecializedShell 包装（统一序列化出口 + 工具栏 + CodeEditor）
 */
import type { CanvasState } from '@mermaid2aichat/serializer';
import { isGraphCanvasState, isGanttCanvasState, isSequenceCanvasState } from '@mermaid2aichat/serializer';
import type { CanvasProps } from './types.js';
import { GraphCanvas } from './graph-canvas.js';
import { SequenceCanvas } from './sequence/sequence-canvas.js';
import { SequenceCanvasErrorBoundary } from './components/sequence-canvas-error-boundary.js';
import { GanttCanvas } from './gantt-canvas.js';
import { renderSpecialized, isChartCanvasState } from './specialized/index.js';
import { SpecializedShell } from './specialized/shared/specialized-shell.js';
import type { SpecializedRendererProps } from './specialized/types.js';

/** Canvas Props 扩展 — 增加 syncCanvas 用于分发 */
export interface CanvasDispatcherProps extends CanvasProps {
  /** 当前画布状态（判别联合类型，包含 diagramType） */
  syncCanvas: CanvasState;
}

/**
 * Canvas 组件 — 主分发器
 * 根据 syncCanvas.diagramType 分发到对应渲染器
 */
export function Canvas(props: CanvasDispatcherProps) {
  const { syncCanvas } = props;

  // 时序图 → SequenceCanvas（专用 SVG 渲染器，不使用 React Flow）
  // 时序图使用时间轴布局（参与者水平 + 消息垂直），与 React Flow 的自由布局不匹配
  // SequenceCanvas 内部持有 CodeConverter + CanvasEmitter（与 GraphCanvas 同模式）
  // 外层包裹 ErrorBoundary 兜底：源头拦截（validateActivationPairing）已挡住已知非法操作，
  // ErrorBoundary 主要应对未来扩展引入的未预见渲染错误，避免整个画布白屏
  //
  // 类型守卫修复（SequenceCanvasState 解耦）：
  //   原条件 `diagramType === 'sequenceDiagram' && isGraphCanvasState(syncCanvas)` 在类型层
  //   修复后 isGraphCanvasState 对 sequence 永远返回 false，导致 SequenceCanvas 永远不渲染。
  //   改用 isSequenceCanvasState 类型守卫，将 syncCanvas 收窄为 SequenceCanvasState。
  if (isSequenceCanvasState(syncCanvas)) {
    return (
      <SequenceCanvasErrorBoundary>
        <SequenceCanvas
          {...props}
          syncCanvas={syncCanvas}
        />
      </SequenceCanvasErrorBoundary>
    );
  }

  // 甘特图 → GanttCanvas（专用画布，时间轴布局，不使用 React Flow）
  // gantt 是时间线布局（任务条 + 时间轴），与 React Flow 的节点+边模型不匹配
  // Stage 7：通过 SpecializedShell 包装，统一序列化出口 + 工具栏 + CodeEditor
  if (isGanttCanvasState(syncCanvas)) {
    return (
      <SpecializedShell
        syncCanvas={syncCanvas}
        consumed={props.consumed}
        canvasSource={props.canvasSource}
        lastConsumedAt={props.lastConsumedAt}
        connectionStatus={props.connectionStatus}
        onCanvasChange={props.onCanvasChange}
        onResetConsumed={props.onResetConsumed}
        onDiagramTypeChange={props.onDiagramTypeChange}
      >
        <GanttCanvas syncCanvas={syncCanvas} />
      </SpecializedShell>
    );
  }

  // 其他图结构类型 → GraphCanvas（React Flow）
  // GraphCanvas 内部持有 CodeConverter + CanvasEmitter（Stage 7-3 已完成）
  if (isGraphCanvasState(syncCanvas)) {
    return (
      <GraphCanvas
        {...props}
        diagramType={syncCanvas.diagramType}
      />
    );
  }

  // 数据图表类型 → 专用渲染器（通过 SpecializedShell 包装）
  // 类型守卫收窄到 ChartCanvasState，确保 renderSpecialized 的穷尽检查生效
  if (!isChartCanvasState(syncCanvas)) {
    // 理论上不可达：CanvasState 仅含图结构类型和数据图表类型
    // 此处 syncCanvas 已被收窄为 never
    throw new Error('未支持的画布类型');
  }

  // 构造专用渲染器 Props（从 CanvasDispatcherProps 提取，不再包含 onCanvasUpdate）
  const specializedProps: SpecializedRendererProps = {
    syncCanvas,
    syncViewport: props.syncViewport,
    consumed: props.consumed,
    canvasSource: props.canvasSource,
    lastConsumedAt: props.lastConsumedAt,
    connectionStatus: props.connectionStatus,
    onResetConsumed: props.onResetConsumed,
    onViewportChange: props.onViewportChange,
    onDiagramTypeChange: props.onDiagramTypeChange,
  };

  return (
    <SpecializedShell
      syncCanvas={syncCanvas}
      consumed={props.consumed}
      canvasSource={props.canvasSource}
      lastConsumedAt={props.lastConsumedAt}
      connectionStatus={props.connectionStatus}
      onCanvasChange={props.onCanvasChange}
      onResetConsumed={props.onResetConsumed}
      onDiagramTypeChange={props.onDiagramTypeChange}
    >
      {renderSpecialized(syncCanvas, specializedProps)}
    </SpecializedShell>
  );
}
