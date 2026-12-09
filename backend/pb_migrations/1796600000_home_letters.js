/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    const privateCollection = {
      type: "base",
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
    };
    const choice = (name, values, required = true) => ({
      name, type: "text", required, pattern: `^(${values})$`,
    });
    const text = (name, max, required = false) => ({
      name, type: "text", max, required,
    });
    const relation = (name, collectionId) => ({
      name, type: "relation", collectionId, maxSelect: 1, cascadeDelete: false, required: true,
    });
    const dates = () => [
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ];
    const players = app.findCollectionByNameOrId("game_players");
    const letters = new Collection({
      ...privateCollection,
      name: "game_home_letters",
      fields: [
        choice("status", "draft|published|archived"),
        choice("template", "welcome|invitation|announcement"),
        choice("themeMode", "auto|dark|light"),
        text("badgeText", 32),
        text("title", 80, true),
        text("subtitle", 160),
        choice("heroType", "none|image|video|lottie"),
        text("heroUrl", 2000),
        text("heroPosterUrl", 2000),
        { name: "heroLoop", type: "bool" },
        text("content", 16000),
        text("buttonText", 40),
        text("actionUrl", 2000),
        { name: "dismissible", type: "bool" },
        { name: "priority", type: "number", onlyInt: true },
        choice("audienceType", "all|selected"),
        { name: "recipientIds", type: "json" },
        choice("frequencyType", "once|daily|every_launch|max_count"),
        { name: "maxCount", type: "number", min: 0, onlyInt: true },
        { name: "cooldownHours", type: "number", min: 0 },
        text("startsAt", 40),
        text("endsAt", 40),
        { name: "createdBy", type: "text" },
        ...dates(),
      ],
      indexes: [
        "CREATE INDEX idx_game_home_letters_delivery ON game_home_letters (status, priority DESC, updated DESC, id DESC)",
      ],
    });
    app.save(letters);
    app.save(new Collection({
      ...privateCollection,
      name: "game_home_letter_views",
      fields: [
        relation("letter", letters.id),
        relation("player", players.id),
        { name: "viewCount", type: "number", min: 0, onlyInt: true },
        text("lastViewedAt", 40),
        choice("lastAction", "cta|dismiss", false),
        text("lastRequestId", 100),
        ...dates(),
      ],
      indexes: [
        "CREATE UNIQUE INDEX idx_game_home_letter_views_player_letter ON game_home_letter_views (player, letter)",
        "CREATE INDEX idx_game_home_letter_views_letter_updated ON game_home_letter_views (letter, updated DESC)",
      ],
    }));
  },
  () => {
    throw new Error("首页信只允许通过前向迁移变更，禁止降级");
  },
);
