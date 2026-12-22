# 2026-12-22 邀请链接二次配置生产发布记录

2026-12-22 14:31:14 +08:00，`invitation-configuration-20261222` 已定稿为 `recorded` revision 15。直达应用和定制邀请网页共用短码，可按字段选来源并编辑原码。保留原有 1 条停用邀请，未发卡、启用邀请或发送通知。

本次只维护 `questions-game-v1`。用户分别批准只读盘点、上传和隔离启动、维护窗口与副本演练、一次正式迁移、镜像切换和定稿。下表时间均为北京时间。

| 时间 | 操作及证据 |
| --- | --- |
| 14:27:04 | 上传校验成功，隔离启动完成。`prepared` revision 1。原容器健康，零重启，无启用邀请 |
| 14:28:05 | 仅停止目标容器，核对没有其他进程占用正式库，完整备份数据和匹配版本材料 |
| 14:28:18 | 备份归档 5,868,565 字节。独立解压、文件清单、SQLite 完整性、迁移和两次启动通过。`backup-verified` revision 4 |
| 14:29:25 | 正式库只执行一次前向迁移，结果与副本一致。`production-migrated` revision 8 |
| 14:30:04 | 新容器启动。原容器停止至新容器启动约 1 分 59 秒，包含两次人工确认。14:30:06 外部 HTTPS 健康已返回 200 |
| 14:30:51 | 同一容器 3 次不同且连续成功的健康探针，零重启。20 项匿名接口均为 401，结构与未激活条件通过。`verified` revision 12 |
| 14:31:14 | 根清单和报告定稿。`recorded` revision 15，没有未决动作、阻塞或活动标记 |
| 14:31:26–14:31:35 | 复查状态、预检结果和发布回执，再次只读盘点，独立核对镜像、根文件、Compose、受控挂载、账本和认证边界。专用连接已关闭 |

备份归档保留在 `/opt/1panel/backups/questions-game-v1/invitation-configuration-20261222.07a8c995ac4595d72f5720afb34fff3c/pre-upgrade.tar.gz`。完整材料和状态保存在生产机私有目录，仓库仅登记非敏感证据。业务恢复后不得以停服备份覆盖新数据。若有异常，先保留现场，再独立审批前向修复或镜像回退。

## 数据和运行状态

- 由 [R2](nfc-home-letter-delivery-deployment-20261222.md) 升级，仍为 PocketBase 0.40.1，Linux AMD64。源镜像 `questions-pocketbase:0.40.1-nfc-home-letter-delivery-20261222-r2-amd64`，配置摘要 `sha256:caeae6fac7b4083a1da337707f9c6895f2950a12492a9cbd83acc604a4194be0`。
- 新镜像 `questions-pocketbase:0.40.1-invitation-configuration-20261222-amd64`，配置摘要 `sha256:f1529da02c1707e800c550a2b080b3501ed4b2689cfd199234cf4a7b089d7358`。Compose 仅替换镜像，保留回环端口、关闭自动迁移及原推送环境和只读密钥挂载。恢复演练无外网或正式推送凭据。
- 迁移仅追加 `1797380300_invitation_configuration.js`，共 31 条账本，其中 23 条项目迁移。52 个集合，58 张表。30 条历史账本的全字段摘要、其他业务表、索引定义及 SQLite 统计均保留。
- `game_invitations` 的 15 个旧列逐行摘要相同。新增名称和固定账号均为空，两个版本为 1，九个来源按原值逐项校验。唯一一条邀请仍停用，异常关联为 0。退役码表为空，三个触发器的定义摘要均与冻结版本匹配。
- 外部只读检查正常。不存在的短码返回 404 和 `Cache-Control: no-store`。未登录生产账号、改密、执行真实玩家写入、制作或启用邀请。应用接收新参数和旧密码过期规则需配合新版鸿蒙，实体卡与正式包唤起另行验证。

## 制品与测试

- 功能提交 `cb57cd2`，冻结版本 `19ef0b3`。冻结源码清单含 54 项输入文件。首次本地导出为 OCI 索引，被出包器拒绝。改用单平台构建参数 `--platform linux/amd64 --provenance=false --sbom=false --load`，重新核对配置摘要和全部根文件系统层一致，完整镜像验证及两层校验通过。正式上传包为 19,786,605 字节。
- 本机使用 Node 24.13.0、Homebrew Python 和 Docker 运行 `node --test --test-concurrency=4 backend/tests/*.test.mjs`，指定目标 AMD64 运行环境、打开 OpenSSL 检查并关联鸿蒙与运营页检出目录。235 项全部通过。两次独立迁移、重启及 26 组数据和结构偏差验证覆盖旧邀请和索引统计。系统 Python 起初不能只读打开临时 WAL 数据库，切换到 Homebrew Python 后完成整套回归。
- [后端 CI](https://github.com/sitkinYip/sitkin-pb-backend-management/actions/runs/50990205320) 成功，232 项通过，3 项环境依赖用例跳过。本机已执行这些用例。[管理端发布](https://github.com/sitkinYip/sitkin-pb-backend-management/actions/runs/50990205139) 成功。管理端单测 235 项通过，已核对线上主要 JS 和 CSS。
- 鸿蒙 `fe3b06f` 已推送，仅签名预览真机验证。玩家 Web `4bf0247` 同步生成契约，定稿时 [CI](https://github.com/sitkinYip/questions-web/actions/runs/50988883893) 仍在运行。未触发正式客户端发版。
- [运营邀请页](https://github.com/sitkinYip/starward_operations/actions/runs/50989199457) `4b8c3a0` 已上传。两个站点 HTTPS 入口均通过。按已发布下载配置重建并逐站核对各 9 个文件，均逐字节相同。工作流最后检查明文 HTTP 时，`.cn/invite` 的 403 响应缺少 Referrer-Policy。独立 curl 复核两个站点各三条 HTTP 路径，均返回 403、无跳转且三个隐私响应头齐全。不同访问环境结果有差异，工作流仍失败，未改反向代理。

## SHA256 核验值

| 对象 | SHA256 |
| --- | --- |
| 升级包 | `f533773fc75cef0b09560d6448bf57c2cc573a614b101af7c030902e93d3c46f` |
| 冻结计划文件 | `296a3c918cd64166e14309cbb04599555ebd5615bc1ed1d5434bada95203d228` |
| 计划规范 JSON | `c25fbe754a9a993c2b6d0b1478dc151655cbb98b852694323ceba8aa5014e1c4` |
| 源码清单规范 JSON | `a8a17a64c837119457ca7d4457203b452848f7d5c5ea56c214bedffdf961b1b8` |
| 发布包 release.json | `4128b73389de4969fc2dea2c504b32866df631a1c69d1fe24228e75976a64e28` |
| 执行器 | `c7c6e82a2e3bae2a505ef99ca0eb9673994b75a0dd5cfb6644cd43769eb62a06` |
| 原始操作单 | `c339c9d8e8925dc2ed688b11f1f93d95c7d9e852e4e0e144c352b4ca5c2cad0d` |
| 迁移允许差异清单 | `6cd50d918eb3b5133877ce827d3a80cff1fcfe2cd9904f0840cc84fb02c98dbb` |
| 生产 Compose | `f775fa21d9fd340ad41f9e899c321eb0052d220a02d859b4d7cd0401ebda9485` |
| 备份归档 | `428f3e7d5dfc1500103fa030c6330549b743a2b5cdae41f899b3559d06fdaa0b` |
| 备份文件清单 | `c336b9366eefda31d190b6094447a1046369c4886189d1d79bc63ac49a02dde3` |
| 恢复验证报告 | `dafdff178a90aaa8dbb3349d69a690ee5d304412aae7c585633b59da7e3b3a1f` |
| 正式迁移验证报告 | `fa86e9c64f0e838bb77571de75a0865f70c0a819ba41d84ed1bfdbbb66dc6929` |
| 正式迁移账本 | `dcac5f7f2912ac49eac05092e5c8a49424c1ee9108baaedaa691dc65f1f165fb` |
| 定稿报告 | `236adaf8862503c823f2257c34dce2d464ff54fcdf8d1d677b9b674c01b78e98` |
| 根 release.json | `a29849fb4e060cbf738d41a021fd2fe5b65fa8d46588f8e5a211e358a65f98ac` |
| 根 SHA256SUMS | `25c66c6e6d22b3b4942648d7c8c509936ba7062454e1cdf57401ec39d5beda31` |
| 发布事件链头 | `719c1d911603072a246d20e95264f8350c0892b2a373ebd847b0f16735a41554` |
