/**
 * B3.3 组件单元测试 — Red 阶段失败测试
 *
 * 单一职责：验证 8 个组件接收 layout prop 渲染正确坐标
 *
 * 测试策略（设计文档 B3.3 测试策略）：
 *   - 单元测试：各组件接收 layout prop 渲染正确坐标（断言 SVG 属性）
 *   - mirrorActors 测试：ParticipantRow mirrorActors=true 时渲染顶部 + 底部镜像两组
 *
 * Red 阶段说明：
 *   - 当前组件 props 是旧版本（x/sourceX/targetX/y/lastMessageY/leftX/rightX 等）
 *   - 测试用目标 props（layout: ActorLayout/MessageLayoutItem/... 等）
 *   - TypeScript 编译失败（当前 props 不匹配目标 props）= Red 状态
 *   - Green 阶段改造组件 props 后，编译通过 + 测试通过
 */
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import {
  ParticipantRow,
  Lifeline,
  ActivationBar,
  MessageRow,
  NoteRow,
  BlockFrame,
  BoxFrame,
} from '@/sequence/index';
import {
  makeActorLayout,
  makeMessageLayout,
  makeNoteLayout,
  makeBoxLayout,
  makeActivation,
  makeLoopModel,
  makeParticipant,
  makeMessage,
  makeNote,
  makeBlock,
  makeBox,
} from './b3-test-helpers';

// ============================================================
// 1. ParticipantRow
// ============================================================

describe('ParticipantRow', () => {
  it('应接收 layout prop 渲染顶部 actor（transform=translate(layout.x, layout.y)）', () => {
    const layout = makeActorLayout({ x: 100, y: 50, width: 150, height: 65 });
    const participant = makeParticipant();

    const { container } = render(
      <ParticipantRow
        participant={participant}
        layout={layout}
        mirrorActors={false}
        selected={false}
        onSelect={() => {}}
        onEdit={() => {}}
      />,
    );

    // 验证顶部 actor 的 transform 包含 layout.x 和 layout.y
    const group = container.querySelector('g');
    expect(group).toHaveAttribute('transform', `translate(100, 50)`);
  });

  it('mirrorActors=true 时应渲染顶部 + 底部镜像两组（底部在 layout.bottomY 位置）', () => {
    const layout = makeActorLayout({ x: 100, y: 50, bottomY: 400 });
    const participant = makeParticipant();

    const { container } = render(
      <ParticipantRow
        participant={participant}
        layout={layout}
        mirrorActors={true}
        selected={false}
        onSelect={() => {}}
        onEdit={() => {}}
      />,
    );

    // 验证渲染两组（顶部 + 底部镜像）
    const groups = container.querySelectorAll('g');
    expect(groups.length).toBeGreaterThanOrEqual(2);

    // 底部镜像组的 transform 应包含 layout.bottomY
    const transforms = Array.from(groups).map((g) => g.getAttribute('transform'));
    const hasBottomMirror = transforms.some((t) => t === 'translate(100, 400)');
    expect(hasBottomMirror).toBe(true);
  });

  it('mirrorActors=false 时只渲染顶部一组（不渲染底部镜像）', () => {
    const layout = makeActorLayout({ x: 100, y: 50, bottomY: 400 });
    const participant = makeParticipant();

    const { container } = render(
      <ParticipantRow
        participant={participant}
        layout={layout}
        mirrorActors={false}
        selected={false}
        onSelect={() => {}}
        onEdit={() => {}}
      />,
    );

    const transforms = Array.from(container.querySelectorAll('g')).map((g) =>
      g.getAttribute('transform'),
    );
    // 不应有 translate(100, 400) 底部镜像
    expect(transforms.some((t) => t === 'translate(100, 400)')).toBe(false);
  });
});

// ============================================================
// 2. Lifeline
// ============================================================

describe('Lifeline', () => {
  it('应接收 layout prop + bottomY 渲染生命线（x1=x2=layout.centerX, y2=bottomY）', () => {
    const layout = makeActorLayout({ x: 100, y: 50, width: 150, height: 65, centerX: 175 });
    const bottomY = 400;

    const { container } = render(
      <Lifeline layout={layout} bottomY={bottomY} selected={false} />,
    );

    const line = container.querySelector('line');
    expect(line).toBeInTheDocument();
    expect(line).toHaveAttribute('x1', '175');
    expect(line).toHaveAttribute('x2', '175');
    // y1 = layout.y + layout.height = 50 + 65 = 115
    expect(line).toHaveAttribute('y1', '115');
    expect(line).toHaveAttribute('y2', '400');
  });
});

// ============================================================
// 3. ActivationBar
// ============================================================

describe('ActivationBar', () => {
  it('应接收 activation prop，从 activation 派生 width/height（无 width 字段）', () => {
    // ActivationModel 无 width 字段（P1-2 修复）
    // width = stopx - startx = 180 - 170 = 10
    // height = stopy - starty = 300 - 150 = 150
    const activation = makeActivation({
      startx: 170,
      starty: 150,
      stopx: 180,
      stopy: 300,
      actor: 'actor-1',
    });

    const { container } = render(<ActivationBar activation={activation} selected={false} />);

    const rect = container.querySelector('rect');
    expect(rect).toBeInTheDocument();
    expect(rect).toHaveAttribute('x', '170');
    expect(rect).toHaveAttribute('y', '150');
    expect(rect).toHaveAttribute('width', '10');
    expect(rect).toHaveAttribute('height', '150');
  });
});

// ============================================================
// 4. MessageRow
// ============================================================

describe('MessageRow', () => {
  it('应接收 layout prop + fromActorLayout + toActorLayout 渲染消息线', () => {
    const message = makeMessage({ from: 'actor-1', to: 'actor-2' });
    const layout = makeMessageLayout({
      sequence: 0,
      bounds: { x: 175, y: 150, width: 200, height: 30 },
      messageType: 'solid-arrow',
    });
    const fromActorLayout = makeActorLayout({ actorId: 'actor-1', centerX: 175 });
    const toActorLayout = makeActorLayout({ actorId: 'actor-2', centerX: 375 });

    const { container } = render(
      <MessageRow
        message={message}
        layout={layout}
        fromActorLayout={fromActorLayout}
        toActorLayout={toActorLayout}
        selected={false}
        showSequenceNumber={false}
        onSelect={() => {}}
        onEdit={() => {}}
      />,
    );

    // 验证消息线存在（line 或 path）
    const line = container.querySelector('line, path');
    expect(line).toBeInTheDocument();
    // y 坐标应来自 layout.bounds.y = 150
    const lineEl = line as SVGElement;
    if (lineEl.tagName === 'line') {
      expect(lineEl).toHaveAttribute('y1', '150');
      expect(lineEl).toHaveAttribute('y2', '150');
    }
  });

  it('messageType 应从 layout 取（不再从 message.messageType 读）', () => {
    // 故意让 message.messageType 与 layout.messageType 不一致，验证渲染用 layout
    const message = makeMessage({
      messageType: 'solid-arrow',
      sequence: 0,
    });
    const layout = makeMessageLayout({
      messageType: 'dotted-arrow',
      bounds: { x: 175, y: 150, width: 200, height: 30 },
    });
    const fromActorLayout = makeActorLayout({ centerX: 175 });
    const toActorLayout = makeActorLayout({ centerX: 375 });

    const { container } = render(
      <MessageRow
        message={message}
        layout={layout}
        fromActorLayout={fromActorLayout}
        toActorLayout={toActorLayout}
        selected={false}
        showSequenceNumber={false}
        onSelect={() => {}}
        onEdit={() => {}}
      />,
    );

    // dotted 类型应有 stroke-dasharray 属性
    const line = container.querySelector('line, path');
    expect(line).toBeInTheDocument();
    // 验证 messageType 从 layout 派生（dotted-arrow 应有 dasharray "5,4"）
    expect(line?.getAttribute('stroke-dasharray')).toBe('5,4');
  });

  // ============================================================
  // B3.4 central-connection 接入测试（v11 设计补充）
  // ============================================================

  describe('central-connection 三种类型渲染圆形节点', () => {
    it('central-connection（forward）应渲染 1 个 circle 在 toX 位置', () => {
      const message = makeMessage({ from: 'actor-1', to: 'actor-2' });
      const layout = makeMessageLayout({
        sequence: 0,
        bounds: { x: 175, y: 150, width: 200, height: 30 },
        messageType: 'central-connection',
      });
      const fromActorLayout = makeActorLayout({ actorId: 'actor-1', centerX: 175 });
      const toActorLayout = makeActorLayout({ actorId: 'actor-2', centerX: 375 });

      const { container } = render(
        <MessageRow
          message={message}
          layout={layout}
          fromActorLayout={fromActorLayout}
          toActorLayout={toActorLayout}
          selected={false}
          showSequenceNumber={false}
          onSelect={() => {}}
          onEdit={() => {}}
        />,
      );

      const circles = container.querySelectorAll('circle');
      expect(circles).toHaveLength(1);
      // forward 类型：圆形在 toX 位置（toActorLayout.centerX = 375）
      expect(circles[0]).toHaveAttribute('cx', '375');
    });

    it('central-connection-reverse（reverse）应渲染 1 个 circle 在 fromX 位置', () => {
      const message = makeMessage({ from: 'actor-1', to: 'actor-2' });
      const layout = makeMessageLayout({
        sequence: 0,
        bounds: { x: 175, y: 150, width: 200, height: 30 },
        messageType: 'central-connection-reverse',
      });
      const fromActorLayout = makeActorLayout({ actorId: 'actor-1', centerX: 175 });
      const toActorLayout = makeActorLayout({ actorId: 'actor-2', centerX: 375 });

      const { container } = render(
        <MessageRow
          message={message}
          layout={layout}
          fromActorLayout={fromActorLayout}
          toActorLayout={toActorLayout}
          selected={false}
          showSequenceNumber={false}
          onSelect={() => {}}
          onEdit={() => {}}
        />,
      );

      const circles = container.querySelectorAll('circle');
      expect(circles).toHaveLength(1);
      // reverse 类型：圆形在 fromX 位置（fromActorLayout.centerX = 175）
      expect(circles[0]).toHaveAttribute('cx', '175');
    });

    it('central-connection-dual（dual）应渲染 2 个 circle（fromX + toX）', () => {
      const message = makeMessage({ from: 'actor-1', to: 'actor-2' });
      const layout = makeMessageLayout({
        sequence: 0,
        bounds: { x: 175, y: 150, width: 200, height: 30 },
        messageType: 'central-connection-dual',
      });
      const fromActorLayout = makeActorLayout({ actorId: 'actor-1', centerX: 175 });
      const toActorLayout = makeActorLayout({ actorId: 'actor-2', centerX: 375 });

      const { container } = render(
        <MessageRow
          message={message}
          layout={layout}
          fromActorLayout={fromActorLayout}
          toActorLayout={toActorLayout}
          selected={false}
          showSequenceNumber={false}
          onSelect={() => {}}
          onEdit={() => {}}
        />,
      );

      const circles = container.querySelectorAll('circle');
      expect(circles).toHaveLength(2);
      // dual 类型：先 from 后 to（对齐官方 sequenceRenderer.ts:368-371）
      expect(circles[0]).toHaveAttribute('cx', '175');
      expect(circles[1]).toHaveAttribute('cx', '375');
    });
  });

  describe('其他类型不渲染圆形节点', () => {
    it('solid-arrow 不渲染 circle', () => {
      const message = makeMessage({ from: 'actor-1', to: 'actor-2' });
      const layout = makeMessageLayout({
        sequence: 0,
        bounds: { x: 175, y: 150, width: 200, height: 30 },
        messageType: 'solid-arrow',
      });
      const fromActorLayout = makeActorLayout({ actorId: 'actor-1', centerX: 175 });
      const toActorLayout = makeActorLayout({ actorId: 'actor-2', centerX: 375 });

      const { container } = render(
        <MessageRow
          message={message}
          layout={layout}
          fromActorLayout={fromActorLayout}
          toActorLayout={toActorLayout}
          selected={false}
          showSequenceNumber={false}
          onSelect={() => {}}
          onEdit={() => {}}
        />,
      );

      const circles = container.querySelectorAll('circle');
      expect(circles).toHaveLength(0);
    });

    it('bidirectional-solid 不渲染 circle', () => {
      const message = makeMessage({ from: 'actor-1', to: 'actor-2' });
      const layout = makeMessageLayout({
        sequence: 0,
        bounds: { x: 175, y: 150, width: 200, height: 30 },
        messageType: 'bidirectional-solid',
      });
      const fromActorLayout = makeActorLayout({ actorId: 'actor-1', centerX: 175 });
      const toActorLayout = makeActorLayout({ actorId: 'actor-2', centerX: 375 });

      const { container } = render(
        <MessageRow
          message={message}
          layout={layout}
          fromActorLayout={fromActorLayout}
          toActorLayout={toActorLayout}
          selected={false}
          showSequenceNumber={false}
          onSelect={() => {}}
          onEdit={() => {}}
        />,
      );

      const circles = container.querySelectorAll('circle');
      expect(circles).toHaveLength(0);
    });
  });

  describe('central-connection 仍渲染消息线（v11 决策）', () => {
    it('central-connection 应渲染 line 元素', () => {
      const message = makeMessage({ from: 'actor-1', to: 'actor-2' });
      const layout = makeMessageLayout({
        sequence: 0,
        bounds: { x: 175, y: 150, width: 200, height: 30 },
        messageType: 'central-connection',
      });
      const fromActorLayout = makeActorLayout({ actorId: 'actor-1', centerX: 175 });
      const toActorLayout = makeActorLayout({ actorId: 'actor-2', centerX: 375 });

      const { container } = render(
        <MessageRow
          message={message}
          layout={layout}
          fromActorLayout={fromActorLayout}
          toActorLayout={toActorLayout}
          selected={false}
          showSequenceNumber={false}
          onSelect={() => {}}
          onEdit={() => {}}
        />,
      );

      // 验证消息线仍渲染（普通消息分支用 line 元素）
      const line = container.querySelector('line');
      expect(line).toBeInTheDocument();
      // 消息线 y 坐标应来自 layout.bounds.y = 150
      expect(line).toHaveAttribute('y1', '150');
      expect(line).toHaveAttribute('y2', '150');
    });
  });

  describe('central-connection 不渲染 marker', () => {
    it('central-connection 的 line 元素不应有 marker-start/marker-end 属性', () => {
      const message = makeMessage({ from: 'actor-1', to: 'actor-2' });
      const layout = makeMessageLayout({
        sequence: 0,
        bounds: { x: 175, y: 150, width: 200, height: 30 },
        messageType: 'central-connection',
      });
      const fromActorLayout = makeActorLayout({ actorId: 'actor-1', centerX: 175 });
      const toActorLayout = makeActorLayout({ actorId: 'actor-2', centerX: 375 });

      const { container } = render(
        <MessageRow
          message={message}
          layout={layout}
          fromActorLayout={fromActorLayout}
          toActorLayout={toActorLayout}
          selected={false}
          showSequenceNumber={false}
          onSelect={() => {}}
          onEdit={() => {}}
        />,
      );

      const line = container.querySelector('line');
      expect(line).toBeInTheDocument();
      // central-connection 不渲染 marker（getArrowMarkerConfig 返回空对象）
      expect(line).not.toHaveAttribute('marker-start');
      expect(line).not.toHaveAttribute('marker-end');
    });
  });

  describe('central-connection 自环走 isSelfCall 半圆分支', () => {
    it('central-connection 自环（source === target）应渲染 path 元素（半圆）+ circle 元素', () => {
      const message = makeMessage({ from: 'actor-1', to: 'actor-1' });
      const layout = makeMessageLayout({
        sequence: 0,
        bounds: { x: 175, y: 150, width: 200, height: 30 },
        messageType: 'central-connection',
      });
      // 自环：fromActorLayout === toActorLayout（centerX 相同）
      const actorLayout = makeActorLayout({ actorId: 'actor-1', centerX: 175 });

      const { container } = render(
        <MessageRow
          message={message}
          layout={layout}
          fromActorLayout={actorLayout}
          toActorLayout={actorLayout}
          selected={false}
          showSequenceNumber={false}
          onSelect={() => {}}
          onEdit={() => {}}
        />,
      );

      // 自环走 isSelfCall 分支：渲染 path（半圆路径），不渲染 line
      const path = container.querySelector('path');
      expect(path).toBeInTheDocument();
      const line = container.querySelector('line');
      expect(line).toBeNull();
      // central-connection 自环仍渲染圆形节点
      const circles = container.querySelectorAll('circle');
      expect(circles).toHaveLength(1);
    });
  });

  describe('central-connection 仍渲染标签', () => {
    it('central-connection 应渲染 text 元素', () => {
      const message = makeMessage({
        from: 'actor-1',
        to: 'actor-2',
        label: 'hello',
        sequence: 0,
        messageType: 'central-connection',
      });
      const layout = makeMessageLayout({
        sequence: 0,
        bounds: { x: 175, y: 150, width: 200, height: 30 },
        messageType: 'central-connection',
      });
      const fromActorLayout = makeActorLayout({ actorId: 'actor-1', centerX: 175 });
      const toActorLayout = makeActorLayout({ actorId: 'actor-2', centerX: 375 });

      const { container } = render(
        <MessageRow
          message={message}
          layout={layout}
          fromActorLayout={fromActorLayout}
          toActorLayout={toActorLayout}
          selected={false}
          showSequenceNumber={false}
          onSelect={() => {}}
          onEdit={() => {}}
        />,
      );

      // central-connection 仍渲染标签（text 元素）
      const text = container.querySelector('text');
      expect(text).toBeInTheDocument();
      expect(text?.textContent).toContain('hello');
    });
  });

  describe('central-connection selected 状态传递', () => {
    it('selected=true 时 circle fill 应为 #1890ff', () => {
      const message = makeMessage({ from: 'actor-1', to: 'actor-2' });
      const layout = makeMessageLayout({
        sequence: 0,
        bounds: { x: 175, y: 150, width: 200, height: 30 },
        messageType: 'central-connection',
      });
      const fromActorLayout = makeActorLayout({ actorId: 'actor-1', centerX: 175 });
      const toActorLayout = makeActorLayout({ actorId: 'actor-2', centerX: 375 });

      const { container } = render(
        <MessageRow
          message={message}
          layout={layout}
          fromActorLayout={fromActorLayout}
          toActorLayout={toActorLayout}
          selected={true}
          showSequenceNumber={false}
          onSelect={() => {}}
          onEdit={() => {}}
        />,
      );

      const circle = container.querySelector('circle');
      expect(circle?.getAttribute('style')).toContain('var(--seq-central-circle-selected-fill)');
    });
  });
});

// ============================================================
// 5. NoteRow
// ============================================================

describe('NoteRow', () => {
  it('应接收 layout prop + participantLayout 渲染注释框（无 overParticipantLayout）', () => {
    // P3-3 修复：删除 overParticipantLayout prop
    const note = makeNote({ participantIds: ['actor-1'], position: 'left' });
    const layout = makeNoteLayout({
      noteIndex: 0,
      bounds: { x: 50, y: 150, width: 80, height: 40 },
    });
    const participantLayout = makeActorLayout({ actorId: 'actor-1', x: 100, width: 150 });

    const { container } = render(
      <NoteRow
        note={note}
        noteIndex={0}
        layout={layout}
        participantLayout={participantLayout}
        selected={false}
        onSelect={() => {}}
      />,
    );

    // 注释框应使用 layout.bounds.y = 150
    const rect = container.querySelector('rect');
    expect(rect).toBeInTheDocument();
    expect(rect).toHaveAttribute('y', '150');
  });
});

// ============================================================
// 6. BlockFrame
// ============================================================

describe('BlockFrame', () => {
  it('应接收 loopModel prop 渲染块框（?? 0 收敛 number | undefined）', () => {
    // LoopModel.startx/stopx/stopy 类型为 number | undefined
    // 渲染层用 ?? 0 收敛
    const block = makeBlock({ type: 'loop', startMessage: 0, endMessage: 2 });
    const loopModel = makeLoopModel({
      startx: 90,
      starty: 140,
      stopx: 410,
      stopy: 350,
    });

    const { container } = render(
      <BlockFrame
        block={block}
        blockIndex={0}
        loopModel={loopModel}
        depth={0}
        selected={false}
        onSelect={() => {}}
      />,
    );

    const rect = container.querySelector('rect');
    expect(rect).toBeInTheDocument();
    // x = loopModel.startx ?? 0 = 90
    expect(rect).toHaveAttribute('x', '90');
    // width = (stopx ?? 0) - (startx ?? 0) = 410 - 90 = 320
    expect(rect).toHaveAttribute('width', '320');
    // height = (stopy ?? 0) - starty + BLOCK_LABEL_HEIGHT = 350 - 140 + 22 = 232
    // 修复：rect 从 y=startY-BLOCK_LABEL_HEIGHT 开始，需延伸到 stopY，故 height 含 BLOCK_LABEL_HEIGHT
    expect(rect).toHaveAttribute('height', '232');
  });

  it('loopModel.startx/stopx/stopy 为 undefined 时应用 ?? 0 收敛（不报错）', () => {
    const block = makeBlock();
    const loopModel = makeLoopModel({
      startx: undefined,
      stopx: undefined,
      stopy: undefined,
      starty: 140,
    });

    // 不应抛错
    const { container } = render(
      <BlockFrame
        block={block}
        blockIndex={0}
        loopModel={loopModel}
        depth={0}
        selected={false}
        onSelect={() => {}}
      />,
    );

    // x = undefined ?? 0 = 0
    // width = (undefined ?? 0) - (undefined ?? 0) = 0
    // height = (undefined ?? 0) - 140 = -140（SVG 允许负值，不抛错）
    const rect = container.querySelector('rect');
    expect(rect).toBeInTheDocument();
    expect(rect).toHaveAttribute('x', '0');
  });
});

// ============================================================
// 7. BoxFrame
// ============================================================

describe('BoxFrame', () => {
  it('应接收 layout prop + bottomY 渲染 Box 框', () => {
    const box = makeBox();
    const layout = makeBoxLayout({
      boxIndex: 0,
      bounds: { x: 80, y: 30, width: 400, height: 100 },
    });
    const bottomY = 400;

    const { container } = render(
      <BoxFrame
        box={box}
        boxIndex={0}
        layout={layout}
        bottomY={bottomY}
        selected={false}
        onSelect={() => {}}
      />,
    );

    const rect = container.querySelector('rect');
    expect(rect).toBeInTheDocument();
    // x = layout.bounds.x = 80
    expect(rect).toHaveAttribute('x', '80');
    // width = layout.bounds.width = 400
    expect(rect).toHaveAttribute('width', '400');
    // height = bottomY - layout.bounds.y = 400 - 30 = 370
    expect(rect).toHaveAttribute('height', '370');
  });
});
