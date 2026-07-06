/**
 * 临时测试：验证 preprocessCode 对 frontmatter 的处理
 */
import { describe, it, expect } from 'vitest';
import { preprocessCode } from '../../src/detector/preprocessor.js';

describe('preprocessCode frontmatter', () => {
  it('debug: print preprocessed result', () => {
    const code = `---
title: Test
---
erDiagram
A
`;
    const result = preprocessCode(code);
    // 打印原始和结果，方便观察
    console.log('=== ORIGINAL ===');
    console.log(JSON.stringify(code));
    console.log('=== PREPROCESSED ===');
    console.log(JSON.stringify(result));
    console.log('=== ORIGINAL LINES ===');
    console.log(code.split('\n'));
    console.log('=== PREPROCESSED LINES ===');
    console.log(result.split('\n'));
    expect(result).toBeDefined();
  });
});
