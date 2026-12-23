# 纪念日与桌面卡片

2026-12-23 已完成生产迁移。[纪念日管理](https://vae.sitkin.top/milestones)支持为每位玩家配置多条日期，服务端默认可用。没有手表、未授权蓝牙或停用腕上档案的玩家也能使用手机卡片。

## 设置日期

1. 运营管理员在「纪念日」按昵称或账号选择玩家。也可从「腕上星环 → 腕上档案 → 管理纪念日」带入当前玩家。
2. 「添加日期」后选择类型和日期，填写可选的单行名称，最多 8 字。每位玩家最多 32 条，停用项也占用名额。
3. 按北京时间计算自然日。纪念日从当天的「第 1 天」开始。倒数日提前显示「还有 30 天」，当天显示「就是今天」，次日显示「已过 1 天」。未来才开始的纪念日也会提前倒数。
4. 上下移动可以排序。「设为默认」会把该项移到最前面。手机和手表初始使用第一条启用的日期。停用默认项后重新选取第一条启用的日期，全部停用时手机显示空态。
5. 点「保存纪念日」。移除已有记录须再次确认。有版本冲突时刷新核对，避免覆盖别人的修改。两端在各自下次成功同步后生效。

新版鸿蒙客户端在「护照 → 纪念日」查看列表，从详情页右滑可添加桌面卡片。每张卡片可独立选择日期，选中项停用或移除后回到默认项。腕上档案管理后台日期的图标和副标题。客户端分发与后端独立。

## 每年倒数

在日期类型选择「每年公历」或「每年农历」，选中一次实际发生的公历日期后，核对下方的循环月日和下一次公历日期。选择「设为春节」即可对应农历正月初一。每个目标日当天显示当天文案，次日自动切到下一年。公历 2 月 29 日遇平年取 2 月 28 日。农历闰月优先选闰月，没有相同闰月时用普通月，三十遇小月取廿九。每年都从原始参照日重新计算。

[增量迁移](../backend/pb_migrations/1797920000_milestone_repeat.js)为日期新增可选规则。手机自建条目、取景、文字与背景效果保存在本机。手机可以固定一条后台或自建日期到手表，默认跟随第一条启用的后台日期。

[共享规则](../shared/recurrence.ts)由管理预览直接引用。用 Node 24 执行 `node backend/scripts/generate-recurrence.mjs` 生成 PocketBase 模块，加 `--check` 校验。月表使用 [lunar-javascript 1.7.9](https://github.com/6tail/lunar-javascript) 离线生成，重建时将该版 npm 包解包目录作为参数。仅生成时需要该库。同步鸿蒙共享模块时逐字比对源码，并核对[香港天文台对照表](https://www.hko.gov.hk/tc/gts/time/conversion.htm)。

## 数据与升级

新增[独立迁移](../backend/pb_migrations/1797910000_milestones.js)。私有集合 `game_milestone_calendars` 按玩家唯一，维护版本和旧版仅有副标题的兼容值。`game_milestones` 存放单条日期，排序和改名保留 ID。迁移将历史日期导入为开启的纪念日，保留原列，迁移后只读新表。清空后保留版本，旧值不会重新出现。迁移仅支持向前升级，发布前需在备份副本核验历史记录数与迁移结果。

[玩家接口](api/02-player-account-and-home.md#纪念日)只返回本人已启用的日期。[管理接口](api/07-admin-operations-and-rewards.md#纪念日)按玩家和版本事务保存，显式列明移除项，审计记录数量和版本。日期内容不进入审计摘要。

发布时按[纪念日升级校验](pocketbase-release-program.md)使用 `player-milestones-v1` 和[固定迁移清单](../backend/deploy/1panel/allowed-delta.milestones.json)。先在隔离恢复副本和演练副本验证。后台定稿之前不要编辑日期。旧腕上星环的发布记录仅覆盖原有能力。

## 兼容矩阵

| 客户端和服务端 | 行为 |
| --- | --- |
| 年度倒数与新版玩家端 | 纪念日和支持倒数的穿戴接口声明 `recurrence=1`，得到原始公历参照日期和可选 `repeat`。公历或农历按北京时间在本地滚动，手表仅同步一条。 |
| 年度倒数与旧玩家端 | 未声明时只返回读取当天计算的下一次公历日期，重新读取时更新。没有倒数能力的穿戴端仍隐藏倒数日期。 |
| 年度倒数与旧管理端 | 缺少循环字段时保留已有规则，禁止旧表单覆盖循环日期。新管理端保存循环需新版接口和新增迁移。 |
| 旧玩家端与新后端 | 手表继续读取原快照的日期和名称。未声明支持倒数日时只提供纪念日，避免把过期的倒数日误当成纪念日。 |
| 新玩家端与旧后端 | 纪念日接口不可用时桌面显示空态，不影响其他卡片、登录和手表旧接口。 |
| 旧管理端与新后端 | 穿戴详情仍投影旧字段。可原样回传，改动日期或名称会提示改用纪念日入口。 |
| 新管理端与旧后端 | 独立入口报错，穿戴档案缺少新版标识时阻止保存，避免清除旧字段。 |
| 新管理端与新后端、旧玩家端 | 新日期沿用原日历字符串和八字上限，无需额外开关。先迁移及更新服务端，再发布管理端。新卡片及未来倒数随客户端更新。 |

## 2026-12-23 年度倒数验证

采用[本地隔离配置](wearable.md)的镜像与环境变量。运行 `node --test --test-concurrency=3 backend/tests/*.test.mjs`、`pnpm test:admin`、`pnpm exec tsc --noEmit`、`pnpm check:contracts --admin-only`、`pnpm build`、改动范围 ESLint 和 `node tests/run-wearable-browser.mjs`。未连接生产。

- [实际后端](../artifacts/private/milestone-annual/backend-final.log)249 项通过，无跳过。早一次并行回归中首页信旧库迁移的漂移断言失败，[单独复跑](../artifacts/private/milestone-annual/letter-only.log)和整套复跑通过，未放宽断言。覆盖新旧能力、非法规则、旧表单保护和旧日期导入无循环。指定 `STARWARD_PROGRESS_NATIVE_CHECKOUT` 可同时[比对手机和表端共享源码](../artifacts/private/milestone-annual/annual-final-test.log)。
- [管理端](../artifacts/private/milestone-annual/admin-verified.log)235 项通过，类型、静态检查和[构建](../artifacts/private/milestone-annual/build-verified.log)完成，保留已有大分包提示。隔离[浏览器](../artifacts/private/milestone-annual/browser.log)验证元旦和春节快捷设置、农历保存重开、移动顺序和移除。[宽屏](../artifacts/private/milestone-annual/dates-1440.png)、[中屏](../artifacts/private/milestone-annual/dates-1024.png)和[窄屏](../artifacts/private/milestone-annual/dates-390.png)核对无水平溢出。

## 2026-12-23 隔离验证

使用[腕上功能的本机环境和命令](wearable.md)运行测试。隔离 PocketBase 0.40.1 的 AMD64 镜像挂载当前 hooks 和迁移源码。未连接生产环境。

- [后端全量](../artifacts/private/milestone/complete.log)共 247 项，245 通过，2 项按环境条件跳过。配置 `PB_PUSH_VALIDATE_OPENSSL=1` 及同级 `starward_operations` 路径后[单独补跑两项](../artifacts/private/milestone/extra-two.log)，均通过。
- [专属迁移验证](../backend/tests/milestones-release.integration.test.mjs)从旧档案库复制两份独立副本，覆盖停用档案、纯副标题和未填日期。篡改日期、启用状态、副标题或条目归属时拒绝通过。原有空表迁移规则保持有效。[发布计划测试](../artifacts/private/milestone/release-plan.log)覆盖本地控制器与执行器的拒绝路径。
- [管理端测试](../artifacts/private/milestone/verified-admin.log) 235 项通过。[构建](../artifacts/private/milestone/a4build.log)成功，仍有大分包提示。契约同步、腕上图标检查和改动范围 ESLint 通过。[隔离浏览器操作](../artifacts/private/milestone/browser6.log)覆盖多条日期保存和回读、默认项、放弃修改、停用、移除确认以及穿戴档案预览。核对 [1440](../artifacts/private/milestone/browser6/dates-1440.png)、[1024](../artifacts/private/milestone/browser6/dates-1024.png) 和 [390](../artifacts/private/milestone/browser6/dates-390.png) 像素宽度。
