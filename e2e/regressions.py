"""Each check here is a bug that was found and fixed, so it cannot come back unnoticed.

Needs the same setup as journey.py. Every player it makes is new, so it can be run again and again.
"""
import itertools, json, os, re, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import expect, sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000"
RUN = str(int(time.time()))[-6:]
PASSWORD = "a long password"
checks, numbers = [], itertools.count(1)


def check(run):
    checks.append(run)
    return run


class Player:
    """Someone using the API directly, as another phone would."""

    def __init__(self, **profile):
        made = next(numbers)
        self.name, self.token = f"reg{made}_{RUN}", None
        self.tag = f"Player#{1000 + made}"
        reply = self.call("POST", "/api/auth/register", username=self.name, battletag=self.tag, password=PASSWORD, agreed=True)
        self.token, self.id = reply["token"], reply["user"]["id"]
        self.call("PATCH", "/api/me", roles=["tank", "damage", "support"], **profile)

    def call(self, method, path, **data):
        headers = {"X-Client": "native", "Content-Type": "application/json"}
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"
        body = None if method == "GET" else json.dumps(data).encode()
        with urllib.request.urlopen(urllib.request.Request(URL + path, body, headers, method=method)) as reply:
            return json.loads(reply.read())

    def post_group(self, **changes):
        group = {"title": f"Group of {self.name}", "mode": "comp5", "role": "tank", "region": "eu", "style": "chill", **changes}
        return self.call("POST", "/api/groups", **group)["id"]


def sign_in(browser, player, route="find", **options):
    page = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True,
                               permissions=["clipboard-read", "clipboard-write"], **options).new_page()
    page.set_default_timeout(8000)
    page.goto(URL)
    page.get_by_label("Username").fill(player.name)
    page.get_by_label("Password").fill(PASSWORD)
    page.get_by_role("button", name="Sign in").click()
    expect(page.get_by_role("heading", name="Find a group")).to_be_visible()
    page.goto(f"{URL}/#/{route}")
    return page


@check
def sending_does_not_hide_a_message_that_arrived_just_before(browser):
    ana, ben = Player(), Player()
    group = ana.post_group()
    ben.call("POST", f"/api/groups/{group}/join", role="support")
    page = sign_in(browser, ana, f"group/{group}")
    page.wait_for_timeout(4500)  # let one automatic update go by, so the next is seconds away
    page.get_by_label("Message", exact=True).fill("Mine")
    ben.call("POST", f"/api/groups/{group}/messages", text="Just before yours")
    page.get_by_role("button", name="Send").click()
    expect(page.locator("#chat li")).to_have_count(2, timeout=12000)
    expect(page.locator("#chat li").first).to_contain_text("Just before yours")


@check
def the_team_updates_after_copying_a_battletag(browser):
    ana, ben, cal = Player(), Player(), Player()
    group = ana.post_group()
    ben.call("POST", f"/api/groups/{group}/join", role="support")
    page = sign_in(browser, ana, f"group/{group}")
    page.get_by_role("button", name=f"Copy BattleTag {ben.tag}").click()
    page.get_by_role("button", name=f"Copy BattleTag {ben.tag}").focus()
    cal.call("POST", f"/api/groups/{group}/join", role="damage")
    expect(page.get_by_role("link", name=cal.name)).to_be_visible(timeout=12000)
    expect(page.get_by_role("button", name=f"Copy BattleTag {ben.tag}")).to_be_focused()


@check
def a_new_leader_gets_the_buttons_after_finishing_a_message(browser):
    ana, ben = Player(), Player()
    group = ana.post_group()
    ben.call("POST", f"/api/groups/{group}/join", role="support")
    page = sign_in(browser, ben, f"group/{group}")
    box = page.get_by_label("Message", exact=True)
    box.fill("Half typed")
    ana.call("POST", f"/api/groups/{group}/leave")
    expect(page.get_by_role("link", name=ana.name)).to_have_count(0, timeout=12000)
    expect(box).to_have_value("Half typed")
    page.get_by_role("button", name="Send").click()
    expect(page.get_by_role("button", name="Finish session")).to_be_visible(timeout=12000)


@check
def a_problem_inside_a_sheet_is_shown_in_the_sheet(browser):
    ana, ben = Player(), Player()
    group = ana.post_group()
    ben.call("POST", f"/api/groups/{group}/join", role="support")
    page = sign_in(browser, ana, f"player/{ben.id}")
    page.get_by_role("button", name="Invite to group").click()
    page.get_by_role("button", name=f"Group of {ana.name}").click()
    expect(page.get_by_role("dialog").get_by_text("is already in this group")).to_be_visible()


@check
def a_slow_reply_does_not_undo_a_newer_filter(browser):
    Player().post_group(title=f"Tank wanted {RUN}", mode="comp5", role="support")
    page = sign_in(browser, Player())
    held = []
    page.route(re.compile(r"/api/groups\?mode=stadium"), lambda route: held.append(route))
    page.get_by_label("Mode", exact=True).select_option("stadium")
    page.wait_for_timeout(300)
    page.get_by_label("Mode", exact=True).select_option("comp5")
    expect(page.get_by_text(f"Tank wanted {RUN}")).to_be_visible()
    for route in held:
        route.fulfill(json=[])
    page.wait_for_timeout(500)
    expect(page.get_by_text(f"Tank wanted {RUN}")).to_be_visible()


@check
def a_filter_that_fails_to_load_says_so(browser):
    page = sign_in(browser, Player())
    page.route(re.compile(r"/api/groups\?"), lambda route: route.abort())
    page.get_by_label("Mode", exact=True).select_option("custom")
    expect(page.get_by_text("Can't reach GroupUp")).to_be_visible()


@check
def reading_the_privacy_notice_keeps_the_sign_up_answers(browser):
    page = browser.new_page()
    page.goto(f"{URL}/#/register")
    page.get_by_label("Username").fill("half_done")
    page.get_by_role("link", name="privacy notice").click()
    expect(page.get_by_role("heading", name="Who can see it")).to_be_visible()
    page.get_by_role("button", name=re.compile("Close|Back")).first.click()
    expect(page.get_by_label("Username")).to_have_value("half_done")


def attempt(run):
    """Each check has a browser of its own, so they can run side by side."""
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=os.environ.get("CHROME"))
            run(browser)
            browser.close()
        print("ok   ", run.__name__, flush=True)
        return True
    except Exception as error:
        print("FAIL ", run.__name__, "|", str(error).splitlines()[0][:200], flush=True)
        return False


with ThreadPoolExecutor(4) as pool:
    results = list(pool.map(attempt, checks))
sys.exit(0 if all(results) else 1)
