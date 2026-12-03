/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    const relation = (name, collection) => ({
      name,
      type: "relation",
      collectionId: app.findCollectionByNameOrId(collection).id,
      maxSelect: 1,
      cascadeDelete: false,
    });
    app.save(
      new Collection({
        name: "game_invitations",
        type: "base",
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: "code", type: "text", required: true, min: 6, max: 32, pattern: "^[A-Za-z0-9_-]{6,32}$" },
          { name: "status", type: "text", required: true, pattern: "^(active|disabled)$" },
          { name: "theme", type: "text", required: true, pattern: "^(aurora|letter|frost)$" },
          { name: "recipient", type: "text", max: 32 },
          { name: "title", type: "text", max: 40 },
          { name: "note", type: "text", max: 160 },
          { name: "meta", type: "text", max: 48 },
          { name: "cta", type: "text", max: 18 },
          relation("player", "game_players"),
          relation("assignment", "game_assignments"),
          { name: "createdBy", type: "text" },
          { name: "created", type: "autodate", onCreate: true, onUpdate: false },
          { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
        ],
        indexes: [
          "CREATE UNIQUE INDEX idx_game_invitations_code ON game_invitations (code)",
          "CREATE INDEX idx_game_invitations_player_updated ON game_invitations (player, updated DESC, id DESC)",
        ],
      }),
    );
  },
  () => {
    throw new Error("Invitation records require a forward migration.");
  },
);
