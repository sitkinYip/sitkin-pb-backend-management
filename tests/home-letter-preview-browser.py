"""Run against the isolated admin fixture and a local questions-web dev server."""
import os
import re
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

admin = os.getenv("ADMIN_TEST_ORIGIN", "http://127.0.0.1:5174")
player = os.getenv("PLAYER_TEST_ORIGIN", "http://127.0.0.1:5173")
assert all(urlsplit(url).hostname == "127.0.0.1" for url in (admin, player))
shots = os.getenv("HOME_LETTER_SHOTS")


def select(page, control, option):
    control.locator("xpath=ancestor::div[contains(@class,'ant-select-selector')]").click()
    page.locator(".ant-select-dropdown:visible").get_by_text(option, exact=True).click()


def check_push(page):
    # Keep the fixture read-only. Intercept only this synthetic command in memory.
    page.evaluate("""() => {
      window.reminders = [];
      const original = window.fetch;
      const path = location.origin + "/api/questions/v1/admin/home-letters";
      window.fetch = async (url, options) => {
        if (url === path && options.method === "GET") {
          const {items: [draft]} = await (await original(url, options)).json();
          const published = {...draft, status: "published", id: "everyone", audienceType: "all"};
          const selected = {...published, id: "personal", audienceType: "selected", recipientIds: ["guest"]};
          return Response.json({supportsDelivery: true, items: [draft, published, selected, {...selected, id: "expired",
            endsAt: "2020-01-01T00:00:00Z"}]});
        }
        if (url === path + "/personal/push" && options.method === "POST") {
          window.reminders.push(JSON.parse(options.body));
          return Response.json({enqueued: 2});
        }
        return original(url, options);
      };
    }""")
    page.locator(".admin-list-toolbar button").first.click()

    def reminder(key):
        return page.locator(f'[data-row-key="{key}"]').get_by_role("button", name="推送提醒")

    for key in ("fixture-home-letter", "everyone", "expired"):
        expect(reminder(key)).to_be_disabled()
    reminder("personal").click()
    modal = page.get_by_role("dialog", name="确认推送首页信提醒？")
    expect(modal.get_by_label("通知标题")).to_have_value("今晚，星河有约")
    modal.locator(".ant-modal-footer .ant-btn-default").click()
    expect(modal).to_be_hidden()
    assert page.evaluate("window.reminders") == []
    reminder("personal").click()
    modal.get_by_label("通知标题").fill("星光抵达")
    modal.get_by_label("通知副文").fill("点开查看")
    modal.get_by_role("button", name="确认推送").click()
    expect(modal).to_be_hidden()
    expect(page.get_by_text("已加入推送队列的设备数为 2")).to_be_visible()
    command, = page.evaluate("window.reminders")
    assert command.pop("requestId") and command == {"title": "星光抵达", "body": "点开查看"}
    print("PASS reminder permission, confirmation and queue count", flush=True)


def check(browser, width, audit=False, old_player=False):
    context = browser.new_context(
        viewport={"width": width, "height": 1080 if width == 1440 else 844},
        device_scale_factor=1.5 if width == 1440 else 2,
        service_workers="block",
    )
    errors = []
    page = context.new_page()
    page.set_default_timeout(12000)
    page.on("pageerror", lambda error: errors.append(str(error)))

    def intercept(route):
        req = route.request
        if (not req.url.startswith((admin + "/", player + "/"))
                or urlsplit(req.url).path.startswith("/api/")
                or req.method not in ("GET", "OPTIONS")):
            errors.append((req.method, req.url))
            return route.abort()
        if old_player and req.url.startswith(player + "/preview/") and req.is_navigation_request():
            return route.fulfill(content_type="text/html", body="""<script>
              const params = new URLSearchParams(location.search);
              parent.postMessage({type:"sitkin:preview:ready", version:1, kinds:["question"],
                channel:params.get("channel")},params.get("parentOrigin"));
            </script>""")
        route.continue_()

    context.route("**/*", intercept)
    context.add_init_script("""if (location.origin === '%s') {
      window.updates = [];
      window.writes = [];
      window.mediaSignals = [];
      const fetchMedia = window.fetch.bind(window);
      window.fetch = (url, options) => {
        if (url === location.origin + "/tests/slow-home-letter.json")
          window.mediaSignals.push(options.signal);
        return fetchMedia(url, options);
      };
      Storage.prototype.setItem = (key) => window.writes.push(key);
      addEventListener("message", event => {
        if (event.data?.type !== "sitkin:preview:update") return;
        window.updates.push(event.data);
        document.documentElement.dataset.previewPaused = String(event.data.paused);
        document.documentElement.dataset.previewLoop = String(event.data.draft.value.heroLoop);
        document.documentElement.dataset.previewMusicLoop = String(event.data.draft.value.bgmLoop);
      });
    }""" % player)
    page.goto(admin + "/tests/live-preview-business.html?home-letter" + ("&auditor" if audit else ""))
    page.locator(".ant-table-tbody button").first.wait_for()
    if audit:
        expect(page.get_by_role("button", name="推送提醒")).to_have_count(0)
    elif width == 1440 and not old_player:
        check_push(page)
        page.reload()
    page.locator(".ant-table-tbody button").filter(has_text="查看" if audit else "编辑").first.click()
    panel = page.locator(".admin-home-letter-editor")
    title = panel.locator("#home-letter-editor_title")
    iframe = panel.locator('iframe[title="首页信玩家端预览"]')
    frame = iframe.content_frame
    preview = frame.locator("body")
    preview.wait_for(state="attached")

    def shot(name):
        if shots:
            Path(shots).mkdir(parents=True, exist_ok=True)
            page.mouse.move(2, 2)
            page.evaluate("document.fonts.ready")
            page.screenshot(path=Path(shots) / f"admin-{width}-{name}{'-audit' if audit else ''}.png",
                            animations="disabled")

    def paused():
        expect(frame.locator("html")).to_have_attribute("data-preview-paused", "true")
        expect(frame.locator(".home-letter")).to_have_count(0)

    def position(number):
        description = f"第 {number} 封，共 3 封"
        expect(dialog).to_have_accessible_description(description)
        expect(dialog.get_by_text(description, exact=True)).to_have_class("sr-only")
        expect(dialog.locator(".home-letter__counter")).to_have_count(0)
        expect(dialog.get_by_text(re.compile(r"^\d+\s*/\s*\d+$"))).to_have_count(0)

    if old_player:
        expect(panel.get_by_text("预览暂不可用")).to_be_visible()
        expect(title).to_be_editable()
        assert preview.evaluate("window.updates.length") == 0
        assert not errors, errors
        context.close()
        print("PASS unsupported preview refused")
        return
    if audit:
        expect(title).to_be_disabled()
        expect(panel.locator(".admin-home-letter-footer button")).to_have_count(1)
        for label in ("上传", "从资源库选"):
            expect(panel.locator("button").filter(has_text=label).first).to_be_disabled()
        expect(panel.locator('input[type="file"]').first).to_be_disabled()
    else:
        title.fill("星河回信 · 冬夜启程")
    if width < 760:
        paused()
        shot("edit")
        panel.locator(".admin-live-tabs").get_by_text("预览", exact=True).click()
    dialog = frame.get_by_role("dialog", name="今晚，星河有约" if audit else "星河回信 · 冬夜启程")
    expect(dialog).to_be_visible()
    image = dialog.locator(".home-letter__hero img")
    expect(image).to_have_js_property("complete", True)
    assert image.evaluate("img => img.naturalWidth > 0")
    if width == 1440 and not audit:
        expect(title).to_be_focused()
        shot("light-single")
    expect(dialog).to_have_accessible_description("")
    select(page, panel.locator('input[aria-label="模拟展示状态"]'), "多封连弹")
    select(page, panel.locator('input[aria-label="预览主题"]'), "深色")
    position(1)
    expect(frame.locator("html")).to_have_attribute("data-theme", "dark")
    for element in [page.locator("html"), panel.locator(".ant-drawer-body"), panel.locator(".admin-live-editor"),
                    panel.locator(".admin-preview-viewport"), frame.locator("html")]:
        assert element.evaluate("e => e.scrollWidth <= e.clientWidth + 1")
    keys = preview.evaluate("Object.keys(window.updates.at(-1).draft.value)")
    assert set(keys) == {"template", "hideTitle", "title", "subtitle", "badgeText", "themeMode",
                         "heroType", "heroUrl", "heroPosterUrl", "heroLoop", "content",
                         "deliveryScope", "triggerMode", "bgmUrl", "bgmLoop", "heroMuted",
                         "buttonText", "actionUrl", "dismissible"}
    if width < 760:
        iframe.scroll_into_view_if_needed()
    shot("dark-queued")
    dialog.get_by_role("button", name="打开收藏").click()
    expect(frame.get_by_role("status")).to_contain_text("已模拟跳转至 /rewards")
    expect(frame.get_by_role("status")).to_contain_text("队列剩余 2 封")
    if not audit:
        shot("continue")
    advance = frame.get_by_role("button", name="继续体验下一封")
    for number in [2, 3]:
        advance.click()
        position(number)
        dialog.get_by_role("button", name="关闭首页信").click()
        expect(frame.get_by_role("status")).to_contain_text(
            "队列剩余 1 封" if number == 2 else "已完成三封连弹")
    expect(advance).to_have_count(0)
    frame.get_by_role("button", name="重新弹出预览").click()
    position(1)
    dialog.get_by_role("button", name="关闭首页信").click()
    expect(frame.get_by_role("status")).to_contain_text("已模拟关闭")
    panel.get_by_role("button", name="重置预览").click()
    expect(dialog).to_be_visible()
    position(1)
    if width < 760:
        panel.locator(".admin-live-tabs").get_by_text("编辑", exact=True).click()
        paused()
        expect(title).to_have_value("今晚，星河有约" if audit else "星河回信 · 冬夜启程")
    else:
        panel.locator(".admin-preview-tools").get_by_text("桌面", exact=True).click()
        expect(iframe).to_have_css("width", "1200px")
        expect(dialog).to_have_attribute("data-home-letter-layout", "desktop")
        assert panel.locator(".ant-drawer-body").evaluate("e => e.scrollWidth <= e.clientWidth + 1")
        if audit:
            iframe.scroll_into_view_if_needed()
            shot("desktop")
        panel.locator(".admin-preview-tools").get_by_text("手机", exact=True).click()
        expect(iframe).to_have_css("width", "390px")
        if not audit:
            select(page, panel.locator("#home-letter-editor_deliveryScope"), "全局安全页面")
            select(page, panel.locator("#home-letter-editor_triggerMode"), "仅定向唤起")
            expect(panel.locator("#home-letter-editor_deliveryScope")).to_be_disabled()
            music = panel.locator("#home-letter-editor_bgmUrl")
            audio_url = player + "/tests/unavailable.mp3"
            context.route(audio_url, lambda route: route.fulfill(status=404))
            music.fill(audio_url)
            expect(dialog.locator(".home-letter__audio")).to_be_visible()
            draft = preview.evaluate("window.updates.at(-1).draft.value")
            assert draft["triggerMode"] == "direct" and draft["deliveryScope"] == "global"
            assert draft["bgmUrl"] == audio_url and draft["bgmLoop"] is True
            panel.locator("#home-letter-editor_bgmLoop").click()
            expect(frame.locator("html")).to_have_attribute("data-preview-music-loop", "false")
            music.fill("")
            expect(dialog.locator(".home-letter__audio")).to_have_count(0)
            media_url = player + "/tests/slow-home-letter.json"
            pending = []
            context.route(media_url, lambda route: pending.append(route))
            select(page, panel.locator("#home-letter-editor_heroType"), "Lottie 动效")
            panel.locator("#home-letter-editor_dismissible").click()
            panel.locator("#home-letter-editor_heroUrl").fill(media_url)
            expect(dialog.locator(".home-letter__loading .star-ring-loader")).to_be_visible()
            skip = dialog.get_by_role("button", name="跳过等待，关闭首页信")
            expect(skip).to_be_enabled()
            position(1)
            panel.locator("#home-letter-editor_heroLoop").click()
            expect(frame.locator("html")).to_have_attribute("data-preview-loop", "true")
            expect(skip).to_be_enabled()
            assert preview.evaluate("window.mediaSignals.map(signal => signal.aborted)") == [False]
            shot("lottie-loading")
            skip.click()
            expect(frame.get_by_role("status")).to_contain_text("未发送回执")
            assert preview.evaluate("window.mediaSignals.map(signal => signal.aborted)") == [True]
            assert len(pending) == 1
            pending[0].abort()
            select(page, panel.locator("#home-letter-editor_heroType"), "图片")
            panel.locator("#home-letter-editor_heroUrl").fill(admin + "/tests/home-letter-star.svg")
            panel.locator("#home-letter-editor_dismissible").click()
            panel.get_by_role("button", name="重置预览").click()
            expect(image).to_be_visible()
            panel.locator("#home-letter-editor_hideTitle").click()
            expect(dialog.locator(".home-letter__title")).to_have_count(0)
            select(page, panel.locator("#home-letter-editor_heroType"), "无")
            for key in ("subtitle", "badgeText", "content"):
                panel.locator("#home-letter-editor_" + key).fill("")
            panel.locator(".admin-home-letter-footer .ant-btn-primary").click()
            expect(panel.get_by_text("隐藏页面标题时，请至少设置主视觉、正文、角标或副说明中的一项")).to_be_visible()
            expect(frame.get_by_role("status")).to_contain_text("请添加主视觉")
            panel.locator("#home-letter-editor_hideTitle").click()
            expect(dialog.locator(".home-letter__title")).to_be_visible()
            select(page, panel.locator("#home-letter-editor_template"), "星遇欢迎礼卡")
            expect(panel.locator("#home-letter-editor_hideTitle")).to_have_count(0)
    assert not errors, errors
    assert preview.evaluate("window.writes") == []
    assert len(context.pages) == 1
    print("PASS", width, "audit" if audit else "operator", flush=True)
    context.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    try:
        check(browser, 1440, old_player=True)
        for width in [1440, 390, 320]:
            for audit in [False, True]:
                check(browser, width, audit)
    finally:
        browser.close()
