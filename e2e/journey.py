"""Two players use the app from sign-up to saying thanks, on phone-sized screens.

  pip install playwright && playwright install chromium
  cd server && npm run seed && AUTH_LIMIT=1000 npm start   (in one terminal)
  python e2e/journey.py http://localhost:3000   (in another)
"""
import os, re, struct, sys, time, zlib
from playwright.sync_api import expect, sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000"
SHOTS = os.environ.get("SHOTS")
RUN = str(int(time.time()))[-6:]
problems = []


def png(size=64):
    raw = b"".join(b"\0" + bytes(v for x in range(size) for v in (40 + x * 3, 90 + y * 2, 200)) for y in range(size))
    part = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    return b"\x89PNG\r\n\x1a\n" + part(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)) + part(b"IDAT", zlib.compress(raw)) + part(b"IEND", b"")


def phone(browser, scheme="light"):
    context = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, has_touch=True, is_mobile=True,
                                  color_scheme=scheme, permissions=["clipboard-read", "clipboard-write"])
    page = context.new_page()
    page.set_default_timeout(8000)
    page.on("pageerror", lambda e: problems.append(f"script error: {e}"))
    page.on("console", lambda m: problems.append(m.text) if m.type == "error" and "status of 4" not in m.text else None)
    page.goto(URL)
    return page


def shot(page, name):
    wide = page.evaluate("document.querySelector('main').scrollWidth - document.querySelector('main').clientWidth")
    if wide > 0:
        problems.append(f"{name}: page is {wide}px too wide")
    small = page.evaluate("""[...document.querySelectorAll('button, a.btn, a.card, select, nav a, .pick, .check')]
        .filter(e => e.offsetParent && e.getBoundingClientRect().height < 44).map(e => e.outerHTML.slice(0, 80))""")
    if small:
        problems.append(f"{name}: touch targets under 44px: {small}")
    unnamed = page.evaluate("""[...document.querySelectorAll('button, a, input:not([type=hidden]), select, textarea')].filter(e => e.offsetParent &&
        !(e.innerText || '').trim() && !e.labels?.length && !e.getAttribute('aria-label')).map(e => e.outerHTML.slice(0, 80))""")
    if unnamed:
        problems.append(f"{name}: controls without a name: {unnamed}")
    if SHOTS:
        page.screenshot(path=f"{SHOTS}/{name}.png")


def sign_up(page, name, tag, role):
    page.get_by_role("link", name="Create an account").click()
    page.get_by_role("button", name="Create account").click()
    expect(page.get_by_role("alert")).to_have_text("Username must be at least 3 characters")
    page.get_by_label("Username").fill(name)
    page.get_by_label("BattleTag").fill(tag)
    page.get_by_label("Password").fill("a long password")
    page.get_by_label(re.compile("I am 13")).check()
    shot(page, "register")
    page.get_by_role("button", name="Create account").click()
    expect(page.get_by_role("heading", name="How do you play?")).to_be_visible()
    for label in ("Support", "Tank", "Damage"):
        page.get_by_role("checkbox", name=label, exact=True).set_checked(label == role)
    page.get_by_label(f"{role} rank").select_option(label="Gold")


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROME"))
    ana, ben = phone(browser), phone(browser, "dark")
    shot(ana, "welcome")
    ana_name, ben_name = f"ana_{RUN}", f"ben_{RUN}"

    # Accounts, profile and picture
    sign_up(ana, ana_name, "Ana#1111", "Tank")
    with ana.expect_file_chooser() as chooser:
        ana.get_by_role("button", name="Add a picture").click()
    chooser.value.set_files({"name": "me.png", "mimeType": "image/png", "buffer": png()})
    expect(ana.locator("form .avatar img")).to_have_attribute("src", re.compile("/api/avatars/"))
    expect(ana.get_by_label("Tank rank")).to_have_value("3")  # the unsaved answers are still there
    shot(ana, "edit")
    ana.get_by_role("button", name="Find groups").click()
    expect(ana.get_by_role("heading", name="Find a group")).to_be_visible()
    sign_up(ben, ben_name, "Ben#2222", "Support")
    ben.get_by_role("button", name="Find groups").click()

    # Ana posts a group; Ben finds it and joins
    ana.get_by_role("link", name="Post").click()
    ana.get_by_role("button", name="Post group").click()
    expect(ana.get_by_role("alert")).to_have_text("Title must be at least 3 characters")
    ana.get_by_label("Title", exact=True).fill(f"Sunday climb {RUN}")
    ana.get_by_label("Lowest rank").select_option(label="Silver")
    ana.get_by_label("Highest rank").select_option(label="Platinum")
    ana.get_by_label(re.compile("Note")).fill("<img src=x onerror=alert(1)> two hours or so")
    shot(ana, "create")
    ana.get_by_role("button", name="Post group").click()
    expect(ana.get_by_role("heading", name=f"Sunday climb {RUN}")).to_be_visible()
    expect(ana.get_by_text("<img src=x onerror=alert(1)>")).to_be_visible()  # shown as text, not run

    ben.reload()
    ben.get_by_label("Role", exact=True).select_option("support")
    expect(ben.get_by_label("Role", exact=True)).to_be_focused()
    shot(ben, "find-dark")
    ben.get_by_role("link", name=re.compile(f"Sunday climb {RUN}")).click()
    expect(ben.get_by_role("button", name="Copy BattleTag Ana#1111")).to_have_count(0)
    shot(ben, "group-before-joining-dark")
    ben.get_by_role("button", name="Join as Support").click()
    expect(ben.get_by_role("button", name="Copy BattleTag Ana#1111")).to_be_visible()

    # Ana sees Ben arrive while she is halfway through typing
    box = ana.get_by_label("Message", exact=True)
    box.fill("Hello B")
    expect(ana.get_by_role("link", name=ben_name)).to_be_visible(timeout=12000)
    expect(box).to_have_value("Hello B")
    box.fill("Hello Ben, ready?")
    box.press("Enter")
    expect(ben.get_by_text("Hello Ben, ready?")).to_be_visible(timeout=12000)
    ben.get_by_label("Message", exact=True).fill("Ready!")
    ben.get_by_role("button", name="Send").click()
    expect(ana.get_by_role("listitem").filter(has_text=re.compile("Ready!$"))).to_be_visible(timeout=12000)
    ana.get_by_role("button", name="Copy BattleTag Ben#2222").click()
    assert ana.evaluate("navigator.clipboard.readText()") == "Ben#2222"
    shot(ana, "group")

    # Friends
    ben.get_by_role("link", name="Friends").click()
    ben.get_by_label("Search by username").fill(ana_name)
    ben.get_by_role("button", name="Search").click()
    ben.get_by_role("button", name="Add friend").click()
    ana.get_by_role("link", name=re.compile("^Friends")).click()
    ana.get_by_role("button", name=f"Accept {ben_name}").click()
    expect(ana.get_by_text("Ben#2222")).to_be_visible()
    shot(ana, "friends")

    # An invite-only group: Ben can only see it once invited
    ana.goto(f"{URL}/#/new")
    ana.get_by_label("Title", exact=True).fill(f"Private {RUN}")
    ana.get_by_label("Mode", exact=True).select_option("comp6open")
    expect(ana.get_by_text("Your role")).to_be_hidden()
    ana.get_by_label(re.compile("Invite only")).check()
    ana.get_by_role("button", name="Post group").click()
    ana.get_by_role("button", name="Invite players").click()
    shot(ana, "invite")
    ana.get_by_role("button", name=f"Invite {ben_name}").click()
    expect(ana.get_by_text(f"Invited: {ben_name}")).to_be_visible()
    ben.get_by_role("link", name=re.compile("^Groups")).click()
    shot(ben, "groups-dark")
    ben.get_by_role("link", name="See group").click()
    expect(ben.get_by_text("You are invited")).to_be_visible()
    ben.get_by_role("button", name="Join group").click()
    expect(ben.get_by_role("heading", name="Chat")).to_be_visible()

    # Finish and say thanks
    ana.get_by_role("link", name=re.compile("^Groups")).click()
    ana.get_by_role("link", name=re.compile(f"Sunday climb {RUN}")).click()
    ana.get_by_role("button", name="Finish session").click()
    ana.get_by_role("dialog").get_by_role("button", name="Finish session").click()
    ana.get_by_role("button", name="Great teamwork").click()
    expect(ana.get_by_role("button", name="Great teamwork")).to_have_attribute("aria-pressed", "true")
    shot(ana, "finished")
    ben.get_by_role("link", name="Profile", exact=True).click()
    expect(ben.get_by_text("Great teamwork")).to_be_visible()
    shot(ben, "profile-dark")

    # Block, unblock, export, delete
    ben.goto(f"{URL}/#/friends")
    ben.get_by_role("link", name=ana_name).click()
    shot(ben, "player-dark")
    ben.get_by_role("button", name="Block").click()
    ben.get_by_role("dialog").get_by_role("button", name=f"Block {ana_name}").click()
    expect(ben.get_by_text("Search for someone you play with")).to_be_visible()
    ben.goto(f"{URL}/#/settings")
    ben.get_by_role("button", name=f"Unblock {ana_name}").click()
    expect(ben.get_by_text("You have not blocked anyone.")).to_be_visible()
    shot(ben, "settings-dark")
    with ben.expect_download() as download:
        ben.get_by_role("button", name="Download your data").click()
    assert "Ben#2222" in open(download.value.path(), encoding="utf8").read()
    ben.get_by_role("button", name="Delete account").click()
    ben.get_by_label("Your password").fill("a long password")
    ben.get_by_role("dialog").get_by_role("button", name="Delete account").click()
    expect(ben.get_by_role("heading", name="Fill the empty slots")).to_be_visible()

    # Large text and a small phone
    ana.set_viewport_size({"width": 320, "height": 640})
    ana.evaluate("document.documentElement.style.fontSize = '24px'")
    for route in ("find", "new", "friends", "profile", "edit", "settings"):
        ana.goto(f"{URL}/#/{route}")
        ana.wait_for_selector("main h1")
        shot(ana, f"large-text-{route}")
    browser.close()

print("\n".join(problems) or "Everything passed")
sys.exit(1 if problems else 0)
