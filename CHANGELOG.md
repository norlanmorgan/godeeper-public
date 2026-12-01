# 更新日志

本项目遵循[语义化版本](https://semver.org/lang/zh-CN/)。本文件只记录用户能感知的变化，内部重构不写入。

## [Unreleased]

### 修复

- `POST /api/canvas` 现在校验 `canvas.cloud.multi`：免费用户已有云画布时返回 `403 CAPABILITY_REQUIRED`，不再只依赖套餐数量限制
- 免费用户与本地（未登录）模式只保留一张画布：新建入口在已有画布时隐藏，切换已有画布不受影响
- 自动保存在页面隐藏或关闭时立即触发，失败后按 2s / 5s / 15s 自动重试；“已保存”只在服务器确认后显示
- 切换画布、返回上一张画布或新建画布前会先保存当前画布，避免未保存改动被写到新画布上

## [0.3.0] - 2026-11-29

### 性能

- 画布只渲染视野内节点（`onlyRenderVisibleElements`），节点组件 memo 化并保持对象身份；单节点编辑不再重建整张画布
- Markdown 渲染结果增加 LRU 缓存；同内容重渲染 20 次从约 80ms 降到约 2ms
- 画布快照改为「布局 + 短预览」，正文按可见卡片分批加载；保存改为增量布局 + 版本冲突回退
- 节点同步改为单条批量 upsert（100 节点从 100 条语句降到 1 条），自动保存不再全删全插
- 撤销历史改用结构共享，单次快照从约 10ms/数 MB 降到接近 0
- 碰撞检测在小画布保持原实现，大画布使用空间网格；1000 节点稀疏场景从约 226ms 降到约 58ms
- 图片节点上传到 Supabase Storage，快照只保存 URL；旧 base64 图片在打开画布后自动迁移
- 时间线最多保留 200 条，避免快照无界增长

### 后端

- 为画布、节点、AI 用量、任务、评论等热表补充索引，并启用 `pg_trgm` 搜索索引
- 启用 gzip 压缩；`GET /canvas/:id` 支持 ETag / 304
- 鉴权结果增加 30 秒内存缓存，复用 Supabase client
- AI 任务流式接口补齐失败率检查、客户端断开取消、额度退款与错误事件

### 测试

- 新增确定性性能基准（前端渲染/缓存/碰撞/历史/快照、后端语句数/字节数/索引、React Flow 可见性）
- 新增 `scripts/bench/run.mjs` 与 `compare.mjs`，基线见 `docs/benchmarks/0.2.1-baseline.html`，对比见 `docs/benchmarks/0.2.1-baseline-vs-0.3.0-after.html`
- 新增布局增量、正文分批、SSE 解析、碰撞等价性等测试

## [0.2.1] - 2026-11-28

### 安全

- 升级 `next` 与 `eslint-config-next` 到 16.4.6，修复 App Router、Image Optimization、use cache 等 critical RCE 公告
- 升级后端 `hono` 到 4.13.23、`@hono/zod-validator` 到 0.9.1、`drizzle-orm` 到 0.45.4，修复 IP 限制绕过、SQL 注入等公告
- 升级后端 `zod` 到 4.6.7，修复内存耗尽类公告
- dsh 生态升级到 0.2.2-rc.5（`dsh-llm` / `dsh-attachment` / `dsh-brand` / `dsh-error`），`@deepseek-ai/cordis` 升级到 4.1.0
- 把仅用于生成组件代码的 `shadcn` CLI 从生产依赖移到开发依赖；前后端生产依赖 critical/high 审计告警清零

### 改进

- Windows 一键启动脚本增加 Node、环境变量、数据库和端口检查，支持 `-Setup` / `-Migrate` / `-Seed`，启动后等待前后端健康检查
- 前端改用系统字体，移除 Google Fonts 运行时依赖，离线或受限网络也能启动

### 修复

- 本地开发时 `next/font/google` 无法解析 Turbopack 字体模块导致首页 500

## [0.2.0] - 2026-11-21

### 新增

- 画布与节点体系：任务、问题、文本、链接、图片与结果节点
- AI 任务执行与结构化报告导出
- 公开链接与留言
- 账号与管理员后台

### 改进

- 导出弹窗改为分区工作台，格式选择固定在底部
- 深色模式可读性与画布自动布局防重叠

### 修复

- 提及渲染、配额误报与自动布局后节点飞出视野
