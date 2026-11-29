import { describe, expect, it } from "vitest";
import { useCanvasStore } from "@/lib/canvas-store";
import { makeEdges, makeNodes } from "./fixtures";
import { median, round, writeBench } from "./report";

describe("undo history benchmark", () => {
  it("measures history snapshot cost", () => {
    const nodes = makeNodes({ count: 1000, bodySize: 2000 });
    const edges = makeEdges(nodes);
    useCanvasStore.setState({ nodes, edges, selectedNodeId: nodes[0].id, selectedNodeIds: [nodes[0].id] });

    const heapBefore = process.memoryUsage().heapUsed;
    const samples: number[] = [];
    for (let i = 0; i < 10; i++) {
      const start = performance.now();
      useCanvasStore.getState().pushHistory();
      samples.push(performance.now() - start);
    }
    const heapAfter = process.memoryUsage().heapUsed;

    writeBench("history", {
      nodes: nodes.length,
      edges: edges.length,
      pushMsMedian: round(median(samples), 3),
      heapDeltaBytes: heapAfter - heapBefore,
      canUndo: useCanvasStore.getState().canUndo,
    });
    expect(useCanvasStore.getState().canUndo).toBe(true);
  });
});
