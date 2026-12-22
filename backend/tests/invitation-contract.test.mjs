import assert from "node:assert/strict";
import { test } from "node:test";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import { compileFunction } from "node:vm";
import { pathToFileURL } from "node:url";

const nativeRoot = process.env.STARWARD_PROGRESS_NATIVE_CHECKOUT;
const operations = process.env.STARWARD_OPERATIONS_CHECKOUT;

// Only pure ArkTS modules are loaded here. Signed-device acceptance is separate.
async function nativeContracts(checkout) {
  const { default: ts } = await import("typescript");
  const root = pathToFileURL(resolve(checkout, "entry/src/main/ets") + "/");
  const modules = new Map();
  function load(url) {
    if (modules.has(url.href)) return modules.get(url.href);
    const exports = {};
    const { outputText } = ts.transpileModule(readFileSync(url, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    modules.set(url.href, exports);
    compileFunction(outputText, ["exports", "require"], { filename: url.pathname })(exports, (name) =>
      load(new URL(name + ".ets", url)),
    );
    return exports;
  }
  return {
    ...load(new URL("business/Invitation.ets", root)),
    ...load(new URL("data/InvitationDecoder.ets", root)),
    ...load(new URL("platform/routing/NfcInviteParser.ets", root)),
  };
}

test(
  "one set of invitation vectors for admin, operations and native parsers",
  {
    skip:
      nativeRoot && operations
        ? false
        : "Set STARWARD_PROGRESS_NATIVE_CHECKOUT and STARWARD_OPERATIONS_CHECKOUT for cross-checkout tests",
  },
  async (t) => {
    const { createServer } = await import("vite");
    const server = await createServer({
      root: operations,
      configFile: false,
      appType: "custom",
      server: { middlewareMode: true, watch: null, hmr: false, ws: false },
      optimizeDeps: { noDiscovery: true, include: [] },
      esbuild: { jsx: "automatic" },
    });
    t.after(() => server.close());
    const native = await nativeContracts(nativeRoot);
    const ui = await import("../../src/game/nfc-entry.ts");
    const { parseShortInvite } = await server.ssrLoadModule("/src/cards/parser.ts");
    const sources = {
      account: "cloud",
      assignmentId: "link",
      letterId: "cloud",
      theme: "cloud",
      to: "off",
      title: "link",
      note: "cloud",
      meta: "off",
      cta: "cloud",
    };
    const dto = {
      code: "Winter_24",
      revision: 4,
      loginRevision: 2,
      fieldSources: sources,
      account: "alice",
      assignmentId: "Task_1",
      letterId: "Latest",
      theme: "aurora",
      title: "固定",
      to: "",
      note: "云端\n两行",
      meta: "",
      cta: "打开",
    };
    const local = {
      code: dto.code,
      initialPassword: "Synthetic_Only",
      loginRevision: 2,
      assignmentId: "Task_1",
      letterId: "Old",
      title: "固定",
    };
    const vectors = [
      { source: "link", id: "Task_1", expected: "Task_1" },
      { source: "cloud", id: "Task_2", expected: "Task_2" },
      { source: "cloud", id: "", expected: "" },
      { source: "off", id: "", expected: "" },
      { source: "link", id: "", expected: "" },
      { source: "link", id: "Task_2", reject: true },
    ];
    for (const origin of ["https://starward.sitkin.cn", "https://starward.sitkin.top"]) {
      const raw = ui.buildCloudInviteUrl(local, origin);
      const search = new URL(ui.buildShortInviteUrl(local, origin)).search;
      for (const v of vectors) {
        const reply = {
          ...dto,
          assignmentId: v.id,
          fieldSources: { ...sources, assignmentId: v.source },
        };
        const current = native.decodeInvitation(JSON.stringify(reply), dto.code);
        const web = parseShortInvite(reply, search);
        if (v.reject) {
          assert.equal(web, null);
          assert.throws(() => native.resolveInviteTargets(native.parseNfcInvite(raw), current));
          continue;
        }
        assert.equal(web.props.note, dto.note);
        assert.equal(web.props.title, local.title);
        for (const uri of [raw, web.props.deepLink]) {
          const parsed = native.parseNfcInvite(uri);
          assert.equal(parsed.code, dto.code);
          const targets = native.resolveInviteTargets(parsed, current);
          assert.deepEqual(targets, { account: "alice", assignmentId: v.expected, letterId: "Latest" });
          assert.equal(
            native.acceptsInvitePassword(
              parsed.account,
              targets.account,
              parsed.loginRevision,
              current.loginRevision,
            ),
            true,
          );
          assert.equal(
            native.acceptsInvitePassword(
              parsed.account,
              targets.account,
              parsed.loginRevision,
              current.loginRevision + 2,
            ),
            false,
          );
        }
      }
    }
  },
);
