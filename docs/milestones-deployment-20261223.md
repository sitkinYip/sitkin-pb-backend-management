# 2026-12-23 独立纪念日与年度倒数生产发布记录

2026-12-23 13:18:34 +08:00，`milestones-20261223` 完成定稿，状态为 `recorded` revision 15。13:20:58 管理端上传成功。[纪念日](https://vae.sitkin.top/milestones)可按玩家配置多条日期、公历和农历年度倒数。[腕上星环](https://vae.sitkin.top/wearable)保留档案、图标和配色配置。服务端无需再开全局开关。

用户要求先推送本轮代码，再直接发布后台。鸿蒙 `8f01c44` 已推送到主线。后台功能 `6be6cf2` 和最终发布材料 `09a7199` 先推送到发布分支，后端核验后才推送管理端 `c6eb80a` 到主线。此次仅维护 `questions-game-v1` 和管理网页。

## 发布过程

| 北京时间 | 核验结果 |
| --- | --- |
| 13:15:51 | 包校验和隔离启动完成，`prepared` revision 1。旧容器健康且零重启。 |
| 13:16:48 | 停止目标容器，确认无数据库占用，备份完整数据、Compose 和版本材料。 |
| 13:17:01 | 归档 5,874,630 字节，解压保真、SQLite 完整性、恢复副本迁移与两次启动通过，`backup-verified` revision 4。 |
| 13:17:16 | 正式库按序执行两条迁移各一次，结果与演练一致，`production-migrated` revision 8。 |
| 13:17:30 | 启动新容器。距旧容器停止约 42 秒，未精确测量外部请求不可用时长。 |
| 13:18:18 | 同一容器连续 3 次健康成功，零重启，`verified` revision 12。 |
| 13:18:34 | 写入根清单和报告，定稿后复查回执、独立盘点和迁移账本，未发现阻塞或未决标记。专用维护连接已关闭。 |
| 13:20:58 | [管理端工作流](https://github.com/sitkinYip/sitkin-pb-backend-management/actions/runs/51255113672)上传成功。235 项测试、契约检查、只读 API 探测及生产构建通过。 |
| 13:22:00 | 办公网络域名放行后，本机独立复测健康 200、26 项匿名请求 401。首页、纪念日、腕上星环及接口文档均返回 200，10 个线上文件与本地构建逐字节一致。 |

## 数据和兼容性

- 从[腕上星环](wearable-deployment-20261222.md)升级到 `questions-pocketbase:0.40.1-milestones-20261223-amd64`，配置摘要 `sha256:346df40729d2c4c825e3b392453abad8bb97b0bd0c8cf5956d96d365e4274362`。保持 PocketBase 0.40.1、Linux AMD64、回环 8090、禁用自动迁移、原有数据挂载和正式推送配置。
- 追加[独立纪念日](../backend/pb_migrations/1797910000_milestones.js)和[年度倒数规则](../backend/pb_migrations/1797920000_milestone_repeat.js)。账本 32 → 34，项目迁移 24 → 26，集合 54 → 56，表 60 → 62。原有 32 条账本记录全字段摘要一致。新增两个私有集合与四个索引，符合[固定清单](../backend/deploy/1panel/allowed-delta.milestones.json)。
- 原腕上档案为 0 行，无历史日期需要导入。归属与内容核验通过。定稿时 `game_milestone_calendars` 和 `game_milestones` 均为 0 行。未登录生产账号、创建玩家配置、发通知或做业务写入验收。
- [玩家读取](api/02-player-account-and-home.md#纪念日)和[管理配置](api/07-admin-operations-and-rewards.md#纪念日)已上线。[兼容矩阵](milestones.md#兼容矩阵)说明旧端的日期投影和旧表单保护。自建日期、背景和样式保留在手机。此次未分发手机或手表安装包，华为审批与真表端到端联调仍待完成。

## 构建与验证

- 本地首次镜像检查发现两份工作区源码仅所有者可读，且 Docker 默认输出镜像索引，未通过离线恢复和出包校验。按 Git 提交重新导出干净上下文，使用单平台 `docker build --platform linux/amd64 --provenance=false --load` 构建。只读预检还发现旧计划沿用了上上次 Compose 摘要。对照上次定稿材料和本次盘点修正后重新出包。上述问题均在上传前解决。
- 最终包内 61 项输入与本地源码一致。Node 24.13.0、OpenSSL、鸿蒙与运营仓库联测 249 项全部通过，无跳过。目标镜像的空库迁移、认证、重启和离线恢复演练通过。[后端 CI](https://github.com/sitkinYip/sitkin-pb-backend-management/actions/runs/51255113655)通过 245 项，失败 0 项，环境相关的 3 项跳过，已在本机覆盖。
- 管理端本地测试 235 项通过，契约、循环规则和腕上图形同步检查、改动范围 ESLint、类型检查及构建通过，保留原有大分包提示。[隔离浏览器验收](milestones.md#2026-12-23-年度倒数验证)复测元旦、春节、保存回读、移除与多宽度布局。线上入口加载 `index-Bky7Tamz.js` 和 `index-B00XHANs.css`。

## 备份和回退

生产私有备份归档位于 `/opt/1panel/backups/questions-game-v1/milestones-20261223.7da7e19b4288425d83e2a2df0ca4929c/pre-upgrade.tar.gz`，已复核文件大小和 SHA256。保留[操作单](../backend/deploy/1panel/UPGRADE.md)和冻结材料。服务恢复流量后，优先前向修复。若需回退，先评估新日期数据及旧版读取行为，保留加性结构和新写入。禁止执行迁移回退或用旧快照覆盖现库。

## SHA256 核验值

| 对象 | SHA256 |
| --- | --- |
| 升级包 | `e9f317a89c787e97e2ed09d507750cd97c9b88bc3c08837f341b12edb584618d` |
| 冻结计划文件 | `92d466b088859a0d5fd6ef4b74f38901afe9242de86313c29693c1b072c6b41c` |
| 计划规范 JSON | `6ab6f9db05cd61688297179bd8fec4ae9f39e55c2ebde6c38aa6d3633132af51` |
| 源码清单规范 JSON | `5703b0ee14efe36e26c30603cae0da8bf6040b5379a0210abf9ab40da8117b86` |
| 发布包 release.json | `dd42a93e3222327d0f7e91433b46bd86ed14559922a21b64e9e1bc3371e5217c` |
| 执行器 | `4d1475987e9b19e5a4bbcb203120c5d240d67ecebf8bb301a595302abf53888c` |
| 原始操作单 | `fdad986c9ad1576dfe0acb69720d99516d0eacefb00e1bad371f616e41757795` |
| 迁移允许差异清单 | `c69b4ff2143551029c2ac5f6439e29d43d00f6eb89f037dde6d4f3f21a7ca743` |
| 生产 Compose | `2cc51ce11bea6e6bfa666648a6497e3b4a5aa6198881fc90eb4098f2b49fea05` |
| 备份归档 | `61beec1e9cdd32fe069737673cbdd7208d4f7ff5a2e34e17ddcd593ce8019da4` |
| 备份文件清单 | `35c3aab1be6c9b55d9088cbe5494d598658a4a9e196232e0f629dcf672e691a0` |
| 恢复验证报告 | `3a2a54e0fbe23d7fb60537b099352b1b18e94cb5b7f28bad0ef6c50ee4e05e29` |
| 正式迁移验证报告 | `78867adb6fa34d4b5bbaa8d6e93cc97eb1e6449520fc2218a0387df4ab73bb55` |
| 正式迁移账本 | `3f9ce7f84a11d98b5f3f619c970315eb1dfa4d49a9b832c558cb66a05eda3b0d` |
| 定稿报告 | `407105019b38ecb430f53ed0e94c0dbeb5824c2b70845f78e518e9b8bab958aa` |
| 根 release.json | `e956265daa8ce4c5a3beb2be76afd1a22d3c37a3c7357d10469d366f399b0ad1` |
| 根 SHA256SUMS | `23bd5abc73f09070294b2e8c848191d2acf5844fc38c9e28b017c6fc3763251b` |
| 事件链末端 | `f41e406b08e5ae62a1f4f49285c6bb410b7ec4b747753812bb13ecc7c0f2108b` |
