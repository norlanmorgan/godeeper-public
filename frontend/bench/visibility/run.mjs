import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const here = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(here, "..", "..");
const label = process.env.BENCH_LABEL ?? "local";
const outDir =
  process.env.BENCH_OUT_DIR ?? path.resolve(frontendRoot, "..", "benchmarks", "results", label);
const port = 5199;
const url = `http://localhost:${port}`;

function waitForServer(target, timeoutMs = 30_000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = async () => {
      try {
        const response = await fetch(target);
        if (response.ok) return resolve();
      } catch {
        /* retry */
      }
      if (Date.now() - start > timeoutMs) return reject(new Error("vite server timeout"));
      setTimeout(tick, 300);
    };
    void tick();
  });
}

async function measure(browser, visible, count) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${url}/?visible=${visible ? "1" : "0"}&count=${count}`, {
    waitUntil: "networkidle",
  });
  await page.waitForFunction(() => window.__benchReady === true, null, { timeout: 60_000 });
  await page.waitForTimeout(500);
  const result = await page.evaluate(() => ({
    ...(window.__benchResult ?? {}),
    domNodesNow: document.querySelectorAll(".react-flow__node").length,
  }));
  await page.close();
  return { ...result, errors };
}

const server = spawn("npx", ["vite", "--config", "vite.visibility.config.ts"], {
  cwd: frontendRoot,
  stdio: ["ignore", "pipe", "inherit"],
  shell: true,
});
server.stdout?.on("data", (chunk) => process.stdout.write(`[vite] ${chunk}`));

let browser;
try {
  await waitForServer(url);
  browser = await chromium.launch({ headless: true });
  const results = {
    suite: "visibility",
    label,
    recordedAt: new Date().toISOString(),
    count: 1000,
    withoutVisibleOnly: await measure(browser, false, 1000),
    withVisibleOnly: await measure(browser, true, 1000),
  };
  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, "visibility.json"), `${JSON.stringify(results, null, 2)}\n`);
  console.log(`BENCH[visibility] ${JSON.stringify(results)}`);
} finally {
  await browser?.close();
  if (server.pid) {
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      server.kill();
    }
  }
}
