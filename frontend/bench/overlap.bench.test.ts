import { describe, expect, it } from "vitest";
import { resolveOverlaps } from "@/lib/canvas-store";
import { legacyResolveOverlaps } from "./legacy-overlap";
import { makeNodes } from "./fixtures";
import { median, round, writeBench } from "./report";

describe("overlap resolution benchmark", () => {
  it("measures collision settlement time", () => {
    const dense: Record<string, number> = {};
    const sparse: Record<string, number> = {};
    const legacyDense: Record<string, number> = {};
    const legacySparse: Record<string, number> = {};
    for (const count of [200, 500, 1000]) {
      for (const [target, legacy, spacing, columns] of [
        [dense, legacyDense, 30, 20],
        [sparse, legacySparse, 360, 32],
      ] as const) {
        const nodes = makeNodes({ count, bodySize: 200, spacing, columns });
        const fixed = new Set([nodes[0].id]);
        const samples: number[] = [];
        const legacySamples: number[] = [];
        for (let i = 0; i < 3; i++) {
          const start = performance.now();
          resolveOverlaps(nodes, fixed, 16);
          samples.push(performance.now() - start);

          const legacyStart = performance.now();
          legacyResolveOverlaps(nodes, fixed, 16, new Set());
          legacySamples.push(performance.now() - legacyStart);
        }
        target[`n${count}`] = round(median(samples), 2);
        legacy[`n${count}`] = round(median(legacySamples), 2);
      }
    }
    writeBench("overlap", {
      msBySize: dense,
      msBySizeSparse: sparse,
      msBySizeLegacy: legacyDense,
      msBySizeLegacySparse: legacySparse,
    });
    expect(dense.n200).toBeGreaterThanOrEqual(0);
  });
});
