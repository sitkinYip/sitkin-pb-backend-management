import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  buildNfcEntryUrl,
  parseNfcEntryUrl,
  resolveNfcInviteOrigin,
  utf8ByteLength,
} from "../src/game/nfc-entry.ts";

const fixtures = JSON.parse(
  await readFile(
    new URL("../backend/contracts/nfc-entry-v1.fixtures.json", import.meta.url),
    "utf8",
  ),
);
const { origin, valid, invalid } = fixtures;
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
  test(`${id} omits empty fields and decodes to the three normalized strings`, () => {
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
