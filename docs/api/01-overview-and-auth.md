# 总览、认证与公共协议

本文档说明 Starward 游戏后端的基础接入方式、认证规则、错误结构、幂等与并发控制，以及公开只读和维护专用端点。

## 基础接入信息

| 项目 | 说明 |
| --- | --- |
| 线上根地址 | `https://api.sitkin.top` |
| 业务接口前缀 | `/api/questions/v1` |
| 后端运行时 | PocketBase `0.40.1`（原生 JS hooks + SQLite 事务） |
| 编码格式 | 请求与响应默认 `application/json; charset=utf-8`；头像上传使用 `multipart/form-data` |
| 请求体上限 | `/api/questions/v1/*` 常规路由 `2,500,000 B`；`DELETE /admin/home-letters*` 为 `16,384 B`；`POST /push/revoke` 为 `2,048 B`；`POST /api/questions/maintenance/admin-owner` 为 `1,024 B` |

## 认证与账号隔离

服务端使用独立认证集合区分不同身份，调用方必须在请求头携带：

```http
Authorization: <PocketBase Auth Token>
```

> 注意：不要添加 `Bearer ` 前缀；PocketBase 认证校验直接读取原始 Token。

| 账号集合 | 用途 | 可访问接口范围 |
| --- | --- | --- |
| `game_players` | 玩家账号 | `/api/questions/v1/me*`、`home`、`assignments*`、`rewards`、`notifications*`、`mailbox*`、`home-letters*` |
| `game_admins` | 后台业务管理员 | `/api/questions/v1/admin/*`（按 `auditor` / `operator` / `superadmin` 细分子权限） |
| `_superusers` | PocketBase 系统超级管理员 | 仅用于受保护运维脚本与 `/api/questions/maintenance/admin-owner`，不可登录业务管理后台 |

身份与会话规则：

- 密码登录返回的 JWT 包含以秒为单位的签发时间 `iat` 和过期时间 `exp`。玩家有效期为 30 天（`2592000` 秒），后台管理员仍为 24 小时（`86400` 秒）。有效期从签发时起算，不随访问自动延长。升级前签发的令牌仍按原 `exp` 到期，可能没有 `iat`。
- 玩家自行改密、管理员重置玩家密码或停用玩家后，原令牌立即失效，重新启用账号也不会恢复旧令牌。失效令牌返回 `401 AUTH_REQUIRED`；身份仍可验证但账号已停用时返回 `403 ACCOUNT_DISABLED`。
- 玩家首次登录或被重置密码后 `mustChangePassword = true`，除 `GET /me`、`PATCH /me/profile`、`POST /me/change-password`、`POST /me/push/unregister` 外，其余玩家接口返回 `403 PASSWORD_CHANGE_REQUIRED`。
- 管理员修改密码、被调整角色或账号停用时，服务端会刷新 `tokenKey`，旧会话立即返回 `401 AUTH_REQUIRED`。
- 全部 `/api/questions/v1/admin/*`、`/home`、`/home-letters/*`、`/mailbox/*`、`/minigame/start` 及小游戏提交响应均设置 `Cache-Control: private, no-store`。公开短链邀请函设置 `Cache-Control: no-store`。

## 公共协议与约束

### 统一错误格式

业务自定义路由出错时返回统一 JSON 结构：

```json
{
  "error": {
    "code": "INVALID_INPUT",
    "message": "字段格式不正确"
  }
}
```

常见错误码：

| HTTP 状态 | `error.code` | 含义 |
| --- | --- | --- |
| `400` | `INVALID_INPUT` | 参数缺失、字段超限、未知字段或业务校验未通过 |
| `400` | `INVALID_PASSWORD` | 原密码验证失败 |
| `401` | `AUTH_REQUIRED` | 未登录、账号集合不匹配或登录状态已失效 |
| `403` | `ACCOUNT_DISABLED` | 账号已停用 |
| `403` | `PASSWORD_CHANGE_REQUIRED` | 玩家须先完成首次改密 |
| `403` | `FORBIDDEN` | 当前管理员角色无权执行该操作 |
| `404` | `NOT_FOUND` | 记录、路由或未解锁内容不存在 |
| `409` | `IDEMPOTENCY_CONFLICT` | 同一命令的 `requestId` 被复用于不同请求内容 |
| `409` | `EDIT_CONFLICT` / `VERSION_CONFLICT` / `ROLE_CONFLICT` / `PROFILE_CONFLICT` | 乐观并发版本不一致，需刷新后核对 |
| `409` | `BACKEND_NOT_READY` | 目标集合尚未完成数据库迁移 |
| `429` | `RATE_LIMITED` | 触发服务端频率限制 |
| `500` | `INTERNAL_ERROR` | 未捕获的服务端异常（已脱敏，不暴露堆栈） |

### 幂等命令（`requestId`）

大多数写操作通过服务端事务与 `game_command_receipts` 保证幂等：

- `requestId` 为必填非空字符串（最长 100 字符），按「操作人集合 + 操作人 ID + 命令名 + requestId」唯一定位。
- 相同 `requestId` 与相同规范化请求体重试时，直接返回首次执行的回执结果，不重复扣减、发奖或写审计。
- 相同 `requestId` 提交不同请求体时，返回 `409 IDEMPOTENCY_CONFLICT`。
- 改密类接口不走幂等命令，客户端不得自动重试。

### 时间、密码与链接格式

- **时间字符串**：接口传入的日期时间必须包含显式时区（`Z` 或 `±HH:MM`），例如 `2026-12-10T10:00:00+08:00`；服务端统一规范为 UTC ISO-8601 返回。空字符串或省略通常表示不限制（各接口另行说明）。
- **密码规则**：长度为 `10～71` 个字符，且 UTF-8 编码不超过 `72` 字节。
- **安全链接**：仅接受 `http://` 或 `https://` 完整 URL（最长 4000 字符；首页信链接最长 2000 字符）；部分字段允许站内相对路径（以单 `/` 开头且不含 `\`）。

---

## PocketBase 原生依赖接口

以下接口由 PocketBase 内置提供，被玩家端与管理端直接调用。

### GET `/api/health` — 服务健康检查

无需认证，用于探活与部署只读验收。

- **响应**：HTTP `200`，返回 `{ "code": 200, "message": "API is healthy.", "data": {} }`。

### POST `/api/collections/game_players/auth-with-password` — 玩家登录

无需认证。限速规则参考：每 IP 每分钟 30 次。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `identity` | `string` | 是 | 玩家登录账号（建议客户端先 `trim().toLowerCase()`） |
| `password` | `string` | 是 | 登录密码 |

**响应**

返回 `{ "token": "<jwt>", "record": { "id": "...", "account": "...", ... } }`。登录成功后客户端应立即调用 `GET /api/questions/v1/me` 回源校验激活状态与 `mustChangePassword`。

### POST `/api/collections/game_admins/auth-with-password` — 后台管理员登录

无需认证。限速规则参考：每 IP 每分钟 20 次。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `identity` | `string` | 是 | 管理员登录账号（小写） |
| `password` | `string` | 是 | 登录密码 |

**响应**

返回 `{ "token": "<jwt>", "record": { "id": "...", "account": "...", "displayName": "..." } }`。随后必须调用 `GET /api/questions/v1/admin/me` 确认账号状态与角色。

### POST `/api/files/token` — 获取受保护文件短期访问令牌

需携带有效玩家或管理员 Token。用于拼接读取受保护的玩家头像文件地址：

```http
GET /api/files/game_players/{recordId}/{avatarFilename}?token={fileToken}
```

- **响应**：`{ "token": "<short-lived-file-token>" }`。登出或切换账号时须丢弃旧文件令牌。

---

## 公开只读接口

### GET `/api/questions/v1/invitations/{code}` — 解析公开短链邀请函

无需认证。用于 `starward.sitkin.top` / `starward.sitkin.cn` 邀请落地页读取展示文案与预填信息。响应头固定包含 `Cache-Control: no-store`。

**路径参数**

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `code` | `string` | 是 | 6～32 位短码，仅含 `A-Za-z0-9_-` |

**响应（`PublicInvitationView`）**

```json
{
  "code": "AbCd1234Ef",
  "revision": 4,
  "loginRevision": 2,
  "fieldSources": {
    "account": "cloud", "assignmentId": "cloud", "letterId": "cloud",
    "theme": "cloud", "to": "cloud", "title": "cloud",
    "note": "cloud", "meta": "cloud", "cta": "cloud"
  },
  "theme": "aurora",
  "to": "星旅人",
  "title": "赴星之约邀请函",
  "note": "欢迎开启本次探索旅程",
  "meta": "2026 年冬 · 现场活动",
  "cta": "前往开启",
  "account": "player_001",
  "assignmentId": "abc123456789012",
  "letterId": "letter123456789"
}
```

字段说明：

- `theme`：`"aurora" | "letter" | "frost"`。
- `fieldSources` 给出全部九项来源。cloud 使用当前有效值，off 采用默认值，link 使用链接所带值。固定账号、任务和信件必须与非空有效值一致。有效值为空时跳过，禁止回退到旧值。
- `revision` 和 `loginRevision` 为正整数。仅后者与卡内版本一致且账号有效时才能预填本地密码。旧版含密短码缺版本时舍弃密码。
- `account` 只在启用预填、关联玩家有效且固定账号未变更时返回小写账号，否则为空串。
- `assignmentId`：仅在关联任务未取消、所属场次为 `published`，归属一致且尚未到期或已经完成时返回任务 ID，否则为空字符串 `""`。
- 仅在关联信件已发布时返回 `letterId`，其余情况为空串。上面的标题、寄语等文案来自邀请函。读取信件正文、标题、媒体或音频须登录并访问单封信接口。匿名解析不携带登录凭据。
- 云端直达链接为 `/nfc/invite?v=1&code=<code>`，网页短链仍用 `/invite?id=<code>`。App 以本次解析得到的账号、任务及信件为准，改绑后无需重写卡片。
- 邀请函不存在、已停用（`disabled`）或短码格式无效时统一返回 `404 INVITATION_NOT_FOUND`。

---

## 系统维护接口

### POST `/api/questions/maintenance/admin-owner` — 首次激活业务超级管理员

- **鉴权**：仅限 PocketBase `_superusers` 令牌，请求体上限 `1,024 B`。
- **用途**：配合维护脚本 `backend/scripts/activate-admin-owner.mjs` 在单一事务内为初始业务管理员绑定 `superadmin` 角色并刷新其 `tokenKey`。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `account` | `string` | 是 | 仅接受固定目标账号 `sitkin_admin` |
| `expectedId` | `string` | 是 | 已核对的 `game_admins` 记录 ID（最长 32 字符） |

**响应**

```json
{
  "account": "sitkin_admin",
  "id": "adm000000000001",
  "role": "superadmin",
  "changed": true
}
```

- 重复为同一已授权账号执行返回 `changed: false`。
- 目标状态不符返回 `409 ACCOUNT_MISMATCH`；已有其他超管返回 `409 OWNER_EXISTS`；目标已有其他显式授权返回 `409 ROLE_CONFLICT`。
