# 来信归档后端升级操作单

<!-- release-status: completed -->
<!-- release-id: mailbox-archive-20261202 -->
<!-- source-image: questions-pocketbase:0.40.1-progress-watches-20261126-amd64 -->
<!-- target-image: questions-pocketbase:0.40.1-mailbox-archive-20261202-amd64 -->

本轮于 2026-12-02 15:14:19 +08:00 进入 `recorded` revision 14。待执行原文、发布计划和允许差异随冻结包归档。下一次发布使用新的只读盘点和操作单。 [发布记录](../../../docs/mailbox-archive-deployment-20261202.md)

## 已执行范围

- 发布 PocketBase 0.40.1 Linux AMD64 镜像，提供星海信笺和场次线索私有归档。按 STAGE、BACKUP、NO_MIGRATION、SWITCH、FINALIZE 独立确认并执行。
- 停写备份及恢复演练通过。切换仅替换 Compose 镜像指针，保留既有 `harmony-push-production-v3`。最终复核十九条迁移账本、四十三个集合、四十八张表、同一容器零重启、HTTPS 200 和九条匿名认证探针 401。
- 最终报告、冻结制品及源镜像回退依据均保留。原镜像及实际源 Compose 的完整摘要见本次发布记录。需要回退时优先仅回退应用镜像，并保留当前业务数据和迁移账本。
