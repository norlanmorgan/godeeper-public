import { describe, expect, it } from "vitest";
import { applyLayoutDelta } from "../../src/services/canvas.service";

describe("applyLayoutDelta", () => {
  it("upserts and deletes nodes and edges by id", () => {
    const next = applyLayoutDelta(
      {
        nodes: [{ id: "a", x: 0 }, { id: "b", x: 10 }],
        edges: [{ id: "e1", source: "a", target: "b" }],
        timeline: [],
        canvasName: "old",
      },
      {
        nodeUpserts: [{ id: "b", x: 20 }, { id: "c", x: 30 }],
        nodeDeletes: ["a"],
        edgeUpserts: [{ id: "e2", source: "b", target: "c" }],
        edgeDeletes: ["e1"],
        canvasName: "new",
      },
    );

    expect(next.nodes?.map((node) => node.id).sort()).toEqual(["b", "c"]);
    expect(next.nodes?.find((node) => node.id === "b")?.x).toBe(20);
    expect(next.edges?.map((edge) => edge.id)).toEqual(["e2"]);
    expect(next.canvasName).toBe("new");
  });

  it("rejects snapshots above the node cap", () => {
    const nodes = Array.from({ length: 2_001 }, (_, index) => ({ id: `n-${index}` }));
    expect(() => applyLayoutDelta({ nodes: [], edges: [] }, { nodeUpserts: nodes })).toThrow(
      "TOO_MANY_NODES",
    );
  });
});
