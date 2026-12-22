# NFC 邀请与首页信投放增量升级操作单

<!-- release-status: pending -->
<!-- release-id: nfc-home-letter-delivery-20261222 -->
<!-- source-image: questions-pocketbase:0.40.1-immersive-home-letters-20261215-amd64 -->
<!-- target-image: questions-pocketbase:0.40.1-nfc-home-letter-delivery-20261222-amd64 -->

**待执行。** 本单只适用于 `questions-game-v1` 和本批冻结制品。禁止用它确认其他版本、修改反向代理、创建内容、绑定生产邀请、向玩家发送通知或发布客户端。

## 盘点与目标

按[上次发布记录](../../../docs/immersive-home-letters-deployment-20261215.md)填写以下预期值。发布前必须用已提交的执行器进行只读盘点，并以冻结包重新预检。任何不一致均停止。

- 源镜像配置摘要 `sha256:adda2f602d956b6958f7382b8a744a8dd08a29f20ff16eb2355f31a59bb350ba`。实际 Compose 和根材料中记录的 Compose SHA256 均应为 `33dc0e06968621e41d9af260d0c96651d4c2d3291ad993640fb530d9ab0930c0`。
- 根 release.json SHA256 应为 `24e1fa7824e9bf01824002dc721100d0cba4770764af33b4eeb8696e3d32625f`。迁移账本 SHA256 应为 `95024fbc51c3c95827f7a349bcc29ad3f44050139bb045491e9a9c20607a62dd`，共 27 条，其中项目迁移 19 条，末项为 `1797292900_player_auth_token_30d.js`。
- 目标仍为 PocketBase 0.40.1、Linux AMD64。目标镜像配置摘要、源码与操作单逐文件摘要以本次不可变发布包为准。仅替换 Compose 中的镜像，保留同一数据目录、回环端口、禁用自动迁移设置、原有推送配置和只读密钥挂载。恢复演练不接入正式密钥。

## 允许差异

仅允许 `home-letter-delivery-v1` 与同批 `allowed-delta.json` 声明的三项前向迁移，按下列顺序各执行一次。预期账本 30 条，其中项目迁移 22 条，仍为 52 个集合和 57 张表。

1. `1797380000_home_letter_delivery_audio.js` 为原有信件追加投放和音频配置。原信仅在大厅自动展示，背景音地址为空且不循环。仅沉浸式视频沿用静音。
2. `1797380100_invitation_home_letter.js` 追加可选的单信关联，不级联删除。既有邀请关联为空，原场次不变。
3. `1797380200_push_home_letter_kind.js` 仅扩展通知类型并追加两个隐藏文案字段。历史任务保持原类型和状态，新增文案为空，投递唯一索引不变。

三个集合保持私有，逐表核对既有列、索引、规则、回执、账号、历史账本和行摘要。仅允许[专用校验器](../../../docs/pocketbase-release-program.md)声明的变化。定稿前禁止新投放配置、邀请关联和首页信推送任务。

## 兼容和投放

- 管理端静态站点可先部署。后台列表缺少 `supportsDelivery` 时隐藏新入口，旧版保存请求不带新字段。新服务继续兼容旧格式。
- 现有邀请仍可按场次进入。客户端上线前不启用全局信、直达信、独立背景音或定向通知。上线后另行核对客户端支持范围及订阅资格，由运营独立配置和投放。
- 本次验收只做健康、匿名认证边界、结构和脱敏摘要检查。玩家 Web 正式版、鸿蒙包和业务写入分别审批。

## 执行与故障处理

1. 用同批 ready 计划、runner、压缩包及外层校验清单通过只读预检。逐项核对镜像、主机、Compose、账本、挂载和磁盘余量。确认本次维护窗口及动作范围。
2. 单独确认 stage。核对上传、隔离启动与候选 Compose，确认 prepared。
3. 维护窗口内单独确认 backup，只停目标容器。验证停写、完整备份和独立恢复，在恢复副本运行三项迁移及两次重启。确认 backup-verified 后保持停写。
4. 另行确认 migrate，验证备份和源库未变，在正式库仅运行一次三项迁移。比对独立演练结果，确认 production-migrated。
5. 单独确认 switch。核验同一目标容器零重启、连续三条健康探针、HTTPS 200、19 项匿名接口 401、账本、集合和未激活状态，确认 verified。
6. 单独确认 finalize。复核 recorded、根材料、无活动标记和未决任务。独立复验后同步生产记录，关闭专用连接。

每次只推进一步，按 [发布流程](../../../docs/pocketbase-release-program.md) 复核 status 再决定下一步。断线或结果不明时仅查询 status。闭锁后保留现场，禁止重试迁移、执行降级、覆盖现库或自行恢复流量。恢复流量后如有故障，优先前向修复。回退镜像必须另行审批并保留新结构和账本。
