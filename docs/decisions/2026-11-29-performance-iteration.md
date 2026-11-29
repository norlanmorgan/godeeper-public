# 2026-11-29 · 性能迭代范围与测试策略（0.2.1 → 0.3.0）

状态：已决定（全量性能迭代，脚本基准驱动）

## 结论

- 本轮覆盖报告中的 **P0 + P1 + P2**：渲染、交互、保存/加载分层、图片对象存储、后端索引/缓存/压缩、AI SSE 闭环。
- 后端集成测试使用本地 Supabase；性能测试以**确定性脚本基准**为准，不做人工浏览器验收。
- 图片节点外置到 Supabase Storage，快照只保留 URL。
- 版本号按 minor 升级到 **0.3.0**。
- 先记录 0.2.1 基线，优化后用同一套脚本复测并生成逐项对比 HTML；用户确认后才推送 GitHub。

## 约束事实

1. `F:\project\godeeper`（完整版）里的 e2e 脚本依赖运行中的前后端、Supabase、DeepSeek Key 与 Edge，且覆盖 Pro/Admin 私有流程，**不适用于 community 版**。
2. `godeeper-public` 现有前端 281 个用例、后端 unit/contract 102 个、integration 71 个（4 skipped），均可运行。
3. 本机 Supabase 已在 `127.0.0.1:50061`（Postgres）与 `127.0.0.1:50060`（API/Storage）运行。
4. Playwright Chromium 已安装，可用于真实 DOM 的可见性基准。
5. 现有保存路径每 2 秒上传完整快照，并执行 `syncNodes(replace=true)`；100 节点会产生 100 条 insert 语句。
6. `resolveOverlaps` 为 16 轮全量两两比较；1000 节点实测 222.54ms。
7. 撤销栈 `structuredClone` 全量节点+边；1000 节点单次 10.26ms，10 次堆增量约 32MB。
8. 图片以 base64 data URL 存在节点里；500 节点 + 5 张 200KB 图片的快照约 2.11MB。

## 候选方案对比

| 决策 | 候选 | 采用 | 理由 |
|---|---|---|---|
| 测试方式 | 复用完整版 e2e / 新建确定性脚本基准 / 只跑现有单测 | 新建脚本基准 + 现有单测 | e2e 不可离线复现；脚本基准能逐项量化且可纳入 CI |
| 渲染 | 全量 DOM / `onlyRenderVisibleElements` / 自研网格挂载 | `onlyRenderVisibleElements` + memo + 稳定身份 | 官方支持、改动小；自研挂载与 React Flow 内部测量冲突 |
| 数据加载 | 全量快照 / layout+preview+body 分层 / 全增量 | 分层 + 增量 | 分层解决首屏体积；增量解决保存写放大 |
| 保存 | 2s 全量 / delta + 周期 checkpoint / CRDT | delta + checkpoint | 复杂度可控；CRDT 对单人画布过度设计 |
| 图片 | base64 / 对象存储 / 本地 IndexedDB | 对象存储 | 根治快照体积；本地缓存不能替代持久化 |
| AI | 非流式 / SSE + rAF / 结构化流 | SSE + rAF | 后端已具备流式能力，属于管线工作 |
| 缓存 | 无 / 浏览器+进程内 LRU / Redis | 浏览器 + 进程内 LRU | 当前单实例足够；多实例再上 Redis |
| 版本 | 0.2.2 / 0.3.0 | 0.3.0 | 涉及数据模型、接口与前端架构变更，按 minor 发布 |

## 基线指标（0.2.1）

| 指标 | 数值 |
|---|---|
| flowNodes 身份保留率（1000 节点，改 1 个） | 0% |
| 碰撞结算 200 / 500 / 1000 节点 | 8.9 / 47.19 / 222.54 ms |
| 撤销历史单次 push | 10.261 ms |
| 撤销历史 10 次堆增量 | 32,050,136 B |
| Markdown 首次渲染 / 同内容重渲染 20 次 | 7 ms / 70.43 ms |
| 全量快照（500 节点 + 5 图） | 2,113,102 B |
| 单节点增量目标 | 2,170 B |
| 后端 100 节点同步语句数 | 100 |
| replace 保存语句数 | 101 |
| 全量快照 / 布局快照（后端夹具） | 2,108,433 / 1,103,138 B |
| 索引定义数 | 2 |
| DOM 节点数（1000 节点，关闭 / 开启可见渲染） | 1000 / 12 |
| 挂载耗时（1000 节点，关闭 / 开启可见渲染） | 247.1 / 172.4 ms |

## 重新评估触发条件

- 图片上传在弱网或未登录场景下失败率超过 1%，需要改为“本地暂存 + 后台上传”。
- 分层加载导致首屏出现明显空白或节点高度跳变，需要恢复“先布局后正文”的占位策略。
- 增量保存出现多标签页冲突（409）频率过高，需要引入客户端幂等键或自动全量回退。
- 可见性渲染影响 `useNodesInitialized` 初始 fitView，需改为超时兜底。

## 风险与已处理项

- 图片桶使用 **私有读 + 1 小时签名 URL**：快照只保存 `gdstorage://` 对象路径，渲染时按批换取签名 URL，前端缓存 50 分钟并在过期后重新签发。
- 打开旧画布时会自动把 base64 图片上传到 Storage（只迁移 image 节点的 `thumbnailUrl`），这会产生一次后台网络流量。
- 鉴权缓存 TTL 为 30 秒：禁用账号或变更会员后，最长 30 秒内仍按旧状态处理。
- 部署时必须执行 `npx drizzle-kit migrate` 应用 `snapshot_version`、索引与 `pg_trgm` 扩展。
- 结构化大字段（笔记 OCR 页、目录条目正文）仍在快照里；本轮只把节点正文与图片拆出去。

## 未验证项

- 真实 Supabase Storage 的网络上传与 CDN 回源未压测。
- 多标签页并发编辑的冲突恢复未做长时间 soak 测试。
- 生产构建下的首屏 LCP/INP 未采（本轮以脚本基准为准）。

## 产物

- 基线：`benchmarks/results/0.2.1-baseline.json`、`docs/benchmarks/0.2.1-baseline.html`
- 对比：`docs/benchmarks/0.2.1-vs-0.3.0.html`
- 收集/对比脚本：`scripts/bench/run.mjs`、`scripts/bench/compare.mjs`
