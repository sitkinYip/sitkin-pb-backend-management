/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const name = "game_admin_access";
  app.save(new Collection({
    name, type: "base", listRule: null, viewRule: null, createRule: null,
    updateRule: null, deleteRule: null,
    fields: [
      { name: "admin", type: "relation", required: true, maxSelect: 1,
        collectionId: app.findCollectionByNameOrId("game_admins").id, cascadeDelete: true },
      { name: "role", type: "select", required: true, maxSelect: 1,
        values: ["operator", "auditor", "superadmin"] },
      { name: "revision", type: "number", required: true, onlyInt: true, min: 1 },
    ],
    indexes: [
      "CREATE UNIQUE INDEX idx_game_admin_access_admin ON game_admin_access (admin)",
      "CREATE UNIQUE INDEX idx_game_admin_access_superadmin ON game_admin_access (role) WHERE role = 'superadmin'",
    ],
  }));
}, () => {
  throw new Error("Removing access grants would restore legacy operator privileges.");
});
