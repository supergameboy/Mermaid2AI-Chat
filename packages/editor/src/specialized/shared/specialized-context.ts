/**
 * CanvasChangeContext — 数据图表 renderer 与 SpecializedShell 之间的桥接 Context
 *
 * 单一职责：让 SpecializedShell 把 handleCanvasChange 暴露给 children renderer，
 * 避免渲染器需要直接接收 onCanvasUpdate prop 或持有 CanvasEmitter。
 *
 * 设计依据：
 *   - Stage 7 决策2：CodeConverter/CanvasEmitter 实例归属与组件一致。数据图表类型
 *     的统一壳是 SpecializedShell，因此由 SpecializedShell 持有 CanvasEmitter。
 *   - Stage 7 决策9：合并 onCanvasEdit/onCanvasUpdate 双出口为单一 onCanvasChange。
 *     数据图表 renderer 不再接收 onCanvasUpdate prop，改为通过 Context 获取 handleCanvasChange。
 *
 * 数据流:
 *   SpecializedShell 持有 CanvasEmitter
 *     → 创建 handleCanvasChange(canvas) = emitCanvasChange(canvas) + setMermaidCode(mermaid)
 *     → <CanvasChangeContext.Provider value={handleCanvasChange}>
 *       → children (PieRenderer/QuadrantRenderer/TimelineRenderer/XYChartRenderer/GanttCanvas)
 *         → useCanvasChange() 读取 handleCanvasChange
 *         → 用户编辑 → handleCanvasChange({...syncCanvas, ...}) → CanvasEmitter → onCanvasChange(payload)
 *
 * 模块边界：仅引用 @mermaid2aichat/serializer + react，不引用 DOM/MCP/WS。✅
 */

import { createContext, useContext } from 'react';
import type { CanvasState } from '@mermaid2aichat/serializer';

/**
 * 数据图表 renderer 调用的简化接口（参数是 CanvasState，非 CanvasChangePayload）。
 *
 * 与 CanvasProps.onCanvasChange 的区别：
 *   - CanvasProps.onCanvasChange: (payload: CanvasChangePayload) => void — 外部统一出口
 *   - useCanvasChange(): (canvas: CanvasState) => void — renderer 简化接口
 *
 * SpecializedShell 内部把 canvas 转换为 payload（通过 CanvasEmitter.emitCanvasChange），
 * renderer 只关心 canvas，不关心 payload/mermaid/snapshot 细节。
 */
export type HandleCanvasChange = (canvas: CanvasState) => void;

/**
 * CanvasChangeContext — 持有 handleCanvasChange。
 *
 * 默认值 null：若 renderer 在 Provider 外调用 useCanvasChange，会抛错（程序错误不可包容）。
 * 这保证 renderer 必须在 SpecializedShell 内使用。
 */
export const CanvasChangeContext = createContext<HandleCanvasChange | null>(null);

/**
 * Hook：获取 handleCanvasChange
 *
 * 必须在 <CanvasChangeContext.Provider> 内调用（即 SpecializedShell 的 children 内）。
 * 在 Provider 外调用是程序错误，直接抛异常（不返回 fallback，不掩盖缺陷）。
 */
export function useCanvasChange(): HandleCanvasChange {
  const handleCanvasChange = useContext(CanvasChangeContext);
  if (handleCanvasChange === null) {
    throw new Error(
      'useCanvasChange 必须在 CanvasChangeContext.Provider 内调用（即 SpecializedShell 的 children 内）。' +
      '若在数据图表 renderer/gantt-canvas 内使用，请确保由 SpecializedShell 包装。'
    );
  }
  return handleCanvasChange;
}
