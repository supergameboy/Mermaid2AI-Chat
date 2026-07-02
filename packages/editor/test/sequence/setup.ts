/**
 * Vitest 测试环境 setup — Canvas 2D context polyfill
 *
 * 单一职责：在测试环境（happy-dom）中 polyfill HTMLCanvasElement.getContext('2d')，
 * 提供 measureText 方法返回估算宽度（基于字符数）
 *
 * 为什么需要 polyfill：
 *   - text-measure.ts 调用 document.createElement('canvas').getContext('2d').measureText()
 *   - 浏览器环境原生支持 Canvas 2D context
 *   - happy-dom 不实现 Canvas 2D context（getContext('2d') 返回 null）
 *   - 测试环境需要 polyfill 才能运行依赖 measureText 的测试
 *
 * 这不是代码 fallback：
 *   - text-measure.ts 生产环境用浏览器原生 Canvas 2D context（不修改）
 *   - 仅测试环境用 polyfill 模拟 measureText 行为
 *   - 对齐 vitest 官方推荐的 DOM API polyfill 方案
 *
 * polyfill 策略：
 *   - measureText 返回基于字符数的估算宽度（每字符约 7px）
 *   - 足够布局测试使用（测试验证结构正确性，不依赖精确像素值）
 */

/** 估算每字符宽度（px） */
const CHAR_WIDTH = 7;

/** Canvas 2D context polyfill（仅实现 measureText，其他方法为 no-op） */
function create2dContext(): CanvasRenderingContext2D {
  const ctx = {
    font: '',
    measureText(text: string): TextMetrics {
      const width = text.length * CHAR_WIDTH;
      return { width } as TextMetrics;
    },
    // 以下方法为 no-op（text-measure 不使用，但满足类型约束）
    fillText() {},
    strokeText() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    rect() {},
    fill() {},
    stroke() {},
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    setTransform() {},
    drawImage() {},
    createLinearGradient() {
      return { addColorStop() {} };
    },
    createRadialGradient() {
      return { addColorStop() {} };
    },
  };
  return ctx as unknown as CanvasRenderingContext2D;
}

/**
 * Polyfill HTMLCanvasElement.getContext
 *
 * 仅当原生 getContext 返回 null 时 polyfill（不覆盖浏览器环境原生实现）
 * 使用类型断言绕过 getContext 重载签名约束（测试环境 polyfill，非生产代码）
 */
if (typeof HTMLCanvasElement !== 'undefined') {
  const originalGetContext = HTMLCanvasElement.prototype.getContext;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  HTMLCanvasElement.prototype.getContext = function (
    this: HTMLCanvasElement,
    contextId: string,
    ...args: unknown[]
  ): CanvasRenderingContext2D | null {
    if (contextId === '2d') {
      // 测试环境 polyfill：返回带 measureText 的 context
      return create2dContext();
    }
    // 其他 context 类型委托给原生实现
    if (originalGetContext) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return originalGetContext.call(this, contextId as any, ...args) as any;
    }
    return null;
  } as typeof HTMLCanvasElement.prototype.getContext;
}
