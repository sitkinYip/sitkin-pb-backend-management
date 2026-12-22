/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    const invitations = app.findCollectionByNameOrId("game_invitations");
    if (!invitations.fields.getByName("assignment") || invitations.fields.getByName("homeLetter"))
      throw new Error("邀请函迁移基线不符");
    invitations.fields.add(new RelationField({
      name: "homeLetter", collectionId: app.findCollectionByNameOrId("game_home_letters").id,
      maxSelect: 1, required: false, cascadeDelete: false,
    }));
    app.save(invitations);
  },
  () => { throw new Error("仅允许前向迁移，禁止降级"); },
);
