const db = require(`${__hooks}/lib/db.js`);
const r = require(`${__hooks}/lib/rules.js`);
const cluePolicy = require(`${__hooks}/lib/clues.js`);
const questionSettings = require(`${__hooks}/lib/question-settings.js`);
const extras = require(`${__hooks}/lib/extra-config.js`);
const titles = require(`${__hooks}/lib/player-titles.js`);
const minigames = require(`${__hooks}/lib/minigames.js`);
function stats(app, playerId) {
  const record = db.maybe(app, "game_player_stats", "player={:id}", {
    id: playerId,
  });
  if (!record) r.fail("ACCOUNT_NOT_READY", "账号尚未初始化", 409);
  return record;
}
function ranks(app) {
  return db
    .all(app, "game_level_definitions", "", {}, "order")
    .map((row) =>
      db.pick(row, ["order", "name", "minTotalXp"], ["visualConfig"]),
    );
}
function me(app, player, titleRows) {
  const totalXp = stats(app, player.id).getInt("totalXp");
  const levels = ranks(app);
  const eligible = levels.filter((level) => level.minTotalXp <= totalXp);
  const current = eligible[eligible.length - 1];
  const personalTitles = titleRows || titles.rows(app, player.id);
  const extension = titleRows
    ? {}
    : extras.publicResult(
        extras.reader(app, player.id, [`rank:${current.id}`])("profile", [
          `rank:${current.id}`,
        ]),
      );
  return {
    id: player.id,
    account: player.getString("account"),
    displayName: player.getString("displayName"),
    avatar: player.getString("avatar"),
    mustChangePassword: player.getBool("mustChangePassword"),
    totalXp,
    level: titles.rank(current, personalTitles, player.id),
    nextLevel: titles.rank(
      levels.find((level) => level.minTotalXp > totalXp),
      personalTitles,
      player.id,
    ),
    ...extension,
  };
}
function assignment(app, id, playerId) {
  const row = db.get(app, "game_assignments", id);
  if (playerId && row.getString("player") !== playerId)
    r.fail("NOT_FOUND", "场次不存在", 404);
  return row;
}
function onlineSession(app, row) {
  const session = db.get(app, "game_sessions", row.getString("session"));
  if (session.getString("status") !== "published")
    r.fail("SESSION_OFFLINE", "该场次已下线", 409);
  return session;
}
function availability(row, time) {
  if (row.getString("status") === "cancelled")
    r.fail("ASSIGNMENT_CANCELLED", "本次场次已撤回", 409);
  const start = row.getString("startsAt"),
    end = row.getString("endsAt");
  if (start && time < Date.parse(start))
    r.fail("NOT_STARTED", "场次尚未开放", 409);
  if (end && time >= Date.parse(end)) r.fail("EXPIRED", "本次场次已结束", 409);
}
function levels(app, row) {
  return db.all(
    app,
    "game_session_levels",
    "session={:id}",
    { id: row.getString("session") },
    "position",
  );
}
function progress(app, row) {
  return db.all(app, "game_level_progress", "assignment={:id}", { id: row.id });
}
function progressFor(app, row, levelId) {
  return db.maybe(
    app,
    "game_level_progress",
    "assignment={:a} && sessionLevel={:l}",
    { a: row.id, l: levelId },
  );
}
function questionClueInstanceId(sessionLevelId, definitionId) {
  return `question:${sessionLevelId}:${definitionId}`;
}
function visibleClues(app, row, steps, byId, unlocked) {
  if (!unlocked) return [];
  const stepsById = {};
  for (const step of steps) stepsById[step.id] = step;
  const sessionClues = db
    .all(app, "game_clue_unlocks", "assignment={:id}", { id: row.id })
    .map((unlock) => {
      const clue = db.get(app, "game_clues", unlock.getString("clue"));
      const sessionLevel = clue.getString("sessionLevel");
      const step = stepsById[sessionLevel];
      return {
        ...db.pick(
          clue,
          [
            "sessionLevel",
            "trigger",
            "kind",
            "position",
            "narrative",
            "autoPlay",
          ],
          ["content"],
        ),
        source: "session",
        definitionId: clue.id,
        question: step ? step.getString("question") : "",
        unlockedAt: unlock.getString("unlockedAt"),
        _levelPosition: step ? step.getInt("position") : 0,
      };
    });
  const completedSteps = [];
  const completedQuestions = new Set();
  for (const step of steps) {
    const record = byId[step.id],
      question = step.getString("question");
    if (
      record &&
      record.getString("completedAt") &&
      !completedQuestions.has(question)
    ) {
      completedQuestions.add(question);
      completedSteps.push(step);
    }
  }
  const commonByQuestion = cluePolicy.questionCluesByQuestion(
    app,
    completedSteps.map((step) => step.getString("question")),
  );
  const commonClues = [];
  for (const step of completedSteps) {
    const record = byId[step.id];
    for (const clue of commonByQuestion[step.getString("question")] || []) {
      const completedAt = record.getString("completedAt"),
        created = clue.getString("created");
      commonClues.push({
        ...db.pick(clue, ["kind", "position", "autoPlay"], ["content"]),
        id: questionClueInstanceId(step.id, clue.id),
        source: "question",
        definitionId: clue.id,
        question: step.getString("question"),
        sessionLevel: step.id,
        trigger: "question_completed",
        narrative: "",
        unlockedAt: created && created > completedAt ? created : completedAt,
        _levelPosition: step.getInt("position"),
      });
    }
  }
  return sessionClues
    .concat(commonClues)
    .sort((a, b) => {
      if (a.source !== b.source) return a.source === "session" ? -1 : 1;
      if (a.source === "question" && a._levelPosition !== b._levelPosition)
        return a._levelPosition - b._levelPosition;
      if (a.position !== b.position) return a.position - b.position;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    })
    .map(({ _levelPosition, ...clue }) => clue);
}
function summary(app, row, privileged = false) {
  const session = db.get(app, "game_sessions", row.getString("session"));
  const minimum = session.getString("minLevel")
    ? db
        .get(app, "game_level_definitions", session.getString("minLevel"))
        .getInt("order")
    : 1;
  const maximum = session.getString("maxLevel")
    ? db
        .get(app, "game_level_definitions", session.getString("maxLevel"))
        .getInt("order")
    : null;
  return {
    ...db.pick(row, [
      "player",
      "session",
      "status",
      "order",
      "startsAt",
      "endsAt",
      "startedAt",
      "completedAt",
      "previousAssignment",
    ]),
    ...(privileged ? { sessionStatus: session.getString("status") } : {}),
    title: session.getString("title"),
    description: session.getString("description"),
    minLevel: minimum,
    maxLevel: maximum,
    completedLevels: progress(app, row).filter((p) =>
      p.getString("completedAt"),
    ).length,
    totalLevels: levels(app, row).length,
  };
}
function detail(app, row, privileged = false) {
  const session = privileged
    ? db.get(app, "game_sessions", row.getString("session"))
    : onlineSession(app, row);
  const steps = levels(app, row);
  const records = progress(app, row);
  const byId = {};
  for (const p of records) byId[p.getString("sessionLevel")] = p;
  let currentIndex = steps.findIndex(
    (step) => !byId[step.id] || !byId[step.id].getString("completedAt"),
  );
  if (currentIndex < 0) currentIndex = Math.max(0, steps.length - 1);
  const unlocked =
    privileged ||
    (row.getString("startedAt") && row.getString("status") !== "cancelled");
  const clues = visibleClues(app, row, steps, byId, unlocked);
  const chain = [`session:${session.id}`, `assignment:${row.id}`];
  const visibleSteps = steps.filter(
    (_, index) => privileged || (unlocked && index <= currentIndex),
  );
  const extensionReader = extras.reader(app, row.getString("player"), [
    ...chain,
    ...visibleSteps.flatMap((step) => [
      `question:${step.getString("question")}`,
      `session_level:${step.id}`,
      `assignment_level:${row.id}:${step.id}`,
    ]),
  ]);
  return {
    ...summary(app, row, privileged),
    ...extras.publicResult(extensionReader("assignment", chain)),
    presentation: db.json(session, "presentation", {}),
    completionTarget:
      row.getString("status") === "completed"
        ? db.json(session, "completionTarget")
        : null,
    currentIndex,
    clues,
    levels: steps.map((step, index) => {
      const p = byId[step.id];
      const base = {
        id: step.id,
        position: step.getInt("position"),
        xp: step.getInt("xp"),
        autoNext: step.getBool("autoNext"),
        completedAt: p ? p.getString("completedAt") : "",
        wrongCount: p ? p.getInt("wrongCount") : 0,
        cooldownUntil: p ? p.getString("cooldownUntil") : "",
        locked: p ? p.getBool("locked") : false,
        presentationOverride: db.json(step, "presentationOverride", {}),
      };
      if (!privileged && (!unlocked || index > currentIndex))
        return { ...base, question: null, lastAnswer: "" };
      const q = db.get(app, "game_questions", step.getString("question"));
      const last =
        p && p.getString("lastSubmission")
          ? db.get(
              app,
              "game_answer_submissions",
              p.getString("lastSubmission"),
            )
          : null;
      const question = db.pick(
        q, ["kind", "title", "placeholder"], ["content", "options"],
      );
      const isMinigame = question.kind === "minigame";
      const meta = isMinigame && last ? db.json(last, "meta") : null;
      if (isMinigame)
        question.minigame = privileged
          ? minigames.adminConfig(app, q.id)
          : minigames.publicConfig(app, q.id);
      return {
        ...base,
        ...extras.publicResult(
          extensionReader("level", [
            `question:${q.id}`,
            ...chain,
            `session_level:${step.id}`,
            `assignment_level:${row.id}:${step.id}`,
          ]),
        ),
        question,
        lastAnswer: last ? last.getString("answer") : "",
        ...(isMinigame
          ? { hasPenalty: db.json(step, "penaltyPolicy", []).length > 0 }
          : {}),
        ...(meta ? { lastSubmissionMeta: minigames.publicMeta(meta) } : {}),
      };
    }),
    serverTime: db.now(),
  };
}
function unlock(app, row, trigger, levelId, actor) {
  const clues = db.all(
    app,
    "game_clues",
    "session={:id} && trigger={:trigger}",
    { id: row.getString("session"), trigger },
    "position,id",
  );
  const activated = [];
  for (const clue of clues) {
    if (
      trigger === "level_completed" &&
      clue.getString("sessionLevel") !== levelId
    )
      continue;
    if (
      db.maybe(app, "game_clue_unlocks", "assignment={:a} && clue={:c}", {
        a: row.id,
        c: clue.id,
      })
    )
      continue;
    db.create(app, "game_clue_unlocks", {
      assignment: row.id,
      clue: clue.id,
      unlockedAt: db.now(),
      sourceType: trigger,
      actor: actor ? actor.id : "",
    });
    activated.push({
      type: "clue",
      clueId: clue.id,
      autoPlay: clue.getBool("autoPlay"),
    });
  }
  return activated;
}
function award(app, row, trigger, levelId) {
  const ids = [];
  const rules = db.all(
    app,
    "game_reward_rules",
    "session={:id} && trigger={:trigger}",
    { id: row.getString("session"), trigger },
  );
  for (const rule of rules) {
    if (
      trigger === "level_completed" &&
      rule.getString("sessionLevel") !== levelId
    )
      continue;
    const sourceKey = `${row.id}:${rule.id}`;
    if (
      db.maybe(app, "game_player_rewards", "sourceKey={:key}", {
        key: sourceKey,
      })
    )
      continue;
    const reward = db.get(app, "game_rewards", rule.getString("reward"));
    const grant = db.create(app, "game_player_rewards", {
      player: row.getString("player"),
      assignment: row.id,
      rule: rule.id,
      sourceKey,
      reward: reward.id,
      quantity: rule.getInt("quantity"),
      status: "available",
      snapshot: db.pick(reward, [
        "name",
        "image",
        "description",
        "claimMethod",
        "publicInstructions",
      ]),
    });
    ids.push(grant.id);
  }
  return ids;
}
function start(e, id, body) {
  const result = db.command(
    e,
    `start:${id}`,
    body,
    false,
    (app, player) => {
      const row = assignment(app, id, player.id);
      availability(row, Date.now());
      if (row.getString("startedAt"))
        return { assignmentId: row.id, transitionEffects: [] };
      const user = me(app, player),
        configuration = summary(app, row);
      if (
        user.level.order < configuration.minLevel ||
        (configuration.maxLevel !== null &&
          user.level.order > configuration.maxLevel)
      )
        r.fail("LEVEL_NOT_ELIGIBLE", "当前等级不符合参与要求", 409);
      row.set("status", "active");
      row.set("startedAt", db.now());
      row.set("admissionSnapshot", {
        level: user.level.order,
        totalXp: user.totalXp,
        minLevel: configuration.minLevel,
        maxLevel: configuration.maxLevel,
      });
      app.save(row);
      for (const step of levels(app, row))
        db.create(app, "game_level_progress", {
          assignment: row.id,
          sessionLevel: step.id,
        });
      const transitionEffects = unlock(app, row, "start", "");
      return { assignmentId: row.id, transitionEffects };
    },
    (app, player) => onlineSession(app, assignment(app, id, player.id)),
  );
  const player = db.actor(e.app, e);
  const response = detail(e.app, assignment(e.app, id, player.id));
  if (Object.prototype.hasOwnProperty.call(result, "transitionEffects"))
    response.transitionEffects = result.transitionEffects;
  return response;
}
function complete(app, row, step, p, submission, actor) {
  if (p.getString("completedAt"))
    return { xpDelta: 0, rewardIds: [], effects: [] };
  const sourceKey = `${row.id}:${step.id}:completion`;
  const xp = step.getInt("xp");
  p.set("completedAt", db.now());
  p.set("cooldownUntil", "");
  p.set("locked", false);
  p.set("lastSubmission", submission.id);
  app.save(p);
  const balance = stats(app, row.getString("player"));
  db.create(app, "game_xp_ledger", {
    player: row.getString("player"),
    assignment: row.id,
    sessionLevel: step.id,
    delta: xp,
    sourceType: actor ? "manual_completion" : "completion",
    sourceKey,
    actor: actor ? actor.id : "",
  });
  balance.set("totalXp", balance.getInt("totalXp") + xp);
  app.save(balance);
  let rewardIds = award(app, row, "level_completed", step.id);
  let activatedSessionClues = unlock(
    app,
    row,
    "level_completed",
    step.id,
    actor,
  );
  if (progress(app, row).every((record) => record.getString("completedAt"))) {
    row.set("status", "completed");
    row.set("completedAt", db.now());
    app.save(row);
    rewardIds = rewardIds.concat(award(app, row, "session_completed", ""));
    activatedSessionClues = activatedSessionClues.concat(
      unlock(app, row, "session_completed", "", actor),
    );
  }
  const questionWasCompleted = levels(app, row).some((other) => {
    if (
      other.id === step.id ||
      other.getString("question") !== step.getString("question")
    )
      return false;
    const record = progressFor(app, row, other.id);
    return Boolean(record && record.getString("completedAt"));
  });
  const activatedCommonClues = questionWasCompleted
    ? []
    : cluePolicy.questionClues(app, step.getString("question")).map((clue) => ({
        type: "clue",
        clueId: questionClueInstanceId(step.id, clue.id),
        autoPlay: clue.getBool("autoPlay"),
      }));
  return {
    xpDelta: xp,
    rewardIds,
    effects: activatedSessionClues.concat(activatedCommonClues),
  };
}
function requireEntered(row, nowMs) {
  availability(row, nowMs);
  if (!row.getString("startedAt"))
    r.fail("NOT_STARTED", "请先进入场次", 409);
}
function requirePlayable(app, row, steps, stepId, p, nowMs) {
  const first = steps.find(
    (level) => !progressFor(app, row, level.id).getString("completedAt"),
  );
  if (!first || first.id !== stepId)
    r.fail("PREVIOUS_LEVEL_REQUIRED", "请先完成前一关", 409);
  if (p.getBool("locked"))
    r.fail("LOCKED", "本关已锁定，请联系工作人员", 409);
  if (Date.parse(p.getString("cooldownUntil")) > nowMs)
    r.fail("COOLDOWN", "请等待冷却结束", 409);
}
function startMinigame(e, id, body) {
  const stepId = r.text(body.sessionLevelId, "关卡", 30);
  return db.command(
    e,
    `minigame-start:${id}`,
    body,
    false,
    (app, player) => {
      const row = assignment(app, id, player.id);
      const steps = levels(app, row);
      const step = steps.find((level) => level.id === stepId);
      if (!step) r.fail("NOT_FOUND", "关卡不存在", 404);
      const q = db.get(app, "game_questions", step.getString("question"));
      if (q.getString("kind") !== "minigame")
        r.fail("INVALID_INPUT", "该关卡不是小游戏");
      const cfg = minigames.adminConfig(app, q.id);
      const p = progressFor(app, row, stepId);
      if (p.getString("completedAt")) {
        if (!cfg.allowReplay)
          r.fail("ALREADY_COMPLETED", "该关卡已完成，不支持再次体验", 409);
        const serverTime = db.now();
        return {
          mode: "replay", attemptToken: null, startedAt: serverTime, expiresAt: null, serverTime,
        };
      }
      const nowMs = Date.now();
      requirePlayable(app, row, steps, stepId, p, nowMs);
      const scope = {
        playerId: player.id, assignmentId: row.id, sessionLevelId: stepId, questionId: q.id,
      };
      minigames.requireStartCapacity(app, scope, nowMs);
      const attempt = minigames.issueAttempt(app, scope);
      return {
        mode: "play",
        attemptToken: attempt.getString("token"),
        startedAt: new Date(Date.parse(attempt.getString("startedAt"))).toISOString(),
        expiresAt: new Date(Date.parse(attempt.getString("expiresAt"))).toISOString(),
        serverTime: db.now(),
      };
    },
    (app, player) => {
      const row = assignment(app, id, player.id);
      onlineSession(app, row);
      requireEntered(row, Date.now());
    },
  );
}
function judgeAnswer(app, q, answer) {
  const kind = q.getString("kind");
  if (
    kind === "choice" &&
    !db.json(q, "options", []).some((option) => option.key === answer)
  )
    r.fail("INVALID_INPUT", "请选择有效选项");
  const key = db.maybe(app, "game_answer_keys", "question={:id}", { id: q.id });
  const settings = questionSettings.read(app, q.id);
  return {
    answer,
    isCorrect: r.correct(kind, answer, db.json(key, "acceptedAnswers", []), settings.answerMatchMode),
    rulesRevision:
      key.getString("normalizationVersion") +
      (settings.answerMatchMode === questionSettings.CONTAINS_ALL ? ":contains-all-v1" : ""),
  };
}
function applyWrongPenalty(p, policy) {
  const count = p.getInt("wrongCount") + 1;
  p.set("wrongCount", count);
  const penalty = policy[Math.min(count - 1, policy.length - 1)];
  if (penalty && penalty.type === "lock") p.set("locked", true);
  else if (penalty)
    p.set("cooldownUntil", new Date(Date.now() + penalty.seconds * 1000).toISOString());
}
function answer(e, id, body, onJudged) {
  const hasMinigameInput = body.minigame !== undefined;
  const answer = hasMinigameInput && body.answer === undefined
    ? ""
    : r.text(body.answer, "回答", 4000, !hasMinigameInput);
  const stepId = r.text(body.sessionLevelId, "关卡", 30);
  const result = db.command(
    e,
    `answer:${id}`,
    body,
    false,
    (app, player) => {
      const row = assignment(app, id, player.id);
      const nowMs = Date.now();
      requireEntered(row, nowMs);
      const steps = levels(app, row);
      const step = steps.find((level) => level.id === stepId);
      if (!step) r.fail("NOT_FOUND", "关卡不存在", 404);
      const p = progressFor(app, row, stepId);
      const q = db.get(app, "game_questions", step.getString("question"));
      const kind = q.getString("kind");
      const isMinigame = kind === "minigame";
      const completed = p.getString("completedAt");
      if (!isMinigame && !answer)
        r.fail("INVALID_INPUT", "回答格式不正确");
      if (!completed) {
        requirePlayable(app, row, steps, stepId, p, nowMs);
        const recent = db.all(
          app,
          "game_answer_submissions",
          "assignment={:a} && submittedAt>{:since}",
          { a: row.id, since: new Date(nowMs - 60000).toISOString().replace("T", " ") },
        );
        if (recent.length >= 30)
          r.fail("RATE_LIMITED", "提交过于频繁，请稍后再试", 429);
      }
      let scope, minigameJudgment;
      if (isMinigame) {
        const cfg = minigames.adminConfig(app, q.id);
        const sub = minigames.normalizeSubmission(body.minigame, cfg.judgeMode);
        scope = {
          playerId: player.id, assignmentId: row.id, sessionLevelId: stepId, questionId: q.id,
        };
        // 已完成关卡也校验票据，新请求重用已消耗票据时返回失效。
        const attempt = minigames.validateAttempt(app, sub.attemptToken, { ...scope, nowMs });
        if (!completed) minigameJudgment = minigames.judge(app, cfg, attempt, sub, answer, nowMs);
      }
      if (completed)
        return {
          result: "already_completed",
          xpDelta: 0,
          rewardIds: [],
          effects: [],
        };
      const judged = minigameJudgment || judgeAnswer(app, q, answer);
      const { isCorrect, meta, rulesRevision } = judged;
      const submission = db.create(app, "game_answer_submissions", {
        assignment: row.id,
        sessionLevel: step.id,
        requestId: body.requestId,
        answer: judged.answer,
        result: isCorrect ? "correct" : "incorrect",
        submittedAt: db.now(),
        rulesRevision,
        ...(meta ? { meta } : {}),
      });
      if (isCorrect) {
        const completion = complete(app, row, step, p, submission);
        onJudged(app, row, submission, row.getString("status") === "completed");
        return {
          result: "correct",
          ...completion,
          ...(isMinigame ? { nextAttemptToken: null } : {}),
        };
      }
      p.set("lastSubmission", submission.id);
      if (kind === "choice" || isMinigame) {
        const policy = db.json(step, "penaltyPolicy", []);
        if (kind === "choice" || policy.length) applyWrongPenalty(p, policy);
      }
      app.save(p);
      const nextAttemptToken = isMinigame ? minigames.rotateAttempt(app, scope, p) : null;
      onJudged(app, row, submission, false);
      return {
        result: "incorrect",
        xpDelta: 0,
        rewardIds: [],
        effects: [],
        ...(isMinigame ? { nextAttemptToken } : {}),
        ...(meta && meta.rejectedReason ? { rejectedReason: meta.rejectedReason } : {}),
      };
    },
    (app, player) => onlineSession(app, assignment(app, id, player.id)),
  );
  const player = db.actor(e.app, e);
  return {
    ...result,
    assignment: detail(e.app, assignment(e.app, id, player.id)),
    player: me(e.app, player),
  };
}
function grantDto(row, privileged = false) {
  return {
    ...db.pick(
      row,
      [
        "player",
        "assignment",
        "quantity",
        "status",
        "claimDetails",
        "redeemedAt",
        "created",
      ],
      ["snapshot"],
    ),
    claimDetails:
      privileged || row.getString("status") === "available"
        ? row.getString("claimDetails")
        : "",
  };
}
module.exports = {
  stats,
  ranks,
  me,
  assignment,
  onlineSession,
  availability,
  levels,
  progress,
  progressFor,
  questionClueInstanceId,
  visibleClues,
  summary,
  detail,
  unlock,
  award,
  complete,
  start,
  startMinigame,
  answer,
  grantDto,
};
