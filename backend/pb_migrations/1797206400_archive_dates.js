/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  // Only the admin command can set a target. Exactly one of the three relations is populated.
  const relation = (name, collection) => ({
    name, type: "relation", collectionId: app.findCollectionByNameOrId(collection).id,
    maxSelect: 1, cascadeDelete: true,
  });
  app.save(new Collection({
    name: "game_archive_dates", type: "base",
    listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
    fields: [
      relation("session", "game_sessions"),
      relation("assignment", "game_assignments"),
      relation("playerReward", "game_player_rewards"),
      { name: "mode", type: "select", required: true, maxSelect: 1,
        values: ["actual", "custom", "hidden", "inherit"] },
      { name: "day", type: "text", max: 10 },
      { name: "revision", type: "number", required: true, onlyInt: true, min: 1 },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ],
    indexes: ["session", "assignment", "playerReward"].map((field) =>
      `CREATE UNIQUE INDEX idx_game_archive_dates_${field} ON game_archive_dates (${field}) WHERE ${field} != ''`),
  }));
}, () => {
  throw new Error("Archive dates require a forward migration.");
});
