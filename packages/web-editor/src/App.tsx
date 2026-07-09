/**
 * Mermaid2AIChat — Web 编辑器入口
 *
 * 职责：WebSocket 连接 + 状态管理，画布 UI 由 @mermaid2aichat/editor 提供
 *
 * 数据流（Stage 7 统一出口）：
 * - 本地操作：Canvas → onCanvasChange(payload) → sendCanvasChange → WebSocket → 服务端
 *   - payload.fullState 是完整 CanvasState（由 editor 包 CanvasEmitter 组装）
 *   - 数据图表类型（snapshot=undefined）同步本地 store；图结构类型等 server 广播
 * - 服务端同步：WebSocket → store.activeCanvas → Canvas syncCanvas
 * - 视图操作：TabBar → sendSwitchView 等 → WebSocket → 服务端 → 广播 → store 更新
 * - 图表类型切换：Toolbar/CodeEditor → onDiagramTypeChange → 弹窗确认 → 构造新 CanvasState → sendCanvasChange
 */
import { useCallback, useEffect, useState } from 'react';
import { Canvas, TabBar, TypeSwitchDialog, ToastContainer } from '@mermaid2aichat/editor';
import type { CanvasChangePayload, ConnectionStatusType } from '@mermaid2aichat/editor';
import type { DiagramType, Viewport } from '@mermaid2aichat/serializer';
import { createEmptyCanvasState } from '@mermaid2aichat/serializer';
import '@mermaid2aichat/editor/styles.css';

import { useEditorStore } from './store.js';
import { useWebSocket } from './hooks/use-websocket.js';

/** 从环境变量获取 workspaceRoot（严格校验，无 fallback） */
function getWorkspaceRoot(): string {
  const root = import.meta.env.VITE_MERMAID_WORKSPACE_ROOT;
  if (!root) {
    throw new Error('VITE_MERMAID_WORKSPACE_ROOT 环境变量未设置');
  }
  return root;
}

/** 构建 WebSocket URL（携带 workspaceRoot 参数） */
function buildWsUrl(): string {
  const root = getWorkspaceRoot();
  return `ws://localhost:14514/ws?workspaceRoot=${encodeURIComponent(root)}`;
}

export default function App() {
  const store = useEditorStore();

  // 暗色模式状态（持久化到 localStorage）
  const [darkMode, setDarkMode] = useState(() => {
    return localStorage.getItem('mermaid-editor-dark-mode') === 'true';
  });

  // 同步 .dark class 到 document.documentElement
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('mermaid-editor-dark-mode', String(darkMode));
  }, [darkMode]);

  const {
    status,
    sendCanvasChange,
    sendResetConsumed,
    sendViewportEdit,
    sendSwitchView,
    sendCreateView,
    sendCloseView,
    sendRenameView,
    sendReorderViews,
  } = useWebSocket(buildWsUrl());

  // 图表类型切换弹窗状态
  const [pendingTypeSwitch, setPendingTypeSwitch] = useState<DiagramType | null>(null);

  // 画布变更统一回调（Stage 7 合并 onCanvasEdit + onCanvasUpdate）
  // payload 由 editor 包 CanvasEmitter 内部组装（snapshot?/fullState/mermaid）
  //
  // 三种场景的本地 store 更新策略：
  //   1. 类型切换（diagramType 变更）：必须立即更新本地 store —— 服务端广播排除发送方，
  //      若不立即更新，发送方画布会卡在旧类型（如 sequence→flowchart 切换失败根因）
  //   2. 数据图表类型/sequence（snapshot=undefined）：立即更新本地 store（renderer 无内部 state）
  //   3. 图结构同类型编辑（snapshot 存在且类型不变）：不更新本地 store —— GraphCanvas 内部管理 state，
  //      等 server 广播回 canvas_update 后通过 setCanvasSync 更新
  const handleCanvasChange = useCallback(
    (payload: CanvasChangePayload) => {
      const isTypeSwitch = payload.fullState.diagramType !== store.activeCanvas.diagramType;
      if (isTypeSwitch || payload.snapshot === undefined) {
        store.setActiveCanvas(payload.fullState);
      }
      sendCanvasChange(payload);
    },
    [store, sendCanvasChange]
  );

  // 方向变更由 GraphCanvas 内部处理（setLocalDirection + applyCanvasChange），
  // Store 仅在 onCanvasChange → canvas_edit → 服务端 canvas_update 后通过 setCanvasSync 更新。
  // 若在此处调用 store.setDirection，会触发 syncCanvas 变化 → rawCode 同步 effect
  // 用旧 rawCode 覆盖增量序列化已更新的 rawCodeRef，导致代码闪回旧方向。
  const handleDirectionChange = useCallback(
    (_dir: typeof store.direction) => {
      // no-op: 方向变更完全由 GraphCanvas 内部管理
    },
    []
  );

  const handleResetConsumed = useCallback(() => {
    store.resetConsumed();
    sendResetConsumed();
  }, [store, sendResetConsumed]);

  const handleViewportChange = useCallback(
    (viewport: Viewport) => {
      sendViewportEdit(viewport);
    },
    [sendViewportEdit]
  );

  // 图表类型切换回调 → 弹出确认弹窗
  const handleDiagramTypeChange = useCallback((newType: DiagramType) => {
    setPendingTypeSwitch(newType);
  }, []);

  // 弹窗确认 → 清空画布并切换到新类型
  const handleTypeSwitchConfirm = useCallback(() => {
    if (!pendingTypeSwitch) return;
    const newCanvas = createEmptyCanvasState(pendingTypeSwitch);
    // 同步本地 store + 发送到服务端
    store.setActiveCanvas(newCanvas);
    // 类型切换无 snapshot 概念，构造 payload 时 snapshot=undefined
    sendCanvasChange({
      snapshot: undefined,
      fullState: newCanvas,
      mermaid: '',
    });
    setPendingTypeSwitch(null);
  }, [pendingTypeSwitch, store, sendCanvasChange]);

  // 弹窗取消
  const handleTypeSwitchCancel = useCallback(() => {
    setPendingTypeSwitch(null);
  }, []);

  return (
    <div className="app-container">
      <TabBar
        views={store.views}
        activeViewId={store.activeViewId}
        onSwitchView={sendSwitchView}
        onCreateView={() => sendCreateView()}
        onCloseView={sendCloseView}
        onRenameView={sendRenameView}
        onReorderViews={sendReorderViews}
      />
      <Canvas
        syncCanvas={store.activeCanvas}
        syncNodes={store.nodes}
        syncEdges={store.edges}
        syncDirection={store.direction}
        syncViewport={store.viewport}
        syncMetadata={store.metadata}
        consumed={store.consumed}
        canvasSource={store.canvasSource}
        lastConsumedAt={store.lastConsumedAt}
        connectionStatus={status as ConnectionStatusType}
        onCanvasChange={handleCanvasChange}
        onDirectionChange={handleDirectionChange}
        onResetConsumed={handleResetConsumed}
        onViewportChange={handleViewportChange}
        onDiagramTypeChange={handleDiagramTypeChange}
        darkMode={darkMode}
        onDarkModeToggle={() => setDarkMode((prev) => !prev)}
      />
      {pendingTypeSwitch && (
        <TypeSwitchDialog
          currentType={store.activeCanvas.diagramType}
          newType={pendingTypeSwitch}
          onConfirm={handleTypeSwitchConfirm}
          onCancel={handleTypeSwitchCancel}
        />
      )}
      <ToastContainer />
    </div>
  );
}
