import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

globalThis.__hooks = fileURLToPath(new URL("../pb_hooks", import.meta.url));
const require = createRequire(import.meta.url);
const { payload } = require("../pb_hooks/lib/narratives.js");
const paragraphs = [{ content: "信笺正文" }];

test("信件校验接受六种样式并保留有效封面链接", () => {
  const coverImageUrl = "https://cdn.example.test/cover.png";
  for (const variant of [
    "modern",
    "classical",
    "magic",
    "aurora",
    "editorial",
    "celestial",
  ]) {
    const letter = payload("letter", { variant, paragraphs, coverImageUrl });
    assert.equal(letter.variant, variant);
    assert.equal(letter.coverImageUrl, coverImageUrl);
  }
  assert.throws(() => payload("letter", { variant: "unknown", paragraphs }), {
    businessCode: "INVALID_INPUT",
    message: "信件样式无效",
  });
});

test("信件封面缺省或清空时保存为空串，并拒绝非法链接", () => {
  const letter = { variant: "editorial", paragraphs };
  assert.equal(payload("letter", letter).coverImageUrl, "");
  assert.equal(
    payload("letter", { ...letter, coverImageUrl: "" }).coverImageUrl,
    "",
  );
  assert.throws(
    () =>
      payload("letter", {
        ...letter,
        coverImageUrl: "//cdn.example.test/cover.png",
      }),
    { businessCode: "INVALID_INPUT" },
  );
});
