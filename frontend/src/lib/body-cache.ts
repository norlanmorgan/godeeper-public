/**
 * 正文本地缓存：内存 LRU + IndexedDB。
 *
 * 内存层负责“切回画布立刻可见”，IndexedDB 负责“刷新页面后仍不用联网”。
 * 任何一层不可都只降级，不阻塞主流程。
 */
const DB_NAME = "godeeper-bodies";
const STORE_NAME = "bodies";
const DB_VERSION = 1;

const MEMORY_MAX_BYTES = 64 * 1024 * 1024;
const MEMORY_MAX_ENTRIES = 2000;

export interface CachedBody {
  body: string;
  truncated?: boolean;
}

interface MemoryEntry {
  body: string;
  truncated: boolean;
  bytes: number;
}

interface StoredBody {
  key: string;
  canvasId: string;
  nodeId: string;
  body: string;
  truncated?: boolean;
}

const memory = new Map<string, MemoryEntry>();
let memoryBytes = 0;
let dbPromise: Promise<IDBDatabase | null> | null = null;

function keyOf(canvasId: string, nodeId: string): string {
  return `${canvasId}:${nodeId}`;
}

function bodyBytes(body: string): number {
  return body.length * 2 + 64;
}

function rememberInMemory(canvasId: string, nodeId: string, body: string, truncated: boolean): void {
  const key = keyOf(canvasId, nodeId);
  const size = bodyBytes(body);
  if (size > MEMORY_MAX_BYTES / 4) return;
  const previous = memory.get(key);
  if (previous) {
    memoryBytes -= previous.bytes;
    memory.delete(key);
  }
  memory.set(key, { body, truncated, bytes: size });
  memoryBytes += size;
  while (memory.size > MEMORY_MAX_ENTRIES || memoryBytes > MEMORY_MAX_BYTES) {
    const oldest = memory.keys().next().value;
    if (oldest === undefined) break;
    const removed = memory.get(oldest);
    if (removed) memoryBytes -= removed.bytes;
    memory.delete(oldest);
  }
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "key" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

async function putStored(canvasId: string, nodeId: string, body: string, truncated: boolean): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put({
        key: keyOf(canvasId, nodeId),
        canvasId,
        nodeId,
        body,
        truncated,
      } satisfies StoredBody);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function getStored(canvasId: string, nodeId: string): Promise<CachedBody | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const request = tx.objectStore(STORE_NAME).get(keyOf(canvasId, nodeId));
      request.onsuccess = () => {
        const value = request.result as StoredBody | undefined;
        resolve(
          typeof value?.body === "string"
            ? { body: value.body, truncated: value.truncated === true }
            : null,
        );
      };
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** 记住一条正文：同步写内存，异步写 IndexedDB。 */
export function rememberBody(
  canvasId: string,
  nodeId: string,
  body: string,
  truncated = false,
): void {
  if (!canvasId || !nodeId || !body) return;
  rememberInMemory(canvasId, nodeId, body, truncated);
  void putStored(canvasId, nodeId, body, truncated);
}

/** 只查内存，用于切回画布时的同步水合。 */
export function getMemoryBody(canvasId: string, nodeId: string): CachedBody | null {
  const key = keyOf(canvasId, nodeId);
  const entry = memory.get(key);
  if (!entry) return null;
  memory.delete(key);
  memory.set(key, entry);
  return { body: entry.body, truncated: entry.truncated };
}

/** 批量读取：先内存，再 IndexedDB；读不到的交给网络。 */
export async function getStoredBodies(canvasId: string, nodeIds: string[]): Promise<Map<string, CachedBody>> {
  const result = new Map<string, CachedBody>();
  for (const nodeId of nodeIds) {
    const cached = getMemoryBody(canvasId, nodeId);
    if (cached !== null) {
      result.set(nodeId, cached);
      continue;
    }
    const stored = await getStored(canvasId, nodeId);
    if (stored !== null) {
      rememberInMemory(canvasId, nodeId, stored.body, stored.truncated === true);
      result.set(nodeId, stored);
    }
  }
  return result;
}

/** 测试用：清空内存层并标记 IndexedDB 需要重开。 */
export function resetBodyCache(): void {
  memory.clear();
  memoryBytes = 0;
  dbPromise = null;
}
