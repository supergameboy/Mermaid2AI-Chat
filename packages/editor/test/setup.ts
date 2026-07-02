/**
 * Vitest 全局测试 setup — @testing-library/jest-dom matchers
 *
 * 单一职责：引入 @testing-library/jest-dom，提供 toHaveAttribute/toBeInTheDocument 等 matchers
 *
 * 与 test/sequence/setup.ts 的分工：
 *   - test/sequence/setup.ts：Canvas 2D context polyfill（text-measure 专用）
 *   - test/setup.ts（本文件）：@testing-library/jest-dom matchers（全局 React 组件测试用）
 *
 * v9 新增（B3.3 Red 阶段）：引入 @testing-library/react 后需要 jest-dom matchers
 * 验证 SVG 属性（x/y/width/height/transform/d 等）和渲染输出
 */
import '@testing-library/jest-dom/vitest';

// afterEach 自动 cleanup：每个测试后清理 React 组件渲染，避免跨测试污染
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

afterEach(() => {
  cleanup();
});
