# 时序图编辑模式升级设计文档

## 状态
[已执行]

## 背景

用户反馈时序图编辑模式笨重，要求新增三个交互能力：

1. **拖拽连线添加箭头** — 当前没有任何画布操作可以创建消息箭头，只能通过 CodeEditor 编辑代码或服务端广播
2. **拖拽排序消息** — 当前消息顺序由 `edge.data.sequence` 决定，没有任何画布操作可以调整顺序
3. **画布拖拽缩放** — SequenceCanvas 当前仅靠 `overflow: auto` 滚动条，没有平移缩放能力

### 关键架构约束

- **SequenceCanvas 使用纯 SVG 渲染，不使用 React Flow** — 三个特性都需要从零实现
- **CanvasProps 已定义 `syncViewport`/`onViewportChange`** — 特性 3 可复用现有协议链路（viewport_edit / viewport_update）
- **布局是派生的** — 不能直接修改坐标，必须修改 nodes/edges/metadata 后重新派生
- **sequence 字段一致性** — `edge.data.sequence` 必须等于 CanvasState.edges 数组索引（重排后需重新分配 0..N 连续整数）
- **mirrorActors=true** — 参与者在顶部 + 底部各渲染一次，连接点只放在顶部 actor
- **MermaidEdgeData.edgeStyle 是必填字段** — 创建新 edge 必须显式设置
- **空 label 统一用 `undefined`** — 对齐 `MermaidEdgeData.label?: string` 的可选语义

### 用户确认的设计决策（AskUserQuestion）

| 子功能 | 决策 |
|--------|------|
| 拖拽连线源 | 参与者上的连接点（圆形 handle，类似 React Flow） |
| 拖拽排序触发 | 专用拖拽手柄（左侧 grip 图标） |
| 画布平移触发 | 拖拽空白区域 + 按住中键拖拽（两种方式都支持） |
| 画布缩放 | 滚轮缩放（以光标为中心） |

### 评审历史

- **v1 评审**：子 Agent 发现 5 个 P1 + 10 个 P2 问题，禁止进入实现
- **v2 修订**：本版本，修复全部 P1 + P2 问题，详见下方"修订记录"

---

## 文件清单

| 文件路径 | 操作 | 职责 | 模块 |
|---------|------|------|------|
| `packages/editor/src/sequence/svg-coords.ts` | 新增 | SVG 坐标转换纯函数工具（屏幕↔SVG，zoom-to-cursor 数学公式） | packages/editor |
| `packages/editor/src/sequence/use-sequence-connect.ts` | 新增 | 拖拽连线状态 hook（专一职责：连线拖拽状态机） | packages/editor |
| `packages/editor/src/sequence/use-sequence-reorder.ts` | 新增 | 拖拽排序状态 hook（专一职责：排序拖拽状态机） | packages/editor |
| `packages/editor/src/sequence/use-sequence-viewport.ts` | 新增 | 画布平移缩放 hook（viewport state + 防循环机制） | packages/editor |
| `packages/editor/src/sequence/participant-row.tsx` | 修改 | 顶部 actor 新增连接点 circle + mousedown 回调；renderActorBox 新增 connectionHandle 参数 | packages/editor |
| `packages/editor/src/sequence/message-row.tsx` | 修改 | 新增左侧 grip 手柄 + mousedown 回调 | packages/editor |
| `packages/editor/src/sequence/sequence-canvas.tsx` | 修改 | 集成 3 个 hook + viewport transform 容器 + 拖拽临时渲染 + overflow:hidden | packages/editor |
| `packages/editor/test/sequence/svg-coords.test.ts` | 新增 | 坐标转换单元测试 | packages/editor |
| `packages/editor/test/sequence/use-sequence-connect.test.ts` | 新增 | 连线拖拽 hook 测试 | packages/editor |
| `packages/editor/test/sequence/use-sequence-reorder.test.ts` | 新增 | 排序拖拽 hook 测试 | packages/editor |
| `packages/editor/test/sequence/use-sequence-viewport.test.ts` | 新增 | viewport hook 测试 | packages/editor |

### 模块边界验证

- 新增文件均在 `packages/editor` 内部，不引用 MCP/WebSocket/serializer 内部实现
- `use-sequence-viewport.ts` 通过 `onViewportChange` 回调与外部通信，不直接调用 WebSocket
- `use-sequence-connect.ts` / `use-sequence-reorder.ts` 通过回调通知调用方修改 CanvasState，不直接调用 canvas-emitter
- `svg-coords.ts` 是纯函数工具，无副作用，无 React 依赖
- **职责拆分**：连线与排序是两种语义不同的拖拽，拆分为两个独立 hook（v1 单一 hook 违反单一职责）

---

## 调用路径

### 路径 1：拖拽连线添加箭头

```
用户在参与者 A 顶部连接点 mousedown
  → useSequenceConnect.startConnectionDrag(sourceId='A', clientX, clientY)
  → hook 内部调用 toSvgCoords(clientX, clientY) 转换为 SVG 坐标
  → 设置 dragState = {
      type: 'connecting',
      sourceId: 'A',
      sourceX: svgX, sourceY: svgY,  // SVG 坐标
      currentX: svgX, currentY: svgY
    }

用户拖动鼠标
  → window mousemove 事件
  → useSequenceConnect.updateDragPosition(clientX, clientY)
  → hook 内部 toSvgCoords 转换
  → 更新 dragState.currentX/Y → 触发 SequenceCanvas 重渲染
  → 渲染临时连线（位于 <g transform> 内部，使用 SVG 坐标，vector-effect=non-scaling-stroke）

用户在参与者 B 上 mouseup
  → useSequenceConnect.endDrag(clientX, clientY)
  → hook 内部 toSvgCoords 转换
  → hook 调用 hitTestParticipant(svgX, svgY) → 'B'
  → hook 调用 onCreateMessage('A', 'B')
  → SequenceCanvas 创建新 MermaidEdge:
    {
      id: `edge-${Date.now()}`,
      source: 'A', target: 'B',
      type: 'sequence-message',
      data: {
        edgeStyle: 'arrow',              // 必填字段（P1-2 修复）
        messageType: 'solid-arrow',
        sequence: edges.length,
        label: undefined                  // 空用 undefined（P1-5 修复）
      }
    }
  → setEdges([...edges, newEdge])
  → notifyUpdate() → canvasEmitter.emitCanvasChange → onCanvasChange → WS canvas_edit
  → 自动选中新 edge + 进入编辑状态：
    setSelection({ type: 'message', id: newEdge.id })
    setEditingMessageId(newEdge.id)

用户在空白区域 mouseup
  → useSequenceConnect.endDrag(clientX, clientY)
  → hook 调用 hitTestParticipant → null
  → dragState = { type: 'idle' }，清除临时连线
```

### 路径 2：拖拽排序消息

```
用户在消息 M 的 grip 手柄 mousedown
  → useSequenceReorder.startReorderDrag(messageId='M', messageIndex, clientX, clientY)
  → messageIndex 是 sortedEdges 索引（= edge.data.sequence 值）
  → hook 内部 toSvgCoords 转换
  → 设置 dragState = {
      type: 'reordering',
      messageId: 'M',
      originalIndex: messageIndex,
      currentY: svgY,
      dropIndex: messageIndex
    }

用户拖动鼠标上下移动
  → window mousemove 事件
  → useSequenceReorder.updateDragPosition(clientX, clientY)
  → hook 内部 toSvgCoords 转换
  → hook 调用 hitTestDropIndex(svgY) → dropIndex
  → 更新 dragState.currentY + dropIndex → 触发重渲染
  → 渲染 drop indicator 蓝色横线（位于 <g transform> 内部，vector-effect=non-scaling-stroke）

用户 mouseup
  → useSequenceReorder.endDrag(clientX, clientY)
  → hook 调用 onReorderMessage(messageId, originalIndex, dropIndex)
  → SequenceCanvas 不可变更新（P1-3 修复）：
    const sorted = [...edges].sort((a, b) => (a.data.sequence ?? 0) - (b.data.sequence ?? 0));
    const [moved] = sorted.splice(originalIndex, 1);
    sorted.splice(dropIndex, 0, moved);
    const newEdges = sorted.map((e, i) => ({
      ...e,                                    // 创建新对象（不可变）
      data: { ...e.data, sequence: i },        // 重新分配 0..N 连续整数
    }));
  → setEdges(newEdges)
  → notifyUpdate() → canvasEmitter.emitCanvasChange → onCanvasChange → WS canvas_edit
```

### 路径 3：画布拖拽缩放

```
本地平移（左键空白区域）：
  → SVG onmousedown 事件
  → 判断是否空白区域：e.target === svgRef.current 或 e.target === transformGroupRef.current
    （命中子元素不触发平移，让子元素自己的 onClick/onMouseDown 处理）
  → useSequenceViewport.startPan(clientX, clientY)
  → 设置 panState = { startClientX, startClientY, startViewportX, startViewportY }

本地平移（中键任意位置）：
  → SVG onmousedown 事件
  → 判断 e.button === 1（中键）
  → event.preventDefault() 阻止浏览器自动滚动（P2-6 修复）
  → useSequenceViewport.startPan(clientX, clientY)

用户拖动鼠标（两种平移共用）
  → window mousemove 事件
  → useSequenceViewport.updatePan(clientX, clientY)
  → newX = startViewportX + (clientX - startClientX)
  → newY = startViewportY + (clientY - startClientY)
  → 本地 setViewport({ x: newX, y: newY, zoom })
  → 调用 onViewportChange（守卫 isApplyingRemoteViewport.current = false 才调用）
  → App.handleViewportChange → sendViewportEdit → 乐观更新本地 viewport + WS viewport_edit

本地缩放：
  → SVG 原生 addEventListener('wheel', handler, { passive: false })
    （React onWheel 是 passive，无法 preventDefault，P2-7 修复）
  → handler 内 event.preventDefault() 阻止页面滚动
  → useSequenceViewport.handleWheel(event)
  → computeZoomViewport(clientX, clientY, svgElement, currentViewport, zoomDelta):
    // zoom-to-cursor 数学公式（P2-4 修复）
    newZoom = clampZoom(currentViewport.zoom * zoomDelta)
    ratio = newZoom / currentViewport.zoom
    newX = clientX - (clientX - currentViewport.x) * ratio
    newY = clientY - (clientY - currentViewport.y) * ratio
    return { x: newX, y: newY, zoom: newZoom }
  → 本地 setViewport(newViewport)
  → 调用 onViewportChange（守卫 isApplyingRemoteViewport.current = false）

远端同步（防循环，对齐 GraphCanvas 模式 P1-4 修复）：
  → WS viewport_update → store.setViewportSync(remoteViewport)
  → CanvasProps.syncViewport = remoteViewport
  → useSequenceViewport useEffect 监听 syncViewport 变化：
    if (syncViewport === null) return;  // P2-10 修复：null 时跳过
    const prev = prevSyncViewportRef.current;
    if (prev && prev.x === syncViewport.x && prev.y === syncViewport.y && prev.zoom === syncViewport.zoom) {
      return;  // 防止本地回传触发的重复 setViewport
    }
    prevSyncViewportRef.current = { ...syncViewport };
    isApplyingRemoteViewport.current = true;  // 守卫开启
    setViewport(syncViewport);
    setTimeout(() => { isApplyingRemoteViewport.current = false; }, 0);  // 同事件循环拦截

渲染（overflow:hidden + transform 容器，P2-8 修复）：
  <div className="canvas-container" style={{ overflow: 'hidden' }}>
    <svg ref={svgRef} ...>
      <g ref={transformGroupRef} transform={`translate(${viewport.x}, ${viewport.y}) scale(${viewport.zoom})`}>
        {/* 所有 7 层内容（Box/Block/Lifeline/Activation/Message/Note/Participant） */}
        {/* 拖拽临时连线也在 <g> 内部，使用 SVG 坐标，vector-effect=non-scaling-stroke */}
      </g>
    </svg>
  </div>
```

---

## 接口签名

### 1. svg-coords.ts（纯函数工具）

```typescript
/**
 * SVG 坐标转换工具
 *
 * 单一职责：屏幕坐标 ↔ SVG 坐标互转，考虑 viewport transform（translate + scale）
 * 纯函数，无副作用，无 React 依赖
 */

import type { Viewport } from '@mermaid2aichat/serializer';

/** 缩放倍数限制 */
export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 4;

/**
 * 限制 zoom 在 [MIN_ZOOM, MAX_ZOOM] 范围内
 */
export function clampZoom(zoom: number): number;

/**
 * 屏幕坐标转 SVG 坐标
 *
 * 公式：
 *   rect = svgElement.getBoundingClientRect()
 *   svgX = (clientX - rect.left - viewport.x) / viewport.zoom
 *   svgY = (clientY - rect.top - viewport.y) / viewport.zoom
 *
 * @param clientX - 鼠标 clientX
 * @param clientY - 鼠标 clientY
 * @param svgElement - SVG DOM 元素（用于 getBoundingClientRect）
 * @param viewport - 当前 viewport（{ x, y, zoom }）
 * @returns SVG 坐标系下的 { x, y }（即未应用 transform 的原始坐标）
 */
export function screenToSvg(
  clientX: number,
  clientY: number,
  svgElement: SVGElement,
  viewport: Viewport,
): { x: number; y: number };

/**
 * 计算滚轮缩放后的新 viewport（zoom-to-cursor）
 *
 * 数学公式（保持光标位置在屏幕上不变）：
 *   newZoom = clampZoom(currentViewport.zoom * zoomDelta)
 *   ratio = newZoom / currentViewport.zoom
 *   newX = cursorClientX - (cursorClientX - currentViewport.x) * ratio
 *   newY = cursorClientY - (cursorClientY - currentViewport.y) * ratio
 *
 * @param clientX - 滚轮事件 clientX（相对屏幕）
 * @param clientY - 滚轮事件 clientY（相对屏幕）
 * @param currentViewport - 当前 viewport
 * @param zoomDelta - 缩放因子（>1 放大，<1 缩小）
 * @returns 新 viewport（zoom 已 clamp）
 */
export function computeZoomViewport(
  clientX: number,
  clientY: number,
  currentViewport: Viewport,
  zoomDelta: number,
): Viewport;
```

### 2. use-sequence-connect.ts（连线拖拽 hook）

```typescript
/**
 * 拖拽连线状态 hook
 *
 * 单一职责：管理连线拖拽状态机，提供 mousedown/mousemove/mouseup 处理器
 * 不直接修改 CanvasState，通过回调通知调用方
 *
 * 坐标转换：hook 内部调用 toSvgCoords 将 clientX/Y 转为 SVG 坐标后存入 dragState
 */

/** 连线拖拽状态 */
export type ConnectDragState =
  | { type: 'idle' }
  | {
      type: 'connecting';
      sourceId: string;
      sourceX: number;  // SVG 坐标
      sourceY: number;  // SVG 坐标
      currentX: number; // SVG 坐标（鼠标当前位置）
      currentY: number;
    };

export interface UseSequenceConnectOptions {
  /** 创建新消息回调（拖拽连线完成时调用） */
  onCreateMessage: (sourceId: string, targetId: string) => void;
  /** 命中检测：返回 SVG 坐标下的参与者 id，无命中返回 null */
  hitTestParticipant: (svgX: number, svgY: number) => string | null;
  /** 屏幕坐标转 SVG 坐标（由调用方提供，封装 svg-coords.screenToSvg） */
  toSvgCoords: (clientX: number, clientY: number) => { x: number; y: number };
}

export interface UseSequenceConnectResult {
  /** 当前拖拽状态 */
  dragState: ConnectDragState;
  /** 开始连线拖拽（在参与者连接点 mousedown 时调用） */
  startConnectionDrag: (sourceId: string, clientX: number, clientY: number) => void;
  /** 更新拖拽位置（mousemove 时调用） */
  updateDragPosition: (clientX: number, clientY: number) => void;
  /** 结束拖拽（mouseup 时调用，会触发 onCreateMessage 或取消） */
  endDrag: (clientX: number, clientY: number) => void;
  /** 取消拖拽（ESC 键或鼠标离开窗口时调用） */
  cancelDrag: () => void;
}

export function useSequenceConnect(options: UseSequenceConnectOptions): UseSequenceConnectResult;
```

### 3. use-sequence-reorder.ts（排序拖拽 hook）

```typescript
/**
 * 拖拽排序状态 hook
 *
 * 单一职责：管理排序拖拽状态机，提供 mousedown/mousemove/mouseup 处理器
 * 不直接修改 CanvasState，通过回调通知调用方
 *
 * 坐标转换：hook 内部调用 toSvgCoords 将 clientY 转为 SVG 坐标后存入 dragState
 * originalIndex / dropIndex 都是 sortedEdges 索引（= edge.data.sequence 值）
 */

/** 排序拖拽状态 */
export type ReorderDragState =
  | { type: 'idle' }
  | {
      type: 'reordering';
      messageId: string;
      originalIndex: number;  // sortedEdges 索引
      currentY: number;       // SVG 坐标
      dropIndex: number;       // 拖拽落点（0..N）
    };

export interface UseSequenceReorderOptions {
  /** 重排消息回调（拖拽排序完成时调用） */
  onReorderMessage: (messageId: string, fromIndex: number, toIndex: number) => void;
  /** 命中检测：返回 SVG Y 坐标对应的 dropIndex（消息索引位置 0..N） */
  hitTestDropIndex: (svgY: number) => number;
  /** 屏幕坐标转 SVG 坐标 */
  toSvgCoords: (clientX: number, clientY: number) => { x: number; y: number };
}

export interface UseSequenceReorderResult {
  /** 当前拖拽状态 */
  dragState: ReorderDragState;
  /** 开始排序拖拽（在 grip 手柄 mousedown 时调用） */
  startReorderDrag: (messageId: string, messageIndex: number, clientX: number, clientY: number) => void;
  /** 更新拖拽位置（mousemove 时调用） */
  updateDragPosition: (clientX: number, clientY: number) => void;
  /** 结束拖拽（mouseup 时调用，会触发 onReorderMessage） */
  endDrag: () => void;
  /** 取消拖拽（ESC 键或鼠标离开窗口时调用） */
  cancelDrag: () => void;
}

export function useSequenceReorder(options: UseSequenceReorderOptions): UseSequenceReorderResult;
```

### 4. use-sequence-viewport.ts（画布平移缩放 hook）

```typescript
/**
 * 画布平移缩放 hook
 *
 * 单一职责：管理 viewport 状态（{ x, y, zoom }），处理平移/缩放交互
 * 通过 onViewportChange 回调与外部通信，不直接调用 WebSocket
 *
 * 防循环机制（对齐 GraphCanvas 模式）：
 *   - prevSyncViewportRef: 记录上次应用的 syncViewport，防止本地回传触发重复 setViewport
 *   - isApplyingRemoteViewport: 守卫标志，远端 setViewport 期间为 true，拦截 onViewportChange
 *   - setTimeout(0) 重置守卫，确保同一事件循环内 onViewportChange 被拦截
 */

import type { Viewport } from '@mermaid2aichat/serializer';

/** 默认 viewport */
export const DEFAULT_VIEWPORT: Viewport = { x: 0, y: 0, zoom: 1 };

export interface UseSequenceViewportOptions {
  /** 远端同步的 viewport（来自 CanvasProps.syncViewport，null 表示无远端同步） */
  syncViewport: Viewport | null;
  /** viewport 变化回调（触发 WS viewport_edit，需被 isApplyingRemoteViewport 守卫） */
  onViewportChange: (viewport: Viewport) => void;
  /** SVG 元素 ref（用于原生 wheel 事件监听 + 坐标转换） */
  svgRef: React.RefObject<SVGSVGElement | null>;
}

export interface UseSequenceViewportResult {
  /** 当前 viewport */
  viewport: Viewport;
  /** 是否正在拖拽平移（用于设置 cursor: grabbing） */
  isPanning: boolean;
  /** 开始平移（mousedown 空白区域或中键时调用） */
  startPan: (clientX: number, clientY: number) => void;
  /** 更新平移（mousemove 时调用） */
  updatePan: (clientX: number, clientY: number) => void;
  /** 结束平移（mouseup 时调用） */
  endPan: () => void;
  /** 重置 viewport 到默认值 */
  resetViewport: () => void;
}

export function useSequenceViewport(options: UseSequenceViewportOptions): UseSequenceViewportResult;

/**
 * 注：wheel 事件监听在 hook 内部用 useEffect + addEventListener('wheel', handler, { passive: false })
 * 注册到 svgRef.current，handler 内部：
 *   1. event.preventDefault() 阻止页面滚动
 *   2. 计算 zoomDelta = event.deltaY > 0 ? 0.9 : 1.1
 *   3. computeZoomViewport(event.clientX, event.clientY, viewport, zoomDelta)
 *   4. 本地 setViewport(newViewport)
 *   5. 若 isApplyingRemoteViewport.current === false，调用 onViewportChange
 */
```

### 5. participant-row.tsx 修改

```typescript
export interface ParticipantRowProps {
  // ... 现有 props 不变 ...

  /** 连接点 mousedown 回调（拖拽连线发起，仅顶部 actor 调用） */
  onConnectionStart?: (participantId: string, clientX: number, clientY: number) => void;
}

// renderActorBox 新增 connectionHandle 参数（P2-9 修复）：
function renderActorBox(
  layout: ActorLayout,
  label: string | undefined,
  icon: string,
  selected: boolean,
  onClick: (e: React.MouseEvent) => void,
  onDoubleClick: (e: React.MouseEvent) => void,
  translateY: number,
  /** 连接点配置：undefined 表示不渲染连接点（底部 mirror） */
  connectionHandle?: {
    participantId: string;
    onMousedown: (participantId: string, clientX: number, clientY: number) => void;
  },
) {
  return (
    <g transform={...} ...>
      <rect ... />
      <text>...</text>
      {/* 连接点 circle（仅顶部 actor 渲染） */}
      {connectionHandle && (
        <circle
          cx={layout.width / 2}
          cy={0}                    // 位于顶部 actor 框上边中央
          r={6}
          fill="#1890ff"
          stroke="#fff"
          strokeWidth={2}
          style={{ cursor: 'crosshair' }}
          onMouseDown={(e) => {
            e.stopPropagation();  // 阻止冒泡到 onClick
            connectionHandle.onMousedown(connectionHandle.participantId, e.clientX, e.clientY);
          }}
        />
      )}
    </g>
  );
}

// 调用处：
// 顶部 actor：传入 connectionHandle
// 底部 mirror：不传入 connectionHandle（undefined）
```

### 6. message-row.tsx 修改

```typescript
export interface MessageRowProps {
  // ... 现有 props 不变 ...

  /** 排序手柄 mousedown 回调（拖拽排序发起） */
  onReorderStart?: (messageId: string, messageIndex: number, clientX: number, clientY: number) => void;
}

// 在 MessageRow 渲染中，左侧新增 grip 手柄：
// <g style={{ cursor: 'grab' }} onMouseDown={(e) => { e.stopPropagation(); onReorderStart?.(...); }}>
//   {/* grip 图标：两个垂直点列 ⋮⋮ */}
// </g>
```

### 7. sequence-canvas.tsx 新增渲染结构

```typescript
// canvas-container 改为 overflow: hidden（P2-8 修复）
<div
  className="canvas-container"
  style={{ overflow: 'hidden', cursor: isPanning ? 'grabbing' : 'default' }}
  onMouseDown={handleCanvasMouseDown}  // 空白区域 + 中键平移
>
  <svg ref={svgRef} width={canvasWidth} height={canvasHeight} viewBox={viewBox}>
    <defs>
      <SequenceArrowMarkers />
    </defs>

    {/* viewport transform 容器：所有画布内容都在此 <g> 内部 */}
    <g
      ref={transformGroupRef}
      transform={`translate(${viewport.x}, ${viewport.y}) scale(${viewport.zoom})`}
    >
      {/* 1. Box 分组框 */}
      {/* 2. Block 块结构框 */}
      {/* 3. 生命线 */}
      {/* 4. 激活条 */}
      {/* 5. 消息箭头 */}
      {/* 6. 注释框 */}
      {/* 7. 参与者框 */}

      {/* 拖拽临时连线（位于 <g> 内部，使用 SVG 坐标，受 viewport transform 影响） */}
      {connectDragState.type === 'connecting' && (
        <line
          x1={connectDragState.sourceX}
          y1={connectDragState.sourceY}
          x2={connectDragState.currentX}
          y2={connectDragState.currentY}
          stroke="#1890ff"
          strokeWidth={2}
          strokeDasharray="4,4"
          vectorEffect="non-scaling-stroke"  // P3-3 修复：缩放下保持线宽
          pointerEvents="none"
        />
      )}

      {/* 拖拽排序 drop indicator */}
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
</div>
```

### 8. handleCanvasMouseDown 逻辑（空白区域 + 中键判断）

```typescript
const handleCanvasMouseDown = useCallback((e: React.MouseEvent<SVGSVGElement>) => {
  // 中键（button === 1）：任意位置触发平移，preventDefault 阻止浏览器自动滚动
  if (e.button === 1) {
    e.preventDefault();
    startPan(e.clientX, e.clientY);
    return;
  }
  // 左键（button === 0）：仅空白区域触发平移
  if (e.button === 0) {
    // 判断是否空白区域：e.target 是 SVG 根元素或 <g transform> 容器本身
    const isEmptyArea = e.target === svgRef.current || e.target === transformGroupRef.current;
    if (isEmptyArea) {
      startPan(e.clientX, e.clientY);
    }
    // 非空白区域不处理，让子元素自己的 onClick/onMouseDown 处理（选中/编辑/拖拽连线/拖拽排序）
  }
}, [startPan, svgRef, transformGroupRef]);
```

---

## 边界场景验证

| # | 场景 | 处理方式 |
|---|------|----------|
| 1 | 拖拽连线时鼠标移出 SVG 区域 | window mouseup 监听，cancelDrag() 清除状态 |
| 2 | 拖拽连线源 == 目标（自环） | 允许（mermaid 支持 `A->>A: msg` 自环，sequence-layout 已支持自环渲染） |
| 3 | 拖拽连线释放在非参与者上 | hitTestParticipant 返回 null，dragState 重置为 idle |
| 4 | 拖拽排序只有 1 条消息 | dropIndex === originalIndex，onReorderMessage 仍调用但 splice 后无变化 |
| 5 | 拖拽排序到首位/末位 | dropIndex = 0 或 dropIndex = edges.length，正常 splice |
| 6 | 拖拽过程中按 ESC | window keydown 监听 ESC，cancelDrag() 清除状态 |
| 7 | 平移过程中 viewport 数值溢出 | 不 clamp x/y（用户可自由平移），仅 clamp zoom |
| 8 | 缩放到 MIN_ZOOM/MAX_ZOOM | clampZoom 限制，不再继续缩放 |
| 9 | 远端 viewport_update 到达时本地正在平移 | isApplyingRemoteViewport 守卫 + prevSyncViewportRef 防冲突 |
| 10 | 镜像 actor（底部）不应有连接点 | renderActorBox 的 connectionHandle 参数：顶部传入、底部 mirror 传 undefined |
| 11 | 拖拽连线创建的新消息 label 为空 | label: undefined（对齐 MermaidEdgeData.label? 可选语义），自动进入编辑状态 |
| 12 | 拖拽排序后 sequence 字段连续 0..N | endDrag 中 map 重新分配 sequence = index |
| 13 | 中键按下触发浏览器自动滚动 | event.preventDefault() 阻止 |
| 14 | 滚轮缩放导致页面滚动 | 原生 addEventListener passive:false + preventDefault |
| 15 | overflow:auto 与 transform 双重平移 | 改为 overflow:hidden，平移由 transform 独占 |
| 16 | 同值 syncViewport 重复到达 | prevSyncViewportRef 比对，相同则跳过 setViewport |
| 17 | 缩放时临时连线线宽变化 | vector-effect="non-scaling-stroke" 保持线宽 |

---

## 与现有架构的兼容性

### 不破坏现有功能
- **选择/编辑交互不变** — 连接点和 grip 手柄是独立的小区域，不影响参与者点击选中、双击编辑
- **CodeEditor 双向同步不变** — 通过 notifyUpdate() 走 canvasEmitter，与现有 CodeConverter 链路兼容
- **服务端协议不变** — 拖拽连线/排序走 `canvas_edit`（已有），画布缩放走 `viewport_edit`（已有）

### 客户端同步（client-sync-standards.md）
- **无需协议变更** — 不新增 WebSocket 消息类型，复用 `canvas_edit` 和 `viewport_edit`
- **无需双端同步** — CanvasProps 已定义 syncViewport/onViewportChange，vscode-extension 已支持
- **无需修改 ws-client.ts / panel-manager.ts** — 现有协议链路完整

---

## 修订记录

### v2 修订（修复 v1 评审发现的 P1 + P2 问题）

| 问题编号 | 描述 | 修复方式 |
|---------|------|----------|
| P1-1 | 临时连线坐标系矛盾 | 临时连线移入 `<g transform>` 内部，使用 SVG 坐标 |
| P1-2 | 新 edge 缺 edgeStyle 字段 | 显式设置 `edgeStyle: 'arrow'` |
| P1-3 | 拖拽排序可变更新 | 改用 `map` 创建新 edge 对象 `{ ...e, data: { ...e.data, sequence: i } }` |
| P1-4 | 防循环机制不完整 | 对齐 GraphCanvas：prevSyncViewportRef + isApplyingRemoteViewport + setTimeout(0) |
| P1-5 | 空 label 表示法不一致 | 统一用 `label: undefined` |
| P2-1 | originalIndex/dropIndex 语义 | 明确为 sortedEdges 索引，splice 前先排序 |
| P2-2 | hitTest 函数名不一致 | 统一为 `hitTestParticipant(svgX, svgY)` |
| P2-3 | 接口与 DragState 坐标不匹配 | 注释明确"hook 内部调用 toSvgCoords 转换" |
| P2-4 | zoom 公式缺失 | 给出完整数学公式 |
| P2-5 | 空白区域判断 | 明确 `e.target === svgRef.current \|\| e.target === transformGroupRef.current` |
| P2-6 | 中键浏览器默认行为 | event.preventDefault() |
| P2-7 | onWheel passive | 改用原生 addEventListener passive:false |
| P2-8 | overflow:auto 双重平移 | 改为 overflow:hidden |
| P2-9 | 镜像 actor 连接点区分 | renderActorBox 新增 connectionHandle 参数 |
| P2-10 | syncViewport null 处理 | useEffect 内 `if (syncViewport === null) return` |
| P3-1 | 单一 hook 职责违反 | 拆分为 use-sequence-connect + use-sequence-reorder |
| P3-2 | 自动编辑状态 | 调用路径补充 setEditingMessageId |
| P3-3 | strokeWidth 缩放问题 | vector-effect="non-scaling-stroke" |

---

## 评审检查点

- [x] 文件清单已明确，模块边界无违反（新增文件均在 packages/editor 内，职责拆分清晰）
- [x] 调用路径已画出，数据流转无断裂（3 条独立路径，统一通过 notifyUpdate 或 onViewportChange 出口）
- [x] 接口签名已定义，类型严格无 `any`（所有参数都有明确类型，无 `!` 非空断言）
- [x] 无架构缺陷（不破坏单一数据源，不引入 fallback，不保留过渡期代码，防循环机制完整）
- [x] 符合「做最对的，不做最简单的」— 提取 4 个独立模块（3 hook + 1 工具），职责单一，可测试
- [x] 边界场景全面（17 个场景覆盖坐标系/防循环/浏览器行为/镜像 actor/空 label 等）
