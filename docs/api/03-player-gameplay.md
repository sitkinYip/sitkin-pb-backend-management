# 玩家场次、答题与 H5 小游戏

本文档覆盖玩家参与活动场次的完整流程：列表、详情、入场、H5 小游戏开局签票、答题结算与已解锁叙事正文。全部接口均需 `game_players` 有效令牌且已完成首次改密。

## 场次列表与详情

### GET `/api/questions/v1/assignments` — 获取我的场次任务列表

- **鉴权**：`game_players`。
- **过滤与排序**：仅返回关联场次处于 `published` 状态的任务，按 `order` 升序、`-created`、`-id` 排序。

**响应**：`{ "items": GameAssignmentSummary[] }`。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | `string` | 任务 ID |
| `player` / `session` | `string` | 玩家 ID / 场次版本 ID |
| `status` | `"assigned" \| "active" \| "completed" \| "cancelled"` | 任务状态 |
| `order` | `number` | 展示顺序 |
| `startsAt` / `endsAt` | `string` | 开放起止时间（UTC ISO，空字符串表示不限） |
| `startedAt` / `completedAt` | `string` | 首次入场时间 / 通关时间 |
| `previousAssignment` | `string` | 重下发时的前一次任务 ID |
| `title` / `description` | `string` | 场次标题与说明 |
| `minLevel` / `maxLevel` | `number \| null` | 最低/最高参与等级序号 |
| `completedLevels` / `totalLevels` | `number` | 已通关数与总关卡数 |

### GET `/api/questions/v1/assignments/{id}` — 获取场次任务详情

- **鉴权**：`game_players`。任务不存在或不属于当前玩家返回 `404 NOT_FOUND`；场次未发布返回 `409 SESSION_OFFLINE`。

**响应（`GameAssignment`）**

在 `GameAssignmentSummary` 基础上增加：

- `presentation`：场次演出配置（`backgroundMode`、`backgroundUrl`、`bgmMode`、`bgmUrl`、`hideTitle`、`completionStyle`）。
- `completionTarget`：仅 `status === "completed"` 时返回 `{ kind: "narrative", id }` 或 `{ kind: "link", url }`，未通关时为 `null`。
- `currentIndex`：当前进行中的首个未完成关卡下标（0 基）；全部完成后指向最后一关。
- `clues`：当前已解锁的场次线索与已完成题目的通用线索集合（`GameClue[]`）；未入场或已取消时为空数组。
- `levels`：关卡数组（`GameLevel[]`）。未入场或下标大于 `currentIndex` 的关卡会隐藏题面（`question: null`、`lastAnswer: ""`）；可见的小游戏关卡额外返回 `hasPenalty`（布尔值）及最近提交元数据 `lastSubmissionMeta`（如有提交）。
- `extra` / `extraDisplay`：作用于 `assignment`（及每个可见关卡的 `level`）的扩展配置。
- `serverTime`：服务端当前 UTC ISO 时间，用于前端对齐倒计时与冷却。

---

## 入场、小游戏开局与答题结算

### POST `/api/questions/v1/assignments/{id}/start` — 首次进入场次

- **鉴权**：`game_players`。
- **幂等**：使用 `requestId`（命令键 `start:{id}`）。校验前先验证场次在线状态；已入场任务重复调用返回空 `transitionEffects: []`。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `requestId` | `string` | 是 | 幂等请求标识（最长 100 字符） |

**服务端校验**

1. 场次状态必须为 `published`（否则 `409 SESSION_OFFLINE`）。
2. 任务不能已取消（`409 ASSIGNMENT_CANCELLED`），且当前时间在 `startsAt` 与 `endsAt` 窗口内（否则 `409 NOT_STARTED` 或 `409 EXPIRED`）。
3. 首次入场时检查玩家当前等级是否在 `[minLevel, maxLevel]` 范围内（否则 `409 LEVEL_NOT_ELIGIBLE`），并记录 `admissionSnapshot`。
4. 初始化所有 `game_level_progress`，解锁 `trigger = "start"` 的场次线索。

**响应**：返回 `GameAssignment`，并附带一次性 `transitionEffects: GameClueEffect[]`（由首次入场事务快照产生，重试返回同一批效果）。

### POST `/api/questions/v1/assignments/{id}/minigame/start` — H5 小游戏开局签票

- **鉴权**：`game_players`。响应头 `Cache-Control: private, no-store`。
- **幂等**：使用 `requestId`（命令键 `minigame-start:{id}`）。
- **频率限制**：同一玩家在同一任务、同一关卡 60 秒内最多开局 20 次，超出返回 `429 RATE_LIMITED`。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `sessionLevelId` | `string` | 是 | 小游戏关卡 ID（最长 30 字符） |
| `requestId` | `string` | 是 | 幂等请求标识（最长 100 字符） |

**响应（`GameMinigameStartResult`）**

未完成关卡（正式挑战，票据有效期 2 小时）：

```json
{
  "mode": "play",
  "attemptToken": "48位随机一次性挑战票据",
  "startedAt": "2026-12-10T01:30:00.000Z",
  "expiresAt": "2026-12-10T03:30:00.000Z",
  "serverTime": "2026-12-10T01:30:00.000Z"
}
```

已完成且 `allowReplay = true` 的关卡（重玩体验模式，不可用于结算）：

```json
{
  "mode": "replay",
  "attemptToken": null,
  "startedAt": "2026-12-10T01:30:00.000Z",
  "expiresAt": null,
  "serverTime": "2026-12-10T01:30:00.000Z"
}
```

常见冲突错误：

- 关卡不是小游戏题型：`400 INVALID_INPUT`。
- 已完成关卡且不允许重玩：`409 ALREADY_COMPLETED`。
- 未按顺序解锁、已锁定或冷却中：`409 PREVIOUS_LEVEL_REQUIRED` / `409 LOCKED` / `409 COOLDOWN`。

### POST `/api/questions/v1/assignments/{id}/answers` — 提交答案或小游戏结果

- **鉴权**：`game_players`。请求包含 `minigame` 字段时响应头附带 `Cache-Control: private, no-store`。
- **幂等**：使用 `requestId`（命令键 `answer:{id}`）。相同请求重试直接返回原结算回执（包括一次性 `effects`、`rewardIds`、`xpDelta` 和 `nextAttemptToken`），不重复发放经验或奖品。
- **频率限制**：同一任务 60 秒内最多提交 30 次，超出返回 `429 RATE_LIMITED`。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `sessionLevelId` | `string` | 是 | 关卡 ID（最长 30 字符） |
| `requestId` | `string` | 是 | 幂等请求标识（最长 100 字符） |
| `answer` | `string` | 普通题必填 | 填空答案或单选题选项 `key`（最长 4000 字符）；小游戏题型可省略 |
| `minigame` | `GameMinigameSubmitInput` | 小游戏必填 | 小游戏结算载荷，字段见下表 |

`minigame` 对象字段：

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `attemptToken` | `string` | 是 | 有效的挑战票据（最长 128 字符），无效/已消耗/过期返回 `409 INVALID_ATTEMPT` |
| `outcome` | `"passed" \| "failed"` | 是 | 游戏上报的通关结果 |
| `score` | `number` | 否 | 得分（`-1e9～1e9` 有限数字），`judgeMode = "score"` 时按 `>= minScore` 判题 |
| `answer` | `string` | 否 | 机关答案（最长 4000 字符），`judgeMode = "answer"` 时优先使用此字段，缺省回退顶层 `answer` |
| `summary` | `string` | 否 | 结果摘要（最多 120 字符） |
| `durationMs` | `integer` | 否 | 客户端上报耗时（`0～86,400,000` ms，仅供审计；最短耗时以服务端票据生效时间为准） |
| `stats` | `Record<string, string \| number>` | 否 | 最多 16 项，键长 ≤ 40，字符串值长 ≤ 80 |

**判题与惩罚规则**

- **填空题**：按 `nfkc-v1` 统一兼容字符、大小写并移除空白与标点；支持精确匹配（`exact`）或包含全部关键词（`contains_all`）。填空题答错默认不触发惩罚策略。
- **单选题**：精确匹配选项 `key`；答错时按 `penaltyPolicy` 累加 `wrongCount` 并应用 `cooldown` 或 `lock`。
- **H5 小游戏**：支持 `result`、`score`、`answer` 三种判题模式。若服务端计算耗时小于 `minDurationMs`，即使 `outcome = "passed"` 也判为 `incorrect` 并返回 `rejectedReason: "MIN_DURATION_NOT_MET"`。失败且未锁定时由服务端自动签发 `nextAttemptToken`（若有冷却，票据的 `effectiveFrom` 从冷却结束起算）。

**响应（`GameAnswerResult`）**

```json
{
  "result": "correct",
  "xpDelta": 50,
  "rewardIds": ["gpr000000000001"],
  "effects": [
    { "type": "clue", "clueId": "clu000000000001", "autoPlay": true }
  ],
  "nextAttemptToken": null,
  "assignment": { "...GameAssignment" },
  "player": { "...GamePlayer" }
}
```

- `result` 取值：`"correct" | "incorrect" | "already_completed"`。
- `nextAttemptToken`：仅小游戏题型返回；答对或锁定时为 `null`，答错且未锁定时返回下一张有效票据。
- `rejectedReason`：小游戏被服务端规则拦截时返回（如 `"MIN_DURATION_NOT_MET"`）。

---

## 叙事内容读取

### GET `/api/questions/v1/assignments/{id}/narratives/{narrativeId}` — 读取已解锁信件或祝福

- **鉴权**：`game_players`。
- **访问控制**：仅当目标 `narrativeId` 已出现在当前任务的已解锁线索（`clues[].narrative`）中，或任务已通关且 `completionTarget` 指向该叙事时允许读取；否则返回 `404 NOT_FOUND`（提示“内容尚未解锁”）。

**响应**

```json
{
  "id": "nar000000000001",
  "kind": "letter",
  "title": "致星海中的你",
  "payload": {
    "variant": "postmark",
    "description": "信件说明",
    "hintText": "",
    "coverMeta": { "badge": "云间来信", "seal": "星河邮局", "stampCenter": "NORTH" },
    "paragraphs": [
      { "content": "第一段文字", "align": "left", "delayMs": 0, "audioUrl": "" }
    ],
    "backgroundImages": [],
    "pageBackgroundUrl": "",
    "coverImageUrl": "",
    "mainAudioUrl": "",
    "typingSpeedMs": 60
  }
}
```

- `kind = "letter"` 时 `payload.variant` 可为 `modern`、`classical`、`magic`、`aurora`、`editorial`、`celestial`、`celadon`（青瓷松烟）、`nocturne`（暮霭暗香）、`postmark`（远方来邮）。
- `payload.hintText` 非空时显示指定提示。留空时，前三种样式默认显示「点击开启信件」，其余六种按各自样式显示启封提示。
- `payload.coverMeta` 可缺省，缺少或留空的项使用样式默认文案。青瓷松烟与远方来邮共用 `badge`、`seal`、`footer`；青瓷方印只显示 `seal` 的首个 Unicode 码点，留空依次取标题首字、「笺」。远方来邮还可读取 `lead`、`route`、`stampCenter`、`stampBottom`，邮戳上行显示完整的 `seal`。
- `kind = "bless"` 时 `payload` 包含 `phrases`、`closingLines`（每项含 `text`、`durationMs`、`audioUrl`）与 `mainAudioUrl`。
