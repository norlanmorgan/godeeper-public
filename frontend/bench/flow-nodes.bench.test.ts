import { describe, expect, it } from "vitest";
import { buildFlowNodes } from "@/lib/flow-nodes";
import type { GoDeeperFlowNode } from "@/lib/types";
import { makeNodes, updateOneNode } from "./fixtures";
import { median, round, writeBench } from "./report";

function args(nodes: GoDeeperFlowNode[], selectedNodeIds: string[] = []) {
  return {
    nodes,
    groupFrames: [] as GoDeeperFlowNode[],
    socraticActive: false,
    socraticNodes: [] as GoDeeperFlowNode[],
    filteredNodeIds: null,
    selectedNodeIds,
    focusNodeId: null,
    focusMode: false,
    focusPath: new Set<string>(),
  };
}

describe("flow nodes benchmark", () => {
  it("measures build time and identity retention for a single-node edit", () => {
    const nodes = makeNodes({ count: 1000, bodySize: 2000 });
    const first = buildFlowNodes(args(nodes));
    expect(first).toHaveLength(nodes.length);

    const updatedNodes = updateOneNode(nodes, 500);
    const second = buildFlowNodes(args(updatedNodes));

    const firstById = new Map(first.map((node) => [node.id, node]));
    let retained = 0;
    for (const node of second) {
      if (firstById.get(node.id) === node) retained++;
    }

    const times: number[] = [];
    for (let i = 0; i < 7; i++) {
      const start = performance.now();
      buildFlowNodes(args(updatedNodes));
      times.push(performance.now() - start);
    }

    const result = {
      count: nodes.length,
      identityRetention: round(retained / nodes.length, 4),
      retainedNodes: retained,
      buildMsMedian: round(median(times), 2),
    };
    writeBench("flow-nodes", result);
    expect(result.count).toBe(1000);
  });
});
