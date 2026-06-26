/**
 * DragContext — 拖动状态上下文
 *
 * 单一职责：向边组件提供 isDragging 状态，拖动期间跳过 A* 路由等重计算
 *
 * 数据流:
 *   GraphCanvas (isDragging state) → DragContext.Provider → 边组件消费
 */
import { createContext, useContext } from 'react';

export const DragContext = createContext<boolean>(false);

/** 获取当前是否处于拖动状态 */
export const useIsDragging = (): boolean => useContext(DragContext);
