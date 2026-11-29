import type { Context, Next } from "hono";
import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import type { AuthUser } from "../types";
import { db } from "../db";
import { users } from "../db/schema";
import { eq } from "drizzle-orm";

const AUTH_CACHE_TTL_MS = 30_000;
const AUTH_CACHE_LIMIT = 1_000;

const authCache = new Map<string, { user: AuthUser; expires: number }>();
let supabaseClient: ReturnType<typeof createClient> | null = null;

function getSupabase() {
  if (!supabaseClient) {
    supabaseClient = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!);
  }
  return supabaseClient;
}

function tokenKey(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function clearAuthCache() {
  authCache.clear();
}

export async function authMiddleware(c: Context, next: Next) {
  const authHeader = c.req.header("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  const token = authHeader.slice(7);
  const cacheKey = tokenKey(token);
  const cached = authCache.get(cacheKey);
  if (cached && cached.expires > Date.now()) {
    c.set("user", cached.user);
    await next();
    return;
  }

  const { data: { user }, error } = await getSupabase().auth.getUser(token);

  if (error || !user) {
    return c.json({ error: "Invalid token" }, 401);
  }

  const dbUser = await db.select().from(users).where(eq(users.id, user.id)).limit(1);
  const row = dbUser[0];

  if (row?.deletedAt) {
    return c.json({ error: "Account has been disabled" }, 403);
  }

  const authUser: AuthUser = {
    id: user.id,
    email: user.email ?? "",
    display_name: user.user_metadata?.display_name ?? null,
    membership: (row?.membership as "free" | "pro" | "team") ?? "free",
    api_key_enc: row?.apiKeyEnc ?? null,
    api_provider: row?.apiProvider ?? null,
  };

  if (authCache.size >= AUTH_CACHE_LIMIT) {
    const oldest = authCache.keys().next().value;
    if (oldest !== undefined) authCache.delete(oldest);
  }
  authCache.set(cacheKey, { user: authUser, expires: Date.now() + AUTH_CACHE_TTL_MS });
  c.set("user", authUser);
  await next();
}
