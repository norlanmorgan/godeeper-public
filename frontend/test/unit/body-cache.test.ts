import { beforeEach, describe, expect, it } from "vitest";
import {
  getMemoryBody,
  getStoredBodies,
  rememberBody,
  resetBodyCache,
} from "@/lib/body-cache";

describe("body cache", () => {
  beforeEach(() => {
    resetBodyCache();
  });

  it("keeps bodies in memory per canvas", () => {
    rememberBody("canvas-a", "node-1", "full body");
    expect(getMemoryBody("canvas-a", "node-1")?.body).toBe("full body");
    expect(getMemoryBody("canvas-b", "node-1")).toBeNull();
  });

  it("returns cached bodies in bulk", async () => {
    rememberBody("canvas-a", "node-1", "one");
    rememberBody("canvas-a", "node-2", "two");

    const result = await getStoredBodies("canvas-a", ["node-1", "node-2", "missing"]);
    expect(result.get("node-1")?.body).toBe("one");
    expect(result.get("node-2")?.body).toBe("two");
    expect(result.has("missing")).toBe(false);
  });

  it("ignores empty bodies", () => {
    rememberBody("canvas-a", "node-1", "");
    expect(getMemoryBody("canvas-a", "node-1")).toBeNull();
  });

  it("clears everything on reset", () => {
    rememberBody("canvas-a", "node-1", "body");
    resetBodyCache();
    expect(getMemoryBody("canvas-a", "node-1")).toBeNull();
  });
});
