/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    const questions = app.findCollectionByNameOrId("game_questions");
    const kind = questions.fields.getByName("kind");
    if (!Array.from(kind.values).includes("minigame")) {
      kind.values = ["text", "choice", "minigame"];
      app.save(questions);
    }
    const submissions = app.findCollectionByNameOrId("game_answer_submissions");
    if (!submissions.fields.getByName("meta")) {
      submissions.fields.add(new JSONField({ name: "meta", maxSize: 32768 }));
      app.save(submissions);
    }
    const relation = (name, collection) => ({
      name,
      type: "relation",
      collectionId: app.findCollectionByNameOrId(collection).id,
      required: true,
      maxSelect: 1,
      cascadeDelete: false,
    });
    const select = (name, values) => ({
      name, type: "select", required: true, maxSelect: 1, values,
    });
    const privateCollection = {
      type: "base",
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
    };
    const dates = () => [
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ];
    app.save(new Collection({
      ...privateCollection,
      name: "game_question_minigames",
      fields: [
        relation("question", "game_questions"),
        { name: "entryUrl", type: "text", required: true, max: 500 },
        { name: "slug", type: "text", required: true, max: 48 },
        { name: "versionHash", type: "text", required: true, max: 16 },
        select("judgeMode", ["result", "score", "answer"]),
        { name: "minScore", type: "json", maxSize: 128 },
        { name: "minDurationMs", type: "number", onlyInt: true, min: 0 },
        select("bgmPolicy", ["pause_host", "keep_host"]),
        select("orientation", ["any", "portrait", "landscape"]),
        { name: "allowReplay", type: "bool" },
        { name: "actionLabel", type: "text", max: 30 },
        { name: "gameConfig", type: "json", maxSize: 65536 },
        ...dates(),
      ],
      indexes: [
        "CREATE UNIQUE INDEX idx_game_question_minigames_question ON game_question_minigames (question)",
      ],
    }));
    app.save(new Collection({
      ...privateCollection,
      name: "game_minigame_attempts",
      fields: [
        { name: "token", type: "text", required: true, max: 128 },
        relation("player", "game_players"),
        relation("assignment", "game_assignments"),
        relation("sessionLevel", "game_session_levels"),
        relation("question", "game_questions"),
        { name: "startedAt", type: "date", required: true },
        { name: "effectiveFrom", type: "date", required: true },
        { name: "expiresAt", type: "date", required: true },
        { name: "consumedAt", type: "date" },
        ...dates(),
      ],
      indexes: [
        "CREATE UNIQUE INDEX idx_game_minigame_attempts_token ON game_minigame_attempts (token)",
        "CREATE INDEX idx_game_minigame_attempts_scope ON game_minigame_attempts (assignment, sessionLevel, player, startedAt DESC)",
      ],
    }));
  },
  () => {
    throw new Error("小游戏题目与挑战记录只允许通过增量迁移变更，禁止降级");
  },
);
