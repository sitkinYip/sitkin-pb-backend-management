# H5 互动小游戏后端增量升级操作单

<!-- release-status: completed -->
<!-- release-id: minigame-questions-r2-20261207 -->
<!-- source-image: questions-pocketbase:0.40.1-game-invitations-20261203-amd64 -->
<!-- target-image: questions-pocketbase:0.40.1-minigame-questions-r2-20261207-amd64 -->

**已完成 / 不可复用。** 2026-12-07 10:47:21 +08:00 进入 `recorded` revision 15。以下保留当次操作内容，下次发布须重新盘点并冻结新的操作单。 [H5 小游戏后端发布记录](../../../docs/minigame-questions-deployment-20261207.md)

本单适用于 PocketBase `0.40.1` Linux AMD64 增量版本 `minigame-questions-r2-20261207`（新增 H5 互动小游戏题型集合、开局签票与判题接口、以及提交记录 `meta` 字段）。首次尝试 `minigame-questions-20261207` 在 `BACKUP` 隔离恢复演练阶段因 `game_questions` 既有索引 `sqlite_stat1` 随 `app.save(questions)` 从历史值 `27` 刷新为 `32` 而触发安全闭锁；正式库与 Compose 未做任何变更，原服务已恢复健康并保留阻断目录、归档 marker 与备份证据。本 R2 使用新 `releaseId` 和收紧修订后的 `minigame-questions-v1`（仅允许本次迁移触及的 `_collections`、`game_questions`、`game_answer_submissions` 既有索引统计值刷新）。发布依据为当次只读盘点、冻结计划、允许差异、制品和包内执行器。参照 [PocketBase 人工闸门发布程序](../../../docs/pocketbase-release-program.md) 逐阶段确认。

## 盘点与允许差异

2026-12-07 只读盘点基线：
- 主机：`sitkinYip`（`x86_64`），`machineIdSha256` 为 `a51600b9d480860b9d2e960e71c0fd56bcf0a75c5a88438ecd213c00971cc61e`。
- 源镜像：`questions-pocketbase:0.40.1-game-invitations-20261203-amd64`，config digest 为 `sha256:768ed5caccb49c050d2a54d4722189e724fefe871560c73d70e644cff539c03e`。
- 源 Compose SHA256 为 `dfadd3cb3becb2456255e69fe5337ea1c0a94af3a8fd309375bfb8c974786811`，源根 `release.json` SHA256 为 `1bcf88e2023a52954eb8979ee7360c387bd95de8861dc397d37d7603bc1d2c1b`。
- 迁移账本基线为 21 条（13 条业务迁移，SHA256 `e39286ecdbab79dd035925eb108d5c090cf8d53b3ba75e039eb56802c6172fc5`），集合基线为 45 个，表基线为 50 张。

专属 verifier `minigame-questions-v1` 仅允许 `1796380000_minigame_questions.js` 入账一次，并严格限定以下加性变更：
1. 新增 2 张私有空集合：`game_question_minigames`、`game_minigame_attempts` 及对应 7 个 SQLite schema object（2 张表、2 个主键自动索引、`idx_game_question_minigames_question`、`idx_game_minigame_attempts_token`、`idx_game_minigame_attempts_scope`），发布及验收时均必须保持 0 行。
2. `game_questions.kind` select 字段枚举从 `["text", "choice"]` 追加为 `["text", "choice", "minigame"]`；集合其余字段、规则、表 DDL 与全部既有题目行保持不变，且 `kind='minigame'` 行数为 0。
3. `game_answer_submissions` 末尾追加可选 JSON 字段 `meta`（`maxSize: 32768`, `required: false`，SQLite 追加 `"meta" JSON DEFAULT NULL`）；集合其余字段、规则及全部既有提交行（排除 `meta` 投影）保持不变，既有行 `meta` 全为 `NULL`。

冻结差异取自 `backend/deploy/1panel/allowed-delta.json`（副本见 `backend/tests/fixtures/allowed-delta-minigame-questions.json`）。迁移后账本为 22 条，集合为 47 个，表为 52 张。

## 阶段闸门

1. 用正式控制器 `preflight` 核对源、目标、磁盘和校验清单。通过后运行 `stage`，验证制品、候选 Compose、目标镜像及隔离启动。
2. 在 `prepared` 批准 `BACKUP`。仅停止 `questions-game-v1`，备份完整 `pb_data`、实际 Compose 和根发布材料，执行独立文件级恢复、迁移演练和两次启动。完成后核对 `backup-verified`。
3. 批准 `MIGRATE`，只运行本次显式增量迁移。核对 `production-migrated`，以及历史账本、结构和停写数据的允许差异。
4. 批准 `SWITCH`，只更换 Compose 镜像指针。保持 `--automigrate=false`、`127.0.0.1:8090`、原 `harmony-push-production-v3` 配置和专用只读密钥挂载。目标容器需零重启，同一容器连续三次不同健康探测成功。核对 `verified`、HTTPS 健康 200、11 项既有匿名边界均为 401，并核对 `game_question_minigames`、`game_minigame_attempts` 为 0 行且 `game_questions` 中无 `kind='minigame'` 记录。
5. 批准 `FINALIZE`。核对 `recorded`、根元数据校验和无未决操作。记录正式只读验收证据，更新生产指针。

## 兼容与故障处理

- 旧 Web 与旧鸿蒙客户端均忽略既有题面新增的可选字段（`hasPenalty`、`lastSubmissionMeta`、`minigame: null`），只要未向旧客户端玩家分配 `kind='minigame'` 题目即保持完全休眠与向后兼容。
- 本次仅做后端静默发布与只读验收，不创建正式小游戏题目或业务写入；待鸿蒙真机隔离预览验证并提交过审后，再向正式场次开放小游戏题型。
- 发现 `blocked` 或结果未知即停止推进，保持停写并用 `status` 诊断。保留冻结制品、备份和现场。迁移完成后如需回退，另行审查应用镜像回退，并保留加性结构及现有数据。服务恢复流量后，禁止用旧备份覆盖现库。参照 [后端发布安全规范](../../../docs/backend-release-safety.md)。
