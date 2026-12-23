const db = require(`${__hooks}/lib/db.js`);
const r = require(`${__hooks}/lib/rules.js`);
const game = require(`${__hooks}/lib/gameplay.js`);
const admin = require(`${__hooks}/lib/admin.js`);
const accounts = require(`${__hooks}/lib/admin-accounts.js`);
const extras = require(`${__hooks}/lib/extra-config.js`);
const titles = require(`${__hooks}/lib/player-titles.js`);
const push = require(`${__hooks}/lib/push.js`);
const pushSettings = require(`${__hooks}/lib/push-settings.js`);
const subscriptions = require(`${__hooks}/lib/push-subscriptions.js`);
const journeySubscription = require(`${__hooks}/lib/push-journey-subscription.js`);
const progressWatches = require(`${__hooks}/lib/progress-watches.js`);
const mailboxArchive = require(`${__hooks}/lib/mailbox-archive.js`);
const archiveDates = require(`${__hooks}/lib/archive-dates.js`);
const invitations = require(`${__hooks}/lib/invitations.js`);
const minigameLibrary = require(`${__hooks}/lib/minigame-library.js`);
const milestones = require("./milestones.js");
const wearable = require(`${__hooks}/lib/wearable.js`);
const homeLetters = require(`${__hooks}/lib/home-letters.js`);
function readBody(e) {
  return JSON.parse(JSON.stringify(e.requestInfo().body || {}));
}
function profile(e, body) {
  for (const key of Object.keys(body))
    if (!["displayName", "removeAvatar"].includes(key))
      r.fail("INVALID_INPUT", "个人资料包含不允许修改的字段");
  let result;
  e.app.runInTransaction((app) => {
    const player = db.actor(app, e, false, true);
    if (body.displayName !== undefined)
      player.set("displayName", r.text(body.displayName, "昵称", 40));
    // requestInfo() has already parsed multipart fields. PocketBase throws
    // ErrMissingFile for an absent avatar, so check for a file before reading it.
    const form = e.request.multipartForm;
    const avatarHeaders = form && form.file && form.file.avatar;
    const files =
      avatarHeaders && avatarHeaders.length
        ? e.findUploadedFiles("avatar")
        : [];
    if (files.length > 1) r.fail("INVALID_INPUT", "只能上传一张头像");
    if (files.length) player.set("avatar", files);
    else if (body.removeAvatar === true || body.removeAvatar === "true")
      player.set("avatar", "");
    try {
      app.validate(player);
    } catch {
      r.fail("INVALID_INPUT", "资料无效：头像仅支持 JPG、PNG、WebP，最大 2MB");
    }
    app.save(player);
    result = game.me(app, player);
  });
  return result;
}
function changePassword(e, body) {
  r.text(body.oldPassword, "旧密码", 72);
  r.password(body.password, "新密码");
  if (body.password.length < 10 || body.password !== body.passwordConfirm)
    r.fail("INVALID_INPUT", "新密码至少 10 位，且两次输入相同");
  if (body.oldPassword === body.password)
    r.fail("INVALID_INPUT", "新密码不能与旧密码相同");
  let result;
  e.app.runInTransaction((app) => {
    const player = db.actor(app, e, false, true);
    if (!player.validatePassword(body.oldPassword))
      r.fail("INVALID_PASSWORD", "旧密码不正确", 400);
    player.setPassword(body.password);
    player.refreshTokenKey();
    player.set("mustChangePassword", false);
    app.save(player);
    result = { token: player.newAuthToken(), player: game.me(app, player) };
  });
  return result;
}
function assignments(app, playerId) {
  return {
    items: db
      .all(
        app,
        "game_assignments",
        "player={:id} && session.status='published'",
        { id: playerId },
        "order,-created,-id",
      )
      .map((row) => game.summary(app, row)),
  };
}
function rewards(app, playerId) {
  const items = db.all(app, "game_player_rewards", "player={:id}", { id: playerId }, "-created,-id")
    .map((row) => game.grantDto(row));
  return { items: archiveDates.decorate(app, items, "playerReward") };
}
function notificationVisible(note, now) {
  if (!note || note.getString("status") !== "sent") return false;
  const expiresAt = note.getString("expiresAt");
  return !(expiresAt && Date.parse(expiresAt) <= now);
}
function notifications(app, playerId) {
  const now = Date.now();
  return {
    items: db
      .all(
        app,
        "game_notification_receipts",
        "player={:id}",
        { id: playerId },
        "-created,-id",
      )
      .map((receipt) => {
        const note = db.get(
          app,
          "game_notifications",
          receipt.getString("notification"),
        );
        if (!notificationVisible(note, now)) return null;
        return {
          ...db.pick(note, [
            "title",
            "content",
            "popupTitle",
            "buttonText",
            "sentAt",
          ]),
          readAt: receipt.getString("readAt"),
          assignmentId: receipt.getString("assignment"),
        };
      })
      .filter(Boolean),
  };
}
function readAllNotifications(e, body) {
  r.object(body, "批量已读");
  if (Object.keys(body).some((key) => key !== "ids"))
    r.fail("INVALID_INPUT", "批量已读包含不支持的字段");
  const ids = [...new Set(
    r.list(body.ids, "通知", 200).map((id) => r.text(id, "通知标识", 100)),
  )];
  if (!ids.length) r.fail("INVALID_INPUT", "请至少提供一条通知");
  const items = [];
  e.app.runInTransaction((app) => {
    const player = db.actor(app, e);
    const params = { player: player.id };
    const requested = ids.map((id, index) => {
      const key = `note${index}`;
      params[key] = id;
      return `notification={:${key}}`;
    }).join(" || ");
    const receipts = new Map(
      db.all(app, "game_notification_receipts", `player={:player} && (${requested})`, params)
        .map((receipt) => [receipt.getString("notification"), receipt]),
    );
    const readAt = db.now();
    const now = Date.parse(readAt);
    for (const id of ids) {
      const receipt = receipts.get(id);
      if (!receipt) continue;
      const note = db.maybe(app, "game_notifications", "id={:id}", { id });
      if (!notificationVisible(note, now)) continue;
      if (!receipt.getString("readAt")) {
        receipt.set("readAt", readAt);
        app.save(receipt);
      }
      items.push({ id, readAt: receipt.getString("readAt") });
    }
  });
  return { items };
}
function sendNotification(e, body) {
  return db.command(e, "send-notification", body, true, (app, actor) => {
    const purpose = body.messagePurpose === undefined ? "announcement" : body.messagePurpose;
    if (!["journey", "personal_journey", "announcement"].includes(purpose))
      r.fail("INVALID_INPUT", "请选择正确的通知用途");
    if (purpose === "journey" && body.target !== "session")
      r.fail("INVALID_INPUT", "剧情来信和关卡消息必须关联具体场次");
    if (purpose === "personal_journey" && body.target !== "selected")
      r.fail("INVALID_INPUT", "定向旅途消息必须选择具体玩家");
    let players;
    let assignments = [];
    if (body.target === "all")
      players = db.all(app, "game_players", 'status="active"');
    else if (body.target === "selected")
      players = [...new Set(r.list(body.playerIds, "玩家", 1000))].map((id) =>
        db.get(app, "game_players", id),
      );
    else if (body.target === "session") {
      db.get(app, "game_sessions", body.sessionId);
      assignments = db.all(app, "game_assignments", 'session={:id} && status!="cancelled"',
        { id: body.sessionId }, "-created,-id");
      const ids = [...new Set(assignments.map((a) => a.getString("player")))];
      players = ids.map((id) => db.get(app, "game_players", id));
    } else r.fail("INVALID_INPUT", "请选择通知接收范围");
    if (purpose === "personal_journey" && !players.some((player) => player.getString("status") === "active"))
      r.fail("INVALID_INPUT", "请选择至少一位有效玩家");
    const note = db.create(app, "game_notifications", {
      title: r.text(body.title, "通知标题", 200),
      content: r.text(body.content, "通知正文", 16000),
      popupTitle: r.text(body.popupTitle || "", "弹窗标题", 500, false),
      buttonText: r.text(body.buttonText || "知道了", "按钮文字", 100),
      sentAt: db.now(),
      expiresAt: r.date(body.expiresAt, "过期时间"),
      status: "sent",
      createdBy: actor.id,
    });
    const recipients = players.filter(
      (p) => p.getString("status") === "active",
    );
    if (purpose !== "announcement") subscriptions.notice(app, note,
      purpose === "journey" ? "session" : "account", purpose === "journey" ? body.sessionId : "");
    for (const player of recipients) {
      const assignment = purpose === "journey" && assignments.find((a) => a.getString("player") === player.id);
      const receipt = db.create(app, "game_notification_receipts", {
        notification: note.id,
        player: player.id,
        ...(assignment ? { assignment: assignment.id } : {}),
      });
      push.enqueue(app, player, "inbox", receipt, note.getString("expiresAt"));
    }
    db.audit(app, actor, "send_notification", note, "", body.requestId, {
      count: recipients.length,
    });
    return { id: note.id, recipientIds: recipients.map((p) => p.id) };
  });
}
function saveNarrative(e, id, body) {
  return db.command(
    e,
    `save-narrative:${id || "new"}`,
    body,
    true,
    (app, actor) => {
      const previous = id ? db.get(app, "game_narratives", id) : null;
      const fields = admin.version(
        app,
        "game_narratives",
        previous,
        body.clone === true,
      );
      const source =
        previous && body.clone
          ? db.pick(previous, ["kind", "title"], ["payload"])
          : body;
      if (!["letter", "bless"].includes(source.kind))
        r.fail("INVALID_INPUT", "未知叙事类型");
      const payload = require(`${__hooks}/lib/narratives.js`).payload(
        source.kind,
        source.payload,
      );
      Object.assign(fields, {
        kind: source.kind,
        title: r.text(source.title, "标题", 200),
        payload,
      });
      let row;
      if (previous && !body.clone) {
        row = previous;
        for (const key of Object.keys(fields)) row.set(key, fields[key]);
        app.save(row);
      } else row = db.create(app, "game_narratives", fields);
      db.audit(app, actor, "save_narrative", row, "", body.requestId);
      return { id: row.id };
    },
  );
}
function saveRanks(e, body) {
  return db.command(e, "save-ranks", body, true, (app, actor) => {
    const entries = r.list(body.levels, "等级", 100),
      existing = game.ranks(app);
    if (
      !entries.length ||
      entries[0].minTotalXp !== 0 ||
      entries.length < existing.length
    )
      r.fail("INVALID_INPUT", "第一级必须从 0 开始，已有等级不能删除");
    let last = -1;
    for (const [index, entry] of entries.entries()) {
      r.integer(entry.minTotalXp, "累计经验");
      if (entry.minTotalXp <= last) r.fail("INVALID_INPUT", "经验下限必须递增");
      last = entry.minTotalXp;
      r.text(entry.name, "等级名称", 60);
      if (existing[index] && entry.id !== existing[index].id)
        r.fail("INVALID_INPUT", "已有等级不能重新排序");
    }
    // Temporary unique values avoid collisions when several thresholds move together.
    for (const [index, entry] of existing.entries()) {
      const row = db.get(app, "game_level_definitions", entry.id);
      row.set("minTotalXp", 10000000 + index);
      app.save(row);
    }
    for (const [index, entry] of entries.entries()) {
      const fields = {
        order: index + 1,
        name: entry.name.trim(),
        minTotalXp: entry.minTotalXp,
        visualConfig: entry.visualConfig || {},
      };
      const row = existing[index]
        ? db.get(app, "game_level_definitions", existing[index].id)
        : db.create(app, "game_level_definitions", fields);
      if (existing[index]) {
        for (const key of Object.keys(fields)) row.set(key, fields[key]);
        app.save(row);
      }
      db.audit(
        app,
        actor,
        "save_rank",
        row,
        r.text(body.reason, "调整原因", 1000),
        body.requestId,
        { minTotalXp: entry.minTotalXp },
      );
    }
    return { changed: entries.length };
  });
}
function manualGrant(e, body) {
  return db.command(e, "manual-grant", body, true, (app, actor) => {
    const player = db.get(app, "game_players", body.playerId),
      reward = db.get(app, "game_rewards", body.rewardId);
    const reason = r.text(body.reason, "发奖原因", 1000);
    const row = db.create(app, "game_player_rewards", {
      player: player.id,
      sourceKey: `manual:${actor.id}:${body.requestId}`,
      reward: reward.id,
      quantity: r.integer(body.quantity || 1, "数量", 1, 100),
      status: "available",
      snapshot: db.pick(reward, [
        "name",
        "image",
        "description",
        "claimMethod",
        "publicInstructions",
      ]),
    });
    const dateDiff = body.dateDisplay !== undefined
      ? archiveDates.save(app, "playerReward", row.id, body.dateDisplay) : null;
    db.audit(app, actor, "manual_grant", row, reason, body.requestId, dateDiff ? { dateDisplay: dateDiff } : {});
    return { id: row.id };
  });
}
function handle(e, explicitPath) {
  const path = explicitPath || e.request.pathValue("path").replace(/\/$/, "");
  const parts = path.split("/"),
    method = e.request.method;
  if (parts[0] === "admin" && parts[1] === "invitations")
    return admin.handleInvitations(e, parts.slice(2));
  if (parts[0] === "admin" && parts[1] === "home-letters") {
    e.response.header().set("Cache-Control", "private, no-store");
    return homeLetters.admin(e, parts.slice(2), readBody);
  }
  const body = method === "GET" || method === "DELETE" ? {} : readBody(e);
  if (path === "me/milestones" && method === "GET") {
    e.response.header().set("Cache-Control", "private, no-store");
    return milestones.mine(e);
  }
  if (parts[0] === "me" && parts[1] === "wearable") {
    e.response.header().set("Cache-Control", "private, no-store");
    if (parts.length === 2 && method === "GET") return wearable.config(e);
    if (parts.length === 4 && method === "POST" && ["trigger", "presented"].includes(parts[3]))
      return wearable.deliver(e, parts[2], parts[3], body);
  }
  if (path === "me" && method === "GET")
    return game.me(e.app, db.actor(e.app, e, false, true));
  if (path === "me/profile" && method === "PATCH") return profile(e, body);
  if (path === "me/change-password" && method === "POST")
    return changePassword(e, body);
  if (path === "me/push/register" && method === "POST")
    return push.register(e, body);
  if (path === "me/push/unregister" && method === "POST")
    return push.unregister(e, body);
  if (path === "push/revoke" && method === "POST") return push.revoke(e, body);
  if (path === "me/push/journey-subscription" && method === "GET") return journeySubscription.read(e);
  if (path === "me/push/journey-subscription" && method === "PUT") return journeySubscription.save(e, body);
  if (path === "me/push/subscriptions" && method === "GET") return subscriptions.list(e);
  if (parts[0] === "me" && parts[1] === "progress-watches") {
    if (parts.length === 2 && method === "GET") return progressWatches.list(e);
    if (parts.length === 3 && method === "GET") return progressWatches.read(e, parts[2]);
    if (parts.length === 3 && method === "PUT") return progressWatches.save(e, parts[2], body);
  }
  if (path === "home" && method === "GET") {
    const player = db.actor(e.app, e);
    e.response.header().set("Cache-Control", "private, no-store");
    const letters = homeLetters.forHome(e.app, player.id, e.request.header.get("X-Home-Letter-Templates"),
      e.request.header.get("X-Home-Letter-Capabilities"));
    return {
      assignments: assignments(e.app, player.id),
      rewards: rewards(e.app, player.id),
      notifications: notifications(e.app, player.id),
      ...(letters ? { homeLetters: letters } : {}),
    };
  }
  if (method === "GET" && parts[0] === "home-letters" && parts.length === 2) {
    e.response.header().set("Cache-Control", "private, no-store");
    const player = db.actor(e.app, e);
    const header = e.request.header.get("X-Home-Letter-Templates");
    return parts[1] === "global" ? homeLetters.forGlobal(e.app, player.id, header)
      : homeLetters.readOne(e.app, player.id, parts[1], header);
  }
  if (method === "POST" && parts[0] === "home-letters" && parts[2] === "ack" && parts.length === 3) {
    e.response.header().set("Cache-Control", "private, no-store");
    return homeLetters.ack(e, parts[1], body);
  }
  if (path === "assignments" && method === "GET")
    return assignments(e.app, db.actor(e.app, e).id);
  if (path === "mailbox/archive" && method === "GET") return mailboxArchive.list(e);
  if (method === "GET" && parts[0] === "mailbox" && parts[1] === "session-clues" && parts.length === 3)
    return mailboxArchive.clue(e, parts[2]);
  if (parts[0] === "assignments" && parts[1]) {
    if (parts.length === 3 && parts[2] === "push-subscription") {
      if (method === "GET") return subscriptions.read(e, parts[1]);
      if (method === "PUT") return subscriptions.save(e, parts[1], body);
    }
    if (parts.length === 2 && method === "GET")
      return game.detail(
        e.app,
        game.assignment(e.app, parts[1], db.actor(e.app, e).id),
      );
    if (parts[2] === "start" && parts.length === 3 && method === "POST")
      return game.start(e, parts[1], body);
    if (parts.length === 4 && parts[2] === "minigame" && parts[3] === "start" && method === "POST") {
      e.response.header().set("Cache-Control", "private, no-store");
      return game.startMinigame(e, parts[1], body);
    }
    if (parts[2] === "answers" && parts.length === 3 && method === "POST") {
      if (body.minigame !== undefined)
        e.response.header().set("Cache-Control", "private, no-store");
      return game.answer(e, parts[1], body, push.enqueueProgress);
    }
    if (parts[2] === "narratives" && parts.length === 4 && method === "GET") {
      const row = game.assignment(e.app, parts[1], db.actor(e.app, e).id),
        view = game.detail(e.app, row);
      const completionAccess =
        view.status === "completed" &&
        view.completionTarget &&
        view.completionTarget.kind === "narrative" &&
        view.completionTarget.id === parts[3];
      if (
        !completionAccess &&
        !view.clues.some((clue) => clue.narrative === parts[3])
      )
        r.fail("NOT_FOUND", "内容尚未解锁", 404);
      const narrative = db.get(e.app, "game_narratives", parts[3]);
      return db.pick(narrative, ["kind", "title"], ["payload"]);
    }
  }
  if (path === "rewards" && method === "GET")
    return rewards(e.app, db.actor(e.app, e).id);
  if (path === "notifications" && method === "GET")
    return notifications(e.app, db.actor(e.app, e).id);
  if (path === "notifications/read-all" && method === "POST")
    return readAllNotifications(e, body);
  if (
    parts[0] === "notifications" &&
    parts[2] === "read" &&
    parts.length === 3 &&
    method === "POST"
  ) {
    const player = db.actor(e.app, e);
    let result;
    e.app.runInTransaction((app) => {
      db.actor(app, e);
      const receipt = db.maybe(
        app,
        "game_notification_receipts",
        "notification={:n} && player={:p}",
        { n: parts[1], p: player.id },
      );
      if (!receipt) r.fail("NOT_FOUND", "通知不存在", 404);
      if (!receipt.getString("readAt")) {
        receipt.set("readAt", db.now());
        app.save(receipt);
      }
      result = { readAt: receipt.getString("readAt") };
    });
    return result;
  }
  if (parts[0] === "admin") {
    e.response.header().set("Cache-Control", "private, no-store");
    if (path === "admin/me" && method === "GET") return db.adminIdentity(e.app, e);
    if (path === "admin/me/profile" && method === "PATCH") return accounts.profile(e, body);
    if (path === "admin/me/change-password" && method === "POST") return accounts.password(e, body);
    if (path === "admin/accounts" && method === "GET") return accounts.list(e);
    if (path === "admin/accounts" && method === "POST") return accounts.create(e, body);
    if (parts[1] === "accounts" && parts.length === 4 && parts[3] === "role" && method === "PATCH")
      return accounts.setRole(e, parts[2], body);
    if (path === "admin/audit" && method === "GET") db.actor(e.app, e, true);
    else db.requireOperator(e.app, e);
    if (parts[1] === "milestones" && [2, 3].includes(parts.length))
      return milestones.admin(e, parts[2], body);
    if (path === "admin/wearable" && method === "GET") return wearable.players(e.app);
    if (parts[1] === "wearable" && [3, 4].includes(parts.length))
      return wearable.admin(e, parts[2], parts[3], body);
    if (path === "admin/push-settings" && method === "GET") return pushSettings.read(e.app);
    if (path === "admin/push-settings" && method === "PATCH") return pushSettings.save(e, body);
    if (path === "admin/progress-watches" && method === "GET") return progressWatches.adminList(e.app);
    if (path === "admin/progress-watches" && method === "PUT") return progressWatches.adminSave(e, body);
    if (path === "admin/extra-definitions" && method === "GET")
      return extras.definitions(e.app);
    if (path === "admin/extra-definitions" && method === "POST")
      return extras.saveDefinition(e, body);
    if (method === "POST") {
      if (path === "admin/extra-configs/query") return extras.query(e, body);
      if (path === "admin/extra-configs/preview")
        return extras.preview(e, body);
      if (path === "admin/extra-configs/dispatch")
        return extras.dispatch(e, body);
      if (path === "admin/extra-configs/revoke-batch")
        return extras.revokeBatch(e, body);
      if (path === "admin/extra-configs/inspect")
        return extras.inspect(e, body);
    }
    if (parts[1] === "players" && parts[3] === "titles" && parts.length === 4) {
      if (method === "GET") return titles.list(e.app, parts[2]);
      if (method === "POST") return titles.save(e, parts[2], body);
    }
    if (
      ["questions", "sessions", "narratives"].includes(parts[1]) &&
      parts.length === 4 &&
      parts[3] === "archive" &&
      method === "POST"
    )
      return admin.archive(e, `game_${parts[1]}`, parts[2], body);
    if (path === "admin/catalog" && method === "GET") return admin.catalog(e);
    if (parts[1] === "minigames") {
      if (parts.length === 2 && method === "GET") return minigameLibrary.list(e);
      if (parts.length === 4 && parts[2] === "releases") {
        if (method === "PATCH") return minigameLibrary.updateRelease(e, parts[3], body);
        if (method === "DELETE") return minigameLibrary.deleteRelease(e, parts[3]);
      }
      if (parts.length === 3 && parts[2] === "releases" && method === "POST")
        return minigameLibrary.registerRelease(e, body);
      if (parts.length === 3 && method === "PATCH") return minigameLibrary.updateMinigame(e, parts[2], body);
    }
    if (path === "admin/players" && method === "POST")
      return admin.createPlayer(e, body);
    if (
      parts[1] === "players" &&
      parts[3] === "actions" &&
      parts.length === 4 &&
      method === "POST"
    )
      return admin.playerAction(e, parts[2], body);
    if (parts[1] === "questions") {
      if (parts.length === 4 && parts[3] === "clues" && method === "GET")
        return admin.questionClueSet(e, parts[2]);
      if (parts.length === 4 && parts[3] === "clues" && method === "PATCH")
        return admin.saveQuestionClues(e, parts[2], body);
      if (parts.length === 4 && parts[3] === "group" && method === "PATCH")
        return admin.setQuestionGroup(e, parts[2], body);
      if (parts.length === 2 && method === "POST")
        return admin.saveQuestion(e, "", body);
      if (parts.length === 3 && ["POST", "PATCH"].includes(method))
        return admin.saveQuestion(e, parts[2], body);
      if (parts.length === 4 && parts[3] === "publish" && method === "POST")
        return admin.publish(e, "game_questions", parts[2], body);
    }
    if (parts[1] === "sessions") {
      if (
        parts.length === 4 &&
        parts[3] === "live-settings" &&
        method === "PATCH"
      )
        return admin.updateSessionLiveSettings(e, parts[2], body);
      if (parts.length === 2 && method === "POST")
        return admin.saveSession(e, "", body);
      if (parts.length === 3 && ["POST", "PATCH"].includes(method))
        return admin.saveSession(e, parts[2], body);
      if (parts.length === 4 && parts[3] === "publish" && method === "POST")
        return admin.publish(e, "game_sessions", parts[2], body);
    }
    if (parts[1] === "narratives") {
      if (parts.length === 2 && method === "POST")
        return saveNarrative(e, "", body);
      if (parts.length === 3 && ["POST", "PATCH"].includes(method))
        return saveNarrative(e, parts[2], body);
      if (parts.length === 4 && parts[3] === "publish" && method === "POST")
        return admin.publish(e, "game_narratives", parts[2], body);
    }
    if (path === "admin/assignments" && method === "POST")
      return admin.assign(e, body);
    if (path === "admin/assignments" && method === "GET") {
      const items = db.all(e.app, "game_assignments", "", {}, "-created,-id")
        .map((a) => game.summary(e.app, a, true));
      return { items: archiveDates.decorate(e.app, items, "assignment", true) };
    }
    if (parts[1] === "assignments" && parts.length === 3 && method === "GET")
      return game.detail(e.app, game.assignment(e.app, parts[2]), true);
    if (
      parts[1] === "assignments" &&
      parts.length === 4 &&
      parts[3] === "actions" &&
      method === "POST"
    )
      return admin.assignmentAction(e, parts[2], body);
    if (
      parts[1] === "assignments" &&
      parts.length === 4 &&
      parts[3] === "submissions" &&
      method === "GET"
    )
      return {
        items: db
          .all(
            e.app,
            "game_answer_submissions",
            "assignment={:id}",
            { id: parts[2] },
            "-created,-id",
          )
          .map((s) => {
            const meta = db.json(s, "meta");
            return {
              ...db.pick(s, ["sessionLevel", "answer", "result", "submittedAt"]),
              ...(meta ? { meta } : {}),
            };
          }),
      };
    if (path === "admin/rewards" && method === "POST")
      return admin.saveReward(e, "", body);
    if (parts[1] === "rewards" && parts.length === 3 && method === "PATCH")
      return admin.saveReward(e, parts[2], body);
    if (path === "admin/grants" && method === "GET") {
      const items = db.all(e.app, "game_player_rewards", "", {}, "-created,-id")
        .map((row) => game.grantDto(row, true));
      return { items: archiveDates.decorate(e.app, items, "playerReward", true) };
    }
    if (path === "admin/grants" && method === "POST")
      return manualGrant(e, body);
    if (
      parts[1] === "grants" &&
      parts.length === 4 &&
      parts[3] === "actions" &&
      method === "POST"
    )
      return admin.rewardAction(e, parts[2], body);
    if (path === "admin/ranks" && method === "POST") return saveRanks(e, body);
    if (path === "admin/notifications" && method === "POST")
      return sendNotification(e, body);
    if (path === "admin/notifications" && method === "GET")
      return {
        items: db
          .all(e.app, "game_notifications", "", {}, "-created,-id")
          .map((n) =>
            ({ ...db.pick(n, ["title", "content", "status", "sentAt", "expiresAt"]),
              messagePurpose: subscriptions.noticePurpose(e.app, n.id) }),
          ),
      };
    if (
      parts[1] === "notifications" &&
      parts.length === 4 &&
      parts[3] === "withdraw" &&
      method === "POST"
    )
      return db.command(e, `withdraw:${parts[2]}`, body, true, (app, actor) => {
        const note = db.get(app, "game_notifications", parts[2]);
        note.set("status", "withdrawn");
        app.save(note);
        db.audit(
          app,
          actor,
          "withdraw_notification",
          note,
          r.text(body.reason, "撤回原因", 1000),
          body.requestId,
        );
        return { id: note.id };
      });
    if (path === "admin/audit" && method === "GET")
      return {
        items: db
          .all(e.app, "game_admin_audit_logs", "", {}, "-created,-id")
          .map((a) =>
            db.pick(
              a,
              [
                "actor",
                "action",
                "entityType",
                "entityId",
                "reason",
                "created",
              ],
              ["safeDiff"],
            ),
          ),
      };
  }
  r.fail("NOT_FOUND", "接口不存在", 404);
}
function publicInvitation(e) {
  return invitations.publicView(e, e.request.pathValue("code"));
}
function respond(e, run) {
  try {
    return e.json(200, run());
  } catch (error) {
    if (error.businessCode)
      return e.json(error.status || 400, {
        error: { code: error.businessCode, message: error.message },
      });
    e.app
      .logger()
      .error("Questions request failed", "errorType", error.name || "Error");
    return e.json(500, {
      error: { code: "INTERNAL_ERROR", message: "操作失败，请稍后重试" },
    });
  }
}
module.exports = { handle, publicInvitation, respond };
