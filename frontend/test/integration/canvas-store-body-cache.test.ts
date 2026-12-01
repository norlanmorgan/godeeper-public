import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const apiMock = vi.hoisted(() => ({
  getCanvas: vi.fn(),
  getNodeBodies: vi.fn(),
  saveSnapshot: vi.fn(),
  saveLayoutDelta: vi.fn(),
  syncNodes: vi.fn(),
}));

vi.mock("zustand", async () => {
  return await vi.importActual<typeof import("zustand")>("zustand");
});

vi.mock("@/lib/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
  return {
    ...actual,
    isAuthenticated: () => true,
    getUser: () => ({
      id: "user-1",
      email: "user-1@test.local",
      displayName: null,
      membership: "pro",
      capabilities: ["canvas.cloud", "canvas.cloud.multi"],
    }),
  };
});

vi.mock("@/lib/api", () => ({
  api: apiMock,
  APIError: class APIError extends Error {
    status: number;

    constructor(message: string, init: { status: number }) {
      super(message);
      this.status = init.status;
    }
  },
}));

import { resetBodyCache, getMemoryBody } from "@/lib/body-cache";
import {
  buildNode,
  resetBodyLoader,
  resetSaveBaseline,
  useCanvasStore,
} from "@/lib/canvas-store";
import type { CanvasState } from "@/lib/types";

const CANVAS_A = "1a464810-ae70-4d70-ae46-4aebf93577dc";
const CANVAS_B = "2b464810-ae70-4d70-ae46-4aebf93577dc";

function seed(id: string, title: string, body: string, loaded: boolean): CanvasState {
  return {
    selectedNodeId: id,
    nodes: [{
      id,
      kind: "text",
      title,
      body,
      bodyPreview: body,
      bodyLoaded: loaded,
      x: 0,
      y: 0,
    }],
    edges: [],
    timeline: [],
    canvasName: title,
    guideMode: false,
    groups: [],
    concepts: [],
  };
}

describe("canvas body cache on switch", () => {
  beforeEach(() => {
    resetBodyCache();
    resetBodyLoader();
    resetSaveBaseline();
    apiMock.getCanvas.mockReset().mockResolvedValue(null);
    apiMock.getNodeBodies.mockReset().mockResolvedValue({ bodies: {}, truncated: [] });
    apiMock.saveSnapshot.mockReset().mockResolvedValue({ ok: true, version: 1 });
    apiMock.saveLayoutDelta.mockReset().mockResolvedValue({ ok: true, version: 2 });
    apiMock.syncNodes.mockReset().mockResolvedValue({ ok: true });

    const seedA = seed("node-a", "Canvas A", "A-full-body", true);
    const seedB = seed("node-b", "Canvas B", "B-preview", false);
    useCanvasStore.setState({
      activeCanvasId: CANVAS_A,
      nodes: [buildNode(seedA.nodes[0])],
      edges: [],
      canvases: { [CANVAS_A]: seedA, [CANVAS_B]: seedB },
      canvasHistory: [],
      canvasName: "Canvas A",
      saveState: "Saved",
      selectedNodeId: "node-a",
      selectedNodeIds: ["node-a"],
    });
  });

  afterEach(() => {
    resetBodyLoader();
  });

  it("strips the outgoing canvas and remembers its bodies", async () => {
    await useCanvasStore.getState().setActiveCanvasId(CANVAS_B);

    const outgoing = useCanvasStore.getState().canvases[CANVAS_A];
    expect(outgoing.nodes[0].body).toBe("A-full-body");
    expect(outgoing.nodes[0].bodyLoaded).toBe(false);
    expect(getMemoryBody(CANVAS_A, "node-a")?.body).toBe("A-full-body");

    const active = useCanvasStore.getState().nodes[0];
    expect(active.id).toBe("node-b");
    expect(active.data.bodyLoaded).toBe(false);
  });

  it("hydrates the body from memory when switching back", async () => {
    await useCanvasStore.getState().setActiveCanvasId(CANVAS_B);
    await useCanvasStore.getState().setActiveCanvasId(CANVAS_A);

    const node = useCanvasStore.getState().nodes[0];
    expect(node.id).toBe("node-a");
    expect(node.data.body).toBe("A-full-body");
    expect(node.data.bodyLoaded).toBe(true);
  });

  it("does not retry a failed body on every remount", async () => {
    vi.useFakeTimers();
    try {
      apiMock.getNodeBodies.mockRejectedValue(new Error("offline"));
      useCanvasStore.setState({
        nodes: [buildNode(seed("node-x", "X", "preview", false).nodes[0])],
        edges: [],
      });

      useCanvasStore.getState().ensureNodeBody("node-x");
      await vi.advanceTimersByTimeAsync(30);
      expect(apiMock.getNodeBodies).toHaveBeenCalledTimes(1);

      useCanvasStore.getState().ensureNodeBody("node-x");
      await vi.advanceTimersByTimeAsync(30);
      expect(apiMock.getNodeBodies).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(30_000);
      useCanvasStore.getState().ensureNodeBody("node-x");
      await vi.advanceTimersByTimeAsync(30);
      expect(apiMock.getNodeBodies).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
