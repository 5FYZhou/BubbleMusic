# BubbleMusic · CloudBase 部署说明

## 访问地址

- **网站（发给受试者）**：https://bubblemusic-critical-sheep-d5ghp94amcf412877.webapps.tcloudbase.com/
- **备用（静态托管默认域）**：https://critical-sheep-d5ghp94amcf412877-1525906605.tcloudbaseapp.com/bubblemusic/
- **管理页**：网站后面加 `#/admin`（hash 路由），口令登录后查看汇总与导出
- **API 网关**：https://critical-sheep-d5ghp94amcf412877-1525906605.ap-shanghai.app.tcloudbase.com/api

国内直连，无需备案、无需代理。测试前请在手机流量和不同网络各打开一次确认可达。

## 环境与资源

- 环境 ID：`critical-sheep-d5ghp94amcf412877`（国内站 · 上海 · 体验版，到期 2027-06-15，需在到期前 1 个月内手动续 6 个月，不自动续）
- 数据库：CloudBase PostgreSQL（SHARED 实例）。三张表：`participants`、`sessions`、`practice_rounds`，建表 SQL 在 `cloudbase/migrations/`。表已开启 RLS 且无 policy，**客户端无法直连**，只能通过云函数（管理员身份）访问。
- 云函数：`api`（Event 函数，Nodejs24.11，超时 20s），代码在 `cloudbase/functions/api/`。
- HTTP 网关：路由 `/api` → `api` 函数，已开启路径透传、关闭网关鉴权。

## 环境变量（在云函数配置里，不在代码/仓库）

- `ADMIN_TOKEN`：管理页口令。当前值需向项目维护者索取；泄露可在控制台改这个值并重新部署函数。
- `CBK0` / `CBK1` / `CBK2`：服务端 API Key 分三段存储（单段过长会触发部署工具参数限制），函数运行时拼成完整 key 访问 PG REST 网关。**这是管理员凭证，不得写入前端或仓库。**

## API 协议（重要）

CloudBase HTTP 访问服务会把 **HTTP 请求体直接作为 event 传给 Event Function**，不透传 path / method / header / query。因此：

- 所有请求 `POST /api`，路由放在 body 的 `action` 字段：
  - `health`：健康检查
  - `batch`：`{schemaVersion, records}`，按 `(pid,id)` 去重；带 `rating` 的重复 id 只补写评价字段
  - `visit`：`{pid, sid, experience, deviceType, inputMethods}`
  - `admin.summary` / `admin.rounds` / `admin.export`：需 body 带 `token`
- 响应形如 `{ statusCode, headers, body }`，网关映射成 HTTP 响应。

前端上传逻辑在 `src/data/sync.ts`，管理端调用在 `src/data/adminApi.ts`。

## 构建与发布

```bash
npm install
npm run build:cloudbase      # 读 .env.cloudbase，注入网关地址 + hash 路由
```

产物 `dist/` 上传到静态托管的 `bubblemusic/` 前缀（可用云开发控制台、CLI 或 MCP 的 static hosting upload）。`.env.cloudbase` 只含公开网关地址，可提交；`启动.cmd` 的本地演示模式不读它，不受影响。

## 备份与导出

- 管理页「导出 CSV」按当前筛选导出全部明细（UTF-8 BOM，Excel 可直接打开），单次上限 10000 行。列定义在云函数 `index.js` 的 `CSV_COLS`（当前 40 列）。
- **CSV 全部 40 列**：
  - 标识/版本：`id`、`pid`、`sid`、`round_id`、`schema_version`
  - 时间：`at`（客户端练习时间）、`received_at`（服务器接收时间），均为毫秒
  - 课程/条件：`lesson`、`level`、`step_id`、`title`、`version`、`exercise`、`source_round`、`mode`、`hint`
  - 练习参数：`bpm`、`attempt`、`from`、`total`
  - 判定计数：`hits`、`misses`、`extras`、`duration_hits`
  - 误差指标：`mean_abs`、`avg_offset`、`shift`、`correct_rate`（浮点）
  - 结果/评分：`passed`（布尔）、`issue`、`precision`
  - 参与者属性：`experience`、`device_type`、`input_methods`（数组，空格拼接）
  - 主观评价：`rating_difficulty`、`rating_hint_helpful`
  - 快速体验：`quick_id`、`quick_phase`、`quick_step`
  - **原始数据**：`record`（jsonb，完整记录的紧凑 JSON 字符串，含 `targets`/`events` 逐音数据，用于复算和深度分析）
- 说明：导出时所有值统一转成文本，`null` 为空单元格；数组用空格拼接；含逗号/引号的字段自动加引号转义；`record` 内容是 JSON 字符串，Excel 里是纯文本，需解析才能看逐音结构。
- 也可用 MCP：`queryPgDatabase(action="sql", sql="select * from public.practice_rounds order by at desc")`。想直接看逐音可查 `record` 列：`select id, record from public.practice_rounds limit 5`。
- 迁移历史用 `managePgDatabase(action="listMigrations")` 查看。

## 常见报错

| 现象 | 原因 / 处理 |
| --- | --- |
| 网站打不开 | 先换网络/设备确认；检查静态托管文件是否在 `bubblemusic/` 前缀 |
| 上传后数据库无记录 | 看云函数日志 `queryFunctions(action="listFunctionLogs", functionName="api")`；确认 body 带 `action:"batch"` |
| 管理页 401 unauthorized | 口令不对或 token 未随 body 传；确认 `ADMIN_TOKEN` 与输入的一致 |
| CSV 中文乱码 | 导出文件带 BOM，用 Excel 直接打开；不要另存为 ANSI |
| 数据库权限错误 | 表 RLS 默认拒绝客户端；只应通过云函数访问，勿在前端直连 |

## 交接四样东西

1. **如何启动**：本地开发 `npm run dev`；本地演示双击 `启动.cmd`（离线模式，不上传）；线上见上方网址。
2. **已完成什么**：数据契约 schemaVersion 2（ti/experience/deviceType/inputMethods/rating）；前端采集弹窗与上传队列；PG 三表与云函数（batch 去重/评价补写/admin 三接口）；管理报告页；全流程已部署上线。
3. **已知问题**：pid 只认浏览器，跨设备/共用电脑无法区分到人；主观评价为自愿、可能缺失；体验版资源点有限且需手动续期；自定义域名未绑（默认域名已够用且免备案）。
4. **下一位从哪接**：数据字段变更需四处同步（`docs/数据交接.md`、前端 `rhythmLog.ts`、云函数 `toRow`、云函数 `CSV_COLS` 及本文档列清单）；要加分析指标优先改 `adminSummary`；密钥轮换需重新分段注入三个环境变量并重新部署函数。
