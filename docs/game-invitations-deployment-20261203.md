# 短链邀请函生产发布记录

2026-12-03，用户确认放行 `game-invitations-20261203` 的生产闸门、只读验收与收尾提交。冻结源码基线为 `33e587f74ad5bd28febc74f5ff91946c49f2e86c`。本页保存当次审计事实，后续发布状态见 [当前生产状态](current-production.md)。

## 生产闸门

下表时间均为 2026-12-03 北京时间（UTC+08:00）。`stage` 和四次单阶段 `deploy` 分别在 TTY 确认，每步结束后独立读取 `status`。

| 闸门 | 完成时间 | 状态 | Revision |
| --- | --- | --- | ---: |
| Stage | 17:49:02 | `prepared` | 1 |
| Backup | 17:49:45 | `backup-verified` | 4 |
| Migrate | 17:50:24 | `production-migrated` | 8 |
| Switch | 17:51:39 | `verified` | 12 |
| Finalize | 17:52:18 | `recorded` | 15 |

17:49:31 开始停写备份。控制器归档完整 `pb_data`、正式 Compose 和根发布材料，独立解压核对文件和 SQLite 基线，在恢复副本上演练迁移并完成两次启动。正式库只执行一次 `1796290000_game_invitations.js`。迁移按 `additive-empty-collections-v1` 校验私有空集合、SQLite 表及索引，正式结果与演练匹配。

17:52:17 生成最终报告，随后完成定稿并清理活动标记。独立 `status` 复核为 `recorded`，无 `inFlight`、活动标记或阻塞。

## 镜像与校验

| 项目 | 核验值 |
| --- | --- |
| 源镜像 | `questions-pocketbase:0.40.1-admin-accounts-20261203-amd64` |
| 源镜像 config digest | `sha256:1d871287b37e470b4b8118363164090ab3ea25d6c25cb09a5dfdb16cfe1474f6` |
| 正式镜像 | `questions-pocketbase:0.40.1-game-invitations-20261203-amd64`（PocketBase 0.40.1 / Linux AMD64） |
| 正式镜像 ID / 冻结 config digest | `sha256:768ed5caccb49c050d2a54d4722189e724fefe871560c73d70e644cff539c03e` |
| 源 Compose SHA256 | `6fcab7db16fc01660b65249a22c156d5945bafda4a2738e69ae3dd8040a124e6` |
| 正式 Compose SHA256 | `dfadd3cb3becb2456255e69fe5337ea1c0a94af3a8fd309375bfb8c974786811` |
| 正式根 `release.json` SHA256 | `1bcf88e2023a52954eb8979ee7360c387bd95de8861dc397d37d7603bc1d2c1b` |
| 正式根 `SHA256SUMS` SHA256 | `236095a07effd384f2415114975c2c9c6636e9b70812a78031a19240e2499620` |
| 冻结升级包 SHA256 | `61fd3f3d8cb598981b2c1c834e6a3f53298b6f90ce70417c5201eb3289f44763` |
| 冻结制品 `release.json` SHA256 | `d36b14ee2d121777e8692c9bb6af0bbf3fb15fac9e14de6e3d48c5c602e69e4b` |
| 冻结制品外层 `SHA256SUMS` SHA256 | `e13e48f507d7497f2a34ba01a028108e6d98864d1308796f46ba082fbee16fb1` |
| 冻结源码清单 SHA256 | `27b0bd9874e6e7badb4cee1015a1a63ad6672bfd8f882308b4d16c4bb31c21a5` |
| 备份归档 SHA256 | `cef6ea808c419f14336234de49cdb157d75aa2c117280afd72115a66e8550990` |
| 备份恢复验证文件 SHA256 | `3681ce069f2f91802beecb2fa069156e4e36675238fd871f8c7a81b506534177` |
| 正式迁移验证文件 SHA256 | `6d4c096901acd7abdb61796e9642fa916a3bd38990f50b7c6c66ab02b0e89195` |
| 迁移账本 SHA256 | `e39286ecdbab79dd035925eb108d5c090cf8d53b3ba75e039eb56802c6172fc5` |
| 最终发布报告 SHA256 | `e1bbc01640c66a93474a36780920e8b1f7b4d1c3adf7c9b1b0bf4c19e1633b6f` |

## 最终只读验收

17:53:03 复核 `questions-game-v1`，container ID 与切换证据一致，状态 `healthy`，重启计数为 0。切换记录确认 3 条不同的连续成功探针。最终复核时 Docker 健康日志末三条也连续成功，开始时间为 `17:52:22.532179587`、`17:52:37.625945196` 和 `17:52:52.716823555`，退出码均为 0。

- HTTPS `GET /api/health` 返回 `200`。
- 匿名 GET 请求以下 11 项均为 `401`。路径以 `/api/questions/v1` 为前缀。
  - `/admin/me`、`/admin/accounts`、`/assignments`、`/admin/push-settings`、`/me/push/journey-subscription`
  - `/home`、`/me/progress-watches`、`/admin/progress-watches`、`/mailbox/archive`、`/mailbox/session-clues/000000000000000`、`/admin/invitations`
- 匿名 `GET /api/questions/v1/invitations/nonexistent_probe_000` 返回 `404`。17:51:57 与定稿后 17:53:00 的独立响应头检查均收到 `Cache-Control: no-store`。
- 迁移账本 21 条、集合 45 个、SQLite 表 50 张。邀请函迁移只入账一次，`game_invitations` 为私有集合，0 行。
- 正式 Compose 保留 `--automigrate=false`、`127.0.0.1:8090` 和现有 `harmony-push-production-v3` 配置及专用只读密钥挂载。生产根发布材料及清单成员复核通过。

## 待激活边界

本次验收覆盖 PocketBase 迁移、后端和匿名读取，未创建、编辑或签发正式邀请函。收尾推送触发管理端静态发布，网页消费者和玩家端仍由对应项目发布。首条正式邀请函须待 `starward_operations` 验证 `/invite?id=<code>` 能解析短码并正确交接应用，再经生产写入授权签发。 [NFC 邀请协议](nfc-entry-protocol.md)

生产已恢复业务流量。停写快照保留作备份，后续如需回退须另行审查应用镜像与既有数据的兼容性。 [后端发布安全规范](backend-release-safety.md)
