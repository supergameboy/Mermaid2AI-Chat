/**
 * B3.3 layout-constants 清理验证 + SequenceCanvas 改造验证
 *
 * 单一职责：验证 layout-constants.ts 删除了 14 个坐标常量 + 2 个函数（共 16 项），保留 4 个渲染尺寸；
 *           验证 SequenceCanvas 源码使用 calculateLayout + layout.canvasHeight（单一数据源），
 *           删除 computeActivationRanges + participantIndexMap
 *
 * 测试模式：源文件读取 + 静态分析（与现有 render-test.test.tsx 模式一致）
 *
 * 为什么不用 @testing-library/react 渲染 SequenceCanvas：
 *   - SequenceCanvas 依赖 CodeConverter/CanvasEmitter/useSyncedMermaidCode 等外部服务
 *   - mock 这些服务违背"禁止 mock 核心逻辑"原则（tdd-methodology.md 第5章）
 *   - 组件单元测试已用 @testing-library/react 验证 8 个组件接口签名和渲染输出
 *   - SequenceCanvas 改造的核心是"结构变更"（删除旧 helper + 引入 calculateLayout），
 *     源文件读取验证足以覆盖
 *
 * Red 阶段说明：
 *   - 当前 layout-constants.ts 仍有 18 个常量 + 2 个函数
 *   - 当前 SequenceCanvas 仍 import 旧常量 + computeActivationRanges
 *   - 测试会失败（期望删除的常量仍存在）= Red 状态
 *   - Green 阶段清理后，测试通过
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const EDITOR_SRC = resolve(__dirname, '../../src');

function readSrc(relPath: string): string {
  return readFileSync(join(EDITOR_SRC, relPath), 'utf-8');
}

// ============================================================
// layout-constants 清理验证
// ============================================================

describe('layout-constants 清理验证（B3.3）', () => {
  const source = readSrc('sequence/layout-constants.ts');

  describe('应删除的坐标常量（被 layout 取代）', () => {
    it('不应导出 PARTICIPANT_TOP_Y（被 layout.y 取代）', () => {
      expect(source).not.toMatch(/export\s+const\s+PARTICIPANT_TOP_Y/);
    });
    it('不应导出 PARTICIPANT_HEIGHT（被 layout.height 取代）', () => {
      expect(source).not.toMatch(/export\s+const\s+PARTICIPANT_HEIGHT/);
    });
    it('不应导出 PARTICIPANT_WIDTH（被 layout.width 取代）', () => {
      expect(source).not.toMatch(/export\s+const\s+PARTICIPANT_WIDTH/);
    });
    it('不应导出 PARTICIPANT_SPACING（被 layout.actors 坐标取代）', () => {
      expect(source).not.toMatch(/export\s+const\s+PARTICIPANT_SPACING/);
    });
    it('不应导出 PARTICIPANT_LEFT_PADDING（被 layout.actors 坐标取代）', () => {
      expect(source).not.toMatch(/export\s+const\s+PARTICIPANT_LEFT_PADDING/);
    });
    it('不应导出 PARTICIPANT_CENTER_Y（被 layout.centerY 取代）', () => {
      expect(source).not.toMatch(/export\s+const\s+PARTICIPANT_CENTER_Y/);
    });
    it('不应导出 PARTICIPANT_BOTTOM_Y（被 layout.y+height 取代）', () => {
      expect(source).not.toMatch(/export\s+const\s+PARTICIPANT_BOTTOM_Y/);
    });
    it('不应导出 FIRST_MESSAGE_Y（被 layout.models.messages[i].starty 取代）', () => {
      expect(source).not.toMatch(/export\s+const\s+FIRST_MESSAGE_Y/);
    });
    it('不应导出 MESSAGE_ROW_HEIGHT（被 layout.models.messages 坐标取代）', () => {
      expect(source).not.toMatch(/export\s+const\s+MESSAGE_ROW_HEIGHT/);
    });
    it('不应导出 LIFELINE_BOTTOM_PADDING（被 layout.bounds.stopy 取代）', () => {
      expect(source).not.toMatch(/export\s+const\s+LIFELINE_BOTTOM_PADDING/);
    });
    it('不应导出 ACTIVATION_BAR_WIDTH（被 activation.stopx-startx 取代）', () => {
      expect(source).not.toMatch(/export\s+const\s+ACTIVATION_BAR_WIDTH/);
    });
    it('不应导出 ACTIVATION_BAR_HEIGHT（被 activation.stopy-starty 取代）', () => {
      expect(source).not.toMatch(/export\s+const\s+ACTIVATION_BAR_HEIGHT/);
    });
    it('不应导出 BLOCK_PADDING（P2-3 修复：被 loopModel.starty 取代）', () => {
      expect(source).not.toMatch(/export\s+const\s+BLOCK_PADDING/);
    });
    it('不应导出 BOX_PADDING（P3-1 修复：被 layout.bounds.y 取代）', () => {
      expect(source).not.toMatch(/export\s+const\s+BOX_PADDING/);
    });
    it('不应导出 getParticipantX（被 layout.actors.get(id).centerX 取代）', () => {
      expect(source).not.toMatch(/export\s+function\s+getParticipantX/);
    });
    it('不应导出 getMessageY（被 layout.models.messages[i].starty 取代）', () => {
      expect(source).not.toMatch(/export\s+function\s+getMessageY/);
    });
  });

  describe('应保留的渲染尺寸常量（非布局坐标）', () => {
    it('应保留 NOTE_WIDTH', () => {
      expect(source).toMatch(/export\s+const\s+NOTE_WIDTH/);
    });
    it('应保留 NOTE_HEIGHT', () => {
      expect(source).toMatch(/export\s+const\s+NOTE_HEIGHT/);
    });
    it('应保留 BLOCK_LABEL_HEIGHT', () => {
      expect(source).toMatch(/export\s+const\s+BLOCK_LABEL_HEIGHT/);
    });
    it('应保留 BOX_LABEL_HEIGHT', () => {
      expect(source).toMatch(/export\s+const\s+BOX_LABEL_HEIGHT/);
    });
  });
});

// ============================================================
// SequenceCanvas 改造验证
// ============================================================

describe('SequenceCanvas 改造验证（B3.3）', () => {
  const source = readSrc('sequence/sequence-canvas.tsx');

  describe('应引入 calculateLayout + mapCanvasStateToAst', () => {
    it('应 import calculateLayout', () => {
      expect(source).toMatch(/import\s+\{[^}]*calculateLayout[^}]*\}\s+from\s+['"]\.\/sequence-layout/);
    });
    it('应 import mapCanvasStateToAst', () => {
      expect(source).toMatch(/mapCanvasStateToAst/);
    });
    it('应 import type LayoutResult 或 ActorLayout 等（layout 类型）', () => {
      // 验证引入了 layout 类型（用于子组件 props 类型标注）
      expect(source).toMatch(/(ActorLayout|MessageLayoutItem|NoteLayoutItem|BoxLayoutItem|LayoutResult)/);
    });
  });

  describe('应删除旧的布局常量 import', () => {
    // regex 限定在单个 import 语句内匹配：`import` + 非分号字符（含换行）+ 目标常量
    // `[^;]*` 确保只在一个 import 语句（以 `;` 结束）内查找，避免跨语句匹配到注释中的旧名称
    // 测试意图：验证实际 import 语句中不再包含这些常量，而非禁止注释中说明"删除了什么"
    it('不应 import PARTICIPANT_TOP_Y', () => {
      expect(source).not.toMatch(/import\s+[^;]*\bPARTICIPANT_TOP_Y\b/);
    });
    it('不应 import PARTICIPANT_HEIGHT', () => {
      expect(source).not.toMatch(/import\s+[^;]*\bPARTICIPANT_HEIGHT\b/);
    });
    it('不应 import PARTICIPANT_WIDTH', () => {
      expect(source).not.toMatch(/import\s+[^;]*\bPARTICIPANT_WIDTH\b/);
    });
    it('不应 import PARTICIPANT_SPACING', () => {
      expect(source).not.toMatch(/import\s+[^;]*\bPARTICIPANT_SPACING\b/);
    });
    it('不应 import PARTICIPANT_LEFT_PADDING', () => {
      expect(source).not.toMatch(/import\s+[^;]*\bPARTICIPANT_LEFT_PADDING\b/);
    });
    it('不应 import PARTICIPANT_BOTTOM_Y', () => {
      expect(source).not.toMatch(/import\s+[^;]*\bPARTICIPANT_BOTTOM_Y\b/);
    });
    it('不应 import FIRST_MESSAGE_Y', () => {
      expect(source).not.toMatch(/import\s+[^;]*\bFIRST_MESSAGE_Y\b/);
    });
    it('不应 import MESSAGE_ROW_HEIGHT', () => {
      expect(source).not.toMatch(/import\s+[^;]*\bMESSAGE_ROW_HEIGHT\b/);
    });
    it('不应 import LIFELINE_BOTTOM_PADDING', () => {
      expect(source).not.toMatch(/import\s+[^;]*\bLIFELINE_BOTTOM_PADDING\b/);
    });
    it('不应 import ACTIVATION_BAR_HEIGHT', () => {
      expect(source).not.toMatch(/import\s+[^;]*\bACTIVATION_BAR_HEIGHT\b/);
    });
    it('不应 import getParticipantX', () => {
      expect(source).not.toMatch(/import\s+[^;]*\bgetParticipantX\b/);
    });
    it('不应 import getMessageY', () => {
      expect(source).not.toMatch(/import\s+[^;]*\bgetMessageY\b/);
    });
  });

  describe('应删除 computeActivationRanges + participantIndexMap', () => {
    // regex 精确匹配实际代码定义（function/interface/变量声明），避免匹配注释中提及的旧名称
    it('不应定义 computeActivationRanges 函数', () => {
      expect(source).not.toMatch(/function\s+computeActivationRanges\b/);
    });
    it('不应定义 ActivationRange 接口（computeActivationRanges 的返回类型）', () => {
      expect(source).not.toMatch(/interface\s+ActivationRange/);
    });
    it('不应有 participantIndexMap（B3.3 删除）', () => {
      expect(source).not.toMatch(/\b(?:const|let|var)\s+participantIndexMap\b/);
    });
    it('不应有 lastMessageY 变量（改用 bottomY）', () => {
      expect(source).not.toMatch(/\b(?:const|let|var)\s+lastMessageY\b/);
    });
  });

  describe('canvasWidth/canvasHeight 应直接来自 layout（单一数据源）', () => {
    it('应从 layout 解构 canvasWidth/canvasHeight/viewBox', () => {
      // 验证不再用 useMemo 重复计算 canvasWidth/canvasHeight
      expect(source).toMatch(/canvasWidth.*layout|layout\.canvasWidth/);
      expect(source).toMatch(/canvasHeight.*layout|layout\.canvasHeight/);
    });
    it('不应有 canvasWidth 的 useMemo 重复计算', () => {
      // 删除原 canvasWidth useMemo（重复计算）
      // 验证没有 const canvasWidth = useMemo(() => ... 重复计算
      expect(source).not.toMatch(/const\s+canvasWidth\s*=\s*useMemo/);
      expect(source).not.toMatch(/const\s+canvasHeight\s*=\s*useMemo/);
    });
  });

  describe('应构造 canvasState + ast + layout（数据流）', () => {
    it('应使用 mapCanvasStateToAst(canvasState)', () => {
      // SequenceCanvasState 解耦：变量名从 graphCanvas 改为 canvasState（专用字段替代 nodes/edges/metadata）
      expect(source).toMatch(/mapCanvasStateToAst\(\s*canvasState/);
    });
    it('应使用 calculateLayout(ast)', () => {
      expect(source).toMatch(/calculateLayout\(\s*ast/);
    });
    it('应从 layout 派生 bottomY（stopy ?? 0）', () => {
      expect(source).toMatch(/layout\.bounds\.stopy\s*\?\?\s*0/);
    });
  });
});

// ============================================================
// index.ts 导出清单验证
// ============================================================

describe('sequence/index.ts 导出清单验证（B3.3）', () => {
  const source = readSrc('sequence/index.ts');

  it('不应导出已删除的常量', () => {
    expect(source).not.toMatch(/PARTICIPANT_TOP_Y/);
    expect(source).not.toMatch(/PARTICIPANT_HEIGHT/);
    expect(source).not.toMatch(/PARTICIPANT_WIDTH/);
    expect(source).not.toMatch(/PARTICIPANT_SPACING/);
    expect(source).not.toMatch(/getParticipantX/);
    expect(source).not.toMatch(/getMessageY/);
    expect(source).not.toMatch(/BLOCK_PADDING/);
    expect(source).not.toMatch(/BOX_PADDING/);
  });

  it('应保留渲染尺寸常量导出', () => {
    expect(source).toMatch(/NOTE_WIDTH/);
    expect(source).toMatch(/NOTE_HEIGHT/);
    expect(source).toMatch(/BLOCK_LABEL_HEIGHT/);
    expect(source).toMatch(/BOX_LABEL_HEIGHT/);
  });
});
