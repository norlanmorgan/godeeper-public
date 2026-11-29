import { describe, expect, it } from "vitest";
import { toCanvasLayoutSnapshot, type CanvasStore } from "@/lib/canvas-store";
import { buildNode } from "@/lib/canvas-store";

function storeWithBody(body: string) {
  const node = buildNode({
    id: "n1",
    kind: "text",
    title: "Node",
    body,
    x: 12,
    y: 34,
  });
  return {
    nodes: [node],
    edges: [],
    selectedNodeId: "n1",
    timeline: Array.from({ length: 250 }, (_, index) => ({
      id: `t-${index}`,
      title: "t",
      body: "b",
    })),
    canvasName: "Bench",
    guideMode: false,
    groups: [],
    concepts: [],
  } as unknown as CanvasStore;
}

describe("toCanvasLayoutSnapshot", () => {
  it("omits bodies, keeps a preview and trims the timeline", () => {
    const snapshot = toCanvasLayoutSnapshot(storeWithBody("x".repeat(900)));
    const node = snapshot.nodes[0] as Record<string, unknown>;
    expect(node.body).toBeUndefined();
    expect(String(node.bodyPreview)).toHaveLength(280);
    expect(node.bodyLoaded).toBe(false);
    expect(snapshot.timeline).toHaveLength(200);
  });

  it("keeps short bodies entirely in the preview", () => {
    const snapshot = toCanvasLayoutSnapshot(storeWithBody("short body"));
    expect(snapshot.nodes[0].bodyPreview).toBe("short body");
  });
});
