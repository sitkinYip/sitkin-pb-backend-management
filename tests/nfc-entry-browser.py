"""Run against a loopback Vite server. See docs/nfc-entry-validation-20261203.md."""

import base64
import json
import os
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


BASE = "http://127.0.0.1:4187"
OUT = Path(os.environ.get("NFC_EVIDENCE_DIR", "artifacts/validation/nfc-entry-20261203"))
VIEWPORTS = [(1440, 900), (1024, 768), (768, 1024), (390, 844), (320, 568)]
ACCOUNT = "demo_" + "n" * 27
PASSWORD = "星" * 24
ASSIGNMENT = "A_" + "x" * 98
PLAYER = {"id": "demo-player", "account": ACCOUNT, "displayName": "虚拟玩家" * 10,
          "status": "active", "level": {"order": 1}, "totalXp": 0}
TASK = {"id": ASSIGNMENT, "player": PLAYER["id"], "status": "assigned",
        "sessionStatus": "published", "title": "虚拟场次的长标题" * 8, "endsAt": ""}
ADMIN = {"id": "demo-admin", "collectionName": "game_admins", "displayName": "本地验收"}
TOKEN = "demo." + base64.urlsafe_b64encode(b'{"exp":4102444800}').decode().strip("=") + ".demo"


def check_layout(page, dialog):
    dialog.get_by_role("button", name="生成链接").click(trial=True)
    assert page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1")
    metrics = dialog.evaluate("""el => {
      const body = el.querySelector('.ant-drawer-body');
      const footer = el.querySelector('.ant-drawer-footer').getBoundingClientRect();
      return {width: body.clientWidth, scroll: body.scrollWidth, left: footer.left,
        top: footer.top, right: footer.right, bottom: footer.bottom, screen: [innerWidth, innerHeight]};
    }""")
    w, h = metrics["screen"]
    assert metrics["scroll"] <= metrics["width"] + 1, metrics
    assert metrics["left"] >= -1 and metrics["right"] <= w + 1, metrics
    assert metrics["top"] >= -1 and metrics["bottom"] <= h + 1, metrics


def exercise(browser, width, height, theme):
    admin_store = json.dumps({"token": TOKEN, "record": ADMIN})
    context = browser.new_context(viewport={"width": width, "height": height}, color_scheme=theme,
                                  reduced_motion="reduce", service_workers="block", storage_state={
        "cookies": [], "origins": [{"origin": BASE, "localStorage": [
            {"name": "questions-admin:v1:auth", "value": admin_store},
        ]}],
    })
    # Capture explicit copies inside this browser context, leaving the host clipboard private.
    context.add_init_script("""Object.defineProperty(navigator, 'clipboard', {value: {
      writeText: async value => { window.testCopy = value; }
    }})""")
    first = width == 1440 and theme == "light"
    mode = "loading" if first else "many"
    held, writes, errors = [], [], []
    request_count = 0

    def route_request(route):
        nonlocal request_count
        request_count += 1
        req = route.request
        if not req.url.startswith(BASE + "/"):
            return route.abort()
        path = urlsplit(req.url).path
        if req.method != "GET":
            writes.append((req.method, path))
            return route.abort()
        if not path.startswith("/api/"):
            return route.continue_()
        if path == "/api/questions/v1/admin/me":
            return route.fulfill(json=ADMIN)
        if path == "/api/questions/v1/admin/catalog":
            return route.fulfill(json={"players": [PLAYER], "ranks": []})
        if path != "/api/questions/v1/admin/assignments":
            raise AssertionError("unexpected local API path")
        if mode == "loading":
            held.append(route)
            return
        if mode == "error":
            return route.fulfill(status=503, json={})
        rows = [TASK] if mode == "one" else [TASK, *[
            {**TASK, "id": f"demo-{i}", "title": f"验收场次 {i}",
             "sessionStatus": "archived" if i == 1 else "published",
             "status": "cancelled" if i == 2 else "active"} for i in range(1, 15)
        ]]
        return route.fulfill(json={"items": [*rows, {**TASK, "id": "foreign", "player": "another"}]})

    context.route("**/*", route_request)
    page = context.new_page()
    page.set_default_timeout(10000)
    page.on("pageerror", lambda error: errors.append(error.name))
    page.goto(BASE + "/players", wait_until="networkidle")
    trigger = page.get_by_role("button", name="生成 NFC 内容")
    expect(trigger).to_have_count(1)
    trigger.focus()
    page.keyboard.press("Enter")
    dialog = page.get_by_role("dialog")
    generate = dialog.get_by_role("button", name="生成链接")
    link = dialog.get_by_label("邀请链接", exact=True)
    include_account = dialog.get_by_role("checkbox", name="写入玩家账号")
    no_target = dialog.get_by_role("radio", name="不指定场次（仅打开应用 / 大厅）")
    expect(include_account).to_be_checked()
    expect(no_target).to_be_checked()
    if first:
        launch_uri = "https://starward.sitkin.cn/nfc/invite?v=1"
        expect(dialog.get_by_text("正在加载派发记录…")).to_be_visible()
        generate.click()
        expect(link).to_have_value(launch_uri + "&account=" + ACCOUNT)
        page.wait_for_function("document.querySelector('.ant-spin') !== null")
        assert held
        for request in held:
            request.fulfill(json={"items": []})
        expect(dialog.get_by_text("此玩家还没有派发记录。", exact=False)).to_be_visible()
        dialog.locator('input[type="password"]').fill("DemoPass2026")
        generate.click()
        expect(link).to_have_value(launch_uri + "&account=" + ACCOUNT + "&initialPassword=DemoPass2026")
        mode = "error"
        dialog.get_by_role("button", name="刷新任务").click()
        expect(dialog.get_by_text("派发记录加载失败。", exact=False)).to_be_visible()
        include_account.uncheck()
        expect(dialog.locator('input[type="password"]')).to_be_disabled()
        generate.click()
        expect(link).to_have_value(launch_uri)
        expect(dialog.get_by_text("包含：仅打开应用")).to_be_visible()
        page.screenshot(path=OUT / "tasks-error.png")
        include_account.check()
        expect(dialog.locator('input[type="password"]')).to_have_value("")
        mode = "one"
        dialog.get_by_role("button", name="重试加载任务").click()
        expect(dialog.get_by_role("radio")).to_have_count(2)
        mode = "many"
        dialog.get_by_role("button", name="刷新任务").click()
    expect(dialog.get_by_role("radio")).to_have_count(16)
    assert not dialog.locator('input[value="foreign"]').count()
    expect(dialog.locator('input[value="demo-1"]')).to_be_disabled()
    expect(dialog.locator('input[value="demo-2"]')).to_be_disabled()
    check_layout(page, dialog)
    expect(dialog.get_by_text(ACCOUNT, exact=True)).to_be_visible()
    if first or (width == 320 and theme == "dark"):
        page.screenshot(path=OUT / f"targets-{width}-{theme}.png")
    before_generation = request_count
    radio = dialog.locator(f'input[value="{ASSIGNMENT}"]')
    radio.focus()
    page.keyboard.press("Space")
    field = dialog.locator('input[type="password"]')
    field.fill("short")
    generate.focus()
    page.keyboard.press("Enter")
    expect(dialog.get_by_text("临时密码须为 10～71 个 UTF-16 代码单元。")).to_be_visible()
    expect(field).to_be_focused()
    field.press("ControlOrMeta+a")
    page.keyboard.insert_text(PASSWORD)
    generate.focus()
    page.keyboard.press("Enter")
    expect(link).to_be_visible()
    expect(dialog.get_by_text("包含：玩家账号、临时密码、目标场次")).to_be_visible()
    uri = link.input_value()
    assert uri.startswith("https://starward.sitkin.cn/nfc/invite?v=1&")
    assert uri.endswith("assignmentId=" + ASSIGNMENT)
    assert f"占 {len(uri.encode())} 个 UTF-8 字节" in dialog.inner_text()
    assert page.evaluate("window.testCopy === undefined")
    dialog.get_by_role("button", name="复制链接").click()
    assert page.evaluate("window.testCopy") == uri
    page.add_script_tag(path="node_modules/jsqr/dist/jsQR.js")
    png = dialog.locator(".ant-qrcode").screenshot()
    decoded = page.evaluate("""async data => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + data;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width; canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      return jsQR(pixels.data, pixels.width, pixels.height)?.data;
    }""", base64.b64encode(png).decode())
    assert decoded == uri, "QR screenshot did not decode to the copied URI"
    check_layout(page, dialog)
    page.screenshot(path=OUT / f"{width}x{height}-{theme}.png")
    if width == 1024:
        page.evaluate("document.documentElement.style.zoom = '200%'")
        check_layout(page, dialog)
        page.screenshot(path=OUT / f"zoom-200-{theme}.png")
        page.evaluate("document.documentElement.style.zoom = ''")
    generation_requests = request_count - before_generation
    assert generation_requests == 0
    assert page.url == BASE + "/players"
    assert page.evaluate("""([password, uri]) => [localStorage, sessionStorage].every(s =>
      Object.values(s).every(v => !v.includes(password) && !v.includes(uri)))""", [PASSWORD, uri])
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0)
    expect(trigger).to_be_focused()
    trigger.press("Enter")
    expect(include_account).to_be_checked()
    expect(no_target).to_be_checked()
    expect(page.locator('input[type="password"]:visible')).to_have_value("")
    expect(page.locator(".ant-qrcode")).to_have_count(0)
    if first:
        radio.check()
        dialog.locator('input[type="password"]').fill(PASSWORD)
        generate.click()
        expect(dialog.locator(".ant-qrcode")).to_be_visible()
        peer = context.new_page()
        peer.goto(BASE + "/players", wait_until="networkidle")
        peer.get_by_role("menuitem", name="退出登录").click()
        expect(dialog).to_have_count(0)
        expect(page.locator("#nfc-entry-link, #nfc-entry_initialPassword, .ant-qrcode")).to_have_count(0)
        peer.close()
    assert not writes and not errors
    context.close()
    print(f"PASS {width}x{height} {theme}, {len(uri.encode())} bytes, QR decoded, 0 NFC requests", flush=True)
    return {"viewport": [width, height], "theme": theme, "uriBytes": len(uri.encode()),
            "qrMatched": True, "requestsDuringGenerationAndCopy": generation_requests}


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome", headless=True)
        try:
            print("Chromium", browser.version, flush=True)
            results = []
            for viewport in VIEWPORTS:
                for color in ["light", "dark"]:
                    results.append(exercise(browser, *viewport, color))
            (OUT / "browser.json").write_text(json.dumps(
                {"chromium": browser.version, "checks": results}, indent=2
            ) + "\n", encoding="utf-8")
        finally:
            browser.close()
