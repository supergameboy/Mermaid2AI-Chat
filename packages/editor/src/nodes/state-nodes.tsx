/**
 * State 状态节点组件 — 渲染 stateDiagram 的普通状态节点
 *
 * 单一职责：渲染 stateDiagram 普通状态节点（矩形 + 标签）
 *
 * 特殊状态（start/end/fork/join/choice/divider）由 state-special.tsx 中对应的
 * 独立节点类型组件渲染，通过 MermaidNode.type 字段区分（'state-start' 等）。
 * 本组件仅处理 type='state-node' 的普通状态。
 */
import { memo } from 'react';
import { Handle, Position, type NodeProps, type Node } from '@xyflow/react';
import type { ReactFlowNodeData } from '../types.js';

type StateFlowNode = Node<ReactFlowNodeData, 'state-node'>;

const handleStyle = { width: 8, height: 8 };

/** State 普通状态节点组件 */
export const StateNode = memo(({ data, selected }: NodeProps<StateFlowNode>) => {
  const selectedBorder = selected ? '2px solid #1890ff' : '1px solid #333';
  return (
    <div
      style={{
        position: 'relative',
        display: 'inline-block',
        padding: '6px 12px',
        border: selectedBorder,
        borderRadius: 4,
        background: '#fff',
        fontSize: 14,
      }}
    >
      <Handle type="target" position={Position.Top} style={handleStyle} />
      {data.label}
      <Handle type="source" position={Position.Bottom} style={handleStyle} />
    </div>
  );
});

StateNode.displayName = 'StateNode';
