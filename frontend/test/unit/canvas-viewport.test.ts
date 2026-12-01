import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadCanvasViewport, saveCanvasViewport } from "@/lib/canvas-viewport";
import { motionDuration } from "@/lib/motion";

const STORAGE_KEY = "godeeper-canvas-viewports";

describe("canvas viewport memory", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("round-trips a viewport per canvas", () => {
    saveCanvasViewport("canvas-a", { x: 120, y: -40, zoom: 0.8 });
    saveCanvasViewport("canvas-b", { x: 0, y: 0, zoom: 1.2 });

    expect(loadCanvasViewport("canvas-a")).toEqual({ x: 120, y: -40, zoom: 0.8 });
    expect(loadCanvasViewport("canvas-b")).toEqual({ x: 0, y: 0, zoom: 1.2 });
    expect(loadCanvasViewport("canvas-c")).toBeNull();
  });

  it("ignores invalid values", () => {
    saveCanvasViewport("bad", { x: Number.NaN, y: 0, zoom: 1 });
    expect(loadCanvasViewport("bad")).toBeNull();

    window.localStorage.setItem(STORAGE_KEY, "{not-json");
    expect(loadCanvasViewport("canvas-a")).toBeNull();
  });

  it("keeps at most 40 canvases", () => {
    for (let index = 0; index < 45; index += 1) {
      saveCanvasViewport(`canvas-${index}`, { x: index, y: index, zoom: 1 });
    }
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}") as Record<string, unknown>;
    expect(Object.keys(raw)).toHaveLength(40);
    expect(loadCanvasViewport("canvas-44")).not.toBeNull();
    expect(loadCanvasViewport("canvas-0")).toBeNull();
  });

  it("returns full duration when reduced motion is off", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    expect(motionDuration(300)).toBe(300);
  });

  it("returns zero duration when reduced motion is on", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    expect(motionDuration(300)).toBe(0);
  });
});
