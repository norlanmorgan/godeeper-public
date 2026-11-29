import { buildEdge, buildNode } from "@/lib/canvas-store";
import type { CanvasNodeSeed, GoDeeperFlowEdge, GoDeeperFlowNode } from "@/lib/types";

export const BENCH_KINDS: CanvasNodeSeed["kind"][] = ["text", "task", "note", "result", "free"];

function bodyFor(index: number, size = 2000): string {
  const heading = `## Bench node ${index}\n\n`;
  const paragraph =
    "This fixture models a realistic node body with several sentences, inline `code`, a list, and enough text to make Markdown parsing measurable. ";
  const line = `- item ${index}-`;
  let body = heading;
  while (body.length < size) body += paragraph + line + "\n";
  return body.slice(0, size);
}

export interface FixtureOptions {
  count: number;
  bodySize?: number;
  imageCount?: number;
  imageBytes?: number;
  spacing?: number;
  columns?: number;
}

export function makeSeed(options: FixtureOptions): CanvasNodeSeed[] {
  const {
    count,
    bodySize = 2000,
    imageCount = 0,
    imageBytes = 200_000,
    spacing = 30,
    columns = 20,
  } = options;
  const imagePayload = `data:image/jpeg;base64,${"A".repeat(Math.max(0, imageBytes))}`;
  const seeds: CanvasNodeSeed[] = [];
  for (let i = 0; i < count; i++) {
    const kind = i < imageCount ? "image" : BENCH_KINDS[i % BENCH_KINDS.length];
    seeds.push({
      id: `bench-node-${i}`,
      kind,
      title: `Bench node ${i}`,
      body: kind === "image" ? "" : bodyFor(i, bodySize),
      x: (i % columns) * spacing,
      y: Math.floor(i / columns) * spacing,
      width: kind === "task" ? 380 : 340,
      thumbnailUrl: kind === "image" ? imagePayload : undefined,
      metaLeft: kind,
      metaRight: kind === "task" ? "RUN TASK" : undefined,
      chips: kind === "task" ? ["context one", "context two"] : undefined,
    });
  }
  return seeds;
}

export function makeNodes(options: FixtureOptions): GoDeeperFlowNode[] {
  return makeSeed(options).map((seed) => buildNode(seed));
}

export function makeEdges(nodes: GoDeeperFlowNode[]): GoDeeperFlowEdge[] {
  const edges: GoDeeperFlowEdge[] = [];
  for (let i = 1; i < nodes.length; i++) {
    edges.push(
      buildEdge({
        id: `bench-edge-${i}`,
        source: nodes[i - 1].id,
        target: nodes[i].id,
      }),
    );
  }
  return edges;
}

export function updateOneNode(nodes: GoDeeperFlowNode[], index = Math.floor(nodes.length / 2)): GoDeeperFlowNode[] {
  return nodes.map((node, i) =>
    i === index
      ? {
          ...node,
          data: {
            ...node.data,
            body: `${node.data.body}\n\nupdated`,
          },
        }
      : node,
  );
}
