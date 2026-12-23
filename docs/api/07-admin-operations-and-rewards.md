# 玩家运营、场次下发与奖品投放

本文档覆盖后台日常现场运营接口：玩家账号与等级管理、场次下发与现场干预、奖品定义与核销、站内通知、首页信管理及短链邀请函管理。除 `GET /admin/home-letters` 允许 `auditor` 只读外，其余均需 `operator` 或 `superadmin` 权限。

## 玩家账号与成长等级

### POST `/api/questions/v1/admin/players` — 创建玩家账号

- **幂等**：`requestId`（命令键 `create-player`）。同步初始化 `game_player_stats`（`totalXp = 0`）并设 `mustChangePassword = true`。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `requestId` | `string` | 是 | 幂等标识 |
| `account` | `string` | 是 | 登录账号，3～32 位 `[a-z0-9._-]`，以字母或数字开头（自动转小写，重复返回 `409 ACCOUNT_EXISTS`） |
| `displayName` | `string` | 是 | 玩家昵称（1～40 字符） |
| `password` | `string` | 是 | 初始密码（10～71 字符，UTF-8 ≤ 72 字节） |

**响应**：`{ "id": "<playerId>" }`。

### POST `/api/questions/v1/admin/players/{id}/actions` — 玩家账号状态、密码与经验干预

- **幂等**：`requestId`（命令键 `player-action:{id}`）。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `requestId` | `string` | 是 | 幂等标识 |
| `action` | `"disable" \| "enable" \| "reset_password" \| "adjust_xp"` | 是 | 操作类型 |
| `reason` | `string` | 是 | 操作原因（1～1000 字符） |
| `password` | `string` | `reset_password` 必填 | 新初始密码（10～71 字符），重置后刷新 `tokenKey` 并强制玩家重新改密 |
| `delta` | `integer` | `adjust_xp` 必填 | 经验增减值（`-1,000,000～1,000,000`），调整后总经验不能小于 `0`，同步写入 `game_xp_ledger` |

- `disable` 与 `enable` 均会刷新 `tokenKey` 使旧会话失效。
- **响应**：`{ "id": "<playerId>" }`。

### POST `/api/questions/v1/admin/ranks` — 全量保存成长等级与经验阈值

- **幂等**：`requestId`（命令键 `save-ranks`）。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `requestId` | `string` | 是 | 幂等标识 |
| `reason` | `string` | 是 | 调整原因（1～1000 字符） |
| `levels` | `Array<{ id?, name, minTotalXp, visualConfig? }>` | 是 | 最多 100 级；第一级 `minTotalXp` 必须为 `0`，后续严格递增；已有等级不可删除或调换顺序 |

**响应**：`{ "changed": <等级总数> }`。

---

## 场次下发与现场干预

任务和发奖列表中的 `dateSettings` 含当前覆盖 `override`（无覆盖为 `null`）、上级生效值 `inherited`、本条配置版本 `revision`。两种操作接口都支持以下请求。恢复继承时将 `dateDisplay` 设为 `null`。显式 `{"mode":"actual"}` 可覆盖上级的隐藏或指定日期。冲突返回 `409 EDIT_CONFLICT`，需重新读取版本。仅改变展示，已完成任务及已核销奖品也可设置。

```json
{
  "requestId": "<unique-request-id>",
  "action": "date_display",
  "expectedRevision": 0,
  "dateDisplay": { "mode": "custom", "date": "2026-03-17" },
  "reason": "补录历史冒险纪念日期"
}
```

### GET `/api/questions/v1/admin/assignments` — 获取全部场次任务列表

- **说明**：按 `-created,-id` 返回全量任务摘要。
- **响应**：`{ "items": AdminAssignmentSummary[] }`（在 `GameAssignmentSummary` 基础上附加 `sessionStatus`）。

### POST `/api/questions/v1/admin/assignments` — 批量下发场次任务

- **幂等**：`requestId`（命令键 `assign`）。仅允许下发 `status = "published"` 的场次。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `requestId` | `string` | 是 | 幂等标识 |
| `sessionId` | `string` | 是 | 已发布的场次 ID |
| `target` | `"all" \| "selected"` | 是 | `all` 为当前全部有效玩家快照；`selected` 为指定玩家 |
| `playerIds` | `string[]` | `selected` 必填 | 玩家 ID 数组（去重后非空，最多 1000 人） |
| `startsAt` / `endsAt` | `string` | 否 | 开放起止时间（带时区 ISO，二者均有值时 `endsAt > startsAt`） |
| `order` | `integer` | 否 | 展示顺序（默认 `0`） |
| `reissueCompleted` | `boolean` | 否 | 默认跳过已完成同系列场次的玩家；传 `true` 时允许重新下发 |

- 同系列下已有 `assigned` 或 `active` 任务的玩家会被跳过（`skipped_active`）；停用玩家标记为 `skipped_disabled`；下发成功自动触发旅途推送入队。
- **响应（`AssignmentBatchResult`）**：返回 `target`、`recipientIds` 与逐人结果数组 `results`（含 `playerId`、`status`、成功时的 `assignmentId`）。

### GET `/api/questions/v1/admin/assignments/{id}` — 查看任务完整进度与题面

- **响应（`AdminAssignment`）**：以特权视图返回任务详情（展示全部关卡题面、小游戏完整配置含 `minDurationMs`，以及 `sessionStatus`），不受未入场隐藏限制。

### POST `/api/questions/v1/admin/assignments/{id}/actions` — 现场干预单个任务

- **幂等**：`requestId`（命令键 `assignment-action:{id}`）。执行与重放前均要求关联场次为 `published`。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `requestId` | `string` | 是 | 幂等标识 |
| `action` | `"cancel" \| "extend" \| "unlock_clue" \| "clear_penalty" \| "complete_level" \| "date_display"` | 是 | 撤回、延时、手动解锁线索、清除锁定/冷却、人工代通关或修改日期展示 |
| `dateDisplay` / `expectedRevision` | `DateDisplayPolicy 或 null` / `integer` | `date_display` 必填 | 只覆盖该次任务，影响信笺、线索及随场次发放且未单独覆盖的奖品 |
| `reason` | `string` | 是 | 现场操作原因（1～1000 字符） |
| `endsAt` | `string` | `extend` 必填 | 新截止时间（带时区 ISO，可为空字符串表示取消截止；非空须晚于当前时间及 `startsAt`） |
| `clueId` | `string` | `unlock_clue` 必填 | 属于当前场次的线索 ID（要求任务已入场且未取消） |
| `sessionLevelId` | `string` | `clear_penalty` / `complete_level` 必填 | 关卡 ID（要求任务状态为 `active`；`complete_level` 须按关卡顺序执行，自动发放经验、奖励并解锁线索） |

**响应**：`{ "id": "<assignmentId>" }`。

### GET `/api/questions/v1/admin/assignments/{id}/submissions` — 查看任务答题提交记录

- **说明**：按 `-created,-id` 返回该任务下全部提交记录。
- **响应**

```json
{
  "items": [
    {
      "id": "sub000000000001",
      "sessionLevel": "slv000000000001",
      "answer": "星海",
      "result": "correct",
      "submittedAt": "2026-12-10 01:30:00.000Z",
      "meta": {
        "outcome": "passed",
        "score": 420,
        "serverDurationMs": 18500,
        "attemptId": "att000000000001"
      }
    }
  ]
}
```

- 仅小游戏提交会包含 `meta`（含服务端计算的 `serverDurationMs` 与内部票据记录 `attemptId`）。

---

## 奖品定义与发奖核销

### POST `/api/questions/v1/admin/rewards` — 创建奖品定义

- **幂等**：`requestId`（命令键 `save-reward:new`）。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `requestId` | `string` | 是 | 幂等标识 |
| `name` | `string` | 是 | 奖品名称（1～200 字符） |
| `claimMethod` | `"staff" \| "location" \| "locker"` | 是 | 领取方式：工作人员核销、指定地点领取、寄存柜领取 |
| `image` | `string` | 否 | 奖品图安全 URL |
| `description` | `string` | 否 | 奖品说明（最长 2000 字符） |
| `publicInstructions` | `string` | 否 | 公共领取指引（最长 4000 字符，勿填个人柜码） |
| `active` | `boolean` | 否 | 默认 `true` |

**响应**：`{ "id": "<rewardId>" }`。

### PATCH `/api/questions/v1/admin/rewards/{id}` — 更新奖品定义

- **幂等**：`requestId`（命令键 `save-reward:{id}`）。请求体与创建一致；不影响已发放奖品的固化快照。返回 `{ "id" }`。

### GET `/api/questions/v1/admin/grants` — 获取全部奖品发放记录

- **说明**：按 `-created,-id` 返回 `{ "items": AdminGrant[] }`，附带 `dateSettings`，管理端视图在任意状态下均保留 `claimDetails`。

### POST `/api/questions/v1/admin/grants` — 人工发放奖品

- **幂等**：`requestId`（命令键 `manual-grant`）。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `requestId` | `string` | 是 | 幂等标识 |
| `playerId` | `string` | 是 | 玩家 ID |
| `rewardId` | `string` | 是 | 奖品定义 ID |
| `quantity` | `integer` | 否 | 发放数量（`1～100`，默认 `1`） |
| `dateDisplay` | `DateDisplayPolicy` | 否 | 独立发放默认实际时间，可指定纪念日期或隐藏 |
| `reason` | `string` | 是 | 发奖原因（1～1000 字符） |

**响应**：`{ "id": "<grantId>" }`。

### POST `/api/questions/v1/admin/grants/{id}/actions` — 核销、撤销、作废或维护领取信息

- **幂等**：`requestId`（命令键 `reward-action:{id}`）。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `requestId` | `string` | 是 | 幂等标识 |
| `action` | `"redeem" \| "undo_redeem" \| "void" \| "claim_details" \| "date_display"` | 是 | 核销（需 `available`）、撤销核销（需 `redeemed`）、作废（需 `available`）、修改专属领取信息（需 `available`）或修改日期展示 |
| `dateDisplay` / `expectedRevision` | `DateDisplayPolicy 或 null` / `integer` | `date_display` 必填 | 只覆盖这一笔发奖记录，保留实际核销时间 |
| `reason` | `string` | 是 | 操作原因（1～1000 字符） |
| `claimDetails` | `string` | 仅 `claim_details` 使用 | 仅该玩家待领取时可见的专属信息（最长 4000 字符） |

**响应**：`{ "id": "<grantId>" }`。状态不符返回 `409 REWARD_NOT_AVAILABLE` 或 `409 INVALID_STATE`。

---

## 站内通知、首页信与短链邀请函

### GET `/api/questions/v1/admin/notifications` — 列出已发通知

- **响应**：按 `-created,-id` 返回 `{ "items": Array<{ id, title, content, status, sentAt, expiresAt, messagePurpose }> }`。

### POST `/api/questions/v1/admin/notifications` — 发送站内通知

- **幂等**：`requestId`（命令键 `send-notification`）。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `requestId` | `string` | 是 | 幂等标识 |
| `title` | `string` | 是 | 通知标题（1～200 字符） |
| `content` | `string` | 是 | 通知正文（1～16000 字符） |
| `target` | `"all" \| "selected" \| "session"` | 是 | 接收范围 |
| `messagePurpose` | `"announcement" \| "journey" \| "personal_journey"` | 否 | 默认 `announcement`；`journey` 要求 `target = "session"`；`personal_journey` 要求 `target = "selected"` 且至少含一位有效玩家 |
| `playerIds` | `string[]` | `selected` 必填 | 最多 1000 个玩家 ID |
| `sessionId` | `string` | `session` 必填 | 关联场次 ID（向该场次下所有非取消任务的去重有效玩家发送） |
| `popupTitle` | `string` | 否 | 弹窗标题（最长 500 字符） |
| `buttonText` | `string` | 否 | 按钮文字（默认“知道了”，最长 100 字符） |
| `expiresAt` | `string` | 否 | 过期时间（带时区 ISO） |

**响应**：`{ "id": "<notificationId>", "recipientIds": string[] }`。

### POST `/api/questions/v1/admin/notifications/{id}/withdraw` — 撤回通知

- **幂等**：`requestId`（命令键 `withdraw:{id}`）。
- **请求体**：`{ "requestId": "...", "reason": "撤回原因（1～1000字符）" }`。
- **响应**：`{ "id": "<notificationId>" }`。将通知状态置为 `withdrawn`，玩家列表不再返回。

### GET `/api/questions/v1/admin/home-letters` — 列出首页信配置与触达统计

- **鉴权**：`auditor` / `operator` / `superadmin`（审计员只读）。未迁移返回 `409 BACKEND_NOT_READY`。
- **响应**：按 `-priority,-updated,-id` 返回 `{ "items": AdminHomeLetter[], "supportsDelivery"?: true }`。仅三项投放迁移均就绪才返回 `supportsDelivery`。缺省时后台沿用旧版保存字段，隐藏绑定、音频、触发和提醒配置。记录含 `version`（SHA-256 并发指纹）、`reachedPlayers` 与 `totalViews`。

### POST `/api/questions/v1/admin/home-letters` — 创建首页信

- `deliveryScope` 默认为 `lobby`，选 `global` 允许安全前台页面展示。`triggerMode` 默认为 `auto`，选 `direct` 时仅按目标 ID 读取。
- `bgmUrl` 可设最长 2000 字符的 HTTP(S) 地址。鸿蒙沿用安全媒体策略，请配置可访问的 HTTPS 地址。有音频时 `bgmLoop` 默认开启，关闭后只播放一次。地址为空时保存为不循环。
- `heroMuted` 只对视频有效，沉浸模板默认静音。有独立音频时客户端强制内联视频静音。

- **幂等**：提供 `requestId` 时启用幂等命令（命令键 `home-letter:POST:create`）。不允许额外字段。
- **请求体（`AdminHomeLetterInput`）**：`title`（1～80 字符）必填；其余字段均有默认值（`status: "draft"`、`template: "welcome"`、`themeMode: "auto"`、`heroType: "none"`、`audienceType: "all"`、`frequencyType: "once"`、`dismissible: true`、`priority: 0`）。
  - `heroType` 为 `image` / `video` / `lottie` 时 `heroUrl` 必填；仅 `video` / `lottie` 保留 `heroPosterUrl` 与 `heroLoop`。
  - `template` 可选 `welcome`、`invitation`、`announcement`、`immersive`。可选布尔字段 `hideTitle` 默认 `false`，参与列表回显和版本指纹。非沉浸模板保存时归为 `false`。
  - 隐藏标题时仍需填写 `title`，并至少设置主视觉、正文、角标或副说明之一。仅填写按钮或跳转地址会返回 `400 INVALID_INPUT`。创建和编辑均执行校验。
  - 主视觉与静帧仅支持 HTTP(S) 地址，`actionUrl` 还可使用单斜杠开头的站内路径，如 `/rewards`。拒绝协议相对地址、反斜杠及以 `/%2F` 或 `/%5C` 开头的路径。管理端上传与 Web 播放的 Lottie JSON 上限均为 10 MiB。
  - `audienceType = "selected"` 时 `recipientIds` 须为非空且全部存在的玩家 ID 列表。
  - `frequencyType = "max_count"` 时 `maxCount >= 1`、`cooldownHours >= 0`。
  - `startsAt` / `endsAt` 须为严格 ISO 带时区格式，且 `endsAt > startsAt`。
- **响应**：`{ "id": "<letterId>", "version": "<sha256>" }`。

### PATCH `/api/questions/v1/admin/home-letters/{id}` — 编辑、发布或归档首页信

- **幂等与并发**：可选 `requestId`（命令键 `home-letter:PATCH:{id}`）与 `expectedVersion`（冲突返回 `409 VERSION_CONFLICT`）。省略字段保留原值，空字符串清空选填文案/链接/时间。
- **响应**：`{ "id": "<letterId>", "version": "<sha256>" }`。

### POST `/api/questions/v1/admin/home-letters/{id}/push` — 发送首页信提醒

运营管理员提交 `{ requestId, reason?, title?, body? }`。操作写入审计，同一请求重放沿用原结果。仅有效期内已发布、指定玩家的信件可发送。标题和副文默认取信件标题和副标题，副标题为空时使用通用提示。锁屏可见，请避免隐私内容。

仅向在允许范围内、开启个人旅途系统通知且存在有效设备绑定的接收者入队。沿用 `personal_journey_v1` 的订阅与权益检查。返回的 `enqueued` 为本次新增设备投递数。待发和发送中的任务不会重复入队，终态后可用新命令复推。发送前重新检查授权、时间窗和已读次数。点击载荷使用 `home_letter` 和目标信件 ID，客户端校验账号后回源。

### DELETE `/api/questions/v1/admin/home-letters/{id}` — 删除或归档首页信

- **请求体限制**：上限 `16,384 B`，仅允许 `{ "reason"?, "expectedVersion"?, "requestId"? }`。
- **规则**：若该首页信已有玩家回执记录，则转为 `archived` 保留统计数据；无回执记录时永久删除记录。
- **响应**：`{ "id": "<letterId>", "status": "archived" | "deleted" }`。

### GET `/api/questions/v1/admin/invitations` — 列出短链邀请函

- 可按 `player`、`status`、精确 `code` 和 `q`（管理名、玩家账号、昵称或完整短码）筛选。page 从 1 开始，perPage 默认 30，上限 100。查询不要传完整 URI。
- `AdminInvitationList` 返回 page、perPage、total 和按更新时间、ID 倒序的 invitations。未关联玩家的短链也会列出。

### GET `/api/questions/v1/admin/invitations/{id}` — 查看邀请配置

按内部记录 ID 读取最新 `AdminInvitationItem`。返回名称、原码、状态、玩家和目标关系、展示文案、来源、固定账号、两个版本及 issues 失效说明。仅供运营管理员和业务超级管理员读取，不缓存。

### POST `/api/questions/v1/admin/invitations` — 创建短链邀请函

- **请求体（`AdminInvitationInput`）**：不允许额外字段；`recipient` 与别名 `to` 不能同时提交。

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `requestId` | `string` | 是 | 同一请求重试复用，最长 100 字符 |
| `name` | `string` | 否 | 管理名称，最多 64 字符 |
| `fieldSources` | `object` | 否 | 只接受公开 DTO 的九个键和 cloud、link、off。创建默认云端，未关联玩家时账号默认关闭。关闭清除相应值，账号关闭保留管理归属 |
| `theme` | `"aurora" \| "letter" \| "frost"` | 是 | 邀请函风格 |
| `status` | `"active" \| "disabled"` | 否 | 默认 `active` |
| `recipient` / `to` | `string` | 否 | 受邀人称呼（≤ 32 字符） |
| `title` | `string` | 否 | 主标题（≤ 40 字符） |
| `note` | `string` | 否 | 专属寄语（≤ 160 字符，换行规范为 LF） |
| `meta` | `string` | 否 | 时间/地点/落款（≤ 48 字符） |
| `cta` | `string` | 否 | 按钮文案（≤ 18 字符） |
| `player` | `string` | 否 | 关联玩家 ID |
| `assignment` | `string` | 否 | 关联任务 ID（须未取消、场次为 `published`，且归属一致） |
| `homeLetter` | `string` | 否 | 首页信 ID，云端允许草稿，写入链接须已发布。禁止已归档。指定玩家须在信件受众范围内。 |

- 服务端自动生成 10 位唯一短码 `code` 并写入审计。
- **响应**：返回新建的 `AdminInvitationItem`。

### PATCH `/api/questions/v1/admin/invitations/{id}` — 编辑短链邀请函

- `AdminInvitationPatchInput` 要求 requestId 和 expectedVersion，另提交至少一个变更。未提交的字段及来源保留，传空串可清除非固定值。code 不可改，禁止提交密码。成功递增 revision。账号来源变化、换绑或显式 revokeLogin 为 true 时同时递增 loginRevision。账号改名和停用同样作废旧预填。
- 版本冲突返回 409 VERSION_CONFLICT。相同管理员同操作同请求标识重试复用原结果引用，不同内容返回 409 IDEMPOTENCY_CONFLICT。
- **响应**：返回更新后的 `AdminInvitationItem`。

### DELETE `/api/questions/v1/admin/invitations/{id}` — 删除短链邀请函

- **规则**：不接受请求体，删除后永久保留退役码并写入 `delete_invitation` 审计。日常应使用停用。
- **响应**：`{ "id": "<invitationId>" }`。

## 纪念日

### GET `/api/questions/v1/admin/milestones` — 选择纪念日玩家

限运营管理权限，返回玩家标识、账号、昵称和状态。无需已创建腕上档案。

### GET `/api/questions/v1/admin/milestones/{player}` — 查看日期清单

返回 `player`、`revision`、`defaultId`、`items` 及旧版无日期副标题 `legacyCaption`。首次读取版本 0，不建记录。每条包含 `id`、`label`、`date`、`type`、`enabled` 和可选的年度规则 `repeat`。默认项为第一条启用记录。停用项仍可编辑。

### POST `/api/questions/v1/admin/milestones/{player}` — 保存日期和顺序

运营管理员提交 `requestId`、`expectedRevision`、有序 `items` 及 `removedIds`。最多 32 条，单行名称最多 8 字，可留空。日期为有效的 YYYY-MM-DD，类型选 `anniversary`（纪念日）或 `countdown`（倒数日），启用项传 `enabled=true`。每年循环使用 `type=countdown`，附加 `repeat=solar` 或 `repeat=lunar`，`date` 是 1900 至 2100 年内确定月日的公历参照日期。传空字符串取消循环。旧表单省略此字段保留原规则，不能更改循环项目的日期和类型。新增省略 ID，修改保留原 ID。遗漏旧项时必须同时将 ID 列在移除清单中，拒绝跨玩家、重复标识或额外外观字段。保存后旧版无日期副标题让位于默认日期。事务成功返回新版本号，重新获取清单取得新增 ID。同一请求重放幂等，版本冲突返回 409。停用玩家不可写。

## 腕上星环

运营管理员可操作。写入需要 `requestId`，网络重试复用相同请求体和标识。写入已审计，业务版本冲突返回 409，未知字段或越界配置返回 400。

### GET `/api/questions/v1/admin/wearable` — 选择玩家

只返回玩家标识、账号、昵称和账号状态。详情按所选玩家加载。

### GET `/api/questions/v1/admin/wearable/{player}` — 获取腕上档案和觉醒记录

返回 `player`、头衔 `rank`、可选任务 `tasks`、`profile`、可定向选择的已发布沉浸信 `letters` 和历史 `history`。初次读取按默认值展示，版本为 0，不建空行。

### POST `/api/questions/v1/admin/wearable/{player}/profile` — 保存完整档案

提交 `expectedRevision` 和完整的 `profile`，缺省字段恢复默认。纪念日独立管理。新版详情通过 `sharedMilestone=true` 标示共享来源，`milestoneType`、`milestoneDate`、`milestoneLabel`、`milestoneRepeat` 仅用于预览，省略或原样回传，修改将返回 409。副标题可使用头衔、纪念日名称或隐藏。最多 32 条任务雷达，每个任务仅一条，空短语仅在此任务中隐藏雷达。可调整自动同步秒数、经验脉冲时长和反馈开关。字段详见 `backend/contracts/wearable.ts`。

可选的 `profile.effects.icons` 包含纪念页 `home`、默认雷达 `radar`、待佩戴 `waiting`、同步 `ready`、回到手机 `pending` 和经验脉冲 `pulse`。任务可在 `profile.radarOverrides[].icon` 单独指定，留空继承默认雷达。同步可继承待佩戴，回到手机可继承同步。未选图时，有纪念天数的首页及经验脉冲只显示原内容，无日期、雷达和觉醒沿用星环。

可选值为 `orbit`、`heart`、`moon`、`rings`、`compass`、`comet`、`planet`、`letter`、`gem`、`bloom`。省略、空字符串及 `null` 清除指定图标。未知键、未知图标或非法类型返回 `400 INVALID_INPUT`。

### POST `/api/questions/v1/admin/wearable/{player}/schedule` — 新建一次觉醒

必填 `homeLetter`，可选 `assignment`、带时区的 `startsAt` 和 `endsAt`。缺省立即开始且无固定结束时间。时间窗左闭右开，同一玩家未完成活动的时间不能重叠。修改时撤销后重建，保留历史。

### POST `/api/questions/v1/admin/wearable/{player}/revoke` — 撤销活动

提交活动 `id` 和 `expectedRevision`。仅待触发、已触发记录可撤销。已发送至手机的内容无法远程收回。
