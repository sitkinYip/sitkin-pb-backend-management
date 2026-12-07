import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { createTestServer } from "./server.mjs";

const migration = "1796380000_minigame_questions.js";
const runner = path.resolve(import.meta.dirname, "../deploy/1panel/release-runner.py");
const deltaFixture = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, "./fixtures/allowed-delta-minigame-questions.json"), "utf8"),
);
const load =
  "import importlib.util,sys,json,sqlite3,copy,os\n" +
  "s=importlib.util.spec_from_file_location('runner',sys.argv[1]);" +
  "r=importlib.util.module_from_spec(s);s.loader.exec_module(r)\n";
const run = (source, args = [], runnerPath = runner) =>
  execFileSync("python3", ["-c", load + source, runnerPath, ...args], {
    encoding: "utf8",
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  });
const summary = (server) =>
  JSON.parse(run("print(json.dumps(r._sqlite_summary(sys.argv[2])))", [path.join(server.dataDirectory(), "data.db")]));
const ok = (response) => {
  assert.equal(response.status, 200, JSON.stringify(response.data));
  return response.data;
};

test("real PocketBase: minigame release verifier preserves legacy questions/submissions and rejects unrelated drift", { timeout: 120000 }, async (t) => {
  const names = readdirSync(new URL("../pb_migrations", import.meta.url))
    .filter((name) => /^\d+_.+\.js$/.test(name) && name <= migration);
  const server = await createTestServer({ migrationNames: names.filter((name) => name !== migration) });
  t.after(() => server.stop());

  const adminPost = async (route, body) =>
    ok(await server.request("/api/questions/v1" + route, {
      token: server.adminToken,
      method: "POST",
      body: { requestId: randomUUID(), ...body },
    }));
  const playerPost = async (route, body, token) =>
    ok(await server.request("/api/questions/v1" + route, {
      token,
      method: "POST",
      body: { requestId: randomUUID(), ...body },
    }));

  // 迁移前制造真实的既有题目、场次与玩家提交历史行，证明既有数据逐字节保留。
  const question = await adminPost("/admin/questions", {
    title: "合成旧题目",
    kind: "text",
    content: [{ text: "请输入星光" }],
    acceptedAnswers: ["星光"],
  });
  await adminPost(`/admin/questions/${question.id}/publish`, {});
  const question2 = await adminPost("/admin/questions", {
    title: "合成第二题",
    kind: "text",
    content: [{ text: "请输入银河" }],
    acceptedAnswers: ["银河"],
  });
  await adminPost(`/admin/questions/${question2.id}/publish`, {});
  const session = await adminPost("/admin/sessions", {
    title: "合成旧场次",
    levels: [
      { question: question.id, xp: 10 },
      { question: question2.id, xp: 20 },
    ],
  });
  await adminPost(`/admin/sessions/${session.id}/publish`, {});
  const playerPassword = `P-${randomUUID()}`;
  const player = await adminPost("/admin/players", {
    account: "minigame_rel_player",
    displayName: "迁移检验玩家",
    password: playerPassword,
  });
  const assigned = await adminPost("/admin/assignments", {
    sessionId: session.id,
    target: "selected",
    playerIds: [player.id],
  });
  const assignmentId = assigned.results[0].assignmentId;
  const initialAuth = ok(await server.request("/api/collections/game_players/auth-with-password", {
    method: "POST",
    body: { identity: "minigame_rel_player", password: playerPassword },
  }));
  const nextPassword = `N-${randomUUID()}`;
  const auth = ok(await server.request("/api/questions/v1/me/change-password", {
    token: initialAuth.token,
    method: "POST",
    body: { oldPassword: playerPassword, password: nextPassword, passwordConfirm: nextPassword },
  }));
  const started = await playerPost(`/assignments/${assignmentId}/start`, {}, auth.token);
  await playerPost(`/assignments/${assignmentId}/answers`, {
    sessionLevelId: started.levels[0].id,
    answer: "星光",
  }, auth.token);

  const before = summary(server);
  await server.upgradeMigrations({ restoreCopy: true, targetMigrationNames: names });
  const after = summary(server);
  const evidence = path.join(server.directory, "minigame-verifier-evidence.json");
  writeFileSync(evidence, JSON.stringify({ before, after, delta: deltaFixture }));

  const validation = String.raw`
v=json.load(open(sys.argv[2]));before,after,delta=v['before'],v['after'],v['delta']
result=r._validate_migration_delta(before,after,delta,delta['newMigrationFiles'])
assert result['preservedQuestionRowCount']==2 and result['preservedSubmissionRowCount']==1 and result['addedMigrationCount']==1 and result['addedCollectionCount']==2
r._equivalent_rehearsed_outcome(after,after,delta)
# 演练与正式迁移在不同时刻保存两个既有集合时，只允许 updated 时间不同。
rehearsed=copy.deepcopy(after)
rehearsed['collections'][r.MINIGAME_QUESTIONS_TABLE]['rowDigest']='a'*64
rehearsed['collections'][r.MINIGAME_SUBMISSIONS_TABLE]['rowDigest']='b'*64
rehearsed['minigameEvolution']['questionsUpdated']='2026-12-07 00:00:00.000Z'
rehearsed['minigameEvolution']['submissionsUpdated']='2026-12-07 00:00:00.000Z'
r._equivalent_rehearsed_outcome(rehearsed,after,delta)
def reject(value,label):
    try:r._validate_migration_delta(before,value,delta,delta['newMigrationFiles'])
    except r.ReleaseError as e:assert e.code=='delta_mismatch',(label,e.code)
    else:raise AssertionError('unexpected acceptance: '+label)
source=sqlite3.connect('file:'+sys.argv[3]+'?mode=ro',uri=True)
mutations=[
 ('old-submission-row',"UPDATE game_answer_submissions SET answer='changed'",()),
 ('non-null-meta',"UPDATE game_answer_submissions SET meta='{\"score\":1}'",()),
 ('old-question-row',"UPDATE game_questions SET title='changed'",()),
 ('activated-minigame-question',"UPDATE game_questions SET kind='minigame'",()),
 ('non-empty-minigame-table',"INSERT INTO game_question_minigames (id,question,entryUrl,slug,versionHash,judgeMode,bgmPolicy,orientation) VALUES ('m1','q1','https://games.sitkin.top/minigames/star-pulse/0123456789/index.html','star-pulse','0123456789','result','pause_host','any')",()),
 ('old-ledger',"UPDATE _migrations SET applied=applied+1 WHERE file=(SELECT file FROM _migrations ORDER BY file LIMIT 1)",()),
 ('other-row',"UPDATE game_admins SET displayName='changed'",()),
 ('other-schema',"ALTER TABLE game_admins ADD COLUMN unexpected TEXT",()),
 ('submission-extra-column',"ALTER TABLE game_answer_submissions ADD COLUMN unexpected TEXT",()),
 ('questions-rule',"UPDATE _collections SET viewRule='' WHERE name='game_questions'",()),
 ('submissions-rule',"UPDATE _collections SET listRule='' WHERE name='game_answer_submissions'",()),
 ('new-collection-public',"UPDATE _collections SET viewRule='' WHERE name='game_question_minigames'",()),
]
for label,sql,args in mutations:
    filename=os.path.join(sys.argv[4],label+'.db');db=sqlite3.connect(filename);source.backup(db);db.execute(sql,args);db.commit();db.close()
    reject(r._sqlite_summary(filename),label)
for label,table,change in [
 ('questions-kind-help','game_questions',lambda fs:next(f for f in fs if f['name']=='kind').update(help='changed')),
 ('submissions-meta-required','game_answer_submissions',lambda fs:next(f for f in fs if f['name']=='meta').update(required=True)),
]:
    filename=os.path.join(sys.argv[4],label+'.db');db=sqlite3.connect(filename);source.backup(db)
    fields=json.loads(db.execute("SELECT fields FROM _collections WHERE name=?",(table,)).fetchone()[0]);change(fields)
    db.execute("UPDATE _collections SET fields=? WHERE name=?",(json.dumps(fields),table));db.commit();db.close()
    reject(r._sqlite_summary(filename),label)
source.close()
r._validate_post_switch_structure(after,after,delta)
# 验证：仅允许 _collections / game_questions / game_answer_submissions 既有索引的 sqlite_stat1 刷新；
# 其他任意业务表统计改动或删除既有统计行必须以 delta_mismatch 拦截。
def upsert_stat(summary, table, index, digest):
    for row in summary['sqliteStat1']:
        if row['table']==table and row['index']==index:
            row['statSha256']=digest
            return
    summary['sqliteStat1'].append({'table':table,'index':index,'statSha256':digest})
    summary['tables']['sqlite_stat1']['rowCount']=len(summary['sqliteStat1'])
stale_before=copy.deepcopy(before)
refreshed_after=copy.deepcopy(after)
for table,index,old_d,new_d in [
    ('game_questions','idx_game_questions_revision','0'*64,'1'*64),
    ('game_answer_submissions','sqlite_autoindex_game_answer_submissions_1','0'*64,'2'*64),
]:
    upsert_stat(stale_before,table,index,old_d)
    upsert_stat(refreshed_after,table,index,new_d)
stat_ok=r._validate_migration_delta(stale_before,refreshed_after,delta,delta['newMigrationFiles'])
assert stat_ok['refreshedSqliteStatisticCount']>=2
other_stat_before=copy.deepcopy(stale_before)
other_stat_after=copy.deepcopy(refreshed_after)
upsert_stat(other_stat_before,'game_players','sqlite_autoindex_game_players_1','3'*64)
upsert_stat(other_stat_after,'game_players','sqlite_autoindex_game_players_1','4'*64)
try:r._validate_migration_delta(other_stat_before,other_stat_after,delta,delta['newMigrationFiles'])
except r.ReleaseError as e:assert e.code=='delta_mismatch'
else:raise AssertionError('unexpected acceptance: unrelated-stat1-change')
deleted_stat_after=copy.deepcopy(refreshed_after)
deleted_stat_after['sqliteStat1']=[row for row in deleted_stat_after['sqliteStat1'] if not (row['table']=='game_questions' and row['index']=='idx_game_questions_revision')]
deleted_stat_after['tables']['sqlite_stat1']['rowCount']=len(deleted_stat_after['sqliteStat1'])
try:r._validate_migration_delta(stale_before,deleted_stat_after,delta,delta['newMigrationFiles'])
except r.ReleaseError as e:assert e.code=='delta_mismatch'
else:raise AssertionError('unexpected acceptance: deleted-question-stat1')
print(json.dumps({'preservedQuestions':2,'preservedSubmissions':1,'rejectedSqliteDrifts':16,'rehearsalEquivalent':True}))
`;
  assert.deepEqual(
    JSON.parse(run(validation, [evidence, path.join(server.dataDirectory(), "data.db"), server.directory])),
    { preservedQuestions: 2, preservedSubmissions: 1, rejectedSqliteDrifts: 16, rehearsalEquivalent: true },
  );

  // 独立源码变异：若删除既有提交行保护，负例必须将其捕获。
  const sourceText = readFileSync(runner, "utf8");
  const gate = 'and new["legacySubmissionRows"] == old["legacySubmissionRows"]';
  assert.equal(sourceText.split(gate).length, 2);
  const mutant = path.join(server.directory, "mutated-minigame-runner.py");
  writeFileSync(mutant, sourceText.replace(gate, "and True"));
  const mutation = spawnSync("python3", ["-c", load + validation, mutant, evidence, path.join(server.dataDirectory(), "data.db"), server.directory], {
    encoding: "utf8",
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  });
  assert.notEqual(mutation.status, 0);
  assert.match(mutation.stderr, /unexpected acceptance: old-submission-row/);

  // 恢复流量后，普通题作答写入合法；但小游戏表与 minigame 题仍须保持未激活。
  await playerPost(`/assignments/${assignmentId}/answers`, {
    sessionLevelId: started.levels[1].id,
    answer: "银河",
  }, auth.token);
  const live = summary(server);
  assert.equal(live.tables.game_answer_submissions.rowCount, 2);
  writeFileSync(evidence, JSON.stringify({ before, after, live, delta: deltaFixture }));
  run(String.raw`
v=json.load(open(sys.argv[2]))
r._validate_post_switch_structure(v['after'],v['live'],v['delta'])
try:r._validate_migration_delta(v['before'],v['live'],v['delta'],v['delta']['newMigrationFiles'])
except r.ReleaseError as e:assert e.code=='delta_mismatch'
else:raise AssertionError('stopped migration allowed live row additions')
`, [evidence]);
});
