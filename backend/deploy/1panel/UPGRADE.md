# 首页信与星海信笺新样式增量升级操作单

<!-- release-status: completed -->
<!-- release-id: home-letters-20261209 -->
<!-- source-image: questions-pocketbase:0.40.1-minigame-library-20261207-amd64 -->
<!-- target-image: questions-pocketbase:0.40.1-home-letters-20261209-amd64 -->

**已完成 / 不可复用。** 2026-12-09 14:18:05 +08:00 进入 `recorded` revision 15。以下保留当次操作内容，下次发布须重新盘点并冻结新的操作单。 [首页信与星海信笺新样式发布记录](../../../docs/home-letters-deployment-20261209.md)

本单适用于 PocketBase `0.40.1` Linux AMD64 增量版本 `home-letters-20261209`（新增独立「首页信」服务端配置与玩家回执集合及管理/玩家接口，并在星海信笺剧情配置校验中新增 `aurora`、`editorial`、`celestial` 三套设计样式与可选 `coverImageUrl` 字段）。本次变更基于纯加性空集合迁移 `1796600000_home_letters.js`，不修改任何既有业务表结构或历史业务数据，沿用默认受审校验器 `additive-empty-collections-v1`。发布依据为当次只读盘点、冻结计划、允许差异、制品和包内执行器。参照 [PocketBase 人工闸门发布程序](../../../docs/pocketbase-release-program.md) 逐阶段确认。

## 盘点基线与允许差异

预期生产源基线取自 [当前生产状态](../../../docs/current-production.md) 与 [H5 小游戏库发布记录](../../../docs/minigame-library-deployment-20261207.md)（须以本次 `inventory` 实测复核为准）：
- 主机：`sitkinYip`（`x86_64`），`machineIdSha256` 为 `a51600b9d480860b9d2e960e71c0fd56bcf0a75c5a88438ecd213c00971cc61e`。
- 源镜像：`questions-pocketbase:0.40.1-minigame-library-20261207-amd64`，config digest 为 `sha256:e22719d5fbf80bd93cfd330f21b0a78563d6aece6c98c57a5e8b8576a2ad5e32`。
- 源 Compose SHA256 为 `71570539f70e4bd896b6ea1bccc35ff7ec133c188703a2b1835fc12d40b3c35d`，源根 `release.json` SHA256 为 `1d763cbd7b184b5d6bd85a806bf8fe48098812a0742fe1c0bd5b802acaeda8be`。
- 迁移账本基线为 23 条（15 条业务迁移，SHA256 `40521338e48151a350db601d8eb553d38fcc1ff90d4f51b374bed86eff76daa4`），集合基线为 49 个，表基线为 54 张。

默认 verifier `additive-empty-collections-v1` 仅允许 `1796600000_home_letters.js` 入账一次，并严格限定以下加性变更：
1. 新增 2 张私有空集合：`game_home_letters`、`game_home_letter_views`（5 项访问规则均为 `null`）。
2. 新增 7 个固定 SQLite schema object（2 张表、2 个主键自动索引、`idx_game_home_letters_delivery`、`idx_game_home_letter_views_player_letter`、`idx_game_home_letter_views_letter_updated`）。
3. 迁移后及定稿验收前，两张新表均必须保持 0 行；全部既有集合定义、表结构、业务行及 23 条历史迁移账本保持不变。

冻结差异取自 `backend/deploy/1panel/allowed-delta.json`。迁移后账本为 24 条，集合为 51 个，表为 56 张。

## 兼容矩阵

- **旧玩家端 + 新后端（休眠态）**：`GET /api/questions/v1/home` 在 `game_home_letters` 为空时返回 `homeLetters: { items: [] }`，旧 Web 与鸿蒙客户端自动忽略新增可选字段；既有星海信笺 `modern`/`classical`/`magic` 行为不变。
- **新玩家端 + 旧后端**：客户端已兼容缺少 `homeLetters` 字段与无 `coverImageUrl` 字段。
- **功能激活边界**：本次后端发布完成定稿时 `game_home_letters` 与 `game_home_letter_views` 保持 0 行（完全休眠）；正式首页信创建/发布及新样式星海信笺内容录入作为独立运营写入，须待客户端发布就绪后再按需执行。

## 阶段闸门

1. 用户建立专用 SSH ControlMaster 连接后，运行 `inventory` 核对生产实况与本计划一致，再执行 `package-1panel.mjs --upgrade` 冻结 Linux AMD64 发布包（或确认已冻结包与实况完全一致）。
2. 用正式控制器 `preflight` 核对源、目标、磁盘和校验清单。通过后运行 `stage`，验证制品、候选 Compose、目标镜像及隔离启动。
3. 在 `prepared` 批准 `BACKUP`。仅停止 `questions-game-v1`，备份完整 `pb_data`、实际 Compose 和根发布材料，执行独立文件级恢复、迁移演练和两次启动。完成后核对 `backup-verified`。
4. 批准 `MIGRATE`，只运行本次显式增量迁移 `1796600000_home_letters.js`。核对 `production-migrated`，以及历史账本、结构和停写数据的允许差异。
5. 批准 `SWITCH`，只更换 Compose 镜像指针。保持 `--automigrate=false`、`127.0.0.1:8090`、原 `harmony-push-production-v3` 配置和专用只读密钥挂载。目标容器需零重启，同一容器连续三次不同健康探测成功。核对 `verified`、HTTPS 健康 200、13 项匿名认证边界均为 401（含新增 `/api/questions/v1/admin/home-letters`），并核对 `game_home_letters`、`game_home_letter_views` 保持 0 行。
6. 批准 `FINALIZE`。核对 `recorded`、根元数据校验和无未决操作。记录正式只读验收证据，更新生产指针并关闭 SSH ControlMaster。

## 故障与回退边界

- 发现 `blocked` 或结果未知即停止推进，保持停写并用 `status` 诊断；不自动重试迁移、不执行 `migrate down`、不删除半成品表或账本。
- 迁移成功且服务恢复流量后，禁止用停服备份覆盖当前库；如需回退应用代码，仅审查镜像回退并保留加性结构与迁移账本。参照 [后端发布安全规范](../../../docs/backend-release-safety.md)。
