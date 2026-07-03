/**
 * ParticipantRow — 时序图参与者行（顶部参与者框 + 底部镜像 actor）
 *
 * 单一职责：渲染单个参与者框，包含图标和名称，支持点击选中和双击编辑
 *
 * B3.3 改造（v9）：
 *   - props 从固定坐标（x）改为 layout prop（ActorLayout，含 x/y/width/height/centerX/centerY/bottomY）
 *   - mirrorActors=true 时渲染顶部 + 底部镜像两组（P1-4 修复对齐官方 drawActors(isFooter=true)）
 *   - 删除原 PARTICIPANT_TOP_Y/PARTICIPANT_HEIGHT/PARTICIPANT_WIDTH 常量依赖（已被 layout 取代）
 */
import { memo } from 'react';
import type { SequenceParticipant, SequenceActorType } from '@mermaid2aichat/serializer';
import type { ActorLayout } from './sequence-layout.js';

interface ParticipantRowProps {
  /** 参与者数据（业务数据源，用于 label/actorType） */
  participant: SequenceParticipant;
  /** 参与者布局（来自 layout.actors.get(id)，含 x/y/width/height/centerX/centerY/bottomY） */
  layout: ActorLayout;
  /** 是否渲染底部镜像 actor（来自 SEQUENCE_LAYOUT_CONFIG.mirrorActors） */
  mirrorActors: boolean;
  /** 是否被选中 */
  selected: boolean;
  /** 点击选中回调 */
  onSelect: (id: string) => void;
  /** 双击编辑回调 */
  onEdit: (id: string) => void;
  /** 连接点 mousedown 回调（拖拽连线发起，仅顶部 actor 渲染连接点；undefined 时不渲染） */
  onConnectionStart?: (participantId: string, clientX: number, clientY: number) => void;
}

/** 参与者类型 → 图标映射（覆盖 8 种 SequenceActorType） */
const PARTICIPANT_ICONS: Record<SequenceActorType, string> = {
  actor: '👤',
  participant: '📦',
  boundary: '🎯',
  collections: '📚',
  control: '🎮',
  database: '🗄️',
  entity: '🔷',
  queue: '📥',
};

/** 连接点配置：undefined 表示不渲染连接点（底部 mirror） */
interface ConnectionHandle {
  participantId: string;
  onMousedown: (participantId: string, clientX: number, clientY: number) => void;
}

/** 单个参与者框渲染（顶部 actor 与底部镜像共用） */
function renderActorBox(
  layout: ActorLayout,
  label: string | undefined,
  icon: string,
  selected: boolean,
  onClick: (e: React.MouseEvent) => void,
  onDoubleClick: (e: React.MouseEvent) => void,
  translateY: number,
  /** 连接点配置：undefined 表示不渲染连接点（底部 mirror） */
  connectionHandle?: ConnectionHandle,
) {
  return (
    <g
      transform={`translate(${layout.x}, ${translateY})`}
      style={{ cursor: 'pointer' }}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
    >
      <rect
        x={0}
        y={0}
        width={layout.width}
        height={layout.height}
        rx={4}
        ry={4}
        style={{
          fill: selected
            ? 'var(--seq-participant-selected-fill)'
            : 'var(--seq-participant-fill)',
          stroke: selected
            ? 'var(--seq-participant-selected-stroke)'
            : 'var(--seq-participant-stroke)',
        }}
        strokeWidth={selected ? 2 : 1}
      />
      <text
        x={layout.width / 2}
        y={layout.height / 2}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={14}
        fontWeight={600}
        style={{ fill: 'var(--seq-participant-text)' }}
      >
        <tspan dx={-8}>{icon}</tspan>
        <tspan dx={4}>{label}</tspan>
      </text>
      {/* 连接点 circle（仅顶部 actor 渲染，P2-9 修复：底部 mirror 传 undefined） */}
      {connectionHandle && (
        <circle
          cx={layout.width / 2}
          cy={0}
          r={6}
          style={{
            fill: 'var(--seq-connection-point-fill)',
            stroke: 'var(--seq-connection-point-stroke)',
            cursor: 'crosshair',
          }}
          strokeWidth={2}
          onMouseDown={(e) => {
            e.stopPropagation(); // 阻止冒泡到 onClick
            connectionHandle.onMousedown(
              connectionHandle.participantId,
              e.clientX,
              e.clientY,
            );
          }}
        />
      )}
    </g>
  );
}

/** 参与者框组件 */
export const ParticipantRow = memo(function ParticipantRow({
  participant,
  layout,
  mirrorActors,
  selected,
  onSelect,
  onEdit,
  onConnectionStart,
}: ParticipantRowProps) {
  const icon = PARTICIPANT_ICONS[participant.actorType] ?? '📦';
  const label = participant.label;

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onSelect(participant.id);
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onEdit(participant.id);
  };

  // 连接点配置：仅顶部 actor 渲染（onConnectionStart 由画布提供；底部 mirror 不渲染）
  const topConnectionHandle =
    onConnectionStart === undefined
      ? undefined
      : { participantId: participant.id, onMousedown: onConnectionStart };

  return (
    <>
      {/* 顶部 actor：传入 connectionHandle（若启用拖拽连线） */}
      {renderActorBox(
        layout,
        label,
        icon,
        selected,
        handleClick,
        handleDoubleClick,
        layout.y,
        topConnectionHandle,
      )}
      {/* 底部镜像 actor（仅 mirrorActors=true 时渲染，对齐官方 drawActors(isFooter=true)；不渲染连接点） */}
      {mirrorActors &&
        renderActorBox(layout, label, icon, selected, handleClick, handleDoubleClick, layout.bottomY)}
    </>
  );
});
