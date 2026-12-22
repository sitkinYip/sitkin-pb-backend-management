/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const relation = (name, table, required = true) => ({
    name, type: "relation", collectionId: app.findCollectionByNameOrId(table).id,
    maxSelect: 1, required, cascadeDelete: name === "player",
  });
  const choice = (name, values) => ({ name, values, type: "select", required: true, maxSelect: 1 });
  const text = (name, max) => ({ name, type: "text", max });
  function create(name, fields, indexes) {
    app.save(new Collection({
      name, type: "base", listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
      fields: [
        relation("player", "game_players"), ...fields,
        { name: "revision", type: "number", required: true, onlyInt: true, min: 1 },
        { name: "created", type: "autodate", onCreate: true },
        { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
      ], indexes,
    }));
  }
  create("game_wearable_profiles", [
    choice("status", ["active", "disabled"]),
    text("milestoneDate", 10), text("milestoneLabel", 8),
    choice("captionMode", ["rank", "label", "hidden"]),
    choice("radarTone", ["idle", "aurora", "amethyst", "gold"]), text("radarLabel", 8),
    { name: "radarOverrides", type: "json", maxSize: 16384 },
    { name: "effects", type: "json", maxSize: 1024 },
  ], ["CREATE UNIQUE INDEX idx_wearable_profile_player ON game_wearable_profiles (player)"]);
  create("game_wearable_activations", [
    relation("homeLetter", "game_home_letters"), relation("assignment", "game_assignments", false),
    choice("status", ["pending", "triggered", "presented", "revoked"]),
    ...["startsAt", "endsAt", "triggeredAt", "presentedAt", "leaseUntil"].map(name => ({ name, type: "date" })),
    text("claimHash", 64),
  ], [
    "CREATE INDEX idx_wearable_activation_window ON game_wearable_activations (player, status, endsAt, startsAt)",
    "CREATE INDEX idx_wearable_activation_history ON game_wearable_activations (player, created, id)",
  ]);
}, () => {
  throw new Error("Wearable history requires a forward migration.");
});
