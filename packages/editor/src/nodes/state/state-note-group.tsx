/**
 * StateNoteGroup 节点组件 — 渲染 stateDiagram note 的内部容器
 *
 * 单一职责：为 state-note 子节点提供一个透明容器，承载 React Flow Parent Node 关系。
 * 该节点是解析器为 note 位置（left/right of）创建的内部渲染节点，不参与用户编辑。
 *
 * 数据流:
 *   MermaidNode (type='state-note-group') → StateNoteGroupComponent
 *     → 透明容器（无边框/无标题/无 Handle），子 note 节点相对其定位
 */

import { memo } from 'react';
import type { NodeProps, Node } from '@xyflow/react';
import type { ReactFlowNodeData } from '../../types.js';

/** React Flow 节点类型，data 为 ReactFlowNodeData */
export type StateNoteGroupFlowNode = Node<ReactFlowNodeData, 'state-note-group'>;

/** StateNoteGroup 节点组件 — 透明内部容器 */
export const StateNoteGroupComponent = memo(function StateNoteGroupComponent({
  data,
}: NodeProps<StateNoteGroupFlowNode>) {
  return (
    <div
      className="state-note-group"
      style={{
        width: '100%',
        height: '100%',
        minWidth: 160,
        minHeight: 80,
        position: 'relative',
        boxSizing: 'border-box',
        pointerEvents: 'none',
      }}
      data-label={data.label}
    />
  );
});

StateNoteGroupComponent.displayName = 'StateNoteGroup';
