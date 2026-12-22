# Starward 接口文档索引与发布指南

本目录维护 `sitkin-pb-backend-management` 后端的全部 HTTP 接口文档，作为 Git 仓库与管理后台「接口文档」（`/api-docs`）模块的唯一事实源。后端路由以 `backend/pb_hooks/` 为准，共享类型以 `backend/contracts/game.ts`、`backend/contracts/progress-watch.ts` 与 `backend/contracts/wearable.ts` 为准。

## 分类目录

| 分类 | 文件 | 适用对象 | 涵盖内容 |
| --- | --- | --- | --- |
| 总览、认证与公共协议 | [01-overview-and-auth.md](01-overview-and-auth.md) | 基础与公共 | 根地址、Token 鉴权、统一错误结构、幂等与并发版本、原生登录与文件令牌、公开短链邀请函、首次超管激活 |
| 玩家账号、首页与来信归档 | [02-player-account-and-home.md](02-player-account-and-home.md) | 玩家端 | 资料与改密、首页聚合、首页信回执、奖品列表、通知与已读、来信归档、腕上档案与展示回执 |
| 玩家场次、答题与 H5 小游戏 | [03-player-gameplay.md](03-player-gameplay.md) | 玩家端 | 场次列表与详情、首次入场、H5 小游戏开局签票、判题与提交、已解锁叙事正文 |
| 鸿蒙推送、订阅与进度观察 | [04-push-and-progress-watch.md](04-push-and-progress-watch.md) | 基础与公共 | 设备注册与解绑、账号级旅途订阅、跨账号进度订阅、管理端推送范围与进度授权 |
| 后台账号、权限与审计 | [05-admin-accounts-and-audit.md](05-admin-accounts-and-audit.md) | 管理端 | 管理员资料与改密、后台账号与角色管理、全量运营目录与能力位、只读审计日志 |
| 题库、场次、叙事与小游戏库 | [06-admin-content-and-minigames.md](06-admin-content-and-minigames.md) | 管理端 | 题库与通用线索、场次编排与线上微调、信件与祝福、H5 小游戏版本台账 |
| 玩家运营、场次下发与奖品投放 | [07-admin-operations-and-rewards.md](07-admin-operations-and-rewards.md) | 管理端 | 玩家创建与干预、等级设置、场次下发与现场控制、奖品核销、通知/首页信/短链邀请函、腕上星环配置与觉醒管理 |
| 专属头衔与通用扩展配置 | [08-admin-extra-config-and-titles.md](08-admin-extra-config-and-titles.md) | 管理端 | 专属等级头衔、扩展字段定义、配置分页查询/影响预览/下发/批次撤销与生效排查 |

## 编写与排版规范

1. **单一事实源**：接口文档只在 `docs/api/` 维护。管理端在 `src/pages/api-docs/catalog.ts` 直接以 Vite `?raw` 静态引入，不写入 PocketBase 数据库，也不维护第二份副本。
2. **文件与标题层级**：
   - 文件首行使用 `# 分类标题`（管理端渲染时自动剥离首行 H1 并在文档头部统一渲染为 H2，保持整页唯一 H1）。
   - 业务分组使用 `## 分组名称`。
   - 每条具体接口统一使用三级标题，格式为 ``### METHOD `/完整路径` — 简短说明``（例如 ``### GET `/api/questions/v1/me` — 获取当前玩家资料``）。管理端会自动解析该格式，生成方法徽章、路径复制按钮、右侧锚点目录和跨文档检索索引。
3. **必备内容与中文文风**：
   - 每条接口交代清楚鉴权角色、幂等/并发版本要求、查询或请求字段（含类型、必填、长度或数值边界）、响应结构与关键错误码。
   - 遵循自然、克制的技术文档表达：直接说明条件、范围和结果，不堆砌空泛铺垫、宣传语或装饰性表情符号；代码、路径、字段名与枚举使用行内代码，表格保持列义明确。
4. **安全脱敏边界**：文档只使用虚构账号、占位 ID 与示例数据，严禁写入真实密码、Token、柜码、服务器凭据或真实玩家信息。
5. **新增分类流程**：如需新增第 9 个分类，先在 `docs/api/` 新增按编号命名的 `.md` 文件，再在 `src/pages/api-docs/meta.ts` 注册元数据并在 `src/pages/api-docs/catalog.ts` 添加 `?raw` 导入，最后同步补充本页分类目录表。

## 兼容边界与动态发布流程

### 跨层兼容性

| 运行组合 | 行为 |
| --- | --- |
| 任意玩家端 + 当前后端 | 无任何影响，本次改动不触碰后端 hooks、集合或玩家端协议 |
| 新管理端 + 任意版本后端 | `/api-docs` 为纯前端只读页面，不新增后端 API 依赖，不影响其他业务页 |
| 后端新增或修改接口后 | 须在同一轮改动更新 `docs/api/` 并随管理端静态发布同步上线 |

### 本地修改与发布步骤

1. **编辑文档**：修改 `docs/api/` 下的对应分类 Markdown 文件。
2. **本地校验**：在仓库根目录运行完整管理端检查（`pnpm test:admin` 会自动核对文档结构、锚点解析、权限与路由覆盖）：

   ```sh
   pnpm test:admin
   pnpm exec tsc --noEmit
   pnpm check:contracts --admin-only
   pnpm build
   git diff --check
   ```

3. **提交并推送**：按仓库规范提交中文 commit 信息并推送到 `main`（如 `docs: 更新首页信接口文档` 或 `feat: 新增后台接口文档模块`）。
4. **自动发布与核对**：`push main` 自动触发 `.github/workflows/deploy.yml`，完成测试、协议检查、线上只读 API 探测和构建后上传 `dist/` 至 `https://vae.sitkin.top/`。本次发布**不更新 PocketBase 容器，不运行数据库迁移**。上线后访问 `https://vae.sitkin.top/api-docs`，核对分类切换、搜索跳转与深浅色主题显示即可。
