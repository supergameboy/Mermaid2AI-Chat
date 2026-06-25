/**
 * Architecture Junction 属性面板
 *
 * 单一职责：编辑 architecture junction 节点的 id
 *
 * junction 是连接汇聚点，只有 id 一个可编辑字段
 */

import type { MermaidNode } from '@mermaid2aichat/serializer';

export interface ArchitectureJunctionPanelProps {
  /** 当前编辑的 junction 节点 */
  node: MermaidNode;
  /** 节点删除回调 */
  onDelete: () => void;
}

/** Architecture Junction 属性面板 */
export function ArchitectureJunctionPanel({ node, onDelete }: ArchitectureJunctionPanelProps) {
  return (
    <div className="arch-junction-panel" style={{ padding: 'var(--space-3)', display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
      <h3 style={{ margin: 0, fontSize: 'var(--text-base)', fontWeight: 600 }}>Junction 属性</h3>

      {/* ID（只读） */}
      <label style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
        <span style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>ID</span>
        <input
          type="text"
          value={node.id}
          readOnly
          style={{ padding: 'var(--space-2) var(--space-3)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-sm)', background: 'var(--color-bg-muted)' }}
        />
      </label>

      <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginTop: 'var(--space-1)' }}>
        Junction 是连接汇聚点，用于多条边的交汇。
      </div>

      {/* 删除按钮 */}
      <button
        type="button"
        onClick={onDelete}
        style={{
          padding: '6px var(--space-4)',
          border: '1px solid var(--color-destructive)',
          borderRadius: 'var(--radius-sm)',
          background: 'var(--color-bg)',
          color: 'var(--color-destructive)',
          cursor: 'pointer',
          marginTop: 'var(--space-2)',
        }}
      >
        删除 Junction
      </button>
    </div>
  );
}
