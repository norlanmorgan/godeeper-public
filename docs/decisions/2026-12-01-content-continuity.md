# 2026-12-01 · 正文连续性与保存可靠性

状态：已决定（缓存策略与加载表现由用户确认）

## 结论

- **正文缓存**：内存 LRU（默认 64MB）+ IndexedDB 本地持久化 + 后台预取。选中、屏幕内、正在编辑、正被 AI 使用的卡片 pin 住，不参与淘汰。
- **未加载表现**：固定高度 + 轻提示；正文到达只替换文字，不自动撑高；用户展开时才变高。
- **三道保险**：编辑前必须确认正文已加载；搜索/提及/AI/报告读取正文前必须确认已加载；只有与保存基线一致的干净卡片才允许降级为预览。
- **保存可靠性**：`pagehide` / `visibilitychange` 立即 flush；失败保留 dirty 并按 2s/5s/15s 退避重试；服务器确认成功后才显示“已保存”；后端按真实 UTF-8 字节限制并返回 `truncated` 标记。
- **交互**：输入框 IME 守卫；按画布记忆 viewport；拖拽 5px 阈值、Esc/窗口隐藏回原位、`pointercancel` 按当前位置落定；尊重 `prefers-reduced-motion`；低缩放 LOD。
- **工程**：CI 性能门禁（500/1000 节点夹具）；保存/同步按 UTF-8 字节分批。子路径部署与 `trustedHosts` 单独确认，不混入本轮。
- **产品建模不改**：选中文字直接追问、可编辑常用追问词记录在 `docs/roadmap.md`，留待后续版本。

## 现状事实

1. 快照只保留 280 字预览；正文未加载时 `body` 回退为预览（`frontend/src/lib/canvas-store.ts:185`）。
2. 搜索、提及、推理面板、AI 上下文直接读 `body`，未加载时会拿预览当全文（`frontend/src/components/search/unified-search-results.tsx:41` 等）。
3. `ensureNodeBody` 只加载不回收（`frontend/src/lib/canvas-store.ts:2008`）；保存时 `bodyLoaded === false` 会跳过正文上传，可复用为“安全降级”前提。
4. 自动保存为 2 秒防抖，无 `pagehide` / `visibilitychange` 兜底（`frontend/src/app/page.tsx:290`）；失败只把状态置为 Error（`frontend/src/lib/canvas-store.ts:2004`）。
5. 后端正文预算按字符串长度计算，不是 UTF-8 字节（`backend/src/services/canvas.service.ts:151`）。
6. 节点输入框的 Enter 提交未检查 `isComposing`（`frontend/src/components/nodes/task-node.tsx:217`）；全局快捷键仅部分检查。
7. 无 IndexedDB 使用；viewport 未按画布持久化。

## 候选方案对比

| 决策 | 候选 | 采用 | 理由 |
|---|---|---|---|
| 正文缓存 | 全部常驻内存 / 只留预览按需加载 / 内存 LRU + IndexedDB + 预取 | 内存 LRU + IndexedDB + 预取 | 常驻内存最终会拖垮浏览器；只留预览会打断阅读；两层缓存兼顾速度与上限 |
| 未加载表现 | 骨架屏 / 预览自动展开 / 固定高度 + 轻提示 | 固定高度 + 轻提示 | 骨架屏强化等待感；自动展开会布局跳动；固定高度最不打断思考 |
| 加载器治理 | 照搬 synapse 全套（游标/抢占/并发） / 简化版 | 简化版：并发 2、优先级、批次、负缓存、取消 | GoDeeper 正文是 KB 级笔记；游标与抢占收益低、复杂度高 |
| 保存失败 | 只提示错误 / 退避重试 + 保留 dirty / CRDT | 退避重试 + 保留 dirty | 单人画布不需要 CRDT；退避重试成本低、收益直接 |
| 关闭页面 | 不做处理 / `pagehide` + keepalive flush | `pagehide` + keepalive flush | 2 秒防抖窗口内关页面会丢改动 |
| 低缩放 | 不做 / 按 zoom 阈值只渲染标题与预览 | 按 zoom 阈值简化 | 与缓存方案互补，进一步降低渲染与内存 |

## 建议实施顺序

1. 保存可靠性（`pagehide` flush、退避重试、成功后再显示已保存）。
2. 交互修正（IME 守卫、viewport 记忆、拖拽回位、reduced-motion）。
3. 正文缓存层（IndexedDB + 内存 LRU + 后台预取）与三道保险。
4. 简化加载器治理 + 低缩放 LOD。
5. 后端 UTF-8 字节预算与 `truncated` 标记。
6. CI 性能门禁。

每一步单独写 `TASK_SPEC.md` / `IMPLEMENTATION_PLAN.md`，小步提交，不一次性合并。

## 重新评估触发条件

- 单画布正文总量超过 64MB，或 IndexedDB 写入失败率明显升高。
- 后台预取在移动网络下造成明显流量或耗电问题。
- 缓存版本失效导致编辑或 AI 读到旧正文。
- 固定高度影响长文阅读，需要提供“默认展开”偏好。
