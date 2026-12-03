# 后台管理员账号升级操作单

<!-- release-status: completed -->
<!-- release-id: admin-accounts-20261203 -->
<!-- source-image: questions-pocketbase:0.40.1-mailbox-archive-20261202-amd64 -->
<!-- target-image: questions-pocketbase:0.40.1-admin-accounts-20261203-amd64 -->

2026-12-03 北京时间 12:58:46 已进入 `recorded` revision 15。冻结的待执行版本随本批制品归档。 [生产发布记录](../../../docs/admin-accounts-deployment-20261203.md)

使用本批次冻结的计划、允许差异、制品和执行器。源镜像、正式 Compose、根发布材料和账本摘要须与只读盘点一致。保留现有的 Push 运行配置、密钥挂载和回环端口。

1. 预检和 STAGE 核对目标架构、可用空间、归档校验和镜像内代码。迁移文件为 `1796256000_admin_access.js`。
2. BACKUP 停止目标服务，备份完整数据、Compose 和发布材料。在独立恢复副本演练迁移和两次启动，核对原有集合和业务数据。
3. MIGRATE 仅执行本次已审查迁移。允许新增一个空的私有集合 `game_admin_access`、其表、主键索引及两个唯一索引。原有管理员账号、权限及凭据在迁移阶段不得变化。
4. SWITCH 更换镜像，复核同一容器、零重启、连续健康探测、HTTPS 健康和匿名认证边界。FINALIZE 复验后写入发布记录。
5. 完成后部署管理端静态资源。用受保护的维护身份，通过 `activate-admin-owner.mjs` 核对并授权已启用的 `sitkin_admin`。按 ID 核验最终角色。账号密码和会话不写入发布日志。

每一步核对上一步状态。失败或结果未知按发布程序保持闭锁，保留证据。激活前如需回退，单独确认回退源镜像，保留加性结构和新数据。启用审计员后须优先前向修复，回退前必须处理旧版本无法识别受限角色的问题。
