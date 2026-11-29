import { BASE_NODE_WIDTH } from "@/data/node-defaults";
import { NODE_HEIGHT_BY_KIND } from "@/data/layout-constants";
import type { GoDeeperFlowNode } from "@/lib/types";

const GAP = 24;

function sizeOf(node: GoDeeperFlowNode) {
  return {
    width: node.measured?.width ?? node.data.width ?? BASE_NODE_WIDTH,
    height: node.measured?.height ?? NODE_HEIGHT_BY_KIND[node.data.kind] ?? 200,
  };
}

/** 0.2.1 的全量两两比较实现，用于同轮对照。 */
export function legacyResolveOverlaps(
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
