import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const authState = vi.hoisted(() => ({ authenticated: true }));
const apiMock = vi.hoisted(() => ({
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
    isAuthenticated: () => authState.authenticated,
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

import { resetSaveBaseline, resetSaveScheduler, useCanvasStore } from "@/lib/canvas-store";

const CANVAS_ID = "1a464810-ae70-4d70-ae46-4aebf93577dc";

async function flushMicrotasks() {
  for (let index = 0; index < 10; index += 1) await Promise.resolve();
}

function resetStore() {
  resetSaveBaseline();
  resetSaveScheduler();
  useCanvasStore.setState({
    activeCanvasId: CANVAS_ID,
    nodes: [],
    edges: [],
    canvases: {},
    canvasName: "Untitled Canvas",
    saveState: "Saved",
  });
}

describe("save scheduler", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    authState.authenticated = true;
    apiMock.saveSnapshot.mockReset().mockResolvedValue({ ok: true, version: 1 });
    apiMock.saveLayoutDelta.mockReset().mockResolvedValue({ ok: true, version: 2 });
    apiMock.syncNodes.mockReset().mockResolvedValue({ ok: true });
    resetStore();
  });

  afterEach(() => {
    resetSaveScheduler();
    vi.useRealTimers();
  });

  it("debounces changes into one save", async () => {
    useCanvasStore.getState().scheduleSave();
    useCanvasStore.getState().scheduleSave();

    await vi.advanceTimersByTimeAsync(1999);
    expect(apiMock.saveSnapshot).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    await flushMicrotasks();
    expect(apiMock.saveSnapshot).toHaveBeenCalledTimes(1);
  });

  it("flushSave cancels the debounce and saves immediately", async () => {
    useCanvasStore.getState().scheduleSave();
    await useCanvasStore.getState().flushSave();

    expect(apiMock.saveSnapshot).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(apiMock.saveSnapshot).toHaveBeenCalledTimes(1);
  });

  it("does not report Saved before the server confirms", async () => {
    let resolveSave!: (value: { ok: boolean; version: number }) => void;
    apiMock.saveSnapshot.mockImplementationOnce(
      () => new Promise((resolve) => { resolveSave = resolve; }),
    );

    useCanvasStore.getState().scheduleSave();
    await vi.advanceTimersByTimeAsync(2000);
    await flushMicrotasks();
    expect(useCanvasStore.getState().saveState).toBe("Saving");

    resolveSave({ ok: true, version: 1 });
    await flushMicrotasks();
    expect(useCanvasStore.getState().saveState).toBe("Saved");
  });

  it("retries at 2s / 5s / 15s and then stops", async () => {
    apiMock.saveSnapshot.mockRejectedValue(new Error("offline"));

    useCanvasStore.getState().scheduleSave();
    await vi.advanceTimersByTimeAsync(2000);
    await flushMicrotasks();
    expect(apiMock.saveSnapshot).toHaveBeenCalledTimes(1);
    expect(useCanvasStore.getState().saveState).toBe("Error");

    await vi.advanceTimersByTimeAsync(2000);
    await flushMicrotasks();
    expect(apiMock.saveSnapshot).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(5000);
    await flushMicrotasks();
    expect(apiMock.saveSnapshot).toHaveBeenCalledTimes(3);

    await vi.advanceTimersByTimeAsync(15000);
    await flushMicrotasks();
    expect(apiMock.saveSnapshot).toHaveBeenCalledTimes(4);

    await vi.advanceTimersByTimeAsync(60000);
    await flushMicrotasks();
    expect(apiMock.saveSnapshot).toHaveBeenCalledTimes(4);
  });

  it("recovers to Saved after a successful retry", async () => {
    apiMock.saveSnapshot
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue({ ok: true, version: 3 });

    useCanvasStore.getState().scheduleSave();
    await vi.advanceTimersByTimeAsync(2000);
    await flushMicrotasks();
    expect(useCanvasStore.getState().saveState).toBe("Error");

    await vi.advanceTimersByTimeAsync(2000);
    await flushMicrotasks();
    expect(apiMock.saveSnapshot).toHaveBeenCalledTimes(2);
    expect(useCanvasStore.getState().saveState).toBe("Saved");
  });

  it("resets retry attempts when a new change arrives", async () => {
    apiMock.saveSnapshot.mockRejectedValue(new Error("offline"));

    useCanvasStore.getState().scheduleSave();
    await vi.advanceTimersByTimeAsync(2000);
    await flushMicrotasks();
    expect(apiMock.saveSnapshot).toHaveBeenCalledTimes(1);

    useCanvasStore.getState().scheduleSave();
    await vi.advanceTimersByTimeAsync(2000);
    await flushMicrotasks();
    expect(apiMock.saveSnapshot).toHaveBeenCalledTimes(2);
    expect(useCanvasStore.getState().saveState).toBe("Error");

    // 新一轮失败从 2 秒重试开始，而不是继续用上一轮的 5 秒。
    await vi.advanceTimersByTimeAsync(2000);
    await flushMicrotasks();
    expect(apiMock.saveSnapshot).toHaveBeenCalledTimes(3);
  });

  it("never runs two saves at the same time", async () => {
    let resolveFirst!: (value: { ok: boolean; version: number }) => void;
    apiMock.saveSnapshot.mockImplementationOnce(
      () => new Promise((resolve) => { resolveFirst = resolve; }),
    );

    useCanvasStore.getState().scheduleSave();
    await vi.advanceTimersByTimeAsync(2000);
    await flushMicrotasks();
    expect(apiMock.saveSnapshot).toHaveBeenCalledTimes(1);

    useCanvasStore.setState({ canvasName: "Changed during save" });
    useCanvasStore.getState().scheduleSave();
    await vi.advanceTimersByTimeAsync(2000);
    await flushMicrotasks();
    expect(apiMock.saveSnapshot).toHaveBeenCalledTimes(1);
    expect(apiMock.saveLayoutDelta).not.toHaveBeenCalled();

    resolveFirst({ ok: true, version: 1 });
    await flushMicrotasks();
    expect(apiMock.saveSnapshot).toHaveBeenCalledTimes(1);
    expect(apiMock.saveLayoutDelta).toHaveBeenCalledTimes(1);
  });

  it("skips saving for signed-out users and local canvases", async () => {
    authState.authenticated = false;
    useCanvasStore.getState().scheduleSave();
    await vi.advanceTimersByTimeAsync(5000);
    await flushMicrotasks();
    expect(apiMock.saveSnapshot).not.toHaveBeenCalled();
    expect(useCanvasStore.getState().saveState).toBe("Unsaved");

    authState.authenticated = true;
    useCanvasStore.setState({ activeCanvasId: "canvas-1", saveState: "Saved" });
    useCanvasStore.getState().scheduleSave();
    await vi.advanceTimersByTimeAsync(5000);
    await flushMicrotasks();
    expect(apiMock.saveSnapshot).not.toHaveBeenCalled();
  });

  it("passes keepalive to the save request", async () => {
    useCanvasStore.getState().scheduleSave();
    await useCanvasStore.getState().flushSave({ keepalive: true });

    expect(apiMock.saveSnapshot).toHaveBeenCalledWith(
      CANVAS_ID,
      expect.anything(),
      { keepalive: true },
    );
  });

  it("cancels a pending save when auth changes", async () => {
    useCanvasStore.getState().scheduleSave();
    resetSaveScheduler();
    await vi.advanceTimersByTimeAsync(5000);
    await flushMicrotasks();
    expect(apiMock.saveSnapshot).not.toHaveBeenCalled();
  });
});
