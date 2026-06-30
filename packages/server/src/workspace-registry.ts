/**
 * 工作区注册表 — 多工作区管理
 *
 * 架构：Map<workspaceRoot, { store, persistence, resolver, loader }>
 * - 每个工作区独立 Store + PersistenceService + ViewContentLoader 实例
 * - 通过 HTTP header / WS query 路由到对应工作区
 * - loader 在工作区创建时一次性构造，Store 和 Handler 共享同一份
 *
 * 持久化绑定：Store 订阅回调自动触发 persistence.schedulePersist（防抖）
 */
import { createEditorStore, type EditorStoreInstance, type ViewContentLoader } from './store.js';
import { createPersistenceService, type PersistenceService } from './persistence.js';
import { createWorkspaceResolver, type WorkspaceResolver } from './workspace-resolver.js';

/** 工作区上下文（内部完整资源） */
export interface WorkspaceContext {
  /** 工作区 Store 实例（UseBoundStore，调用方法需通过 getState()） */
  store: EditorStoreInstance;
  /** 持久化服务 */
  persistence: PersistenceService;
  /** 工作区解析器 */
  resolver: WorkspaceResolver;
  /** 视图内容加载器（适配 persistence，Store 和 Handler 共享同一份） */
  loader: ViewContentLoader;
  /** Store 订阅取消函数 */
  unsubscribe: () => void;
}

/** 工作区资源（getOrCreate 返回类型，供 WsServer / MessageBus contextFactory 消费） */
export interface WorkspaceResources {
  store: EditorStoreInstance;
  persistence: PersistenceService;
  loader: ViewContentLoader;
}

export class WorkspaceRegistry {
  private workspaces = new Map<string, WorkspaceContext>();

  /**
   * 获取或创建工作区上下文
   * @param workspaceRoot 工作区根目录（必传，无 fallback）
   * @throws Error 若 workspaceRoot 为空
   */
  async getOrCreate(workspaceRoot: string): Promise<WorkspaceResources> {
    if (!workspaceRoot) {
      throw new Error('workspaceRoot 不能为空');
    }

    // 先创建解析器以获取规范化后的工作区根路径
    const resolver = createWorkspaceResolver(workspaceRoot);
    const normalizedRoot = resolver.getWorkspaceRoot();

    const existing = this.workspaces.get(normalizedRoot);
    if (existing) {
      return { store: existing.store, persistence: existing.persistence, loader: existing.loader };
    }

    // 创建新的工作区上下文
    resolver.ensureViewsDir();

    const persistence = createPersistenceService(resolver.getViewsDir());
    const store = createEditorStore();

    // 创建 ViewContentLoader 适配器（适配 persistence 到 Store 期望的接口）
    // loader 在工作区创建时一次性构造，Store 和 Handler 共享同一份
    const loader: ViewContentLoader = {
      loadViewContent: async (viewId: string) => persistence.loadViewContent(viewId),
      saveViewContent: async (viewId, content) => persistence.updateViewContent(viewId, content),
      deleteViewContent: async (viewId: string) => persistence.deleteViewContent(viewId),
    };

    // 从磁盘加载持久化数据
    const persisted = await persistence.loadAll();
    store.getState().restoreFromPersist({
      views: persisted.views,
      activeViewId: persisted.activeViewId,
      activeContent: persisted.activeContent,
    });

    // 绑定 Store 订阅 → 自动触发持久化
    const unsubscribe = store.subscribe((state) => {
      persistence.schedulePersist({
        views: state.views,
        activeViewId: state.activeViewId,
        activeContent: {
          canvas: state.activeCanvas,
          consumed: state.activeConsumed,
          viewport: state.activeViewport,
        },
      });
    });

    const ctx: WorkspaceContext = { store, persistence, resolver, loader, unsubscribe };
    this.workspaces.set(normalizedRoot, ctx);

    return { store, persistence, loader };
  }

  /**
   * 获取已存在的工作区上下文（不创建）
   */
  get(workspaceRoot: string): WorkspaceContext | null {
    const normalizedRoot = createWorkspaceResolver(workspaceRoot).getWorkspaceRoot();
    return this.workspaces.get(normalizedRoot) ?? null;
  }

  /**
   * 销毁所有工作区（进程退出时调用）
   */
  disposeAll(): void {
    for (const ctx of this.workspaces.values()) {
      // 强制同步写入当前状态
      const state = ctx.store.getState();
      ctx.persistence.flushSync({
        views: state.views,
        activeViewId: state.activeViewId,
        activeContent: {
          canvas: state.activeCanvas,
          consumed: state.activeConsumed,
          viewport: state.activeViewport,
        },
      });
      ctx.unsubscribe();
      ctx.persistence.dispose();
    }
    this.workspaces.clear();
  }
}
