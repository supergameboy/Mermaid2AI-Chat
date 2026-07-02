/**
 * sequence 序列化器 — 参与者序列化
 *
 * 单一职责：将 SequenceParticipant[] 序列化为 Mermaid participant/actor 代码
 *
 * 输出格式:
 *   - "participant A as Alice\n"
 *   - "actor B\n"
 *   - "boundary C\n"
 *   - "box rgba(255,0,0,0.2) BoxName\n  participant A\n  participant B\nend\n"
 */

import type { SequenceParticipant, SequenceBoxInfo, SequenceActorType } from '../../types.js';

/** 参与者类型 → 关键字（SequenceActorType 字面量与关键字一致） */
const PARTICIPANT_KEYWORD: Record<SequenceActorType, string> = {
  'actor': 'actor',
  'participant': 'participant',
  'boundary': 'boundary',
  'collections': 'collections',
  'control': 'control',
  'database': 'database',
  'entity': 'entity',
  'queue': 'queue',
};

/**
 * 序列化参与者
 *
 * @param participants - 参与者列表（单一数据源）
 * @param boxes - Box 分组列表
 * @returns 序列化后的代码行数组
 */
export function serializeParticipants(
  participants: SequenceParticipant[],
  boxes: SequenceBoxInfo[],
): string[] {
  const lines: string[] = [];

  // 按 box 分组：先输出 box 内的参与者，再输出无 box 的参与者
  const boxedActorKeys = new Set<string>();
  for (const box of boxes) {
    for (const key of box.actorKeys) {
      boxedActorKeys.add(key);
    }
  }

  // 输出 box 分组
  for (const box of boxes) {
    const colorPart = box.color && box.color !== 'transparent' ? ` ${box.color}` : '';
    const namePart = box.name ? ` ${box.name}` : '';
    lines.push(`box${colorPart}${namePart}`);

    for (const actorKey of box.actorKeys) {
      const participant = participants.find((p) => p.id === actorKey);
      if (participant) {
        lines.push(`  ${serializeSingleParticipant(participant)}`);
      }
    }

    lines.push('end');
    lines.push('');
  }

  // 输出无 box 的参与者
  for (const participant of participants) {
    if (!boxedActorKeys.has(participant.id)) {
      // 跳过消息派生的参与者（非显式声明）
      // explicitlyDeclared === false 表示从消息引用派生，不应输出 participant 声明
      // undefined（UI 创建或旧数据）默认视为显式，正常输出
      if (participant.explicitlyDeclared === false) continue;
      lines.push(serializeSingleParticipant(participant));
    }
  }

  if (participants.length > 0) {
    lines.push('');
  }

  return lines;
}

/** 序列化单个参与者 */
function serializeSingleParticipant(participant: SequenceParticipant): string {
  const keyword = PARTICIPANT_KEYWORD[participant.actorType];
  const label = participant.label;
  const hasAlias = label && label !== participant.id;

  if (hasAlias) {
    return `${keyword} ${participant.id} as ${label}`;
  }
  return `${keyword} ${participant.id}`;
}
