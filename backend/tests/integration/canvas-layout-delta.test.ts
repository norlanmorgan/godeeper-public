import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("../../src/middleware/auth", () => ({
  authMiddleware: async (c: any, next: any) => {
    c.set("user", {
      id: "60000000-0000-4000-8000-000000000006",
      email: "layout-delta@godeeper.local",
      display_name: null,
      membership: "pro",
      api_key_enc: null,
      api_provider: null,
    });
    await next();
  },
}));

import { app } from "../../src/app";
import { db } from "../../src/db";
import { canvases, nodes } from "../../src/db/schema";
import { and, eq } from "drizzle-orm";
import { createCanvasFor, createNodeFor, removeUser, resetUser } from "../helpers/db";

const USER_ID = "60000000-0000-4000-8000-000000000006";

function jsonRequest(method: string, body: unknown) {
  return {
    method,
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  };
}

describe("canvas layout delta and node bodies", () => {
  let canvasId = "";

  beforeAll(async () => {
    await resetUser(USER_ID, "layout-delta@godeeper.local");
    const canvas = await createCanvasFor(USER_ID, "Layout Delta");
    canvasId = canvas.id;
    await createNodeFor(canvasId, USER_ID, "layout-node-a");
    await db.update(nodes).set({ body: "full body from nodes table" })
      .where(and(eq(nodes.id, "layout-node-a"), eq(nodes.canvasId, canvasId)));
  });

  afterAll(async () => {
    await db.delete(canvases).where(eq(canvases.id, canvasId));
    await removeUser(USER_ID);
  });

  it("applies a layout delta with optimistic versioning", async () => {
    const first = await app.request(`/canvas/${canvasId}/layout`, jsonRequest("PATCH", {
      baseVersion: 0,
      nodeUpserts: [{ id: "layout-node-a", kind: "text", title: "A", x: 10, y: 20, width: 340, bodyPreview: "preview" }],
      edgeUpserts: [{ id: "edge-a", source: "layout-node-a", target: "layout-node-a" }],
    }));
    expect(first.status).toBe(200);
    const saved = await first.json() as { version: number };
    expect(saved.version).toBe(1);

    const conflict = await app.request(`/canvas/${canvasId}/layout`, jsonRequest("PATCH", {
      baseVersion: 0,
      nodeUpserts: [{ id: "layout-node-a", x: 99 }],
    }));
    expect(conflict.status).toBe(409);

    const row = await db.select().from(canvases).where(eq(canvases.id, canvasId));
    const snapshot = row[0].snapshot as { nodes?: Array<Record<string, unknown>>; edges?: unknown[] };
    expect(snapshot.nodes?.find((node) => node.id === "layout-node-a")?.body).toBeUndefined();
    expect(snapshot.edges).toHaveLength(1);
  });

  it("supports ETag revalidation for canvas reads", async () => {
    const first = await app.request(`/canvas/${canvasId}`);
    expect(first.status).toBe(200);
    const etag = first.headers.get("etag");
    expect(etag).toBeTruthy();
    const second = await app.request(`/canvas/${canvasId}`, {
      headers: { "if-none-match": etag! },
    });
    expect(second.status).toBe(304);
  });

  it("returns node bodies in a bounded batch", async () => {
    const response = await app.request(`/canvas/${canvasId}/node-bodies?ids=layout-node-a`);
    expect(response.status).toBe(200);
    const body = await response.json() as { bodies: Record<string, string>; truncated: string[] };
    expect(body.bodies["layout-node-a"]).toContain("full body");
    expect(Array.isArray(body.truncated)).toBe(true);
  });
});
