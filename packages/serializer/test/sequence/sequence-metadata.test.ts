/**
 * B1 标准形式识别闭环 — yaml metadata 解析行为验证
 *
 * 测试用例编号: TC-B1-001 / TC-B1-002 / TC-B1-003
 * 关联设计: docs/design/fractal-design-20260701-sequence重新设计/fractal-design-20260701-sequence重新设计-B1-标准形式识别闭环.md
 *
 * 验证目标:
 *   - TC-B1-001: 参与者带 metadata 解析（yaml.load 完整支持 type/alias/多行/数组）
 *   - TC-B1-002: 参与者无 metadata 使用默认值 type='participant'
 *   - TC-B1-003: 非法 yaml metadata try-catch 返回默认值（对齐官方 sequenceDb.addActor 行为）
 *
 * jison 语法约束:
 *   - ACTOR token 后必须紧跟 `@{`（中间不能有空格）：`participant A@{...}` ✓ / `participant A @{...}` ✗
 *   - CONFIG_CONTENT 规则 `[^\}]+` 限制：metadata 内容不能含 `}`（不支持嵌套对象）
 *   - 支持多行 yaml metadata 和数组语法（不含 `}`）
 *
 * YAML 语法约束（关键）:
 *   - 单行多字段不能用逗号分隔（非法 yaml）：`type: 'queue', alias: 'My Queue'` ✗ 抛异常
 *   - 多行 mapping 续行必须无缩进（同级别）：`type: 'queue'\nalias: 'My Queue'` ✓
 *   - 续行有缩进会被解析为嵌套 mapping（非法）：`type: 'queue'\n    alias: 'My Queue'` ✗ 抛异常
 *   - 数组 flow 语法 `[a, b, c]` 在单行内合法（不含 `}`）
 *
 * 设计偏差说明（TC-B1-001 输入修正）:
 *   测试用例.md TC-B1-001 输入为 `participant A @{type: 'queue', alias: 'My Queue'}`，描述为"同时解析 type 和 alias"。
 *   但 (1) `A @{...}` 含空格导致 jison 语法错误；
 *       (2) 逗号分隔的 mapping `type: 'queue', alias: 'My Queue'` 是非法 yaml（yaml.load 抛 "bad indentation" 异常）。
 *   yaml 规范要求多字段 mapping 用换行分隔（多行无缩进）。本测试修正为多行无缩进格式。
 *   此偏差为测试输入描述不精确（P3 非业务代码偏差），待测试用例.md 同步修订。
 *
 * 设计偏差说明（TC-B1-003 输入修正）:
 *   测试用例.md TC-B1-003 输入为 `participant A @{invalid yaml}`，描述为"非法 yaml 语法"。
 *   但 (1) `A @{...}` 含空格导致 jison 语法错误（非 yaml 异常）；
 *       (2) `invalid yaml` 作为 yaml 字符串是合法的（yaml.load 返回字符串），不会触发 yaml 异常路径。
 *   本测试使用真正非法的 yaml 语法（缺逗号）触发 YAMLException，验证 try-catch 行为。
 *
 * Red 阶段预期（B1 修复前，原正则实现）:
 *   - TC-B1-001 单字段 (type/alias): 原正则能解析，通过（回归测试）
 *   - TC-B1-001 多行/数组: 原正则能解析 type/alias（不依赖 yaml 语法），通过（回归测试）
 *   - TC-B1-002: 原实现已返回默认值 'participant'，通过
 *   - TC-B1-003: 原正则宽松匹配缺逗号 yaml 解析为 type='queue'（非默认值），测试失败 ← 真正的 Red
 */
import { describe, it, expect } from 'vitest';
import { parseSequence } from '../../src/parser/sequence/sequence-parser.js';

describe('Sequence metadata 解析行为验证', () => {
  describe('TC-B1-001: 参与者带 metadata 解析', () => {
    it('应解析 type 字段', () => {
      const code = `sequenceDiagram
    participant A@{type: 'queue'}`;

      const result = parseSequence(code);

      expect(result.success).toBe(true);
      const participant = result.canvas.participants[0];
      expect(participant).toBeDefined();
      expect(participant?.actorType).toBe('queue');
    });

    it('应解析 alias 字段（alias 透传到 description）', () => {
      const code = `sequenceDiagram
    participant A@{alias: 'My Queue'}`;

      const result = parseSequence(code);

      expect(result.success).toBe(true);
      const participant = result.canvas.participants[0];
      expect(participant).toBeDefined();
      // alias 字段透传到 actor.description（当 description 未显式设置时）
      expect(participant?.label).toBe('My Queue');
    });

    it('应同时解析 type 和 alias（多行 yaml）', () => {
      // yaml 规范：多字段 mapping 必须用换行分隔（无缩进），逗号分隔是非法 yaml
      const code = `sequenceDiagram
    participant A@{type: 'queue'
alias: 'My Queue'}`;

      const result = parseSequence(code);

      expect(result.success).toBe(true);
      const participant = result.canvas.participants[0];
      expect(participant).toBeDefined();
      expect(participant?.actorType).toBe('queue');
      expect(participant?.label).toBe('My Queue');
    });

    it('应支持 yaml 数组语法（多行 type + tags 数组）', () => {
      // 验证点 (3): 完整 yaml 语法支持（数组）
      // jison CONFIG_CONTENT 不允许 `}`，故不支持嵌套对象，但支持数组（[a, b, c] 不含 `}`）
      const code = `sequenceDiagram
    participant A@{type: 'queue'
tags: [a, b, c]}`;

      const result = parseSequence(code);

      expect(result.success).toBe(true);
      const participant = result.canvas.participants[0];
      expect(participant).toBeDefined();
      expect(participant?.actorType).toBe('queue');
    });
  });

  describe('TC-B1-002: 参与者无 metadata 默认值', () => {
    it('应处理无 metadata 的参与者，使用默认值 type=participant', () => {
      const code = `sequenceDiagram
    participant A`;

      const result = parseSequence(code);

      expect(result.success).toBe(true);
      const participant = result.canvas.participants[0];
      expect(participant).toBeDefined();
      // 验证点 (1) 无 metadata 不报错 (2) type 默认值 'participant'
      expect(participant?.actorType).toBe('participant');
    });
  });

  describe('TC-B1-003: 非法 metadata try-catch 返回默认值', () => {
    it('应处理非法 yaml metadata，try-catch 捕获异常返回默认值', () => {
      // 设计偏差修正：原测试用例.md 输入 `participant A @{invalid yaml}` 中
      // (1) `A @{...}` 含空格导致 jison 语法错误（非 yaml 异常）；
      // (2) `invalid yaml` 作为 yaml 字符串合法（yaml.load 返回字符串），不触发 yaml 异常路径。
      // 使用真正非法的 yaml 语法（缺逗号）触发 YAMLException，验证 try-catch 行为。
      // 原正则实现下：缺逗号不影响正则匹配，type 被解析为 'queue'（非默认值）；
      // B1 修复后：yaml.load 抛异常被 try-catch 捕获，返回空对象，effectiveType 走默认值 'participant'。
      const code = `sequenceDiagram
    participant A@{type: 'queue' alias: 'My Queue'}`;

      const result = parseSequence(code);

      // 验证点 (1) 不抛异常中断解析
      expect(result.success).toBe(true);
      const participant = result.canvas.participants[0];
      expect(participant).toBeDefined();
      // 验证点 (2) 使用默认值 type='participant'
      // yaml.load 抛异常被捕获，doc={}（空对象），doc.type=undefined，effectiveType=undefined ?? 'participant' = 'participant'
      expect(participant?.actorType).toBe('participant');
      // 验证点 (3) 行为对齐官方 sequenceDb.addActor（try-catch 返回默认值）
    });
  });
});
