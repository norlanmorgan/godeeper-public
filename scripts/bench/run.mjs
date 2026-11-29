import { execSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..", "..");
const args = process.argv.slice(2);
const labelArg = args.find((arg) => arg.startsWith("--label="));
const label = labelArg ? labelArg.slice("--label=".length) : `local-${Date.now()}`;
const mergeOnly = args.includes("--merge-only");
const resultsDir = path.join(root, "benchmarks", "results", label);

function run(command, cwd, extraEnv = {}) {
  console.log(`\n[bench] ${command} (${cwd})`);
  const result = spawnSync(command, {
    cwd,
    stdio: "inherit",
    shell: true,
    env: { ...process.env, ...extraEnv },
  });
  if (result.status !== 0) {
    throw new Error(`bench command failed: ${command} (exit ${result.status})`);
  }
}

function git(command) {
  try {
    return execSync(command, { cwd: root, encoding: "utf8" }).trim();
  } catch {
    return "";
  }
}

mkdirSync(resultsDir, { recursive: true });
const env = { BENCH_LABEL: label, BENCH_OUT_DIR: resultsDir };

if (!mergeOnly) {
  run("npx vitest run --config vitest.bench.config.ts", path.join(root, "frontend"), env);
  run("npx vitest run --config vitest.bench.config.ts", path.join(root, "backend"), env);
  run("node bench/visibility/run.mjs", path.join(root, "frontend"), env);
}

const suites = {};
for (const file of readdirSync(resultsDir).filter((name) => name.endsWith(".json"))) {
  const suite = JSON.parse(readFileSync(path.join(resultsDir, file), "utf8"));
  suites[suite.suite ?? file.replace(/\.json$/, "")] = suite;
}

const packageVersion = (file) => {
  try {
    return JSON.parse(readFileSync(path.join(root, file), "utf8")).version;
  } catch {
    return null;
  }
};

const previous = mergeOnly && existsSync(path.join(root, "benchmarks", "results", `${label}.json`))
  ? JSON.parse(readFileSync(path.join(root, "benchmarks", "results", `${label}.json`), "utf8"))
  : null;

const merged = {
  label,
  recordedAt: previous?.recordedAt ?? new Date().toISOString(),
  commit: previous?.commit ?? git("git rev-parse --short HEAD"),
  branch: previous?.branch ?? git("git rev-parse --abbrev-ref HEAD"),
  node: process.version,
  platform: `${process.platform}-${process.arch}`,
  versions: {
    frontend: packageVersion("frontend/package.json"),
    backend: packageVersion("backend/package.json"),
  },
  suites,
};
const output = path.join(root, "benchmarks", "results", `${label}.json`);
writeFileSync(output, `${JSON.stringify(merged, null, 2)}\n`, "utf8");
console.log(`\n[bench] merged -> ${output}`);
