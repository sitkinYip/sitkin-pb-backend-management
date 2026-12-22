# 腕上星环配置与投放

2026-12-22 已完成服务端生产迁移。无单独配置的玩家首次同步即可取得启用的默认档案，读取不会创建记录。管理入口为[腕上星环](https://vae.sitkin.top/wearable)。运营管理员先按昵称或账号选择玩家，修改前核对目标。玩家需要在手机「护照 → 设置 → 腕上星环」自行开启并授权蓝牙。

## 两个日常操作

**调整腕上内容。** 在「腕上档案」修改字段，查看圆表预览后保存。首次读取直接显示默认值，首次保存才写档案。保存的是一份完整档案。遇到版本冲突，先刷新核实其他人的修改。

**安排一次觉醒。** 在「首页信」准备已发布、仅定向触发、受众包含该玩家的沉浸信，音频和媒体由信件维护。在「觉醒管理」选信、确认时间和可选任务。开始和结束时间留空即立即生效并持续到展示或撤销。历史区分待触发、已触发、已展示和已撤销，过期由结束时间判断。调整已安排的活动时先撤销再新建。原信件频控继续生效，复用已达到展示上限的信件无法再次投放。

| 设置 | 默认及范围 |
| --- | --- |
| 档案状态 | 默认启用。停用后拒绝新领取，下一次成功同步清空旧内容。用户授权由手机独立管理。 |
| 纪念页 | 默认静态星环与玩家头衔。起始日期按北京时间自然日计数，当日算第 1 天。未来日期先显示静态星环。副标题可换为最多 8 字的纪念日名称或隐藏。 |
| 旅程雷达 | 默认隐藏，短语最多 8 字。颜色有冰蓝、极光绿、紫晶和鎏金。每位玩家最多 32 个任务单独配置雷达。任务短语留空仅隐藏该任务的雷达。 |
| 佩戴后自动同步 | 默认 8 秒。填 0 仅点按，或设为 3 至 30 秒的整数。没有活动时不会触发觉醒。 |
| 联动反馈 | 经验脉冲、剧情共振与触感默认允许。经验持续 1800 毫秒，可设 800 至 4000 毫秒。尊重用户系统设置。 |
| 剧情 | 「剧情内容」的腕上共振短句最多 16 字，留空不发送。短句随已授权的剧情提供。 |
| 活动窗口 | 同一玩家的未完成活动不可重叠。开始时刻包含在内，结束时刻不含。信件自身开放窗口、受众和频控同样有效。信件已有跳转地址时不可再指定读信后任务。 |

手机已开启联动、具备授权且处于前台时，通常每 5 分钟刷新一次。进入前台、切换任务和手动同步会重新获取。已知的活动和信件起止时间可使检查提前，间隔最短 5 秒。离线手表要等重新连接。撤销无法收回已送达的内容。

## 数据归属与故障处理

- [档案与活动契约](../backend/contracts/wearable.ts)独立于游戏主流程。[玩家端三条接口](api/02-player-account-and-home.md#腕上星环)负责同步、领取和确认。[管理端五条接口](api/07-admin-operations-and-rewards.md#腕上星环)负责选择玩家、查看、保存、创建和撤销。
- `game_wearable_profiles` 按玩家唯一，保存纪念页、雷达和反馈。`game_wearable_activations` 按活动建行，记录排期、首次触发、展示、撤销和领取状态。两张表均为私有集合。保留原等级、经验、任务、剧情和信件的权威来源。无硬件标识表，无原型扩展字段回填。
- 管理写操作带请求标识并写审计记录。网络重试保留原请求体和标识。保存档案和撤销活动需要版本匹配。服务端拒绝未知字段、无权任务、时间重叠和越界数值。
- 同时佩戴时，服务端事务只给一个领取者 120 秒的展示资格，存储领取标识的摘要。手机等待展示最多 90 秒。封面出现后按原领取标识确认，允许断网补交。重复确认保持原展示时间。点击和关闭沿用首页信回执。已撤销或已被其他端接替时返回 `WEARABLE_CLOSED`。普通网络错误、旧环境 404 保留待补交记录。长期离线且其他端重新领取时无法保证跨设备只展示一次。
- 版本和账号必须匹配。可选值异常时手机按字段回退，未知版本停止使用旧目标。协议仅支持有范围的设置和已实现的效果。新增原生交互、权限或协议行为仍需发布相应客户端。

## 首次接入与验证

[增量迁移](../backend/pb_migrations/1797900000_wearable.js)已按[允许变更清单](../backend/deploy/1panel/allowed-delta.wearable.json)执行。只新增两张私有空表及其索引。服务随镜像启动生效，华为审批通过后无需再次发布后端或打开全局开关。正式活动另行配置，先用获授权的测试玩家核验真实设备。出现问题时可先停用档案、撤销未完成的活动。迁移保留历史，后续结构调整采用向前迁移。

本机使用 PocketBase 0.40.1 隔离镜像、Node 24、Chrome 及 Playwright。以下命令在后端仓库根运行，跨仓路径指向同级工作区。浏览器脚本使用临时数据库并限制访问本机服务。

```sh
export PB_DOCKER_IMAGE=questions-pocketbase:0.40.1-wearable-20261222-amd64
export STARWARD_PROGRESS_NATIVE_CHECKOUT="$(cd ../starward_hm && pwd)"
export STARWARD_OPERATIONS_CHECKOUT="$(cd ../starward_operations && pwd)"
PB_PUSH_VALIDATE_OPENSSL=1 node --test --test-concurrency=4 backend/tests/*.test.mjs
node --test backend/tests/wearable.integration.test.mjs
pnpm check:contracts
pnpm test:admin
pnpm build
pnpm exec eslint src/game/Wearable*.tsx src/components/navigation.tsx backend/contracts/wearable.ts
uv run --offline --no-project --with playwright==1.65.3 sh -c 'PYTHON="$(which python)" node tests/run-wearable-browser.mjs'
```

[后端全量回归](../artifacts/private/wearable-20261222/full-test.log)在目标 AMD64 镜像通过 241 项，失败和跳过均为 0。补充旧库统计信息和允许变更校验后，[穿戴专项复测](../artifacts/private/wearable-20261222/targeted.log)通过 5 项。真实回包经鸿蒙客户端解码器校验，覆盖档案、定向信和展示确认。[管理端测试](../artifacts/private/wearable-20261222/admin.log) 235 项通过。契约和本次管理端静态检查通过。[管理端构建](../artifacts/private/wearable-20261222/build.log)成功，仍有既有大分包提示。

隔离浏览器检查 1440 与 390 像素宽度，完成保存、回读、手动模式、创建和撤销。可查看本机[档案预览](../artifacts/private/wearable/profile.png)、[安排活动](../artifacts/private/wearable/schedule.png)和[觉醒记录](../artifacts/private/wearable/activities.png)。验证产物在忽略目录，未随源码分发。真实 WATCH 6 佩戴与通信、正式分发及生产联调待验。
