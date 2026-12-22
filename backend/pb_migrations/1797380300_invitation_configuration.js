/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    const cards = app.findCollectionByNameOrId("game_invitations");
    if (!cards.fields.getByName("homeLetter") || cards.fields.getByName("revision"))
      throw new Error("邀请链接迁移基线不符");
    cards.fields.add(new TextField({ name: "name", max: 64 }));
    cards.fields.add(new TextField({ name: "fixedAccount", max: 32 }));
    cards.fields.add(new JSONField({ name: "fieldSources", maxSize: 1024 }));
    for (const name of ["revision", "loginRevision"])
      cards.fields.add(new NumberField({ name, onlyInt: true, required: true, min: 1 }));
    app.save(cards);
    const sql = (query) => app.db().newQuery(query).execute();
    const columns = {
      account: "player",
      assignmentId: "assignment",
      letterId: "homeLetter",
      theme: "theme",
      to: "recipient",
      title: "title",
      note: "note",
      meta: "meta",
      cta: "cta",
    };
    const pairs = Object.keys(columns).map(
      (key) => `'${key}', CASE WHEN ${columns[key]} = '' THEN 'off' ELSE 'cloud' END`,
    );
    sql(
      `UPDATE game_invitations SET revision=1, loginRevision=1, fieldSources=json_object(${pairs.join(",")})`,
    );
    // Cover maintenance through the collection API as well as business routes.
    sql(`CREATE TRIGGER invitation_player_change AFTER UPDATE OF account, status ON game_players
      WHEN OLD.account <> NEW.account OR (OLD.status='active' AND NEW.status <> 'active')
      BEGIN
        UPDATE game_invitations SET revision=revision+1, loginRevision=loginRevision+1,
          updated=strftime('%Y-%m-%d %H:%M:%fZ','now') WHERE player=OLD.id;
      END`);
    sql(`CREATE TRIGGER invitation_unbind AFTER UPDATE OF player ON game_invitations
      WHEN OLD.player <> NEW.player AND OLD.loginRevision=NEW.loginRevision
      BEGIN
        UPDATE game_invitations SET revision=revision+1, loginRevision=loginRevision+1,
          fixedAccount='', fieldSources=json_set(fieldSources,'$.account','off') WHERE id=NEW.id;
      END`);
    sql("CREATE TABLE game_retired_invitation_codes (id TEXT PRIMARY KEY) WITHOUT ROWID");
    sql(`CREATE TRIGGER invitation_retire AFTER DELETE ON game_invitations
      BEGIN INSERT OR IGNORE INTO game_retired_invitation_codes(id) VALUES(OLD.code); END`);
  },
  () => {
    throw new Error("邀请链接仅允许前向迁移");
  },
);
