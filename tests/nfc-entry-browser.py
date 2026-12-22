"""Run against a loopback Vite server. See docs/nfc-entry-validation-20261203.md."""

import base64
import json
import os
import re
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright


BASE = "http://127.0.0.1:4187"
OUT = Path(os.environ.get("NFC_EVIDENCE_DIR", "artifacts/validation/nfc-entry-short-invitations"))
VIEWPORTS = [(1440, 900), (1024, 768), (768, 1024), (390, 844), (320, 568)]
ACCOUNT = "demo_" + "n" * 27
PASSWORD = "星" * 24
ASSIGNMENT = "A_" + "x" * 98
PLAYER = {"id": "demo-player", "account": ACCOUNT, "displayName": "虚拟玩家" * 10,
          "status": "active", "level": {"order": 1}, "totalXp": 0}
TASK = {"id": ASSIGNMENT, "player": PLAYER["id"], "status": "assigned",
        "sessionStatus": "published", "title": "虚拟场次的长标题" * 8, "endsAt": ""}
# The .cn direct card now reaches 451 bytes, the first 85-module QR at level M.
LETTER = {"id": "Letter_Id-01", "title": "已发布的首页信" * 8, "status": "published",
          "audienceType": "selected", "recipientIds": [PLAYER["id"]]}
ADMIN = {"id": "demo-admin", "collectionName": "game_admins", "displayName": "本地验收"}
TOKEN = "demo." + base64.urlsafe_b64encode(b'{"exp":4102444800}').decode().strip("=") + ".demo"


def check_layout(page, dialog, action="生成链接"):
    dialog.get_by_role("button", name=action, exact=True).click(trial=True)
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


def check_qr(page, dialog, uri):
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
    if decoded != uri:
        size = dialog.locator(".ant-qrcode").bounding_box()
        raise AssertionError(f"QR screenshot failed to decode ({size['width']}×{size['height']}, {len(uri)} bytes)")


def invitation(index):
    return {"id": f"invite-{index}", "code": f"Code{index:06}", "status": "active",
            "revision":1,"loginRevision":1,"issues":[],"fixedAccount":"","name":"","homeLetter":"",
            "fieldSources": {key:"cloud" for key in ("theme","to","title","note","meta","cta","account","letterId","assignmentId")},
            "theme": "aurora", "recipient": "", "title": "虚拟短链邀请函" * 5,
            "note": "", "meta": "", "cta": "", "player": PLAYER["id"],
            "assignment": "", "playerAccount": ACCOUNT, "playerNickname": PLAYER["displayName"],
            "sessionTitle": "", "createdBy": ADMIN["id"], "created": "", "updated": ""}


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
    old_backend = first
    short_list_error = False
    short_rows = [] if first else [invitation(index) for index in range(15)]
    short_writes = []
    held, writes, errors = [], [], []
    request_count = 0

    def route_request(route):
        nonlocal request_count
        request_count += 1
        req = route.request
        if not req.url.startswith(BASE + "/"):
            return route.abort()
        path = urlsplit(req.url).path
        if path.startswith("/api/questions/v1/admin/invitations"):
            if old_backend:
                return route.fulfill(status=404, json={})
            if req.method == "GET":
                if "/invitations/" in path:
                    return route.fulfill(json=next(row for row in short_rows if path.endswith("/"+row["id"])))
                assert parse_qs(urlsplit(req.url).query) == {"player": [PLAYER["id"]]}
                if short_list_error:
                    return route.fulfill(status=503, json={})
                return route.fulfill(json={"invitations": short_rows})
            body = req.post_data_json
            assert set(body) <= {"theme", "recipient", "to", "title", "note", "meta", "cta",
                                 "status", "player", "assignment", "requestId", "expectedVersion", "fieldSources","homeLetter","name"}
            assert PASSWORD not in req.post_data
            short_writes.append((req.method, body))
            if req.method == "POST":
                row = {**invitation(99), **body}
                if "to" in body:
                    row["recipient"] = body["to"]
                short_rows.insert(0, row)
                return route.fulfill(json=row)
            if req.method == "PATCH":
                row = next(row for row in short_rows if path.endswith("/" + row["id"]))
                row.update(body)
                if "to" in body:
                    row["recipient"] = body["to"]
                return route.fulfill(json=row)
            raise AssertionError(f"Unexpected invitations method {req.method}")
        if req.method != "GET":
            writes.append((req.method, path))
            return route.abort()
        if not path.startswith("/api/"):
            return route.continue_()
        if path == "/api/questions/v1/admin/me":
            return route.fulfill(json=ADMIN)
        if path == "/api/questions/v1/admin/catalog":
            return route.fulfill(json={"players": [PLAYER], "ranks": []})
        if path == "/api/questions/v1/admin/home-letters":
            return route.fulfill(json={"items": [LETTER], "supportsDelivery": True})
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
    page.goto(BASE + "/players", wait_until="networkidle", timeout=60000)
    trigger = page.get_by_role("button", name="生成 NFC 内容")
    expect(trigger).to_have_count(1)
    trigger.focus()
    page.keyboard.press("Enter")
    dialog = page.get_by_role("dialog")
    generate = dialog.get_by_role("button", name="生成链接")
    link = dialog.get_by_label("邀请链接", exact=True)
    include_account = dialog.get_by_role("checkbox", name="写入玩家账号")
    no_target = dialog.get_by_role("radio", name="不指定场次")
    targets = dialog.get_by_role("radiogroup", name="目标派发任务（可选）").get_by_role("radio")
    expect(dialog.locator('input[value="short"]')).to_be_checked()
    if first:
        dialog.get_by_role("button", name="切换到纯参数离线链接").click()
    else:
        dialog.locator('input[value="offline"]').check()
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
        expect(targets).to_have_count(2)
        mode = "many"
        dialog.get_by_role("button", name="刷新任务").click()
    expect(targets).to_have_count(16)
    assert not dialog.locator('input[value="foreign"]').count()
    expect(dialog.locator('input[value="demo-1"]')).to_be_disabled()
    expect(dialog.locator('input[value="demo-2"]')).to_be_disabled()
    check_layout(page, dialog)
    expect(dialog.get_by_text(ACCOUNT, exact=True)).to_be_visible()
    if first or (width == 320 and theme == "dark"):
        page.screenshot(path=OUT / f"targets-{width}-{theme}.png")

    def choose_letter(entry):
        field = dialog.locator("#nfc-entry_letterId")
        field.focus()
        field.press("ArrowDown")
        field.fill("已发布的首页信")
        option = page.locator(".ant-select-item-option:visible").filter(has_text=LETTER["title"])
        expect(option).to_be_visible()
        expect(page.locator(".ant-select-dropdown:visible")).to_be_in_viewport(ratio=1)
        field.press("Enter")
        expect(page.locator(".ant-select-dropdown:visible")).to_have_count(0)
        expect(dialog.locator(".ant-select-selection-item")).to_contain_text(LETTER["title"])
        field.scroll_into_view_if_needed()
        check_layout(page, dialog)
        if first or (width == 320 and theme == "dark"):
            page.screenshot(path=OUT / f"{entry}-letter-{width}-{theme}.png")

    before_generation = request_count
    choose_letter("direct")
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
    expect(dialog.get_by_text("包含：玩家账号、临时密码、目标场次、首页信")).to_be_visible()
    uri = link.input_value()
    assert uri.startswith("https://starward.sitkin.cn/nfc/invite?v=1&")
    assert uri.endswith("assignmentId=" + ASSIGNMENT + "&letterId=" + LETTER["id"])
    assert 451 <= len(uri.encode()) <= 480
    expect(dialog.locator(".ant-qrcode svg")).to_be_visible()
    expect(dialog.get_by_text("NTAG216", exact=False)).to_have_count(0)
    assert f"占 {len(uri.encode())} 个 UTF-8 字节" in dialog.inner_text()
    assert page.evaluate("window.testCopy === undefined")
    dialog.get_by_role("button", name="复制链接").click()
    assert page.evaluate("window.testCopy") == uri
    page.add_script_tag(path="node_modules/jsqr/dist/jsQR.js")
    check_qr(page, dialog, uri)
    check_layout(page, dialog)
    page.screenshot(path=OUT / f"{width}x{height}-{theme}.png")
    direct_requests = request_count - before_generation
    assert direct_requests == 0

    dialog.get_by_role("radio", name="定制邀请函网页").check()
    expect(link).to_have_count(0)
    offline = dialog.locator('input[value="offline"]')
    short = dialog.locator('input[value="short"]')
    expect(offline).to_be_checked()
    before_offline = request_count
    expect(dialog.locator(".ant-select-selection-item")).to_contain_text(LETTER["title"])
    choose_letter("offline")
    dialog.get_by_role("button", name="填入玩家昵称").click()
    to = dialog.get_by_label("受邀人称呼（可选）", exact=True)
    expect(to).to_have_value(PLAYER["displayName"])
    expect(dialog.get_by_text("受邀人称呼最多 32 个字符。")).to_be_visible()
    to.fill("观星人 🌟")
    note = "第一行 A+B\n" + "邀" * 150
    dialog.get_by_label("专属寄语（可选）", exact=True).fill(note)
    for style in ["星穹极光", "星笺信封", "晨雾冰晶"]:
        dialog.get_by_role("radio", name=style, exact=False).check()
        if first and style == "星笺信封":
            page.screenshot(path=OUT / "custom-fields.png")
        generate.click()
        expect(dialog.get_by_text("链接类型：定制邀请函 · " + style)).to_be_visible()
        expect(dialog.get_by_role("link")).to_have_count(0)
    custom_uri = link.input_value()
    assert urlsplit(custom_uri).path == "/invite"
    assert parse_qs(urlsplit(custom_uri).query) == {
        "theme": ["frost"], "to": ["观星人 🌟"], "note": [note], "account": [ACCOUNT],
        "initialPassword": [PASSWORD], "assignmentId": [ASSIGNMENT], "letterId": [LETTER["id"]],
    }
    expect(dialog.get_by_text("链接较长", exact=False)).to_be_visible()
    dialog.get_by_role("button", name="复制链接").click()
    assert page.evaluate("window.testCopy") == custom_uri
    check_qr(page, dialog, custom_uri)
    field.fill("")
    expect(link).to_have_count(0)
    generate.click()
    preview = dialog.get_by_role("link", name="新标签打开预览")
    expect(preview).to_have_attribute("href", link.input_value())
    expect(preview).to_have_attribute("rel", "noreferrer")
    expect(preview).to_have_attribute("target", "_blank")
    check_layout(page, dialog)
    page.screenshot(path=OUT / f"custom-{width}-{theme}.png")
    if width == 1024:
        page.evaluate("document.documentElement.style.zoom = '200%'")
        check_layout(page, dialog)
        page.screenshot(path=OUT / f"zoom-200-{theme}.png")
        page.evaluate("document.documentElement.style.zoom = ''")
    offline_requests = request_count - before_offline
    assert offline_requests == 0 and not short_writes

    old_backend = False
    short_list_error = first
    short.check()
    if first:
        expect(dialog.get_by_text("邀请函列表加载失败，请重试。")).to_be_visible()
        short_list_error = False
        dialog.get_by_role("button", name="重试加载邀请函").click()
        expect(dialog.get_by_text("此玩家还没有短链邀请函", exact=False)).to_be_visible()
    else:
        expect(dialog.get_by_text("Code000000", exact=True)).to_be_visible()
    dialog.get_by_label("主标题（可选）", exact=True).fill("短链验收邀请")
    dialog.get_by_label("专属寄语（可选）", exact=True).fill("欢迎观星")
    field.fill(PASSWORD)
    save = dialog.get_by_role("button", name=re.compile(r"^(loading )?保存并生成链接$"))
    check_layout(page, dialog, "保存并生成链接")
    save.click()
    expect(link).to_be_visible()
    secret_short_uri = link.input_value()
    assert parse_qs(urlsplit(secret_short_uri).query) == {"id": ["Code000099"], "initialPassword": [PASSWORD], "loginRevision":["1"]}
    assert short_writes[0][0] == "POST"
    assert not short_writes[0][1]["homeLetter"]
    expect(dialog.get_by_role("link", name="新标签打开预览")).to_have_count(0)
    check_qr(page, dialog, secret_short_uri)
    field.fill("")
    dialog.get_by_role("button", name="选用生成", exact=True).first.click()
    plain_short_uri = "https://starward.sitkin.cn/invite?id=Code000099"
    expect(link).to_have_value(plain_short_uri)
    expect(preview).to_have_attribute("href", plain_short_uri)
    expect(preview).to_have_attribute("rel", "noreferrer")
    check_qr(page, dialog, plain_short_uri)
    page.screenshot(path=OUT / f"short-{width}x{height}-{theme}.png")
    dialog.get_by_role("button", name=re.compile(r"^编\s*辑$")).first.click()
    dialog.get_by_label("主标题（可选）", exact=True).fill("更新短链标题")
    dialog.get_by_role("button", name="保存原短链").click()
    page.get_by_role("button",name="确认保存").click()
    expect(link).to_have_value(plain_short_uri)
    expect(dialog.get_by_text("更新短链标题", exact=True)).to_be_visible()
    assert [method for method, _ in short_writes] == ["POST", "PATCH"]
    if first:
        created = dialog.get_by_role("listitem").filter(has_text="Code000099")
        created.get_by_role("button", name=re.compile(r"^停\s*用$")).click()
        page.get_by_role("button",name="确认操作").click()
        expect(created.get_by_text("已停用", exact=True)).to_be_visible()
        expect(created.get_by_role("button", name="选用生成")).to_be_disabled()
        expect(link).to_have_count(0)
        created.get_by_role("button", name=re.compile(r"^启\s*用$")).click()
        page.get_by_role("button",name="确认操作").click()
        expect(created.get_by_text("已启用", exact=True)).to_be_visible()
        assert [body["status"] for _, body in short_writes[2:]] == ["disabled", "active"]
    assert page.url == BASE + "/players"
    assert page.evaluate("""values => [localStorage, sessionStorage].every(s =>
      Object.values(s).every(v => values.every(value => !v.includes(value))))""", [PASSWORD, uri, custom_uri, secret_short_uri])
    close = dialog.locator(".ant-drawer-footer").get_by_role("button", name=re.compile(r"^关\s*闭$"))
    expect(close).to_be_enabled()
    close.focus()
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0)
    expect(trigger).to_be_focused()
    trigger.press("Enter")
    expect(short).to_be_checked()
    offline.check()
    expect(include_account).to_be_checked()
    expect(no_target).to_be_checked()
    expect(dialog.get_by_role("radio", name="直达应用")).to_be_checked()
    expect(page.locator('input[type="password"]:visible')).to_have_value("")
    expect(page.locator(".ant-qrcode")).to_have_count(0)
    if first:
        dialog.get_by_role("radio", name="定制邀请函网页").check()
        offline.check()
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
    print(f"PASS {width}x{height} {theme}, direct/offline/short QR decoded, 0 direct/offline generation requests", flush=True)
    return {"viewport": [width, height], "theme": theme, "uriBytes": len(uri.encode()), "customUriBytes": len(custom_uri.encode()),
            "shortUriBytes": len(plain_short_uri.encode()), "qrMatched": True,
            "requestsDuringDirectAndOfflineGenerationAndCopy": direct_requests + offline_requests}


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
