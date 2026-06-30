import { defineConfig } from 'tsup';

/**
 * tsup 多入口构建配置
 *
 * 两个入口:
 *   - browser: 浏览器安全入口（无 Node.js 内置模块依赖）
 *   - index: 全量入口（browser + Node.js 专属 jison 解析器）
 *
 * Node.js 内置模块（node:module, node:url, node:path）保持 external，
 * 由运行时（Node.js）提供。browser 入口不引用这些模块，故无需 external。
 *
 * ── dev 启动竞态防护策略（解决 monorepo 并行 dev 启动竞态）──
 *
 * 根因: pnpm -r --parallel run dev 并行启动时，serializer 的 tsup --watch 启动会立即
 *   build 一次覆盖 dist，而 server（tsx watch）/editor（vite build --watch）同时加载
 *   @mermaid2aichat/serializer 的 dist/index.js。覆盖窗口期存在两类崩溃：
 *   1. dist 不存在 → ENOENT（首次启动场景）
 *   2. ESM code splitting 导致产物分散在 index.js（入口）+ chunk-XXX.js（共享块），
 *      两文件写入有时间差，server 在窗口期加载到「新入口 + 旧/未写完的 chunk」，
 *      报 SyntaxError: chunk does not provide an export named 'XXX'
 *
 * 三层防护：
 *   1. root dev 脚本: pnpm --filter @mermaid2aichat/serializer build && pnpm -r --parallel run dev
 *      → 先 build serializer 生成完整 dist，消除「首次启动 dist 不存在」的 ENOENT
 *   2. clean 策略: build 模式 clean=true（产物干净），watch 模式 clean=false（不清空 dist）
 *      → 消除「tsup --watch 启动清空 dist 再重建」的窗口期
 *   3. splitting 策略: build 模式 splitting=undefined（用 tsup 默认：ESM 共享 chunk
 *      让浏览器缓存友好，CJS 不 splitting），watch 模式 splitting=false（所有代码打包进
 *      单个 index.js，无 chunk 文件）→ 消除「index.js 与 chunk 写入时间差」导致的不一致崩溃
 */
export default defineConfig((overrideOptions) => ({
  entry: {
    browser: 'src/browser.ts',
    index: 'src/index.ts',
  },
  format: ['esm', 'cjs'],
  dts: true,
  clean: !overrideOptions.watch,
  // watch 模式禁用 code splitting：所有代码打包进单个 index.js（约 789 KB），
  // 避免 index.js 与 chunk 文件写入时间差导致的 ESM 导入不一致崩溃。
  // build 模式 splitting=undefined（用 tsup 默认：ESM splitting=true 共享 chunk，CJS splitting=false），
  // 保持生产产物结构不变。
  splitting: overrideOptions.watch ? false : undefined,
  // Node.js 内置模块不打包，保持 external
  // browser 入口不引用这些模块，index 入口引用但由 Node.js 运行时提供
  // dayjs 及其插件保持 external（M8 决策 8：保留 dayjs 日期计算，不打包进产物）
  external: ['node:module', 'node:url', 'node:path', 'dayjs', 'dayjs/plugin/isoWeek.js', 'dayjs/plugin/customParseFormat.js', 'dayjs/plugin/advancedFormat.js'],
}));

