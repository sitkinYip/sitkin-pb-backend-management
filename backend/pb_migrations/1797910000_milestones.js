/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const relation = (name, collectionId) => ({
    name, type: "relation", collectionId, required: true, maxSelect: 1, cascadeDelete: true,
  });
  const collection = (name, fields, index) => {
    const table = new Collection({
      name, type: "base", listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
      fields: [...fields, { name: "created", type: "autodate", onCreate: true },
        { name: "updated", type: "autodate", onCreate: true, onUpdate: true }], indexes: [index],
    });
    app.save(table);
    return table;
  };
  // The calendar retains its version even when every date has been removed.
  const calendars = collection("game_milestone_calendars", [
    relation("player", app.findCollectionByNameOrId("game_players").id),
    { name: "revision", type: "number", required: true, onlyInt: true, min: 1 },
    { name: "legacyCaption", type: "text", max: 8 },
  ], "CREATE UNIQUE INDEX idx_milestone_calendar_player ON game_milestone_calendars (player)");
  const dates = collection("game_milestones", [
    relation("calendar", calendars.id),
    { name: "kind", type: "select", required: true, maxSelect: 1, values: ["anniversary", "countdown"] },
    { name: "day", type: "text", required: true, max: 10 },
    { name: "label", type: "text", max: 8 },
    { name: "enabled", type: "bool" },
    { name: "position", type: "number", onlyInt: true, min: 0 },
  ], "CREATE INDEX idx_milestones_order ON game_milestones (calendar, position, id)");
  for (const old of app.findRecordsByFilter("game_wearable_profiles",
    "milestoneDate != '' || milestoneLabel != ''", "id", 0, 0)) {
    const date = old.getString("milestoneDate"), label = old.getString("milestoneLabel");
    const calendar = new Record(calendars);
    calendar.set("player", old.getString("player"));
    calendar.set("revision", 1);
    if (!date) calendar.set("legacyCaption", label);
    app.save(calendar);
    if (!date) continue;
    const row = new Record(dates);
    row.set("calendar", calendar.id);
    row.set("day", date);
    row.set("label", label);
    row.set("kind", "anniversary");
    row.set("enabled", true);
    app.save(row);
  }
}, () => { throw new Error("Player milestones require a forward migration."); });
