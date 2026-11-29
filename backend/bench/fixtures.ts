export interface BenchSeed {
  id: string;
  kind: string;
  title: string;
  body: string;
  x: number;
  y: number;
  width: number;
  metaLeft?: string;
  metaRight?: string;
  chips?: string[];
  thumbnailUrl?: string;
}

export interface BenchSnapshot {
  selectedNodeId: string;
  nodes: BenchSeed[];
  edges: Array<{ id: string; source: string; target: string; active?: boolean }>;
  timeline: Array<{ id: string; label: string }>;
  canvasName: string;
  guideMode: boolean;
  groups: unknown[];
  concepts: unknown[];
}

export function makeSnapshot(options: {
  count: number;
  bodySize?: number;
  imageCount?: number;
  imageBytes?: number;
}): BenchSnapshot {
  const { count, bodySize = 2000, imageCount = 0, imageBytes = 200_000 } = options;
  const image = `data:image/jpeg;base64,${"A".repeat(imageBytes)}`;
  const nodes: BenchSeed[] = [];
  for (let i = 0; i < count; i++) {
    const kind = i < imageCount ? "image" : ["text", "task", "note", "result", "free"][i % 5];
    nodes.push({
      id: `bench-node-${i}`,
      kind,
      title: `Bench node ${i}`,
      body:
        kind === "image"
          ? ""
          : `## Bench node ${i}\n\n${"Long body for payload measurement. ".repeat(
              Math.ceil(bodySize / 34),
            ).slice(0, bodySize)}`,
      x: (i % 20) * 360,
      y: Math.floor(i / 20) * 300,
      width: kind === "task" ? 380 : 340,
      metaLeft: kind,
      metaRight: kind === "task" ? "RUN TASK" : undefined,
      thumbnailUrl: kind === "image" ? image : undefined,
    });
  }
  return {
    selectedNodeId: nodes[0]?.id ?? "",
    nodes,
    edges: nodes.slice(1).map((node, index) => ({
      id: `bench-edge-${index + 1}`,
      source: nodes[index].id,
      target: node.id,
      active: false,
    })),
    timeline: [],
    canvasName: "bench",
    guideMode: false,
    groups: [],
    concepts: [],
  };
}

export function toLayoutOnly(snapshot: BenchSnapshot): Record<string, unknown> {
  return {
    ...snapshot,
    nodes: snapshot.nodes.map((node) => ({
      id: node.id,
      kind: node.kind,
      title: node.title,
      x: node.x,
      y: node.y,
      width: node.width,
      metaLeft: node.metaLeft,
      metaRight: node.metaRight,
      chips: node.chips,
      thumbnailUrl: node.thumbnailUrl,
    })),
  };
}

export function toLayoutWithUrls(snapshot: BenchSnapshot): Record<string, unknown> {
  const layout = toLayoutOnly(snapshot) as { nodes: Array<Record<string, unknown>> };
  return {
    ...layout,
    nodes: layout.nodes.map((node) => ({
      ...node,
      thumbnailUrl:
        typeof node.thumbnailUrl === "string" && node.thumbnailUrl.startsWith("data:")
          ? `https://cdn.example.com/${node.id}.jpg`
          : node.thumbnailUrl,
    })),
  };
}

export function toBodyPayload(snapshot: BenchSnapshot): Record<string, unknown> {
  return {
    nodeId: snapshot.nodes[Math.floor(snapshot.nodes.length / 2)]?.id,
    body: snapshot.nodes[Math.floor(snapshot.nodes.length / 2)]?.body ?? "",
  };
}
