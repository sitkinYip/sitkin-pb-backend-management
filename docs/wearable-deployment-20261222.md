# 2026-12-22 腕上星环生产发布记录

2026-12-22 17:41:01 +08:00，`wearable-20261222` 完成生产定稿，状态为 `recorded` revision 15。用户要求本次启用后端，核验通过后再推送管理端。维护范围为 `questions-game-v1` 和管理后台静态站。

## 发布过程

| 北京时间 | 操作及证据 |
| --- | --- |
| 17:38:55 | 上传校验和隔离启动通过，`prepared` revision 1。原容器健康，零重启 |
| 17:39:16 | 停止目标容器，核对没有其他进程占用数据库，完整备份数据、Compose 和版本材料 |
| 17:39:28 | 备份归档 5,870,495 字节。独立解压、文件清单、SQLite 完整性、恢复副本迁移及两次启动通过，`backup-verified` revision 4 |
| 17:39:45 | 正式库执行一次前向迁移，结果与恢复副本一致，`production-migrated` revision 8 |
| 17:40:00 | 新容器启动。距旧容器停止约 43 秒，未精确测量用户请求不可用时间 |
| 17:40:47 | 同一容器连续 3 条独立健康探测成功，零重启。健康接口 200，23 项匿名鉴权探针 401，`verified` revision 12 |
| 17:41:01 | 完成定稿。复核状态、预检、独立盘点与回执，无未决操作或锁定标记。专用连接已关闭 |
| 17:43:02 | 后端复核后推送 `main` 到 `fb81f72`，触发管理端发布和后端 CI |

备份归档位于 `/opt/1panel/backups/questions-game-v1/wearable-20261222.7ecde8ab2525fef8218ef9d6c1006883/pre-upgrade.tar.gz`。保留生产机私有材料，恢复或回退需结合已恢复的真实流量另行审查。原[操作单](../backend/deploy/1panel/UPGRADE.md)已归档。

## 数据和服务

- 从[邀请链接二次配置](invitation-configuration-deployment-20261222.md)升级，PocketBase 0.40.1，Linux AMD64。新镜像 `questions-pocketbase:0.40.1-wearable-20261222-amd64`，配置摘要 `sha256:538c61e79a1d92b20c61b32ec4b0af0dd1b39ba6177abf5f79eb822be7dd1037`。保留回环 8090、禁用自动迁移、唯一数据挂载及正式推送配置。
- 仅追加 [1797900000_wearable.js](../backend/pb_migrations/1797900000_wearable.js)。账本 31 → 32 条，项目迁移 23 → 24 条，集合 52 → 54 个，表 58 → 60 张。原 31 条迁移全字段摘要一致，SQLite 完整性正常。新增两张私有表和五个索引，定稿复查时 `game_wearable_profiles`、`game_wearable_activations` 均为 0 行。原停用邀请保持不变。
- 玩家端 [3 条接口](api/02-player-account-and-home.md#腕上星环)和管理端 [5 条接口](api/07-admin-operations-and-rewards.md#腕上星环)随镜像生效。匿名复核覆盖穿戴同步、玩家列表和档案详情 3 个读取入口。
- [腕上档案](../backend/pb_hooks/lib/wearable-profile.js)缺省为 `active`，同步返回 `enabled: true`，读取不建行。无需审批后重发后端或切换全局配置。无默认觉醒活动，按需[安排与撤销](wearable.md)。未创建生产档案、触发活动、发送通知或使用真实账号做业务写入。
- 本次未发布手机或手表安装包。华为 Wear Engine 审批、用户在手机主动开启及授权、真表通信与展示回执仍需分别验证。

## 制品和验证

- 功能和冻结发布材料见 `4fbdd4b`。目标镜像内 57 项源码输入与本地逐一核对。生产镜像配置、Compose 和账本与冻结计划及回执匹配。独立公网复核通过。
- Node 24.13.0、目标 AMD64 镜像、OpenSSL 校验和相邻鸿蒙与运营仓库联测共 241 项通过，0 跳过。加强旧库统计信息及变更清单验证后穿戴专项复测 5 项通过。镜像完成空库、认证、重启和离线恢复验证。
- 管理端本地测试通过 235 项。契约、改动范围 ESLint、生产构建及[隔离浏览器验收](wearable.md#首次接入与验证)通过。构建仍提示现有大分包。
- [后端 CI](https://github.com/sitkinYip/sitkin-pb-backend-management/actions/runs/51025238653)通过 237 项，失败 0 项，跳过 3 项。依赖 OpenSSL、运营页和鸿蒙检出的测试均在本机通过，本机还执行了穿戴配置及回执的鸿蒙解码子测试。CI 镜像和离线恢复演练通过。
- [管理端部署](https://github.com/sitkinYip/sitkin-pb-backend-management/actions/runs/51025238876)成功，235 项测试全部通过。首页、[腕上星环](https://vae.sitkin.top/wearable)和接口文档均返回 200，静态站全部 10 个构建文件与本地逐字节一致，入口加载 `index-rZa16d7n.js` 和 `index-DnRhYuSf.css`。主脚本包含穿戴路由和正式 API 地址。
- 部署后使用相同代码和目标镜像在隔离库复测保存、回读、手动模式、创建和撤销，通过 1440 和 390 像素宽度的页面检查。未在生产环境登录或执行写入验收。

## SHA256 核验值

| 对象 | SHA256 |
| --- | --- |
| 升级包 | `e9b35d55b94ad00b5a59ffcc9a3328922bb1c99965703ddd35474a35ab800464` |
| 冻结计划文件 | `97a5d1b6d831eef992cbde3d2699f52fcc2264a318f7fcb87c4a991949bc7d1f` |
| 计划规范 JSON | `16e01dc499a4e55fa9d4f1fe81f41f5b38d0ab747c3fd4821c56821eedeb8685` |
| 源码清单规范 JSON | `dc45b15524d18c13f05a673711b3b353e92dcdc77cb6711b90d4131fed9ebbb3` |
| 发布包 release.json | `a556f2b0f0491d5234e22f9d1baf8990b184500748f2b65bb08a45255dd0989c` |
| 执行器 | `c7c6e82a2e3bae2a505ef99ca0eb9673994b75a0dd5cfb6644cd43769eb62a06` |
| 原始操作单 | `529eb22e93dbe780a638be1c28ca0e259c333908e8d65ebd1ba61a68c25f5808` |
| 迁移允许差异清单 | `ff48bd26d48c29d260aa332c8209c9a3fd10766477d40993881364dccf065e7f` |
| 生产 Compose | `b451c14cffec3242acde794af7972d61f583c4babfabfadd7a993ccb0bd41cd0` |
| 备份归档 | `68948b0a6e1b0e390644883b6623ba03728c11703b551098758ece5c47e1ba4d` |
| 备份文件清单 | `1237b79d990b14f661daa58d5fec8fe703e9a1b439403f82086cf0e154c8080f` |
| 恢复验证报告 | `a170d0bf09bd0aa32895e9bc56e7e0c457a3d7b46076e5aa54c0560e739c0589` |
| 正式迁移验证报告 | `ff04621eade75f25b8a829686248639ef3d976eea891b70e1ae473b51e7291c4` |
| 正式迁移账本 | `849594d075319ad63002ddc04aaaad892f4213f63ef0cdd6100585aa0502c601` |
| 定稿报告 | `64e9fd6845d3a92b344ce6d6ce8ed5c528e4d0ccf4a9868564b06c79bd4ad04f` |
| 根 release.json | `5f76965425fd61daae8e00befe4dbcd2fb9fa1b27419a79082e345915a6459ff` |
| 根 SHA256SUMS | `423bba00b0722c8a33be3f279b780328bf176bd830a8dc1200ef8108fef6af7e` |
| 事件链末端 | `accc5b5bf8b41874bf5decdb1ee070faac68fca758b3e15cffd8bb1ad6c2d2a0` |
