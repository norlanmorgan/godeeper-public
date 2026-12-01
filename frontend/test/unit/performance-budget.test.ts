import { describe, expect, it, vi } from "vitest";

vi.mock("zustand", async () => {
  return await vi.importActual<typeof import("zustand")>("zustand");
});

vi.mock("@/lib/api", () => ({
  api: {},
  APIError: class APIError extends Error {},
}));

vi.mock("@/lib/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
  return {
    ...actual,
    isAuthenticated: () => false,
    getUser: () => null,
  };
});

import { buildFlowNodes } from "@/lib/flow-nodes";
import { buildNode, toCanvasLayoutSnapshot } from "@/lib/canvas-store";
import type { GoDeeperFlowNode } from "@/lib/types";

/**
 * 确定性性能预算：不测耗时（CI 机器差异大），只测"体积与身份复用"，
 * 超预算直接让 npm test 失败，作为 CI 门禁。
 */
describe("performance budget", () => {
  it("keeps the layout snapshot free of full bodies", () => {
    const nodes = Array.from({ length: 500 }, (_, index) => buildNode({
      id: `node-${index}`,
      kind: "text",
      title: `Node ${index}`,
      body: "正".repeat(2000),
      bodyPreview: "正".repeat(280),
      bodyLoaded: true,
      x: index * 12,
      y: 0,
    }));

    const snapshot = toCanvasLayoutSnapshot({
      nodes,
      edges: [],
      selectedNodeId: "",
      timeline: [],
      canvasName: "Budget",
      guideMode: false,
      groups: [],
      concepts: [],
    } as never);

    const serialized = JSON.stringify(snapshot);
    const bytes = Buffer.byteLength(serialized, "utf8");

    expect(bytes).toBeLessThan(900 * 1024);
    expect(snapshot.nodes).toHaveLength(500);
    expect(snapshot.nodes.every((node) => (node.bodyPreview ?? "").length <= 280)).toBe(true);
    expect(snapshot.nodes.every((node) => node.bodyLoaded === false)).toBe(true);
    expect(serialized.includes("正".repeat(2000))).toBe(false);
  });

  it("keeps object identity for unchanged nodes", () => {
    const nodes: GoDeeperFlowNode[] = Array.from({ length: 1000 }, (_, index) => buildNode({
      id: `node-${index}`,
      kind: "text",
      title: `Node ${index}`,
      body: "body",
      x: index * 10,
      y: 0,
    }));

    const input = {
      nodes,
      groupFrames: [],
      socraticActive: false,
      socraticNodes: [],
      filteredNodeIds: null,
      selectedNodeIds: [],
      focusNodeId: null,
      focusMode: false,
      focusPath: new Set<string>(),
    };

    const first = buildFlowNodes(input);
    const changed = nodes.map((node, index) => (
      index === 500 ? { ...node, data: { ...node.data, title: "Changed" } } : node
    ));
    const second = buildFlowNodes({ ...input, nodes: changed });

    const reused = second.filter((node, index) => node === first[index]).length;
    expect(reused).toBe(999);
  });
});
