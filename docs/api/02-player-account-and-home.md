# 玩家账号、首页与来信归档

本文档覆盖玩家个人资料、改密、首页聚合数据、首页信回执、奖品与通知查询，以及来信归档接口。所有端点均要求使用 `game_players` 集合的有效令牌。

## 玩家账号与资料

### GET `/api/questions/v1/me` — 获取当前玩家资料

- **鉴权**：`game_players`（允许 `mustChangePassword = true` 时调用）。
- **说明**：返回玩家基础信息、总经验、当前等级、下一等级（含专属头衔覆写），以及作用于 `profile` 位置的扩展配置 `extra` / `extraDisplay`。

**响应（`GamePlayer`）**

```json
{
  "id": "ply000000000001",
  "account": "player_001",
  "displayName": "星尘",
  "avatar": "avatar_abc123.webp",
  "mustChangePassword": false,
  "totalXp": 320,
  "level": {
    "id": "lvl000000000002",
    "order": 2,
    "name": "观星者",
    "defaultName": "观星者",
    "customTitle": null,
    "minTotalXp": 100,
    "visualConfig": {}
  },
  "nextLevel": {
    "id": "lvl000000000003",
    "order": 3,
    "name": "引路人",
    "defaultName": "引路人",
    "customTitle": null,
    "minTotalXp": 500,
    "visualConfig": {}
  },
  "extra": {},
  "extraDisplay": []
}
```

- 若玩家的 `game_player_stats` 记录尚未初始化，返回 `409 ACCOUNT_NOT_READY`。

### PATCH `/api/questions/v1/me/profile` — 修改昵称或头像

- **鉴权**：`game_players`（允许 `mustChangePassword = true` 时调用）。
- **格式**：仅改昵称或移除头像时可传 `application/json`；上传头像时使用 `multipart/form-data`。不允许携带未列出的其他字段。

**请求字段**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `displayName` | `string` | 否 | 新昵称，去除首尾空白后 1～40 字符 |
| `avatar` | `File` | 否 | 头像文件（`multipart/form-data`），仅允许单张 JPG / PNG / WebP，最大 2 MB |
| `removeAvatar` | `boolean \| "true"` | 否 | 未上传新文件且为真时清空现有头像 |

**响应**：返回更新后的完整 `GamePlayer` 对象。

### POST `/api/questions/v1/me/change-password` — 玩家修改密码

- **鉴权**：`game_players`（允许 `mustChangePassword = true` 时调用）。
- **重试约束**：不走幂等命令，客户端不得在网络异常后自动重试。成功后服务端刷新 `tokenKey`、清除 `mustChangePassword`，并签发新令牌。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `oldPassword` | `string` | 是 | 当前密码（1～72 字符） |
| `password` | `string` | 是 | 新密码（10～71 字符，UTF-8 不超过 72 字节，不能与旧密码相同） |
| `passwordConfirm` | `string` | 是 | 确认新密码，须与 `password` 一致 |

**响应**

```json
{
  "token": "<new-auth-token>",
  "player": { "...GamePlayer" }
}
```

- 旧密码错误返回 `400 INVALID_PASSWORD`。

---

## 首页聚合与首页信

### GET `/api/questions/v1/home` — 获取首页聚合数据

- **鉴权**：`game_players`（要求已完成首次改密）。响应头固定为 `Cache-Control: private, no-store`。
- **说明**：一次返回当前玩家的已发布场次列表、奖品列表、可见通知列表，以及当前命中的首页信列表（最多 3 条，按 `priority` 降序、`updated` 降序、`id` 降序排列）。
- 支持全部模板的客户端在每次请求中发送 `X-Home-Letter-Templates: welcome,invitation,announcement,immersive`。缺省或空白时只投放前三种旧模板。非空列表是完整能力集，按英文逗号拆分、去掉各项两侧空白、匹配小写枚举并去重。忽略未知项，全未知时返回空列表。服务端先过滤客户端不支持的模板及不满足投放条件的信件，再取前 3 封。

**响应（`GameHome`）**

```json
{
  "assignments": { "items": [] },
  "rewards": { "items": [] },
  "notifications": { "items": [] },
  "homeLetters": {
    "items": [
      {
        "id": "hlt000000000001",
        "template": "welcome",
        "hideTitle": false,
        "themeMode": "auto",
        "badgeText": "限时开启",
        "title": "欢迎来到赴星之约",
        "subtitle": "新篇章已就绪",
        "heroType": "lottie",
        "heroUrl": "https://cdn.example.com/lottie/star.json",
        "heroPosterUrl": "https://cdn.example.com/images/poster.png",
        "heroLoop": true,
        "content": "正文内容",
        "buttonText": "立即查看",
        "actionUrl": "/rewards",
        "dismissible": true
      }
    ]
  }
}
```

语义区分：

- `homeLetters` 字段**缺失**：后端未迁移首页信集合或读取降级，客户端应跳过首页信逻辑。
- `homeLetters.items` 为 `[]`：集合就绪，当前没有满足展示条件的首页信。
- 客户端逐封解析，跳过未知模板和损坏的信件。可选布尔值 `hideTitle` 缺省为 `false`，仅 `immersive` 可隐藏可见标题，读屏名称仍使用 `title`。
- 仅当模板为 `immersive`、`dismissible=true` 且 `buttonText` 与 `actionUrl` 均空时隐藏主按钮。其他情况保留主按钮，缺省文案为「确认」。多封时 Web 端仅在弹窗的读屏描述中标明队列位置。
- Web 端在启程大厅静默预加载 Lottie 最多 2.5 秒，超窗后在玻璃遮罩上展示静帧或星环。禁止手动关闭时，空白点击和 Esc 始终无效。加载中可点右上角跳过等待，纯动效失败且无可用静帧时也能退出。这两种本地操作均不请求 `ack`，不扣次数。动效就绪后仅主按钮可确认。
- 频次判定：`once` 仅展示 1 次；`daily` 按北京时间（UTC+8）自然日每天 1 次；`every_launch` 由客户端在单次应用会话内去重；`max_count` 同时校验已确认次数 `< maxCount` 与冷却小时数 `cooldownHours`。

新版请求增加 `X-Home-Letter-Capabilities: global,audio,direct`。首页只下发自动信，缺少 `global` 能力时只下发大厅信。四个主 Tab 共享首页读取，大厅信仅在启程展示。

### GET `/api/questions/v1/home-letters/global` — 前台全局信

登录后的安全子页每 8 秒读取一次。返回 `{ "items": GameHomeLetter[] }`，最多三封全局自动信。后台、输入、答题提交、叙事和小游戏等状态暂停。回到主 Tab 后停用该轮询。

### GET `/api/questions/v1/home-letters/{id}` — 读取指定信件

支持 `auto` 和 `direct`。成功直接返回 `GameHomeLetter`。ID 为 1 至 100 位字母、数字、下划线或连字符，`global` 为保留路径。两种读取沿用首页模板协商、玩家身份、时间窗、受众和频次校验，响应禁止缓存。单封未命中统一返回 404。读取本身不计次。

邀请带有任务时先展示信件。无 `actionUrl` 时关信后进入任务，404 时直接进入任务。通知点击后 404 静默结束。其他错误不得视为已读。

### POST `/api/questions/v1/home-letters/{id}/ack` — 提交首页信展示回执

- **鉴权**：`game_players`。响应头固定为 `Cache-Control: private, no-store`。
- **幂等**：相同玩家、信件与非空 `requestId` 重试时返回原回执，即使该次回执已用完展示次数。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `action` | `"cta" \| "dismiss"` | 是 | 用户触发主按钮（`cta`）或关闭（`dismiss`） |
| `requestId` | `string` | 否 | 幂等标识，最长 100 字符（建议每次展示生成固定值） |

**响应（`HomeLetterAckResult`）**

```json
{
  "id": "hlv000000000001",
  "letterId": "hlt000000000001",
  "viewCount": 1,
  "lastViewedAt": "2026-12-10T01:30:00.000Z",
  "lastAction": "cta",
  "lastRequestId": "req-home-letter-001"
}
```

- 首页信不存在、未发布、不在有效期、不在受众范围或不再满足频次时返回 `404 NOT_FOUND`。
- 对 `dismissible=false` 的新回执仅接受 `cta`。提交 `dismiss` 返回 `400 INVALID_INPUT` 且不扣次数。已有回执的同一 `requestId` 先按幂等规则处理。

---

## 奖品与通知

### GET `/api/questions/v1/rewards` — 获取当前玩家奖品列表

- **鉴权**：`game_players`。按 `-created,-id` 排序。

**响应**：`{ "items": GameReward[] }`。

可选的 `dateDisplay` 只决定已核销且具有 `redeemedAt` 的奖品如何展示领取日期。`/home` 使用同一份奖品数据。服务端依次取本次发放、玩家任务、场次默认设置，独立人工发放只取本次设置。字段缺失或 `{"mode":"actual"}` 使用原时间，`{"mode":"custom","date":"2026-03-17"}` 显示日历日期，不转换时区，`{"mode":"hidden"}` 整行隐藏。真实时间仍在响应内，核销状态与列表顺序不变。

关键字段说明：

- `status`：`"available" | "redeemed" | "voided"`。
- `claimDetails`：仅当 `status === "available"` 时对玩家返回专属领取信息（如柜码或核销备注）；已核销或作废时返回空字符串 `""`。
- `snapshot`：发奖时固化的奖品快照，含 `id`、`name`、`image`、`description`、`claimMethod`（`staff` / `location` / `locker`）、`publicInstructions`。

### GET `/api/questions/v1/notifications` — 获取当前玩家通知列表

- **鉴权**：`game_players`。仅返回 `status === "sent"` 且未过期的通知，按回执 `-created,-id` 排序。

**响应**：`{ "items": GameNotification[] }`，每项包含 `id`（通知 ID）、`title`、`content`、`popupTitle`、`buttonText`、`sentAt`、`readAt`（未读为空字符串）、`assignmentId`。

### POST `/api/questions/v1/notifications/{id}/read` — 标记单条通知已读

- **鉴权**：`game_players`。路径参数 `{id}` 为通知 ID。
- **请求体**：空对象 `{}`。
- **响应**：`{ "readAt": "2026-12-10T01:30:00.000Z" }`。若已读则保留原 `readAt`；回执不存在返回 `404 NOT_FOUND`。

### POST `/api/questions/v1/notifications/read-all` — 批量标记通知已读

- **鉴权**：`game_players`。不允许携带除 `ids` 以外的字段。

**请求体（`GameNotificationReadAllInput`）**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `ids` | `string[]` | 是 | 待标记的通知 ID 数组，去重后须非空，最多 `200` 条，每项最长 100 字符 |

**响应（`GameNotificationReadAllResult`）**

```json
{
  "items": [
    { "id": "not000000000001", "readAt": "2026-12-10T01:30:00.000Z" }
  ]
}
```

- 仅处理属于当前玩家且处于可见未过期状态的通知；不匹配或已过期 ID 会被静默忽略。

---

## 玩家来信归档

### GET `/api/questions/v1/mailbox/archive` — 分页查询来信归档

两类条目及场次线索详情的 `item` 支持与奖品相同的 `dateDisplay`。按玩家任务优先、场次默认其次解析。信笺含信纸、祝福与终章。游标仍使用原始 `sentAt` 或 `unlockedAt`，详情仍须核对原始解锁时间。旅途来信保持原时间。

- **鉴权**：`game_players`。只读查询，响应头 `Cache-Control: private, no-store`。

**查询参数**

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `category` | `"star_letters" \| "session_clues"` | 是 | `star_letters` 为星海信笺归档；`session_clues` 为已通关多关卡场次的本场组合线索归档 |
| `limit` | `integer` | 否 | 每页条数，默认 `24`，范围 `1～50` |
| `cursor` | `string` | 否 | 上一页返回的加密游标（最长 256 字符），绑定当前玩家、分类与 `tokenKey` |

**响应（`MailboxArchivePage`）**

当 `category = "star_letters"` 时：

```json
{
  "category": "star_letters",
  "items": [
    {
      "id": "asg000000000001:nar000000000001",
      "assignmentId": "asg000000000001",
      "contentId": "nar000000000001",
      "title": "星海信笺",
      "description": "摘要文字（最多 240 字）",
      "sessionTitle": "第一章 · 启程",
      "sentAt": "2026-12-09T12:00:00.000Z",
      "origin": "grant"
    }
  ],
  "nextCursor": null
}
```

- `origin`：`"grant"`（场次线索解锁的信件/祝福）或 `"finale"`（场次完成目标指向的叙事）。阅读正文时沿用 `GET /api/questions/v1/assignments/{assignmentId}/narratives/{contentId}`。

当 `category = "session_clues"` 时，每项为 `SessionClueArchiveItem`（含 `id`、`assignmentId`、`clueId`、`sessionTitle`、`title`、`unlockedAt`）。游标失效或被篡改时返回 `400 INVALID_INPUT`。

### GET `/api/questions/v1/mailbox/session-clues/{assignmentId}` — 读取场次组合线索详情

- **鉴权**：`game_players`。响应头 `Cache-Control: private, no-store`。
- **说明**：重新校验当前玩家对该已完成多关卡场次的归属与场次发布状态，返回对应的 `session_completed` 文字组合线索详情。

**响应（`SessionClueArchiveDetail`）**

```json
{
  "item": {
    "id": "asg000000000001:clu000000000001",
    "assignmentId": "asg000000000001",
    "clueId": "clu000000000001",
    "sessionTitle": "第一章 · 启程",
    "title": "本场线索",
    "unlockedAt": "2026-12-09T12:00:00.000Z"
  },
  "clue": { "...GameClue" }
}
```

- 无权查看、场次已下线或无符合条件组合线索时返回 `404 NOT_FOUND`。

## 纪念日

### GET `/api/questions/v1/me/milestones` — 获取我的纪念日与倒数日

已登录且完成改密的本人可读。无需穿戴设备、蓝牙权限或启用腕上联动。返回 `v=1`、`player`、`defaultId` 和按后台顺序排列的 `items`，只包含启用日期。每条包含稳定 `id`、`type`、`label`、`date`。第一条为默认项，无数据时返回空数组和空字符串。日期按北京时间自然日解释。未来显示剩余天数，`anniversary` 当天开始第 1 天，`countdown` 当天为今天，过后显示已过天数。该接口不接收玩家标识和外观参数，响应禁止缓存。

支持年度倒数时附加 `?recurrence=1`。此时 `countdown` 可含 `repeat=solar`（每年公历）或 `repeat=lunar`（每年农历），`date` 为原始参照公历日期，范围 1900 至 2100 年。按北京时间，目标日显示当天文案，次日起倒数到下一次。短月取月末，闰月缺少时取对应普通月。无循环字段沿用一次性语义。未声明支持的请求只得到当前目标公历日期，不含循环字段。

## 腕上星环

需登录的有效玩家且已完成初次改密。手机仅在玩家主动启用联动后请求。响应禁止缓存。手表不持有登录会话、信件或任务标识。

### GET `/api/questions/v1/me/wearable` — 同步腕上档案

查询参数 `milestoneTypes=1` 返回默认项的 `milestone.type` 并允许倒数日。同时传 `recurrence=1` 时按纪念日接口约定返回 `milestone.repeat` 和原始日期。旧请求遇到倒数日会收到空日期，避免误计。可选查询参数 `assignmentId` 仅用于服务器核对此玩家的任务雷达。返回 `v=1`、`player` 和 `enabled`。停用时清空表端快照。启用时可带纪念日 `milestone`、副标题 `captionMode`、雷达 `radar`、反馈 `effects`、下次刷新秒数 `refreshSeconds` 和当前可用的 `awakening`。无档案时使用默认值。共振短句 `payload.wearableLine` 和可选图标 `payload.wearableIcon` 随已授权的剧情内容返回。图标缺省或不支持时按原样显示文字。不会提前下发未解锁剧情。

剧情的可选 `payload.wearableHaloColor` 为 `#RRGGBB` 格式的表盘外环色，有短句时才会返回。缺省或无法识别时按图标自动配色，无图标时沿用原有金环。

可选的 `effects.icons` 携带已指定的纪念页、默认雷达、待佩戴、同步、回到手机和经验图标。优先使用 `radar.icon`，服务端已核对当前玩家与任务并应用对应覆盖。缺省或无法识别的单项回退到默认图标，不影响其余字段。支持的标识见[腕上档案](07-admin-operations-and-rewards.md#腕上星环)。

### POST `/api/questions/v1/me/wearable/{id}/trigger` — 领取本次觉醒信件

请求体仅含每次活动在本机随机生成的 `claimId`，长度 16 至 64 个字母、数字、下划线或连字符。重试保持不变。事务内核对账号、活动窗口、受众、任务、定向沉浸模板和首页信频控，返回现有定向信 DTO。其他领取者在 120 秒内收到 409。停用、已展示、已过期或不可读返回 404。领取不会消费首页信展示次数。

### POST `/api/questions/v1/me/wearable/{id}/presented` — 确认封面已出现

携带相同 `claimId`。仅首次确认记录时间，重复请求返回相同的 `id` 和 `status=presented`。允许原领取者延迟补交，已撤销或领取者已改变时返回 404 和 `WEARABLE_CLOSED`，只有该业务错误可结束待补交状态。网关或旧后端的普通 404 保留待补交记录。点击与关闭仍走首页信回执。
