"""Run against scripts/dev-market.ts with XORUS_REVIEW=1 and a disposable database."""
from pathlib import Path
import json
import os
import re
import sys
import struct
import zlib
from playwright.sync_api import expect, sync_playwright

base = "http://127.0.0.1:" + str(int(os.getenv("DEMO_PORT", "3756")))
screens = Path(sys.argv[1]) if len(sys.argv) > 1 else None
if screens:
    screens.mkdir(parents=True, exist_ok=True)

def capture(page, name, target=None):
    if screens:
        (target or page).screenshot(path=str(screens / (name + ".png")))

def test_photo():
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))
    pixels = (b"\0" + b"\x8c\x9b\xae" * 64) * 42
    return (b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", 64, 42, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(pixels)) + chunk(b"IEND", b""))

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path="/usr/bin/chromium",
        args=["--no-sandbox", "--enable-unsafe-swiftshader"],
    )
    guest = playwright.request.new_context()
    def account(role):
        response = guest.post(base + "/api/auth/demo", data={"role": role})
        expect(response).to_be_ok()
        token = response.json()["token"]
        return token, playwright.request.new_context(extra_http_headers={"Authorization": "Bearer " + token})

    teen_token, teen = account("teen14")
    customer_token, customer = account("customer")

    def get(api, path):
        response = api.get(base + "/api" + path)
        expect(response).to_be_ok()
        return response.json()

    def post(api, path, data):
        response = api.post(base + "/api" + path, data=data)
        expect(response).to_be_ok()
        return response.json()

    def page_for(width, token, motion="no-preference", weak=False):
        page = browser.new_page(viewport={"width": width, "height": 900}, has_touch=width<500, reduced_motion=motion)
        page.add_init_script('sessionStorage.setItem("xorus-localonly",'+json.dumps(token)+')')
        if weak:
            page.add_init_script('Object.defineProperty(navigator,"deviceMemory",{get:()=>2})')
        page.route("https://**", lambda route: route.abort())
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        return page, errors

    def go(page, path):
        page.goto(base + "/#" + path)

    def open_vault(page, width):
        if width < 500:
            page.get_by_role("button", name="Действия по сделке", exact=True).click()
        page.get_by_role("button", name="Показать сейф", exact=True).click()
        vault = page.get_by_role("dialog", name="Сейф XORUS")
        expect(vault).to_be_visible()
        return vault

    task = post(customer, "/tasks", {"title":"Иллюстрация на обложку", "cat":"Превью и дизайн",
        "price":1700,"days":2,"desc":"Подготовить иллюстрацию и передать два финальных файла."})["id"]
    chat = post(teen, f"/tasks/{task}/respond", {"text":"Выполню иллюстрацию в срок"})["chatId"]
    offer = post(customer, f"/chats/{chat}/offers", {"amount":1700,"days":2,"doneText":"Два финальных файла"})["offerId"]
    deal = post(teen, f"/offers/{offer}/accept", {})["dealId"]
    page, errors = page_for(390, teen_token)
    go(page, f"/deal/{deal}")
    expect(page.get_by_text("Ожидаем внесения", exact=True).first).to_be_visible()
    expect(page.locator(".xorus-verified")).to_have_count(0)
    post(customer, f"/deals/{deal}/pay", {})
    expect(page.get_by_text("Деньги в сейфе", exact=True).first).to_be_visible(timeout=9000)
    expect(page.locator(".xorus-verified")).to_have_count(0)
    vault = open_vault(page, 390)
    expect(vault.locator("canvas[data-rendering=webgl]")).to_be_visible(timeout=7500)
    image = vault.locator("canvas").screenshot()
    page.wait_for_timeout(450)
    assert image != vault.locator("canvas").screenshot(), "glass mesh did not move"
    vault.get_by_role("button",name="Готово",exact=True).click()
    post(teen, f"/deals/{deal}/deliver", {"note":"Два готовых варианта иллюстрации"})
    expect(page.get_by_text("На проверке", exact=True).first).to_be_visible(timeout=9000)
    expect(page.locator(".xorus-verified")).to_have_count(0)
    post(customer, f"/deals/{deal}/accept", {})
    settlement = get(teen, f"/deals/{deal}")["deal"]["settlement"]
    assert settlement["paid"] == 1700
    verified = page.locator(".xorus-verified[data-settlement=paid]")
    expect(verified).to_contain_text(re.compile("Исполнителю 1.700 ₽"), timeout=9000)
    expect(verified.locator("[data-strike=true]")).to_have_count(1)
    expect(verified).to_contain_text("Тестовая операция")
    verified.scroll_into_view_if_needed()
    page.wait_for_timeout(650)
    capture(page, "verified-390")
    page.reload()
    expect(page.locator(".xorus-verified[data-settlement=paid]")).to_be_visible()
    expect(page.locator(".xorus-verified [data-strike]")).to_have_count(0)
    assert not errors, errors
    page.close()
    print("PASS deal accepted → held → delivered → actual test settlement, no early seal, no replay on refresh")

    held = next(item["id"] for item in get(teen, "/deals")["deals"] if item["stage"]=="held")
    for mode,weak in [("reduce",False),("no-preference",True)]:
        page, errors = page_for(390, teen_token, mode, weak)
        go(page, f"/deal/{held}")
        vault = open_vault(page,390)
        expect(vault.locator(".glass-shell-grid")).to_be_visible()
        expect(vault.locator("[data-rendering]")).to_have_count(0)
        if weak:
            capture(page,"fallback-390")
        assert not errors, errors
        page.close()
    print("PASS reduced motion and low-memory render static shell")

    page, errors = page_for(390, teen_token)
    account_data = get(teen, "/me")
    level = {"current": "Obsidian"}
    def profile_response(route):
        # Exercise only the UI transition. Ledger-based eligibility has its own server suite.
        card = {**account_data["card"], "level": level["current"],
            "earned": 5000 if level["current"] == "Emerald" else 0}
        route.fulfill(json={**account_data, "card": card})
    page.route(re.compile(r"/api/me(?:\?|$)"), profile_response)
    go(page, "/profile")
    wallet = page.get_by_role("button", name="Карта и финансы", exact=True)
    expect(wallet).to_be_visible()
    expect(page.locator(".wallet-level-award")).to_have_count(0)
    wallet.click()
    chooser = page.get_by_role("dialog",name="Карта и финансы")
    chooser.get_by_role("button",name="Изменить").click()
    chooser.get_by_role("button",name="Emerald",exact=True).click()
    expect(page.locator(".wallet-level-award")).to_have_count(0)
    chooser.get_by_role("button",name="Закрыть",exact=True).click()
    level["current"] = "Emerald"
    page.reload()
    award = page.locator(".wallet-level-award")
    expect(award).to_contain_text("Открыт уровень Emerald")
    expect(award).to_have_attribute("data-reveal","")
    capture(page,"unlocked")
    wallet.click()
    expect(award).to_have_count(1)
    expect(page.locator(".wallet-level-award[data-reveal]")).to_have_count(0)
    chooser.get_by_role("button",name="Закрыть",exact=True).click()
    page.reload()
    expect(wallet).to_be_visible()
    expect(award).to_have_count(0)
    assert not errors, errors
    page.close()
    print("PASS card skin preview cannot unlock a level; confirmed upgrade animation runs once")

    for width in [390,1280]:
        post(teen, "/radar/companies", {"name":f"Студия проверок {width}","city":"Тверь","niche":"Дизайн"})
        page, errors = page_for(width, teen_token)
        go(page,"/radar")
        page.get_by_role("button",name=f"Превью Студия проверок {width}",exact=True).click()
        page.get_by_role("button",name="Текст",exact=True).click()
        title = page.locator(".xs-scroll textarea").nth(1)
        save = page.locator(".xs-operation .operation-pill")
        requests = []
        page.route("**/studio/save", lambda route: requests.append(route))
        title.fill("Первый вариант")
        expect(save).to_have_attribute("data-phase","processing")
        title.fill("Второй вариант")
        assert title.evaluate("(el) => document.activeElement === el")
        expect(save).to_have_attribute("data-phase","pending")
        requests[0].fulfill(response=requests[0].fetch())
        expect(save).to_have_attribute("data-phase","processing")
        requests[1].fulfill(response=requests[1].fetch())
        expect(save).to_contain_text("Проект сохранён")
        assert title.input_value() == "Второй вариант"
        page.unroute("**/studio/save")
        page.get_by_role("button",name="Медиа",exact=True).click()
        media = page.locator(".xs-scroll")
        media.locator("input[type=file]").set_input_files({
            "name":"layout.png","mimeType":"image/png","buffer":test_photo(),
        })
        expect(media.locator(".operation-pill")).to_contain_text("Файл загружен")
        media.get_by_placeholder("Описание фото").fill("Тестовая иллюстрация")
        expect(save).to_contain_text("Проект сохранён")
        page.get_by_role("button",name="Поделиться",exact=True).click()
        publish = page.get_by_role("button",name="Создать ссылку",exact=True)
        page.route("**/studio/publish", lambda route:route.fulfill(status=503,json={"error":"Тестовый сбой"}))
        publish.click()
        expect(media.locator(".operation-pill")).to_have_attribute("data-phase","error")
        expect(media.get_by_role("link",name="Открыть",exact=True)).to_have_count(0)
        page.unroute("**/studio/publish")
        media.get_by_role("button",name="Повторить",exact=True).click()
        expect(media.locator(".operation-pill")).to_contain_text("Ссылка готова")
        link = media.get_by_role("link",name="Открыть",exact=True)
        expect(link).to_have_count(1)
        public = guest.get(link.get_attribute("href"))
        expect(public).to_be_ok()
        assert "Второй вариант" in public.text()
        capture(page,f"publish-{width}")
        go(page,"/")
        page.get_by_role("button",name="ИИ-компаньон XORUS").click()
        page.get_by_role("button",name="Клавиатура").click()
        field=page.get_by_role("textbox",name="Запрос")
        field.fill("Как работает безопасная сделка?")
        page.route("**/ai/consult",lambda route:route.fulfill(status=503,json={"error":"Тестовый сбой"}))
        page.get_by_role("button",name="Отправить",exact=True).click()
        indicator=page.locator(".ai-status .operation-pill")
        expect(indicator).to_have_attribute("data-phase","error")
        page.unroute("**/ai/consult")
        indicator.get_by_role("button",name="Повторить",exact=True).click()
        expect(indicator).to_have_attribute("data-phase","success",timeout=12000)
        capture(page,f"ai-{width}")
        assert not errors, errors
        page.close()
        print(f"PASS {width}px queued save, rapid edit, real upload, publication retry, AI fallback and retry")
