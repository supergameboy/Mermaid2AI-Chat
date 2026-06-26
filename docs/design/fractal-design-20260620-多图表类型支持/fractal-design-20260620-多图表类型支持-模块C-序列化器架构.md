# 模块C — 序列化器架构（多类型序列化）

## 模块信息

- **所属批次**: 第一批
- **开始时间**: 2026-06-20 15:20:00
- **职责**: 将 CanvasState 序列化为对应类型的 Mermaid 代码
- **关键文件**: `packages/serializer/src/serializer/` 目录

## L1 设计分析

### 核心设计问题

1. **序列化器分发**: 如何根据 CanvasState.diagramType 选择对应序列化器？
2. **类型安全序列化**: 判别联合类型如何安全序列化？
3. **语法准确性**: 每种图表类型的 Mermaid 语法差异大，如何保证输出正确？

## 设计方案：策略模式 + 注册表

### 序列化器架构

```
serializeMermaid(canvas: CanvasState)
  → SerializerRegistry.get(canvas.diagramType)
  → serializer.serialize(canvas)
  → Mermaid 代码字符串
```

### 文件清单

```
packages/serializer/src/serializer/
├── index.ts                    # serializeMermaid 入口
├── serializer-registry.ts      # 序列化器注册表
├── types.ts                    # Serializer 接口定义
├── flowchart-serializer.ts     # flowchart 序列化器（复用现有逻辑）
├── sequence-serializer.ts      # sequenceDiagram 序列化器
├── class-serializer.ts         # classDiagram 序列化器
├── er-serializer.ts            # erDiagram 序列化器
├── mindmap-serializer.ts       # mindmap 序列化器
├── state-serializer.ts         # stateDiagram 序列化器
├── architecture-serializer.ts  # architecture 序列化器
├── gantt-serializer.ts         # gantt 序列化器
├── pie-serializer.ts           # pie 序列化器
├── timeline-serializer.ts      # timeline 序列化器
├── quadrant-serializer.ts      # quadrantChart 序列化器
├── xychart-serializer.ts       # xychart 序列化器
└── shared/
    ├── escape-helpers.ts       # 转义辅助函数
    └── format-helpers.ts       # 格式化辅助函数
```

### 核心接口定义

```typescript
// serializer/types.ts
import type { CanvasState, DiagramType, SerializeResult } from '../types.js';

export interface DiagramSerializer<T extends CanvasState = CanvasState> {
  /** 支持的图表类型 */
  readonly diagramType: DiagramType;
  /** 序列化 CanvasState 为 Mermaid 代码 */
  serialize(canvas: T): SerializeResult;
}

// serializer/serializer-registry.ts
export class SerializerRegistry {
  private serializers = new Map<DiagramType, DiagramSerializer>();

  register(serializer: DiagramSerializer): void {
    this.serializers.set(serializer.diagramType, serializer);
  }

  get(diagramType: DiagramType): DiagramSerializer | undefined {
    return this.serializers.get(diagramType);
  }

  serialize(canvas: CanvasState): SerializeResult {
    const serializer = this.serializers.get(canvas.diagramType);
    if (!serializer) {
      return {
        mermaid: '',
        errors: [{ line: 0, column: 0, message: `不支持图表类型: ${canvas.diagramType}`, severity: 'error' }],
      };
    }
    return serializer.serialize(canvas);
  }
}

export const serializerRegistry = new SerializerRegistry();
```

### 入口函数

```typescript
// serializer/index.ts
import { serializerRegistry } from './serializer-registry.js';
import './flowchart-serializer.js';
// ... 注册所有序列化器

export function serializeMermaid(canvas: CanvasState): SerializeResult {
  return serializerRegistry.serialize(canvas);
}
```

## 各序列化器设计

### 1. Flowchart 序列化器（复用现有）

```typescript
export class FlowchartSerializer implements DiagramSerializer<GraphCanvasState> {
  readonly diagramType = 'flowchart' as const;

  serialize(canvas: GraphCanvasState): SerializeResult {
    // 复用现有 serializer.ts 逻辑
    // 输出: flowchart ${direction}\n  节点\n  边
  }
}
```

### 2. Sequence 序列化器

```typescript
export class SequenceSerializer implements DiagramSerializer<GraphCanvasState> {
  readonly diagramType = 'sequenceDiagram' as const;

  serialize(canvas: GraphCanvasState): SerializeResult {
    // 输出格式:
    // sequenceDiagram
    //   participant A as 参与者A
    //   participant B as 参与者B
    //   A->>B: 消息内容
    //   B-->>A: 返回消息
    //   loop 循环条件
    //     A->>B: 循环内消息
    //   end
  }
}
```

### 3. Class 序列化器

```typescript
export class ClassSerializer implements DiagramSerializer<GraphCanvasState> {
  readonly diagramType = 'classDiagram' as const;

  serialize(canvas: GraphCanvasState): SerializeResult {
    // 输出格式:
    // classDiagram
    //   class ClassName {
    //     +publicMethod(): ReturnType
    //     -privateField: Type
    //   }
    //   ClassA <|-- ClassB : inheritance
  }
}
```

### 4. ER 序列化器

```typescript
export class ERSerializer implements DiagramSerializer<GraphCanvasState> {
  readonly diagramType = 'erDiagram' as const;

  serialize(canvas: GraphCanvasState): SerializeResult {
    // 输出格式:
    // erDiagram
    //   ENTITY {
    //     string id PK
    //     string name
    //   }
    //   ENTITY_A ||--o{ ENTITY_B : "has"
  }
}
```

### 5. Mindmap 序列化器

```typescript
export class MindmapSerializer implements DiagramSerializer<GraphCanvasState> {
  readonly diagramType = 'mindmap' as const;

  serialize(canvas: GraphCanvasState): SerializeResult {
    // 输出格式（缩进表达层级）:
    // mindmap
    //   root((根节点))
    //     子节点1
    //       孙节点1
    //     子节点2
  }
}
```

### 6. State 序列化器

```typescript
export class StateSerializer implements DiagramSerializer<GraphCanvasState> {
  readonly diagramType = 'stateDiagram' as const;

  serialize(canvas: GraphCanvasState): SerializeResult {
    // 输出格式:
    // stateDiagram-v2
    //   [*] --> State1
    //   State1 --> State2 : event[guard]/action
    //   State2 --> [*]
  }
}
```

### 7. Architecture 序列化器

```typescript
export class ArchitectureSerializer implements DiagramSerializer<GraphCanvasState> {
  readonly diagramType = 'architecture' as const;

  serialize(canvas: GraphCanvasState): SerializeResult {
    // 输出格式:
    // architecture-beta
    //   group group1[Group Label]
    //   service service1[Service Label]
    //   service1:R --> L:service2 : Label
  }
}
```

### 8-12. 数据图表序列化器

```typescript
// gantt-serializer.ts
export class GanttSerializer implements DiagramSerializer<GanttCanvasState> {
  readonly diagramType = 'gantt' as const;
  serialize(canvas: GanttCanvasState): SerializeResult {
    // 输出格式:
    // gantt
    //   title 项目计划
    //   dateFormat YYYY-MM-DD
    //   section 阶段1
    //   任务1 :done, t1, 2024-01-01, 7d
    //   任务2 :active, t2, after t1, 5d
  }
}

// pie-serializer.ts
export class PieSerializer implements DiagramSerializer<PieCanvasState> {
  readonly diagramType = 'pie' as const;
  serialize(canvas: PieCanvasState): SerializeResult {
    // 输出格式:
    // pie title 标题
    //   "切片1" : 30
    //   "切片2" : 70
  }
}

// timeline-serializer.ts
export class TimelineSerializer implements DiagramSerializer<TimelineCanvasState> {
  readonly diagramType = 'timeline' as const;
  serialize(canvas: TimelineCanvasState): SerializeResult {
    // 输出格式:
    // timeline
    //   title 标题
    //   时间段1 : 事件1 : 事件2
    //   时间段2 : 事件3
  }
}

// quadrant-serializer.ts
export class QuadrantSerializer implements DiagramSerializer<QuadrantCanvasState> {
  readonly diagramType = 'quadrantChart' as const;
  serialize(canvas: QuadrantCanvasState): SerializeResult {
    // 输出格式:
    // quadrantChart
    //   title 标题
    //   x-axis 坐标轴 --> 坐标轴
    //   y-axis 坐标轴 --> 坐标轴
    //   quadrant-1 象限1
    //   quadrant-2 象限2
    //   quadrant-3 象限3
    //   quadrant-4 象限4
    //   点1: [0.3, 0.6]
  }
}

// xychart-serializer.ts
export class XYChartSerializer implements DiagramSerializer<XYChartCanvasState> {
  readonly diagramType = 'xychart' as const;
  serialize(canvas: XYChartCanvasState): SerializeResult {
    // 输出格式:
    // xychart-beta
    //   title "标题"
    //   x-axis [A, B, C]
    //   y-axis "Label" 0 --> 100
    //   line [10, 20, 30]
    //   bar [5, 15, 25]
  }
}
```

## 数据流转

```
用户编辑画布 → CanvasState 更新
  ↓
serializeMermaid(canvas: CanvasState)
  ↓
SerializerRegistry.get(canvas.diagramType) → DiagramSerializer
  ↓
serializer.serialize(canvas) → SerializeResult { mermaid, errors }
  ↓
代码编辑器显示
```

## 向后兼容

现有 `serializeMermaid` 接受 `CanvasState`，重构后 `CanvasState` 变为联合类型。**旧代码不兼容，必须修改**：

```typescript
// 旧调用（不兼容，缺少 diagramType 字段，TypeScript 会报错）
serializeMermaid({ nodes, edges, direction: 'TD' })

// 新调用（必须包含 diagramType）
serializeMermaid({ diagramType: 'flowchart', nodes, edges, direction: 'TD' })
```

**迁移策略**: 所有调用方需补全 `diagramType` 字段。现有 flowchart 调用方补全为 `'flowchart'`。

## 总结检验

- [ ] 12 种图表类型都有对应序列化器
- [ ] 序列化器注册表支持动态注册
- [ ] 每种类型输出正确的 Mermaid 语法
- [ ] 序列化器接口统一
- [ ] 复用现有 flowchart 序列化逻辑
- [ ] 转义处理统一在 shared/escape-helpers.ts
