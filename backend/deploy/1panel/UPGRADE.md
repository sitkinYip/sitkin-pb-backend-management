# H5 小游戏库控制面增量升级操作单

<!-- release-status: completed -->
<!-- release-id: minigame-library-20261207 -->
<!-- source-image: questions-pocketbase:0.40.1-minigame-questions-r2-20261207-amd64 -->
<!-- target-image: questions-pocketbase:0.40.1-minigame-library-20261207-amd64 -->

**已完成 / 不可复用。** 2026-12-07 18:44:55 +08:00 进入 `recorded` revision 15。以下保留当次操作内容，下次发布须重新盘点并冻结新的操作单。 [H5 小游戏库发布记录](../../../docs/minigame-library-deployment-20261207.md)

本单适用于 PocketBase `0.40.1` Linux AMD64 增量版本 `minigame-library-20261207`（新增 H5 小游戏库与版本发布台账集合及控制面管理接口，用于统一登记 OSS 产物版本、默认游玩配置、推荐版本切换与题库引用保护）。本次变更基于纯加性空集合迁移 `1796500000_minigame_library.js`，不修改任何既有业务表结构或历史业务数据，沿用默认受审校验器 `additive-empty-collections-v1`。发布依据为当次只读盘点、冻结计划、允许差异、制品和包内执行器。参照 [PocketBase 人工闸门发布程序](../../../docs/pocketbase-release-program.md) 逐阶段确认。

## 盘点与允许差异

2026-12-07 18:34 只读盘点实测基线（`inventory` 现场复核一致，磁盘可用约 19.7 GiB）：
- 主机：`sitkinYip`（`x86_64`），`machineIdSha256` 为 `a51600b9d480860b9d2e960e71c0fd56bcf0a75c5a88438ecd213c00971cc61e`。
- 源镜像：`questions-pocketbase:0.40.1-minigame-questions-r2-20261207-amd64`，config digest 为 `sha256:dcf3bafa93672791030a5a66d89b9d4a15a095683831c262a22cc70d33d4683b`。
- 源 Compose SHA256 为 `d0da038723cf634c24cfcdb3db0ca1db90cc6b1fe6c8e9ba8bf13f1b57dbd708`，源根 `release.json` SHA256 为 `48d0f0d0774141da765b5b8e0da558bf9838e247eac280aaf15bcb6568542385`。
- 迁移账本基线为 22 条（14 条业务迁移，SHA256 `e5560720346a9bafb676eaaa7915c64226d42f1b9b08f00ec17db86ff1e41f97`），集合基线为 47 个，表基线为 52 张。

默认 verifier `additive-empty-collections-v1` 仅允许 `1796500000_minigame_library.js` 入账一次，并严格限定以下加性变更：
1. 新增 2 张私有空集合：`game_minigames`、`game_minigame_releases`（5 项访问规则均为 `null`）。
2. 新增 7 个固定 SQLite schema object（2 张表、2 个主键自动索引、`idx_game_minigames_slug`、`idx_game_minigame_releases_slug_hash`、`idx_game_minigame_releases_minigame_created`）。
3. 迁移后及定稿验收前，两张新表均必须保持 0 行；全部既有集合定义、表结构、业务行及 22 条历史迁移账本保持不变。

冻结差异取自 `backend/deploy/1panel/allowed-delta.json`。迁移后账本为 23 条，集合为 49 个，表为 54 张。

## 阶段闸门

1. 运行 `inventory` 核对生产实况与本计划一致后，再执行 `package-1panel.mjs --upgrade` 冻结 Linux AMD64 发布包。
2. 用正式控制器 `preflight` 核对源、目标、磁盘和校验清单。通过后运行 `stage`，验证制品、候选 Compose、目标镜像及隔离启动。
3. 在 `prepared` 批准 `BACKUP`。仅停止 `questions-game-v1`，备份完整 `pb_data`、实际 Compose 和根发布材料，执行独立文件级恢复、迁移演练和两次启动。完成后核对 `backup-verified`。
4. 批准 `MIGRATE`，只运行本次显式增量迁移。核对 `production-migrated`，以及历史账本、结构和停写数据的允许差异。
5. 批准 `SWITCH`，只更换 Compose 镜像指针。保持 `--automigrate=false`、`127.0.0.1:8090`、原 `harmony-push-production-v3` 配置和专用只读密钥挂载。目标容器需零重启，同一容器连续三次不同健康探测成功。核对 `verified`、HTTPS 健康 200、12 项匿名认证边界均为 401（含新增 `/api/questions/v1/admin/minigames`），并核对 `game_minigames`、`game_minigame_releases` 保持 0 行。
6. 批准 `FINALIZE`。核对 `recorded`、根元数据校验和无未决操作。记录正式只读验收证据，更新生产指针。

## 兼容与故障处理

- 玩家端普通题及既有 H5 小游戏题不依赖新表即可正常运行；新管理端通过 `/api/questions/v1/admin/catalog` 的 `capabilities.minigameLibrary` 探测后端能力，旧后端下安全降级不报错。
- 本次机械发布闸门完成后两张新表仍保持 0 行；后续由人工按步骤 3 独立执行 `starward-game sync-catalog` 回扫 OSS 现有产物登记到生产「小游戏库」。
- 发现 `blocked` 或结果未知即停止推进，保持停写并用 `status` 诊断。保留冻结制品、备份和现场。迁移完成后如需回退，另行审查应用镜像回退，并保留加性结构及现有数据。服务恢复流量后，禁止用旧备份覆盖现库。参照 [后端发布安全规范](../../../docs/backend-release-safety.md)。
