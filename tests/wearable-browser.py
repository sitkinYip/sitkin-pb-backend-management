import os
import re
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright

origin = os.environ["ADMIN_TEST_ORIGIN"]
api = os.environ["ADMIN_TEST_API"]
assert all(urlsplit(url).hostname == "127.0.0.1" for url in (origin, api))
out = Path("artifacts/private/wearable")
out.mkdir(parents=True, exist_ok=True)

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome", headless=True)
    ctx = browser.new_context(reduced_motion="reduce", service_workers="block", viewport={"width": 1440, "height": 1000})
    ctx.set_default_timeout(12000)
    ctx.route("**/*", lambda route: route.continue_() if route.request.url.startswith((origin + "/", api + "/")) else route.abort())
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(e.name))
    page.goto(origin + "/login")
    page.get_by_label("管理员账号", exact=True).fill(os.environ["ADMIN_TEST_ACCOUNT"])
    page.get_by_label("密码", exact=True).fill(os.environ["ADMIN_TEST_PASSWORD"])
    page.get_by_role("button", name=re.compile(r"^登\s*录$")).click()
    expect(page).to_have_url(origin + "/players", timeout=15000)
    page.get_by_role("link", name="腕上星环", exact=True).click()
    page.get_by_role("combobox", name="选择玩家", exact=True).click()
    page.locator(".ant-select-item-option").filter(has_text="wear_browser").click()
    page.get_by_label("默认短语", exact=True).fill("夜航")
    seconds = page.get_by_label("佩戴后自动同步（秒）", exact=True)
    seconds.fill("1")
    page.get_by_role("button", name="保存档案").click()
    expect(page.get_by_text("请填 0 或 3 至 30 的整数", exact=True)).to_be_visible()
    seconds.fill("0")
    page.get_by_label("纪念日起始日", exact=True).fill("2025-07-12")
    page.keyboard.press("Enter")
    page.get_by_role("button", name="保存档案").click()
    expect(page.get_by_text("档案已保存", exact=True)).to_be_visible()
    expect(page.get_by_text("夜航", exact=True)).to_be_visible()
    expect(page.get_by_text("档案已保存", exact=True)).to_be_hidden()
    page.evaluate("window.scrollTo({top:0,behavior:'instant'})")
    page.screenshot(path=out / "profile.png", full_page=True)
    page.get_by_role("tab", name="觉醒管理").click()
    expect(page.get_by_text("活动开始时间", exact=True)).to_be_visible()
    expect(page.get_by_text("留空表示立即可进入", exact=False)).to_have_count(0)
    page.screenshot(path=out / "schedule.png", full_page=True)
    page.locator("input#homeLetter").click()
    page.locator(".ant-select-item-option").filter(has_text="隔离测试信").click()
    page.get_by_role("button", name="创建觉醒活动").click()
    expect(page.get_by_text("待触发", exact=True)).to_be_visible()
    page.get_by_role("button", name=re.compile(r"^撤\s*销$")).click()
    page.get_by_role("button", name="撤销活动", exact=True).click()
    expect(page.get_by_text("已撤销", exact=True)).to_be_visible()
    expect(page.get_by_text("活动已撤销", exact=True)).to_be_hidden()
    expect(page.get_by_text("觉醒活动已创建", exact=True)).to_be_hidden()
    page.screenshot(path=out / "activities.png", full_page=True)
    for width in [1440, 390]:
        page.set_viewport_size({"width": width, "height": 900})
        for tab in ["腕上档案", "觉醒管理"]:
            page.get_by_role("tab", name=tab).click()
            page.wait_for_timeout(350)
            assert page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1")
    assert not errors, errors
    browser.close()
