import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function writeBench(name: string, data: Record<string, unknown>): void {
  const label = process.env.BENCH_LABEL ?? "local";
  const outDir =
    process.env.BENCH_OUT_DIR ?? path.resolve(process.cwd(), "..", "benchmarks", "results", label);
  mkdirSync(outDir, { recursive: true });
  const payload = {
    suite: name,
    label,
    recordedAt: new Date().toISOString(),
    ...data,
  };
  writeFileSync(path.join(outDir, `${name}.json`), `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  // 便于在终端直接看到结果；orchestrator 以 JSON 文件为准。
  console.log(`BENCH[${name}] ${JSON.stringify(payload)}`);
}
