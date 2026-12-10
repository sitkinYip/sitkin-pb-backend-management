# 首页信与星海信笺新样式生产发布记录

2026-12-09，用户批准并分步骤授权提交推送与生产增量升级（`home-letters-20261209`），并逐阶段通过交互确认 5 个发布闸门。本次发布基于已推送提交 `f5c283ddb793f6f33a35edf21764ee8ca04badf1` 及本轮经审查与实测的 `release-plan.json` / `allowed-delta.json` / `UPGRADE.md`；冻结制品及 46 项源码清单为完整复现依据。本页保存当次不可变审计事实，后续状态与激活进展见 [当前生产状态](current-production.md)。

## 生产闸门（`home-letters-20261209`）

下表时间均为 2026-12-09 北京时间（UTC+08:00）。`stage` 和四次单阶段 `deploy` 均经用户逐项弹窗授权并通过官方控制器交互 TTY 精确确认，完成后独立执行只读 `status` 复核。

| 闸门 | 完成时间 | 状态 | Revision |
| --- | --- | --- | ---: |
| Stage | 14:06:14 | `prepared` | 1 |
| Backup | 14:08:43 | `backup-verified` | 4 |
| Migrate | 14:10:24 | `production-migrated` | 8 |
| Switch | 14:15:14 | `verified` | 12 |
| Finalize | 14:18:05 | `recorded` | 15 |

14:08:27 启动停写备份，14:15:14 完成新容器切换与连续 3 次健康探测及 13 项认证边界验证（停写窗口含人工确认等待约 6 分 47 秒，零阻塞一次通过）。控制器归档完整 `pb_data`、原生产 Compose 与根发布材料，独立解压核对文件清单和 SQLite 基线，在恢复副本上演练 `1796600000_home_letters.js` 并通过两次 `serve` 稳定性重启校验。正式库只执行一次纯加性增量迁移；默认受审 verifier `additive-empty-collections-v1` 校验新增 2 个私有空集合（`game_home_letters`、`game_home_letter_views`）与 7 个固定 SQLite schema object，并确认全部既有表、业务行及 23 条历史迁移账本逐字节保留，正式迁移结果与恢复演练匹配。

14:18:05 生成最终发布报告并定稿清理活动标记。14:18:47 独立只读 `status` 复核为 `recorded`、`blocked=false`、`activeMarker=null`、无 `inFlight`。

## 镜像与校验

| 项目 | 核验值 |
| --- | --- |
| 源镜像 | `questions-pocketbase:0.40.1-minigame-library-20261207-amd64` |
| 源镜像 config digest | `sha256:e22719d5fbf80bd93cfd330f21b0a78563d6aece6c98c57a5e8b8576a2ad5e32` |
| 正式镜像 | `questions-pocketbase:0.40.1-home-letters-20261209-amd64`（PocketBase 0.40.1 / Linux AMD64） |
| 正式镜像 ID / 冻结 config digest | `sha256:06b85f79a0a36156bc2d4619baaed84278eb26c67398dd079d033be7d6b44a80` |
| 目标容器 ID | `e0babce24e609881636e05a3cb23a477c0399a7b335dcbee0c295a4b5051698c` |
| 源 Compose SHA256 | `71570539f70e4bd896b6ea1bccc35ff7ec133c188703a2b1835fc12d40b3c35d` |
| 正式 Compose SHA256 | `4c4a52bd9f61d923a48326307d6ecf62bd967c43d545c9c3631f931e83513df3` |
| 正式根 `release.json` SHA256 | `1bedaead79259b724638cd8c00bb0d6f12a820960b2b29dcaf85b932df9d3481` |
| 正式根 `SHA256SUMS` SHA256 | `961f02a949b8b2fbebee08855e4591a0cdab84fd3a01a4241e0fd72f1c4ce92a` |
| 冻结升级包 SHA256 | `fff278aee5d931a348f8822f5ec1c22b7e365020d018e408cf236f96852ce5c1`（19,767,380 字节） |
| 冻结制品 `release.json` SHA256 | `73c197be35f1ddc6a95d517f624c2a7d4cab5c7447129e081d15d69e8ad7c8a7` |
| 冻结制品外层 `SHA256SUMS` SHA256 | `bb5a866b93fb691722d4c2e494d108ea7a4f000036664fe76c01fadf8f120e3b` |
| 冻结计划 `deployment-plan.json` 规范 SHA256 | `8cc298e3d36aa84b3ffd034bb142e2fc7151a8c141ba4d50c83d1e24f3d621dc` |
| 冻结执行器 `release-runner.py` SHA256 | `5c63b6c4d2c0f43cc9ba40dac5494f152ff0afaf456550c73abeec683b106d5a` |
| 冻结允许差异 `allowed-delta.json` SHA256 | `c32a647713f9a3f71c3f3fd628646aa24a9aeb87da6498f785178ae2929c7b38` |
| 冻结源码清单 SHA256 | `d0fb1f9621e5f032ac1757ae15c463f15ef51856fce7cb492950f6b1545fc34b` |
| 正式迁移验证文件 SHA256 | `aece45abf2f5a01b7262cde2dd26ac724e60e440736d27a0eaf97665dc1d2c9f` |
| 迁移账本 SHA256 | `ff13a4296a59838685c5035d001c2dcddcb6a24e89bc2a24b42078676b7d7a8e` |
| SQLite Schema Digest | `96a7b0915d92350bfcd390f798460049fd6dc12598b072ad7453f4b15739678c` |
| 最终事件链头 SHA256 | `6e937f4c1703607db4dfc774dc5fe2264b47d4e7b10a7ef9c327885c09acc11b` |
| 最终发布报告 SHA256 | `6968a84ef7dab1e6a63dc94c4b54c02f44357264dfd1e810dbbf3ce646b1f03e` |

## 最终只读验收与前端同步

14:19:16 复核 `questions-game-v1`，container ID 为 `e0babce24e609881636e05a3cb23a477c0399a7b335dcbee0c295a4b5051698c`，状态 `running / healthy`，重启计数 0。Docker 健康日志共 5 条，末三条开始时间为 `14:18:43`、`14:18:58`、`14:19:13`（+08:00），退出码均为 0。

- HTTPS `GET https://api.sitkin.top/api/health` 返回 `200`。
- 匿名 GET 请求以下 13 项均为 `401`（路径以 `/api/questions/v1` 为前缀）：
  - `/admin/me`、`/admin/accounts`、`/admin/invitations`、`/admin/minigames`、`/admin/home-letters`、`/assignments`、`/admin/push-settings`
  - `/me/push/journey-subscription`、`/home`、`/me/progress-watches`、`/admin/progress-watches`、`/mailbox/archive`、`/mailbox/session-clues/000000000000000`
- 匿名 `POST https://api.sitkin.top/api/questions/v1/home-letters/000000000000000/ack` 与 `POST https://api.sitkin.top/api/questions/v1/assignments/000000000000000/minigame/start` 均返回 `401`。
- 匿名 `GET https://api.sitkin.top/api/questions/v1/invitations/nonexistent_probe_000` 返回 `404` 且响应头包含 `cache-control: no-store`。
- 迁移账本 24 条、集合 51 个、SQLite 表 56 张。定稿验收时 `game_home_letters` 与 `game_home_letter_views` 均为 0 行。
- 正式 Compose 保留 `--automigrate=false`、`127.0.0.1:8090` 与 `harmony-push-production-v3` 配置及专用只读密钥挂载；根 `release.json`、`SHA256SUMS` 与清单成员复核一致。
- 维护结束后已安全关闭专用 SSH ControlMaster socket（`Exit request sent.`）。
- 管理端静态资源已随 `f5c283d` 部署至 `https://vae.sitkin.top/`，线上 `index-cqZEjloy.js`（SHA256 `efeeeb4510221474fada16df7c655e67196bf50b73fce827225f4ce89519be8e`）与 `index-nl9SnEIR.css`（SHA256 `63ca43e64cb7feb666e99d852363f1fcaa00c493399780ff894abd7d8863b421`）与本地构建逐字节一致，`/home-letters` 返回 `200`。
- 玩家端与鸿蒙客户端另按各自发布流程验收，不以本次后端只读健康替代客户端或生产业务写入验收。

## 后续边界与回退说明

- **休眠与功能激活**：本次机械发布定稿时 `game_home_letters` 与 `game_home_letter_views` 保持 0 行，旧版 Web 与鸿蒙玩家端无感知兼容；正式首页信发布及新三款星海信笺内容配置属于独立运营写入，待 Alist `lottie/` 目录权限确认与玩家端就绪后按需激活。
- **回退边界**：生产已恢复业务流量，停写备份归档保留作历史快照，禁止在产生新业务写入后用旧备份覆盖当前库；如需回退应用代码，须另行审查镜像回退并保留加性结构与迁移账本，禁止执行 migration down。参照 [后端发布安全规范](backend-release-safety.md)。
