import { Hono } from "hono";
import { randomUUID } from "node:crypto";
import { authMiddleware } from "../middleware/auth";
import type { Variables } from "../types";

const upload = new Hono<{ Variables: Variables }>();

upload.use("/*", authMiddleware);

const BUCKET = process.env.SUPABASE_STORAGE_BUCKET ?? "godeeper-images";
const MAX_BYTES = 3 * 1024 * 1024;
const MIME_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

let bucketReady = false;

async function ensureBucket(baseUrl: string, key: string): Promise<void> {
  if (bucketReady) return;
  const response = await fetch(`${baseUrl}/storage/v1/bucket`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      apikey: key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      id: BUCKET,
      name: BUCKET,
      public: false,
      fileSizeLimit: MAX_BYTES,
    }),
  });
  if (response.ok || [400, 409].includes(response.status)) {
    // 桶可能早先以 public 创建过，显式收紧为私有。
    await fetch(`${baseUrl}/storage/v1/bucket/${BUCKET}`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${key}`,
        apikey: key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ public: false }),
    }).catch(() => undefined);
    bucketReady = true;
  }
}

function isOwnedPath(userId: string, objectPath: string): boolean {
  return objectPath.startsWith(`${userId}/`) && !objectPath.includes("..");
}

upload.post("/image", async (c) => {
  const baseUrl = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!baseUrl || !key) return c.json({ error: "Storage is not configured" }, 503);

  const body = await c.req.parseBody();
  const file = body.file;
  if (!(file instanceof File)) return c.json({ error: "Missing image file" }, 400);
  const ext = MIME_EXT[file.type];
  if (!ext) return c.json({ error: "Unsupported image type" }, 415);
  if (file.size > MAX_BYTES) return c.json({ error: "Image is too large" }, 413);

  const user = c.get("user");
  const objectPath = `${user.id}/${randomUUID()}.${ext}`;
  await ensureBucket(baseUrl, key);

  const response = await fetch(`${baseUrl}/storage/v1/object/${BUCKET}/${objectPath}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": file.type,
      "x-upsert": "true",
    },
    body: new Uint8Array(await file.arrayBuffer()),
  });
  if (!response.ok) {
    return c.json({ error: "Image upload failed" }, 502);
  }

  // 私有桶：只返回对象路径，读取时再签发短时 URL。
  return c.json({ path: objectPath });
});

upload.post("/sign", async (c) => {
  const baseUrl = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!baseUrl || !key) return c.json({ error: "Storage is not configured" }, 503);

  const user = c.get("user");
  const body = await c.req.json().catch(() => null) as { paths?: unknown } | null;
  const paths = Array.isArray(body?.paths)
    ? body!.paths.filter((value): value is string => typeof value === "string").slice(0, 50)
    : [];
  const urls: Record<string, string> = {};

  await Promise.all(
    paths.filter((objectPath) => isOwnedPath(user.id, objectPath)).map(async (objectPath) => {
      const response = await fetch(
        `${baseUrl}/storage/v1/object/sign/${BUCKET}/${objectPath}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${key}`,
            apikey: key,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ expiresIn: 3600 }),
        },
      );
      if (!response.ok) return;
      const payload = await response.json().catch(() => null) as { signedURL?: string } | null;
      if (payload?.signedURL) {
        urls[objectPath] = `${baseUrl}/storage/v1${payload.signedURL}`;
      }
    }),
  );

  return c.json({ urls });
});

export default upload;
