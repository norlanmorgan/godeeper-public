import { describe, expect, it } from "vitest";
import { resolveOverlaps } from "@/lib/canvas-store";
import { BASE_NODE_WIDTH } from "@/data/node-defaults";
import { NODE_HEIGHT_BY_KIND } from "@/data/layout-constants";
import type { GoDeeperFlowNode } from "@/lib/types";
import { makeNodes } from "../../bench/fixtures";

const GAP = 24;
const ITERATIONS = 16;

function sizeOf(node: GoDeeperFlowNode) {
  return {
    width: node.measured?.width ?? node.data.width ?? BASE_NODE_WIDTH,
    height: node.measured?.height ?? NODE_HEIGHT_BY_KIND[node.data.kind] ?? 200,
  };
}

/** 优化前的全量两两比较实现，用作等价性参照。 */
function reference(
  nodes: GoDeeperFlowNode[],
  fixedIds: ReadonlySet<string>,
  iterations: number,
  lockedIds: ReadonlySet<string>,
) {
  const result = nodes.map((node) => ({ ...node, position: { ...node.position } }));
  for (let iter = 0; iter < iterations; iter++) {
    let moved = false;
    for (let i = 0; i < result.length; i++) {
      const a = result[i];
      if (a.hidden) continue;
      const sa = sizeOf(a);
      for (let j = i + 1; j < result.length; j++) {
        const b = result[j];
        if (b.hidden) continue;
        const sb = sizeOf(b);
        const aL = a.position.x, aT = a.position.y, aR = aL + sa.width, aB = aT + sa.height;
        const bL = b.position.x, bT = b.position.y, bR = bL + sb.width, bB = bT + sb.height;
        const gapX = Math.max(aL, bL) - Math.min(aR, bR);
        const gapY = Math.max(aT, bT) - Math.min(aB, bB);
        if (gapX >= GAP || gapY >= GAP) continue;
        const penX = GAP - gapX;
        const penY = GAP - gapY;
        const alongX = penX <= penY;
        const fixedA = fixedIds.has(a.id);
        const fixedB = fixedIds.has(b.id);
        const lockedA = lockedIds.has(a.id);
        const lockedB = lockedIds.has(b.id);
        if (lockedA && lockedB) continue;
        if (fixedA && fixedB && !lockedA && !lockedB) continue;
        const dx = (aL + sa.width / 2) - (bL + sb.width / 2);
        const dy = (aT + sa.height / 2) - (bT + sb.height / 2);
        const dirX = dx === 0 ? 1 : Math.sign(dx);
        const dirY = dy === 0 ? 1 : Math.sign(dy);
        let pushA: boolean;
        if (lockedA || lockedB) pushA = lockedB;
        else pushA = fixedB && !fixedA;
        const node = pushA ? a : b;
        const signX = pushA ? dirX : -dirX;
        const signY = pushA ? dirY : -dirY;
        if (alongX) node.position = { ...node.position, x: node.position.x + signX * penX };
        else node.position = { ...node.position, y: node.position.y + signY * penY };
        moved = true;
      }
    }
    if (!moved) break;
  }
  return result;
}

describe("resolveOverlaps equivalence", () => {
  for (const count of [20, 60, 120, 200]) {
    for (const spacing of [10, 30, 80]) {
      it(`matches the full pairwise reference (n=${count}, spacing=${spacing})`, () => {
        const nodes = makeNodes({ count, bodySize: 10, spacing, columns: 8 });
        const fixed = new Set([nodes[0].id, nodes[Math.floor(count / 2)].id]);
        const locked = new Set([nodes[1].id]);

        const actual = resolveOverlaps(nodes, fixed, ITERATIONS, locked);
        const expected = reference(nodes, fixed, ITERATIONS, locked);

        for (let i = 0; i < nodes.length; i++) {
          expect(actual[i].position.x).toBeCloseTo(expected[i].position.x, 6);
          expect(actual[i].position.y).toBeCloseTo(expected[i].position.y, 6);
        }
      });
    }
  }

  it("keeps untouched node objects by reference on large canvases", () => {
    const nodes = makeNodes({ count: 600, bodySize: 10, spacing: 400, columns: 30 });
    const result = resolveOverlaps(nodes, new Set(), 4, new Set());
    let same = 0;
    for (let i = 0; i < nodes.length; i++) if (result[i] === nodes[i]) same++;
    expect(same).toBeGreaterThan(nodes.length / 2);
  });
});
