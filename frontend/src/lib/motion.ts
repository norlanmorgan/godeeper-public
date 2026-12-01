/** 系统“减少动画”设置；开启时把过渡时长压到 0。 */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function motionDuration(milliseconds: number): number {
  return prefersReducedMotion() ? 0 : milliseconds;
}
