# 模块B — 解析器架构（多类型解析）

## 模块信息

- **所属批次**: 第一批
- **开始时间**: 2026-06-20 15:15:00
- **职责**: 将 Mermaid 代码解析为对应类型的 CanvasState，支持 12 种图表类型
- **关键文件**: `packages/serializer/src/parser/` 目录

## L1 设计分析

### 核心设计问题

1. **解析器分发**: 如何根据 Mermaid 代码自动识别图表类型并选择对应解析器？
2. **库支持与自定义解析器统一**: 7 种库支持 + 5 种自定义解析器如何统一接口？
3. **AST 映射差异**: 不同图表类型的 AST 结构差异大，如何映射到统一的 CanvasState？

## 设计方案：策略模式 + 注册表

### 解析器架构

```
parseMermaid(source)
  → detectDiagramType(source)  // 自动检测图表类型
  → ParserRegistry.get(diagramType)  // 从注册表获取解析器
  → parser.parse(source)  // 执行解析
  → CanvasState（对应子类型）
```

### 文件清单

```
packages/serializer/src/parser/
├── index.ts                    # parseMermaid 入口 + detectDiagramType 封装
├── parser-registry.ts          # 解析器注册表
├── types.ts                    # Parser 接口定义
├── flowchart-parser.ts         # flowchart 解析器（复用现有逻辑）
├── sequence-parser.ts          # sequenceDiagram 解析器
├── class-parser.ts             # classDiagram 解析器
├── er-parser.ts                # erDiagram 解析器
├── mindmap-parser.ts           # mindmap 解析器
├── state-parser.ts             # stateDiagram 解析器（自定义）
├── architecture-parser.ts      # architecture 解析器（自定义）
├── gantt-parser.ts             # gantt 解析器
├── pie-parser.ts               # pie 解析器
├── timeline-parser.ts          # timeline 解析器（自定义）
├── quadrant-parser.ts          # quadrantChart 解析器（自定义）
├── xychart-parser.ts           # xychart 解析器（自定义）
└── shared/
    ├── ast-helpers.ts          # AST 辅助函数
    └── diagnostic-collector.ts # 诊断信息收集器
```

### 核心接口定义

```typescript
// parser/types.ts
import type { CanvasState, DiagramType, ParseError } from '../types.js';

export interface DiagramParser<T extends CanvasState = CanvasState> {
  /** 支持的图表类型 */
  readonly diagramType: DiagramType;
  /** 解析 Mermaid 代码为对应 CanvasState */
  parse(source: string, options?: { errorCollector?: ErrorCollector }): ParseResult<T>;
}

export interface ParseResult<T extends CanvasState> {
  success: boolean;
  canvas: T;
  errors: ParseError[];
}

// parser/parser-registry.ts
export class ParserRegistry {
  private parsers = new Map<DiagramType, DiagramParser>();

  register(parser: DiagramParser): void {
    this.parsers.set(parser.diagramType, parser);
  }

  get(diagramType: DiagramType): DiagramParser | undefined {
    return this.parsers.get(diagramType);
  }

  parse(source: string, options?: { diagramType?: DiagramType; errorCollector?: ErrorCollector }): ParseResult<CanvasState> {
    // 优先使用传入的 diagramType，否则自动检测
    const diagramType = options?.diagramType ?? detectDiagramType(source);
    if (!diagramType) {
      return {
        success: false,
        canvas: { diagramType: 'flowchart', nodes: [], edges: [], direction: 'TD' },
        errors: [{ line: 0, column: 0, message: '无法识别图表类型', severity: 'error' }],
      };
    }
    const parser = this.parsers.get(diagramType);
    if (!parser) {
      return {
        success: false,
        canvas: { diagramType, nodes: [], edges: [], direction: 'TD' } as CanvasState,
        errors: [{ line: 0, column: 0, message: `不支持图表类型: ${diagramType}`, severity: 'error' }],
      };
    }
    return parser.parse(source, { errorCollector: options?.errorCollector });
  }
}

// 全局注册表实例
export const parserRegistry = new ParserRegistry();
```

### 入口函数

```typescript
// parser/index.ts
import { parserRegistry } from './parser-registry.js';
// 注册所有解析器
import './flowchart-parser.js';
import './sequence-parser.js';
// ... 注册所有解析器

export interface ParseMermaidOptions {
  /** 预先确定的图表类型（跳过自动检测，避免重复调用 detectDiagramType） */
  diagramType?: DiagramType;
  /** 错误收集器 */
  errorCollector?: ErrorCollector;
}

export function parseMermaid(
  source: string,
  options?: ParseMermaidOptions
): ParseResult {
  return parserRegistry.parse(source, options);
}
```

## 各解析器设计

### 1. Flowchart 解析器（复用现有）

```typescript
// flowchart-parser.ts
export class FlowchartParser implements DiagramParser<GraphCanvasState> {
  readonly diagramType = 'flowchart' as const;

  parse(source: string, errorCollector?: ErrorCollector): ParseResult<GraphCanvasState> {
    // 复用现有 parser.ts 逻辑
    // 输出 GraphCanvasState { diagramType: 'flowchart', nodes, edges, direction }
  }
}
parserRegistry.register(new FlowchartParser());
```

### 2. Sequence 解析器（库支持）

```typescript
// sequence-parser.ts
export class SequenceParser implements DiagramParser<GraphCanvasState> {
  readonly diagramType = 'sequenceDiagram' as const;

  parse(source: string, errorCollector?: ErrorCollector): ParseResult<GraphCanvasState> {
    // 1. 调用 @crafter/mermaid-parser parse() 获取 SequenceAST
    // 2. participants → MermaidNode[]（shape: 'rect', participantType, 水平排列）
    // 3. messages → MermaidEdge[]（messageType, sequence 顺序）
    // 4. blocks/notes → GraphMetadata
    // 5. 布局：参与者水平排列，消息按 sequence 垂直排列
  }
}
```

### 3. Class 解析器（库支持）

```typescript
// class-parser.ts
export class ClassParser implements DiagramParser<GraphCanvasState> {
  readonly diagramType = 'classDiagram' as const;

  parse(source: string): ParseResult<GraphCanvasState> {
    // 1. 调用库获取 ClassAST
    // 2. classes → MermaidNode[]（shape: 'rect', members: ClassMember[]）
    // 3. relations → MermaidEdge[]（relationType: ClassRelationType）
    // 4. namespaces → GraphMetadata
    // 5. 布局：dagre 布局
  }
}
```

### 4. ER 解析器（库支持）

```typescript
// er-parser.ts
export class ERParser implements DiagramParser<GraphCanvasState> {
  readonly diagramType = 'erDiagram' as const;

  parse(source: string): ParseResult<GraphCanvasState> {
    // 1. 调用库获取 ERAST
    // 2. entities → MermaidNode[]（shape: 'rect', attributes: NodeAttribute[]）
    // 3. relations → MermaidEdge[]（cardinality: { from, to }）
    // 4. 布局：dagre 布局
  }
}
```

### 5. Mindmap 解析器（库支持）

```typescript
// mindmap-parser.ts
export class MindmapParser implements DiagramParser<GraphCanvasState> {
  readonly diagramType = 'mindmap' as const;

  parse(source: string): ParseResult<GraphCanvasState> {
    // 1. 调用库获取 MindmapAST
    // 2. 递归遍历 root → MermaidNode[]（parentId 表达树结构）
    // 3. 无 edges（树结构通过 parentId 表达）
    // 4. 布局：径向树布局（dagre 支持树布局）
  }
}
```

### 6. State 解析器（自定义）

```typescript
// state-parser.ts
export class StateParser implements DiagramParser<GraphCanvasState> {
  readonly diagramType = 'stateDiagram' as const;

  parse(source: string): ParseResult<GraphCanvasState> {
    // 1. 自定义解析 stateDiagram-v2 语法
    // 2. 状态 → MermaidNode[]（nodeKind: start/end/fork/join/choice/normal）
    // 3. 转换 → MermaidEdge[]（label: 事件[守卫]/动作）
    // 4. 布局：dagre 布局
  }
}
```

### 7. Architecture 解析器（自定义）

```typescript
// architecture-parser.ts
export class ArchitectureParser implements DiagramParser<GraphCanvasState> {
  readonly diagramType = 'architecture' as const;

  parse(source: string): ParseResult<GraphCanvasState> {
    // 1. 自定义解析 architecture 语法
    // 2. 组件 → MermaidNode[]（shape: 'rect'/'rounded'）
    // 3. 关系 → MermaidEdge[]
    // 4. groups → GraphMetadata
    // 5. 布局：dagre 布局
  }
}
```

### 8-12. 数据图表解析器

```typescript
// gantt-parser.ts（库支持）
export class GanttParser implements DiagramParser<GanttCanvasState> {
  readonly diagramType = 'gantt' as const;
  parse(source: string): ParseResult<GanttCanvasState> {
    // 调用库获取 GanttAST → GanttCanvasState
  }
}

// pie-parser.ts（库支持）
export class PieParser implements DiagramParser<PieCanvasState> {
  readonly diagramType = 'pie' as const;
  parse(source: string): ParseResult<PieCanvasState> {
    // 调用库获取 PieAST → PieCanvasState
  }
}

// timeline-parser.ts（自定义）
export class TimelineParser implements DiagramParser<TimelineCanvasState> {
  readonly diagramType = 'timeline' as const;
  parse(source: string): ParseResult<TimelineCanvasState> {
    // 自定义解析 timeline 语法
  }
}

// quadrant-parser.ts（自定义）
export class QuadrantParser implements DiagramParser<QuadrantCanvasState> {
  readonly diagramType = 'quadrantChart' as const;
  parse(source: string): ParseResult<QuadrantCanvasState> {
    // 自定义解析 quadrantChart 语法
  }
}

// xychart-parser.ts（自定义）
export class XYChartParser implements DiagramParser<XYChartCanvasState> {
  readonly diagramType = 'xychart' as const;
  parse(source: string): ParseResult<XYChartCanvasState> {
    // 自定义解析 xychart-beta 语法
  }
}
```

## detectDiagramType 实现

```typescript
// 优先使用库的 detectDiagramType，回退到自定义检测
import { detectDiagramType as libDetect } from '@crafter/mermaid-parser';

export function detectDiagramType(source: string): DiagramType | null {
  // 1. 尝试库检测
  const libResult = libDetect(source);
  if (libResult) {
    const mapped = mapLibTypeToDiagramType(libResult);
    if (mapped) return mapped;
  }

  // 2. 自定义检测（state/timeline/quadrant/xychart/architecture）
  const trimmed = source.trim();
  const firstLine = trimmed.split('\n')[0].trim();

  if (firstLine.startsWith('stateDiagram')) return 'stateDiagram';
  if (firstLine.startsWith('timeline')) return 'timeline';
  if (firstLine.startsWith('quadrantChart')) return 'quadrantChart';
  if (firstLine.startsWith('xychart')) return 'xychart';
  if (firstLine.startsWith('architecture')) return 'architecture';

  return null;
}

function mapLibTypeToDiagramType(libType: string): DiagramType | null {
  const map: Record<string, DiagramType> = {
    'flowchart': 'flowchart',
    'sequence': 'sequenceDiagram',
    'class': 'classDiagram',
    'er': 'erDiagram',
    'pie': 'pie',
    'gantt': 'gantt',
    'mindmap': 'mindmap',
    'state': 'stateDiagram',
  };
  return map[libType] ?? null;  // 未知类型返回 null，交由自定义检测处理
}
```

## 数据流转

```
用户输入 Mermaid 代码
  ↓
parseMermaid(source)
  ↓
detectDiagramType(source) → DiagramType
  ↓
ParserRegistry.get(diagramType) → DiagramParser
  ↓
parser.parse(source) → ParseResult<对应 CanvasState 子类型>
  ↓
返回给画布渲染
```

## 总结检验

- [ ] 12 种图表类型都有对应解析器
- [ ] 解析器注册表支持动态注册
- [ ] detectDiagramType 覆盖所有 12 种类型
- [ ] 库支持类型复用 @crafter/mermaid-parser
- [ ] 自定义解析器覆盖 5 种缺失类型
- [ ] 解析结果为判别联合类型 CanvasState
- [ ] 错误处理统一通过 ErrorCollector
