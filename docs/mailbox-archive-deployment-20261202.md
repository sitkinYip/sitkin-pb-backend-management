# 来信归档后端发布记录

2026-12-02 15:14:19 +08:00，`mailbox-archive-20261202` 进入 `recorded` revision 14。最终只读状态和预检均通过。发布范围为 PocketBase 0.40.1 Linux AMD64 后端镜像。鸿蒙、Web 和运营台各自记录发布状态。

## 归档接口

`GET /api/questions/v1/mailbox/archive` 按账号和分类分页读取「星海信笺」与「场次线索」。`GET /api/questions/v1/mailbox/session-clues/{assignmentId}` 重新核对当前授权并返回组合线索。两类归档使用现有授权和版本记录。旅途来信仍使用原通知已读回执。

## 制品与核验

| 项目 | 核验值 |
| --- | --- |
| 源镜像 | `questions-pocketbase:0.40.1-progress-watches-20261126-amd64` |
| 源镜像 config digest | `sha256:4dc4f2d99e0bb2f7f695561fc5e11e5b45a2326152d932715a3e0b878af021a4` |
| 实际源 Compose SHA256 | `9e1f7043841c1862d0045b91e3ad9fb2759ba5b4d38b4dcd221966c6afcd27ad` |
| 原根清单中的 Compose SHA256 | `8b46dcd1b88f150710590889f209485bd2ae02a537dd9fb01538cf49887d4496` |
| 目标镜像 | `questions-pocketbase:0.40.1-mailbox-archive-20261202-amd64` |
| 目标镜像 config digest | `sha256:7700e00e73011e93b16c18518e67847b923dca26033d2f4331c88e6b7fea882d` |
| 正式 Compose SHA256 | `44c536dcaf0cc54e5a009e3e8d8c4650c60482f8316e6e0b0730ae978a4a97ae` |
| 冻结升级包 SHA256 | `d35452953c819ecba45ab63c8290bdd7c1d0bc653270b3030059e5fa8f5e61ad` |
| 冻结源码清单 SHA256 | `6f9ca9fc8e2800016a03a0b535c329207946f32b9ea0b88c4d5adba0a7ff2973` |
| 冻结执行器 SHA256 | `cb399d2a625e94334e087bfd2197bba53983c2b62d8b1927207ef376fadda061` |
| 最终发布报告 SHA256 | `d7ff6a0cd4ffffaa33cd891b5e18a305244dbaf1d919cce751801ed672be38a6` |
| 根 release.json SHA256 | `35004eb2f9d476bbffdfc56ac9fb3c3ea9915c278d553a0727b24bdb2fe98153` |
| 根 SHA256SUMS 文件 SHA256 | `a16df4f8b19af0d397f6da63615e77f55a52940186a1a6955e0e0098c15c5fc3` |
| 迁移账本 SHA256 | `4af5ab3dd1cc594f79d85d3790ba3c470142a744ac757d043ff0679233745e38` |

依次执行了 STAGE、BACKUP、NO_MIGRATION、SWITCH 和 FINALIZE。停写备份和隔离恢复演练通过。发布无数据库迁移，最终核验 19 条迁移账本、43 个集合和 48 张表。经验证的备份与冻结制品分别保存在本轮对应的私有目录。备份证据 SHA256 为 `1c1852086f35edc1e9b684be7890f3647984bb87fea342599fdb699e6063d1bf`。

同一容器稳定健康且零重启。正式 HTTPS 健康检查返回 200，九条匿名认证探针均返回 401，包含两个新增归档入口。匿名探针验证认证门禁。分页、跨账号、撤回和只读语义在隔离 PocketBase 测试验证。生产业务写入和实际 Push 送达未纳入本次验收。

## Push 与回退

源和目标均使用 `harmony-push-production-v3`，保留旅途及进度 Push 已独立启用的服务端开关和专用只读密钥挂载。华为跨玩家答题通知场景的权益范围及实际送达另行验证。 [独立启用记录](harmony-progress-push-activation-20261126.md)

如需回退，核对上表中的源镜像、config digest 和实际源 Compose，再另行确认恢复操作。优先仅回退应用镜像，保留当前 `pb_data`、迁移账本和 Push v3 配置。已更新归档客户端时，同时核对客户端与回退后端的兼容。 [操作单](../backend/deploy/1panel/UPGRADE.md)
