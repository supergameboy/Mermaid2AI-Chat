import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

const root = resolve(__dirname);

export default defineConfig({
  plugins: [react()],
  resolve: {
    extensions: ['.ts', '.tsx', '.js', '.jsx', '.json'],
    alias: {
      '@': resolve(root, 'src'),
    },
  },
  test: {
    include: ['test/**/*.test.{ts,tsx}'],
    // v7 修订（B3.2 实现期设计偏差）：environment 从 'node' 改为 'happy-dom'
    // text-measure.ts 需要 document.createElement('canvas')，必须 DOM 环境
    // 已验证现有 5 个测试文件均不依赖 node 环境，可安全迁移
    environment: 'happy-dom',
    // v7 setup：Canvas 2D context polyfill（happy-dom 不实现 getContext('2d')）
    // text-measure.ts 测试需要 measureText API，此 setup 提供 polyfill
    // v9 新增：test/setup.ts 引入 @testing-library/jest-dom（提供 toHaveAttribute 等 matchers）
    setupFiles: ['test/sequence/setup.ts', 'test/setup.ts'],
  },
});
