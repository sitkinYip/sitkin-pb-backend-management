const db = require(`${__hooks}/lib/db.js`);
const r = require(`${__hooks}/lib/rules.js`);
const minigames = require(`${__hooks}/lib/minigames.js`);
const { only } = require(`${__hooks}/lib/extra-validation.js`);

const games = "game_minigames";
const releases = "game_minigame_releases";
const releaseSort = "-publishedAt,-created,-id";
const defaultFields = [
  ["defaultJudgeMode", "judgeMode"],
  ["defaultMinScore", "minScore"],
  ["defaultMinDurationMs", "minDurationMs"],
  ["defaultBgmPolicy", "bgmPolicy"],
  ["defaultOrientation", "orientation"],
  ["defaultAllowReplay", "allowReplay"],
  ["defaultActionLabel", "actionLabel"],
  ["defaultGameConfig", "gameConfig"],
];
const defaultKeys = defaultFields.map(([key]) => key);
const jsonDefaults = ["defaultMinScore", "defaultGameConfig"];

function available(app) {
  try {
    app.findCollectionByNameOrId(games);
    app.findCollectionByNameOrId(releases);
    return true;
  } catch {
    return false;
  }
}

function requireAvailable(app) {
  if (!available(app)) r.fail("BACKEND_NOT_READY", "小游戏库尚未完成迁移", 409);
}

function readDefaults(row) {
  const fields = {};
  for (const key of defaultKeys)
    fields[key] = jsonDefaults.includes(key) ? db.json(row, key) : row.get(key);
  return fields;
}

function normalizeDefaults(input) {
  const settings = { judgeMode: "result" };
  for (const [key, name] of defaultFields)
    if (input[key] !== undefined) settings[name] = input[key];
  const normalized = minigames.normalizeSettings(settings);
  const fields = {};
  for (const [key, name] of defaultFields) fields[key] = normalized[name];
  return fields;
}

function referencesBySlug(app, slug) {
  const rows = arrayOf(new DynamicModel({
    slug: "", versionHash: "", questionId: "", title: "", status: "", revision: 0,
  }));
  app.db().newQuery(`
    SELECT qm.slug, qm.versionHash, q.id AS questionId, q.title, q.status, q.revision
    FROM game_question_minigames qm
    INNER JOIN game_questions q ON q.id = qm.question
    ${slug === undefined ? "" : "WHERE qm.slug = {:slug}"}
    ORDER BY q.id
  `).bind(slug === undefined ? {} : { slug }).all(rows);
  const grouped = new Map();
  for (const row of rows) {
    if (!grouped.has(row.slug)) grouped.set(row.slug, []);
    grouped.get(row.slug).push({
      versionHash: row.versionHash, questionId: row.questionId,
      title: row.title, status: row.status, revision: row.revision,
    });
  }
  return grouped;
}

function referenceCounts(references) {
  return {
    referenceCount: references.length,
    onlineReferenceCount: references.filter((reference) => reference.status === "published").length,
  };
}

function releaseDto(row, latestVersionHash, references) {
  const release = db.pick(row, [
    "minigame", "slug", "versionHash", "entryUrl", "manifestUrl", "protocolVersion",
    "fileCount", "totalBytes", "releaseNotes", "status", "createdBy",
  ]);
  return {
    ...release,
    publishedAt: row.getString("publishedAt"),
    created: row.getString("created"),
    updated: row.getString("updated"),
    isLatest: release.versionHash === latestVersionHash && release.status === "active",
    references,
    ...referenceCounts(references),
  };
}

function entryDto(row, releaseRows, references = []) {
  const byHash = new Map();
  const questions = new Map();
  for (const { versionHash, ...reference } of references) {
    if (!byHash.has(versionHash)) byHash.set(versionHash, []);
    byHash.get(versionHash).push(reference);
    questions.set(reference.questionId, reference);
  }
  const game = db.pick(row, ["slug", "name", "description", "status", "latestVersionHash", "createdBy"]);
  return {
    ...game,
    ...readDefaults(row),
    created: row.getString("created"),
    updated: row.getString("updated"),
    ...referenceCounts([...questions.values()]),
    releases: releaseRows.map((release) => releaseDto(
      release, game.latestVersionHash, byHash.get(release.getString("versionHash")) || [],
    )),
  };
}

function gameEntry(app, row) {
  const slug = row.getString("slug");
  return entryDto(
    row,
    db.all(app, releases, "minigame={:id}", { id: row.id }, releaseSort),
    referencesBySlug(app, slug).get(slug),
  );
}

function releaseResult(app, game, row) {
  const minigame = gameEntry(app, game);
  return { minigame, release: minigame.releases.find((release) => release.id === row.id) };
}

function list(e) {
  let items;
  e.app.runInTransaction((app) => {
    db.requireOperator(app, e);
    requireAvailable(app);
    const rows = db.all(app, games, "", {}, "-updated,-id");
    const byGame = new Map(rows.map((row) => [row.id, []]));
    for (const release of db.all(app, releases, "", {}, releaseSort))
      byGame.get(release.getString("minigame"))?.push(release);
    const references = referencesBySlug(app);
    items = rows.map((row) => entryDto(row, byGame.get(row.id), references.get(row.getString("slug"))));
  });
  return { items };
}

function gameMetadata(body) {
  const fields = {};
  if (body.name !== undefined) fields.name = r.text(body.name, "小游戏名称", 60);
  if (body.description !== undefined)
    fields.description = r.text(body.description, "小游戏描述", 500, false);
  return fields;
}

function releaseMetadata(body) {
  const fields = {};
  if (body.releaseNotes !== undefined)
    fields.releaseNotes = r.text(body.releaseNotes, "版本说明", 500, false);
  for (const [key, label, min] of [
    ["protocolVersion", "协议版本", 1], ["fileCount", "文件数", 0], ["totalBytes", "字节数", 0],
  ]) {
    if (body[key] !== undefined) fields[key] = r.integer(body[key], label, min, Number.MAX_SAFE_INTEGER);
  }
  if (body.publishedAt !== undefined) fields.publishedAt = r.date(body.publishedAt, "发布时间");
  return fields;
}

function validateSetAsLatest(value) {
  if (value !== undefined && typeof value !== "boolean")
    r.fail("INVALID_INPUT", "设为推荐版本须为布尔值");
}

function saveFields(app, row, fields) {
  if (!Object.keys(fields).length) return;
  for (const [key, value] of Object.entries(fields)) row.set(key, value);
  app.save(row);
}

function setLatest(app, game, versionHash) {
  if (game.getString("latestVersionHash") !== versionHash)
    saveFields(app, game, { latestVersionHash: versionHash });
}

function replaceLatest(app, game, release) {
  if (game.getString("latestVersionHash") !== release.getString("versionHash")) return;
  const [next] = app.findRecordsByFilter(
    releases, "minigame={:id} && status='active'", releaseSort, 1, 0, { id: game.id },
  );
  setLatest(app, game, next ? next.getString("versionHash") : "");
}

function registerRelease(e, body) {
  return db.command(e, "register-minigame-release", body, true, (app, actor) => {
    only(body, [
      "requestId", "entryUrl", "name", "description", "releaseNotes", "protocolVersion",
      "fileCount", "totalBytes", "publishedAt", "setAsLatest", "defaults",
    ], "小游戏版本登记");
    validateSetAsLatest(body.setAsLatest);
    const entry = minigames.parseEntryUrl(body.entryUrl);
    const { slug, versionHash } = entry;
    const metadata = releaseMetadata(body);
    const gameFields = gameMetadata(body);
    const defaults = body.defaults === undefined ? {} : body.defaults;
    only(defaults, defaultKeys, "小游戏默认模板");
    const template = normalizeDefaults(defaults);

    const game = db.maybe(app, games, "slug={:slug}", { slug }) || db.create(app, games, {
      slug, name: slug, status: "active", createdBy: actor.id, ...gameFields, ...template,
    });
    let release = db.maybe(app, releases, "slug={:slug} && versionHash={:versionHash}", { slug, versionHash });
    const existed = Boolean(release);
    if (release) {
      if (metadata.fileCount === 0) delete metadata.fileCount;
      saveFields(app, release, metadata);
    } else {
      release = db.create(app, releases, {
        minigame: game.id,
        ...entry,
        manifestUrl: entry.entryUrl.replace(/index\.html$/, "starward-game.json"),
        protocolVersion: 1, fileCount: 0, totalBytes: 0, publishedAt: db.now(),
        status: "active", createdBy: actor.id, ...metadata,
      });
    }
    if (release.getString("status") === "active" &&
        (body.setAsLatest !== false || !game.getString("latestVersionHash")))
      setLatest(app, game, versionHash);
    db.audit(app, actor, "register_minigame_release", release, "", body.requestId, {
      minigameId: game.id, slug, versionHash, existed, latestVersionHash: game.getString("latestVersionHash"),
    });
    return { existed, ...releaseResult(app, game, release) };
  }, requireAvailable);
}

function updateMinigame(e, id, body) {
  return db.command(e, `update-minigame:${id}`, body, true, (app, actor) => {
    only(body, ["requestId", "name", "description", "status", "latestVersionHash", ...defaultKeys], "小游戏档案");
    const changedFields = Object.keys(body).filter((key) => key !== "requestId");
    if (!changedFields.length) r.fail("INVALID_INPUT", "请选择要修改的小游戏档案字段");
    const game = db.get(app, games, id);
    const fields = gameMetadata(body);
    if (body.status !== undefined) {
      if (!["active", "archived"].includes(body.status)) r.fail("INVALID_INPUT", "小游戏档案状态无效");
      fields.status = body.status;
    }
    if (body.latestVersionHash !== undefined) {
      const hash = body.latestVersionHash;
      if (typeof hash !== "string" || (hash !== "" && !db.maybe(
        app, releases, "minigame={:id} && versionHash={:hash} && status='active'", { id, hash },
      ))) r.fail("INVALID_INPUT", "推荐版本须为该小游戏的有效版本");
      fields.latestVersionHash = hash;
    }
    if (defaultKeys.some((key) => body[key] !== undefined))
      Object.assign(fields, normalizeDefaults({ ...readDefaults(game), ...body }));
    saveFields(app, game, fields);
    db.audit(app, actor, "update_minigame", game, "", body.requestId, { changedFields });
    return gameEntry(app, game);
  }, requireAvailable);
}

function updateRelease(e, id, body) {
  return db.command(e, `update-minigame-release:${id}`, body, true, (app, actor) => {
    only(body, ["requestId", "releaseNotes", "status", "setAsLatest"], "小游戏版本");
    validateSetAsLatest(body.setAsLatest);
    const release = db.get(app, releases, id);
    const game = db.get(app, games, release.getString("minigame"));
    const fields = releaseMetadata(body);
    if (body.status !== undefined) {
      if (!["active", "deprecated"].includes(body.status)) r.fail("INVALID_INPUT", "小游戏版本状态无效");
      fields.status = body.status;
    }
    const status = fields.status || release.getString("status");
    if (body.setAsLatest === true && status !== "active")
      r.fail("INVALID_INPUT", "废弃版本不能设为推荐版本");
    saveFields(app, release, fields);
    if (status === "deprecated") replaceLatest(app, game, release);
    else if (body.setAsLatest === true) setLatest(app, game, release.getString("versionHash"));
    db.audit(app, actor, "update_minigame_release", release, "", body.requestId, {
      status, latestVersionHash: game.getString("latestVersionHash"),
      changedFields: Object.keys(body).filter((key) => key !== "requestId"),
    });
    return releaseResult(app, game, release);
  }, requireAvailable);
}

function deleteRelease(e, id) {
  let result;
  e.app.runInTransaction((app) => {
    db.requireOperator(app, e);
    requireAvailable(app);
    const release = db.get(app, releases, id);
    const game = db.get(app, games, release.getString("minigame"));
    const slug = release.getString("slug");
    const versionHash = release.getString("versionHash");
    const refs = db.all(app, "game_question_minigames", "slug={:slug} && versionHash={:versionHash}", { slug, versionHash });
    if (refs.length)
      r.fail("RELEASE_IN_USE", `该版本正被 ${refs.length} 道题目引用，无法删除台账记录`, 409);
    app.delete(release);
    replaceLatest(app, game, release);
    db.audit(app, e.auth, "delete_minigame_release", release, "", "", {
      minigameId: game.id, slug, versionHash, latestVersionHash: game.getString("latestVersionHash"),
    });
    result = { id, minigame: gameEntry(app, game) };
  });
  return result;
}

module.exports = { available, requireAvailable, list, registerRelease, updateMinigame, updateRelease, deleteRelease };
