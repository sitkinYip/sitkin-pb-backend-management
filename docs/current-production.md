# 当前生产状态

2026-12-23 13:18:34 +08:00，独立纪念日后端 `milestones-20261223` 已定稿为 `recorded` revision 15。[纪念日](https://vae.sitkin.top/milestones)和[腕上星环](https://vae.sitkin.top/wearable)已发布，支持按玩家配置日期、公历与农历年度倒数、图标和配色。无额外全局开关。 [生产发布记录](milestones-deployment-20261223.md)

| 组件 | 当前状态 |
| --- | --- |
| 后端 | `questions-pocketbase:0.40.1-milestones-20261223-amd64`，配置摘要 `sha256:346df40729d2c4c825e3b392453abad8bb97b0bd0c8cf5956d96d365e4274362` |
| 数据库 | 34 条账本，26 条项目迁移，56 个集合，62 张表。原有迁移记录完整，定稿时新增的两张私有表为空 |
| 运行 | 同一容器连续 3 次健康成功，零重启。健康 200，26 项匿名访问 401。根清单与回执一致，专用连接已关闭 |
| 管理后台 | `c6eb80a` 已发布，10 个静态文件与本地构建一致。[配置和兼容性](milestones.md) |
| 客户端 | 鸿蒙源码 `8f01c44` 已推送。手机和手表安装包未随本次发布。玩家 Web 与运营邀请页保持不变 |
| 运营边界 | 未登录生产账号、配置日期或发送通知。手机自建条目不入库。华为审批和真表联调待完成 |

## 2026-12-22 17:41 腕上星环历史快照

2026-12-22 17:41:01 +08:00，腕上星环后端 `wearable-20261222` 定稿为 `recorded` revision 15。后端核验后已发布[管理入口](https://vae.sitkin.top/wearable)。服务端档案默认启用，读取不建行。未创建活动或改写玩家档案。 [生产发布记录](wearable-deployment-20261222.md)

| 组件 | 当前状态 |
| --- | --- |
| 后端 | `questions-pocketbase:0.40.1-wearable-20261222-amd64`，镜像配置摘要 `sha256:538c61e79a1d92b20c61b32ec4b0af0dd1b39ba6177abf5f79eb822be7dd1037` |
| 数据库 | 32 条账本，24 条项目迁移，54 个集合，60 张表。新增档案和觉醒活动两张私有表，定稿时均为空。原有迁移记录完整 |
| 运行 | 3 次连续健康探测通过，零重启。公网健康 200，23 项匿名鉴权 401。根清单和回执一致，无未决操作。已关闭专用连接 |
| 管理后台 | `fb81f72` 已发布，线上 10 个静态文件与本地构建一致。[档案配置与活动管理](wearable.md)已用隔离账号回归 |
| 功能和玩家端 | 服务端默认启用，审批通过后无需另行切换。用户需在手机主动开启并授权。华为审批、正式客户端分发及真表联调待完成，现有 Web 和运营邀请页沿用上次版本 |
| 运营边界 | 未登录生产账号、创建档案或活动、发送通知或核验生产业务写入。邀请状态保持不变 |

## 2026-12-22 14:31 邀请链接二次配置历史快照

2026-12-22 14:31:14 +08:00，`invitation-configuration-20261222` 已定稿为 `recorded` revision 15。直达应用和定制邀请网页共用短码，可按字段选来源并编辑原码。保留原有 1 条停用邀请，未发卡、启用邀请或发送通知。 [生产发布记录](invitation-configuration-deployment-20261222.md)

| 组件 | 当前状态 |
| --- | --- |
| 后端 | `questions-pocketbase:0.40.1-invitation-configuration-20261222-amd64`，镜像配置摘要 `sha256:f1529da02c1707e800c550a2b080b3501ed4b2689cfd199234cf4a7b089d7358` |
| 数据库 | 31 条账本，23 条项目迁移，52 个集合，58 张表。邀请原始字段和状态保留，关联异常 0，退役码表为空 |
| 运行 | 3 次连续健康探测通过、零重启。HTTPS 健康 200，20 项匿名认证边界 401。根清单和回执匹配，无活动标记，专用连接已关闭 |
| 管理后台 | 邀请链接管理、原码编辑及两入口导出已部署。未执行生产写入验收 |
| 运营邀请页 | `4b8c3a0` 已上传。两个域名的 HTTPS 资源均匹配。工作流对明文 HTTP 的 .cn 403 响应头检查失败，本机 curl 复核两个域名均通过，差异尚未消除 |
| 玩家端 | 鸿蒙 `fe3b06f` 已推送，签名预览包完成隔离联调。玩家 Web `4bf0247` 仅同步契约，[推送后自动执行检查](https://github.com/sitkinYip/questions-web/actions/runs/50988883893)和预览部署。正式 Web 和鸿蒙安装包均未随本次服务端发布 |
| 运营边界 | 原邀请保留停用状态。正式制卡前核对接收端支持情况。旧含密短码可能需要手动输入密码。未修改生产账号或发送通知 |

## 2026-12-22 12:34 NFC 邀请与首页信投放历史快照

2026-12-22 12:34:12 +08:00，`nfc-home-letter-delivery-20261222-r2` 已定稿，状态为 `recorded` revision 15。首页信投放与独立音频、邀请关联和通知类型三项迁移已完成。原有信件保持大厅自动展示，未新建投放、绑定邀请或发送真实通知。 [生产发布记录](nfc-home-letter-delivery-deployment-20261222.md)

| 组件 | 当前状态 |
| --- | --- |
| 后端 | `questions-pocketbase:0.40.1-nfc-home-letter-delivery-20261222-r2-amd64`，镜像配置摘要 `sha256:caeae6fac7b4083a1da337707f9c6895f2950a12492a9cbd83acc604a4194be0` |
| 数据库 | 30 条迁移账本（含 22 条项目迁移），52 个集合，57 张表。原有行、索引定义和历史账本经停服校验保持不变 |
| 运行 | 同一容器连续 3 次健康检查成功、零重启。定稿后外部 HTTPS 健康 200，19 项匿名认证边界均为 401 |
| 管理后台 | 静态版已部署。投放、音频、邀请关联和首页信通知接口已具备，未做生产写入或推送验收 |
| 玩家端 | Web `3dba9b5` 仅发布预览，鸿蒙 `ed5830c` 已推送，正式客户端未随服务端发布 |
| 运营邀请页 | `0baeb71` 已上传。两个 HTTPS 入口通过工作流检查，明文 HTTP 的 .cn 邀请入口拒绝访问时仍缺少 Referrer-Policy，暂未通过完整部署验收 |
| 故障处置 | [首版故障](nfc-home-letter-backup-incident-20261222.md)的活动标记已归档，旧版保持闭锁。R2 使用新的备份和独立演练，定稿后无未决操作或活动标记 |

## 2026-12-15 沉浸式首页信与玩家登录有效期历史快照

2026-12-15 16:30:53 +08:00，`immersive-home-letters-20261215` 已定稿为 `recorded` revision 15。新签发玩家令牌有效期为 30 天，管理员仍为 24 小时。沉浸式首页信和信笺封面扩展已部署，本次未投放新内容。 [生产发布记录](immersive-home-letters-deployment-20261215.md)

| 组件 | 当前状态 |
| --- | --- |
| PocketBase | `questions-pocketbase:0.40.1-immersive-home-letters-20261215-amd64`，镜像配置摘要为 `sha256:adda2f602d956b6958f7382b8a744a8dd08a29f20ff16eb2355f31a59bb350ba` |
| 数据库 | `1797292800_immersive_home_letters.js`、`1797292900_player_auth_token_30d.js` 各入账一次。共 27 条迁移、52 个集合、57 张表 |
| 运行状态 | 容器零重启、连续 3 条健康检查通过。独立 HTTPS 健康 200，17 项未认证接口 401。保留原回环端口、正式 Push 配置及只读挂载 |
| 生效范围 | 既有令牌不延期。旧端维持首页信三种模板，沉浸式模板仅发给声明支持的客户端。定稿时无沉浸或隐藏标题记录 |
| 其他发布 | 本次未提交或推送。管理端静态发布由用户后续推送触发，玩家 Web 与鸿蒙独立发布。新信笺样式待目标客户端支持后投放 |

## 2026-12-14 归档日期展示历史快照

2026-12-14 17:40:13 +08:00，归档日期展示后端 `archive-dates-20261214` 已定稿，状态为 `recorded` revision 15。原始解锁和核销时间、排序及权限不变。定稿时新增的私有日期表为空。 17:40:20 的独立只读探测通过，发布状态无阻塞、活动标记或未决操作。[来信与收藏日期展示发布记录](archive-dates-deployment-20261214.md)

| 组件 | 当前状态 |
| --- | --- |
| PocketBase | `questions-pocketbase:0.40.1-archive-dates-20261214-amd64`，镜像配置摘要为 `sha256:2174ff690a3b0ca827e86bcb8fb8646e78c403ff20a38fb713630af430e97541` |
| 数据库 | `1797206400_archive_dates.js` 入账一次，25 条迁移、52 个集合、57 张表。定稿时 `game_archive_dates` 为 0 行 |
| 运行状态 | 目标容器零重启，连续 3 次健康检查成功。HTTPS 健康 200，17 项匿名接口均返回 401。沿用正式 Push 配置与专用只读挂载 |
| 客户端 | 管理端随本次 main 推送自动发布。玩家 Web 仅自动发布预览，正式站及鸿蒙发包独立进行。旧客户端按真实时间显示 |
| 激活范围 | 日期按单次发奖、玩家任务、场次默认、真实时间的顺序生效。没有改动已有玩家记录或代为配置日期 |

## 2026-12-09 14:18 首页信与星海信笺新样式历史快照

2026-12-09 14:18:05 +08:00，首页信与星海信笺新样式后端 `home-letters-20261209` 进入 `recorded` revision 15。14:18:47–14:19:16 的独立只读复核通过，根发布材料校验一致，无未决发布操作或阻塞。 [首页信与星海信笺新样式发布记录](home-letters-deployment-20261209.md)

| 组件 | 当前状态 |
| --- | --- |
| PocketBase | `questions-pocketbase:0.40.1-home-letters-20261209-amd64`（config digest `sha256:06b85f79a0a36156bc2d4619baaed84278eb26c67398dd079d033be7d6b44a80`），新增独立首页信聚合下发/幂等回执/管理 CRUD 接口，并扩展星海信笺三款新样式（`aurora`/`editorial`/`celestial`）与 `coverImageUrl` |
| 数据库 | `1796600000_home_letters.js` 入账一次。24 条迁移账本、51 个集合、56 张表；定稿验收时私有 `game_home_letters`、`game_home_letter_views` 均为 0 行（休眠态） |
| 运行状态 | 同一目标容器健康且零重启，连续健康探针均退出 0。HTTPS 健康 200，13 项匿名 GET 边界（含新增 `/admin/home-letters`）及 `/home-letters/{id}/ack`、`/minigame/start` 匿名 POST 均为 401，不存在邀请短码为 404 + `Cache-Control: no-store` |
| 正式 Push | 沿用 `harmony-push-production-v3` 及专用只读密钥挂载 |
| 管理端与玩家端 | 管理端 `https://vae.sitkin.top/` 已随 `f5c283d` 完成静态发布并逐字节核对 JS/CSS 产物，包含「首页信」管理页、Alist Lottie 上传预览与星海信笺新样式配置。玩家端 Web 预览版（`questions-next`）与正式玩家端按各自 CI/发布流程独立验收 |
| 首页信与新样式激活 | 后端与管理端已就绪，两张首页信私有表保持 0 行休眠；正式首页信投放与新三款信笺内容录入待客户端发布就绪后按需激活 |

## 2026-12-07 18:44 H5 小游戏库控制面历史快照

2026-12-07 18:44:55 +08:00，H5 小游戏库控制面后端 `minigame-library-20261207` 进入 `recorded` revision 15。18:45:24–18:46:39 的独立只读复核通过，根发布材料校验一致，无未决发布操作或阻塞。 [H5 小游戏库发布记录](minigame-library-deployment-20261207.md)

| 组件 | 当前状态 |
| --- | --- |
| PocketBase | `questions-pocketbase:0.40.1-minigame-library-20261207-amd64`（config digest `sha256:e22719d5fbf80bd93cfd330f21b0a78563d6aece6c98c57a5e8b8576a2ad5e32`），新增小游戏库控制面（`capabilities.minigameLibrary` 与 `/api/questions/v1/admin/minigames` 系列接口），兼容既有题型与小游戏题目 |
| 数据库 | `1796500000_minigame_library.js` 入账一次。23 条迁移账本、49 个集合、54 张表；定稿验收时私有 `game_minigames`、`game_minigame_releases` 均为 0 行（历史 OSS 版本由独立 `sync-catalog` 步骤回扫登记） |
| 运行状态 | 同一目标容器健康且零重启，连续健康探针均退出 0。HTTPS 健康 200，12 项匿名 GET 边界（含新增 `/admin/minigames`）与 `/minigame/start` 匿名 POST 均为 401，不存在邀请短码为 404 + `Cache-Control: no-store` |
| 正式 Push | 沿用 `harmony-push-production-v3` 及专用只读密钥挂载 |
| 管理端与玩家端 | 管理端 `https://vae.sitkin.top/` 已随 `785a09f` 完成静态发布并逐字节核对 JS/CSS 产物，包含「小游戏库」页、题库两级选择器与沙箱 JSAPI v1。玩家端预览 `https://sitkin.top/questions-next/` 已自动发布 `948f08d`（`v1.75.1`）；正式玩家端按需手动发布 |
| 小游戏功能激活 | 后端与管理端小游戏库台账已就绪；正式场次开放小游戏题型仍由运营按需创建与下发 |

## 2026-12-07 10:47 H5 小游戏后端历史快照

2026-12-07 10:47:21 +08:00，H5 互动小游戏后端 `minigame-questions-r2-20261207` 进入 `recorded` revision 15。10:47:48–10:48:23 的只读复核通过，根发布材料校验一致，无未决发布操作或阻塞。 [H5 小游戏后端发布记录](minigame-questions-deployment-20261207.md)

| 组件 | 当前状态 |
| --- | --- |
| PocketBase | `questions-pocketbase:0.40.1-minigame-questions-r2-20261207-amd64`（config digest `sha256:dcf3bafa93672791030a5a66d89b9d4a15a095683831c262a22cc70d33d4683b`），新增 H5 小游戏题型配置、开局签票与判题接口，兼容既有普通题 |
| 数据库 | `1796380000_minigame_questions.js` 入账一次。22 条迁移账本、47 个集合、52 张表；私有 `game_question_minigames`、`game_minigame_attempts`、`kind='minigame'` 题目与非空 `meta` 提交均为 0 行 |
| 运行状态 | 同一目标容器健康且零重启，连续健康探针均退出 0。HTTPS 健康 200，11 项既有匿名边界与新 `/minigame/start` 匿名 POST 均为 401，不存在邀请短码为 404 + `Cache-Control: no-store` |
| 正式 Push | 沿用 `harmony-push-production-v3` 及专用只读密钥挂载 |
| 管理端与玩家端 | 本次生产闸门仅发布 PocketBase 后端（保持休眠）。管理端、Web 玩家端（`questions-web`）及鸿蒙原生端（`starward_hm`）按各自发布/审核流程独立验收 |
| 小游戏功能激活 | 当前处于完全休眠态；待鸿蒙原生真机隔离预览验证并过审后，再经独立业务写入授权创建并向正式场次开放小游戏题型 |

## 2026-12-03 短链邀请函历史快照

2026-12-03 17:52:18 +08:00，短链邀请函后端 `game-invitations-20261203` 进入 `recorded` revision 15。17:53:03 的只读复核通过，根发布材料校验一致，无未决发布操作。 [短链邀请函发布记录](game-invitations-deployment-20261203.md)

| 组件 | 当前状态 |
| --- | --- |
| PocketBase | `questions-pocketbase:0.40.1-game-invitations-20261203-amd64`，提供邀请函公开只读解析和受保护的管理接口 |
| 数据库 | `1796290000_game_invitations.js` 入账一次。21 条迁移账本、45 个集合、50 张表，私有 `game_invitations` 为 0 行 |
| 运行状态 | 同一目标容器健康且零重启，三次不同的连续健康探针成功。HTTPS 健康 200，11 项匿名认证边界均为 401，不存在的邀请短码为 404 并返回 `Cache-Control: no-store` |
| 正式 Push | 沿用 `harmony-push-production-v3` 及专用只读密钥挂载 |
| 管理端与玩家端 | 本次生产闸门发布 PocketBase。收尾推送会触发管理端静态发布，线上静态资源以该工作流的验收结果为准。邀请网页和玩家端由各自项目发布 |
| 短链激活 | 等待 `starward_operations` 验证网页短码解析与应用交接，再批准首条正式邀请函的创建和发放 |

## 2026-12-03 后台账号历史快照

2026-12-03 北京时间 12:58:46，后台管理员账号版本进入 `recorded` revision 15。独立复核确认生产健康、正式镜像和根发布材料均匹配。 [账号管理发布与授权记录](admin-accounts-deployment-20261203.md)

| 组件 | 当时状态 |
| --- | --- |
| PocketBase | `questions-pocketbase:0.40.1-admin-accounts-20261203-amd64`，提供管理员资料、改密、账号创建和角色分配接口 |
| 数据库 | 已核验 20 条迁移账本、44 个集合、49 张表。新增 `game_admin_access` 私有授权集合 |
| 管理端 | 正式静态资源与提交 `b164b2c` 的 JS 和 CSS 校验值匹配，两个新页面的未登录访问均回到后台登录页 |
| 业务超级管理员 | 12:59:18 授权已启用的 `sitkin_admin`。按原记录 ID 回读角色为 `superadmin`，权限版本为 1 |
| 运行状态 | 容器健康、零重启，10 项匿名认证探针通过。沿用原 Push 配置 |

## 2026-12-02 来信归档历史快照

最后同步为 2026-12-02 15:14:19 +08:00。来信归档后端已进入 `recorded` revision 14，最终只读复核通过。 [发布记录](mailbox-archive-deployment-20261202.md) · [进度 Push 独立启用记录](harmony-progress-push-activation-20261126.md)

| 组件 | 当前状态 |
| --- | --- |
| PocketBase | `questions-pocketbase:0.40.1-mailbox-archive-20261202-amd64` 已上线，提供星海信笺和场次线索的私有分页归档及组合线索详情 |
| 数据库 | 本轮无迁移。19 条迁移账本、43 个集合和 48 张表通过核验 |
| 运行健康 | 同一目标容器健康且零重启。HTTPS 健康 200，九条匿名认证探针 401 |
| 正式 Push | 保留 `harmony-push-production-v3`，旅途和进度 Push 服务端开关已启用。华为跨玩家答题通知场景的权益范围及实际送达另行验证 |
| 客户端和管理端 | 本轮只发布后端。鸿蒙、Web 和运营台各自记录发布状态 |

生产镜像 config digest 为 `sha256:7700e00e73011e93b16c18518e67847b923dca26033d2f4331c88e6b7fea882d`，Compose SHA256 为 `44c536dcaf0cc54e5a009e3e8d8c4650c60482f8316e6e0b0730ae978a4a97ae`，根 release.json SHA256 为 `35004eb2f9d476bbffdfc56ac9fb3c3ea9915c278d553a0727b24bdb2fe98153`，根校验清单 SHA256 为 `a16df4f8b19af0d397f6da63615e77f55a52940186a1a6955e0e0098c15c5fc3`。

## 2026-11-20 推送标题发布历史快照

这一节记录当时的版本与验收。

最后同步：2026-11-20，标题后端于16:49:22 +08:00 完成 `recorded` revision 14；无未决操作、阻塞或 active marker。随后只向用户本人发送一条定向旅途通知，首次 `accepted / 80000000`，用户明确确认“已收到，标题正确”。本轮仅发布后端，原生、Web和运营台保持原版本。详见 [本次标题发布记录](harmony-push-titles-deployment-20261120.md)。此前16点分类独立激活与11月19日版本发布保留在各自日期记录中，见 [分类激活](harmony-push-subscription-activation-20261120.md) 和 [定向旅途原发布](harmony-push-personal-journey-deployment-20261119.md)。

| 组件或闸门 | 当前状态 | 已知边界 |
| --- | --- | --- |
| PocketBase hooks / API | `questions-pocketbase:0.40.1-push-titles-20261120-amd64` 已上线 | 通知使用现有来信标题，场次下发使用所属场次标题；正文、分类、点击数据、TTL和接收门禁保持 |
| 数据库与迁移 | 本轮无迁移；41集合、46表、18条账本保持 | context的session/account结构沿用11月19日版本；不新增字段或持久化标题副本 |
| 运行健康与认证边界 | healthy、零重启、三条不同连续健康成功；HTTPS 200、四个未认证接口均 401 | 健康及认证边界与后续单人通知验收分别记录 |
| Push 运行配置 | `ENABLED=1`、`TEST_MODE=0`、`SUBSCRIPTION_APPROVED=1`；数据可写与专用密钥只读两挂载 | 本次仅换镜像，保留此前分类激活、接收范围、账号同意及凭据；未扩大同意或补发历史事件 |
| SUBSCRIPTION业务标题验证 | 本人一条定向旅途消息首次 `accepted / 80000000`，用户确认收到且标题正确 | 场次标题只在隔离真实PB验证，未生产下发；点击回源未验，单条结果不保证每日频次或所有设备 |
| 管理端“定向旅途消息（无需关联场次）” | 已静态发布并核对线上产物 | [Deploy 44490560634](https://github.com/sitkinYip/sitkin-pb-backend-management/actions/runs/44490560634) 与 [backend CI 44490560636](https://github.com/sitkinYip/sitkin-pb-backend-management/actions/runs/44490560636) 成功；JS/CSS 完整 SHA256 匹配最终 production 构建，此项不是生产表单交互或分类投递验收 |

当前实际 image/config digest 为 `sha256:6103a1c579a24642c9c31486a7203e4a15a0829c5613661e790a4dba96114930`；Compose SHA256 为 `d9a5f824bf7bcad1dbf84c30c19cf63cccfdc37f124b7ee5af99a5607d26734d`，仓库模板只替换镜像指针并匹配实际字节。根 `release.json` SHA256 为 `277c34495881756a3b91cfb966b02c590389421d537e0afeab857aadbce4f212`，根清单为 `f2222ca5e1f71b874d074d4f02d62847bcad1e2f932b0a32d08cd92575c75814`；旧根材料已归档，日期审计不回写。

本轮使用无迁移的 `additive-empty-collections-v1` 验证和逐阶段TTY闸门，`harmony-push-production-v2` 明确保留既有 `APPROVED=1`；历史v1仍固定0。`executorMayActivate=false` 不变，隔离恢复和stage不挂正式密钥、不启用发送。实际source Compose与旧根清单的差异通过独立固定锚核对，未忽略checksum。完整测试154/154、目标Push集21/21和发布工具58/58通过，均无跳过；场景重叠不相加。下次发布必须重新盘点并冻结新计划。

## 15 点独立 Push 运行配置历史快照

以下原文保留 15 点独立启用和定向 MARKETING 公告验证的当时事实；其中“当前镜像”和“旧 runner”等措辞只描述当时版本，不代表上面的最新部署状态。

最后同步：2026-11-19 15:32:21 +08:00。生产 Push 独立运行配置已完成关闭阶段和启用阶段，记录为 `enabled-verified`（15:12:56）；沿用原账号级镜像、数据库与迁移账本，只增加五项环境变量和一个只读凭据挂载。当前发送总开关已开，正式模式已设，订阅分类权益开关仍关闭。正式定向公告已获华为成功码，用户确认邀请测试手机收到。详情见 [独立运行配置记录](harmony-push-production-activation-20261119.md)。

| 组件或闸门 | 当前状态 | 已知边界 |
| --- | --- | --- |
| 镜像、数据库和迁移 | 沿用 13 点已发布版本 | 同 image/config ID；本轮没有新镜像或迁移，旧发布审计和校验清单保持原样 |
| Push 运行配置 | `ENABLED=1`、`TEST_MODE=0`，现有服务账号只读挂载 | 关闭阶段 15:10:30、启用阶段 15:12:56 均验证相同新容器身份、零重启与三次不同健康检查；HTTPS 200、三个未认证探针 401 |
| 运营接收范围 | 保留用户保存的 `all`、revision 2 | 原两项保留玩家 ID 不变；本轮不改成单人白名单、不更新策略 revision |
| 生产设备注册 | 当前用户已建立一条有效绑定 | 解绑票据有效，手机设置中先前的同步错误消失；不记录 token、票据或设备标识 |
| SUBSCRIPTION 权益 | 华为仍审核中，`STARWARD_PUSH_SUBSCRIPTION_APPROVED=0` | 新场次、剧情来信和关卡动态停发，不降级消耗 MARKETING；邀请测试审核通过不等于分类权益可用 |
| 定向公告真实发送 | 15:27:20 仅向当前用户提交一条 MARKETING 合成公告，正式模式；首次尝试 accepted / `80000000` | 用户确认另一台邀请测试手机收到；USB 手机最终在登录页、未见该卡，不能混用两台证据。邀请包点击回源仍待验；不是 SUBSCRIPTION 已通 |

当前生产 Compose SHA256 为 `3ef3d9ca68ded2b6356d8b96273686f3c377fbfd44255fdd812defde45dd8341`；原镜像实际 image/config ID 仍为 `sha256:2304010161587e4409b4073befce684cfb6b48e52c6ac711107aead2c043a43a`。独立配置记录位于 `/opt/1panel/config-records/questions-game-v1/push-production-activation-20261119/activation-state.json`，不是对旧 release state 的覆盖。旧 runner 只支持单数据挂载；后续发布必须显式支持当前只读 secret 挂载并重新盘点基线，不能用改写旧审计消除差异。

## 13 点发布与静态部署历史快照

以下保留 13:21—13:31 的当时事实，其中“发送关闭、尚未配置凭据、仅数据挂载”等描述已由上面的独立配置变更更新，不代表当前状态。

最后同步：2026-11-19 13:31:06 +08:00。后端依据 [账号级旅途订阅发布记录](harmony-push-account-subscription-deployment-20261119.md)，状态 `recorded`、revision 15，无未决操作或阻塞；下方容器基线保留 13:23:51 的只读验收快照，13:31:06 再查仍为 recorded、healthy 与零重启。本次匹配账号级范围的管理端说明已随 `8902dfe8e973659b38a559b45d6ae71674106756` 静态部署，并以线上 JavaScript / CSS 的完整 SHA256 核验。日期记录保存当时事实，下次操作仍须只读复核现场。

### 13 点发布组件快照

| 组件或闸门 | 状态 | 说明 |
| --- | --- | --- |
| PocketBase 数据库迁移 | 已部署 | `1795075260_push_journey_subscription.js` 恰好入账一次；本轮新增两个私有集合在迁移、切换、最终验收及随后只读核查均为空 |
| PocketBase hooks / API | 已部署 | `questions-pocketbase:0.40.1-push-account-subscription-20261119-amd64`；新账号级订阅 API 使用 `personal_journey_v1`，默认关闭、独立通知确认、可取消，不承接旧逐场同意 |
| 运营后台匹配账号级范围的说明 | 已静态发布并核验产物 | [Deploy to Server #73](https://github.com/sitkinYip/sitkin-pb-backend-management/actions/runs/44465491873) 成功；线上 JS 与本地已验构建字节一致，新范围与未批停发说明存在。未执行本轮生产表单写入或 Chrome UI 验收，管理端发布不会更新 PB |
| 原生邀请包的新账号订阅交互 | 本轮后端验收未覆盖 | 0.1.3（5）构建、签名、分发、直板机交互和真实收发在原生项目分别记录，不能用后端健康替代 |
| 正式 Push 总开关与发送凭据 | 总开关实际关闭；本轮未配置凭据 | 运行容器无 `STARWARD_PUSH_*` 环境变量，仅有数据目录挂载；本次迁移不激活发送 |
| `SUBSCRIPTION` 分类权益开关 | 实际关闭 | `STARWARD_PUSH_SUBSCRIPTION_APPROVED` 未设置；华为权益申请、配置启用和真实分类投递分别确认 |
| 生产订阅写入及真实通知验收 | 本轮未执行 | 两个新表保持为空，不把隔离替身发送器或未认证 401 当作生产业务通过 |
| 既有业务与旧订阅客户端 | 普通游戏 API 保留；旧订阅 API 明确不透明兼容 | 旧逐场订阅接口返回 `409 PUSH_SUBSCRIPTION_SCOPE_CHANGED`，需新版设置管理账号级范围；迁移只增加空表，历史结构、数据和账本按允许差异验证 |

本日较早的逐场订阅发布见 [历史记录](harmony-push-subscriptions-deployment-20261119.md)，其中旧分类和兼容结论只描述当时版本。2026-11-18 基础 Push 结构见 [基础发布记录](harmony-push-deployment-20261118.md)；专属头衔与扩展配置见 [2026-09-08 记录](extra-config-player-titles-deployment-20260908.md)。

### 13 点发布运行基线

- releaseId：`push-account-subscription-20261119`；`recorded` 于 2026-11-19 13:21:03 +08:00，revision 15；无 `inFlight`、active marker 或阻塞。
- 生产镜像：`questions-pocketbase:0.40.1-push-account-subscription-20261119-amd64`，实际 image/config ID `sha256:2304010161587e4409b4073befce684cfb6b48e52c6ac711107aead2c043a43a`。
- PocketBase 0.40.1 / Linux AMD64；`--automigrate=false`；唯一容器 `questions-game-v1`。
- Compose SHA256：`20e7a02a749a43af61344ef9f3b64f9e51be3e77daae0fd9f366f33a43f00ff9`。仓库模板 `backend/deploy/1panel/compose.production.yaml` 同步此镜像指针；线上只替换镜像，仍为单个 `/pb/pb_data` 挂载、回环 `127.0.0.1:8090`。
- 切换时取得三次健康成功证据；2026-11-19 13:23:51 +08:00 只读核查为 healthy、零重启，最近三次不同探测开始于 13:23:17、13:23:32、13:23:48，均退出 0。
- HTTPS 健康 200；未认证 `/api/questions/v1/admin/me`、`/api/questions/v1/assignments`、`/api/questions/v1/admin/push-settings`、`/api/questions/v1/me/push/journey-subscription` 均为 401。
- 迁移账本 SHA256：`292925750bca0895480457ab13947dddc9889b5a817e5d7f82ed17fd3392490c`。17 条账本记录、41 个集合、46 张表；本轮仅新增一个迁移和两个私有空表。
- 根 `release.json` SHA256：`7fdf89a2c37db7171acb7bf9e279171d9f5cbdea70bec54ef60c999a9b300fa2`；根校验清单 SHA256：`6cd8f9dc7ce4865fdb73cf09ab65fc7b994ba1138d25a942d2de7dbf2fabf9cb`。
- 最终报告 SHA256：`a09978ae6f1f450c3a64ae3b087198e152d8e5a4172f282d18a72e5687a2906e`。发布包及其 31 项源码清单为复现依据，不能只依赖冻结时尚未包含本轮工作区的 Git HEAD。

以上是本次发布及紧随其后的只读快照。生产恢复后不能用停服备份覆盖新业务数据。正式凭据、总开关或分类权益的后续启用属于独立运行配置变更，需新记录，不能复用本次包自动激活。当前个人旅途消息在分类权益未批准时停发，不回退 MARKETING；平台公告与推广继续归 MARKETING。新范围已在华为重新申请、尚在审核，审核中不等于权益可用或每日投递额度已保证。

### 原发布操作单

`backend/deploy/1panel/UPGRADE.md` 和包内 `README.md` 保留本轮冻结输入原文及其 pending 标记，便于逐字复核；实际完成状态以本次 `recorded` 证据和日期记录为准。该操作单不得再次执行。下次发布必须重新盘点、完整替换待执行操作单并冻结新计划；不得据模板或旧记录重建生产库。

### 13 点管理端部署边界

此前逐场版本的管理端已静态发布并经 Chrome 只读核验：总开关与订阅权益关闭，原白名单为 2 人，未提交配置或发送。该事实不代替本次账号级范围说明的部署核验。

本次匹配说明随 `8902dfe8e973659b38a559b45d6ae71674106756` 提交并发布。[Deploy to Server #73](https://github.com/sitkinYip/sitkin-pb-backend-management/actions/runs/44465491873) 完成 48/48 管理端测试、生成契约检查、未认证后端只读探针、构建及上传；[PocketBase backend CI #20](https://github.com/sitkinYip/sitkin-pb-backend-management/actions/runs/44465491909) 完成 134 项测试（133 通过、0 失败、1 个需显式环境开关的 OpenSSL 用例跳过）及镜像恢复演练。本地此前已显式开启该可选用例，134/134 通过。

13:30:33 直接 HTTPS 读取正式首页和公开静态文件：`index-BjXlDNvB.js` 的 SHA256 为 `c93872a55a19fcf397002bbe6fde7b7923b831813c3ab85046318f119849a6f1`，与已验本地构建完全一致，CSS 亦逐字节一致；账号级默认关闭和不降级消耗营销额度的说明均存在。此项是线上产物核验，不代替实际生产表单交互。没有登录、保存设置或触发通知，未执行本轮生产业务写入。

13:31:06 再次只读检查后端：`recorded` revision 15，无未决操作或阻塞，healthy、零重启且最近三次不同健康检查成功；两个新表仍为空，发送总开关、权益和凭据配置仍关闭。后台默认公告仍属 MARKETING，个人旅途只有新账号范围同意、独立通知确认和分类批准等条件同时成立后才有资格发送。静态部署不会迁移数据库或激活正式 Push。
