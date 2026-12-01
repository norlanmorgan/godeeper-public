export interface CanvasViewport {
  x: number;
  y: number;
  zoom: number;
}

const STORAGE_KEY = "godeeper-canvas-viewports";
const MAX_ENTRIES = 40;

function readAll(): Record<string, CanvasViewport> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, CanvasViewport>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function isValidViewport(value: unknown): value is CanvasViewport {
  if (!value || typeof value !== "object") return false;
  const viewport = value as Record<string, unknown>;
  return (
    Number.isFinite(viewport.x)
    && Number.isFinite(viewport.y)
    && Number.isFinite(viewport.zoom)
    && Number(viewport.zoom) > 0
  );
}

/** 读取某张画布上次的缩放与位置；没有记录时返回 null。 */
export function loadCanvasViewport(canvasId: string): CanvasViewport | null {
  const all = readAll();
  const viewport = all[canvasId];
  return isValidViewport(viewport) ? viewport : null;
}

/** 记住画布镜头；最多保留 40 张画布，避免本地存储无限增长。 */
export function saveCanvasViewport(canvasId: string, viewport: CanvasViewport): void {
  if (typeof window === "undefined" || !isValidViewport(viewport)) return;
  try {
    const all = readAll();
    delete all[canvasId];
    all[canvasId] = { x: viewport.x, y: viewport.y, zoom: viewport.zoom };
    const keys = Object.keys(all);
    for (const key of keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES))) {
      delete all[key];
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    /* 隐私模式或存储已满时只影响镜头记忆，不阻塞主流程 */
  }
}
