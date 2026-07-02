/**
 * SpecializedShell — 数据图表渲染器共用外壳
 *
 * 单一职责：提供工具栏 + 代码编辑器 + 消费徽章 + 连接状态 + 内容区
 * 各专用渲染器只需实现内容区，外壳由本组件统一提供
 *
 * Stage 7 修订（2026-06-30）：
 *   - 持有 CodeConverter + CanvasEmitter 实例（useRef，生命周期与组件一致）
 *   - 通过 CanvasChangeContext 把 handleCanvasChange 暴露给 children renderer
 *   - 删除 serializeMermaid/parseMermaid 直接调用，改用 CodeConverter
 *   - 删除 mermaidCode useMemo（由 emitCanvasChange 返回值更新 state）
 *   - 删除 onCanvasUpdate prop，改用 onCanvasChange(payload: CanvasChangePayload)
 *
 * 数据流：
 *   外部 onCanvasChange(payload) ← SpecializedShell.emitCanvasChange(canvas)
 *     ← handleCanvasChange(canvas) ← children renderer（通过 useCanvasChange）
 *
 * M0 增强：
 *   - CodeEditor 移到右侧面板顶部
 *   - 添加 diagramType 属性（类型检测由 CodeEditor 内部基于 localCode 完成）
 */
import type { ReactNode } from 'react';
import { useState, useCallback, useRef } from 'react';
import type {
  CanvasSource,
  CanvasState,
  DiagramType,
  FlowchartDirection,
  ParseError,
} from '@mermaid2aichat/serializer';
import { Toolbar } from '../../components/toolbar.js';
import { CodeEditor } from '../../components/code-editor.js';
import { ConsumedBadge } from '../../components/consumed-badge.js';
import { ConnectionStatus } from '../../components/connection-status.js';
import type { ConnectionMode } from '../../nodes/index.js';
import type { ConnectionStatusType } from '../../types.js';
import {
  createCodeConverter,
  createCanvasEmitter,
  type CodeConverter,
  type CanvasEmitter,
  type CanvasChangePayload,
} from '../../services/index.js';
import { CanvasChangeContext, type HandleCanvasChange } from './specialized-context.js';
import { useSyncedMermaidCode } from '../../hooks/use-synced-mermaid-code.js';

interface SpecializedShellProps {
  /** 当前画布状态 */
  syncCanvas: CanvasState;
  /** 消费状态 */
  consumed: boolean;
  /** 画布内容来源 */
  canvasSource: CanvasSource;
  /** 最后消费时间戳 */
  lastConsumedAt: number | null;
  /** WebSocket 连接状态 */
  connectionStatus: ConnectionStatusType;
  /**
   * 画布变更回调（统一出口，来自 canvas.tsx 的 CanvasProps.onCanvasChange）。
   *
   * SpecializedShell 内部通过 CanvasEmitter.emitCanvasChange 调用此回调，
   * payload 携带 snapshot/fullState/mermaid 三字段。
   */
  onCanvasChange: (payload: CanvasChangePayload) => void;
  /** 重置消费状态回调 */
  onResetConsumed: () => void;
  /** 图表类型切换回调（用户通过 Toolbar 下拉或代码编辑器首行修改触发） */
  onDiagramTypeChange?: (newType: DiagramType) => void;
  /** 内容区（专用渲染器实现，通过 useCanvasChange 获取 handleCanvasChange） */
  children: ReactNode;
}

export function SpecializedShell(props: SpecializedShellProps) {
  const {
    syncCanvas,
    consumed,
    canvasSource,
    lastConsumedAt,
    connectionStatus,
    onCanvasChange,
    onResetConsumed,
    onDiagramTypeChange,
    children,
  } = props;

  const [codeError, setCodeError] = useState<string | null>(null);
  // 数据图表不使用方向/连线模式，提供默认值满足 Toolbar 接口
  const [connectionMode] = useState<ConnectionMode>('direction');
  const [localDirection] = useState<FlowchartDirection>('TD');

  // ============================================================
  // Stage 7：CodeConverter + CanvasEmitter 服务实例
  // ============================================================
  // CodeConverter：封装 parseMermaid + serializeMermaid，管理 rawCode/previousCanvas 缓存
  // CanvasEmitter：统一画布变更出口，内部调用 canvasToCode 生成 mermaid
  // 实例生命周期与 SpecializedShell 一致（useRef 持有，组件卸载时自动 GC）
  const codeConverterRef = useRef<CodeConverter | null>(null);
  if (codeConverterRef.current === null) {
    codeConverterRef.current = createCodeConverter();
  }
  const codeConverter = codeConverterRef.current;

  // onCanvasChange 可能随 canvas.tsx 重渲染而变化，用 ref 持有最新回调避免闭包过期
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
  // handleCanvasChange — 提供给 children renderer 的简化接口
  // ============================================================
  // renderer 调用 handleCanvasChange(canvas)，SpecializedShell 内部：
  //   1. canvasEmitter.emitCanvasChange(canvas) → 生成 mermaid + 调用 onCanvasChange(payload)
  //   2. setMermaidCode(mermaid) → 更新 CodeEditor 显示
  // 单向数据流，无 ref 依赖，无 setTimeout。
  const handleCanvasChange = useCallback<HandleCanvasChange>(
    (canvas: CanvasState) => {
      const newMermaid = canvasEmitter.emitCanvasChange(canvas);
      setMermaidCode(newMermaid);
    },
    [canvasEmitter],
  );

  // ============================================================
  // 代码编辑：解析 Mermaid → CanvasState → 通知外部
  // ============================================================
  const handleCodeChange = useCallback(
    (code: string) => {
      // Stage 7：使用 CodeConverter.codeToCanvas（封装 parseMermaid + 缓存 rawCode）
      const result = codeConverter.codeToCanvas(code);
      if (!result.success) {
        setCodeError(result.errors.map((e: ParseError) => e.message).join('; '));
        return;
      }

      // 代码本身就是数据源，无论是否跨类型切换，都直接应用解析结果
      // 不弹窗、不清空 — 用户输入的代码就是想要的内容
      // Stage 7：通过 handleCanvasChange 统一走 emitCanvasChange
      handleCanvasChange(result.canvas);
      setCodeError(null);
    },
    [codeConverter, handleCanvasChange],
  );

  return (
    <CanvasChangeContext.Provider value={handleCanvasChange}>
      <div className="app-container">
        <Toolbar
          diagramType={syncCanvas.diagramType}
          direction={localDirection}
          mermaidCode={mermaidCode}
          connectionMode={connectionMode}
          onConnectionModeChange={() => {
            // 数据图表不支持连线模式切换
          }}
          onDiagramTypeChange={onDiagramTypeChange}
          onDirectionChange={() => {
            // 数据图表不支持方向切换
          }}
        />

        <div className="main-content">
          <div className="canvas-container specialized-canvas-container">
            {children}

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
              diagramType={syncCanvas.diagramType}
            />
          </div>
        </div>
      </div>
    </CanvasChangeContext.Provider>
  );
}
