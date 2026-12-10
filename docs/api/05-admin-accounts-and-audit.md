# 后台账号、权限与审计

本文档覆盖后台业务管理员的自助资料与改密、超级管理员账号角色管理、全量运营目录拉取，以及只读审计日志接口。所有 `/api/questions/v1/admin/*` 响应头均包含 `Cache-Control: private, no-store`。

## 角色权限矩阵

| 角色 | 说明 |
| --- | --- |
| `auditor`（审计员） | 可访问本人资料与改密、`GET /admin/audit` 与 `GET /admin/home-letters`（只读），不可访问其余运营接口 |
| `operator`（运营管理员） | 拥有全部业务运营与内容配置读写权限（无显式 `game_admin_access` 记录的历史有效管理员默认为 `operator`） |
| `superadmin`（业务超级管理员） | 拥有 `operator` 全部权限，外加后台账号列表、创建与角色分配权限 |

---

## 管理员自助接口

任意已启用 `game_admins` 账号（含 `auditor`、`operator`、`superadmin`）均可调用。

### GET `/api/questions/v1/admin/me` — 获取当前管理员身份与角色

- **鉴权**：`game_admins`。登录与会话检查时必须调用此接口，在单一查询快照内校验 `tokenKey`、`status` 与最新 `role`。

**响应（`AdminAccount`）**

```json
{
  "id": "adm000000000001",
  "account": "sitkin_admin",
  "displayName": "运营主管",
  "status": "active",
  "role": "superadmin",
  "revision": 1
}
```

### PATCH `/api/questions/v1/admin/me/profile` — 修改本人显示名称

- **鉴权**：`game_admins`。不允许额外字段。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `displayName` | `string` | 是 | 新显示名称（1～40 字符） |
| `expectedDisplayName` | `string` | 是 | 编辑前读取的显示名称，用于并发校验，不匹配返回 `409 PROFILE_CONFLICT` |

**响应**：返回更新后的 `AdminAccount`。有变更时写入 `update_admin_profile` 审计日志。

### POST `/api/questions/v1/admin/me/change-password` — 修改本人密码

- **鉴权**：`game_admins`。不允许额外字段；客户端不得自动重试。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `oldPassword` | `string` | 是 | 当前密码（1～72 字符） |
| `password` | `string` | 是 | 新密码（10～71 字符，UTF-8 ≤ 72 字节，不能与当前密码相同） |
| `passwordConfirm` | `string` | 是 | 确认新密码，须与 `password` 一致 |

**响应**：`{ "changed": true }`。修改成功后服务端刷新 `tokenKey` 并记录 `change_admin_password` 审计，所有设备上的旧令牌立即失效，须重新登录。

---

## 超级管理员账号管理

仅 `role === "superadmin"` 可调用，其余角色返回 `403 FORBIDDEN`。

### GET `/api/questions/v1/admin/accounts` — 分页列出后台管理员账号

**查询参数**

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `page` | `integer` | 否 | 页码，默认 `1`（`>= 1`） |
| `perPage` | `integer` | 否 | 每页条数，默认 `20`（`1～100`） |

**响应**

```json
{
  "items": [
    {
      "id": "adm000000000001",
      "account": "sitkin_admin",
      "displayName": "运营主管",
      "status": "active",
      "role": "superadmin",
      "revision": 1
    }
  ],
  "totalItems": 3,
  "page": 1,
  "perPage": 20
}
```

### POST `/api/questions/v1/admin/accounts` — 创建新后台管理员账号

- **鉴权**：`superadmin`。不允许额外字段。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `account` | `string` | 是 | 登录账号，3～32 位，以字母或数字开头，仅含 `a-z0-9._-`（服务端自动转小写，重复返回 `409 ACCOUNT_EXISTS`） |
| `displayName` | `string` | 是 | 显示名称（1～40 字符） |
| `role` | `"operator" \| "auditor"` | 是 | 仅可分配运营管理员或审计员，不可通过此接口创建 `superadmin` |
| `password` | `string` | 是 | 初始密码（10～71 字符，UTF-8 ≤ 72 字节） |
| `passwordConfirm` | `string` | 是 | 确认初始密码 |

**响应**：返回新创建的 `AdminAccount`，同步写入 `create_admin_account` 审计记录。

### PATCH `/api/questions/v1/admin/accounts/{id}/role` — 调整其他管理员角色

- **鉴权**：`superadmin`。不能修改自己的角色或目标为 `superadmin` 的账号（返回 `403 FORBIDDEN`）。不允许额外字段。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `role` | `"operator" \| "auditor"` | 是 | 目标角色 |
| `expectedRevision` | `integer` | 是 | 当前权限版本，不匹配返回 `409 ROLE_CONFLICT` |
| `reason` | `string` | 是 | 修改原因（1～200 字符） |

**响应**：返回更新后的 `AdminAccount`。角色实际变更时，服务端在同一事务内递增 `revision`、刷新目标账号 `tokenKey` 使旧会话失效，并写入 `change_admin_role` 审计日志。

---

## 全量运营目录与审计日志

### GET `/api/questions/v1/admin/catalog` — 获取全量运营目录与后端能力位

- **鉴权**：`operator` / `superadmin`。
- **用途**：供题库、场次、玩家、奖励、剧情、等级与小游戏库等管理页面拉取基础参照数据，并通过 `capabilities` 判断当前数据库迁移就绪状态。

**响应（`AdminCatalog`）**

```json
{
  "capabilities": {
    "playerTitles": true,
    "extraConfig": true,
    "minigameQuestions": true,
    "minigameLibrary": true
  },
  "players": [],
  "ranks": [],
  "questions": [],
  "sessions": [],
  "rewards": [],
  "narratives": []
}
```

字段要点：

- `capabilities`：标记对应扩展表是否已迁移；管理端据此决定启用或降级提示。
- `players`：在 `GamePlayer` 基础上附加 `status`（`"active" | "disabled"`）。
- `questions`：附带 `acceptedAnswers`、`fuzzyMatch`、`groupName`、`commonClueCount`、`usage`（线上/草稿引用与 `canEdit` / `canDelete`），小游戏题目包含 `minigame`（含 `minDurationMs`）。
- `sessions`：附带完整 `levels`、`clues`、`rewardRules`、`liveSettingsVersion` 与 `assignmentCounts`。

### GET `/api/questions/v1/admin/audit` — 查询后台操作审计日志

- **鉴权**：`auditor` / `operator` / `superadmin`（只读）。按 `-created,-id` 排序。

**响应**

```json
{
  "items": [
    {
      "id": "aud000000000001",
      "actor": "adm000000000001",
      "action": "publish",
      "entityType": "game_sessions",
      "entityId": "ses000000000001",
      "reason": "",
      "created": "2026-12-09 14:18:05.000Z",
      "safeDiff": {}
    }
  ]
}
```
