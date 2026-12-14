# 归档日期展示增量升级操作单

<!-- release-status: completed -->
<!-- release-id: archive-dates-20261214 -->
<!-- source-image: questions-pocketbase:0.40.1-home-letters-20261209-amd64 -->
<!-- target-image: questions-pocketbase:0.40.1-archive-dates-20261214-amd64 -->

**本次升级已完成，不可复用。** 2026-12-14 17:40:13 +08:00 进入 `recorded` revision 15。下文为本次受审核的操作单，原始待执行版本与允许差异已冻结在发布包中。详见[正式发布记录](../../../docs/archive-dates-deployment-20261214.md)。

## 范围及只读盘点

仅升级 `questions-game-v1` 的 PocketBase 0.40.1 Linux AMD64 镜像，保留现有数据卷、回环端口、自动迁移禁用设置、Push 配置及专用只读挂载。不代玩家完成场次、发放奖品或配置日期。

- 源镜像 ID 为 `sha256:06b85f79a0a36156bc2d4619baaed84278eb26c67398dd079d033be7d6b44a80`。
- 源 Compose SHA256 为 `4c4a52bd9f61d923a48326307d6ecf62bd967c43d545c9c3631f931e83513df3`。源根发布描述 SHA256 为 `1bedaead79259b724638cd8c00bb0d6f12a820960b2b29dcaf85b932df9d3481`。
- 现有 24 条迁移账本含 16 条业务迁移，摘要为 `ff13a4296a59838685c5035d001c2dcddcb6a24e89bc2a24b42078676b7d7a8e`。

## 允许差异与兼容性

`additive-empty-collections-v1` 只允许新增 `1797206400_archive_dates.js`。按 `allowed-delta.json` 增加 1 个私有空集合 `game_archive_dates`，5 个 SQLite 对象为同名表、主键自动索引以及 session、assignment、playerReward 三个部分唯一索引。既有表、业务行和历史账本保持不变。预期 25 条迁移、52 个集合、57 张表。定稿前新表保持 0 行。

后端先行。旧运营台省略新字段时保留既有设置。新运营台随本次后端上线后再发布，避免旧服务忽略新配置。玩家端在无配置时沿用实际时间，新客户端可读取旧响应，旧客户端忽略可选展示字段并继续显示真实时间。覆盖规则只影响来信归档、场次线索和已领奖品的日期，不改真实时间、分页、访问权限和结算。Web 与鸿蒙独立交付。

## 操作与核验

1. 使用受控 SSH 连接执行 `inventory`，复核服务器身份、运行镜像与账本。冻结经审核的升级包，核对内外清单及 `preflight`。
2. 在 `stage` 复核候选 Compose、镜像内容及隔离启动。确认状态为 `prepared`。
3. 仅停目标服务，完整备份数据、Compose、根发布材料。独立恢复逐文件验真，在副本迁移并两次启动。核对 `backup-verified`。
4. 只在正式库执行一次允许的迁移，核对 `production-migrated` 及副本与正式库的迁移差异。
5. 仅切换镜像。核对同一容器、零重启、连续 3 次健康探测、HTTPS 健康 200 和 17 项匿名边界 401，确认 `verified`。
6. 执行定稿并单独运行 `status`，确认 `recorded`、根材料一致且无阻塞、活动标记或未决操作。记录时间与摘要，再交付前端。

如遇闭锁或结果未知，暂停推进并只读核查状态。禁止盲重试、执行迁移回退或删除账本。恢复流量后不得以旧备份覆盖现库。必要时另行评估仅回退镜像并保留加性结构，遵循[发布安全规范](../../../docs/backend-release-safety.md)。
