# H5 小游戏库控制面生产发布记录

2026-12-07，用户批准并分步骤授权提交推送与生产增量升级（`minigame-library-20261207`），并逐阶段通过交互确认 5 个发布闸门。本次发布基于已推送提交 `785a09f313bdcc347137f11f442e2b93da8527d2` 及本轮经审查与实测的 `release-plan.json` / `allowed-delta.json` / `UPGRADE.md`；冻结制品及源码清单为完整复现依据。本页保存当次不可变审计事实，后续状态与激活进展见 [当前生产状态](current-production.md)。

## 生产闸门（`minigame-library-20261207`）

下表时间均为 2026-12-07 北京时间（UTC+08:00）。`stage` 和四次单阶段 `deploy` 均经用户逐项审批并通过官方控制器交互 TTY 精确确认，完成后独立执行只读 `status` 复核。

| 闸门 | 完成时间 | 状态 | Revision |
| --- | --- | --- | ---: |
| Stage | 18:39:48 | `prepared` | 1 |
| Backup | 18:41:01 | `backup-verified` | 4 |
| Migrate | 18:42:00 | `production-migrated` | 8 |
| Switch | 18:43:54 | `verified` | 12 |
| Finalize | 18:44:55 | `recorded` | 15 |

18:40:45 启动停写维护，18:43:54 完成新容器切换与健康验收，停写窗口约 189 秒，全程零阻塞一次通过。控制器归档完整 `pb_data`、原生产 Compose 与根发布材料，独立解压核对文件清单和 SQLite 基线，在恢复副本上演练 `1796500000_minigame_library.js` 并通过两次 `serve` 稳定性重启校验。正式库只执行一次纯加性增量迁移；默认受审 verifier `additive-empty-collections-v1` 校验新增 2 个私有空集合（`game_minigames`、`game_minigame_releases`）与 7 个固定 SQLite schema object，并确认全部既有表、业务行及 22 条历史迁移账本逐字节保留，正式迁移结果与恢复演练匹配。

18:44:55 生成最终发布报告并定稿清理活动标记。18:45:24 独立只读 `status` 复核为 `recorded`、`blocked=false`、`activeMarker=null`、无 `inFlight`。

## 镜像与校验

| 项目 | 核验值 |
| --- | --- |
| 源镜像 | `questions-pocketbase:0.40.1-minigame-questions-r2-20261207-amd64` |
| 源镜像 config digest | `sha256:dcf3bafa93672791030a5a66d89b9d4a15a095683831c262a22cc70d33d4683b` |
| 正式镜像 | `questions-pocketbase:0.40.1-minigame-library-20261207-amd64`（PocketBase 0.40.1 / Linux AMD64） |
| 正式镜像 ID / 冻结 config digest | `sha256:e22719d5fbf80bd93cfd330f21b0a78563d6aece6c98c57a5e8b8576a2ad5e32` |
| 目标容器 ID | `5acab0d7d12addfdf9cc2fe69e3292609325f46c3c2528c192e02e2c6118bc22` |
| 源 Compose SHA256 | `d0da038723cf634c24cfcdb3db0ca1db90cc6b1fe6c8e9ba8bf13f1b57dbd708` |
| 正式 Compose SHA256 | `71570539f70e4bd896b6ea1bccc35ff7ec133c188703a2b1835fc12d40b3c35d` |
| 正式根 `release.json` SHA256 | `1d763cbd7b184b5d6bd85a806bf8fe48098812a0742fe1c0bd5b802acaeda8be` |
| 正式根 `SHA256SUMS` SHA256 | `63d73d74d6072b675acd625410b317b2fa66cc3e3d97cdc7a862831e7439849e` |
| 冻结升级包 SHA256 | `6deadb74ba365bb1613365bf69db4f45a810ba662c19a0ca82a688ccd1d7649b`（19,761,739 字节） |
| 冻结制品 `release.json` SHA256 | `ee4221fd41a9b04a7fdcc91736c1b72bffea5d9b08f40a078921d6c1e74ecc99` |
| 冻结制品外层 `SHA256SUMS` SHA256 | `e61ecaf3a296b0c132795172670feb9bb00595e333560efcd35280f3399d174e` |
| 冻结计划 `deployment-plan.json` 规范 SHA256 | `529c1ea4c6306f5725051d303d5004a16b4bb6a7e2007b1b7dd3a2b6e2131d52` |
| 冻结执行器 `release-runner.py` SHA256 | `5c63b6c4d2c0f43cc9ba40dac5494f152ff0afaf456550c73abeec683b106d5a` |
| 冻结允许差异 `allowed-delta.json` SHA256 | `243822fbfea2454cea0d39d93ff8ad4405bba67f1d2b5b974c572d54db8145b5` |
| 冻结源码清单 SHA256 | `44158a4e504269f7d6b04a0b160cb1d8e6a8e0ad4d0faa69133f75300381221c` |
| 正式迁移验证文件 SHA256 | `fe3053a753e9cf0ce4838e9bbd65d7f13fe0bb3b849663c21de64295f3fee863` |
| 迁移账本 SHA256 | `40521338e48151a350db601d8eb553d38fcc1ff90d4f51b374bed86eff76daa4` |
| SQLite Schema Digest | `dc600e373febb7d57ed946b221ec37d40661d954a885725eadb0fa0231d7d3e2` |
| 最终事件链头 SHA256 | `700dbf45978041a7ef3bb95a14d193b382d85e95caa449eb3f7d52d49f47f477` |
| 最终发布报告 SHA256 | `24a0c4bc93746c27b47501773f2ed610a48b0db00c61a71690cfb73c1f51278a` |

## 最终只读验收与前端同步

18:46:37 复核 `questions-game-v1`，container ID 为 `5acab0d7d12addfdf9cc2fe69e3292609325f46c3c2528c192e02e2c6118bc22`，状态 `running / healthy`，重启计数 0。Docker 健康日志共 5 条，末三条开始时间为 `18:45:54`、`18:46:09`、`18:46:24`（+08:00），退出码均为 0。

- HTTPS `GET https://api.sitkin.top/api/health` 返回 `200`。
- 匿名 GET 请求以下 12 项均为 `401`（路径以 `/api/questions/v1` 为前缀）：
  - `/admin/me`、`/admin/accounts`、`/admin/invitations`、`/admin/minigames`、`/assignments`、`/admin/push-settings`
  - `/me/push/journey-subscription`、`/home`、`/me/progress-watches`、`/admin/progress-watches`、`/mailbox/archive`、`/mailbox/session-clues/000000000000000`
- 匿名 `POST https://api.sitkin.top/api/questions/v1/assignments/000000000000000/minigame/start` 返回 `401`。
- 匿名 `GET https://api.sitkin.top/api/questions/v1/invitations/nonexistent_probe_000` 返回 `404` 且响应头包含 `cache-control: no-store`。
- 迁移账本 23 条、集合 49 个、SQLite 表 54 张。定稿验收时 `game_minigames` 与 `game_minigame_releases` 均为 0 行。
- 正式 Compose 保留 `--automigrate=false`、`127.0.0.1:8090` 与 `harmony-push-production-v3` 配置及专用只读密钥挂载；根 `release.json`、`SHA256SUMS` 与清单成员复核一致。
- 维护结束后已正常关闭专用 SSH ControlMaster socket。
- 管理端静态资源已随 `785a09f` 部署至 `https://vae.sitkin.top/`，线上 `index-DF0MnsSv.js`（SHA256 `d842d3dc04e86060f8b31ac961c60ba3b177cdce00882bbc827c96ebff56dffa`）与 `index-B-iuKO0r.css`（SHA256 `3f888fbb60c495ccb5dc78c7b0312dae371cc18012d9ff62bc95486d7ba433ce`）与本地构建逐字节一致，`/minigames` 路由返回 `200`。
- 玩家端预览环境（`https://sitkin.top/questions-next/version.json`）已自动发布最新契约同步提交 `948f08db31ff19ef4851d43c0600dff09987f04c`（`v1.75.1`）；正式玩家端仍需按需手动触发。

## 后续边界与回退说明

- **版本回扫独立执行**：本次机械发布定稿时两张小游戏库表保持 0 行；历史 OSS 版本回扫（`starward-game sync-catalog`）作为独立管理写入步骤另行执行并验证。
- **回退边界**：生产已恢复业务流量，停写备份归档保留作历史快照，禁止在产生新业务写入后用旧备份覆盖当前库；如需回退应用代码，须另行审查镜像回退并保留加性结构与迁移账本，禁止执行 migration down。参照 [后端发布安全规范](backend-release-safety.md)。
