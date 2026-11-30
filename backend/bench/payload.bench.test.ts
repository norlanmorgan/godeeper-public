import { describe, expect, it } from "vitest";
import { makeSnapshot, toBodyPayload, toLayoutOnly, toLayoutWithUrls } from "./fixtures";
import { writeBench } from "./report";

const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value), "utf8");

describe("canvas payload sizes", () => {
  it("measures full snapshot, layout-only and body payload bytes", () => {
    const snapshot = makeSnapshot({ count: 500, bodySize: 2000, imageCount: 5, imageBytes: 200_000 });
    const layout = toLayoutOnly(snapshot);
    const layoutWithUrls = toLayoutWithUrls(snapshot);
    const body = toBodyPayload(snapshot);
    const middle = snapshot.nodes[Math.floor(snapshot.nodes.length / 2)];

    const result = {
      nodes: snapshot.nodes.length,
      fullBytes: bytes(snapshot),
      layoutBytes: bytes(layout),
      layoutWithUrlsBytes: bytes(layoutWithUrls),
      oneBodyBytes: bytes(body),
      deltaTargetBytes: bytes({ upserts: [middle], deletes: [] }),
    };
    writeBench("payload", result);
    expect(result.fullBytes).toBeGreaterThan(result.layoutBytes);
  });
});
