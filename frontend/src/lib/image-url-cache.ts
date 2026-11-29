import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { STORAGE_REF_PREFIX } from "@/lib/image-import";

const TTL_MS = 50 * 60 * 1000;
const cache = new Map<string, { url: string; expires: number }>();
const queue = new Set<string>();
const waiters = new Map<string, Array<(url: string) => void>>();
const inFlight = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;

function pathOf(ref: string): string | null {
  return ref.startsWith(STORAGE_REF_PREFIX) ? ref.slice(STORAGE_REF_PREFIX.length) : null;
}

async function flush(): Promise<void> {
  timer = null;
  const paths = [...queue].filter((path) => !inFlight.has(path)).slice(0, 50);
  queue.clear();
  if (paths.length === 0) return;
  for (const path of paths) inFlight.add(path);

  try {
    const urls = await api.signImageUrls(paths);
    const expires = Date.now() + TTL_MS;
    for (const path of paths) {
      const url = urls[path];
      if (url) cache.set(path, { url, expires });
      for (const resolve of waiters.get(path) ?? []) resolve(url ?? "");
      waiters.delete(path);
    }
  } catch {
    for (const path of paths) {
      for (const resolve of waiters.get(path) ?? []) resolve("");
      waiters.delete(path);
    }
  } finally {
    for (const path of paths) inFlight.delete(path);
    if (queue.size > 0) schedule();
  }
}

function schedule(): void {
  if (timer !== null) return;
  timer = setTimeout(() => void flush(), 30);
}

/** 把 gdstorage:// 引用换成短时签名 URL；普通 URL/data URL 原样返回。 */
export function resolveImageUrl(ref: string | undefined): Promise<string> {
  if (!ref) return Promise.resolve("");
  const path = pathOf(ref);
  if (!path) return Promise.resolve(ref);
  const cached = cache.get(path);
  if (cached && cached.expires > Date.now()) return Promise.resolve(cached.url);

  return new Promise((resolve) => {
    const list = waiters.get(path) ?? [];
    list.push(resolve);
    waiters.set(path, list);
    queue.add(path);
    schedule();
  });
}

export function useResolvedImageUrl(ref: string | undefined): string {
  const [url, setUrl] = useState(() => {
    if (!ref) return "";
    const path = pathOf(ref);
    if (!path) return ref;
    const cached = cache.get(path);
    return cached && cached.expires > Date.now() ? cached.url : "";
  });

  useEffect(() => {
    let active = true;
    void resolveImageUrl(ref).then((next) => {
      if (active) setUrl(next);
    });
    return () => {
      active = false;
    };
  }, [ref]);

  return url;
}

export function clearImageUrlCache(): void {
  cache.clear();
  queue.clear();
  waiters.clear();
  inFlight.clear();
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
}
