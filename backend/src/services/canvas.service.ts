import { db } from "../db";
import { canvases, nodes } from "../db/schema";
import { and, eq, isNotNull, isNull, lt, inArray, sql } from "drizzle-orm";

export interface LayoutDelta {
  nodeUpserts?: Array<Record<string, unknown> & { id: string }>;
  nodeDeletes?: string[];
  edgeUpserts?: Array<Record<string, unknown> & { id: string }>;
  edgeDeletes?: string[];
  groups?: unknown;
  concepts?: unknown;
  canvasName?: string;
  guideMode?: boolean;
  selectedNodeId?: string;
}

interface StoredSnapshot {
  selectedNodeId?: string;
  nodes?: Array<Record<string, unknown> & { id: string }>;
  edges?: Array<Record<string, unknown> & { id: string }>;
  timeline?: unknown[];
  canvasName?: string;
  guideMode?: boolean;
  groups?: unknown;
  concepts?: unknown;
  [key: string]: unknown;
}

function asSnapshot(value: unknown): StoredSnapshot {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { nodes: [], edges: [], timeline: [] };
  }
  const snapshot = value as StoredSnapshot;
  return {
    ...snapshot,
    nodes: Array.isArray(snapshot.nodes) ? snapshot.nodes : [],
    edges: Array.isArray(snapshot.edges) ? snapshot.edges : [],
    timeline: Array.isArray(snapshot.timeline) ? snapshot.timeline : [],
  };
}

function mergeById(
  current: Array<Record<string, unknown> & { id: string }>,
  upserts: Array<Record<string, unknown> & { id: string }> | undefined,
  deletes: string[] | undefined,
) {
  const map = new Map(current.map((item) => [item.id, item]));
  for (const item of upserts ?? []) map.set(item.id, item);
  for (const id of deletes ?? []) map.delete(id);
  return [...map.values()];
}

export function applyLayoutDelta(snapshot: unknown, delta: LayoutDelta): StoredSnapshot {
  const current = asSnapshot(snapshot);
  const nextNodes = mergeById(current.nodes ?? [], delta.nodeUpserts, delta.nodeDeletes);
  const nextEdges = mergeById(current.edges ?? [], delta.edgeUpserts, delta.edgeDeletes);
  if (nextNodes.length > 2_000) throw new Error("TOO_MANY_NODES");
  return {
    ...current,
    ...(delta.canvasName !== undefined ? { canvasName: delta.canvasName } : {}),
    ...(delta.guideMode !== undefined ? { guideMode: delta.guideMode } : {}),
    ...(delta.selectedNodeId !== undefined ? { selectedNodeId: delta.selectedNodeId } : {}),
    ...(delta.groups !== undefined ? { groups: delta.groups } : {}),
    ...(delta.concepts !== undefined ? { concepts: delta.concepts } : {}),
    nodes: nextNodes,
    edges: nextEdges,
  };
}

export async function listCanvases(userId: string) {
  return db.select({
    id: canvases.id,
    title: canvases.title,
    nodeCount: canvases.nodeCount,
    isPublic: canvases.isPublic,
    updatedAt: canvases.updatedAt,
    createdAt: canvases.createdAt,
  }).from(canvases).where(and(eq(canvases.userId, userId), isNull(canvases.deletedAt)));
}

export async function getCanvas(canvasId: string, userId: string) {
  const result = await db.select().from(canvases)
    .where(and(eq(canvases.id, canvasId), eq(canvases.userId, userId), isNull(canvases.deletedAt)))
    .limit(1);
  return result[0] ?? null;
}

export async function createCanvas(userId: string, title: string) {
  await purgeExpiredCanvases(userId);
  const result = await db.insert(canvases).values({
    userId,
    title,
    snapshot: { nodes: [], edges: [] },
  }).returning();
  return result[0];
}

export async function saveSnapshot(canvasId: string, userId: string, snapshot: unknown) {
  const nodeCount = Array.isArray((snapshot as { nodes?: unknown[] })?.nodes)
    ? (snapshot as { nodes: unknown[] }).nodes.length
    : 0;
  const [row] = await db.update(canvases)
    .set({
      snapshot,
      nodeCount,
      updatedAt: new Date(),
      snapshotVersion: sql`${canvases.snapshotVersion} + 1`,
    })
    .where(and(eq(canvases.id, canvasId), eq(canvases.userId, userId), isNull(canvases.deletedAt)))
    .returning({ version: canvases.snapshotVersion });
  return { version: row?.version ?? null };
}

export type DeltaResult =
  | { status: "ok"; version: number; snapshot: StoredSnapshot }
  | { status: "conflict"; version: number; snapshot: StoredSnapshot }
  | { status: "not_found" };

/** 带乐观锁的布局增量保存：同一画布并发写入时只会有一个版本成功。 */
export async function applySnapshotDelta(
  canvasId: string,
  userId: string,
  baseVersion: number,
  delta: LayoutDelta,
): Promise<DeltaResult> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ snapshot: canvases.snapshot, version: canvases.snapshotVersion })
      .from(canvases)
      .where(and(eq(canvases.id, canvasId), eq(canvases.userId, userId), isNull(canvases.deletedAt)))
      .limit(1)
      .for("update");
    if (!row) return { status: "not_found" } as const;
    if (row.version !== baseVersion) {
      return { status: "conflict", version: row.version, snapshot: asSnapshot(row.snapshot) } as const;
    }
    const next = applyLayoutDelta(row.snapshot, delta);
    const [updated] = await tx.update(canvases)
      .set({
        snapshot: next,
        nodeCount: next.nodes?.length ?? 0,
        updatedAt: new Date(),
        snapshotVersion: row.version + 1,
      })
      .where(and(eq(canvases.id, canvasId), eq(canvases.userId, userId), isNull(canvases.deletedAt)))
      .returning({ version: canvases.snapshotVersion });
    return { status: "ok", version: updated.version, snapshot: next } as const;
  });
}

const BODY_TOTAL_BYTES = 512 * 1024;
const BODY_ITEM_BYTES = 64 * 1024;

/** 按 UTF-8 字节截断，避免把多字节字符切成乱码。 */
function truncateUtf8(text: string, maxBytes: number): string {
  if (Buffer.byteLength(text, "utf8") <= maxBytes) return text;
  let used = 0;
  let result = "";
  for (const char of text) {
    const size = Buffer.byteLength(char, "utf8");
    if (used + size > maxBytes) break;
    used += size;
    result += char;
  }
  return `${result}\n…`;
}

/** 按 id 批量取正文，限制条数与总字节，避免一次拉回整张画布。 */
export async function getNodeBodies(canvasId: string, userId: string, ids: string[]) {
  if (ids.length === 0) return { bodies: {}, truncated: [] as string[] };
  const rows = await db.select({ id: nodes.id, body: nodes.body })
    .from(nodes)
    .where(and(eq(nodes.canvasId, canvasId), eq(nodes.userId, userId), inArray(nodes.id, ids)))
    .limit(50);
  const bodies: Record<string, string> = {};
  const truncated: string[] = [];
  let total = 0;
  for (const row of rows) {
    const raw = row.body ?? "";
    const body = truncateUtf8(raw, BODY_ITEM_BYTES - 4);
    if (body !== raw) truncated.push(row.id);
    const size = Buffer.byteLength(body, "utf8");
    if (total + size > BODY_TOTAL_BYTES) break;
    total += size;
    bodies[row.id] = body;
  }
  return { bodies, truncated };
}

export async function updateCanvas(
  canvasId: string,
  userId: string,
  data: { title?: string; isPublic?: boolean; allowPublicComments?: boolean },
) {
  const result = await db.update(canvases)
    .set({ ...data, updatedAt: new Date() })
    .where(and(eq(canvases.id, canvasId), eq(canvases.userId, userId), isNull(canvases.deletedAt)))
    .returning();
  return result[0] ?? null;
}

export async function deleteCanvas(canvasId: string, userId: string) {
  await db.update(canvases)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(canvases.id, canvasId), eq(canvases.userId, userId), isNull(canvases.deletedAt)));
}

/** 公开发布的画布：不校验登录，只返回只读内容，不暴露归属信息 */
export async function getPublicCanvas(canvasId: string) {
  const result = await db.select({
    canvasId: canvases.id,
    title: canvases.title,
    snapshot: canvases.snapshot,
    updatedAt: canvases.updatedAt,
    allowPublicComments: canvases.allowPublicComments,
  }).from(canvases)
    .where(and(
      eq(canvases.id, canvasId),
      eq(canvases.isPublic, true),
      isNull(canvases.deletedAt),
    ))
    .limit(1);

  const row = result[0];
  if (!row) return null;
  return {
    canvasId: row.canvasId,
    title: row.title,
    snapshot: row.snapshot,
    updatedAt: row.updatedAt,
    commentsEnabled: row.allowPublicComments,
  };
}

export async function purgeExpiredCanvases(userId: string, retentionDays = 30) {
  const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
  await db.delete(canvases).where(and(
    eq(canvases.userId, userId),
    isNotNull(canvases.deletedAt),
    lt(canvases.deletedAt, cutoff),
  ));
}
