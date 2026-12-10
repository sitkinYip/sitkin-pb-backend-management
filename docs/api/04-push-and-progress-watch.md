# 鸿蒙推送、订阅与进度观察

本文档覆盖鸿蒙 Push 设备绑定、旅途动态订阅、跨账号答题进度订阅（玩家端）以及后台推送白名单与进度订阅授权（管理端）。

## 玩家设备绑定与解绑

### POST `/api/questions/v1/me/push/register` — 注册或刷新推送设备绑定

- **鉴权**：`game_players`（要求已完成首次改密）。
- **限制**：单玩家有效绑定上限为 20 台设备（超出返回 `409 PUSH_BINDING_LIMIT`），单次绑定有效期 30 天。不允许额外字段。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `installationId` | `string` | 是 | 安装实例标识，16～80 位 `[a-zA-Z0-9_-]` |
| `token` | `string` | 是 | 华为 Push Token，16～4096 位可见 ASCII 字符 |
| `profileId` | `string` | 是 | 匿名设备档位标识，16～64 位 `[a-zA-Z0-9_-]` |

**响应**

- 服务端总开关关闭或当前玩家不在推送允许范围内时：`{ "registered": false }`。
- 注册成功：`{ "registered": true, "revokeTicket": "48位随机解绑凭据" }`。同一账号与同一 `installationId`/`profileId` 轮换 Token 时保留原 `revokeTicket`；若 `profileId` 被另一台未更换 Token 的设备占用，返回 `409 PUSH_PROFILE_CONFLICT`。

### POST `/api/questions/v1/me/push/unregister` — 登录后解绑当前设备

- **鉴权**：`game_players`（允许 `mustChangePassword = true` 时调用）。
- **请求体**：仅允许 `{ "installationId": "..." }`。
- **响应**：`{ "registered": false }`（幂等，未绑定时也返回成功）。

### POST `/api/questions/v1/push/revoke` — 凭解绑票据匿名解绑设备

- **鉴权**：无需登录，使用独立 `revokeTicket` 能力认证。请求体上限 `2,048 B`。
- **用途**：玩家会话已过期、被服务端登出或切换账号时，客户端仍可安全撤销原设备绑定。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `installationId` | `string` | 是 | 16～80 位 `[a-zA-Z0-9_-]` |
| `revokeTicket` | `string` | 是 | 注册时颁发的 48 位字母数字票据 |

**响应**：`{ "registered": false }`（使用常量时间比对票据，不泄露绑定是否存在）。

---

## 玩家旅途订阅

### GET `/api/questions/v1/me/push/journey-subscription` — 读取账号级旅途订阅状态

- **鉴权**：`game_players`。

**响应（`GamePushJourneySubscription`）**

```json
{
  "scope": "personal_journey_v1",
  "subscribed": true,
  "pushEnabled": true,
  "revision": 2,
  "subscriptionApproved": true
}
```

- `subscriptionApproved` 反映服务端环境变量 `STARWARD_PUSH_SUBSCRIPTION_APPROVED` 是否已启用华为订阅消息权益。

### PUT `/api/questions/v1/me/push/journey-subscription` — 更新账号级旅途订阅

- **鉴权**：`game_players`。
- **幂等与并发**：使用 `requestId`（命令键 `push-journey-subscription`）与 `expectedRevision` 乐观锁。不允许额外字段。

**请求体（`GamePushJourneySubscriptionInput`）**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `requestId` | `string` | 是 | 幂等标识（最长 100 字符） |
| `scope` | `"personal_journey_v1"` | 是 | 固定范围标识 |
| `subscribed` | `boolean` | 是 | 是否订阅个人旅途动态 |
| `pushEnabled` | `boolean` | 是 | 是否开启系统推送（须满足 `subscribed = true`，且开启前服务端须已存在 `subscribed = true` 的确认记录，否则返回 `409 PUSH_JOURNEY_SUBSCRIPTION_CONFIRMATION_REQUIRED`） |
| `expectedRevision` | `integer` | 是 | 当前版本号（`>= 0`），不匹配返回 `409 PUSH_JOURNEY_SUBSCRIPTION_CONFLICT` |

**响应**：返回更新后的 `GamePushJourneySubscription`。状态变化时会丢弃该玩家队列中尚未发出的旧旅途投递任务。

### GET `/api/questions/v1/me/push/subscriptions` — 历史逐场订阅列表（已停用）

- **鉴权**：`game_players`。
- **说明**：逐场订阅已统一升级为账号级旅途订阅，调用固定返回 `409 PUSH_SUBSCRIPTION_SCOPE_CHANGED`。

### GET `/api/questions/v1/assignments/{id}/push-subscription` — 历史单场订阅读取（已停用）

- **鉴权**：`game_players`。先校验任务归属（不属于当前玩家返回 `404`），再返回 `409 PUSH_SUBSCRIPTION_SCOPE_CHANGED`。

### PUT `/api/questions/v1/assignments/{id}/push-subscription` — 历史单场订阅保存（已停用）

- **鉴权**：`game_players`。先校验任务归属，再返回 `409 PUSH_SUBSCRIPTION_SCOPE_CHANGED`。

---

## 玩家跨账号进度订阅

经后台授权后，玩家可查看指定另一位玩家在特定场次中的进度，并按需订阅答题动态推送。

### GET `/api/questions/v1/me/progress-watches` — 获取我被授权观察的场次列表

- **鉴权**：`game_players`。仅返回未撤销、未过期、目标玩家启用且场次为 `published`、任务未取消的记录，按 `expiresAt,id` 升序。

**响应（`ProgressWatchList`）**

```json
{
  "items": [
    {
      "id": "prw000000000001",
      "assignmentId": "asg000000000001",
      "playerName": "探索者",
      "title": "第一章 · 启程",
      "expiresAt": "2026-12-20T16:00:00.000Z",
      "status": "active",
      "subscribed": true,
      "pushEnabled": false,
      "eventKinds": ["correct", "completed"],
      "revision": 2
    }
  ]
}
```

### GET `/api/questions/v1/me/progress-watches/{id}` — 获取单条进度观察详情

- **鉴权**：`game_players`。授权失效、撤销或关联场次不可用时返回 `404 PROGRESS_WATCH_UNAVAILABLE`。

**响应（`ProgressWatchDetail`）**

```json
{
  "watch": { "...ProgressWatch" },
  "pushAvailable": true,
  "solved": 2,
  "total": 5,
  "currentPosition": 3,
  "completedAt": "",
  "recent": [
    {
      "id": "sub000000000001",
      "position": 3,
      "result": "incorrect",
      "submittedAt": "2026-12-10T01:20:00.000Z",
      "submittedAnswer": "B",
      "submittedOptionLabel": "向右转"
    }
  ]
}
```

- `recent` 最多返回最近 20 条正误提交（不含人工代通关）；仅 `result === "incorrect"` 时附带 `submittedAnswer`，单选题匹配到选项时附带 `submittedOptionLabel`。

### PUT `/api/questions/v1/me/progress-watches/{id}` — 保存进度订阅与通知开关

- **鉴权**：`game_players`。
- **幂等与并发**：使用 `requestId`（命令键 `progress-watch:{id}`）与 `expectedRevision`（`>= 1`）。不允许额外字段。

**请求体（`ProgressWatchCommand`）**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `requestId` | `string` | 是 | 幂等标识 |
| `expectedRevision` | `integer` | 是 | 当前版本号（`>= 1`），不匹配返回 `409 PROGRESS_WATCH_CONFLICT` |
| `subscribed` | `boolean` | 是 | 是否开启订阅；为 `true` 时 `eventKinds` 须非空；为 `false` 时 `pushEnabled` 须为 `false` 且 `eventKinds` 为 `[]` |
| `pushEnabled` | `boolean` | 是 | 是否开启系统推送；从未开启切到开启前，须先已保存相同 `eventKinds` 的订阅（否则 `409 PROGRESS_WATCH_CONFIRMATION_REQUIRED`），且服务端须满足 `pushAvailable`（否则 `409 PROGRESS_PUSH_UNAVAILABLE`） |
| `eventKinds` | `("correct" \| "incorrect" \| "completed")[]` | 是 | 订阅事件集合，不可重复 |

**响应**：返回最新 `ProgressWatchDetail`。

---

## 管理端推送设置与进度授权

以下接口均要求 `operator` 或 `superadmin` 权限。

### GET `/api/questions/v1/admin/push-settings` — 读取推送范围与运行状态

**响应**

```json
{
  "audience": "allowlist",
  "playerIds": ["ply000000000001"],
  "revision": 2,
  "serverEnabled": true,
  "testMode": false,
  "subscriptionApproved": true
}
```

- `serverEnabled`、`testMode`、`subscriptionApproved` 来源于服务端环境变量，管理端只读展示。

### PATCH `/api/questions/v1/admin/push-settings` — 修改推送接收范围

- **幂等与并发**：使用 `requestId`（命令键 `save-push-settings`）与 `expectedRevision`（冲突返回 `409 PUSH_SETTINGS_CONFLICT`）。不允许额外字段。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `requestId` | `string` | 是 | 幂等标识 |
| `audience` | `"allowlist" \| "all"` | 是 | 仅白名单或全部已绑定玩家 |
| `playerIds` | `string[]` | 是 | 15 位玩家 ID 数组（最多 1000 个，全部须存在） |
| `expectedRevision` | `integer` | 是 | 当前版本号（`>= 0`） |
| `reason` | `string` | 是 | 修改原因（1～200 字符，写入审计） |

**响应**：返回更新后的推送设置与服务端运行状态。正式模式下若缩小白名单范围，同一事务内会丢弃被移出玩家队列中尚未发出的推送任务。

### GET `/api/questions/v1/admin/progress-watches` — 列出全部进度订阅授权

**响应（`AdminProgressWatchList`）**：按 `-expiresAt,id` 返回 `{ "items": AdminProgressWatch[] }`，每项含 `id`、`watcher`、`assignment`、`player`、`title`、`expiresAt`、`revoked`、`revision`、`subscribed`、`pushEnabled`。

### PUT `/api/questions/v1/admin/progress-watches` — 新增、续期或撤销进度订阅授权

- **幂等与并发**：使用 `requestId`（命令键 `save-progress-watch`）与 `expectedRevision`（新建传 `0`，冲突返回 `409 PROGRESS_WATCH_CONFLICT`）。不允许额外字段。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `requestId` | `string` | 是 | 幂等标识 |
| `watcher` | `string` | 是 | 接收提醒的玩家 ID（最长 30 字符，不能与场次所属玩家相同） |
| `assignment` | `string` | 是 | 目标场次任务 ID（最长 30 字符，所属场次须为 `published` 且任务未取消） |
| `expiresAt` | `string` | 是 | 授权截止时间（带时区 ISO；`revoked = false` 时须晚于当前时间） |
| `revoked` | `boolean` | 是 | `true` 表示撤销授权，`false` 表示授权或延期 |
| `expectedRevision` | `integer` | 是 | 当前版本（`>= 0`） |
| `reason` | `string` | 是 | 变更原因（1～200 字符） |

**响应**：返回更新后的单条 `AdminProgressWatch`。每次变更会重置观察者的 `subscribed`/`pushEnabled`/`eventKinds` 并丢弃待发进度推送。
