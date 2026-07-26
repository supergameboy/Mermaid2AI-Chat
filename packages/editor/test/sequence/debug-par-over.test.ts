import { describe, it, expect } from 'vitest';
import { parseSequenceCode as parseSequence, mapCanvasStateToAst } from '@mermaid2aichat/serializer';
import type { SequenceCanvasState } from '@mermaid2aichat/serializer';
import { calculateLayout } from '../../src/sequence/sequence-layout.js';

describe('DEBUG par_over layout', () => {
  it('par_over block bounds', () => {
    const code = `sequenceDiagram
    Alice->>John: Hello John, how are you?
    Alice->>John: John, can you hear me?
    par_over Parallel overlap
    John-->>Alice: Hi Alice, I can hear you!
    John-->>Alice: I feel great!
    end`;

    const parsed = parseSequence(code);
    expect(parsed.success).toBe(true);
    const canvas = parsed.canvas as SequenceCanvasState;
    const ast = mapCanvasStateToAst(canvas);
    const layout = calculateLayout(ast);

    console.log('messages:', ast.messages.map((m) => ({ id: m.id, type: m.type, message: m.message })));
    console.log('blocks:', canvas.blocks.map((b) => ({ type: b.type, start: b.startMessage, end: b.endMessage })));
    console.log('loops:', layout.models.loops.map((l, i) => ({
      i,
      startx: l.startx,
      starty: l.starty,
      stopx: l.stopx,
      stopy: l.stopy,
      title: l.title,
      sections: l.sections,
    })));
    console.log('messageLayouts:', layout.messageLayouts.map((m) => ({
      sequence: m.sequence,
      y: m.bounds.y,
      height: m.bounds.height,
    })));
  });
});
