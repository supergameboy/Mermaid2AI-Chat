# 模块F — 状态管理与协议扩展

## 模块信息

- **所属批次**: 第一批
- **开始时间**: 2026-06-20 15:35:00
- **职责**: 扩展 Store/WebSocket/MCP 工具以支持 diagramType
- **关键文件**: `packages/server/src/store.ts`, `ws-server.ts`, `tools/create-view.ts`

## L1 设计分析

### 核心设计问题

1. **Store 扩展**: View 需要绑定 diagramType，create_view 需要接受 diagramType 参数
2. **WebSocket 协议**: 消息需携带 diagramType，客户端需根据类型选择渲染器
3. **MCP 工具**: create_view 增加 diagramType 参数，AI 可指定图表类型
4. **自动类型检测**: AI 生成的 Mermaid 代码需自动检测图表类型

## 设计方案

### 1. Store 扩展

```typescript
// packages/server/src/store.ts
import type { View, ViewSummary, ViewContent, CanvasState, DiagramType } from '@mermaid2aichat/serializer';

export interface EditorStore {
  views: ViewSummary[];
  activeViewId: string | null;
  // 活动视图内容（仅活动视图在内存）
  activeViewContent: ViewContent | null;
  // ... 现有字段
}

export function createEditorStore() {
  return {
    views: [],
    activeViewId: null,
    activeViewContent: null,

    // 创建视图 — 增加 diagramType 参数
    createView(params: {
      title?: string;
      sessionId?: string;
      source: ViewSource;
      diagramType: DiagramType;        // 新增
      canvas?: CanvasState;            // 可选初始内容
    }): View {
      const view: View = {
        id: generateUUID(),
        title: params.title ?? null,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        sessionId: params.sessionId ?? null,
        source: params.source,
        diagramType: params.diagramType,  // 新增
        canvas: params.canvas ?? createEmptyCanvas(params.diagramType),
        consumed: { consumed: false, lastConsumedAt: null, canvasSource: params.source === 'ai' ? 'ai' : null },
        viewport: { x: 0, y: 0, zoom: 1 },
      };
      // ... 添加到 views 数组
      return view;
    },

    // 切换视图 — 加载对应内容
    switchView(viewId: string): void {
      // ... 现有逻辑
      // activeViewContent 包含 diagramType
    },
  };
}

// 根据图表类型创建空画布
function createEmptyCanvas(diagramType: DiagramType): CanvasState {
  if (isGraphDiagramType(diagramType)) {
    return {
      diagramType,
      nodes: [],
      edges: [],
      direction: diagramType === 'flowchart' ? 'TD' : undefined,
    };
  }

  switch (diagramType) {
    case 'gantt':
      return { diagramType: 'gantt', sections: [] };
    case 'pie':
      return { diagramType: 'pie', slices: [] };
    case 'timeline':
      return { diagramType: 'timeline', periods: [] };
    case 'quadrantChart':
      return {
        diagramType: 'quadrantChart',
        quadrants: { '1': '', '2': '', '3': '', '4': '' },
        xAxis: { label: '', min: 0, max: 100 },
        yAxis: { label: '', min: 0, max: 100 },
        points: [],
      };
    case 'xychart':
      return {
        diagramType: 'xychart',
        xAxis: { type: 'category', categories: [] },
        yAxis: { type: 'linear' },
        series: [],
      };
  }
}
```

### 2. WebSocket 协议扩展

```typescript
// packages/server/src/ws-server.ts

// === 现有消息类型扩展 ===

// canvas_update — 现有消息，canvas 字段类型变为联合类型
interface CanvasUpdateMessage {
  type: 'canvas_update';
  viewId: string;
  canvas: CanvasState;        // 联合类型（含 diagramType）
  // 无需单独的 diagramType 字段，canvas.diagramType 已包含
}

// active_view_update — 现有消息，canvas 含 diagramType（无需冗余字段）
interface ActiveViewUpdateMessage {
  type: 'active_view_update';
  viewId: string;
  canvas: CanvasState;        // 联合类型，diagramType 从 canvas.diagramType 获取
  consumed: ConsumedState;
  viewport: Viewport;
  title: string | null;
}

// views_update — 现有消息，ViewSummary 含 diagramType
interface ViewsUpdateMessage {
  type: 'views_update';
  views: ViewSummary[];       // 每个 ViewSummary 含 diagramType
}

// === 新增消息类型 ===

// diagram_type_change — 图表类型变更（如果支持切换）
// 注意：根据 L0 决策，视图绑定类型不可更改，此消息不需要
```

### 3. MCP 工具扩展

```typescript
// packages/server/src/tools/create-view.ts
import { detectDiagramType } from '@mermaid2aichat/serializer';

export const createViewTool = {
  name: 'create_view',
  description: '创建新的图表视图',
  inputSchema: {
    type: 'object',
    properties: {
      title: { type: 'string', description: '视图标题' },
      mermaidCode: { type: 'string', description: 'Mermaid 代码内容' },
      diagramType: {
        type: 'string',
        enum: ['flowchart', 'sequenceDiagram', 'classDiagram', 'erDiagram', 
               'mindmap', 'stateDiagram', 'architecture',
               'gantt', 'pie', 'timeline', 'quadrantChart', 'xychart'],
        description: '图表类型。如不指定，将根据 mermaidCode 自动检测',
      },
    },
    required: ['mermaidCode'],
  },

  async execute(params: { title?: string; mermaidCode: string; diagramType?: DiagramType }) {
    // 1. 确定 diagramType：优先使用参数，否则自动检测
    const diagramType = params.diagramType ?? detectDiagramType(params.mermaidCode) ?? 'flowchart';

    // 2. 解析 Mermaid 代码为 CanvasState（传入 diagramType 避免重复检测）
    const parseResult = parseMermaid(params.mermaidCode, { diagramType });
    
    // 3. 创建视图
    const view = store.createView({
      title: params.title,
      source: 'ai',
      sessionId: currentSessionId,
      diagramType,
      canvas: parseResult.canvas,
    });

    // 4. 持久化到磁盘
    await persistence.saveView(view);

    // 5. 广播 views_update
    wsServer.broadcastViewsUpdate();

    // 6. 返回结果
    return {
      viewId: view.id,
      diagramType,
      success: parseResult.success,
      errors: parseResult.errors,
    };
  },
};
```

### 4. 持久化扩展

```typescript
// packages/server/src/persistence.ts

// views.json — ViewSummary 数组（含 diagramType）
interface ViewsFile {
  views: ViewSummary[];  // 每个 ViewSummary 含 diagramType
}

// views/{viewId}.json — ViewContent（canvas 为联合类型）
interface ViewContentFile {
  canvas: CanvasState;   // 联合类型
  consumed: ConsumedState;
  viewport: Viewport;
}

// 读取时迁移旧数据
function loadViewContent(raw: unknown): ViewContent {
  const obj = raw as Record<string, unknown>;
  return {
    canvas: migrateCanvasState(obj.canvas),  // 迁移旧版 CanvasState
    consumed: obj.consumed as ConsumedState,
    viewport: obj.viewport as Viewport,
  };
}

// 读取 ViewSummary 时迁移旧数据
function loadViewSummary(raw: unknown): ViewSummary {
  const obj = raw as Record<string, unknown>;
  return {
    id: obj.id as string,
    title: obj.title as string | null,
    createdAt: obj.createdAt as number,
    updatedAt: obj.updatedAt as number,
    sessionId: obj.sessionId as string | null,
    source: obj.source as ViewSource,
    diagramType: (obj.diagramType as DiagramType) ?? 'flowchart',  // 旧数据默认 flowchart
  };
}
```

### 5. 客户端 Store 扩展

```typescript
// packages/web-editor/src/store.ts (和 vscode-extension webview)

interface ClientStore {
  views: ViewSummary[];           // 含 diagramType
  activeViewId: string | null;
  activeViewContent: ViewContent | null;
  // ... 现有字段
}

// 客户端根据 diagramType 选择渲染器
function selectRenderer(canvas: CanvasState): React.ComponentType<CanvasProps> {
  if (isGraphCanvasState(canvas)) {
    return GraphCanvas;
  }
  switch (canvas.diagramType) {
    case 'gantt': return GanttRenderer;
    case 'pie': return PieRenderer;
    case 'timeline': return TimelineRenderer;
    case 'quadrantChart': return QuadrantRenderer;
    case 'xychart': return XYChartRenderer;
    default: {
      // 穷尽检查
      const _exhaustive: never = canvas;
      throw new Error(`未支持的图表类型: ${JSON.stringify(_exhaustive)}`);
    }
  }
}
```

## 数据流转

### AI 创建视图流程

```
AI 调用 create_view(mermaidCode, diagramType?)
  → detectDiagramType(mermaidCode) 确定类型
  → parseMermaid(mermaidCode) 解析为 CanvasState
  → store.createView({ diagramType, canvas })
  → persistence.saveView(view)
  → wsServer.broadcastViewsUpdate()
  → 客户端收到 views_update
  → 客户端 switchView(viewId)
  → 客户端收到 active_view_update（含 diagramType）
  → 客户端根据 diagramType 选择渲染器
  → 渲染画布
```

### 用户编辑流程

```
用户编辑画布
  → CanvasState 更新（diagramType 不变）
  → send canvas_update（canvas 含 diagramType）
  → 服务端 store 更新
  → broadcastExcept(canvas_update)
  → 其他客户端收到 canvas_update
  → 根据 canvas.diagramType 选择渲染器
  → 更新画布
```

## 向后兼容

### 旧数据迁移

1. **views.json**: 读取时如果 ViewSummary 缺少 diagramType，补全为 'flowchart'
2. **views/{viewId}.json**: 读取时如果 canvas 缺少 diagramType，调用 migrateCanvasState 补全
3. **WebSocket 消息**: 旧客户端发送的 canvas_update 不含 diagramType，服务端补全为 'flowchart'

### 旧客户端兼容

旧客户端不识别 diagramType 字段，会忽略它。新客户端发送的消息包含 diagramType，旧客户端收到后仍按 flowchart 渲染（向后兼容）。

## 总结检验

- [ ] View/ViewSummary 包含 diagramType 字段
- [ ] createView 接受 diagramType 参数
- [ ] create_view MCP 工具支持 diagramType 参数
- [ ] WebSocket 消息携带 diagramType
- [ ] 持久化支持联合类型 CanvasState
- [ ] 旧数据自动迁移（diagramType 默认 'flowchart'）
- [ ] 客户端根据 diagramType 选择渲染器
- [ ] detectDiagramType 用于自动类型检测
