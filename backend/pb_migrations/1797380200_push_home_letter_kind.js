/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    const deliveries = app.findCollectionByNameOrId("game_push_deliveries");
    const kind = deliveries.fields.getByName("kind");
    if (!kind || Array.from(kind.values).join(",") !== "assignment,inbox" ||
        deliveries.fields.getByName("pushTitle") || deliveries.fields.getByName("pushBody"))
      throw new Error("首页信通知迁移基线不符");
    kind.values = ["assignment", "inbox", "home_letter"];
    // Keep operator overrides on the private job through lease expiry and retries.
    deliveries.fields.add(new TextField({ name: "pushTitle", max: 60, hidden: true }));
    deliveries.fields.add(new TextField({ name: "pushBody", max: 160, hidden: true }));
    app.save(deliveries);
  },
  () => { throw new Error("仅允许前向迁移，禁止降级"); },
);
