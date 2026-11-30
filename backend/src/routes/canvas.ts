import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { authMiddleware } from "../middleware/auth";
import { checkCanvasLimit } from "../middleware/membership";
import { invalidId, isUuid, readJsonBody } from "../lib/params";
import type { Variables } from "../types";
import * as canvasService from "../services/canvas.service";

const canvas = new Hono<{ Variables: Variables }>();

canvas.use("/*", authMiddleware);

canvas.get("/", async (c) => {
  const user = c.get("user");
  const list = await canvasService.listCanvases(user.id);
  return c.json(list);
});

canvas.post("/", checkCanvasLimit, zValidator("json", z.object({ title: z.string().optional() })), async (c) => {
  const user = c.get("user");
  const { title } = c.req.valid("json");
  const result = await canvasService.createCanvas(user.id, title ?? "Untitled Canvas");
  return c.json(result, 201);
});

canvas.get("/:id", async (c) => {
  const id = c.req.param("id");
  if (!isUuid(id)) return invalidId(c, "canvas id");
  const user = c.get("user");
  const result = await canvasService.getCanvas(id, user.id);
  if (!result) return c.json({ error: "Not found" }, 404);
  const etag = `W/"${result.snapshotVersion ?? 0}-${new Date(result.updatedAt).getTime()}"`;
  if (c.req.header("if-none-match") === etag) {
    return c.body(null, 304, { ETag: etag, "Cache-Control": "private, no-cache" });
  }
  c.header("ETag", etag);
  c.header("Cache-Control", "private, no-cache");
  return c.json(result);
});

const layoutDeltaSchema = z.object({
  baseVersion: z.number().int().min(0),
  nodeUpserts: z.array(z.object({ id: z.string().min(1).max(200) }).passthrough()).max(2_000).optional(),
  nodeDeletes: z.array(z.string().max(200)).max(2_000).optional(),
  edgeUpserts: z.array(z.object({ id: z.string().min(1).max(200) }).passthrough()).max(4_000).optional(),
  edgeDeletes: z.array(z.string().max(200)).max(4_000).optional(),
  groups: z.unknown().optional(),
  concepts: z.unknown().optional(),
  canvasName: z.string().max(200).optional(),
  guideMode: z.boolean().optional(),
  selectedNodeId: z.string().max(200).optional(),
});

const updateSchema = z.object({
  title: z.string().optional(),
  isPublic: z.boolean().optional(),
  allowPublicComments: z.boolean().optional(),
});

canvas.put("/:id", zValidator("json", updateSchema), async (c) => {
  const id = c.req.param("id");
  if (!isUuid(id)) return invalidId(c, "canvas id");
  const user = c.get("user");
  const data = c.req.valid("json");
  const result = await canvasService.updateCanvas(id, user.id, data);
  if (!result) return c.json({ error: "Not found" }, 404);
  return c.json(result);
});

canvas.put("/:id/snapshot", async (c) => {
  const id = c.req.param("id");
  if (!isUuid(id)) return invalidId(c, "canvas id");

  const body = await readJsonBody(c);
  if (!body.ok) return c.json({ error: body.error }, body.status);

  const snapshot = body.value;
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    return c.json({ error: "Snapshot must be an object" }, 400);
  }
  const record = snapshot as Record<string, unknown>;
  if (record.nodes !== undefined && !Array.isArray(record.nodes)) {
    return c.json({ error: "Snapshot.nodes must be an array" }, 400);
  }
  if (record.edges !== undefined && !Array.isArray(record.edges)) {
    return c.json({ error: "Snapshot.edges must be an array" }, 400);
  }
  if ((record.nodes as unknown[] | undefined)?.length && (record.nodes as unknown[]).length > 2_000) {
    return c.json({ error: "Snapshot contains too many nodes" }, 400);
  }

  const user = c.get("user");
  await canvasService.saveSnapshot(id, user.id, snapshot);
  return c.json({ ok: true });
});

canvas.patch("/:id/layout", async (c) => {
  const id = c.req.param("id");
  if (!isUuid(id)) return invalidId(c, "canvas id");
  const body = await readJsonBody(c, 1_500_000);
  if (!body.ok) return c.json({ error: body.error }, body.status);
  const parsed = layoutDeltaSchema.safeParse(body.value);
  if (!parsed.success) {
    return c.json({ error: "Invalid layout delta", issues: parsed.error.issues }, 400);
  }
  const user = c.get("user");
  const { baseVersion, ...delta } = parsed.data;
  const result = await canvasService.applySnapshotDelta(id, user.id, baseVersion, delta);
  if (result.status === "not_found") return c.json({ error: "Not found" }, 404);
  if (result.status === "conflict") {
    return c.json({ error: "Version conflict", version: result.version }, 409);
  }
  return c.json({ ok: true, version: result.version });
});

canvas.get("/:id/node-bodies", async (c) => {
  const id = c.req.param("id");
  if (!isUuid(id)) return invalidId(c, "canvas id");
  const ids = (c.req.query("ids") ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
    .slice(0, 50);
  const user = c.get("user");
  const bodies = await canvasService.getNodeBodies(id, user.id, ids);
  return c.json({ bodies });
});

canvas.delete("/:id", async (c) => {
  const id = c.req.param("id");
  if (!isUuid(id)) return invalidId(c, "canvas id");
  const user = c.get("user");
  await canvasService.deleteCanvas(id, user.id);
  return c.json({ ok: true });
});

export default canvas;
