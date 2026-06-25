import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig({
  plugins: [react()],
  root: resolve(__dirname),
  base: './',
  resolve: {
    alias: [
      // 开发模式使用 editor 源码，避免调试压缩产物
      {
        find: /^@mermaid2aichat\/editor\/styles\.css$/,
        replacement: resolve(__dirname, '../../editor/src/styles.css'),
      },
      {
        find: /^@mermaid2aichat\/editor$/,
        replacement: resolve(__dirname, '../../editor/src/index.ts'),
      },
      // vscode-extension 为 CJS 包，Vite/Rollup 在 CJS 上下文下无法命中 serializer 的 browser 构建
      // 直接使用浏览器安全入口源码，保证 webview 产物不依赖 Node.js 内置模块
      {
        find: /^@mermaid2aichat\/serializer$/,
        replacement: resolve(__dirname, '../../serializer/src/browser.ts'),
      },
    ],
  },
  build: {
    outDir: resolve(__dirname, '../dist/webview'),
    emptyOutDir: true,
    rollupOptions: {
      input: resolve(__dirname, 'index.html'),
    },
  },
});
