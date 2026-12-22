# 邀请链接二次配置增量升级操作单

<!-- release-status: completed -->
<!-- release-id: invitation-configuration-20261222 -->
<!-- source-image: questions-pocketbase:0.40.1-nfc-home-letter-delivery-20261222-r2-amd64 -->
<!-- target-image: questions-pocketbase:0.40.1-invitation-configuration-20261222-amd64 -->

**已完成，不可复用。** 2026-12-22 14:31:14 +08:00，`invitation-configuration-20261222` 已定稿为 `recorded` revision 15。直达应用和定制邀请网页共用短码，可按字段选来源并编辑原码。保留原有 1 条停用邀请，未发卡、启用邀请或发送通知。 原始待执行操作单保存在不可变发布包中。以下为历史执行范围，见[本次发布记录](../../../docs/invitation-configuration-deployment-20261222.md)。

## 源版本与目标

[上次部署](../../../docs/nfc-home-letter-delivery-deployment-20261222.md)和本次只读盘点的镜像、实际 Compose、根元数据和账本一致。PocketBase 0.40.1，Linux AMD64。运行配置保留回环 8090、禁用自动迁移、数据挂载、既有推送环境和专用只读密钥挂载。演练环境仅挂独立数据，禁用网络，不接入正式密钥。

| 盘点项 | 期望值 |
| --- | --- |
| 源镜像配置摘要 | `sha256:caeae6fac7b4083a1da337707f9c6895f2950a12492a9cbd83acc604a4194be0` |
| 实际及根清单中的 Compose SHA256 | `21e4c2d64a2918c64570efac8a6defb1dedc092adee5067009d04ec61f37704c` |
| 根 release.json SHA256 | `572895224763d2866ba72c95b1708922172d1459c956b30032a14cc311b89b3d` |
| 迁移账本 SHA256 | `c41472314f58afaadac50b8c34dc7013ebffe38c040edc536152ec8f1579684f` |
| 旧库 | 30 条迁移，其中项目迁移 22 条，末项 `1797380200_push_home_letter_kind.js`。52 个集合，57 张表。邀请 1 条，已停用，异常关联 0 条 |
| 新库 | 31 条迁移，其中项目迁移 23 条，52 个集合，58 张表。邀请数量及启停不变，退役码表为空 |
| 唯一新增迁移 | `1797380300_invitation_configuration.js`，SHA256 为 `1873894f4f075b87b21a20598d2174d5ddf500ccd06d2885a945b88a70e57d02` |

按同批冻结制品复核目标镜像配置摘要、计划、源码、执行器、Compose 候选和两层完整清单。正式切换只替换 Compose 镜像。盘点数值漂移时暂停核对。

## 允许差异

仅接受 `invitation-configuration-v1` 和同批 `allowed-delta.json`。逐项比较备份副本与正式库。

1. 私有集合 `game_invitations` 末尾依次追加 `name`、`fixedAccount`、`fieldSources`、`revision`、`loginRevision`。两个文本字段为空，两个版本均为 1。逐行按九字段映射核对来源，旧值为空时关闭，其他值由云端提供。旧码、关系、状态、文案、行时间、规则、索引和所有旧列类型化摘要保持不变。仅集合元数据更新时间可前进。
2. 新增 `game_retired_invitation_codes` 空表，无对外集合。新增 `invitation_player_change`、`invitation_unbind`、`invitation_retire` 三个触发器。精确核对 SQL 摘要，迁移不触发业务变更。
3. 仅允许邀请表和 `_collections` 的真实索引统计值刷新。统计键不得删除，副本与正式库统计键须一致。其他表、集合、结构、历史账本与停写期间的业务数据均受原校验保护。恢复流量后允许正常业务行变化，保持邀请未激活至定稿。

## 兼容与制卡

| 组合 | 边界 |
| --- | --- |
| 已有客户端配新后端 | 保留旧短码及原公开字段。旧应用不能解释混合来源和登录版本。新制卡及原卡改绑须等接收端支持 |
| 新鸿蒙或邀请网页配旧后端 | 旧响应缺少来源和版本，短码解析拒绝继续。纯参数仍可用。只读盘点无启用短码，维护期间不启用 |
| 旧管理端配新后端 | 短链写入缺少请求标识或版本，须刷新到新版管理端 |
| 新管理端配旧后端 | 旧服务不支持新详情和写入参数。切换前不操作短码 |
| 新管理端、新后端配旧应用 | 禁止提前启用新卡、换绑或下发。已写入卡的临时密码不能远程抹除，缺少有效登录绑定版本时由新应用要求手动输入 |

## 操作与故障处理

1. 只使用[人工闸门控制器](../../../docs/pocketbase-release-program.md)及已复核的 pending 计划盘点。使用同批 ready 制品复核 preflight、主机、空间、挂载、镜像、迁移文件、索引和邀请状态。
2. 单独确认 stage，上传并验证候选 Compose、镜像和隔离启动，复核 prepared。生产继续服务。
3. 单独确认维护窗口和 backup，仅停止目标服务，完整备份并独立解压，校验文件和数据库，在副本执行一次迁移并验证两次启动。确认 backup-verified，保持停止。
4. 单独确认 migrate，重验备份和源库，在正式库仅执行一次前向迁移，与演练逐项比较。确认 production-migrated，保持停止。
5. 单独确认 switch，核对停止态容器后启动。确认同一容器连续 3 条成功探针、零重启、HTTPS 健康 200、20 项匿名认证边界 401、结构及未激活状态，复核 verified。
6. 单独确认 finalize，核对 recorded、根清单及无活动标记或未决操作。复核运行情况和发布回执，更新生产记录并关闭专用连接。

每个阶段先查状态。断线或结果未知时只读查询 status。失败闭锁，保留备份和证据，不重试迁移、不降级、不用旧快照覆盖现库。仅在证明原库及运行配置均未变化并单独确认后才可恢复原服务。已迁移优先前向修复，已恢复真实流量后禁止覆盖新数据。业务写入及正式客户端发版分别批准。
