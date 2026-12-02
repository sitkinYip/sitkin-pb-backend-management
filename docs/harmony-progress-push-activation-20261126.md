# 进度 Push 独立运行配置启用

2026-11-26 19:26:54 +08:00，场次进度 Push 生产配置进入 `enabled-verified`。按用户指示先启用运行开关，华为现有权益的具体场景范围另行核对。服务端先前发布见 [发布记录](progress-watches-deployment-20261126.md)。

| 项目 | 实际结果 |
| --- | --- |
| 镜像 | 沿用 `questions-pocketbase:0.40.1-progress-watches-20261126-amd64`，实际 config digest `sha256:4dc4f2d99e0bb2f7f695561fc5e11e5b45a2326152d932715a3e0b878af021a4` |
| 唯一有效差异 | 新增环境变量 `STARWARD_PUSH_PROGRESS_APPROVED=1` |
| Compose SHA256 | 启用前 `8b46dcd1b88f150710590889f209485bd2ae02a537dd9fb01538cf49887d4496`，启用后 `9e1f7043841c1862d0045b91e3ad9fb2759ba5b4d38b4dcd221966c6afcd27ad` |
| 服务 | 同一新容器零重启，三次连续健康检查成功，HTTPS health 200，七条未认证接口返回 401 |
| 数据与旧审计 | 迁移账本、SQLite schema、接收范围和历史根发布材料摘要一致。启用前无正在接收进度消息的订阅或待发进度任务 |
| 执行器 SHA256 | `df962d614e180cc453b7b5c089ad3dbb725727ec6772f595690eb4d2aac48a6e` |

配置记录保存在服务器 `/opt/1panel/config-records/questions-game-v1/progress-push-activation-20261126/`。独立执行器重建停止态容器，验证镜像、唯一新增变量和原挂载后启动。旅途通知配置和专用只读密钥挂载均通过核验。此轮为运行配置操作，正式用户授权、答题、华为送达和点击回源未执行。

历史发布根文件保留启用前 Compose 锚点，独立记录保存启用后的实况。以后重新发 PocketBase 镜像时，发布计划需要明确支持现有的六项 Push 环境变量，分别核对当前 Compose 和原根清单中的 Compose SHA256。

同日查阅华为开发者中心「赴星之约」推送配置。已通过的 `SUBSCRIPTION` 申请明确限于分配给本人账号的新场次、剧情来信和关卡动态。另一玩家的答题结果未列入获批场景。新增类型页面隐藏已申请的分类，历史已通过记录仅提供查看。本次未提交新申请，待华为确认扩充场景的途径。 [华为场景化消息权益说明](https://developer.huawei.com/consumer/cn/doc/HarmonyOS-Guides/push-apply-right/)
