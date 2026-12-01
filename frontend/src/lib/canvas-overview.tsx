"use client";

import { createContext, useContext } from "react";

/**
 * 低缩放“概览模式”：卡片只显示标题与短预览，跳过 Markdown 解析。
 * 用 context 而不是节点数据，避免把临时视图状态写进画布快照。
 */
export const CanvasOverviewContext = createContext(false);

export function useCanvasOverview(): boolean {
  return useContext(CanvasOverviewContext);
}
