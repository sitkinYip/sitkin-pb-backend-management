import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { createTestServer } from "./server.mjs";

const root = "/api/questions/v1";
const earlier = "2026-11-01T00:00:00Z";
const later = "2026-11-02T00:00:00Z";
const categories = ["star_letters", "session_clues"];

test("private mailbox archive projects and paginates current grants on real PocketBase", { timeout: 120000 }, async (t) => {
  const server = await createTestServer();
  t.after(() => server.stop());
  const ok = (response) => {
    assert.equal(response.status, 200, `${JSON.stringify(response.data)}\n${server.logs()}`);
    return response.data;
  };
  const raw = (table, body, id) => server.request(`/api/collections/${table}/records${id ? `/${id}` : ""}`, {
    token: server.superToken, method: id ? "PATCH" : "POST", body,
  }).then(ok);
  const call = (route, token) => server.request(root + route, { token });
  const archive = (category, token, params = {}) =>
    call(`/mailbox/archive?${new URLSearchParams({ category, ...params })}`, token);
  const detail = (assignment, token) => call(`/mailbox/session-clues/${assignment}`, token);
  const adminId = ok(await call("/admin/me", server.adminToken)).id;
  const player = async (account, mustChangePassword = false) => {
    const password = randomUUID();
    const record = await raw("game_players", {
      account, displayName: "归档测试", status: "active", password,
      passwordConfirm: password, mustChangePassword,
    });
    const login = ok(await server.request("/api/collections/game_players/auth-with-password", {
      method: "POST", body: { identity: account, password },
    }));
    return { id: record.id, token: login.token };
  };
  const owner = await player("archive_owner");
  const other = await player("archive_other");
  const reset = await player("archive_reset", true);
  const disabled = await player("archive_disabled");
  await raw("game_players", { status: "disabled" }, disabled.id);

  const version = () => ({ status: "published", revision: 1, seriesKey: randomUUID() });
  const note = await raw("game_narratives", { ...version(), status: "archived", kind: "letter", title: "旧版信纸" });
  const finale = await raw("game_narratives", { ...version(), kind: "bless", title: "终章祝福" });
  const question = await raw("game_questions", { ...version(), kind: "text", title: "私密题目" });
  const session = async (title, levelCount, completionTarget = null) => {
    const result = await raw("game_sessions", { ...version(), title, completionTarget });
    const levels = [];
    for (let position = 1; position <= levelCount; position++) {
      levels.push(await raw("game_session_levels", { session: result.id, question: question.id, position, xp: 1 }));
    }
    return { ...result, levels };
  };
  const scene = await session("组合和信笺", 2, { kind: "narrative", id: note.id });
  const terminal = await session("仅有终章", 2, { kind: "narrative", id: finale.id });
  const single = await session("单题", 1);
  const assign = (subject, scene, status = "completed", fields = {}) => raw("game_assignments", {
    player: subject.id, session: scene.id, seriesKey: scene.seriesKey, assignedBy: adminId, status,
    startedAt: earlier, endsAt: later, completedAt: status === "completed" ? later : "", ...fields,
  });
  const definition = (scene, position, fields = {}) => raw("game_clues", {
    session: scene.id, trigger: "session_completed", kind: "text", position,
    content: { title: "组合", text: "授权后的正文", url: "", imageUrls: [], buttonText: "知道了" }, ...fields,
  });
  const grant = (assignment, clue, unlockedAt = earlier, sourceType = "session_completed") =>
    raw("game_clue_unlocks", { assignment: assignment.id, clue: clue.id, unlockedAt, sourceType });
  const letter = await definition(scene, 1, {
    trigger: "start", kind: "letter", narrative: note.id, content: { title: "先发信笺", text: "信笺摘要" },
  });
  const lower = await definition(scene, 2);
  const tied = [await definition(scene, 3), await definition(scene, 3, {
    autoPlay: true, content: { title: "   ", text: "含富媒体的正文", url: "", imageUrls: [], buttonText: "知道了" },
  })].sort((a, b) => a.id.localeCompare(b.id));
  const bound = await definition(scene, 4, { sessionLevel: scene.levels[0].id });
  await definition(scene, 5);
  const oneClue = await definition(single, 1);

  const completed = await assign(owner, scene);
  await grant(completed, letter);
  await grant(completed, lower, later);
  await grant(completed, tied[0]);
  await grant(completed, tied[1], earlier, "manual");
  await grant(completed, bound);
  const active = await assign(owner, scene, "active");
  await grant(active, letter);
  await grant(active, tied[1]);
  const cancelled = await assign(owner, scene, "cancelled");
  await grant(cancelled, letter);
  await grant(cancelled, tied[1]);
  const pendingScene = await session("未入场", 2);
  const pendingLetter = await definition(pendingScene, 0, { kind: "letter", narrative: note.id });
  const notStarted = await assign(owner, pendingScene, "assigned", { startedAt: "" });
  await grant(notStarted, pendingLetter);
  const singleAssignment = await assign(owner, single);
  await grant(singleAssignment, oneClue);
  const finaleAssignment = await assign(owner, terminal);
  const another = await assign(other, scene);
  await grant(another, tied[1]);

  await t.test("requires an active player and applies current ownership and reading rules", async () => {
    for (const operation of [
      (token) => archive("star_letters", token),
      (token) => detail(completed.id, token),
    ]) {
      assert.equal((await operation()).status, 401);
      assert.equal((await operation(server.adminToken)).status, 401);
      assert.equal((await operation(reset.token)).data.error.code, "PASSWORD_CHANGE_REQUIRED");
      assert.ok([401, 403].includes((await operation(disabled.token)).status));
    }
    assert.equal((await detail(completed.id, other.token)).status, 404);
    assert.equal((await detail(another.id, owner.token)).status, 404);
    for (const assignment of [active, cancelled, notStarted, singleAssignment, finaleAssignment]) {
      assert.equal((await detail(assignment.id, owner.token)).status, 404);
    }

    const stars = ok(await archive("star_letters", owner.token));
    assert.deepEqual(stars.items.map((item) => item.id).sort(), [
      `${completed.id}:${note.id}`, `${active.id}:${note.id}`, `${finaleAssignment.id}:${finale.id}`,
    ].sort());
    const grantItem = stars.items.find((item) => item.assignmentId === completed.id);
    assert.deepEqual(grantItem, {
      id: `${completed.id}:${note.id}`, assignmentId: completed.id, contentId: note.id,
      title: "先发信笺", description: "信笺摘要", sessionTitle: scene.title,
      sentAt: "2026-11-01 00:00:00.000Z", origin: "grant",
    });
    assert.equal(stars.items[0].origin, "finale");
    assert.equal(stars.items[0].title, "旅途终章");
    assert.equal(ok(await call(`/assignments/${completed.id}/narratives/${note.id}`, owner.token)).id, note.id);
    await raw("game_clues", { content: { title: "先发信笺", text: "长".repeat(500) } }, letter.id);
    const bounded = ok(await archive("star_letters", owner.token)).items.find((item) => item.assignmentId === completed.id);
    assert.equal(bounded.description, "长".repeat(240));

    const list = ok(await archive("session_clues", owner.token));
    const opened = ok(await detail(completed.id, owner.token));
    assert.deepEqual(list.items, [opened.item]);
    assert.equal(opened.item.clueId, tied[1].id);
    assert.equal(opened.item.title, tied[1].content.title.trim() || "本场线索");
    assert.equal(opened.item.unlockedAt, opened.clue.unlockedAt);
    assert.deepEqual(Object.keys(opened.item).sort(), ["assignmentId", "clueId", "id", "sessionTitle", "title", "unlockedAt"]);
    const gameplay = ok(await call(`/assignments/${completed.id}`, owner.token));
    assert.deepEqual(opened.clue, gameplay.clues.find((clue) => clue.id === tied[1].id));
    const uncached = await fetch(`${server.base}${root}/mailbox/archive?category=session_clues`, {
      headers: { Authorization: owner.token },
    });
    assert.equal(uncached.status, 200);
    assert.equal(uncached.headers.get("cache-control"), "private, no-store");
  });

  await t.test("walks stable keysets over tied dates without changing gameplay or receipts", async () => {
    for (let index = 0; index < 51; index++) {
      const historical = await assign(owner, scene);
      await grant(historical, letter);
      await grant(historical, tied[1]);
    }
    const businessTables = ["game_assignments", "game_clue_unlocks", "game_level_progress", "game_answer_submissions",
      "game_xp_ledger", "game_player_rewards", "game_notification_receipts", "game_command_receipts"];
    const store = new DatabaseSync(path.join(server.dataDirectory(), "data.db"), { readOnly: true });
    try {
      const snapshot = () => businessTables.map((table) => store.prepare(`SELECT * FROM ${table} ORDER BY id`).all());
      const before = snapshot();
      for (const category of categories) {
        const count = category === "star_letters" ? 54 : 52;
        const sorted = ok(await archive(category, owner.token, { limit: "50" }));
        const first = ok(await archive(category, owner.token));
        const second = ok(await archive(category, owner.token, { cursor: first.nextCursor }));
        const last = ok(await archive(category, owner.token, { cursor: second.nextCursor }));
        assert.equal(first.items.length, 24);
        assert.equal(second.items.length, 24);
        assert.equal(last.items.length, count - 48);
        assert.equal(last.nextCursor, null);
        assert.equal(sorted.items.length, 50);
        const walked = [...first.items, ...second.items, ...last.items];
        assert.deepEqual(walked.slice(0, 50), sorted.items);
        assert.equal(new Set(walked.map((item) => item.id)).size, count);
        assert.deepEqual(walked.slice(category === "star_letters" ? 1 : 0).map((item) => item.id),
          walked.slice(category === "star_letters" ? 1 : 0).map((item) => item.id).sort());
        assert.equal((await archive(category, other.token, { cursor: first.nextCursor })).status, 400);
        const tampered = (first.nextCursor[0] === "A" ? "B" : "A") + first.nextCursor.slice(1);
        assert.equal((await archive(category, owner.token, { cursor: tampered })).status, 400);
        assert.equal((await archive(categories.find((value) => value !== category), owner.token,
          { cursor: first.nextCursor })).status, 400);
      }
      for (const params of [{ limit: "51" }, { limit: "0" }, { limit: "1.5" }, { cursor: "forged" }]) {
        assert.equal((await archive("star_letters", owner.token, params)).status, 400);
      }
      assert.equal((await archive("unknown", owner.token)).status, 400);
      assert.deepEqual(snapshot(), before);
    } finally {
      store.close();
    }
  });

  await t.test("withdrawal removes former entries and stops detail reads immediately", async () => {
    await raw("game_assignments", { status: "cancelled" }, completed.id);
    assert.equal((await detail(completed.id, owner.token)).status, 404);
    await raw("game_sessions", { status: "archived" }, scene.id);
    assert.equal((await detail(another.id, other.token)).status, 404);
    assert.deepEqual(ok(await archive("session_clues", owner.token)).items, []);
    assert.deepEqual(ok(await archive("star_letters", owner.token)).items.map((item) => item.assignmentId), [finaleAssignment.id]);
  });
});
