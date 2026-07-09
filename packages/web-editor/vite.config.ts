import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: '/Mermaid2AI-Chat/',
  plugins: [react()],
  resolve: {
    alias: [
      // 开发模式使用 editor 源码，避免调试压缩产物
      {
        find: /^@mermaid2aichat\/editor\/styles\.css$/,
        replacement: path.resolve(__dirname, '../editor/src/styles.css'),
      },
      {
        find: /^@mermaid2aichat\/editor$/,
        replacement: path.resolve(__dirname, '../editor/src/index.ts'),
      },
      // 开发模式使用 serializer 源码，避免 dist 中 external dayjs 无法解析
      {
        find: /^@mermaid2aichat\/serializer$/,
        replacement: path.resolve(__dirname, '../serializer/src/browser.ts'),
      },
    ],
  },
  server: {
    port: 5173,
    proxy: {
      '/ws': {
        target: 'ws://localhost:14514',
        ws: true,
      },
    },
  },
});
