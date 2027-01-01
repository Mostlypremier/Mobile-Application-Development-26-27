"""Checks the app's JavaScript against a stand-in for AppBridge.cs, so the
phone-only paths (sign-in, pictures, copy, back button) are tested without a phone."""
import json, os, re, sys, urllib.error, urllib.request
from playwright.sync_api import expect, sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000"
token, calls, pictures_work = None, [], True


def send(method, path, data=None, content="application/json"):
    headers = {"X-Client": "native", "Content-Type": content}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    try:
        with urllib.request.urlopen(urllib.request.Request(URL + path, data, headers, method=method)) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read())


def invoke(name, args):
    global token
    calls.append(name)
    # On Android these travel in an HTTP header, which cannot hold emoji or accents.
    assert json.dumps(args, ensure_ascii=False).isascii(), args
    if name == "Api":
        method, path, body = args
        status, data = send(method, path, body.encode() or None)
        if "token" in data:
            token = data.pop("token")
        return json.dumps({"status": status, "body": data})
    if name == "GetImage":
        if not pictures_work:
            return ""  # what AppBridge.cs returns when offline
        return "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
    if name == "PickAvatar":
        status, data = send("PUT", "/api/me/avatar", b"\x89PNG\r\n\x1a\n" + b"0" * 20, "image/png")
        return json.dumps({"status": status, "body": data})
    return None


with sync_playwright() as p:
    page = p.chromium.launch(executable_path=os.environ.get("CHROME")).new_page(viewport={"width": 390, "height": 844})
    direct = []
    page.on("request", lambda r: direct.append(r.url) if "/api/" in r.url else None)
    page.expose_function("bridge", invoke)
    page.add_init_script("window.HybridWebView = { InvokeDotNet: (name, args) => window.bridge(name, args ?? []) }")
    page.goto(URL)
    page.get_by_label("Username").fill("demo")
    page.get_by_label("Password").fill("demo-password")
    page.get_by_role("button", name="Sign in").click()
    expect(page.get_by_role("heading", name="Find a group")).to_be_visible()
    page.get_by_role("link", name="Profile", exact=True).click()
    page.get_by_role("link", name="Edit profile").click()
    page.get_by_role("button", name=re.compile("picture")).first.click()
    expect(page.locator("form .avatar img")).to_have_attribute("src", re.compile("^data:image/png"))
    back = "window.dispatchEvent(new CustomEvent('HybridWebViewMessageReceived', { detail: { message: 'back' } }))"
    page.evaluate(back)
    expect(page.get_by_role("link", name="Edit profile")).to_be_visible()
    page.get_by_role("button", name=re.compile("Copy BattleTag")).click()
    pictures_work = False
    page.reload()
    expect(page.locator("main .avatar")).to_have_text("de")  # initials stand in for a picture that failed
    pictures_work = True
    page.get_by_role("link", name="Edit profile").click()
    expect(page.locator("form .avatar img")).to_have_attribute("src", re.compile("^data:image/png"))  # and it is tried again
    page.goto(f"{URL}/#/find")
    page.get_by_role("link", name=re.compile("Cosy quick play")).click()
    page.get_by_role("button", name="Join as Support").click()
    page.get_by_label("Message", exact=True).fill("よろしく, café 🎮")
    page.get_by_role("button", name="Send").click()
    page.reload()
    expect(page.get_by_text("よろしく, café 🎮")).to_be_visible()
    page.goto(f"{URL}/#/find")
    expect(page.get_by_role("heading", name="Find a group")).to_be_visible()
    page.evaluate(back)
    page.wait_for_timeout(300)
    assert {"CopyText", "CloseApp", "PickAvatar", "GetImage"} <= set(calls), calls
    assert not direct, f"the page went around the bridge: {direct}"
    assert not page.evaluate("JSON.stringify([localStorage, sessionStorage])").count(token)
print("Bridge passed")
