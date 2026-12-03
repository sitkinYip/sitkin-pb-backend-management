# 后台账号管理发布记录

2026-12-03 北京时间 12:52，后台账号版本完成镜像切换，恢复业务流量。管理端提交 `b164b2ca9aa552614c9cc35b46b014f70d539877` 已部署。线上 JS、CSS 均与该提交的正式构建逐字节匹配。 [静态部署](https://github.com/sitkinYip/sitkin-pb-backend-management/actions/runs/47038704746) · [后端 CI](https://github.com/sitkinYip/sitkin-pb-backend-management/actions/runs/47038704581)

## 生产制品

12:58:46 完成 FINALIZE，`recorded` revision 15。独立 status 与 preflight 均通过。生产运行核验为同一健康容器、零重启、10 项匿名认证探针通过，迁移账本共 20 条、集合 44 个、数据表 49 张。

| 项目 | 核验值 |
| --- | --- |
| 源镜像 | `questions-pocketbase:0.40.1-mailbox-archive-20261202-amd64` |
| 源镜像 config digest | `sha256:7700e00e73011e93b16c18518e67847b923dca26033d2f4331c88e6b7fea882d` |
| 目标镜像 | `questions-pocketbase:0.40.1-admin-accounts-20261203-amd64` |
| 目标镜像 config digest | `sha256:1d871287b37e470b4b8118363164090ab3ea25d6c25cb09a5dfdb16cfe1474f6` |
| 源 Compose SHA256 | `44c536dcaf0cc54e5a009e3e8d8c4650c60482f8316e6e0b0730ae978a4a97ae` |
| 目标 Compose SHA256 | `6fcab7db16fc01660b65249a22c156d5945bafda4a2738e69ae3dd8040a124e6` |
| 升级包 SHA256 | `eed7a03f67700cd16bc2ea71806ec7c31907b4903087041a73c3dbe4d98e52b7` |
| 冻结源码清单 SHA256 | `72a18f6655edc9eb9ad9497b0f199686f543cb33bdb7db2ed2374d99d2d5e917` |
| 静态 JS SHA256 | `d1badf00214c42a54618a292c8b7e76fe29c47fde0ce0607316789bde872666d` |
| 静态 CSS SHA256 | `fe0af051067fe42133ad289f5a72942b2aba0831dd8fdf5d675b091de2d2c44d` |
| 根 release.json SHA256 | `ce3b2aee44c11b5ad53c1f8eb1e959d1a9a41f38ad1abfb5d66765183fcf2b88` |
| 根校验清单 SHA256 | `39480e00e0280775c5258bf6c8b8b4bd5b121d841afded0d3f073763572f7545` |
| 最终发布报告 SHA256 | `2f83aaafc45d0a44f7e9277fe13b5365d6d718f9677c91668e7255654f3aefae` |
| 备份证据 SHA256 | `26e322ca9581f282f03ce37212a5925ad8c721d974dee1f56181d82e4e217aeb` |

生产迁移 `1796256000_admin_access.js` 新增私有授权表。备份和隔离恢复演练已通过。迁移完成时授权表为空，既有账号保留运营角色。切换保留原 Push 配置及只读密钥挂载。

## 功能验收

12:59:18，受保护的维护接口为线上已有的 `sitkin_admin` 完成首次授权。按授权前核对的记录 ID 回读，账号为 `active`，业务角色为 `superadmin`，修订号为 1。会话密钥已轮换，该账号使用原密码重新登录。管理员改密规则已回读确认为启用，每分钟 5 次。

从正式站点匿名访问 `/profile` 和 `/admin-accounts` 均显示登录页面。生产业务写入为指定账号的角色授权。创建新账号和实际修改密码的交互验收使用隔离账号。

隔离 PocketBase 验证了历史账号兼容、首次授权、同名并发创建、按角色访问、旧会话失效、密码变更、审计脱敏，以及恢复副本重启后权限持久化。浏览器从登录页面完成了创建审计员、改名、改密、调整为运营管理员和重新登录，覆盖五种宽度的深浅主题。

回退涉及受限账号时，先按[后台账号与权限](admin-accounts.md)处理旧版本的权限兼容性。原库备份和新写入分别保留。
