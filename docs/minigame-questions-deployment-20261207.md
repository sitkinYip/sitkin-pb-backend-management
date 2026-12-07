# H5 互动小游戏后端生产发布记录

2026-12-07，用户批准以静默模式先发布 H5 互动小游戏 PocketBase 后端并逐阶段确认人工闸门。本次发布基于提交 `269eece5886f8963b5d00c8f028c9c6c70f7a07a` 加上本轮经审查与测试验证的 `minigame-questions-v1` 发布校验器修订；冻结制品及源码清单为完整复现依据。本页保存当次不可变审计事实，后续状态与激活进展见 [当前生产状态](current-production.md)。

## 生产闸门（R2：`minigame-questions-r2-20261207`）

下表时间均为 2026-12-07 北京时间（UTC+08:00）。`stage` 和四次单阶段 `deploy` 分别经用户明确批准并在交互 TTY 精确确认，完成后独立执行只读 `status` 复核。

| 闸门 | 完成时间 | 状态 | Revision |
| --- | --- | --- | ---: |
| Stage | 10:42:11 | `prepared` | 1 |
| Backup | 10:43:28 | `backup-verified` | 4 |
| Migrate | 10:44:24 | `production-migrated` | 8 |
| Switch | 10:46:16 | `verified` | 12 |
| Finalize | 10:47:21 | `recorded` | 15 |

10:43:16 开始停写维护，10:46:16 完成新容器切换与健康验收，停写窗口约 180 秒。控制器归档完整 `pb_data`、原生产 Compose 与根发布材料，独立解压核对文件清单和 SQLite 基线，在恢复副本上演练 `1796380000_minigame_questions.js` 并通过两次 `serve` 稳定性重启校验。正式库只执行一次增量迁移；专属 verifier `minigame-questions-v1` 验证新增 2 个私有空集合、7 个固定 SQLite schema object、`game_questions.kind` 追加 `minigame`、`game_answer_submissions` 末尾追加可选 JSON 列 `meta`，并确认既有 32 道题目行与 87 条提交行（排除 `meta` 投影）及全部历史账本逐字节保留，正式迁移结果与恢复演练匹配。

10:47:20 生成最终发布报告，10:47:21 完成定稿并清理活动标记。独立 `status` 复核为 `recorded`、`blocked=false`、`activeMarker=null`、无 `inFlight`。

## 镜像与校验

| 项目 | 核验值 |
| --- | --- |
| 源镜像 | `questions-pocketbase:0.40.1-game-invitations-20261203-amd64` |
| 源镜像 config digest | `sha256:768ed5caccb49c050d2a54d4722189e724fefe871560c73d70e644cff539c03e` |
| 正式镜像 | `questions-pocketbase:0.40.1-minigame-questions-r2-20261207-amd64`（PocketBase 0.40.1 / Linux AMD64） |
| 正式镜像 ID / 冻结 config digest | `sha256:dcf3bafa93672791030a5a66d89b9d4a15a095683831c262a22cc70d33d4683b` |
| 目标容器 ID | `160b279dae196f56285314870ab4d0bdd865ad7c68a2c30fbd5b210859801ac6` |
| 源 Compose SHA256 | `dfadd3cb3becb2456255e69fe5337ea1c0a94af3a8fd309375bfb8c974786811` |
| 正式 Compose SHA256 | `d0da038723cf634c24cfcdb3db0ca1db90cc6b1fe6c8e9ba8bf13f1b57dbd708` |
| 正式根 `release.json` SHA256 | `48d0f0d0774141da765b5b8e0da558bf9838e247eac280aaf15bcb6568542385` |
| 正式根 `SHA256SUMS` SHA256 | `6ba428046025ce32d1ca18ae61c677c6c04cc8e0ee0bd4a1de8bf3757ec265e8` |
| 冻结升级包 SHA256 | `2b91d58ed5798278beac04c0dba4758dcb3445d9cc52632e44a110ed67b27ff9` |
| 冻结制品 `release.json` SHA256 | `36255f29377cbc84a2239dc0667646a897ff9b45623a72387deabe4315ef6da2` |
| 冻结制品外层 `SHA256SUMS` SHA256 | `f282ec58b69a17b20b75928d713d56ee587462ade165b593fb0435bf37cdb626` |
| 冻结计划 `deployment-plan.json` 规范 SHA256 | `93a062d1ef16198d0ee3b652f653adbdb55abaa4ef4833fed11b5bb0840f2e86` |
| 冻结执行器 `release-runner.py` SHA256 | `5c63b6c4d2c0f43cc9ba40dac5494f152ff0afaf456550c73abeec683b106d5a` |
| 冻结允许差异 `allowed-delta.json` SHA256 | `32a29a32159898d0720c26c20f750a5e10783b8b08b829b62a40f9edbaf4e118` |
| 冻结源码清单 SHA256 | `78c5a4e24558fcc55901efb27e9777dec9f645b327d036696a489151f08a37b9` |
| 备份目录 | `/opt/1panel/backups/questions-game-v1/minigame-questions-r2-20261207.8f06a6e1da5d2db2dad450203fed6e40` |
| 备份归档 `pre-upgrade.tar.gz` SHA256 | `70ab2de141142bc2f60fcf7f59668c325cc96c0eb335221afa088154cf8be7e2`（5,802,032 字节） |
| 备份文件清单 SHA256 | `9714b6e97cb506be17321c0a34496560596c7beb73a8df9567f1b36248367ece` |
| 备份恢复验证文件 SHA256 | `68e9cc1639df214f2f1041f1ee274d63ea4bf903e19ff4890f63803667802974` |
| 正式迁移验证文件 SHA256 | `ff048d190fdb90dd145751a97ecb77b21a8d669aeba6b29c619cfc11f0a08c7c` |
| 迁移账本 SHA256 | `e5560720346a9bafb676eaaa7915c64226d42f1b9b08f00ec17db86ff1e41f97` |
| SQLite Schema Digest | `3d5e773e1c215330ac22cbaf753aae5ef5a77d0362bf1b18c06e72e1471bd2d1` |
| 最终事件链头 SHA256 | `877657cb525e7ca375170feef5cde55d77fa0043d86cb7e7e12a9d3cf3a20fac` |
| 最终发布报告 SHA256 | `5022771b8e2ff92022e6027c8eed1505e4e546e8a27d2b3914bd941af2c501c6` |

## 最终只读验收

10:47:48–10:48:23 复核 `questions-game-v1`，container ID 为 `160b279dae196f56285314870ab4d0bdd865ad7c68a2c30fbd5b210859801ac6`，状态 `running / healthy`，重启计数 0。切换闸门记录了同一容器连续 3 次不同健康探测成功；最终复核时 Docker 健康日志共 5 条，末三条开始时间为 `10:47:45.608195938`、`10:48:00.691113724`、`10:48:15.796974354`，退出码均为 0。

- HTTPS `GET https://api.sitkin.top/api/health` 返回 `200`。
- 匿名 GET 请求以下 11 项均为 `401`（路径以 `/api/questions/v1` 为前缀）：
  - `/admin/me`、`/admin/accounts`、`/admin/invitations`、`/assignments`、`/admin/push-settings`
  - `/me/push/journey-subscription`、`/home`、`/me/progress-watches`、`/admin/progress-watches`、`/mailbox/archive`、`/mailbox/session-clues/000000000000000`
- 匿名 `POST https://api.sitkin.top/api/questions/v1/assignments/000000000000000/minigame/start` 返回 `401`。
- 匿名 `GET https://api.sitkin.top/api/questions/v1/invitations/nonexistent_probe_000` 返回 `404` 且响应头包含 `cache-control: no-store`。
- 迁移账本 22 条、集合 47 个、SQLite 表 52 张。`game_question_minigames` 为 0 行、`game_minigame_attempts` 为 0 行、`game_questions` 中 `kind='minigame'` 为 0 行、`game_answer_submissions` 中 `meta IS NOT NULL` 为 0 行。
- 正式 Compose 保留 `--automigrate=false`、`127.0.0.1:8090` 与 `harmony-push-production-v3` 配置及专用只读密钥挂载；根 `release.json`、`SHA256SUMS` 与清单成员复核一致。

## 先前阻断（R1）与待激活边界

- **R1 阻断记录**：首次尝试 `minigame-questions-20261207` 于 10:26:56 在 `BACKUP` 的隔离恢复副本演练阶段触发 `delta_mismatch`（`game_questions.idx_game_questions_revision` 与主键自动索引的 `sqlite_stat1` 随 `app.save(questions)` 从历史值 `27` 刷新为 `32`）。正式库、Compose、镜像和 21 条迁移账本经只读核验 100% 未改动，原服务随即于 10:31 恢复健康。R1 发布目录、日志、备份与归档的 `archived-active-marker.json` 均保留作审计证据；R2 仅收紧放行本次迁移触及的 `_collections`、`game_questions`、`game_answer_submissions` 既有索引统计刷新，补充 16 类 SQLite/集合/统计漂移负例测试后顺利通过全部闸门。
- **休眠与兼容边界**：本次仅发布 PocketBase 后端并做只读验收，未创建正式小游戏题目或业务写入，小游戏能力在生产保持完全休眠。既有 Web 与鸿蒙旧客户端忽略普通题新增的可选字段，保持向后兼容。
- **后续动作**：待鸿蒙原生客户端（`starward_hm`）完成真机隔离预览验证并审核通过，且 Web 玩家端与管理端静态资源完成发布核验后，再按独立业务写入授权创建并向正式场次开放小游戏题型。
- **回退边界**：生产已恢复业务流量，停写备份归档保留作历史快照，禁止在产生新业务写入后用旧备份覆盖当前库；如需回退应用代码，须另行审查镜像回退并保留加性结构与迁移账本，禁止执行 migration down。参照 [后端发布安全规范](backend-release-safety.md)。
