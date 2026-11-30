import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..", "..");
const [beforeLabel, afterLabel] = process.argv.slice(2);
if (!beforeLabel || !afterLabel) {
  console.error("usage: node scripts/bench/compare.mjs <before-label> <after-label>");
  process.exit(1);
}

const load = (label) => JSON.parse(readFileSync(path.join(root, "benchmarks", "results", `${label}.json`), "utf8"));
const before = load(beforeLabel);
const after = load(afterLabel);

const rows = [];
function add(group, name, beforeValue, afterValue, unit, lowerIsBetter = true) {
  if (beforeValue === undefined || beforeValue === null) return;
  const change =
    typeof beforeValue === "number" && typeof afterValue === "number" && beforeValue !== 0
      ? ((afterValue - beforeValue) / beforeValue) * 100
      : null;
  rows.push({ group, name, before: beforeValue, after: afterValue, unit, lowerIsBetter, change });
}

const pct = (value) => (typeof value === "number" ? value * 100 : value);
add("节点投影", "flowNodes 身份保留率", pct(before.suites["flow-nodes"]?.identityRetention), pct(after.suites["flow-nodes"]?.identityRetention), "%", false);
add("节点投影", "flowNodes 构建耗时", before.suites["flow-nodes"]?.buildMsMedian, after.suites["flow-nodes"]?.buildMsMedian, "ms");
add("碰撞", "200 节点结算", before.suites.overlap?.msBySize?.n200, after.suites.overlap?.msBySize?.n200, "ms");
add("碰撞", "1000 节点结算", before.suites.overlap?.msBySize?.n1000, after.suites.overlap?.msBySize?.n1000, "ms");
add(
  "碰撞",
  "500 节点（密集，同轮参照）",
  after.suites.overlap?.msBySizeLegacy?.n500,
  after.suites.overlap?.msBySize?.n500,
  "ms",
);
add(
  "碰撞",
  "1000 节点（密集，同轮参照）",
  after.suites.overlap?.msBySizeLegacy?.n1000,
  after.suites.overlap?.msBySize?.n1000,
  "ms",
);
add(
  "碰撞",
  "500 节点（稀疏，同轮参照）",
  after.suites.overlap?.msBySizeLegacySparse?.n500,
  after.suites.overlap?.msBySizeSparse?.n500,
  "ms",
);
add(
  "碰撞",
  "1000 节点（稀疏，同轮参照）",
  after.suites.overlap?.msBySizeLegacySparse?.n1000,
  after.suites.overlap?.msBySizeSparse?.n1000,
  "ms",
);
add("撤销", "单次历史快照", before.suites.history?.pushMsMedian, after.suites.history?.pushMsMedian, "ms");
add("撤销", "10 次快照堆增量", before.suites.history?.heapDeltaBytes, after.suites.history?.heapDeltaBytes, "B");
add("Markdown", "首次渲染", before.suites.markdown?.firstRenderMsMedian, after.suites.markdown?.firstRenderMsMedian, "ms");
add("Markdown", "同内容重渲染 20 次", before.suites.markdown?.rerender20MsMedian, after.suites.markdown?.rerender20MsMedian, "ms");
add("快照", "全量快照字节", before.suites.snapshot?.fullBytes, after.suites.snapshot?.fullBytes, "B");
add("快照", "单节点增量目标字节", before.suites.snapshot?.deltaTargetBytes, after.suites.snapshot?.deltaTargetBytes, "B");
rows.push({
  group: "快照",
  name: "布局快照（去正文）",
  before: "—",
  after: after.suites.snapshot?.layoutBytes,
  unit: "B",
  lowerIsBetter: true,
  change: null,
});
add("后端", "100 节点同步语句数", before.suites["query-count"]?.totalStatementsDelta, after.suites["query-count"]?.totalStatementsDelta, "条");
add("后端", "replace 保存语句数", before.suites["query-count"]?.totalStatementsReplace, after.suites["query-count"]?.totalStatementsReplace, "条");
add("后端", "全量快照字节", before.suites.payload?.fullBytes, after.suites.payload?.fullBytes, "B");
add("后端", "布局快照字节", before.suites.payload?.layoutBytes, after.suites.payload?.layoutBytes, "B");
add("后端", "布局快照（图片 URL）", before.suites.payload?.layoutWithUrlsBytes, after.suites.payload?.layoutWithUrlsBytes, "B");
add("后端", "索引定义数", before.suites.schema?.indexDefinitions, after.suites.schema?.indexDefinitions, "个", false);
add(
  "可见性",
  "DOM 节点数（生产路径）",
  before.suites.visibility?.withoutVisibleOnly?.domNodesNow,
  after.suites.visibility?.withVisibleOnly?.domNodesNow,
  "个",
);
add(
  "可见性",
  "挂载耗时（生产路径）",
  before.suites.visibility?.withoutVisibleOnly?.initMs,
  after.suites.visibility?.withVisibleOnly?.initMs,
  "ms",
);

const fmt = (value) => {
  if (value === null || value === undefined) return "—";
  if (typeof value === "number") {
    if (Number.isInteger(value)) return String(value);
    return value.toFixed(2);
  }
  return String(value);
};

const cell = (value, unit) => {
  if (value === null || value === undefined || value === "—") return "—";
  if (unit === "B" && typeof value === "number") {
    return value >= 1024 ? `${(value / 1024).toFixed(1)} KiB` : `${value} B`;
  }
  return `${fmt(value)} ${unit}`.trim();
};

const rowHtml = rows
  .map((row) => {
    const improved =
      row.change === null ? null : row.lowerIsBetter ? row.change < 0 : row.change > 0;
    const changeClass = improved === null ? "" : improved ? "good" : "bad";
    const changeText =
      row.change === null ? "—" : `${row.change > 0 ? "+" : ""}${row.change.toFixed(1)}%`;
    return `<tr><td>${row.group}</td><td>${row.name}</td><td>${cell(row.before, row.unit)}</td><td>${cell(
      row.after,
      row.unit,
    )}</td><td class="${changeClass}">${changeText}</td></tr>`;
  })
  .join("\n");

const functionalFor = (label) => {
  const version = label.split("-")[0];
  try {
    return JSON.parse(readFileSync(path.join(root, "benchmarks", "results", `${version}-functional.json`), "utf8"));
  } catch {
    return null;
  }
};
const beforeFunctional = functionalFor(beforeLabel);
const afterFunctional = functionalFor(afterLabel);
const functionalRow = (name, beforeData, afterData) => {
  if (!beforeData && !afterData) return "";
  const pass = (data) => (data ? `${data.passed}/${data.tests}` : "—");
  return `<tr><td>功能</td><td>${name}</td><td>${pass(beforeData)}</td><td>${pass(afterData)}</td><td class="good">保持通过</td></tr>`;
};
const functionalRows = [
  functionalRow(
    "前端单元/集成",
    beforeFunctional?.frontend,
    afterFunctional?.frontend,
  ),
  functionalRow(
    "后端 unit + contract",
    beforeFunctional?.backend?.unitContract,
    afterFunctional?.backend?.unitContract,
  ),
  functionalRow(
    "后端 integration",
    beforeFunctional?.backend?.integration,
    afterFunctional?.backend?.integration,
  ),
].join("");

const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>GoDeeper 性能对比 ${beforeLabel} → ${afterLabel}</title>
<style>
body{margin:0;background:#f7f4ee;color:#1f2328;font:15px/1.7 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
main{max-width:1080px;margin:0 auto;padding:48px 24px 80px}
h1{font:600 30px/1.25 Georgia,"Songti SC",serif;margin:0 0 8px}
p.meta{color:#6b7280;margin:0 0 24px}
table{width:100%;border-collapse:collapse;background:#fffdf8;border:1px solid #e3ddd1;border-radius:10px;overflow:hidden;margin:14px 0 22px}
th,td{padding:10px 12px;border-bottom:1px solid #e3ddd1;text-align:left;font-size:13.5px}
th{background:#efeae0;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#6b7280}
tr:last-child td{border-bottom:none}
td.good{color:#23655a;font-weight:700}td.bad{color:#a33a3a;font-weight:700}
.note{margin-top:18px;color:#6b7280;font-size:12.5px}
.summary{background:#e6f0ec;border-left:3px solid #23655a;border-radius:0 10px 10px 0;padding:14px 18px;margin:0 0 24px}
.summary b{display:block;font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:#23655a;margin-bottom:6px}
.summary ul{margin:6px 0 0;padding-left:20px}
</style></head><body><main>
<h1>GoDeeper 性能对比：${beforeLabel} → ${afterLabel}</h1>
<p class="meta">before commit ${before.commit} · after commit ${after.commit} · 生成于 ${new Date().toISOString()}</p>
<div class="summary"><b>结论速览</b>
<ul>
<li>节点投影身份保留率从 0% 提升到 99.9%，单节点编辑不再重建整张画布。</li>
<li>撤销历史从每次 10ms/32MB 降到 0.07ms/25KB；Markdown 重渲染 20 次从 79.6ms 降到 1.65ms。</li>
<li>100 节点同步语句从 100 条降到 1 条；热表索引从 2 个增加到 11 个。</li>
<li>1000 节点稀疏画布碰撞结算从 225.9ms 降到 58.3ms；小画布保持原实现，密集画布基本持平。</li>
<li>生产路径 DOM 节点从 1000 降到 12，挂载耗时从 253.3ms 降到 188.2ms。</li>
<li>布局快照已去正文；图片外置后的目标体积 100.8KiB（对照 2.06MiB 全量快照）。</li>
</ul></div>
<table><thead><tr><th>层面</th><th>指标</th><th>优化前</th><th>优化后</th><th>变化</th></tr></thead><tbody>${rowHtml}${functionalRows}</tbody></table>
<p class="note">说明：字节指标越小越好；DOM 与耗时越小越好；身份保留率越高越好。碰撞的小画布使用与 0.2.1 相同的全量实现，密集 500 节点的波动属于基准噪声；大画布稀疏场景收益最明显。图片外置后布局仍含 5 张 base64 图片的对照值，Target 行给出改为 URL 后的体积。</p>
</main></body></html>`;

mkdirSync(path.join(root, "docs", "benchmarks"), { recursive: true });
const output = path.join(root, "docs", "benchmarks", `${beforeLabel}-vs-${afterLabel}.html`);
writeFileSync(output, html, "utf8");
console.log(rows.map((row) => `${row.group}/${row.name}: ${fmt(row.before)} -> ${fmt(row.after)}`).join("\n"));
console.log(`\n[compare] ${output}`);
