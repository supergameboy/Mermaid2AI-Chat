/**
 * Recognizer 层类型定义 — RecognizedBlock 联合类型
 *
 * 设计文档：docs/design/modular-recognizer-converter-assembler.md
 * 阶段：Stage 2 骨架（接口签名已固化，实现待 Stage 3 接入 flowchart-recognizer）
 *
 * 数据流：jison parse → FlowDB 状态 + 行号映射 → Recognizer → RecognizedBlock[] → Converter
 *
 * block 三分类：
 *   1. 产出型（3 种）— IModelBlockConverter 双向：vertex / edge / subgraph-open
 *   2. 指令型（3 种）— ISideEffectBlockConverter 仅 parse：class-apply / style / linkStyle
 *   3. 全局指令型（6 种）— ISideEffectBlockConverter 仅 parse：classDef / click / direction / title / accTitle / accDescription
 *   4. 格式保留型（2 种）— ISideEffectBlockConverter 仅 parse：comment / blank
 *   5. 结构型（1 种）— ISideEffectBlockConverter 仅 parse：subgraph-close
 */

import type { FlowLabelType } from '../ast/flowchart-ast.js';
import type {
  FlowchartDirection,
  MermaidEdgeStyle,
  MermaidShapeType,
} from '../types.js';

// ============================================================
// 1. Block 类型枚举
// ============================================================

/** flowchart AST 节点块类型枚举（15 种） */
export type FlowchartBlockType =
  | 'vertex'
  | 'edge'
  | 'subgraph-open'
  | 'subgraph-close'
  | 'classDef'
  | 'class-apply'
  | 'style'
  | 'linkStyle'
  | 'click'
  | 'direction'
  | 'title'
  | 'accTitle'
  | 'accDescription'
  | 'comment'
  | 'blank';

// ============================================================
// 2. 识别块基接口
// ============================================================

/** 识别块基接口 */
export interface RecognizedBlock {
  readonly type: FlowchartBlockType;
  /** 原始行号（0-based，对应 rawCode；决策10 方案B 适配器下 jison 不提供行号，可能为 undefined） */
  readonly sourceLine: number | undefined;
  /** 原始行文本（保留格式，用于 Assembler 还原；serialize 方向由 Converter 生成 — 严重-3 决策） */
  readonly rawText: string;
  /**
   * 缩进空格数（与 StackFrame.indent 单位一致，subgraph 嵌套深度 × 2；
   * 由 Recognizer 推断，Assembler 无需换算 — 中等-2 修订）
   */
  readonly indent: number;
}

// ============================================================
// 3. 产出型 block（IModelBlockConverter 双向）
// ============================================================

/** vertex 识别块 */
export interface VertexBlock extends RecognizedBlock {
  readonly type: 'vertex';
  readonly nodeId: string;
  /** 节点标签文本（A[Hello] 中的 Hello，对齐 FlowVertex.text） */
  readonly label: string | undefined;
  /** 标签类型（markdown 标签语法 <|...|>，对齐 FlowVertex.labelType） */
  readonly labelType: FlowLabelType | undefined;
  /** 形状类型（A[] → rect, A() → rounded, 等；对齐 FlowVertex.type / MermaidShapeType） */
  readonly shape: MermaidShapeType | undefined;
  /** 内联样式（vertex 定义时附带的 style 语句，通常为空，对齐 FlowVertex.styles） */
  readonly inlineStyles: readonly string[];
  /** 内联 class（vertex 定义时附带，如 A[Hello]:::className，对齐 FlowVertex.classes） */
  readonly inlineClasses: readonly string[];
  /** 节点方向（vertex 定义时附带，通常为空，方向多由 subgraph 继承，对齐 FlowVertex.dir；类型对齐决策6 data.dir） */
  readonly dir: FlowchartDirection | undefined;
  /** 节点属性（A[|field:value|Hello] 语法，对齐 FlowVertex.props） */
  readonly props: Readonly<Record<string, unknown>> | undefined;
}

/** edge 识别块 */
export interface EdgeBlock extends RecognizedBlock {
  readonly type: 'edge';
  readonly sourceId: string;
  readonly targetId: string;
  /** 行内是否同时定义了 source 顶点（A[Hello] --> B） */
  readonly hasSourceVertexDef: boolean;
  /** 行内是否同时定义了 target 顶点（A --> B[World]） */
  readonly hasTargetVertexDef: boolean;
  /** 边样式（线型 × 箭头头类型，对应 MermaidEdgeStyle） */
  readonly edgeStyle: MermaidEdgeStyle;
  /** 边标签文本（A -->|label| B 中的 label） */
  readonly label: string | undefined;
  /** 标签类型（对齐 FlowEdge.labelType，markdown/string/text 三种；P1-1 修订） */
  readonly labelType: FlowLabelType | undefined;
  /** 边长度（影响布局，A ---|5| B 中的 5） */
  readonly length: number | undefined;
  /** 显式边 ID（用于 linkStyle 索引定位，A ---|edgeId:label| B） */
  readonly edgeId: string | undefined;
  /** 行内 class 简写应用的 class 名列表（A --> B:::className 语法，对齐 FlowEdge.classes；非 class-apply 语法） */
  readonly classNames: readonly string[];
  /**
   * subgraphId 已移到 MermaidEdgeData.subgraphId（P1-6 方案B）。
   * 由 Converter.parseBlock(EdgeBlock, ctx) 时从 ctx.currentParent() 读取栈顶 subgraphId 设置到 MermaidEdgeData.subgraphId。
   * 原因：jison addSubGraph 在子内容解析完后调用（顺序倒置），需 pendingStack 机制回溯包装，
   * subgraphId 在 EdgeBlock 层无法准确推断，放到 MermaidEdgeData 由 Converter 在 parse 时设置更准确。
   * 详见决策11 pendingStack 机制。
   */
}

/** subgraph 开启块 */
export interface SubgraphOpenBlock extends RecognizedBlock {
  readonly type: 'subgraph-open';
  readonly subgraphId: string;
  /** subgraph 标题（无显式标题时为空字符串，Converter 序列化时若 title 为空则输出 `subgraph id` 不带 [title]） */
  readonly title: string;
  readonly classNames: readonly string[];
  readonly hasExplicitDir: boolean;
  /** subgraph 方向（对齐 FlowSubGraph.dir，类型对齐决策6 data.dir） */
  readonly dir: FlowchartDirection | undefined;
}

/** subgraph 关闭块（结构型，归入副作用型分类，仅 parse 方向 — 严重-1 修订） */
export interface SubgraphCloseBlock extends RecognizedBlock {
  readonly type: 'subgraph-close';
  /** 关闭的 subgraph ID（与对应 SubgraphOpenBlock.subgraphId 匹配，用于 LIFO 校验） */
  readonly subgraphId: string;
}

// ============================================================
// 4. 指令型 block（ISideEffectBlockConverter 仅 parse，通过 ctx.updateNode/updateEdge 应用副作用）
// ============================================================

/**
 * class 应用块（class nodeId className 或 class A,B,C className）
 * mermaid idString 支持 COMMA（flow.jison:597），Recognizer 从 idString 拆分为 nodeIds
 */
export interface ClassApplyBlock extends RecognizedBlock {
  readonly type: 'class-apply';
  /** 目标节点 ID 列表（从 idString 按 COMMA 拆分，可能多个） */
  readonly nodeIds: readonly string[];
  /** 应用的 class 名 */
  readonly className: string;
}

/**
 * 节点样式块（style nodeId fill:#fff，支持多目标 style A,B fill:#fff）
 * mermaid idString 支持 COMMA，Recognizer 从 idString 拆分为 nodeIds
 */
export interface StyleBlock extends RecognizedBlock {
  readonly type: 'style';
  /** 目标节点 ID 列表（从 idString 按 COMMA 拆分，可能多个） */
  readonly nodeIds: readonly string[];
  /** 样式字符串列表（原始格式，Converter parse 时通过 ctx.updateNode 应用到 MermaidNodeData.styles） */
  readonly styles: readonly string[];
}

/**
 * linkStyle 目标边标识（判别联合）
 * 证据：mermaid jison 只支持 default 和数字索引列表，不支持 edgeId
 * 见 flow.jison:562-575 linkStyleStatement 规则
 */
export type LinkStyleTarget =
  | { kind: 'default' }
  | { kind: 'indices'; indices: readonly number[] };

/**
 * 边样式块
 * - linkStyle default stroke:#f00
 * - linkStyle 0,1,2 stroke:#f00
 * - linkStyle 0 interpolate basis stroke:#f00
 */
export interface LinkStyleBlock extends RecognizedBlock {
  readonly type: 'linkStyle';
  /** 目标边标识（判别联合，编译器保证分支覆盖；中等-1 修订） */
  readonly target: LinkStyleTarget;
  /** 样式字符串列表（原始格式，Converter parse 时通过 ctx.updateEdge 应用到 MermaidEdgeData.styles） */
  readonly styles: readonly string[];
  /** 插值方式（对齐 INTERPOLATE 语法，如 linkStyle 0 interpolate basis stroke:#f00；关键修正-1 新增） */
  readonly interpolate: string | undefined;
  /** 动画（对齐 ANIMATE 语法，如 linkStyle 0 animate true；与 MermaidEdgeData.animate 同类型） */
  readonly animate: boolean | 'fast' | 'slow' | undefined;
}

// ============================================================
// 5. 全局指令型 block（ISideEffectBlockConverter 仅 parse，通过 ctx.metadataCollector 累积）
// ============================================================

/** classDef 定义块（classDef className fill:#fff,stroke:#000） */
export interface ClassDefBlock extends RecognizedBlock {
  readonly type: 'classDef';
  readonly className: string;
  /** 样式字符串列表（原始格式，对齐 FlowClassDefInfo.styles，如 ["fill:#fff", "stroke:#000"]） */
  readonly styles: readonly string[];
  /** 文本样式字符串列表（color 相关，对齐 FlowClassDefInfo.textStyles） */
  readonly textStyles: readonly string[];
}

/** click 事件块（click nodeId callback "tooltip" / click nodeId href "url"） */
export interface ClickBlock extends RecognizedBlock {
  readonly type: 'click';
  readonly nodeId: string;
  /** 回调函数名 */
  readonly functionName: string | undefined;
  /** 回调函数参数 */
  readonly functionArgs: string | undefined;
  /** href 链接 */
  readonly link: string | undefined;
  /** 链接 target */
  readonly linkTarget: string | undefined;
  /** tooltip */
  readonly tooltip: string | undefined;
}

/** 方向块（direction TB） */
export interface DirectionBlock extends RecognizedBlock {
  readonly type: 'direction';
  readonly dir: FlowchartDirection;
}

/** 图表标题块（title xxx） */
export interface TitleBlock extends RecognizedBlock {
  readonly type: 'title';
  readonly title: string;
}

/** 无障碍标题块（accTitle: xxx） */
export interface AccTitleBlock extends RecognizedBlock {
  readonly type: 'accTitle';
  readonly accTitle: string;
}

/** 无障碍描述块（accDescription: xxx） */
export interface AccDescriptionBlock extends RecognizedBlock {
  readonly type: 'accDescription';
  readonly accDescription: string;
}

// ============================================================
// 6. 格式保留型 block（ISideEffectBlockConverter 仅 parse，无副作用，Assembler 原样输出 rawText）
// ============================================================

/** 注释块（%% comment） */
export interface CommentBlock extends RecognizedBlock {
  readonly type: 'comment';
  /** 注释内容（不含 %% 前缀，Assembler 输出时还原） */
  readonly text: string;
}

/** 空行块 */
export interface BlankBlock extends RecognizedBlock {
  readonly type: 'blank';
}

// ============================================================
// 7. 识别结果联合类型
// ============================================================

/** 识别结果（联合类型，15 种 block） */
export type FlowchartRecognizedBlock =
  | VertexBlock
  | EdgeBlock
  | SubgraphOpenBlock
  | SubgraphCloseBlock
  | ClassDefBlock
  | ClassApplyBlock
  | StyleBlock
  | LinkStyleBlock
  | ClickBlock
  | DirectionBlock
  | TitleBlock
  | AccTitleBlock
  | AccDescriptionBlock
  | CommentBlock
  | BlankBlock;
