# PocketBase 人工闸门发布程序

本程序把普通 PocketBase 增量发布拆成“只读盘点、冻结制品、上传、逐阶段批准、只读验收”五段。它自动执行可重复验证的机械工作，但不会代替人决定目标、迁移允许差异、维护窗口、故障恢复或功能激活。

发布控制器在办公电脑上只需要 Node.js、仓库代码和用户已经建立的 SSH ControlMaster 连接；真正的 Docker 构建可在有 Docker 的电脑或 GitHub Actions 完成，部署时不要求办公电脑运行 Docker。本程序不会创建登录密钥、保存密码、创建 SSH 隧道、commit、push、部署两个前端或写入生产业务数据。

## 自动化边界

程序自动完成：

- 只读采集服务器身份、当前镜像、Compose、根发布材料、迁移账本和磁盘空间；
- 严格校验待审计划、允许迁移差异、操作单标记、镜像平台、运行时版本、源码摘要和两层 `SHA256SUMS`；
- 建立私密上传会话并上传冻结包；
- 停止唯一目标服务，完整备份 `pb_data`、Compose、根 `release.json` 和根校验清单；
- 独立解压备份，逐文件验证，在恢复副本上迁移并连续启动两次；
- 对受支持的迁移比较 SQLite schema、迁移账本、集合、行数和不暴露业务明文的摘要；
- 对正式库执行一次显式迁移，原子替换 Compose 中唯一的镜像字段，验证容器、挂载、回环端口、健康和未登录 401 边界；
- 记录不可跳步的状态、事件哈希链、备份证据和最终发布报告。

人仍然负责：

- 审查 source/target、服务器身份、迁移文件和物理 schema 允许清单；
- 把 `UPGRADE.md` 改成与本次版本完全匹配的待执行操作单；
- 选择已审查的 Git revision 出包，并核对下载制品摘要；
- 打开密码登录隧道、安排停写窗口，并在每个危险阶段输入当场生成的完整确认短语；
- 处理任何 `blocked` 或结果未知，不凭猜测重试；
- 另行决定前端发布、功能激活、生产写入验收、文档更新、commit 和 push。

因此，稳定路径大约 80%–90% 是程序化的，剩余部分刻意保留为人工闸门。

## 两份计划和一份操作单

发布准备使用三份可审查输入：

1. 从 `backend/deploy/1panel/release-plan.example.json` 复制本次 `release-plan.json`。它必须保持 `schemaVersion: 1`、`status: "pending"`，记录准确的服务器、source、target、迁移和只读探针。
2. 从 `backend/deploy/1panel/allowed-delta.example.json` 复制本次 `allowed-delta.json`。无迁移时四个数组都为空；有迁移时必须逐项列出新迁移、新私有集合、新 SQLite schema object 和发布时必须为空的表。
3. 完整替换 `backend/deploy/1panel/UPGRADE.md`，并且只出现一次以下机器标记：

   ```text
   <!-- release-status: pending -->
   <!-- release-id: 与计划一致 -->
   <!-- source-image: 与计划一致 -->
   <!-- target-image: 与计划一致 -->
   ```

输入计划不能直接部署。出包程序验证三者和代码、镜像完全一致后，才生成 `schemaVersion: 2`、`status: "ready"` 的 `deployment-plan.json`。后续可变命令只接受这份冻结计划、包内执行器和外层校验清单。

`releaseId` 长度为 8–64 个安全字符；`healthTimeoutSeconds` 为 90–1800 秒，并至少配置一个非健康接口、预期 401 的认证边界探针。`releaseRoot` 固定为项目目录下的 `releases`；release/upload/backup 根及现有祖先必须由 root 持有且不可被组或其他用户写入，叶目录进入发布后收紧为 0700。服务器还需要 Python 3.6+、Docker Compose、systemd-run 和 fuser；缺少任一项都只报告 blocker。

预检不是只看一个 `minimumFreeBytes` 数字。runner 会按 filesystem device 合并上传包、展开目录、Docker layer/snapshot 导入、完整备份、独立恢复和迁移工作区的最坏写入量，再叠加计划中的保留空间；正式停服并取得精确文件清单后还会复算一次。共享同一磁盘的多个路径只保留一份 reserve，但所有预计写入会累加，空间不足直接闭锁。

verifier `additive-empty-collections-v1` 仍只支持没有新迁移，或只新增发布时为空且规则保持私有的新集合及其 schema object。

[纪念日](milestones.md)升级使用 `player-milestones-v1` 与[固定清单](../backend/deploy/1panel/allowed-delta.milestones.json)。仅允许从 `1797900000_wearable.js` 按序追加 `1797910000_milestones.js` 和 `1797920000_milestone_repeat.js`，导入旧日期的循环字段必须为空。执行器核对迁移文件摘要、清单摘要、私有集合、两个表和四个索引。保留已有表、集合和迁移账本的逐项检查。

- 原腕上日期归入同一玩家，初始版本为 1，类型为纪念日，启用，顺序为 0。仅有名称的旧档案保留副标题，不创建虚构日期。没有日期或名称的档案不建记录。
- 每份副本在本地逐条比对玩家、名称、日期、类型、启用状态和顺序，拒绝无归属条目。不同副本的系统生成主键和时间可能不同。旧表全量摘要仍须一致。切换后到定稿前，两个新表须与迁移后的本库摘要一致，完成定稿后再开放管理入口。验证证据不包含名称或玩家明文。

邀请链接二次配置使用 `invitation-configuration-v1` 与 `backend/deploy/1panel/allowed-delta.invitation-configuration.json`。仅在前三项投放迁移完整且顺序一致时接受单独追加 `1797380300_invitation_configuration.js`。控制器和执行器固定核对规范 JSON 摘要。冻结计划还须包含已审核的迁移文件摘要。规则仅对该固定清单生效。

- 在 `game_invitations` 核对五个追加字段的完整定义、SQLite 物理追加、九字段来源和两个初始版本。保留旧列每行的类型化摘要和私有权限。在停写期间只允许集合元数据更新时间前进。盘点仅显示状态计数、无效关联计数和索引统计键。
- 只新增一张没有 PocketBase 集合的退役码空表和三个固定触发器，逐一验证 SQL 摘要。只允许邀请表和集合表的真实索引刷新已有统计，不允许删除已有统计键。副本与正式迁移核对所有统计键、行、集合和结构。恢复流量后允许正常业务行更新，退役码表仍须为空，定稿前不得提前编辑或启用邀请。

NFC 邀请与首页信投放使用 `home-letter-delivery-v2` 及 `backend/deploy/1panel/allowed-delta.home-letter-delivery.json`。源项目迁移末项固定为 `1797292900_player_auth_token_30d.js`。计划必须为 `mode=required`，仅按顺序追加 `1797380000_home_letter_delivery_audio.js`、`1797380100_invitation_home_letter.js`、`1797380200_push_home_letter_kind.js`。本地与服务端均拒绝拆分、调序或换用通用校验器。

- 对 `game_home_letters`、`game_invitations` 和 `game_push_deliveries` 检查私有规则、字段顺序、限制、关联目标、SQLite 追加列定义和旧列逐行摘要。通知类型仅允许在原两项后追加 `home_letter`，新增文案字段必须隐藏。邀请只允许单选关联至当前首页信集合，禁止级联删除。
- 仅忽略三个集合合法且未回退的保存时间。只允许这三张表和 `_collections` 的已有索引刷新统计值，仅当投递表迁移前后均为空且索引定义完全一致时，允许 `idx_game_push_deliveries_event`、`idx_game_push_deliveries_expiry`、`idx_game_push_deliveries_ready` 三条过期统计一并消失，记录被清理的统计键。不能删除主键统计。副本与正式迁移统计键必须相同。其他统计遵循原通用校验。所有旧列、规则、索引、玩家配置、回执、历史迁移均保持不变。
- 迁移、演练和切换后逐次确认原信为 `lobby/auto`，背景音为空且不循环，只有沉浸式视频静音。邀请关联为空，未生成首页信通知，通知自定义文案为空。保持这些限制至定稿。恢复流量后仍允许正常业务写入，旧行业务摘要仅在停写期间要求不变。

上一版首页信和玩家登录有效期共用 `immersive-home-letters-v2` 及 `backend/deploy/1panel/allowed-delta.immersive-home-letters.json`。计划必须为 `mode=required`，源项目迁移以 `1797206400_archive_dates.js` 结尾，按顺序且仅追加 `1797292800_immersive_home_letters.js`、`1797292900_player_auth_token_30d.js`。不得拆发、沿用旧版单迁移声明或执行降级迁移。

- 首页信仅扩展 `game_home_letters.template` 正则并在末尾追加可选布尔字段 `hideTitle`，SQLite 列定义固定为 `"hideTitle" BOOLEAN DEFAULT FALSE NOT NULL`。首页信和回执集合保持私有，旧列的行摘要和回执不变。演练、迁移及切换后核验均要求没有 `immersive` 记录且全部 `hideTitle` 为假，验收完成前不要创建沉浸草稿。
- `game_players` 仅把 `_collections.options` 内 `authToken.duration` 从 `86400` 调整为 `2592000`，集合 `updated` 须合法且严格递增。`game_admins` 保持 `86400`，集合整行不变。账号行、密钥、规则、字段、索引及历史账本不得改变。新签发的玩家令牌随服务恢复即使用 30 天有效期，既有令牌不会延期；仅回退镜像不会撤销此配置。
- 两次迁移分别和迁移前基线比对，随后核对演练与正式结果，允许两次保存集合的时间不同。`sqlite_stat1` 仅可为真实索引补充统计，仅 `_collections`、`game_home_letters` 和 `game_players` 的真实索引可刷新已有统计，不得删除统计或修改其他已有统计。切换后集合定义和账本必须与正式迁移结果完全一致，正常业务写入单独计入差异。

2026-11-19 增加专属 verifier `personal-journey-context-v1`，仅接受 `1795075320_push_personal_journey_notices.js`。它只允许 `game_push_notice_contexts.session.required` 从 true 改 false、末尾新增指定的 required 单选 `kind`（值及顺序为 `session`、`account`），并把全部历史行的 `kind` 回填为 `session`；集合生成的 `updated` 时间允许正常前进，其余字段、规则、索引及集合元数据不变。SQLite CREATE TABLE 必须是原语句精确追加该列；原三列的类型、顺序和所有行的全字段投影摘要必须不变。其他业务表、系统表、schema object、集合及历史迁移账本仍沿用严格不变校验，不是通用字段更新或数据回填豁免。对应 `allowed-delta.personal-journey.json` 的三个新增对象数组为空，`contextEvolution` 必须等于固定常量。恢复演练与正式迁移仍分别验证；switch 后新建的 account 来信属于正常业务行变化，不再用停服行摘要锁住在线库。

2026-12-07 增加专属 verifier `minigame-questions-v1`，仅接受 `1796380000_minigame_questions.js`。它仅允许新增 `game_question_minigames`、`game_minigame_attempts` 两个私有空集合及其 7 个固定 SQLite schema object，同时将 `game_questions.kind` 枚举从 `["text", "choice"]` 追加为 `["text", "choice", "minigame"]` 并在 `game_answer_submissions` 末尾追加可选 JSON 字段 `meta`（`maxSize: 32768`, `required: false`，SQLite 精确追加 `"meta" JSON DEFAULT NULL`）。两张既有集合的其余字段、规则、索引与全部既有业务行保持不变，`sqlite_stat1` 仅允许 `_collections`、`game_questions`、`game_answer_submissions` 既有索引统计随 `app.save` 刷新（禁止删除统计行或修改其他表统计），且迁移后及激活前两张新表均为 0 行、`game_questions` 中无 `kind='minigame'` 记录。

已启用正式 Push 的源环境可填写 `production.pushRuntime`，包含固定 profile、既有 `projectId`、`secretHostPath`、`secretContainerPath` 和 `recordedComposeSha256`。三个 profile 都保留 `ENABLED=1`、`TEST_MODE=0` 和既有项目与配置文件变量。

| Profile | `STARWARD_PUSH_SUBSCRIPTION_APPROVED` | `STARWARD_PUSH_PROGRESS_APPROVED` |
| --- | --- | --- |
| `harmony-push-production-v1` | `"0"` | 未设置 |
| `harmony-push-production-v2` | `"1"` | 未设置 |
| `harmony-push-production-v3` | `"1"` | `"1"` |

同一次发布的源和目标必须满足同一固定配置。增加或关闭审批开关属于独立运行配置操作。正式密钥只支持从 `/opt/1panel/secrets/questions-game-v1/starward-harmony-push.json` 只读挂到 `/run/secrets/starward-harmony-push.json`。数据挂载可写，挂载和环境变量仍精确核验。密钥只核对文件类型、所有者、权限、路径及单硬链接。未声明 profile 时只允许原数据挂载及无 Push 环境。

`source.composeSha256` 始终锚定盘点时的真实 Compose。若独立配置启用后旧根校验清单仍记录启用前 Compose，`recordedComposeSha256` 只精确锚定这一个历史清单值；实际源 Compose 仍必须逐字匹配 `source.composeSha256`，根清单其余成员照常逐字校验。正常 finalize 写新根记录前保留旧根材料，其历史归档不修改。恢复副本、迁移及隔离 serve 容器均只有自己的数据挂载、`network=none`，不会挂正式密钥或传入 Push 环境；镜像自身也禁止烘焙任何 `STARWARD_PUSH_*` 环境变量。保留已有生产配置不等于本轮激活订阅分类，`executorMayActivate` 仍为 false。

其他修改既有字段/索引/规则、回填或删除数据、重命名、破坏性迁移仍须先实现并审查新的 verifier 或使用新的专属人工操作单；不能放宽 JSON 来绕过闭锁。

## 1. 只读盘点

先建立专用 SSH 连接（ControlMaster），保持它的窗口打开。macOS 用本机的 `server.command`。Windows 家庭电脑先完成家庭来源登记，再按本节的 WSL 步骤建立连接。控制器通过 `--socket` 复用这条连接。[Windows 家庭网络白名单](project-maintenance-and-release.md#windows-家庭网络白名单) · [Windows 上的发布连接](#windows-上的发布连接)

在仓库根使用绝对路径运行，下面的 `--socket` 是 macOS 路径示例。请替换为本次连接的实际路径。

```sh
pnpm release:pocketbase inventory \
  --socket /private/tmp/questions-deployment-ssh-SESSION/control \
  --plan /absolute/repo/backend/deploy/1panel/release-plan.json \
  --runner /absolute/repo/backend/deploy/1panel/release-runner.py
```

`inventory` 是唯一接受 pending 计划的命令，也只能执行路径和字节都与当前 Git `HEAD` 完全一致的 runner；未提交、已暂存但尚未进入 HEAD 或工作树被修改的 runner 都拒绝远端执行。把输出中的实际 hostname、machine-id 摘要、image tag/ID、Compose 和根发布材料摘要、迁移账本以及迁移文件集合人工核回计划；任何无法解释的差异都先停止。

### Windows 上的发布连接

日常验证密码登录用 PowerShell 的 `ssh.exe` 即可。需要从 Windows 运行本仓库的发布程序时，用 WSL 2 的 Ubuntu 提供 Linux OpenSSH 和 Unix socket。办公 Mac 的 `server.command` 使用 macOS 路径，并已被 Git 忽略。家用电脑可以直接使用下面的命令。

1. 已有 WSL 2 Ubuntu 的电脑，直接打开「Ubuntu」终端。首次安装，在管理员 PowerShell 运行 `wsl --install -d Ubuntu`，按提示重启并初始化 Ubuntu 用户。后面的命令在 Ubuntu 的 Bash 里执行。[微软 WSL 安装说明](https://learn.microsoft.com/zh-cn/windows/wsl/install)
2. 在第一个 Ubuntu 窗口粘贴整段，按提示输入 ECS 的公网 IPv4。WSL 有自己的主机指纹记录。首次连接时，将 ED25519 指纹和阿里云云助手查到的 `SHA256:…` 核对，一致后输入 `yes`，再在终端输入 root 密码。

   ```bash
   (
     set -eu
     umask 077
     read -r -p '粘贴河源 ECS 实例的公网 IPv4 > ' ecs_ipv4
     socket_dir="$HOME/.ssh/sitkin-pb-release"
     mkdir -p "$socket_dir"
     if [[ $(realpath "$socket_dir") != "$socket_dir" || $(stat -c '%u:%a' "$socket_dir") != "$(id -u):700" ]]; then
       echo '连接目录必须是当前 Ubuntu 用户自己的真实目录，权限为 700。'
       exit 1
     fi
     if [[ -e "$socket_dir/control" || -L "$socket_dir/control" ]]; then
       echo '连接文件已存在，请先检查原 Ubuntu 窗口。'
       exit 1
     fi
     printf '发布参数  --socket %s/control\n' "$socket_dir"
     ssh -F /dev/null -4 -M -N -S "$socket_dir/control" \
       -o ControlPersist=no -o HostKeyAlgorithms=ssh-ed25519 -o StrictHostKeyChecking=ask \
       -o PreferredAuthentications=password -o ConnectTimeout=15 \
       -o ServerAliveInterval=30 -o ServerAliveCountMax=3 \
       -o PermitLocalCommand=yes -o 'LocalCommand=echo SSH_OK' \
       -p 22 "root@$ecs_ipv4"
   )
   ```

3. 看到 `SSH_OK` 后保持窗口打开。用同一个 Ubuntu 用户打开第二个窗口，在仓库根目录用 **WSL 内的 Linux 版 Node.js 和 pnpm** 运行上面的 `inventory`。将命令示例中的 `--socket` 和后面的路径一起替换为第一个窗口打印的发布参数，`--plan` 和 `--runner` 也填 WSL 中的实际绝对路径。结束维护后，在第一个窗口按 `Ctrl+C` 关闭连接。

## 2. 在有 Docker 的环境冻结制品

有 Docker 的电脑可在仓库根运行：

```sh
PB_DOCKER_IMAGE=questions-pocketbase:0.40.1-<release-id>-amd64 \
node backend/scripts/package-1panel.mjs \
  /absolute/new-release-output \
  --upgrade \
  --plan /absolute/repo/backend/deploy/1panel/release-plan.json \
  --allowed-delta /absolute/repo/backend/deploy/1panel/allowed-delta.json
```

输出目录必须事先不存在。程序先在目标同一父目录的隐藏临时目录生成并验证全部文件，只有包内和外层校验都通过才一次 rename 为最终目录；失败不会留下外观完整的交接目录。最终目录包含压缩包及 `README.md`、`release.json`、`deployment-plan.json`、`allowed-delta.json`、`release-runner.py`、`SHA256SUMS` sidecar，不得只拿压缩包而丢掉同批 sidecar。出包还固定核对官方 Linux AMD64 runtime 二进制摘要，并在镜像校验前后及最终交付前复核源码清单没有变化。

办公电脑不能运行 Docker 时，提交并审查本次 `release-plan.json`、`allowed-delta.json` 和 pending `UPGRADE.md`，然后在所选 Git revision 手动运行 GitHub Actions 的 **Build reviewed PocketBase release package**。输入必须是计划中的完整 target image tag。该 workflow 只有 `contents: read`，第三方 Action 固定完整 commit SHA，并在测试后重新证明 checkout 没有 tracked/untracked 漂移；它构建、测试、出包并上传短期 artifact，不含生产凭据，也不会连接或部署生产。下载同一次 run 的完整 artifact 后，先核对 Actions 显示的 artifact digest，再在解压目录执行：

```sh
shasum -a 256 -c SHA256SUMS
```

## 3. 只读预检与上传

下面用同一制品目录反复运行；所有参数都必须是绝对路径。先执行只读 preflight：

```sh
pnpm release:pocketbase preflight \
  --socket /private/tmp/questions-deployment-ssh-SESSION/control \
  --plan /absolute/release-output/deployment-plan.json \
  --runner /absolute/release-output/release-runner.py \
  --bundle /absolute/release-output/questions-pocketbase-<version>-<release-id>-amd64-upgrade.tar.gz \
  --checksums /absolute/release-output/SHA256SUMS
```

通过后运行相同参数的 `stage`。它会先再次 preflight，展示目标和影响范围，要求 TTY 中逐字输入 `STAGE ...` 短语，随后创建私密上传会话、传输并在服务器重新验证外层归档、包内成员、镜像、源码和候选 Compose。服务器在解包、Compose 渲染、镜像 archive 检查等长耗时步骤之前，先用原子 no-replace 标记独占本次 stage 并持久消费上传会话；并发请求只有一个能成功，断线或后续校验失败会保留 marker 要求人工诊断。该阶段还会执行 `docker load`，并创建、启动、检查和删除隔离验证容器，因此会改变主机镜像/临时容器状态；但不停止生产服务、不迁移数据库、不改 Compose，也不切换生产镜像。

## 4. 每次只批准一个危险阶段

`deploy` 使用与 `preflight` 完全相同的参数。每次调用最多推进一个阶段，并在真正提交前再次读取 revision 和 phase：

```text
prepared
  → backup-verified
  → production-migrated | migration-not-required
  → verified
  → recorded
```

- 第一次 `deploy` 执行完整停服备份和恢复副本演练。目标服务从这里开始保持停止，直到后续 switch 成功；不要把各次人工确认之间的时间遗漏在维护窗口估算里。后续 migrate/no-migration、switch 和 finalize 都会重新计算备份归档、文件清单及 sidecar 的摘要；备份被删、被替换或损坏会直接闭锁。
- 第二次执行正式 `migrate`，或明确确认 `no_migration`。
- 第三次只切换 Compose 镜像并验证运行服务。程序先用 `compose up --no-start --pull never` 创建停止态容器，确认实际 image ID、运行参数、计划中精确的数据／专用只读密钥挂载、回环端口和安全策略，再启动服务；同一 container ID、零重启且 Docker `Health.Log` 中至少三条不同的连续成功探测记录出现后，才算稳定健康。服务健康后可能立即恢复真实流量，因此验证锁定 schema、迁移账本文件及每条历史账本记录、集合定义和未激活空表；既有业务表的行摘要允许随真实请求变化，不能因此误判发布失败。
- 第四次写入最终报告并同步根 `release.json`、根 `SHA256SUMS`，不做业务功能激活。根目录两份材料无法在普通文件系统中一次替换时，会先写不可变 finalize intent，替换并复核两份目标后再写 commit 证据；中途断电不会被误报完成，而是由持久 active marker 保持闭锁。

每次都会显示本阶段动作并要求不同的完整确认短语。程序没有 `--yes`、`--force`、一次跑完或自动跨闸门模式。

## 5. 中断、状态和失败闭锁

服务器危险阶段通过一次性 systemd worker 运行，所以隧道中断不会杀死已获批的当前阶段，但 worker 绝不会自动开始下一阶段。按真实 `pb_data` 路径生成的 active marker 保存在 root 私有的 `/var/lib/questions-pocketbase-release-locks`，服务器重启也不会让另一个 releaseId 绕过未决操作。状态文件与事件日志若恰在两次持久写之间断电，`status` 会保守显示 `blocked / outcome unknown`，不会因自身报错而诱导重试。单次 RPC 最多预留 35 分钟，`deploy` 可持续观察已经批准的 worker 最多 2 小时；超过观察时间不代表 worker 被取消。发生连接中断、超时或客户端看不到确认结果时，不要再次运行 `stage` 或 `deploy`。重新建立同一路径的 ControlMaster 后先执行：

```sh
pnpm release:pocketbase status \
  --socket /private/tmp/questions-deployment-ssh-SESSION/control \
  --plan /absolute/release-output/deployment-plan.json \
  --runner /absolute/release-output/release-runner.py \
  --checksums /absolute/release-output/SHA256SUMS
```

`status` 不需要再次上传 bundle。phase 已前进但 stage/active marker 尚未持久删除，仍按结果未知处理；控制器不会把这个极短崩溃窗口误报成成功。只在它明确显示前一阶段成功、没有 `inFlight`、没有任何未决 marker 且 `nextOperation` 与计划一致时，才重新发起下一次 `deploy`。`recorded` 也不是无条件快路：状态读取会重新核对 finalize intent/commit、当前根 `release.json`、根 `SHA256SUMS` 及清单中的每个成员，记录后发生漂移会保守报告闭锁。

任一异常都会进入 `blocked` 或保留结果未知标记。程序不会自动重试 migration、删除容器/表/账本、运行 migration down、恢复旧快照或回退镜像。此时保持停写，保存 state、事件、systemd journal、当前数据库/Compose/容器证据，按 `docs/backend-release-safety.md` 单独审查恢复方案。生产已经恢复流量或产生新业务写入后，旧备份不能覆盖当前库。

### 已明确失败的备份与副本诊断

先运行同批冻结包的 `status`。如果结果未知、阶段不是 `blocked` 或无法核对状态、事件链及标记，保留现场。只有 `lastSafePhase=prepared`、`operation=backup`、`outcome=failed`、没有进入切换且故障证据匹配，才使用下列独立故障工具。二者都复用现有专用连接、校验当前 Git HEAD 的故障脚本并加载原包的冻结执行器。对历史 `home-letter-delivery-v1`，发布控制器仅允许用同批执行器查询状态。

- `node backend/scripts/inspect-blocked-backup.mjs` 接受与 `status` 相同的参数。将输出保存到私有目录，检查源库、镜像、账本、Compose、文件清单及副本差异。可在参数最前加 `--replica-summary <私有目录下的新文件>`，只从已退出且未进入启动验证的独立迁移副本提取摘要，供本机复核。禁止将这些材料提交到版本库。
- 仅当副本差异检查明确失败且正式库未改变时，按[故障恢复规范](backend-release-safety.md)另行审批原容器启动。经人工确认才可使用 `node backend/scripts/recover-backup-source.mjs <停服前的 prepared 预检报告> <停服后的只读故障报告>` 并追加相同的 `status` 参数。在交互确认后重新检查停服时间、原容器身份、工作进程、状态锁、摘要、目录文件及数据库占用。只有完全匹配才启动原有容器一次。不会恢复旧快照、修改发布状态、移除标记或继续迁移。
- 启动后独立验证原版本健康与匿名认证边界。失败状态的 `running` 可能仅表示未决标记仍在，`trafficMayHaveResumed` 也只记录原发布执行器的判断。恢复原容器后应以实际容器、网络及故障记录为准，禁止旧快照覆盖现库。如启动结果未知，不得重复提交启动动作。

## 完成不等于全部发布

`recorded` 只表示此次 PocketBase 后端机械发布阶段完成。还需按兼容矩阵分别确认玩家端、管理端、功能激活和生产写入验收，并更新 `docs/current-production.md`、长期 README、生产 Compose 模板和新的日期 deployment 记录。最后由用户关闭专用 ControlMaster；不要把本地 `server.command`、socket、密码、令牌或业务数据提交到仓库。
