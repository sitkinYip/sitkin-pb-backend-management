/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    const letters = app.findCollectionByNameOrId("game_home_letters");
    if (!letters.fields.getByName("hideTitle") ||
        ["deliveryScope", "triggerMode", "bgmUrl", "bgmLoop", "heroMuted"].some((key) => letters.fields.getByName(key)))
      throw new Error("首页信投放字段迁移基线不符");
    letters.fields.add(new TextField({ name: "deliveryScope", pattern: "^(lobby|global)$", max: 6 }));
    letters.fields.add(new TextField({ name: "triggerMode", pattern: "^(auto|direct)$", max: 6 }));
    letters.fields.add(new TextField({ name: "bgmUrl", max: 2000 }));
    letters.fields.add(new BoolField({ name: "bgmLoop" }));
    letters.fields.add(new BoolField({ name: "heroMuted" }));
    app.save(letters);
    app.db().newQuery(`UPDATE game_home_letters SET deliveryScope='lobby', triggerMode='auto',
      bgmUrl='', bgmLoop=0, heroMuted=(template='immersive' AND heroType='video')`).execute();
  },
  () => { throw new Error("仅允许前向迁移，禁止降级"); },
);
