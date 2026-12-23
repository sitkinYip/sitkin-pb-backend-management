# Sitkin 后台管理系统

基于 React、Refine、Ant Design 和 PocketBase 的游戏运营后台。本仓库同时维护管理前端、PocketBase hooks、数据库增量迁移、共享协议、后端测试和 1Panel 发布材料；不是单纯的静态管理页面项目。

- 管理后台：https://vae.sitkin.top/
- 接口：https://api.sitkin.top
- 玩家端：https://sitkin.top/questions/

## 本地开发

只需 **Node.js 24、pnpm 10.28.2**。不需要 Docker、本地数据库、SSH 隧道，也不需要同时克隆玩家端。

```bash
pnpm install --frozen-lockfile
pnpm dev
```

打开 `http://localhost:5173`。与玩家端同时开发时可使用 `pnpm dev --port 5174`，然后访问 `http://localhost:5174`。

默认直接连接线上接口，无须创建环境文件。要切换接口时，复制 `.env.example` 为 `.env.local`，修改 `VITE_POCKET_BASE_HOST`（根地址，不含 `/api`）。前端变量会进入浏览器，不能放超级管理员密码或其他密钥。

**本地操作同样会修改线上真实数据**。请使用专门的测试玩家和场次验证，不要把线上数据库作为集成测试库。旧媒体若有防盗链限制，可沿用 `local.sitkin.top` 并在本机 hosts 添加 `127.0.0.1 local.sitkin.top`；不需要 Docker。

后台使用 `game_admins` 中的账号登录，不是 PocketBase 超级管理员邮箱。默认首页为玩家管理；注册入口不开放。

在「我的账号」可修改显示名称和密码。业务超级管理员在「后台账号」创建登录账号并分配运营管理员或审计员角色。审计员登录后进入操作记录。角色范围、部署兼容性和首次授权见[后台账号与权限](docs/admin-accounts.md)。

「资源管理」使用独立的 AList 账号。顶栏会核实会话，登录过期可就地重连，连接异常时可重试。编辑媒体时可以粘贴链接、从资源库选用已有文件或上传。可以直接上传带中文、空格或特殊符号的文件，上传结果显示原名和自动生成的唯一存储名。较大的文件会显示 AList 处理状态，确认完成后回填链接。

## 常用命令

```bash
pnpm test:admin                    # 登录、退出和路由的单元测试，无需数据库
pnpm check:contracts --admin-only  # 仅检查当前仓库的协议副本
pnpm build                        # 生成 dist/，无需 Docker
```

修改共享协议后，将两个仓库放在同级目录，执行 `node backend/scripts/sync-contracts.mjs` 同步两份代码，再运行 `pnpm check:contracts` 检查两端。普通页面开发、构建和发布不需要相邻仓库。

## GitHub Actions 发布

沿用原流程：**push 到 `main` 自动构建并部署管理端**，也支持手动触发 `Deploy to Server`。

使用已有 Secrets：`HOST`、`USERNAME`、`SSH_KEY`、`SERVER_PATH`。API 默认使用线上地址；`QUESTIONS_POCKETBASE_URL` 只作为可选覆盖，不再要求 `QUESTIONS_BACKEND_V1_READY` 迁移开关。

发布前执行管理端单元测试、协议检查、只读 API 探测和构建，然后上传 `dist/`。不会创建 Docker 容器、导入数据或更新 PocketBase。源码需要提交并 push，Actions 才会部署这些修改；此前的本地打包上线不会替你提交 Git。

另有只允许手动触发的 `Build reviewed PocketBase release package`，供办公电脑无法运行 Docker 时，在选定 Git revision 构建、测试并下载冻结后端制品。它只有仓库只读权限，不含生产凭据，也不会连接或部署服务器；出包后的人工闸门流程见 [PocketBase 人工闸门发布程序](docs/pocketbase-release-program.md)。两个 Action 的职责不能互换。

## 发布边界

在家用 Windows 登录 1Panel 或建立后端发布连接，首次放行和家庭公网 IP 变化后的操作见 [Windows 家庭网络白名单](docs/project-maintenance-and-release.md#windows-家庭网络白名单)。

| 内容 | 发布方式 | 数据库影响 |
| --- | --- | --- |
| 管理前端 | push `main` 触发 Action，上传 `dist/` | 不修改数据库，也不更新 PB 容器 |
| PocketBase hooks / API | 隔离测试并打包 AMD64 镜像，获批后维护 1Panel 容器 | 可能改变业务行为，需完整备份与恢复验证 |
| 集合、字段、索引或数据维护 | 新增增量迁移或专用维护脚本，单独审批和发布 | 会影响数据库，必须停写、备份、隔离验证和记录回退边界 |
| 玩家端展示 | 相邻 `questions-web` 仓库单独发布 | 取决于是否同时包含后端改动 |

完整维护原则见 [项目维护与发布边界](docs/project-maintenance-and-release.md)，当前组件部署与功能激活状态统一从 [当前生产状态](docs/current-production.md) 进入，普通增量升级优先使用 [PocketBase 人工闸门发布程序](docs/pocketbase-release-program.md)，生产迁移与回退遵循 [后端发布安全规范](docs/backend-release-safety.md)。带日期的发布记录只保留当时审计事实；生产操作前仍须重新核对线上状态。

2026-12-03，管理员账号版本已部署到正式管理端和 PocketBase。可以从「我的账号」修改显示名称和密码，业务超级管理员可创建后台登录账号并分配角色。 [发布与授权记录](docs/admin-accounts-deployment-20261203.md)

同日 17:52，短链邀请函后端完成发布，私有邀请表在只读验收时为 0 行。正式签发待邀请网页消费者验收和首条生产写入授权。 [短链邀请函发布记录](docs/game-invitations-deployment-20261203.md)

2026-12-07 10:47，H5 互动小游戏后端（`minigame-questions-r2-20261207`）以休眠模式完成生产发布与只读验收，两张新表与小游戏题目均为 0 行，待鸿蒙原生真机验证过审后再开放激活。 [H5 小游戏后端发布记录](docs/minigame-questions-deployment-20261207.md)

同日 18:44，H5 小游戏库控制面（`minigame-library-20261207`）及管理端「小游戏库」完成生产发布与只读验收，新增私有 `game_minigames`、`game_minigame_releases` 台账集合，支持统一管理 OSS 产物版本与题库两级联动选择。 [H5 小游戏库发布记录](docs/minigame-library-deployment-20261207.md)

2026-12-09 14:18，首页信与星海信笺新样式后端（`home-letters-20261209`）及管理端「首页信」与 Alist Lottie 上传完成生产发布与只读验收，新增私有 `game_home_letters`、`game_home_letter_views` 集合（定稿时保持 0 行休眠），并扩展星海信笺三款新样式与 `coverImageUrl`。 [首页信与星海信笺新样式发布记录](docs/home-letters-deployment-20261209.md)

2026-12-14 17:40:13 +08:00，归档日期展示后端 `archive-dates-20261214` 已定稿，状态为 `recorded` revision 15。原始解锁和核销时间、排序及权限不变。定稿时新增的私有日期表为空。 [来信与收藏日期展示发布记录](docs/archive-dates-deployment-20261214.md)

2026-12-15 16:30:53 +08:00，`immersive-home-letters-20261215` 已定稿为 `recorded` revision 15。新签发玩家令牌有效期为 30 天，管理员仍为 24 小时。沉浸式首页信和信笺封面扩展已部署，本次未投放新内容。 [生产发布记录](docs/immersive-home-letters-deployment-20261215.md)

2026-12-22 12:34:12 +08:00，`nfc-home-letter-delivery-20261222-r2` 已定稿，状态为 `recorded` revision 15。首页信投放与独立音频、邀请关联和通知类型三项迁移已完成。原有信件保持大厅自动展示，未新建投放、绑定邀请或发送真实通知。 [生产发布记录](docs/nfc-home-letter-delivery-deployment-20261222.md)

2026-12-22 14:31:14 +08:00，`invitation-configuration-20261222` 已定稿为 `recorded` revision 15。直达应用和定制邀请网页共用短码，可按字段选来源并编辑原码。保留原有 1 条停用邀请，未发卡、启用邀请或发送通知。 [生产发布记录](docs/invitation-configuration-deployment-20261222.md)

2026-12-22 17:41:01 +08:00，腕上星环后端 `wearable-20261222` 定稿为 `recorded` revision 15。后端核验后已发布[管理入口](https://vae.sitkin.top/wearable)。服务端档案默认启用，读取不建行。未创建活动或改写玩家档案。 [配置说明](docs/wearable.md) · [生产发布记录](docs/wearable-deployment-20261222.md)

2026-12-23 13:18:34 +08:00，独立纪念日后端 `milestones-20261223` 已定稿为 `recorded` revision 15。[纪念日](https://vae.sitkin.top/milestones)和[腕上星环](https://vae.sitkin.top/wearable)已发布，支持按玩家配置日期、公历与农历年度倒数、图标和配色。无额外全局开关。 [配置说明](docs/milestones.md) · [生产发布记录](docs/milestones-deployment-20261223.md)

## 后端源码与可选验收

`backend/` 是线上后端的可维护源码，包含数据库迁移、服务端判题/经验/奖品逻辑、协议和测试，不能当作临时数据删除。

只有修改后端逻辑时才需要运行 `pnpm test:backend` 等隔离验收；Docker 是这种后端测试/镜像打包方案的工具，不是前端启动要求。`PocketBase backend CI` 在后端文件变化时独立运行，其容器只在 GitHub runner 中创建，不是管理端静态发布的依赖。

后端代码变更仍需单独验收、备份并发布后端镜像；前端 push 不会更新线上容器。操作说明见 [后端 README](backend/README.md) 和 [1Panel 发布说明](backend/deploy/1panel/README.md)。

## 项目 Skill 与 UI 规范

项目内按职责提供两套 Skill：

- [questions-admin-maintenance](.agents/skills/questions-admin-maintenance/SKILL.md) 负责管理端、后端源码、迁移源码、共享协议、测试和静态发布规划，并按 [管理后台 UI 工程与样式规范](docs/admin-ui-engineering-standards.md) 约束 PC / 移动端设计。
- [questions-pocketbase-production](.agents/skills/questions-pocketbase-production/SKILL.md) 只负责真实生产 PocketBase / SQLite 的预检、备份、迁移、切换、失败闭锁和回退。

两者都不会把管理端 Action 误当成后端发布。开发、push、生产连接、迁移和真实业务写入分别授权；固定发布顺序已改为按生产者、消费者和功能激活闸门推导。

## 主要管理内容

在「邀请链接」或玩家行的「生成 NFC 内容」中选择直达应用或定制网页。两种入口均默认云端短链。可查询、编辑、停用、恢复或另存短码。云端信件和任务调整后原码继续生效，修改卡内固定参数或更换入口路径需重新写卡或分享。正式发卡前核对接收端版本。 [NFC 邀请协议与写卡说明](docs/nfc-entry-protocol.md)

专属等级头衔与 JSON 扩展下发功能见 [使用与接入说明](docs/extra-config.md)。数据库与后端已于 2026-09-08 发布，两个前端由用户自行发布，功能尚未激活；专属头衔只覆盖名称，扩展配置用于减少后续展示字段迭代的数据库迁移。

玩家与账号、等级、题目、题目分组与关键词匹配、题目通用线索、叙事内容、场次编排、指定/全部用户下发、进度干预、奖品核销与审计。已发布场次只允许通过独立接口修改展示白名单，结构、结算和引用仍通过新版本处理；所有结算和权限校验由服务端负责。管理端部署和功能激活进度以 [当前生产状态](docs/current-production.md) 为准。

「小游戏库」登记已发布的 H5 游戏版本，维护档案和默认选题模板，并显示各版本的题目引用。题库可以选用库里的版本，也可以手填固定版本 URL。切换推荐版本或保存模板后，已有题目继续使用保存时的版本和配置。后端尚未启用小游戏库时，已支持 H5 小游戏题型的后端仍可使用手填入口。沙箱支持 JSAPI v1 的 `ui.requestExit`，试玩中直接退场。

题目、通知、剧情、奖品与场次表单（含线上展示设置）的实时展示预览已在本地实现，复用玩家端组件，未保存修改可直接预览。需分别发布玩家端和管理端，无 PocketBase 迁移；配置、联调与嵌入响应头要求见 [实时预览说明](docs/live-editor-preview.md)。

「接口文档」（`/api-docs`）直接承载仓库 `docs/api/` 下的分类 Markdown 文档，支持按路径、说明、HTTP 方法和适用端跨分类检索、目录跳转及一键复制路径或代码片段，所有后台角色均可只读查阅。更新接口文档只需修改 `docs/api/` 中的对应文件并 `push main` 触发管理端静态发布，不涉及数据库迁移或后端容器重启。编写与发布规范见 [接口文档索引与发布指南](docs/api/README.md)。
