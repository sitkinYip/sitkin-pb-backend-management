# Questions 游戏后端

2026-12-23 13:18:34 +08:00，[独立纪念日与年度倒数](../docs/milestones.md)后端 `milestones-20261223` 已定稿。两项迁移已入账，旧数据与版本记录通过核对，未新增运营内容。

2026-12-22 17:41:01 +08:00，[腕上星环](../docs/wearable.md)后端 `wearable-20261222` 完成生产迁移和只读核验。未配置的档案默认启用，玩家自行授权后可同步。没有创建活动或改写玩家数据。

2026-12-22 14:31:14 +08:00，`invitation-configuration-20261222` 已定稿为 `recorded` revision 15。直达应用和定制邀请网页共用短码，可按字段选来源并编辑原码。保留原有 1 条停用邀请，未发卡、启用邀请或发送通知。 [生产发布记录](../docs/invitation-configuration-deployment-20261222.md)

2026-12-22 12:34:12 +08:00，`nfc-home-letter-delivery-20261222-r2` 已定稿，状态为 `recorded` revision 15。首页信投放与独立音频、邀请关联和通知类型三项迁移已完成。原有信件保持大厅自动展示，未新建投放、绑定邀请或发送真实通知。 [生产发布记录](../docs/nfc-home-letter-delivery-deployment-20261222.md)

2026-12-15 16:30:53 +08:00，`immersive-home-letters-20261215` 已定稿为 `recorded` revision 15。新签发玩家令牌有效期为 30 天，管理员仍为 24 小时。沉浸式首页信和信笺封面扩展已部署，本次未投放新内容。 [生产发布记录](../docs/immersive-home-letters-deployment-20261215.md)

2026-12-14 17:40:13 +08:00，归档日期展示后端 `archive-dates-20261214` 已定稿，状态为 `recorded` revision 15。原始解锁和核销时间、排序及权限不变。定稿时新增的私有日期表为空。 [来信与收藏日期展示发布记录](../docs/archive-dates-deployment-20261214.md)

2026-12-09 14:18:05 +08:00，首页信与星海信笺新样式后端 `home-letters-20261209` 进入 `recorded` revision 15。纯加性迁移新增私有 `game_home_letters`、`game_home_letter_views` 集合，最终只读验收两张新表均为 0 行、13 项匿名 GET 认证探针均为 401。此前 2026-12-07 已完成 H5 小游戏库控制面 `minigame-library-20261207` 与小游戏题型后端 `minigame-questions-r2-20261207`。 [当前生产状态](../docs/current-production.md)

固定 PocketBase **0.40.1**，原生 JS hooks + SQLite 事务，无额外常驻 Node 服务。Node 24 仅用于开发、测试和部署辅助脚本。api.sitkin.top 代理到 `questions-game-v1` 的 127.0.0.1:8090，生产保持 `--automigrate=false`。下方 v1/v1.1 初始化步骤是历史参考，不得再次初始化现有库或对旧实例执行新迁移。

**日常开发两个前端不需要启动本目录的服务。** 在各自仓库根目录执行 `pnpm install --frozen-lockfile`、`pnpm dev` 即可，默认直接连接线上 API。以下隔离测试、Docker 和镜像发布仅供修改后端时使用，不是前端开发环境要求；页面上的写操作会影响线上真实数据。

本目录也承担生产后台数据库的版本化维护：`pb_hooks/` 随后端镜像发布，`pb_migrations/` 通过新的增量文件演进集合和索引。管理端静态 Action 不会发布这里的代码或数据库。统一边界见 [项目维护与发布边界](../docs/project-maintenance-and-release.md)，普通增量升级使用 [PocketBase 人工闸门发布程序](../docs/pocketbase-release-program.md)，生产预检、备份、迁移失败闭锁与回退必须遵循 [后端发布安全规范](../docs/backend-release-safety.md)。

2026-09-08 专属等级头衔与通用扩展配置后端已发布，三个新表保持为空。使用、协议和后续免加列的操作说明见 [扩展配置指南](../docs/extra-config.md)，验证记录见 [本次验收](../docs/extra-config-validation-20260908.md)。办公电脑上的 PocketBase 仅通过 Docker 运行，不直接启动本机二进制。

## 工程边界

| 目录                       | 用途                                                          |
| -------------------------- | ------------------------------------------------------------- |
| `pb_migrations/`           | 版本化业务集合和索引；基础 Push、历史逐场与账号级订阅共八个私有集合已迁移 |
| `pb_hooks/lib/api.js`      | `/api/questions/v1` 路由及输入边界                            |
| `pb_hooks/lib/gameplay.js` | 入场、判题、顺序、经验、奖励、线索                            |
| `pb_hooks/lib/admin.js`    | 内容版本、下发、现场干预与核销                                |
| `pb_hooks/lib/invitations.js` | 短链邀请函读写、公开字段投影和关联状态检查                  |
| `pb_hooks/lib/db.js`       | 事务、幂等命令、权限与审计                                    |
| `pb_hooks/lib/rules.js`    | 纯规则；Unicode 标准化与 JSVM 兼容                            |
| `contracts/game.ts`        | 两个前端共用的协议源文件                                      |
| `tests/`                   | 真实 PocketBase 集成测试与纯规则测试                          |
| `fixtures/demo.mjs`        | 仅含虚构人物和奖品的演示内容                                  |
| `deploy/`                  | 镜像和持久卷配置；不含业务数据或凭据                          |

玩家与工作人员使用独立认证集合。注册与直接写业务集合关闭；所有结算由服务器在事务内完成。请求 ID、唯一索引和经验流水防止双击、网络重试及并发重复发奖。填空题可按配置执行精确匹配或“包含全部关键词”，题目分组仅进入管理端目录；没有设置的旧题保持 `exact + 其他`。题面、答案和匹配模式继续受线上场次引用锁保护，分组可通过独立归类接口维护。功能激活和生产写入验收仍单独记录。

“全部用户”是下发时所有有效玩家的快照，不自动覆盖日后新建账号。同系列进行中的任务跳过；已完成默认跳过，勾选重新下发才创建新任务并再次正常获得经验、奖品。等级只在每次新任务首次入场检查。

### 玩家来信归档

`GET /api/questions/v1/mailbox/archive` 按 `category=star_letters` 或 `category=session_clues` 返回当前玩家一页摘要。默认 24 条，`limit` 范围为 1–50。下一页传回完整的 `nextCursor`，为空时到达末页。游标绑定玩家和分类，失效时从第一页重新读取。

星海信笺使用原有场次内剧情接口阅读正文。`GET /api/questions/v1/mailbox/session-clues/{assignmentId}` 重新校验授权，返回该场次当前可读的组合线索。两类归档使用现有授权记录，查询只读。

### 短链邀请函

`1796290000_game_invitations.js` 新增一个初始为空的私有集合。公开 `GET /api/questions/v1/invitations/{code}` 只读且使用 `Cache-Control: no-store`。业务管理员通过 `/api/questions/v1/admin/invitations` 管理邀请函，写操作与审计一起提交。可选关系和文案缺省时沿用原值，PATCH 传 `""` 清空，`null` 无效。管理端选择临时密码时只在本地把它附到制卡 URL。

`1797380300_invitation_configuration.js` 已完成正式迁移。写入需携带 `requestId`，更新还需 `expectedVersion`。账号变动后旧卡密码预填失效。定稿时存量邀请仍停用，退役表为空。发放带新参数的卡片前需确认接收端版本。 [NFC 邀请协议](../docs/nfc-entry-protocol.md#短链邀请函网页-inviteidcode)

### Starward H5 小游戏题目

`1796380000_minigame_questions.js` 扩展题型和答题审计字段，新增私有配置表与票据表。管理端通过目录的 `capabilities.minigameQuestions` 判断迁移是否就绪。入口只接受 `https://games.sitkin.top/minigames/<slug>/<10 位小写十六进制哈希>/index.html`。

玩家进入场次后，向 `POST /api/questions/v1/assignments/{id}/minigame/start` 提交 `sessionLevelId` 和 `requestId`。`mode: "play"` 返回可结算的一次性票据，`mode: "replay"` 用于已完成关卡的体验，票据为 `null`。答题接口沿用 `POST /api/questions/v1/assignments/{id}/answers`，小游戏结果放在 `minigame` 字段。失败且未锁定时返回下一张票据，冷却关卡从冷却结束时开始计算挑战耗时。使用相同请求标识重试会返回原结算回执。

判题支持结果、分数线和机关答案三种模式。最短耗时由服务端按票据起算，客户端上报耗时用于审计。可见的小游戏关卡返回 `hasPenalty`，有小游戏提交后还会返回 `lastSubmissionMeta`。提交中的可选得分、耗时、统计缺省时，回读为 `null`，摘要缺省时为 `""`。服务端耗时和内部票据记录 ID 可通过管理端提交记录查看。

| 运行组合 | 兼容行为 |
| --- | --- |
| 旧玩家端 + 新后端，功能休眠 | 普通题详情和判题响应沿用原协议 |
| 旧玩家端 + 新后端，功能激活 | 旧端缺少小游戏开局和播放流程，激活前需先验收玩家端 |
| 新玩家端 + 旧后端 | 目录和详情沿用原题型，接入时需容忍小游戏字段缺失 |
| 旧管理端 + 新后端 | 普通题维护继续使用原流程，小游戏编辑由后续管理端接入 |
| 新管理端 + 旧后端 | 用目录能力标记控制小游戏编辑入口 |
| 新管理端 + 新后端 + 旧玩家端 | 发布与下发首个小游戏场次前须完成玩家端验收 |

### 小游戏版本库

`1796500000_minigame_library.js` 在小游戏题目迁移之后新增私有空集合 `game_minigames` 和 `game_minigame_releases`，适用 `additive-empty-collections-v1` 发布校验。运营管理员通过目录的 `capabilities.minigameLibrary` 判断版本库是否就绪。新版 hooks 连接未迁移库时，版本库接口返回 `409 BACKEND_NOT_READY`。

以下路径以 `/api/questions/v1/admin/minigames` 为根，写操作与审计记录在同一事务内提交。

| 方法和路径 | 用途 |
| --- | --- |
| `GET /` | 列出游戏档案、登记版本和题目引用 |
| `POST /releases` | 按入口地址登记版本，首次登记时创建档案 |
| `PATCH /{id}` | 编辑档案、默认模板或推荐版本 |
| `PATCH /releases/{id}` | 编辑版本说明、废弃或恢复版本、设为推荐版本 |
| `DELETE /releases/{id}` | 删除无题目引用的版本台账记录 |

登记从入口派生 `slug`、`versionHash` 和同目录的 `starward-game.json` 地址。首次登记可通过 `defaults` 提交 `default*` 模板字段，字段缺省时采用小游戏题目的默认参数和 `result` 判题。再次登记同一游戏时沿用档案的名称、描述和模板。新版本的协议版本缺省为 `1`，文件数和字节数缺省为 `0`，发布时间缺省为登记时间。重复登记仅更新显式提供的版本元数据，`fileCount: 0` 保留已有文件数。`releaseNotes: ""` 清空版本说明，`publishedAt: ""` 或 `null` 清空发布时间。POST 和 PATCH 使用 `requestId`，重试返回原回执，同一命令用相同标识提交不同内容返回 `409 IDEMPOTENCY_CONFLICT`。

登记默认推荐当前有效版本，`setAsLatest: false` 在已有推荐版本时保留原推荐。废弃或删除推荐版本后，回退到按 `publishedAt`、`created`、`id` 降序排列的首个有效版本。档案 PATCH 可传 `latestVersionHash: ""` 清空推荐。题目按自身保存的版本地址和配置运行，模板、推荐和废弃状态供运营选用版本时参考。

每个版本按 `slug` 和 `versionHash` 显示引用。档案按 `slug` 汇总同游戏的题目引用，包含历史上直接填写地址的版本，按题目 ID 去重。`onlineReferenceCount` 统计 `published` 状态的题目。任何状态的题目引用都会阻止删除，返回 `409 RELEASE_IN_USE`。删除作用于 PocketBase 台账记录，静态发布文件由资源站管理。

| 运行组合 | 兼容行为 |
| --- | --- |
| 旧玩家端 + 新后端，版本库为空 | 原有题目和玩家接口按原协议运行 |
| 旧玩家端 + 新后端，已有版本登记 | 登记和运营维护只写版本库，玩家端继续使用题目保存的入口和参数 |
| 新玩家端 + 旧后端 | 播放仍读取题目内的小游戏配置，旧后端的题型兼容范围见上表 |
| 旧管理端 + 新后端 | 继续按原流程维护题目和入口地址 |
| 新管理端 + 旧后端 | `capabilities.minigameLibrary` 缺省或为 `false` 时隐藏版本库功能 |
| 新管理端 + 新后端 + 旧玩家端 | 可以登记版本，发布并下发小游戏场次仍需先完成玩家端验收 |

### 首页信

2026-12-22 已部署三项前向迁移。旧数据保持 `lobby/auto`，只有沉浸式视频默认静音，背景音为空。邀请可选关联一封信，历史邀请保留原场次，定向通知仅面向满足订阅条件的对象。管理端以 `supportsDelivery` 判定可用性。全局展示、直达信和背景音的正式投放应与目标客户端能力协调。详见[玩家接口](../docs/api/02-player-account-and-home.md)和[管理接口](../docs/api/07-admin-operations-and-rewards.md)。

2026-12-15 已完成 `1797292800_immersive_home_letters.js` 及配套的玩家令牌有效期迁移。首页信原模板继续使用，新模板 `immersive` 支持可选的 `hideTitle`。玩家首页按 `X-Home-Letter-Templates` 声明筛选，未声明时只返回原三类模板。新模板和信笺投放边界见[当前生产状态](../docs/current-production.md)。下表保留 12 月 9 日首次上线的兼容基线。

`1796600000_home_letters.js` 新增私有空集合 `game_home_letters` 和 `game_home_letter_views`，适用 `additive-empty-collections-v1` 发布校验。首页信在玩家进入应用首页时按投放规则展示，关闭后不会进入来信箱。

| 运行组合 | 兼容行为 |
| --- | --- |
| 旧玩家端 + 新后端，功能休眠 | 原有首页字段和来信流程保持兼容 |
| 旧玩家端 + 新后端，已有发布记录 | 旧端忽略新增字段，因此不会展示或确认首页信 |
| 新玩家端 + 旧后端或未迁移库 | `homeLetters` 缺失时沿用原首页，不尝试发送首页信回执 |
| 旧管理端 + 新后端 | 原通知、玩家与内容管理流程继续使用原接口 |
| 新管理端 + 旧后端或未迁移库 | 首页信管理页提示后端尚未就绪，禁止写入 |
| 新管理端 + 新后端 + 旧玩家端 | 后端可在两张表为空时先行，管理端发布与首条投放待玩家端验收 |

以下路径以 `/api/questions/v1` 为根：

| 方法和路径 | 用途 |
| --- | --- |
| `GET /home` | 返回当前玩家可展示的首页信，按优先级、更新时间、ID 降序取前 3 条 |
| `POST /home-letters/{id}/ack` | 以 `cta` 或 `dismiss` 确认展示，返回玩家自己的回执 |
| `GET /admin/home-letters` | 列出配置、触达人数 `reachedPlayers` 和展示次数 `totalViews`，审计员可只读查看 |
| `POST /admin/home-letters`、`PATCH /admin/home-letters/{id}` | 创建草稿、发布或编辑配置，归档后停止投放 |
| `DELETE /admin/home-letters/{id}` | 有展示记录时归档并保留统计，无记录时永久删除 |

迁移就绪时，`homeLetters.items: []` 表示当前没有可展示的首页信。未安装或读取失败时缺省整个 `homeLetters` 字段。有效期包含开始时间，结束时间一到即停止投放。每日一次按 UTC+8 自然日计算；每次启动由客户端在当前应用会话内去重。最多 N 次同时受已确认次数和冷却时间约束。

回执写入时重新验证发布状态、受众和有效期。相同玩家、信件和最新非空 `requestId` 的重试返回原回执，即使该回执已用完展示次数。新的回执仍须满足频次规则。回执用于有回执的玩家人数与次数统计，首页查询本身只读。

PATCH 省略字段时保留原值，空字符串清空选填文案、链接与时间。只有指定玩家时保留名单，只有视频和 Lottie 保留封面、循环配置，只有最多 N 次时保留次数与冷却。创建和更新返回 `id` 与 `version`。管理端提交 `expectedVersion` 检查并发版本，使用 `requestId` 重试写操作。配置写入和审计在同一事务提交。新版接口遇到未迁移库时返回 `409 BACKEND_NOT_READY`。

资源管理的「Lottie 动效」使用 `VITE_OSS_PATH_LOTTIE`，默认目录为 `lottie`。上传前校验 JSON 和基础动效结构。预览使用本地字体或动画内置字形，素材 CDN 须允许管理端域名跨域读取 JSON。

## 可选：隔离后端测试（Docker）

仅在需要验证后端逻辑、迁移或打包镜像时使用。执行本节才需要安装并启动 Docker；以下命令均在本目录执行。演示不会随任一前端的 `pnpm dev` 自动启动。

```sh
# 按目标 CPU 二选一；Apple Silicon 本地为 arm64，服务器常见 amd64。
node scripts/prepare-runtime.mjs arm64
docker build --platform linux/arm64 -f deploy/Dockerfile -t questions-pocketbase:0.40.1-v1 .

# 测试自己创建、自己清理临时库，不使用现有数据库。
PB_DOCKER_IMAGE=questions-pocketbase:0.40.1-v1 node --test tests/*.test.mjs
PB_DOCKER_IMAGE=questions-pocketbase:0.40.1-v1 node scripts/verify-image.mjs

# 保持运行，终端输出后端地址及本地测试账号文件位置。
PB_DOCKER_IMAGE=questions-pocketbase:0.40.1-v1 node scripts/demo.mjs
```

下载脚本只取官方发布包，按代码中固定 SHA256 校验后解压；需要系统 `unzip`。不要混用 ARM 二进制与 x86 镜像。镜像内只有运行时、hooks 和 migrations，不包含测试夹具、私密导出、`.env` 或管理员密码。

### PocketBase 0.40.1 空库启动注意

隔离空库测试必须分别记录 migration 后首次 `serve` 前、首次 `serve` 后和第二次 `serve` 后的状态。PocketBase 0.40.1 在全新空库首次 `serve` 时可能创建固定的 installer system superuser；只允许在无公网的临时空库中把这一条版本化系统记录视为预期变化，同时要求 catalog 和全部业务数据不变，第二次启动全量稳定。

恢复副本和生产已有库不允许出现新的 installer 账号，发现时立即停止。升级 PocketBase 后重新验证该行为，不能把 0.40.1 特例泛化到其他版本。完整判定见 [后端发布安全规范](../docs/backend-release-safety.md#8-pocketbase-0401-空库启动特例)。

演示脚本生成随机密码并写入权限 600 的本地文件；它是**临时演示环境**，停止脚本即清理该库。长期测试应使用下面的独立持久卷方案。不要把生产账号、真实柜码写入 fixtures。

玩家端在 `questions-web` 启动：

```sh
VITE_POCKETBASE_URL=http://127.0.0.1:8090 pnpm dev --host 127.0.0.1
```

后台在本仓库根目录启动：

```sh
VITE_POCKET_BASE_HOST=http://127.0.0.1:8090 pnpm exec vite --host 127.0.0.1 --port 5189
```

将示例 8090 换为演示脚本实际输出的端口。两个变量仅在主动连接隔离实例时需要；普通开发和构建都默认线上 API。不能把本机 HTTP 地址打包到正式静态资源里。退出演示脚本会清理临时库；这些账号和数据不是线上内容。

## 正式环境状态

生产使用 `deploy/1panel/compose.production.yaml` 的回环 8090，镜像为 `questions-pocketbase:0.40.1-milestones-20261223-amd64`。账本共 34 条，集合 56 个，表 62 张。健康与 26 项匿名认证边界已核验。 [操作单](deploy/1panel/UPGRADE.md)

以下均为首次替换部署的历史和后续演练参考，不代表当前版本或当前待办，勿再次初始化生产库。

### 后续增量发布入口

`scripts/release-pocketbase.mjs` 是本地控制器，`deploy/1panel/release-runner.py` 是冻结进发布包并由服务器执行的失败闭锁 worker。控制器只复用用户已打开的 SSH ControlMaster；它不需要本机 Docker，也不会保存密码或自动跨越人工闸门。`inventory` 使用 pending 计划只读盘点；出包后依次使用 `preflight`、`stage`、多次单阶段 `deploy` 和 `status`。完整参数、CI 出包和中断恢复规则见 [人工闸门发布程序](../docs/pocketbase-release-program.md)。

默认 `additive-empty-collections-v1` verifier 只接受无迁移或新增私有空集合。`personal-journey-context-v1` 仅支持固定 context 字段演进和旧义回填。`invitation-configuration-v1` 仅支持邀请字段、退役码表和触发器。`player-milestones-v1` 仅支持从腕上档案基线导入独立纪念日并追加可选年度循环规则。本次发布保留生产 `harmony-push-production-v3` 的旅途与进度分类配置及只读密钥挂载。隔离演练不挂密钥、不启用发送。下次发布须重新盘点并冻结新计划，其他结构或数据修改、破坏性迁移和历史 0.22.12 恢复须先增加受审 verifier 或另写专属操作单。

## 独立持久实例与 1Panel 发布

2026-08-27 已由用户提供的容器配置与终端输出确认：旧服务为 PocketBase **0.22.12**，服务器 **x86_64 / linux/amd64**；启动命令 `/pb/pocketbase serve --http=0.0.0.0:8090`，工作目录 `/`，主机 `/opt/1panel/apps/pocketbase` 挂载到容器 `/pb`。Compose 位于 `/opt/1panel/docker/compose/pocketbase/docker-compose.yml`。目录列表已确认 `/pb/pb_data`、`/pb/pb_migrations`、旧二进制和旧版本 ZIP 存在。服务实际使用的数据库文件、其他集合使用方、代理网络和外部媒体位置仍需核实。

用户已确认没有其他项目共用并授权替换。现有域名 `api.sitkin.top` 的 `/` 代理到 `127.0.0.1:8090`，面板缓存关闭。新实例使用独立目录和端口，验收后切换现有域名，**禁止两个容器同时使用同一 `pb_data`**。不覆盖旧二进制，不把新 hooks/migrations 放入旧实例；跨越 [0.23 的不兼容变更](https://github.com/pocketbase/pocketbase/releases/tag/v0.23.0)，采用新空库复配内容，旧库的备份恢复演练使用匹配的 0.22.12。

此次具体配置与备份、上传、初始化和回退步骤见 [1Panel 操作单](deploy/1panel/README.md)，使用 `deploy/1panel/compose.yaml`：新容器 `questions-game-v1`，新目录 `/opt/1panel/apps/questions-game-v1/pb_data`，仅监听 `127.0.0.1:18090`，离线镜像禁止自动拉取。初始化完成不等于可以切换，必须先准备账号、内容和两个前端。

开发机可重复生成已校验的离线发布归档（输出目录必须尚不存在）：

```sh
node scripts/package-1panel.mjs /absolute/new-release-directory
```

打包脚本会校验镜像架构、运行时版本和内嵌业务代码，导出 AMD64 镜像，写入校验文件，再解压实际产物验证。只包含镜像、Compose、操作单和发布元信息，不包含 `pb_data`、真实内容、凭据或前端构建。此脚本在开发机运行，服务器安装不需要 Node。

为已确认的服务器架构构建独立标签，不覆盖本机 ARM64 演示镜像：

```sh
node scripts/prepare-runtime.mjs amd64
docker build --platform linux/amd64 -f deploy/Dockerfile -t questions-pocketbase:0.40.1-v1-amd64 .
PB_DOCKER_IMAGE=questions-pocketbase:0.40.1-v1-amd64 node --test tests/*.test.mjs
PB_DOCKER_IMAGE=questions-pocketbase:0.40.1-v1-amd64 node scripts/verify-image.mjs
```

`deploy/runtime` 一次只存放一种架构；再次构建 ARM64 前须重新执行对应下载命令。在 Apple Silicon Docker 上运行 AMD64 测试属于模拟执行，不能替代实际服务器上的发布验收。

该 AMD64 镜像已在本机通过 18 项后端测试及内嵌代码的空库迁移、认证、重启和停写复制恢复验证。发布包已由用户上传至服务器，内部 SHA256 全部通过；服务器 Compose 为 v2.24.5。用户提供新实例迁移成功、容器启动、回环映射 18090 和健康接口 200 的输出；尚未完成管理员、内容和业务验收，旧代理未切换。旧库归档下载及旧容器重启已由用户确认，真实归档恢复仍未核验。

新超级管理员可使用补充脚本 [create-superuser.sh](deploy/1panel/create-superuser.sh)，上传后在可信的服务器交互终端执行 `sh create-superuser.sh`。密码由容器子 shell 隐藏读取，不写入宿主机命令或历史，但原生 CLI 仍会通过短时进程参数接收密码，因此不可用于不可信的共享主机。脚本已验证特殊字符密码可登录、重复创建不会覆盖原密码；它不创建业务 `game_admins`，也不修改已发出的镜像归档。

1Panel Compose 模板也已在本地隔离目录及随机端口演练，验证健康检查、22 个集合迁移、认证边界和重启持久化。随机端口在 Docker 重启后可能变化，测试需重新读取映射；正式模板固定为 18090，不受该测试地址变化影响。

`deploy/compose.yaml` 的 `./pb_data` 是相对该 Compose 文件的示例目录，不能误指到旧正式库。该文件还不是本次上线的最终配置：正式配置需选择已验收的 `questions-pocketbase:0.40.1-v1-amd64` 镜像，并另行确认端口与代理连通方式。镜像需先构建或在 1Panel 导入同架构镜像；如需传输，可在本机 `docker save`，服务器 `docker load`。不要将凭据写入镜像或提交仓库。

```sh
# 仅对已经确认的空库/隔离副本执行。自动迁移默认关闭。
docker compose -f deploy/compose.yaml run --rm pocketbase migrate up --dir=/pb/pb_data --hooksDir=/pb/pb_hooks --migrationsDir=/pb/pb_migrations --automigrate=false
docker compose -f deploy/compose.yaml up -d
```

首次实例可通过受保护的本地维护入口完成超级管理员初始化。业务管理端使用 `game_admins`，**不使用超级管理员令牌**。通过安全的临时环境注入以下变量，然后运行 bootstrap；不把实际密码贴进聊天、命令历史、构建日志或前端环境：

| 变量                                                   | 用途                              |
| ------------------------------------------------------ | --------------------------------- |
| `PB_URL`                                               | PocketBase 根地址，远程须为 HTTPS |
| `PB_SUPERUSER_EMAIL` / `PB_SUPERUSER_PASSWORD`         | 一次性管理脚本认证                |
| `QUESTIONS_ADMIN_ACCOUNT` / `QUESTIONS_ADMIN_PASSWORD` | 新业务管理员的账号密码            |

```sh
node scripts/bootstrap.mjs
node scripts/configure-security.mjs
# 核对输出规则及其他应用影响后才应用；远程额外加 --allow-remote。
node scripts/configure-security.mjs --apply
```

bootstrap 创建业务管理员，不重复运行来重置已有账号。登录限速脚本保留已有规则；如果旧实例原来关闭限速，启用时也会激活那些规则，必须先审查。玩家登录每 IP 每分钟 30 次、后台 20 次、改密 5 次；现场共享 Wi-Fi 需结合实际人数监测并调整。答题另有每任务服务端频率限制。代理的 trusted headers 不由脚本猜测修改，应确认反向代理覆盖客户端伪造的转发头后再配置。API Settings 的定义见 [PocketBase 官方说明](https://pocketbase.io/docs/api-settings/)。

后台管理员的自助资料、改密、账号创建和角色分配使用专用 `/api/questions/v1/admin` 路由。首次业务超级管理员授权使用 `scripts/activate-admin-owner.mjs`，详见[后台账号与权限](../docs/admin-accounts.md)。

正式入口需要 HTTPS、受限超级管理员入口、头像上传大小与代理超时匹配；容器默认只向 localhost 映射 8090。若 1Panel 代理运行在其他容器，应通过明确的私有网络连通，不能盲目将数据库管理端口暴露公网。

当前管理端 GitHub Actions 保留 push 到 main 自动部署静态文件，玩家端保留 push 后发布预览、正式版手动发布。API 默认线上地址，可选变量 `QUESTIONS_POCKETBASE_URL` 用于覆盖，迁移开关 `QUESTIONS_BACKEND_V1_READY` 已移除。后端测试 CI 只在后端文件变化时独立运行，不阻塞单纯的管理端静态发布，也不会自动更新生产容器。工作流修改需提交并 push 后才会在 GitHub 执行。

发布顺序：完整备份 → 隔离恢复验证 → 后端迁移与 hooks → 建业务管理员及限速 → 导入并复核草稿 → 两个前端构建 → 测试账号验收 → 维护窗口切换。前端 CI 不代替后端验收。

## 备份与回退

当前已验证镜像内嵌代码的空库迁移、容器停止/重启、**停写后复制整个数据目录到另一个目录**并恢复账号和业务记录。该演练使用本地虚构数据，不代表已经备份或恢复过线上数据。

正式切换前：

1. 停止旧业务写入，保存完整 `pb_data`、匹配的二进制/hooks/migrations、配置及密钥依赖，记录版本和校验值。
2. PocketBase 内置备份也可使用，但必须将对应归档实际恢复到隔离实例验证。禁止只复制运行中的单个 SQLite 文件；可能遗漏 WAL、附件和设置。
3. 外部 AList/CDN/S3 媒体不在本地数据库目录备份范围，需单独保留。旧题目 JSON 导出也**不是**完整数据库备份。
4. 正式库已有新答题/核销后，先暂停业务、保存新库快照并核对奖励与经验。不能直接拿旧备份覆盖已核销记录；优先前向修复。

迁移的 down 明确拒绝破坏性删除；回退使用经演练的整套版本与快照。参考 [官方部署与备份说明](https://pocketbase.io/docs/going-to-production/)。

## 旧内容复配

原始导出、转换 JSON 和真实媒体链接均留在本机私密备份目录，不纳入 Git。

```sh
node scripts/convert-legacy.mjs /absolute/private-backup-directory
PB_DOCKER_IMAGE=questions-pocketbase:0.40.1-v1 node scripts/verify-content.mjs /absolute/private-backup-directory/converted-game-v1.json

# 事先安全设置业务管理员环境变量；默认只生成草稿。
node scripts/import-content.mjs /absolute/private-backup-directory/converted-game-v1.json
```

远程导入需要 HTTPS 和显式 `--allow-remote`；`--publish` 仅在人工复核后使用。相同输入文件重复导入复用幂等键；**修改文件后是新批次，会新建内容，不是覆盖旧记录**。转换会规范化包含空格的媒体 URL、重建 Letter/Bless 关联；不迁移旧用户名、头像、等级、时间窗。经验暂设每题 50，不推断真实奖品规则或个人领取信息，须在后台复核后发布。转换不验证远程媒体永久可用性或授权范围。

公开题图/BGM 可继续使用 AList；柜码、个人取件信息只写到具体玩家奖品的领取信息。把私密文件上传到公开 CDN 后，即使数据库隐藏链接也无法撤销已泄露的 URL；这类素材应另用受保护存储，当前不提供外部 CDN 私有文件授权代理。

## 维护与验收

修改协议后执行 `node scripts/sync-contracts.mjs`；同步两端时，两个仓库须保持相邻目录。只检出管理端的 CI 使用 `node scripts/sync-contracts.mjs --check --admin-only`，不要求另一个仓库存在。增删改后端路由、参数、错误码或权限时，同步更新 `../docs/api/` 中对应分类的接口文档并运行 `pnpm test:admin` 确认覆盖校验通过。业务规则在 `rules.js` / `gameplay.js` / `admin.js` 维护，页面不得另算经验、通过状态或领取权益。新增迁移使用新文件，不修改已执行迁移。

管理员操作顺序：等级 → 题目/叙事草稿 → 题目分组与匹配模式 → 发布 → 题目通用线索 → 场次编排 → 发布 → 创建玩家 → 下发 → 实时进度 → 奖品核销。题目归类、通用线索与已发布场次展示修改都必须填写原因并通过版本指纹防并发覆盖。所有现场干预必须填写原因，误核销用撤销核销保留审计，不删除原奖品记录。

目前后台列表按小规模现场运营取全量后分页。若后续积累大量历史记录，优先补服务端分页、归档与查询索引；现阶段不支持多机构租户、库存预占、物流发货或柜机自动开锁。
