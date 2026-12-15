/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    const players = app.findCollectionByNameOrId("game_players");
    if (players.authToken.duration !== 86400)
      throw new Error("玩家登录有效期迁移基线不符：应为 86400 秒");
    players.authToken.duration = 2592000;
    app.save(players);
  },
  () => {
    throw new Error("玩家登录有效期只允许前向迁移，禁止降级");
  },
);
