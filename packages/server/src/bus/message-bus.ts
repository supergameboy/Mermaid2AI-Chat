/**
 * MessageBus — Command Bus 实现
 *
 * 架构：
 * - register(type, handler)：注册 Handler
 * - dispatch(op)：分发 Operation 到对应 Handler
 * - 内部用 Map<OperationType, Handler> 路由
 * - contextFactory 根据 op.workspaceRoot 创建 OperationContext（异步，可能需要创建工作区）
 *
 * 模块边界：仅依赖 bus/types.ts，不引用 React
 */
import type { Operation, OperationResult, IOperationHandler, OperationContext } from './types.js';

export interface MessageBus {
  /** 分发 Operation 到对应 Handler */
  dispatch<TOp extends Operation>(op: TOp): Promise<OperationResult>;
  /** 注册 Handler */
  register<TOp extends Operation>(
    type: TOp['type'],
    handler: IOperationHandler<TOp>,
  ): void;
}

export class MessageBusImpl implements MessageBus {
  private handlers = new Map<Operation['type'], IOperationHandler>();

  constructor(
    private contextFactory: (workspaceRoot: string) => Promise<OperationContext>,
  ) {}

  register<TOp extends Operation>(
    type: TOp['type'],
    handler: IOperationHandler<TOp>,
  ): void {
    this.handlers.set(type, handler as IOperationHandler);
  }

  async dispatch<TOp extends Operation>(op: TOp): Promise<OperationResult> {
    const handler = this.handlers.get(op.type);
    if (!handler) {
      return { success: false, error: `未注册的 Operation 类型: ${op.type}` };
    }
    const context = await this.contextFactory(op.workspaceRoot);
    return handler.handle(op, context);
  }
}

export function createMessageBus(
  contextFactory: (workspaceRoot: string) => Promise<OperationContext>,
): MessageBus {
  return new MessageBusImpl(contextFactory);
}
