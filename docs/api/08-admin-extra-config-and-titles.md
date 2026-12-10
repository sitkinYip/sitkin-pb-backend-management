# 专属头衔与通用扩展配置

本文档覆盖玩家专属等级头衔与 JSON 扩展配置体系的全部管理端接口。两者均用于在不频繁迁移数据库结构的前提下扩展展示文案或前端附加字段，不改变经验、答案、奖品或权限规则。全部端点均需 `operator` 或 `superadmin` 权限。

## 专属等级头衔

未迁移 `game_player_level_titles` 集合时写接口返回 `409 BACKEND_NOT_READY`。

### GET `/api/questions/v1/admin/players/{id}/titles` — 读取玩家专属等级头衔列表

- **说明**：返回指定玩家全部历史及生效的专属头衔记录（含 `active` 与 `revoked`）。
- **响应**：`{ "items": PlayerLevelTitle[] }`，每项含 `id`、`player`、`level`、`name`、`status`、`revision`、`updated`。

### POST `/api/questions/v1/admin/players/{id}/titles` — 保存或撤销专属等级头衔

- **幂等与并发**：`requestId`（命令键 `player-title:{id}`）+ `expectedRevision`（首次配置为 `0`，冲突返回 `409 EDIT_CONFLICT`）。不允许额外字段。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `requestId` | `string` | 是 | 幂等标识 |
| `levelId` | `string` | 是 | 等级定义 ID |
| `action` | `"save" \| "revoke"` | 是 | 保存覆盖名称或撤销恢复默认等级名（无记录时撤销返回 `404 NOT_FOUND`） |
| `name` | `string` | `save` 必填 | 专属头衔名称（1～60 字符） |
| `expectedRevision` | `integer` | 是 | 当前版本号 |
| `reason` | `string` | 是 | 操作原因（1～1000 字符） |

**响应**：`{ "id": "<titleRecordId>", "revision": <newRevision> }`。

---

## 扩展字段定义

未迁移 `game_extra_definitions` / `game_extra_configs` 时以下全部扩展接口返回 `409 BACKEND_NOT_READY`。

### GET `/api/questions/v1/admin/extra-definitions` — 列出扩展字段定义

- **响应**：按 `key` 升序返回 `{ "items": ExtraDefinition[] }`。

### POST `/api/questions/v1/admin/extra-definitions` — 创建或更新扩展字段定义

- **幂等与并发**：`requestId`（命令键 `save-extra-definition`）+ `expectedRevision`（新建为 `0`，冲突返回 `409 EDIT_CONFLICT`）。不允许额外字段；总数上限 100 个。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `requestId` | `string` | 是 | 幂等标识 |
| `id` | `string` | 更新必填 | 已有字段定义 ID |
| `key` | `string` | 是 | 命名空间标识，字母开头、仅含字母/数字/下划线、最长 60 字符（更新时不可改名，禁用 `__proto__`/`prototype`/`constructor`） |
| `label` | `string` | 是 | 显示名称（1～100 字符） |
| `status` | `"active" \| "disabled"` | 是 | 启用或停用 |
| `expectedRevision` | `integer` | 是 | 当前版本 |
| `reason` | `string` | 是 | 操作原因（1～1000 字符） |
| `schema` | `ExtraDefinition["schema"]` | 是 | 含 `scopes`、`contexts`、`visibility`（`player` / `admin`）、`renderer`（`none` / `text`）与 `fields`（根节点须为 `object`，最多嵌套 4 层，每层最多 50 属性，单份配置 ≤ 16 KiB） |

兼容性规则：

- `renderer = "text"` 时，`fields.properties.text` 必须为必填 `string`。
- `scopes` 中的每个范围都必须适用于所选 `contexts`（如 `rank` 仅适用于 `profile`）。
- 一旦该定义已有下发记录，更新时只允许增加新的**可选**属性，且所有存量配置必须继续通过新 Schema 校验；改变类型、可见性、输出位置或范围须创建新定义。

**响应**：返回保存后的 `ExtraDefinition`。

---

## 扩展配置查询、预览、下发与排查

继承优先级从低到高依次为：`global` → `rank`（或 `question` → `session` → `assignment` → `session_level` → `assignment_level`）；同一层内「指定玩家」覆盖「公共默认（`public`）」。

### POST `/api/questions/v1/admin/extra-configs/query` — 分页查询已下发的扩展配置

- **请求体**（不允许额外字段，所有筛选均可选）：

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `definitionId` | `string` | 否 | 按字段定义 ID 筛选 |
| `playerId` | `string` | 否 | 按指定接收玩家筛选 |
| `scopeType` | `ExtraScope` | 否 | 按目标范围筛选 |
| `batchId` | `string` | 否 | 按批次 `lastRequestId` 筛选 |
| `page` | `integer` | 否 | 页码（`1～10000`，默认 `1`，每页固定 20 条，按 `-updated,-id` 排序） |

- **响应**：`{ "items": ExtraConfig[], "hasMore": boolean, "page": number }`。

### POST `/api/questions/v1/admin/extra-configs/preview` — 预览下发、屏蔽或撤销影响

- **说明**：只读演算，计算受影响玩家、跳过玩家、规范化后的 `extra` 与当前状态指纹 `version`（供下一步 `dispatch` 作为 `expectedVersion` 提交）。不允许额外字段。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `definitionId` | `string` | 是 | 字段定义 ID（非 `revoke` 操作要求定义处于 `active`） |
| `scopeType` | `"global" \| "rank" \| "question" \| "session" \| "assignment" \| "session_level" \| "assignment_level"` | 是 | 目标范围，须在定义允许的 `scopes` 内 |
| `scopeId` | `string` | 非 `global` 必填 | 目标对象 ID（`assignment_level` 时为关卡 ID） |
| `assignmentId` | `string` | 仅 `assignment_level` 必填 | 关联任务 ID |
| `audience` | `"public" \| "all" \| "selected"` | 是 | `public` 为公共默认（含未来用户，不能绑定专属任务）；`all` 单批上限 100 位有效玩家 |
| `playerIds` | `string[]` | `selected` 必填 | 玩家 ID 列表（最多 100 人） |
| `action` | `"value" \| "suppress" \| "revoke"` | 是 | 写入值、屏蔽继承值或撤销绑定 |
| `extra` | `Record<string, ExtraJson>` | 仅 `value` 必填 | 符合字段 Schema 的 JSON 对象（非 `value` 操作禁止传此字段） |
| `reason` | `string` | 是 | 操作原因（1～1000 字符） |

**响应（`ExtraPreview`）**：`{ "version", "recipientIds", "skippedIds", "normalizedExtra", "items": [{ "playerId", "before", "action" }] }`。

### POST `/api/questions/v1/admin/extra-configs/dispatch` — 执行下发、屏蔽或撤销

- **幂等与并发**：`requestId`（命令键 `dispatch-extra`）+ `expectedVersion`（须与最新 `preview` 计算的 `version` 一致，否则返回 `409 EDIT_CONFLICT`）。请求体在 `preview` 字段基础上增加必填的 `requestId` 与 `expectedVersion`。
- **响应**

```json
{
  "requestId": "req-extra-001",
  "recipientIds": ["ply000000000001"],
  "skippedIds": [],
  "results": [
    {
      "id": "exc000000000001",
      "playerId": "ply000000000001",
      "revision": 1,
      "status": "active"
    }
  ]
}
```

### POST `/api/questions/v1/admin/extra-configs/revoke-batch` — 按批次撤销刚刚下发的配置

- **幂等与并发**：`requestId`（命令键 `revoke-extra-batch`）。逐条校验 `lastRequestId === batchId`、`revision` 一致且 `status === "active"`，任一条变化返回 `409 EDIT_CONFLICT`。不允许额外字段。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `requestId` | `string` | 是 | 幂等标识 |
| `batchId` | `string` | 是 | 原下发批次的 `requestId` |
| `reason` | `string` | 是 | 撤销原因（1～1000 字符） |
| `records` | `Array<{ id: string, revision: number }>` | 是 | 待撤销记录列表（1～100 条，ID 不可重复） |

**响应**：`{ "changed": <实际撤销条数> }`。

### POST `/api/questions/v1/admin/extra-configs/inspect` — 排查玩家在指定位置的生效值

- **说明**：只读演算某位玩家在 `profile`、`assignment` 或 `level` 实际拿到的合并结果与命中的配置来源。不允许额外字段。

**请求体**

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `playerId` | `string` | 是 | 目标玩家 ID |
| `context` | `"profile" \| "assignment" \| "level"` | 是 | 输出位置 |
| `assignmentId` | `string` | `assignment` / `level` 必填 | 属于该玩家的任务 ID |
| `sessionLevelId` | `string` | `level` 必填 | 属于该任务场次的关卡 ID |

**响应**

```json
{
  "extra": {},
  "extraDisplay": [],
  "sources": {
    "profileGreeting": {
      "id": "exc000000000001",
      "targetKey": "global",
      "recipientKey": "public",
      "mode": "value",
      "revision": 1
    }
  }
}
```
