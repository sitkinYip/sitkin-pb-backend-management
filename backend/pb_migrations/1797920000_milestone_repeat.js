migrate((app) => {
  const dates = app.findCollectionByNameOrId("game_milestones");
  dates.fields.add(new SelectField({ name: "repeat", values: ["solar", "lunar"], maxSelect: 1 }));
  app.save(dates);
}, () => { throw new Error("Annual countdowns require a forward migration."); });
