const db = require("./db.js");
const r = require("./rules.js");
const { only } = require("./extra-validation.js");

const letters = "game_home_letters";
const views = "game_home_letter_views";
const sort = "-priority,-updated,-id";
const legacyTemplates = ["welcome", "invitation", "announcement"];
const templates = [...legacyTemplates, "immersive"];
const playerFields = [
  "deliveryScope", "triggerMode", "bgmUrl", "bgmLoop", "heroMuted",
  "template", "hideTitle", "themeMode", "badgeText", "title", "subtitle", "heroType",
  "heroUrl", "heroPosterUrl", "heroLoop", "content", "buttonText", "actionUrl", "dismissible",
];
const configFields = [
  ...playerFields, "status", "priority", "audienceType", "frequencyType",
  "maxCount", "cooldownHours", "startsAt", "endsAt",
];
const inputFields = [...configFields, "recipientIds", "reason", "expectedVersion", "requestId"];
const defaults = {
  deliveryScope: "lobby",
  triggerMode: "auto",
  bgmUrl: "",
  bgmLoop: true,
  status: "draft",
  template: "welcome",
  hideTitle: false,
  themeMode: "auto",
  badgeText: "",
  subtitle: "",
  heroType: "none",
  heroUrl: "",
  heroPosterUrl: "",
  heroLoop: false,
  content: "",
  buttonText: "",
  actionUrl: "",
  dismissible: true,
  priority: 0,
  audienceType: "all",
  frequencyType: "once",
  cooldownHours: 0,
};
const hour = 3_600_000;

function available(app) {
  try {
    app.findCollectionByNameOrId(letters);
    app.findCollectionByNameOrId(views);
    return true;
  } catch {
    return false;
  }
}

function dayInChina(time) {
  return Math.floor((time + 8 * hour) / (24 * hour));
}

function frequencyAllows(letter, view, now) {
  const count = view?.viewCount ?? 0;
  const last = Date.parse(view?.lastViewedAt ?? "");
  switch (letter.frequencyType) {
    case "once":
      return count < 1;
    case "daily":
      return count < 1 || dayInChina(last) !== dayInChina(now);
    case "every_launch":
      return true;
    case "max_count":
      return count < letter.maxCount &&
        (!letter.cooldownHours || !Number.isFinite(last) || now - last >= letter.cooldownHours * hour);
    default:
      return false;
  }
}

function active(letter, now) {
  const start = letter.getString("startsAt");
  const end = letter.getString("endsAt");
  return letter.getString("status") === "published" &&
    (!start || Date.parse(start) <= now) &&
    (!end || now < Date.parse(end));
}

function visibleTo(letter, playerId, now) {
  const audience = letter.getString("audienceType");
  return active(letter, now) &&
    (audience === "all" ||
      (audience === "selected" && db.json(letter, "recipientIds", []).includes(playerId)));
}

function frequencyConfig(letter) {
  return {
    frequencyType: letter.getString("frequencyType"),
    maxCount: letter.getInt("maxCount"),
    cooldownHours: letter.getFloat("cooldownHours"),
  };
}

function receipt(row) {
  return {
    ...db.pick(row, ["viewCount", "lastViewedAt", "lastAction", "lastRequestId"]),
    letterId: row.getString("letter"),
  };
}

function supportedTemplates(header) {
  if (!header?.trim()) return new Set(legacyTemplates);
  return new Set(header.split(",").map((name) => name.trim()).filter((name) => templates.includes(name)));
}

function presentation(row, fields = playerFields, jsonFields = []) {
  const dto = db.pick(row, fields, jsonFields);
  if (row.collection().fields.getByName("deliveryScope")) {
    dto.deliveryScope ||= "lobby";
    dto.triggerMode ||= "auto";
    dto.bgmUrl ||= "";
    dto.bgmLoop = Boolean(dto.bgmUrl && dto.bgmLoop);
    dto.heroMuted = dto.heroType === "video" && (dto.heroMuted ?? dto.template === "immersive");
  } else {
    for (const key of ["deliveryScope", "triggerMode", "bgmUrl", "bgmLoop", "heroMuted"]) delete dto[key];
  }
  dto.hideTitle = dto.template === "immersive" && dto.hideTitle === true;
  return dto;
}

function forHome(app, playerId, header, capabilities) {
  if (!available(app)) return undefined;
  try {
    const global = capabilities?.split(",").some((name) => name.trim() === "global");
    return automatic(app, playerId, header, global ? "all" : "lobby");
  } catch {
    app.logger().warn("读取首页信失败，保留其他首页内容");
    return undefined;
  }
}

function forGlobal(app, playerId, header) {
  return automatic(app, playerId, header, "global");
}

function automatic(app, playerId, header, scope) {
  const now = Date.now();
  const supported = supportedTemplates(header);
  const upgraded = app.findCollectionByNameOrId(letters).fields.getByName("triggerMode");
  if (!upgraded && scope === "global") return { items: [] };
  const scopeFilter = scope === "global" ? " && deliveryScope='global'" :
    scope === "lobby" ? " && deliveryScope!='global'" : "";
  const filter = upgraded ? " && triggerMode!='direct'" + scopeFilter : "";
  const candidates = db.all(app, letters, "status='published'" + filter, {}, sort);
  if (!candidates.length) return { items: [] };
  const seen = new Map(db.all(app, views, "player={:playerId}", { playerId })
    .map((row) => [row.getString("letter"), receipt(row)]));
  const items = [];
  for (const letter of candidates) {
    if (supported.has(letter.getString("template")) && visibleTo(letter, playerId, now) &&
        frequencyAllows(frequencyConfig(letter), seen.get(letter.id), now)) {
      items.push(presentation(letter));
      if (items.length === 3) break;
    }
  }
  return { items };
}

function eligible(app, letter, playerId, now) {
  if (!letter || !visibleTo(letter, playerId, now)) return false;
  const view = db.maybe(app, views, "player={:playerId} && letter={:id}", { playerId, id: letter.id });
  return frequencyAllows(frequencyConfig(letter), view && receipt(view), now);
}

function readOne(app, playerId, id, header) {
  const row = /^[A-Za-z0-9_-]{1,100}$/.test(id) && db.maybe(app, letters, "id={:id}", { id });
  if (!row || !supportedTemplates(header).has(row.getString("template")) || !eligible(app, row, playerId, Date.now()))
    r.fail("NOT_FOUND", "首页信不可用", 404);
  return presentation(row);
}

function ack(e, id, body) {
  only(body, ["action", "requestId"], "首页信回执");
  const action = choice(body.action, ["cta", "dismiss"], "回执动作");
  const requestId = r.text(body.requestId === undefined ? "" : body.requestId, "请求标识", 100, false);
  let result;
  e.app.runInTransaction((app) => {
    const player = db.actor(app, e);
    if (!available(app)) r.fail("NOT_FOUND", "首页信不可用", 404);
    const letter = db.maybe(app, letters, "id={:id}", { id });
    const now = Date.now();
    if (!letter || !visibleTo(letter, player.id, now))
      r.fail("NOT_FOUND", "首页信不可用", 404);

    const row = db.maybe(app, views, "player={:player} && letter={:letter}", {
      player: player.id, letter: id,
    });
    const prior = row && receipt(row);
    // 同一次展示的重试仍可读取回执，即使它已用完当前频次。
    if (requestId && prior?.lastRequestId === requestId) {
      result = prior;
      return;
    }
    if (action === "dismiss" && !letter.getBool("dismissible"))
      r.fail("INVALID_INPUT", "此首页信需要点击主按钮确认，不能手动关闭");
    if (!frequencyAllows(frequencyConfig(letter), prior, now))
      r.fail("NOT_FOUND", "首页信不可用", 404);
    const changes = {
      viewCount: (prior?.viewCount ?? 0) + 1,
      lastViewedAt: new Date(now).toISOString(),
      lastAction: action,
      lastRequestId: requestId,
    };
    if (row) {
      for (const [key, value] of Object.entries(changes)) row.set(key, value);
      app.save(row);
      result = receipt(row);
    } else {
      result = receipt(db.create(app, views, { letter: id, player: player.id, ...changes }));
    }
  });
  return result;
}

function choice(value, options, name) {
  if (!options.includes(value)) r.fail("INVALID_INPUT", "请选择有效的" + name);
  return value;
}

function flag(value, name) {
  if (typeof value !== "boolean") r.fail("INVALID_INPUT", name + "须为布尔值");
  return value;
}

function url(value, name, internal = false) {
  if (typeof value === "string" && (/[\s\x00-\x1f\x7f]/.test(value) ||
      (internal && /^\/%(?:2f|5c)/i.test(value))))
    r.fail("INVALID_INPUT", name + "格式不正确");
  return r.safeUrl(r.text(value, name, 2000, false), internal);
}

function time(value, name) {
  if (value === "" || value === undefined || value === null) return "";
  const format = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/;
  if (typeof value !== "string" || !format.test(value) || /\s/.test(value))
    r.fail("INVALID_INPUT", name + "须使用包含时区的 ISO 日期时间");
  const result = r.date(value, name);
  const date = value.slice(0, 10);
  if (new Date(date + "T00:00:00Z").toISOString().slice(0, 10) !== date)
    r.fail("INVALID_INPUT", name + "日期无效");
  return result;
}

function recipients(app, value) {
  if (!Array.isArray(value) || !value.length)
    r.fail("INVALID_INPUT", "请至少选择一位玩家");
  const ids = [...new Set(value.map((id) => r.text(id, "玩家标识", 100)))];
  const players = arrayOf(new DynamicModel({ id: "" }));
  app.db().newQuery("SELECT id FROM game_players WHERE id IN (SELECT value FROM json_each({:ids}))")
    .bind({ ids: JSON.stringify(ids) }).all(players);
  if (players.length !== ids.length) r.fail("INVALID_INPUT", "所选玩家包含不存在的账号");
  return ids;
}

function normalize(app, input) {
  const heroType = choice(input.heroType, ["none", "image", "video", "lottie"], "主视觉类型");
  const heroUrl = url(input.heroUrl, "主视觉链接");
  const poster = url(input.heroPosterUrl, "封面链接");
  const loop = flag(input.heroLoop, "循环播放");
  const playable = heroType === "video" || heroType === "lottie";
  if (heroType !== "none" && !heroUrl)
    r.fail("INVALID_INPUT", "请填写主视觉链接");
  const startsAt = time(input.startsAt, "开始时间");
  const endsAt = time(input.endsAt, "结束时间");
  if (startsAt && endsAt && Date.parse(startsAt) >= Date.parse(endsAt))
    r.fail("INVALID_INPUT", "结束时间须晚于开始时间");
  const audienceType = choice(input.audienceType, ["all", "selected"], "受众");
  const frequencyType = choice(input.frequencyType,
    ["once", "daily", "every_launch", "max_count"], "频次");
  const cooldown = input.cooldownHours;
  if (!Number.isFinite(cooldown) || cooldown < 0)
    r.fail("INVALID_INPUT", "冷却小时数须为大于或等于 0 的数字");
  const template = choice(input.template, templates, "卡片模板");
  const bgmUrl = url(input.bgmUrl, "背景音乐链接");
  const bgmLoop = flag(input.bgmLoop, "背景音乐循环播放");
  const heroMuted = flag(input.heroMuted === undefined ? template === "immersive" : input.heroMuted, "视频静音");
  const hideTitle = flag(input.hideTitle, "隐藏页面标题") && template === "immersive";
  const content = r.text(input.content, "正文", 16000, false);
  const badgeText = r.text(input.badgeText, "角标文案", 32, false);
  const subtitle = r.text(input.subtitle, "副说明", 160, false);
  if (hideTitle && heroType === "none" && !content && !badgeText && !subtitle)
    r.fail("INVALID_INPUT", "隐藏页面标题时，请至少设置主视觉、正文、角标或副说明中的一项");
  return {
    status: choice(input.status, ["draft", "published", "archived"], "状态"),
    deliveryScope: choice(input.deliveryScope, ["lobby", "global"], "展示范围"),
    triggerMode: choice(input.triggerMode, ["auto", "direct"], "触发方式"),
    bgmUrl,
    bgmLoop: Boolean(bgmUrl && bgmLoop),
    heroMuted: heroType === "video" && heroMuted,
    template,
    hideTitle,
    themeMode: choice(input.themeMode, ["auto", "dark", "light"], "主题模式"),
    badgeText,
    title: r.text(input.title, "标题", 80),
    subtitle,
    heroType,
    heroUrl: heroType === "none" ? "" : heroUrl,
    heroPosterUrl: playable ? poster : "",
    heroLoop: playable && loop,
    content,
    buttonText: r.text(input.buttonText, "主按钮文案", 40, false),
    actionUrl: url(input.actionUrl, "跳转地址", true),
    dismissible: flag(input.dismissible, "允许手动关闭"),
    priority: r.integer(input.priority, "优先级", -Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER),
    audienceType,
    recipientIds: audienceType === "selected" ? recipients(app, input.recipientIds) : [],
    frequencyType,
    maxCount: frequencyType === "max_count" ? r.integer(input.maxCount, "最多展示次数", 1, Number.MAX_SAFE_INTEGER) : 0,
    cooldownHours: frequencyType === "max_count" ? cooldown : 0,
    startsAt,
    endsAt,
  };
}

function stats(app, id = "") {
  const rows = arrayOf(new DynamicModel({ letter: "", reachedPlayers: 0, totalViews: 0 }));
  app.db().newQuery("SELECT letter, COUNT(*) AS reachedPlayers, SUM(viewCount) AS totalViews " +
    "FROM game_home_letter_views " + (id ? "WHERE letter={:id} " : "") + "GROUP BY letter")
    .bind(id ? { id } : {}).all(rows);
  return new Map(Array.from(rows, (row) => [row.letter, {
    reachedPlayers: row.reachedPlayers, totalViews: row.totalViews,
  }]));
}

function config(row) {
  return presentation(row, configFields, ["recipientIds"]);
}

function adminDto(row, counts) {
  const fields = config(row);
  const updated = row.getString("updated");
  return {
    ...fields,
    createdBy: row.getString("createdBy"),
    created: row.getString("created"),
    updated,
    version: $security.sha256(r.canonical({ ...fields, updated })),
    ...(counts ?? { reachedPlayers: 0, totalViews: 0 }),
  };
}

function save(app, actor, id, body) {
  only(body, inputFields, "首页信配置");
  const reason = r.text(body.reason ?? "", "操作原因", 1000, false);
  const row = id ? db.get(app, letters, id) : null;
  const before = row && adminDto(row);
  checkVersion(before, body.expectedVersion);
  const input = { ...defaults, ...before, ...body };
  if (!before?.bgmUrl && body.bgmUrl && body.bgmLoop === undefined) input.bgmLoop = true;
  if (before?.heroType !== "video" && body.heroType === "video" && body.heroMuted === undefined)
    input.heroMuted = input.template === "immersive";
  const fields = normalize(app, input);
  const changed = Object.keys(fields).filter((key) =>
    !before || r.canonical(before[key]) !== r.canonical(fields[key]));
  let action = "create_home_letter";
  let saved = row;
  if (row) {
    if (!changed.length) return { id: row.id, version: before.version };
    for (const [key, value] of Object.entries(fields)) row.set(key, value);
    app.save(row);
    action = "update_home_letter";
    if (fields.status !== before.status) {
      if (fields.status === "published") action = "publish_home_letter";
      if (fields.status === "archived") action = "archive_home_letter";
    }
  } else {
    saved = db.create(app, letters, { ...fields, createdBy: actor.id });
  }
  db.audit(app, actor, action, saved, reason, body.requestId, {
    fields: changed,
    before: before && auditConfig(before),
    after: auditConfig(fields),
  });
  return { id: saved.id, version: adminDto(saved).version };
}

function auditConfig(fields) {
  return {
    status: fields.status,
    audienceType: fields.audienceType,
    recipientCount: fields.recipientIds?.length ?? 0,
  };
}

function checkVersion(before, expected) {
  if (expected !== undefined && expected !== before?.version)
    r.fail("VERSION_CONFLICT", "首页信已被其他人修改，请刷新后核对", 409);
}

function remove(app, actor, id, body) {
  only(body, ["reason", "expectedVersion", "requestId"], "移除首页信");
  const reason = r.text(body.reason ?? "", "操作原因", 1000, false);
  const row = db.get(app, letters, id);
  let counts = stats(app, id).get(id);
  // Keep letter references intact even before a wearable player clicks or dismisses.
  let linked;
  try { linked = app.findCollectionByNameOrId("game_wearable_activations"); } catch { /* old database */ }
  if (!counts && linked && db.maybe(app, linked.name, "homeLetter={:id}", { id }))
    counts = { reachedPlayers: 0, totalViews: 0 };
  const before = adminDto(row, counts);
  checkVersion(before, body.expectedVersion);
  const status = counts ? "archived" : "deleted";
  if (!counts || before.status !== "archived") {
    if (counts) {
      row.set("status", "archived");
      app.save(row);
    }
    db.audit(app, actor, counts ? "archive_home_letter" : "delete_home_letter", row, reason, body.requestId, {
      before: auditConfig(before), after: { status }, reachedPlayers: before.reachedPlayers,
    });
    if (!counts) app.delete(row);
  }
  return { id, status };
}

function pushLetter(e, id, body) {
  only(body, ["requestId", "reason", "title", "body"], "首页信推送");
  const reason = r.text(body.reason ?? "", "操作原因", 1000, false);
  const title = r.text(body.title ?? "", "通知标题", 1000, false);
  const message = r.text(body.body ?? "", "通知副文", 1000, false);
  return db.command(e, "push-home-letter:" + id, body, true, (app, actor) => {
    const letter = db.get(app, letters, id);
    if (!active(letter, Date.now())) r.fail("INVALID_INPUT", "仅可推送有效期内已发布的首页信");
    if (letter.getString("audienceType") !== "selected")
      r.fail("INVALID_INPUT", "仅支持向已订阅个人旅途通知的指定玩家推送");
    const push = require("./push.js");
    if (!push.enabled()) r.fail("PUSH_DISABLED", "系统推送未开启", 409);
    const enqueued = push.enqueueHomeLetter(app, letter, title, message);
    db.audit(app, actor, "push_home_letter", letter, reason, body.requestId, { enqueued });
    return { enqueued };
  });
}

function admin(e, segments, readBody) {
  if (e.auth && e.auth.collection().name !== "game_admins")
    r.fail("FORBIDDEN", "请使用有权限的后台账号", 403);
  const method = e.request.method;
  if (method === "GET") {
    const { role } = db.adminIdentity(e.app, e);
    if (!["auditor", "operator", "superadmin"].includes(role))
      r.fail("FORBIDDEN", "此账号没有查看权限", 403);
    if (segments.length) r.fail("NOT_FOUND", "接口不存在", 404);
    requireAvailable(e.app);
    const counts = stats(e.app);
    const items = db.all(e.app, letters, "", {}, sort).map((row) => adminDto(row, counts.get(row.id)));
    // An empty list must still distinguish a pre-upgrade server from a migrated one.
    const supportsDelivery = !!e.app.findCollectionByNameOrId(letters).fields.getByName("deliveryScope") &&
      !!e.app.findCollectionByNameOrId("game_invitations").fields.getByName("homeLetter") &&
      !!e.app.findCollectionByNameOrId("game_push_deliveries").fields.getByName("pushTitle");
    return supportsDelivery ? { items, supportsDelivery } : { items };
  }
  db.requireOperator(e.app, e);
  const [id] = segments;
  if (method === "POST" && segments.length === 2 && segments[1] === "push")
    return pushLetter(e, id, r.object(readBody(e), "首页信推送"));
  if (!(method === "POST" && !segments.length) &&
      !(segments.length === 1 && (method === "PATCH" || method === "DELETE")))
    r.fail("NOT_FOUND", "接口不存在", 404);
  const body = r.object(readBody(e), "首页信请求");
  const execute = (app, actor) => {
    requireAvailable(app);
    return method === "DELETE" ? remove(app, actor, id, body) : save(app, actor, id, body);
  };
  if (body.requestId !== undefined)
    return db.command(e, ["home-letter", method, id || "create"].join(":"), body, true, execute);
  let result;
  e.app.runInTransaction((app) => {
    db.requireOperator(app, e);
    result = execute(app, db.actor(app, e, true));
  });
  return result;
}

function requireAvailable(app) {
  if (!available(app)) r.fail("BACKEND_NOT_READY", "首页信尚未完成迁移", 409);
}

module.exports = { forHome, forGlobal, readOne, eligible, ack, admin, frequencyAllows, supportedTemplates };
