const db = require(`${__hooks}/lib/db.js`);
const r = require(`${__hooks}/lib/rules.js`);
const archiveDates = require(`${__hooks}/lib/archive-dates.js`);

const defaultLimit = 24;
const maxLimit = 50;
const maxCursorLength = 256;

function playerAssignments(onlyAssignment = false) {
  return `
    SELECT a.id, a.session, a.status, a.startedAt, a.completedAt,
           s.title AS sessionTitle, s.completionTarget
    FROM game_assignments AS a
    JOIN game_sessions AS s ON s.id = a.session AND s.status = 'published'
    WHERE a.player = {:player} AND a.status != 'cancelled'
      ${onlyAssignment ? "AND a.id = {:assignment}" : ""}`;
}

// The same winning grant drives the list and a fresh single-assignment read.
function sessionClues(onlyAssignment = false) {
  return `
    WITH owned AS (${playerAssignments(onlyAssignment)}),
    ranked AS (
      SELECT a.id AS assignmentId, a.sessionTitle, c.id AS clueId,
             a.id || ':' || c.id AS id, u.unlockedAt AS eventAt,
             ROW_NUMBER() OVER (PARTITION BY a.id ORDER BY c.position DESC, c.id DESC) AS rank
      FROM owned AS a
      JOIN game_clue_unlocks AS u ON u.assignment = a.id
      JOIN game_clues AS c ON c.id = u.clue
      WHERE a.status = 'completed' AND a.startedAt != ''
        AND c.sessionLevel = '' AND c.trigger = 'session_completed' AND c.kind = 'text'
        AND EXISTS (
          SELECT 1 FROM game_session_levels AS l WHERE l.session = a.session LIMIT 1 OFFSET 1
        )
    ), eligible AS (SELECT * FROM ranked WHERE rank = 1)`;
}

const starLetters = `
  WITH owned AS (${playerAssignments()}),
  candidates AS (
    SELECT a.id AS assignmentId, a.sessionTitle, n.id AS contentId, u.unlockedAt AS eventAt,
           c.id AS clueId, c.position, 0 AS priority
    FROM owned AS a
    JOIN game_clue_unlocks AS u ON u.assignment = a.id
    JOIN game_clues AS c ON c.id = u.clue
    JOIN game_narratives AS n ON n.id = c.narrative
    WHERE a.startedAt != '' AND c.kind IN ('letter', 'bless')
    UNION ALL
    SELECT a.id, a.sessionTitle, n.id, a.completedAt, '', 0, 1
    FROM owned AS a
    JOIN game_narratives AS n ON n.id = json_extract(a.completionTarget, '$.id')
    WHERE a.status = 'completed' AND json_extract(a.completionTarget, '$.kind') = 'narrative'
  ), ranked AS (
    SELECT *, ROW_NUMBER() OVER (
      PARTITION BY assignmentId, contentId ORDER BY priority, position, clueId
    ) AS rank
    FROM candidates
  ), eligible AS (
    SELECT *, assignmentId || ':' || contentId AS id FROM ranked WHERE rank = 1
  )`;

const keyset = `
  SELECT * FROM eligible
  WHERE {:cursorId} = '' OR eventAt < {:cursorTime} OR (eventAt = {:cursorTime} AND id > {:cursorId})
  ORDER BY eventAt DESC, id ASC LIMIT {:limit}`;

const sessionClueItem = `json_object(
  'id', page.id, 'assignmentId', page.assignmentId, 'clueId', page.clueId,
  'sessionTitle', page.sessionTitle, 'title', COALESCE(json_extract(c.content, '$.title'), ''),
  'unlockedAt', page.eventAt)`;

const starLetterPage = `${starLetters}, page AS (${keyset})
  SELECT json_object(
    'id', page.id, 'assignmentId', page.assignmentId, 'contentId', page.contentId,
    'title', CASE WHEN page.priority = 1 THEN '旅途终章' ELSE
      COALESCE(NULLIF(json_extract(c.content, '$.title'), ''), '星海信笺') END,
    'description', CASE WHEN page.priority = 1 THEN page.sessionTitle ELSE
      substr(COALESCE(NULLIF(json_extract(c.content, '$.description'), ''), json_extract(c.content, '$.text'), ''), 1, 240) END,
    'sessionTitle', page.sessionTitle, 'sentAt', page.eventAt,
    'origin', CASE WHEN page.priority = 1 THEN 'finale' ELSE 'grant' END
  ) AS payload
  FROM page LEFT JOIN game_clues AS c ON c.id = page.clueId
  ORDER BY page.eventAt DESC, page.id ASC`;

const sessionCluePage = `${sessionClues()}, page AS (${keyset})
  SELECT ${sessionClueItem} AS payload
  FROM page JOIN game_clues AS c ON c.id = page.clueId
  ORDER BY page.eventAt DESC, page.id ASC`;

const sessionClueDetail = `${sessionClues(true)}
  SELECT json_object('item', ${sessionClueItem}, 'clue', json_object(
    'id', c.id, 'source', 'session', 'definitionId', c.id, 'question', '',
    'sessionLevel', c.sessionLevel, 'trigger', c.trigger, 'kind', c.kind,
    'position', c.position, 'narrative', c.narrative,
    'autoPlay', json(CASE WHEN c.autoPlay THEN 'true' ELSE 'false' END),
    'content', json(c.content), 'unlockedAt', page.eventAt
  )) AS payload
  FROM eligible AS page JOIN game_clues AS c ON c.id = page.clueId`;

function readRows(app, query, values) {
  const rows = arrayOf(new DynamicModel({ payload: "" }));
  app.db().newQuery(query).bind(values).all(rows);
  return Array.from(rows, (row) => JSON.parse(row.payload));
}

function normalizeClueTitle(item) {
  item.title = item.title.trim() || "本场线索";
  return item;
}

function readCursor(cursor, player, category) {
  if (cursor === undefined) return { cursorId: "", cursorTime: "" };
  const key = cursorKey(player, category);
  let boundary;
  try {
    if (typeof cursor !== "string" || !cursor || cursor.length > maxCursorLength) throw new Error();
    const plain = $security.decrypt(cursor, key);
    boundary = JSON.parse(typeof plain === "string" ? plain : String.fromCharCode(...plain));
    if (!boundary || typeof boundary.id !== "string" || !/^[a-z0-9]{15}:[a-z0-9]{15}$/.test(boundary.id) ||
        typeof boundary.time !== "string" || (boundary.time && !Number.isFinite(Date.parse(boundary.time))))
      throw new Error();
  } catch (_) {
    r.fail("INVALID_INPUT", "归档分页游标无效，请刷新列表");
  }
  return { cursorId: boundary.id, cursorTime: boundary.time };
}

function cursorKey(player, category) {
  return $security.sha256(`mailbox-archive:v1:${category}:${player.id}:${player.tokenKey()}`).slice(0, 32);
}

function list(e) {
  const player = db.actor(e.app, e);
  e.response.header().set("Cache-Control", "private, no-store");
  const { category, limit: rawLimit, cursor } = e.requestInfo().query;
  if (category !== "star_letters" && category !== "session_clues")
    r.fail("INVALID_INPUT", "未知的归档分类");
  const limit = rawLimit === undefined ? defaultLimit : Number(rawLimit);
  if (rawLimit !== undefined && (!/^[1-9][0-9]?$/.test(rawLimit) || limit > maxLimit))
    r.fail("INVALID_INPUT", "归档分页大小无效");
  const stars = category === "star_letters";
  const rows = readRows(e.app, stars ? starLetterPage : sessionCluePage, {
    player: player.id,
    ...readCursor(cursor, player, category),
    limit: limit + 1,
  });
  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit);
  if (!stars) items.forEach(normalizeClueTitle);
  const last = items[items.length - 1];
  const nextCursor = hasMore ? $security.encrypt(JSON.stringify({
    id: last.id,
    time: stars ? last.sentAt : last.unlockedAt,
  }), cursorKey(player, category)) : null;
  return { category, items: archiveDates.decorate(e.app, items, "archive"), nextCursor };
}

function clue(e, assignmentId) {
  const player = db.actor(e.app, e);
  e.response.header().set("Cache-Control", "private, no-store");
  const [detail] = readRows(e.app, sessionClueDetail, { player: player.id, assignment: assignmentId });
  if (!detail) r.fail("NOT_FOUND", "本场线索不可查看", 404);
  normalizeClueTitle(detail.item);
  archiveDates.decorate(e.app, [detail.item], "archive");
  return detail;
}

module.exports = { list, clue };
