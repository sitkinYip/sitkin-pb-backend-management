import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

test("preview drafts tolerate incomplete fields and omit private configuration", async (t) => {
  const vite = await createServer({
    configFile: false,
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  });
  try {
    const { previewDraft } = await vite.ssrLoadModule(
      "/src/game/preview/draft.ts",
    );
    const home = previewDraft("home_letter", {
      template: "immersive", hideTitle: true, title: "首页信", heroType: "lottie", heroLoop: true,
      heroUrl: "https://cdn.test/star.json", actionUrl: "/rewards",
      recipientIds: ["private-player"], audienceType: "selected", priority: 30, status: "published",
      frequencyType: "daily", reason: "private", startsAt: "today", endsAt: "tomorrow",
    });
    assert.deepEqual(home, { kind: "home_letter", value: {
      deliveryScope: "lobby", triggerMode: "auto", bgmUrl: "", bgmLoop: false, heroMuted: false,
      template: "immersive", hideTitle: true, title: "首页信", heroType: "lottie", heroLoop: true,
      heroUrl: "https://cdn.test/star.json", heroPosterUrl: "", themeMode: "auto", badgeText: "",
      subtitle: "", buttonText: "", actionUrl: "/rewards", content: "", dismissible: true,
    } });
    assert.equal(previewDraft("home_letter", { hideTitle: true }).value.hideTitle, false);
    const reward = previewDraft("reward", {
      name: "奖品",
      claimMethod: "locker",
      image: "/gift.png",
      publicInstructions: "领取说明",
      claimDetails: "private-code",
      quantity: 10,
      active: false,
      player: "private-player",
    });
    assert.deepEqual(reward, {
      kind: "reward",
      value: {
        name: "奖品",
        claimMethod: "locker",
        image: "/gift.png",
        publicInstructions: "领取说明",
        description: "",
      },
    });
    assert.equal(previewDraft("reward", undefined).value.claimMethod, "staff");
    const question = previewDraft("question", {
      title: "题目",
      kind: "choice",
      acceptedAnswers: ["secret"],
      reason: "private",
      content: [
        null,
        { text: "正文", imageUrls: ["https://example.com/a.png", null] },
      ],
      options: [{ key: "A" }, null],
    });
    assert.equal(question.value.title, "题目");
    assert.equal(question.value.content[0].text, "");
    assert.deepEqual(question.value.content[1].imageUrls, [
      "https://example.com/a.png",
    ]);
    assert.equal(JSON.stringify(question).includes("secret"), false);
    assert.equal(JSON.stringify(question).includes("private"), false);
    const note = previewDraft("notification", {
      title: "通知",
      content: "内容",
      playerIds: ["private-player"],
      target: "all",
      token: "secret",
    });
    assert.deepEqual(note.value, {
      title: "通知",
      content: "内容",
      popupTitle: "",
      buttonText: "",
    });
    assert.equal(previewDraft("question", undefined).value.kind, "text");
    const letter = previewDraft("narrative", {
      id: "private-id",
      title: "来信",
      kind: "letter",
      status: "published",
      payload: {
        variant: "magic",
        typingSpeedMs: null,
        paragraphs: [null, { content: "内容", align: "right", delayMs: 0 }],
        phrases: [{ text: "hidden" }],
        secret: "private",
      },
    });
    assert.equal(letter.value.kind, "letter");
    assert.equal(letter.value.payload.typingSpeedMs, 60);
    assert.equal(letter.value.payload.paragraphs[0].content, "");
    assert.equal(letter.value.payload.paragraphs[1].align, "right");
    assert.equal(letter.value.payload.hintText, "");
    assert.equal("coverMeta" in letter.value.payload, false);
    assert.equal("secret" in letter.value.payload, false);
    assert.equal("phrases" in letter.value.payload, false);
    assert.equal("status" in letter.value, false);
    const bless = previewDraft("narrative", {
      kind: "bless",
      payload: {
        phrases: [{ text: "祝福", durationMs: 0 }, null],
        closingLines: [{ text: "结束" }],
        paragraphs: [{ content: "private" }],
        coverMeta: { badge: "不应展示" },
      },
    });
    assert.equal(bless.value.payload.phrases[0].durationMs, 0);
    assert.equal(bless.value.payload.phrases[1].durationMs, 3000);
    assert.equal(bless.value.payload.closingLines[0].text, "结束");
    assert.equal("paragraphs" in bless.value.payload, false);
    assert.equal("coverMeta" in bless.value.payload, false);
    await t.test("青瓷和邮简共用签标、印文和落款，预览仅传七项非空装帧文案", async () => {
      const { letterCoverGroups, letterCoverLimits } = await vite.ssrLoadModule("/src/game/letter-cover.ts");
      assert.deepEqual(letterCoverLimits, {
        badge: 16, seal: 12, footer: 24, lead: 40, route: 32, stampCenter: 16, stampBottom: 12,
      });
      assert.deepEqual(letterCoverGroups.celadon.fields.map(([key]) => key), ["badge", "seal", "footer"]);
      assert.deepEqual(letterCoverGroups.postmark.fields.map(([key]) => key), [
        "lead", "badge", "route", "footer", "seal", "stampCenter", "stampBottom",
      ]);
      const meta = {
        badge: "晴空", seal: "𠮷光邮驿", footer: "冬至寄出", lead: "见字如面",
        route: "远山 · 亲启", stampCenter: "NORTH", stampBottom: "冬日限定",
      };
      const draft = (variant, coverMeta, hintText) => previewDraft("narrative", {
        kind: "letter", payload: { variant, coverMeta, hintText },
      }).value.payload;
      for (const variant of ["celadon", "postmark"]) {
        const payload = draft(variant, { ...meta, badge: " 晴空 ", extra: "私有", constructor: "忽略" }, "  启封  ");
        assert.deepEqual(payload.coverMeta, meta);
        assert.equal(payload.hintText, "  启封  ");
      }
      assert.deepEqual(draft("postmark", { badge: " 星 ", seal: "  ", footer: 1 }).coverMeta, { badge: "星" });
      for (const input of [null, [], "文本", {}, { badge: " ", seal: null, private: "忽略" }]) {
        const payload = draft("celadon", input, 123);
        assert.equal("coverMeta" in payload, false);
        assert.equal(payload.hintText, "");
      }
    });
    await t.test("信件下拉选项、列表标签和预览草稿使用相同的九种样式", async () => {
      const { letterVariantLabels, letterVariantOptions } =
        await vite.ssrLoadModule("/src/game/display-labels.ts");
      const variants = {
        modern: "现代",
        classical: "古典",
        magic: "魔法",
        aurora: "星穹琉璃",
        editorial: "晨雾画报",
        celestial: "星轨鎏金",
        celadon: "青瓷松烟",
        nocturne: "暮霭暗香",
        postmark: "远方来邮",
      };
      assert.deepEqual(letterVariantLabels, variants);
      assert.deepEqual(letterVariantOptions, Object.entries(variants).map(
        ([value, label]) => ({ value, label }),
      ));
      const coverImageUrl = "https://cdn.example.test/cover.png";
      for (const variant of Object.keys(variants)) {
        const { value } = previewDraft("narrative", {
          kind: "letter",
          payload: { variant, coverImageUrl },
        });
        assert.equal(value.payload.variant, variant);
        assert.equal(value.payload.coverImageUrl, coverImageUrl);
        assert.equal(value.payload.hintText, "");
      }
      assert.equal(letter.value.payload.coverImageUrl, "");
      const { value } = previewDraft("narrative", {
        kind: "letter",
        payload: { variant: "constructor", coverImageUrl: null },
      });
      assert.equal(value.payload.variant, "modern");
      assert.equal(value.payload.coverImageUrl, "");
    });
  } finally {
    await vite.close();
  }
});
