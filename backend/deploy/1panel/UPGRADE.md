# 短链邀请函升级操作单

<!-- release-status: completed -->
<!-- release-id: game-invitations-20261203 -->
<!-- source-image: questions-pocketbase:0.40.1-admin-accounts-20261203-amd64 -->
<!-- target-image: questions-pocketbase:0.40.1-game-invitations-20261203-amd64 -->

**已完成 / 不可复用。** 2026-12-03 17:52:18 +08:00 进入 `recorded` revision 15。以下保留当次操作内容。下次发布须重新盘点并冻结新的操作单。 [短链邀请函发布记录](../../../docs/game-invitations-deployment-20261203.md)

本单适用于 Git 提交 `33e587f74ad5bd28febc74f5ff91946c49f2e86c` 的 PocketBase 0.40.1 Linux AMD64 增量版本。发布依据为当次盘点、冻结计划、允许差异、制品和包内执行器。参照 [PocketBase 人工闸门发布程序](../../../docs/pocketbase-release-program.md) 逐阶段确认。

## 盘点与允许差异

源镜像 config digest 为 `sha256:1d871287b37e470b4b8118363164090ab3ea25d6c25cb09a5dfdb16cfe1474f6`，源 Compose SHA256 为 `6fcab7db16fc01660b65249a22c156d5945bafda4a2738e69ae3dd8040a124e6`。账本基线为 20 条，集合基线为 44 个。

`additive-empty-collections-v1` 仅允许 `1796290000_game_invitations.js` 入账一次并新增 `game_invitations` 私有空集合。允许同名 SQLite 表、`idx_game_invitations_code`、`idx_game_invitations_player_updated` 和 `sqlite_autoindex_game_invitations_1`。冻结差异取自 `backend/tests/fixtures/allowed-delta-game-invitations.json`。迁移后账本为 21 条，集合为 45 个。

## 阶段闸门

1. 用正式控制器 `preflight` 核对源、目标、磁盘和校验清单。通过后运行 `stage`，验证制品、候选 Compose、目标镜像及隔离启动。
2. 在 `prepared` 批准 BACKUP。仅停止 `questions-game-v1`，备份完整 `pb_data`、实际 Compose 和根发布材料，执行独立文件级恢复、迁移演练和两次启动。完成后核对 `backup-verified`。
3. 批准 MIGRATE，只运行本次显式增量迁移。核对 `production-migrated`，以及历史账本、结构和停写数据的允许差异。
4. 批准 SWITCH，只更换 Compose 镜像指针。保持 `--automigrate=false`、`127.0.0.1:8090`、原 Push profile 和专用只读密钥挂载。目标容器需零重启，同一容器连续三次不同健康探测成功。核对 `verified`、HTTPS 健康 200、原有匿名边界及管理员邀请列表均为 401。对 `GET /api/questions/v1/invitations/nonexistent_probe_000` 核对 404 和 `Cache-Control: no-store`，并核对邀请表零行。
5. 批准 FINALIZE。核对 `recorded`、根元数据校验和无未决操作。记录正式只读验收证据，更新生产指针。

## 兼容与故障处理

旧玩家和管理端可继续使用原有入口。新管理端配旧后端时沿用直达应用和参数版网页入口。短链邀请函由独立网页消费者读取，产生正式短链前须确认该消费者可用。本次仅做后端发布及只读验收。参照 [NFC 邀请协议与兼容矩阵](../../../docs/nfc-entry-protocol.md)。

发现 `blocked` 或结果未知即停止推进，保持停写并用 `status` 诊断。保留冻结制品、备份和现场。迁移完成后如需回退，另行审查应用镜像回退，并保留加性结构及现有数据。服务恢复流量后，禁止用旧备份覆盖现库。参照 [后端发布安全规范](../../../docs/backend-release-safety.md)。
