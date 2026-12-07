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
    const select = (name, values) => ({
      name, type: "select", required: true, maxSelect: 1, values,
    });
    const relation = (name, collectionId, required = false) => ({
      name, type: "relation", collectionId, required, maxSelect: 1, cascadeDelete: false,
    });
    const dates = () => [
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ];
    const admins = app.findCollectionByNameOrId("game_admins");
    const minigames = new Collection({
      ...privateCollection,
      name: "game_minigames",
      fields: [
        { name: "slug", type: "text", required: true, max: 48 },
        { name: "name", type: "text", required: true, max: 60 },
        { name: "description", type: "text", max: 500 },
        select("status", ["active", "archived"]),
        { name: "latestVersionHash", type: "text", max: 16 },
        select("defaultJudgeMode", ["result", "score", "answer"]),
        { name: "defaultMinScore", type: "json", maxSize: 128 },
        { name: "defaultMinDurationMs", type: "number", onlyInt: true, min: 0 },
        select("defaultBgmPolicy", ["pause_host", "keep_host"]),
        select("defaultOrientation", ["any", "portrait", "landscape"]),
        { name: "defaultAllowReplay", type: "bool" },
        { name: "defaultActionLabel", type: "text", max: 30 },
        { name: "defaultGameConfig", type: "json", maxSize: 65536 },
        relation("createdBy", admins.id),
        ...dates(),
      ],
      indexes: [
        "CREATE UNIQUE INDEX idx_game_minigames_slug ON game_minigames (slug)",
      ],
    });
    app.save(minigames);
    app.save(new Collection({
      ...privateCollection,
      name: "game_minigame_releases",
      fields: [
        relation("minigame", minigames.id, true),
        { name: "slug", type: "text", required: true, max: 48 },
        { name: "versionHash", type: "text", required: true, max: 16 },
        { name: "entryUrl", type: "text", required: true, max: 500 },
        { name: "manifestUrl", type: "text", required: true, max: 500 },
        { name: "protocolVersion", type: "number", onlyInt: true, min: 1 },
        { name: "fileCount", type: "number", onlyInt: true, min: 0 },
        { name: "totalBytes", type: "number", onlyInt: true, min: 0 },
        { name: "publishedAt", type: "date" },
        { name: "releaseNotes", type: "text", max: 500 },
        select("status", ["active", "deprecated"]),
        relation("createdBy", admins.id),
        ...dates(),
      ],
      indexes: [
        "CREATE UNIQUE INDEX idx_game_minigame_releases_slug_hash ON game_minigame_releases (slug, versionHash)",
        "CREATE INDEX idx_game_minigame_releases_minigame_created ON game_minigame_releases (minigame, created DESC)",
      ],
    }));
  },
  () => {
    throw new Error("小游戏版本库只允许通过增量迁移变更，禁止降级");
  },
);
