import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  CUSTOM_INVITE_PATH,
  CUSTOM_INVITE_THEMES,
  buildCustomInviteUrl,
  buildNfcEntryUrl,
  buildShortInviteUrl, buildCloudInviteUrl, readControlledInvite,
  parseCustomInviteUrl,
  parseNfcEntryUrl,
  parseShortInviteUrl,
  resolveNfcInviteOrigin,
  utf8ByteLength,
} from "../src/game/nfc-entry.ts";

const fixtures = JSON.parse(
  await readFile(
    new URL("../backend/contracts/nfc-entry-v1.fixtures.json", import.meta.url),
    "utf8",
  ),
);
const { origin, invalid } = fixtures;
// The original shared vectors predate letterId. Their serialized links must stay identical.
const valid = fixtures.valid.map((item) => ({ ...item, fields: { letterId: "", ...item.fields } }));
const basic = valid[0];

function rejectsWithoutEcho(run, ...sensitiveValues) {
  assert.throws(run, (error) => {
    assert.ok(error instanceof Error);
    assert.ok(error.message);
    for (const value of sensitiveValues)
      if (value)
        assert.ok(!error.message.includes(value), "error echoed its input");
    assert.equal("input" in error, false);
    return true;
  });
}

for (const { id, url, fields } of valid) {
  test(`${id} omits empty fields and decodes to normalized NFC fields`, () => {
    assert.equal(buildNfcEntryUrl(fields, origin), url);
    const supplied = Object.fromEntries(
      Object.entries(fields).filter(([, value]) => value !== ""),
    );
    assert.equal(buildNfcEntryUrl(supplied, origin), url);
    assert.deepEqual(parseNfcEntryUrl(url, origin), fields);
    assert.equal(utf8ByteLength(url), Buffer.byteLength(url, "utf8"));
  });
}
for (const { id, url, fields } of invalid) {
  test(`${id} rejects the shared invalid vector without reporting its contents`, () => {
    const secrets = [
      url,
      fields?.initialPassword,
      basic.fields.initialPassword,
    ];
    rejectsWithoutEcho(() => parseNfcEntryUrl(url, origin), ...secrets);
    if (fields)
      rejectsWithoutEcho(() => buildNfcEntryUrl(fields, origin), ...secrets);
  });
}

test("P01 normalizes only the account and accepts reordered fields and the default HTTPS port", () => {
  const fields = { ...basic.fields, account: " \u00a0DeMo_GUEST  " };
  assert.equal(buildNfcEntryUrl(fields, origin), basic.url);
  const query = basic.url.split("?")[1].split("&").reverse().join("&");
  const url = `https://INVITE.EXAMPLE.COM:443/nfc/invite?${query.replace(
    "demo_guest",
    "%20DeMo_GUEST%20",
  )}`;
  assert.deepEqual(parseNfcEntryUrl(url, origin), basic.fields);
});

test("P01 the default launch-only card contains exactly v=1", () => {
  const url = "https://starward.sitkin.top/nfc/invite?v=1";
  assert.equal(buildNfcEntryUrl({}), url);
  assert.equal(buildNfcEntryUrl({ account: undefined, assignmentId: "" }), url);
  assert.deepEqual(parseNfcEntryUrl(url), {
    account: "",
    initialPassword: "",
    assignmentId: "",
    letterId: "",
  });
});

test("P02/P03 keep raw plus, decomposed Unicode and nested percent escapes literal", () => {
  const fields = { ...basic.fields, initialPassword: " e\u0301+?\\/%2526! " };
  const url = buildNfcEntryUrl(fields, origin);
  assert.deepEqual(parseNfcEntryUrl(url.replace("%2B", "+"), origin), fields);
  assert.equal(utf8ByteLength("🌟星éa"), 10);
});

test("P04 production configuration admits only the two associated HTTPS origins", () => {
  const primary = "https://starward.sitkin.top";
  const secondary = "https://starward.sitkin.cn";
  assert.equal(resolveNfcInviteOrigin(), primary);
  assert.equal(resolveNfcInviteOrigin(secondary), secondary);
  assert.equal(
    resolveNfcInviteOrigin("https://STARWARD.sitkin.cn:443/"),
    secondary,
  );
  assert.ok(
    buildNfcEntryUrl(basic.fields).startsWith(primary + "/nfc/invite?"),
  );
  assert.deepEqual(
    parseNfcEntryUrl(buildNfcEntryUrl(basic.fields)),
    basic.fields,
  );
  rejectsWithoutEcho(
    () => parseNfcEntryUrl(buildNfcEntryUrl(basic.fields, secondary)),
    basic.fields.initialPassword,
  );
  for (const configured of [
    "",
    " ",
    origin,
    "https://example.com",
    "http://starward.sitkin.top",
    primary + ":444",
    primary + ":invalid",
    primary + "/nfc/invite",
    primary + "/../",
    primary + "?",
    primary + "#",
    primary + ".example.com",
    "https://@starward.sitkin.cn",
    "https://demo:fake@starward.sitkin.top",
    "https://starward%2esitkin.top",
  ])
    rejectsWithoutEcho(
      () => resolveNfcInviteOrigin(configured),
      configured.trim(),
    );
});

test("P05 rejects empty and malformed parameters in every position", () => {
  for (const key of ["v", "account", "assignmentId", "initialPassword"]) {
    const uri = basic.url.replace(`${key}=`, `${key}=%FF`);
    rejectsWithoutEcho(
      () => parseNfcEntryUrl(uri, origin),
      uri,
      basic.fields.initialPassword,
    );
  }
  for (const key of ["account", "initialPassword", "assignmentId"]) {
    const uri = `${origin}/nfc/invite?v=1&${key}=`;
    rejectsWithoutEcho(() => parseNfcEntryUrl(uri, origin), uri);
  }
  for (const suffix of ["&&", "&__proto__=bad", "&constructor=bad"]) {
    rejectsWithoutEcho(
      () => parseNfcEntryUrl(basic.url + suffix, origin),
      basic.fields.initialPassword,
    );
  }
});

test("P05 a nonempty password requires an account even with a target", () => {
  const initialPassword = "Only+Password2026";
  for (const account of [undefined, "", "   "]) {
    for (const assignmentId of [undefined, "A_1"]) {
      rejectsWithoutEcho(
        () => buildNfcEntryUrl({ account, initialPassword, assignmentId }),
        initialPassword,
        encodeURIComponent(initialPassword),
      );
    }
  }
});

test("P06 supplied optional fields must still be valid strings", () => {
  for (const value of [null, false, 0]) {
    for (const key of ["account", "initialPassword", "assignmentId"]) {
      assert.throws(() =>
        buildNfcEntryUrl({ account: "demo_guest", [key]: value }),
      );
    }
  }
});

test("P06 rejects every forbidden control and unpaired surrogate before UTF-8 replacement", () => {
  const minimum = { ...basic.fields, initialPassword: "🌟".repeat(5) };
  assert.deepEqual(
    parseNfcEntryUrl(buildNfcEntryUrl(minimum, origin), origin),
    minimum,
  );
  for (const code of [
    ...Array(32).keys(),
    ...Array.from({ length: 33 }, (_, i) => 0x7f + i),
    0xd800,
    0xdbff,
    0xdc00,
    0xdfff,
  ]) {
    const char = String.fromCharCode(code);
    const initialPassword = "TestPass" + char + "2026";
    rejectsWithoutEcho(
      () => buildNfcEntryUrl({ ...basic.fields, initialPassword }, origin),
      initialPassword,
    );
    const url = basic.url.replace(
      basic.fields.initialPassword,
      initialPassword,
    );
    rejectsWithoutEcho(
      () => parseNfcEntryUrl(url, origin),
      initialPassword,
      url,
    );
  }
});

test("P06 checks the 2048 limit before trimming or decoding a field", () => {
  // Percent-encoded spaces disappear on account normalization. Length is the only failing rule.
  const encodedVersion = basic.url.replace("v=1", "v=%31");
  const base = [
    basic.url,
    encodedVersion,
    encodedVersion.replace("account=d", "account=%64"),
  ].find((uri) => (2048 - uri.length) % 3 === 0);
  const padding = "%20".repeat((2048 - base.length) / 3);
  const url = base.replace("account=", "account=" + padding);
  assert.equal(url.length, 2048);
  assert.deepEqual(parseNfcEntryUrl(url, origin), basic.fields);
  const oversized = url.replace("account=", "account=x");
  assert.throws(() => parseNfcEntryUrl(oversized, origin), /2048/);
});

const webRoot = "https://starward.sitkin.top/invite";
const defaults = {
  theme: "aurora", to: "", title: "", note: "", meta: "", cta: "",
  account: "", initialPassword: "", assignmentId: "", letterId: "",
};

test("static links carry a case-sensitive letter ID alone or alongside any supported NFC fields", () => {
  for (const letterId of ["A", "Letter_42-X", "x".repeat(100)]) {
    for (const { fields, url } of valid) {
      const card = { ...fields, letterId };
      const direct = buildNfcEntryUrl(card, origin);
      assert.equal(direct, url + "&letterId=" + letterId);
      assert.deepEqual(parseNfcEntryUrl(direct, origin), card);
      const offline = buildCustomInviteUrl({ ...card, theme: "letter", note: "见信好" });
      const decoded = parseCustomInviteUrl(offline);
      assert.equal(decoded.letterId, letterId);
      assert.equal(buildNfcEntryUrl(decoded, origin), direct);
    }
  }
  assert.equal(buildCustomInviteUrl({ letterId: "a_B" }), webRoot + "?theme=aurora&letterId=a_B");
  assert.equal(parseNfcEntryUrl(origin + "/nfc/invite?letterId=X%2DY&v=1", origin).letterId, "X-Y");
});

test("static links reject malformed or duplicate letter IDs and mixed short codes without echo", () => {
  for (const [build, parse] of [[buildNfcEntryUrl, parseNfcEntryUrl], [buildCustomInviteUrl, parseCustomInviteUrl]]) {
    const base = build(basic.fields);
    const secret = basic.fields.initialPassword;
    assert.equal(build({ ...basic.fields, letterId: "" }), base);
    for (const letterId of ["x".repeat(101), "bad id", "a/b", "a+b", "a%20", "a\n", "信", null, false, 123]) {
      rejectsWithoutEcho(() => build({ ...basic.fields, letterId }), secret);
      if (typeof letterId !== "string") continue;
      const uri = base + "&letterId=" + encodeURIComponent(letterId);
      rejectsWithoutEcho(() => parse(uri), uri, secret);
    }
    for (const suffix of ["", "%FF", "a&letterId=b", "a&code=ABCDEF", "a&id=ABCDEF", "%252D"]) {
      const uri = base + "&letterId=" + suffix;
      rejectsWithoutEcho(() => parse(uri), uri, secret);
    }
    assert.throws(() => build({ initialPassword: secret, letterId: "a" }), /账号/);
  }
});

test("the minimal custom invitation explicitly selects aurora and omits empty copy and NFC fields", () => {
  assert.equal(CUSTOM_INVITE_PATH, "/invite");
  assert.deepEqual(CUSTOM_INVITE_THEMES, ["aurora", "letter", "frost"]);
  assert.equal(buildCustomInviteUrl({}), webRoot + "?theme=aurora");
  assert.equal(buildCustomInviteUrl({ to: "  ", note: "\r\n ", account: "" }), buildCustomInviteUrl({}));
  assert.deepEqual(parseCustomInviteUrl(webRoot), defaults);
  assert.deepEqual(parseCustomInviteUrl(webRoot + "?to=A"), { ...defaults, to: "A" });
  const alternate = resolveNfcInviteOrigin("https://starward.sitkin.cn/");
  const url = buildCustomInviteUrl({}, alternate);
  assert.equal(url, alternate + "/invite?theme=aurora");
  assert.deepEqual(parseCustomInviteUrl(url, alternate), defaults);
  rejectsWithoutEcho(() => parseCustomInviteUrl(url), url);
  rejectsWithoutEcho(() => parseNfcEntryUrl(url, alternate), url);
  rejectsWithoutEcho(() => parseCustomInviteUrl(buildNfcEntryUrl({})));
});

for (const theme of ["aurora", "letter", "frost"]) {
  test(`custom ${theme} encodes copy and credentials once, normalizes newlines and preserves the App link`, () => {
    const input = {
      theme, to: " 星🌟 ", title: " A+B & C ", note: " e\u0301\r\n第二行\rLiteral%26 ",
      meta: "20:00 / A=2", cta: "开启🚀", account: " Demo_Guest ",
      initialPassword: " Nfc+Pass2026 ", assignmentId: "A_1",
    };
    const expected = webRoot + "?theme=" + theme +
      "&to=%E6%98%9F%F0%9F%8C%9F&title=A%2BB%20%26%20C" +
      "&note=e%CC%81%0A%E7%AC%AC%E4%BA%8C%E8%A1%8C%0ALiteral%2526" +
      "&meta=20%3A00%20%2F%20A%3D2&cta=%E5%BC%80%E5%90%AF%F0%9F%9A%80" +
      "&account=demo_guest&initialPassword=%20Nfc%2BPass2026%20&assignmentId=A_1";
    const url = buildCustomInviteUrl(input);
    assert.equal(url, expected);
    const decoded = parseCustomInviteUrl(url);
    assert.deepEqual(decoded, {
      ...input, letterId: "", account: "demo_guest", to: "星🌟", title: "A+B & C", note: "e\u0301\n第二行\nLiteral%26",
    });
    assert.equal(buildNfcEntryUrl(decoded), buildNfcEntryUrl(input));
    assert.equal(utf8ByteLength(url), Buffer.byteLength(expected));
  });
}

test("external custom links decode plus in display copy as a space and in passwords as a literal", () => {
  const url = webRoot + "?initialPassword=Demo+Pass2026&account=%20DEMO%20&note=A+B%2BC%2526%0D%0A%0ALine&theme=letter";
  assert.deepEqual(parseCustomInviteUrl(url), {
    ...defaults, theme: "letter", account: "demo", initialPassword: "Demo+Pass2026", note: "A B+C%26\n\nLine",
  });
});

for (const [field, limit] of Object.entries({ to: 32, title: 40, note: 160, meta: 48, cta: 18 })) {
  test(`custom ${field} allows ${limit} trimmed Unicode code points and rejects one extra on build and parse`, () => {
    const text = "🌟".repeat(limit);
    const url = buildCustomInviteUrl({ [field]: "  " + text + "  " });
    assert.equal(parseCustomInviteUrl(url)[field], text);
    assert.throws(() => buildCustomInviteUrl({ [field]: text + "a" }), new RegExp(String(limit)));
    assert.throws(() => parseCustomInviteUrl(url + "a"), new RegExp(String(limit)));
  });
}

test("custom display fields reject controls even at the edges and isolated surrogates on both paths", () => {
  const codes = [
    ...Array(32).keys(),
    ...Array.from({ length: 33 }, (_, i) => 0x7f + i),
    0x061c, 0x200e, 0x202e, 0x2069, 0xd800, 0xdfff,
  ];
  for (const field of ["to", "title", "note", "meta", "cta"]) {
    for (const code of codes) {
      if (field === "note" && [10, 13].includes(code)) continue;
      const text = String.fromCharCode(code) + "A";
      const raw = text.isWellFormed() ? encodeURIComponent(text) : text;
      rejectsWithoutEcho(() => buildCustomInviteUrl({ [field]: text }));
      const url = webRoot + "?" + field + "=" + raw;
      rejectsWithoutEcho(() => parseCustomInviteUrl(url), url);
    }
    for (const value of [false, null, 1])
      rejectsWithoutEcho(() => buildCustomInviteUrl({ [field]: value }));
  }
  assert.throws(() => buildCustomInviteUrl({ note: "\ud800\n\udc00" }), /Unicode/);
});

test("custom text containing an embedded login or password is never issued or echoed", () => {
  const entry = { account: "demo", initialPassword: " Pass+Word%26 " };
  for (const text of ["致 DEMO 玩家", "请用" + entry.initialPassword + "登录"]) {
    rejectsWithoutEcho(() => buildCustomInviteUrl({ ...entry, title: text }), text, entry.initialPassword);
    const url = buildCustomInviteUrl(entry) + "&title=" + encodeURIComponent(text);
    rejectsWithoutEcho(() => parseCustomInviteUrl(url), url, entry.initialPassword);
  }
  assert.equal(parseCustomInviteUrl(buildCustomInviteUrl({ to: "DEMO" })).to, "DEMO");
});

test("embedded NFC fields accept the same optional combinations and password boundaries as direct entry", () => {
  for (const { fields, url } of valid) {
    const custom = buildCustomInviteUrl(fields, origin);
    const decoded = parseCustomInviteUrl(custom, origin);
    assert.deepEqual(decoded, { ...defaults, ...fields });
    assert.equal(buildNfcEntryUrl(decoded, origin), url);
  }
  for (const { fields } of invalid.filter(({ fields }) => fields)) {
    rejectsWithoutEcho(() => buildCustomInviteUrl(fields, origin), fields.initialPassword);
    const raw = Object.entries(fields)
      .filter(([, value]) => value !== "")
      .map(([key, value]) => key + "=" + (value.isWellFormed() ? encodeURIComponent(value) : value));
    const url = webRoot + "?theme=aurora&" + raw.join("&");
    rejectsWithoutEcho(() => parseCustomInviteUrl(url), url, fields.initialPassword);
  }
});

test("custom links reject malformed authorities, paths, keys, encodings and themes without echo", () => {
  const secret = "Demo+pass%2026";
  const url = buildCustomInviteUrl({ account: "demo", initialPassword: secret });
  for (const uri of [
    url.replace("https:", "http:"), url.replace("https://", "https://@"),
    url.replace(".top/", ".top:8443/"), url.replace(".top/", ".top.fake/"),
    url.replace("/invite?", "/a/../invite?"), url.replace("/invite?", "/invite/?"),
    url.replace("/invite?", "/Invite?"), url + "#", url + "\\", url + "\n",
    url + "&", url + "&to=", url + "&to", url + "&theme=frost", url + "&to=A&to=B",
    url + "&redirect=elsewhere", url + "&constructor=x", url + "&__proto__=x",
    url + "&note=%", url + "&to=%FF", url + "&note=%ED%A0%80", url.replace("aurora", "ice"),
  ]) rejectsWithoutEcho(() => parseCustomInviteUrl(uri), uri, secret, encodeURIComponent(secret));
  for (const theme of ["", "ice", "Aurora", null])
    rejectsWithoutEcho(() => buildCustomInviteUrl({ theme, account: "demo", initialPassword: secret }), secret);
});

test("custom links accept exactly 2048 characters and reject 2049 before decoding", () => {
  const fields = { title: "A".repeat(40), note: "🌟".repeat(160), meta: "a".repeat(22) };
  const url = buildCustomInviteUrl(fields);
  assert.equal(url.length, 2048);
  assert.deepEqual(parseCustomInviteUrl(url), { ...defaults, ...fields });
  assert.throws(() => buildCustomInviteUrl({ ...fields, meta: fields.meta + "b" }), /2048/);
  assert.throws(() => parseCustomInviteUrl(url + "%"), /2048/);
});

test("short links use only the code and optional local password", () => {
  const code = "Ab3_-xyZ09";
  const url = buildShortInviteUrl({ code });
  assert.equal(url, webRoot + "?id=" + code);
  assert.equal(utf8ByteLength(url), 48);
  assert.deepEqual(parseShortInviteUrl(url), { code, initialPassword: "" });
  const initialPassword = " Nfc+&=%#2026星 ";
  assert.throws(()=>buildShortInviteUrl({ code, initialPassword }),/绑定版本/);
  const protectedUrl = buildShortInviteUrl({ code, initialPassword, loginRevision:3 });
  assert.equal(protectedUrl, url + "&initialPassword=" + encodeURIComponent(initialPassword)+"&loginRevision=3");
  assert.deepEqual(parseShortInviteUrl(protectedUrl), { code, initialPassword, loginRevision:3 });
  assert.deepEqual(
    parseShortInviteUrl(webRoot + "?initialPassword=Demo+Pass2026&id=" + code),
    { code, initialPassword: "" },
  );
  const alternate = resolveNfcInviteOrigin("https://starward.sitkin.cn/");
  const alternateUrl = buildShortInviteUrl({ code }, alternate);
  assert.deepEqual(parseShortInviteUrl(alternateUrl, alternate), { code, initialPassword: "" });
  rejectsWithoutEcho(() => parseShortInviteUrl(alternateUrl), alternateUrl);
  rejectsWithoutEcho(() => parseCustomInviteUrl(url), url);
  rejectsWithoutEcho(() => parseShortInviteUrl(buildCustomInviteUrl({})));
});

test("short links reject invalid codes, ambiguous parameters and passwords without exposing input", () => {
  const secret = "Protected%26Password";
  const encoded = encodeURIComponent(secret);
  const protectedSuffix = "&initialPassword=" + encoded;
  for (const code of ["ABCdef", "A".repeat(32)]) {
    const url = buildShortInviteUrl({ code });
    assert.equal(parseShortInviteUrl(url).code, code);
  }
  for (const code of ["", "abcde", "a".repeat(33), "ABCDEF\n", "ABC=DEF", "ABC🌟DEF", null]) {
    rejectsWithoutEcho(() => buildShortInviteUrl({ code, initialPassword: secret }), secret);
    const uri = webRoot + "?id=" + encodeURIComponent(code ?? "") + protectedSuffix;
    rejectsWithoutEcho(() => parseShortInviteUrl(uri), uri, secret, encoded);
  }
  for (const malformed of [
    webRoot + "?initialPassword=" + encoded,
    webRoot + "?id=ABCDEF&id=abcdef" + protectedSuffix,
    webRoot + "?id=ABCDEF" + protectedSuffix + protectedSuffix,
    webRoot + "?id=ABCDEF&account=demo%2F" + protectedSuffix,
    webRoot + "?id=ABCDEF&letterId=a&letterId=b" + protectedSuffix,
    webRoot + "?id=ABCDEF&initialPassword=",
    webRoot + "?id=ABCDEF&initialPassword=%ED%A0%80",
    webRoot + "?id=ABCDEF&initialPassword=DemoPassword%0A",
    webRoot + "?id=ABCDEF" + protectedSuffix + "#fragment",
    webRoot.replace("https://", "https://@") + "?id=ABCDEF" + protectedSuffix,
    webRoot.replace("/invite", "/other/../invite") + "?id=ABCDEF" + protectedSuffix,
  ]) rejectsWithoutEcho(() => parseShortInviteUrl(malformed), malformed, secret, encoded);
  for (const initialPassword of ["too-short", "Password\u0085Demo", "Password\ud800Demo", "星".repeat(25), null]) {
    rejectsWithoutEcho(() => buildShortInviteUrl({ code: "ABCDEF", initialPassword }), initialPassword);
  }
});

test("fixed fields round trip between both entry paths and import never retains secrets",()=>{
  const shared={code:"Fixed_1",account:"abc",letterId:"A",assignmentId:"T",initialPassword:"Demo+Pass2026",loginRevision:7};
  const direct=buildCloudInviteUrl(shared);
  const full={...shared,note:"甲\n乙",theme:"letter"};
  const web=buildShortInviteUrl(full);
  assert.deepEqual(parseShortInviteUrl(direct),shared);
  assert.deepEqual(parseShortInviteUrl(web),full);
  assert.deepEqual(readControlledInvite(web),{code:"Fixed_1",web:true});
  assert.deepEqual(readControlledInvite(direct),{code:"Fixed_1",web:false});
  const imported=readControlledInvite(buildCustomInviteUrl(full));
  assert.equal(imported.copy.letterId,"A");
  assert.equal(imported.copy.initialPassword,undefined);
  assert.throws(()=>readControlledInvite(web.replace("starward.sitkin.top","outside.example")));
});
