import { describe, expect, it } from "vitest";
import {
  toCanvasLayoutSnapshot,
  toCanvasNodeSeed,
  toCanvasStateSnapshot,
  useCanvasStore,
} from "@/lib/canvas-store";
import type { GoDeeperFlowNode } from "@/lib/types";
import { makeEdges, makeNodes, updateOneNode } from "./fixtures";
import { median, round, writeBench } from "./report";

describe("canvas snapshot benchmark", () => {
  it("measures full snapshot bytes and the delta target", () => {
    const nodes = makeNodes({ count: 500, bodySize: 2000, imageCount: 5, imageBytes: 200_000 });
    const edges = makeEdges(nodes);
    useCanvasStore.setState({
      nodes,
      edges,
      groups: [],
      concepts: [],
      timeline: [],
      canvasName: "bench",
      guideMode: false,
      selectedNodeId: nodes[0].id,
      selectedNodeIds: [nodes[0].id],
    });

    const state = useCanvasStore.getState();
    const samples: number[] = [];
    let snapshot: ReturnType<typeof toCanvasStateSnapshot> | null = null;
    for (let i = 0; i < 5; i++) {
      const start = performance.now();
      snapshot = toCanvasStateSnapshot(state);
      samples.push(performance.now() - start);
    }
    const fullBytes = Buffer.byteLength(JSON.stringify(snapshot), "utf8");
    const layoutBytes = Buffer.byteLength(JSON.stringify(toCanvasLayoutSnapshot(state)), "utf8");

    const updated = updateOneNode(nodes, 250);
    const changed: GoDeeperFlowNode = updated[250];
    const deltaBytes = Buffer.byteLength(
      JSON.stringify({ upserts: [toCanvasNodeSeed(changed)], deletes: [] }),
      "utf8",
    );

    writeBench("snapshot", {
      nodes: nodes.length,
      edges: edges.length,
      fullBytes,
      layoutBytes,
      deltaTargetBytes: deltaBytes,
      buildMsMedian: round(median(samples), 2),
    });
    expect(fullBytes).toBeGreaterThan(0);
  });
});
