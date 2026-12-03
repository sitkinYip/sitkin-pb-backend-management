import os
import re
import uuid
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright

origin = os.environ["ADMIN_TEST_ORIGIN"]
api = os.environ["ADMIN_TEST_API"]
assert all(urlsplit(url).hostname == "127.0.0.1" for url in (origin, api))
out = Path("artifacts/admin-accounts-20261203/browser")
out.mkdir(parents=True, exist_ok=True)


def context(browser, **options):
    ctx = browser.new_context(reduced_motion="reduce", service_workers="block", **options)
    ctx.set_default_timeout(10000)
    ctx.route("**/*", lambda r: r.continue_() if r.request.url.startswith((origin + "/", api + "/")) else r.abort())
    return ctx


def login(page, account, password):
    page.goto(origin + "/login")
    page.get_by_label("管理员账号", exact=True).fill(account)
    page.get_by_label("密码", exact=True).fill(password)
    page.get_by_role("button", name=re.compile(r"^登\s*录$")).click()


def layout(page):
    assert page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1")


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome", headless=True)
    owner = context(browser, viewport={"width": 1440, "height": 900})
    page = owner.new_page()
    login(page, "sitkin_admin", os.environ["ADMIN_TEST_PASSWORD"])
    expect(page).to_have_url(origin + "/players")
    page.get_by_role("link", name="后台账号", exact=True).click()
    expect(page.get_by_role("heading", name="后台账号")).to_be_visible()
    page.get_by_role("button", name="新增管理员").click()
    drawer = page.get_by_role("dialog")
    account, first_password, new_password = "ui_auditor", uuid.uuid4().hex, uuid.uuid4().hex
    drawer.get_by_label("登录账号", exact=True).fill(account)
    drawer.get_by_label("显示名称", exact=True).fill("浏览器审计员")
    drawer.get_by_label("初始密码", exact=True).fill(first_password)
    drawer.get_by_label("确认密码", exact=True).fill(first_password)
    drawer.get_by_role("button", name="创建账号").click()
    row = page.get_by_role("row").filter(has_text=account)
    expect(row).to_contain_text("审计员")
    auditor = context(browser)
    staff = auditor.new_page()
    login(staff, account, first_password)
    expect(staff).to_have_url(origin + "/audit")
    expect(staff.get_by_role("heading", name="管理操作审计")).to_be_visible()
    expect(staff.get_by_role("link", name="后台账号", exact=True)).to_have_count(0)
    staff.goto(origin + "/admin-accounts")
    expect(staff).to_have_url(origin + "/audit")
    staff.get_by_role("link", name="我的账号", exact=True).first.click()
    staff.get_by_label("显示名称", exact=True).fill("更新后的审计员")
    staff.get_by_role("button", name="保存资料").click()
    expect(staff.locator(".admin-header-user")).to_have_text("更新后的审计员")
    staff.get_by_role("tab", name="修改密码").click()
    staff.get_by_label("当前密码", exact=True).fill(first_password)
    staff.get_by_label("新密码", exact=True).fill(new_password)
    staff.get_by_label("确认密码", exact=True).fill(new_password)
    staff.get_by_role("button", name="保存新密码").click()
    expect(staff).to_have_url(re.compile(r"/login(?:\?|$)"))
    login(staff, account, new_password)
    expect(staff).to_have_url(origin + "/audit")

    row.get_by_role("button", name="调整权限").click()
    drawer.locator(".ant-select-selector").click()
    page.get_by_text("运营管理员 · 可操作游戏业务", exact=True).last.click()
    drawer.get_by_label("修改原因", exact=True).fill("隔离验收")
    drawer.get_by_role("button", name="保存权限").click()
    expect(row).to_contain_text("运营管理员")
    staff.reload()
    expect(staff).to_have_url(re.compile(r"/login(?:\?|$)"))
    login(staff, account, new_password)
    expect(staff).to_have_url(origin + "/players")
    staff.goto(origin + "/ADMIN-ACCOUNTS")
    expect(staff).to_have_url(origin + "/players")
    auditor.close()

    state = owner.storage_state()
    for w, h in [(1440, 900), (1024, 768), (768, 1024), (390, 844), (320, 568)]:
        for theme in ("light", "dark"):
            ctx = context(browser, viewport={"width": w, "height": h}, color_scheme=theme, storage_state=state)
            p = ctx.new_page()
            p.add_init_script("localStorage.setItem('colorMode', '" + theme + "')")
            p.goto(origin + "/admin-accounts")
            p.get_by_role("button", name="新增管理员").click()
            box = p.get_by_role("dialog")
            expect(box.get_by_role("button", name="创建账号")).to_be_in_viewport()
            layout(p)
            p.screenshot(path=out / f"accounts-{w}-{theme}.png")
            p.keyboard.press("Escape")
            expect(box).not_to_be_visible()
            p.goto(origin + "/profile")
            expect(p.get_by_label("显示名称", exact=True)).to_be_visible()
            layout(p)
            p.screenshot(path=out / f"profile-{w}-{theme}.png")
            ctx.close()
    owner.close()
    browser.close()
    print("Account workflows and 10 responsive/theme combinations passed.")
