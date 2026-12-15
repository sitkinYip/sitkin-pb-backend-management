/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    const letters = app.findCollectionByNameOrId("game_home_letters");
    const template = letters.fields.getByName("template");
    if (template.pattern !== "^(welcome|invitation|announcement)$" || letters.fields.getByName("hideTitle"))
      throw new Error("首页信迁移基线不符");
    template.pattern = "^(welcome|invitation|announcement|immersive)$";
    letters.fields.add(new BoolField({ name: "hideTitle", required: false }));
    app.save(letters);
  },
  () => {
    throw new Error("沉浸首页信只允许前向迁移，禁止降级");
  },
);
