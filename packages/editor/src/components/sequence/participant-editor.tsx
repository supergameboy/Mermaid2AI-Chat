/**
 * ParticipantEditor — 时序图参与者属性编辑面板
 *
 * 单一职责：编辑参与者名称、类型、所属 Box、links、properties
 *
 * SequenceCanvasState 解耦：
 *   - props 从 MermaidNode 改为 SequenceParticipant（单一数据源，不再双写 nodes/metadata）
 *   - 字段映射：data.label→label、data.participantType→actorType、data.sequenceBoxName→boxId、
 *     data.sequenceLinks→links、data.sequenceProperties→properties
 *   - actorType 选项从 2 种扩展到 8 种（对齐 SequenceActorType）
 */
import { memo } from 'react';
import type { SequenceParticipant, SequenceBoxInfo, SequenceActorType } from '@mermaid2aichat/serializer';

export interface ParticipantEditorProps {
  /** 当前编辑的参与者 */
  participant: SequenceParticipant;
  /** 可用的 Box 列表 */
  boxes: SequenceBoxInfo[];
  /** 更新回调 */
  onUpdate: (data: Partial<SequenceParticipant>) => void;
}

/** 参与者类型选项（覆盖 8 种 SequenceActorType，对齐 mermaid 官方语法） */
const ACTOR_TYPE_OPTIONS: { value: SequenceActorType; label: string }[] = [
  { value: 'participant', label: 'Participant' },
  { value: 'actor', label: 'Actor' },
  { value: 'boundary', label: 'Boundary' },
  { value: 'collections', label: 'Collections' },
  { value: 'control', label: 'Control' },
  { value: 'database', label: 'Database' },
  { value: 'entity', label: 'Entity' },
  { value: 'queue', label: 'Queue' },
];

/** 参与者编辑面板组件 */
export const ParticipantEditor = memo(function ParticipantEditor({
  participant,
  boxes,
  onUpdate,
}: ParticipantEditorProps) {
  const links = participant.links as Record<string, string> | undefined;
  const properties = participant.properties as Record<string, string> | undefined;

  return (
    <div className="panel-content">
      {/* 名称 */}
      <label className="panel-label">
        名称
        <input
          className="panel-input"
          type="text"
          value={participant.label}
          onChange={(e) => onUpdate({ label: e.target.value })}
        />
      </label>

      {/* 参与者类型 */}
      <label className="panel-label">
        类型
        <select
          className="panel-select"
          value={participant.actorType}
          onChange={(e) =>
            onUpdate({ actorType: e.target.value as SequenceActorType })
          }
        >
          {ACTOR_TYPE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
      </label>

      {/* 所属 Box（value=box.id，显示 box.name） */}
      <label className="panel-label">
        所属 Box
        <select
          className="panel-select"
          value={participant.boxId ?? ''}
          onChange={(e) =>
            onUpdate({ boxId: e.target.value || undefined })
          }
        >
          <option value="">（无）</option>
          {boxes.map((box, idx) => (
            <option key={box.id ?? idx} value={box.id ?? `box-${idx}`}>
              {box.name}
            </option>
          ))}
        </select>
      </label>

      {/* Links（JSON 编辑） */}
      <label className="panel-label">
        Links (JSON)
        <textarea
          className="panel-input"
          rows={3}
          value={links ? JSON.stringify(links, null, 2) : '{}'}
          onChange={(e) => {
            try {
              const parsed = JSON.parse(e.target.value);
              onUpdate({ links: parsed });
            } catch {
              // JSON 解析失败时不更新，等待用户修正
            }
          }}
          style={{ fontFamily: 'Consolas, Monaco, monospace', fontSize: 12 }}
        />
      </label>

      {/* Properties（JSON 编辑） */}
      <label className="panel-label">
        Properties (JSON)
        <textarea
          className="panel-input"
          rows={3}
          value={properties ? JSON.stringify(properties, null, 2) : '{}'}
          onChange={(e) => {
            try {
              const parsed = JSON.parse(e.target.value);
              onUpdate({ properties: parsed });
            } catch {
              // JSON 解析失败时不更新
            }
          }}
          style={{ fontFamily: 'Consolas, Monaco, monospace', fontSize: 12 }}
        />
      </label>

      <div className="panel-info">
        <span className="info-label">ID:</span>
        <span className="info-value">{participant.id}</span>
      </div>
    </div>
  );
});
