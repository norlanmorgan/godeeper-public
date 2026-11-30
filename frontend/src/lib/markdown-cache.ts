import type { ReactElement } from "react";

/**
 * 渲染结果 LRU：同一段正文在多个卡片/多次挂载之间复用 React 元素，
 * 避免重复 Markdown 解析。预算按字符数保守估算，不是精确堆内存。
 */
const LIMITS = {
  maxBytes: 4 * 1024 * 1024,
  maxEntries: 256,
  maxEntryBytes: 512 * 1024,
};

interface Entry {
  value: ReactElement;
  bytes: number;
}

const entries = new Map<string, Entry>();
let bytes = 0;
let hits = 0;
let misses = 0;

function textBytes(value: string): number {
  return value.length * 2;
}

export function getCachedMarkdown(key: string): ReactElement | undefined {
  const entry = entries.get(key);
  if (!entry) {
    misses++;
    return undefined;
  }
  entries.delete(key);
  entries.set(key, entry);
  hits++;
  return entry.value;
}

export function setCachedMarkdown(key: string, value: ReactElement, contentLength: number): void {
  const size = textBytes(key) + contentLength * 2 + 512;
  if (size > LIMITS.maxEntryBytes || size > LIMITS.maxBytes) return;
  const previous = entries.get(key);
  if (previous) {
    bytes -= previous.bytes;
    entries.delete(key);
  }
  while (entries.size >= LIMITS.maxEntries || bytes + size > LIMITS.maxBytes) {
    const oldest = entries.keys().next().value;
    if (oldest === undefined) break;
    const removed = entries.get(oldest);
    if (removed) bytes -= removed.bytes;
    entries.delete(oldest);
  }
  entries.set(key, { value, bytes: size });
  bytes += size;
}

export function clearMarkdownCache(): void {
  entries.clear();
  bytes = 0;
  hits = 0;
  misses = 0;
}

export function markdownCacheStats(): { size: number; bytes: number; hits: number; misses: number } {
  return { size: entries.size, bytes, hits, misses };
}
