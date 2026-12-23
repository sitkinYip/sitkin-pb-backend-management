# 题库、场次、叙事与小游戏库

本文档覆盖运营内容的版本化维护接口：题库与题目通用线索、场次编排与线上展示微调、信件与祝福（叙事），以及 H5 小游戏版本库。以下全部接口均要求 `operator` 或 `superadmin` 权限。

## 题库与题目通用线索

题目采用草稿/发布/归档生命周期：未受线上场次引用时允许原地修改；已被线上场次引用时题面与答案锁定，返回 `409 QUESTION_IN_USE`，需复制为新版本。删除（归档）同时要求解除线上和草稿场次引用。

### POST `/api/questions/v1/admin/questions` — 创建新题目草稿

- **幂等**：`requestId`（命令键 `save-question:new`）。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `requestId` | `string` | 是 | 幂等标识 |
| `kind` | `"text" \| "choice" \| "minigame"` | 是 | 填空题、单选题或 H5 小游戏题 |
| `title` | `string` | 是 | 题目标题（1～200 字符） |
| `placeholder` | `string` | 否 | 填空输入提示（最长 500 字符） |
| `content` | `GameContentBlock[]` | 是 | 题面段落列表（最多 100 段，每段含 `text`、`hint`、`imageUrl`、`imageUrls`（≤ 30）、`videoUrl`） |
| `options` | `GameOption[]` | `choice` 必填 | 选项列表（最多 30 项，`choice` 至少 2 项，`key` 不可重复）；小游戏题会清空 |
| `acceptedAnswers` | `string[]` | 填空/单选/机关答案小游戏必填 | 可接受答案列表（最多 30 项，每项最长 4000 字符） |
| `fuzzyMatch` | `boolean` | 否 | `true` 时启用关键词全部命中模式（`contains_all`），仅 `text` 与 `answer` 模式小游戏可用，`choice` 禁止开启 |
| `groupName` | `string` | 否 | 后台分组名（最长 60 字符，留空归为“其他”） |
| `minigame` | `AdminMinigameConfig` | `minigame` 必填 | 小游戏入口与规则配置，入口须匹配 `https://games.sitkin.top/minigames/<slug>/<10位十六进制>/index.html`，`gameConfig` UTF-8 不超过 32768 字节，`minDurationMs` 范围 `0～3600000` |

**响应**：`{ "id": "<questionId>" }`。

### PATCH `/api/questions/v1/admin/questions/{id}` — 更新题目或复制新版本

- **兼容方法**：同时接受 `POST` 与 `PATCH`。
- **幂等**：`requestId`（命令键 `save-question:{id}`）。
- **复制模式**：传入 `clone: true` 时，基于原题目与原题目通用线索创建同 `seriesKey`、`revision + 1` 的新草稿（不修改原题）。
- **原地更新**：省略或 `clone: false` 时原地更新；若题目有历史已下线场次引用（`historyCount > 0`），`reason` 变为必填（1～1000 字符）。
- **响应**：`{ "id": "<questionId>" }`。

### POST `/api/questions/v1/admin/questions/{id}/publish` — 发布题目

- **幂等**：`requestId`（命令键 `publish:game_questions:{id}`）。请求体仅需 `{ "requestId": "..." }`。
- **规则**：已发布题目重复发布幂等返回 `{ "id" }`；归档题目返回 `409 INVALID_STATE`；小游戏题会校验对应配置存在。

### POST `/api/questions/v1/admin/questions/{id}/archive` — 移出题库（归档）

- **幂等**：`requestId`（命令键 `archive:game_questions:{id}`）。
- **请求体**：`{ "requestId": "...", "reason": "归档原因（1～1000字符）" }`。
- **规则**：存在线上或草稿场次引用时返回 `409 QUESTION_IN_USE`。返回 `{ "id" }`。

### PATCH `/api/questions/v1/admin/questions/{id}/group` — 单独修改题目分组

- **幂等**：`requestId`（命令键 `set-question-group:{id}`）。不受线上场次引用锁限制。
- **请求体**：`{ "requestId": "...", "groupName": "分组名（可空，空则归为其他）", "reason": "可选原因" }`。
- **响应**：`{ "id": "<questionId>", "groupName": "最终分组名" }`。

### GET `/api/questions/v1/admin/questions/{id}/clues` — 读取题目通用线索

- **说明**：返回题目当前全部 `active` 通用线索及并发版本号 `version`（SHA-256 指纹）。
- **响应（`AdminQuestionClueSet`）**：`{ "items": AdminQuestionClue[], "version": "<sha256>" }`。

### PATCH `/api/questions/v1/admin/questions/{id}/clues` — 保存题目通用线索

- **幂等与并发**：`requestId`（命令键 `save-question-clues:{id}`）+ `expectedVersion`（不匹配返回 `409 EDIT_CONFLICT`）。不允许额外字段。归档题目返回 `409 QUESTION_DELETED`。

**请求体（`AdminQuestionClueSaveInput`）**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `requestId` | `string` | 是 | 幂等标识 |
| `reason` | `string` | 是 | 修改原因（1～1000 字符） |
| `expectedVersion` | `string` | 是 | 读取时获取的 `version` |
| `clues` | `AdminQuestionClueInput[]` | 是 | 完整活跃列表（最多 100 条），类型仅支持 `text` / `image` / `video` / `link`（不支持 `letter` / `bless`）；未保留的原有线索将被标记为 `archived` 且不可恢复 |

**响应**：返回保存后的最新 `AdminQuestionClueSet`。

---

## 场次编排与线上展示微调

已发布场次不可通过常规保存接口原地修改结构、关卡、结算或触发规则（返回 `409 PUBLISHED_IMMUTABLE`），只能通过 `live-settings` 修改白名单展示字段，或 `clone: true` 复制为新版本草稿。

### POST `/api/questions/v1/admin/sessions` — 创建场次草稿

创建、更新草稿和发布后展示设置均支持可选 `dateDisplay`。可选值为 `{"mode":"actual"}`、`{"mode":"hidden"}` 或 `{"mode":"custom","date":"2026-03-17"}`。仅指定日期允许携带 `date`，须为真实存在的公历日期 `YYYY-MM-DD`。编辑时省略保留当前规则，复制为新场次版本时恢复实际时间。配置随目录中的场次返回。

- **幂等**：`requestId`（命令键 `save-session:new`）。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `requestId` | `string` | 是 | 幂等标识 |
| `title` | `string` | 是 | 场次标题（1～200 字符） |
| `description` | `string` | 否 | 场次说明（最长 2000 字符） |
| `minLevel` / `maxLevel` | `string` | 否 | 等级定义 ID，二者均填时须满足 `minLevel.order <= maxLevel.order` |
| `presentation` | `GamePresentation` | 否 | 场次级背景、BGM、标题显示与通关演出模式 |
| `completionTarget` | `GameCompletionTarget \| null` | 否 | `{ kind: "narrative", id }` 或 `{ kind: "link", url }` |
| `levels` | `AdminSessionLevel[]` | 是 | 关卡编排（最多 100 关，含 `question`、`xp`、`autoNext`、`penaltyPolicy`、`presentationOverride`） |
| `clues` | `AdminClue[]` | 否 | 场次线索（最多 100 条，触发器 `start` / `level_completed` / `session_completed` / `manual`；可通过 `levelIndex` 或 `sessionLevel` 绑定关卡） |
| `rewardRules` | `AdminRewardRule[]` | 否 | 发奖规则（最多 100 条，触发器 `level_completed` / `session_completed`，单条数量 `1～100`） |

**响应**：`{ "id": "<sessionId>" }`。

### PATCH `/api/questions/v1/admin/sessions/{id}` — 更新场次草稿或复制新版本

- **兼容方法**：同时接受 `POST` 与 `PATCH`。
- **幂等**：`requestId`（命令键 `save-session:{id}`）。
- **规则**：`clone: true` 时基于原场次完整配置创建 `revision + 1` 的新草稿（保留历史叙事引用以便人工替换）；否则仅 `draft` 状态可更新并重建其关卡、线索和奖励规则。返回 `{ "id" }`。

### POST `/api/questions/v1/admin/sessions/{id}/publish` — 发布场次

- **幂等**：`requestId`（命令键 `publish:game_sessions:{id}`）。请求体 `{ "requestId": "..." }`。
- **发布校验**：至少包含 1 个关卡；场次内全部题目须为 `published`；全部关联叙事须为 `published` 且未删除；全部关联奖品须为 `active`。返回 `{ "id" }`。

### PATCH `/api/questions/v1/admin/sessions/{id}/live-settings` — 修改已发布场次的展示设置

- **幂等与并发**：`requestId`（命令键 `update-session-live-settings:{id}`）+ `expectedVersion`（对应目录中的 `liveSettingsVersion`，不匹配返回 `409 EDIT_CONFLICT`）。仅 `published` 场次可用（否则 `409 INVALID_STATE`）。不允许额外字段。

**请求体（`AdminSessionLiveSettingsInput`）**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `requestId` | `string` | 是 | 幂等标识 |
| `reason` | `string` | 是 | 修改原因（1～1000 字符） |
| `expectedVersion` | `string` | 是 | 当前 `liveSettingsVersion` |
| `title` / `description` | `string` | 否 | 至少提供一项可选设置 |
| `dateDisplay` | `DateDisplayPolicy` | 否 | 可单独修改，影响该场次下未另行覆盖的历史和未来记录 |
| `presentation` | `GameLivePresentation` | 否 | 仅允许 `bgmMode`、`bgmUrl`、`backgroundMode`、`backgroundUrl`、`hideTitle` |
| `levels` | `{ id, presentationOverride }[]` | 否 | 局部更新已有指定关卡的展示覆写 |
| `clues` | `{ id, position, content, autoPlay }[]` | 否 | 调整已有线索的顺序、展示文案与自动弹出开关（最终顺序不可重复） |

**响应（`AdminSessionLiveSettingsResult`）**：`{ "id": "<sessionId>", "version": "<newLiveSettingsVersion>" }`。

### POST `/api/questions/v1/admin/sessions/{id}/archive` — 下线场次

- **幂等**：`requestId`（命令键 `archive:game_sessions:{id}`）。
- **请求体**：`{ "requestId": "...", "reason": "下线原因（1～1000字符）" }`。
- **副作用**：将场次设为 `archived`，同时将该场次下所有 `assigned` / `active` 任务状态改为 `cancelled`（不回退玩家既得经验、提交记录和已发奖品）。
- **响应**：`{ "id": "<sessionId>", "cancelledCount": 3 }`。

---

## 剧情内容（信件与祝福）

### POST `/api/questions/v1/admin/narratives` — 创建叙事草稿

- **幂等**：`requestId`（命令键 `save-narrative:new`）。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `requestId` | `string` | 是 | 幂等标识 |
| `kind` | `"letter" \| "bless"` | 是 | 信件或祝福 |
| `title` | `string` | 是 | 标题（1～200 字符） |
| `payload` | `object` | 是 | `letter` 须含 `variant`（`modern`/`classical`/`magic`/`aurora`/`editorial`/`celestial`/`celadon`/`nocturne`/`postmark`）、非空 `paragraphs`（每段含 `content`、`align`、`delayMs`、`audioUrl`）及可选 `description`、`hintText`、`backgroundImages`、`pageBackgroundUrl`、`coverImageUrl`、`coverMeta`、`mainAudioUrl`、`typingSpeedMs`；`bless` 须含非空 `phrases` 及可选 `closingLines`、`mainAudioUrl` |

信件和祝福均可填写 `payload.wearableLine`，单行文本，最长 16 字符。省略、传 `null` 或留空会清除短句。超长或多行返回 `400 INVALID_INPUT`。短句只随已授权的剧情下发。可选的 `payload.wearableIcon` 接受 `orbit`（星环）、`heart`（心意）、`moon`（星月）、`rings`（双环）、`compass`（星罗盘）、`comet`（流星）、`planet`（行星）、`letter`（星笺）、`gem`（晶石）、`bloom`（花信）。省略、传 `null` 或空字符串保留纯文字，清空短句会同时清除图标。其他值返回 `400 INVALID_INPUT`。

可选的 `payload.wearableHaloColor` 指定表盘边缘的外环色，格式为 `#RRGGBB`，大小写均可，保存为大写。指定颜色不要求图标。省略、传 `null` 或空字符串恢复自动配色，清空短句会移除色值。简写、带透明度、其他格式或非字符串值返回 `400 INVALID_INPUT`。

信件的 `payload.hintText` 为可选字符串，最长 200 字符。省略、传 `null` 或留空（含纯空白）时，`modern`、`classical`、`magic` 保存为「点击开启信件」，其余六种样式保存为 `""`，由玩家端按样式显示默认提示。后六种样式的非空提示按原文保存。

`payload.coverMeta` 为可选对象，只接受下列七个键。各项均为可选字符串，去掉首尾空白后只保存非空项。省略对象、传 `null` 或全部留空时，保存结果不含 `coverMeta`。下表中的默认文案由玩家端显示，不写入草稿。

| 键 | 字符上限 | 青瓷松烟 | 远方来邮 |
| --- | --- | --- | --- |
| `badge` | 16 | 右侧竖排题签，默认「星海素笺」 | 左上邮简标签，默认「航空邮简」 |
| `seal` | 12 | 方印只显示首个 Unicode 码点，留空取标题首字，再回退到「笺」 | 邮戳上行，默认「星海邮驿」 |
| `footer` | 24 | 右下角小签，默认「青瓷松烟」 | 左下底栏落款，默认「星海实寄」 |
| `lead` | 40 | 不展示 | 邮简上方引语，默认「一封跨越山海的来信」 |
| `route` | 32 | 不展示 | 左上寄件署名，默认「星海驿站 · 亲启」 |
| `stampCenter` | 16 | 不展示 | 邮戳中行，默认 `STARWARD` |
| `stampBottom` | 12 | 不展示 | 邮戳下行，默认「实寄信笺」 |

**错误**：装帧对象格式不正确、文案超长或含未知键时返回 `400 INVALID_INPUT`。未知键即使值为空也会返回「封面装帧文案包含不支持的字段」。

**响应**：`{ "id": "<narrativeId>" }`。

### PATCH `/api/questions/v1/admin/narratives/{id}` — 更新叙事草稿或复制新版本

- **兼容方法**：同时接受 `POST` 与 `PATCH`。
- **幂等**：`requestId`（命令键 `save-narrative:{id}`）。传 `clone: true` 复制为 `revision + 1` 新草稿；原地修改仅限 `draft` 状态。返回 `{ "id" }`。
- 更新草稿时按创建规则校验并替换整份 `payload`。切换样式时需一并提交希望保留的装帧文案；青瓷松烟与远方来邮共用 `badge`、`seal`、`footer`，服务端不截断方印印文。

### POST `/api/questions/v1/admin/narratives/{id}/publish` — 发布叙事

- **幂等**：`requestId`（命令键 `publish:game_narratives:{id}`）。请求体 `{ "requestId": "..." }`。返回 `{ "id" }`。

### POST `/api/questions/v1/admin/narratives/{id}/archive` — 移出内容库（软删除）

- **幂等**：`requestId`（命令键 `archive:game_narratives:{id}`）。
- **请求体**：`{ "requestId": "...", "reason": "删除原因（1～1000字符）" }`。
- **规则**：被任意线上或草稿场次（线索或完成目标）引用时拒绝删除，返回 `409 NARRATIVE_IN_USE`。返回 `{ "id" }`。

---

## H5 小游戏版本库

未迁移 `game_minigames` / `game_minigame_releases` 时以下接口返回 `409 BACKEND_NOT_READY`。

### GET `/api/questions/v1/admin/minigames` — 列出小游戏档案、版本与引用

- **说明**：按 `-updated,-id` 返回全部小游戏档案；每个档案下附带按 `-publishedAt,-created,-id` 排列的版本列表，以及按题目去重的引用清单和 `onlineReferenceCount`。
- **响应（`AdminMinigameLibrary`）**：`{ "items": AdminMinigameEntry[] }`。

### POST `/api/questions/v1/admin/minigames/releases` — 登记小游戏发布版本

- **幂等**：`requestId`（命令键 `register-minigame-release`）。不允许额外字段。

**请求体（`AdminMinigameReleaseRegisterInput`）**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `requestId` | `string` | 是 | 幂等标识 |
| `entryUrl` | `string` | 是 | `https://games.sitkin.top/minigames/<slug>/<10位十六进制>/index.html`，自动派生 `slug`、`versionHash` 与 `manifestUrl` |
| `name` / `description` | `string` | 否 | 首次创建该 `slug` 档案时生效；重复登记同游戏时沿用原档案 |
| `defaults` | `Partial<MinigameLibraryDefaults>` | 否 | 首次建档时的默认选题模板字段（`defaultJudgeMode`、`defaultMinScore` 等） |
| `releaseNotes` | `string` | 否 | 版本说明（最长 500 字符；传 `""` 清空） |
| `protocolVersion` / `fileCount` / `totalBytes` | `integer` | 否 | 版本元数据（重复登记时 `fileCount: 0` 保留已有值） |
| `publishedAt` | `string \| null` | 否 | 带时区 ISO 时间；新建缺省为登记时间，传 `""` 或 `null` 清空 |
| `setAsLatest` | `boolean` | 否 | 默认推荐当前有效版本；传 `false` 且已有推荐版本时保留原推荐 |

**响应（`AdminMinigameReleaseRegisterResult`）**：`{ "existed": boolean, "minigame": AdminMinigameEntry, "release": AdminMinigameRelease }`。

### PATCH `/api/questions/v1/admin/minigames/{id}` — 编辑小游戏档案与默认模板

- **幂等**：`requestId`（命令键 `update-minigame:{id}`）。除 `requestId` 外至少提交一个修改字段，不允许额外字段。
- **可改字段**：`name`、`description`、`status`（`"active" | "archived"`）、`latestVersionHash`（须为该游戏有效版本，传 `""` 清空推荐），以及全部 `default*` 模板字段。
- **响应**：返回更新后的 `AdminMinigameEntry`。

### PATCH `/api/questions/v1/admin/minigames/releases/{id}` — 编辑版本说明、废弃/恢复或设为推荐

- **幂等**：`requestId`（命令键 `update-minigame-release:{id}`）。不允许额外字段。
- **可改字段**：`releaseNotes`、`status`（`"active" | "deprecated"`）、`setAsLatest`（废弃版本不可设为推荐）。废弃当前推荐版本时，服务端自动回退到最新有效版本。
- **响应（`AdminMinigameReleaseUpdateResult`）**：`{ "minigame": AdminMinigameEntry, "release": AdminMinigameRelease }`。

### DELETE `/api/questions/v1/admin/minigames/releases/{id}` — 删除无引用版本台账

- **规则**：不接受请求体。只要该 `slug + versionHash` 被任意状态（含草稿、发布、归档）的题目引用，即返回 `409 RELEASE_IN_USE`。仅删除 PocketBase 台账记录，不影响资源站静态文件；若删除的是当前推荐版本则自动回退推荐指针。
- **响应（`AdminMinigameReleaseDeleteResult`）**：`{ "id": "<releaseId>", "minigame": AdminMinigameEntry }`。
