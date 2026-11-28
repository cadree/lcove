"""Before/after screenshots of every screen the listening-party work touches.
usage: shoot.py <base_url> <label: before|after> <out_dir> [phase]"""
import os, sys
from playwright.sync_api import sync_playwright

base, label, out = sys.argv[1], sys.argv[2], sys.argv[3]
phase = sys.argv[4] if len(sys.argv) > 4 else "a"
ME = "00000000-0000-4000-8000-0000000000aa"
PARTY = "0d0d0d0d-0000-4000-8000-0000000000d1"
os.makedirs(out, exist_ok=True)
MUSIC = f"{base}/profile/{ME}/music?s=album"

def song_sheet(pg):
    pg.goto(MUSIC); pg.wait_for_selector("text=Late Bloom"); pg.wait_for_timeout(800)
    pg.get_by_text("Late Bloom").first.click()
    pg.wait_for_selector("[role=dialog]"); pg.wait_for_timeout(900)
    pg.locator("[role=dialog]").evaluate("el => el.scrollTo(0, el.scrollHeight)"); pg.wait_for_timeout(300)

def album_header(pg):
    pg.goto(MUSIC); pg.wait_for_selector("text=Late Bloom"); pg.wait_for_timeout(800)
    pg.get_by_role("tab", name="Catalog").click(); pg.wait_for_timeout(900)

def share_song(pg):
    song_sheet(pg)
    pg.get_by_test_id("track-share").click(); pg.wait_for_selector("[data-testid=share-music-sheet]"); pg.wait_for_timeout(700)
    boxes = pg.locator("[data-testid=share-music-sheet] [role=checkbox]")
    for i in range(min(2, boxes.count())): boxes.nth(i).click()
    pg.wait_for_timeout(300)

def share_album(pg):
    album_header(pg)
    pg.get_by_test_id("album-share").first.click(); pg.wait_for_selector("[data-testid=share-music-sheet]"); pg.wait_for_timeout(700)

def party(s):
    def go(pg):
        pg.goto(f"{base}/party/{PARTY}?s={s}"); pg.wait_for_selector("[data-testid=party-title], [data-testid=party-missing]"); pg.wait_for_timeout(1200)
    return go

def cards(pg):
    pg.goto(f"{base}/chat-cards"); pg.wait_for_selector("[data-testid=party-card]"); pg.wait_for_timeout(1200)

def share_scheduled(pg):
    share_song(pg)
    pg.get_by_test_id("party-when-later").click(); pg.wait_for_timeout(200)
    pg.get_by_test_id("party-start-time").fill("2026-12-05T21:00"); pg.wait_for_timeout(300)
    pg.locator("[data-testid=share-music-sheet]").evaluate("el => el.scrollTo(0, 260)"); pg.wait_for_timeout(200)

def party_ready(s):
    def go(pg):
        party(s)(pg); pg.get_by_test_id("party-ready").click(); pg.wait_for_timeout(600)
    return go

def cards_scheduled(pg):
    pg.goto(f"{base}/chat-cards?s=scheduled"); pg.wait_for_selector("[data-testid=party-card]"); pg.wait_for_timeout(1200)

def party_chat(s):
    def run(pg):
        party(s)(pg); pg.wait_for_selector("[data-testid=party-chat-list] li"); pg.evaluate("window.scrollTo(0, document.body.scrollHeight)"); pg.wait_for_timeout(600)
    return run

shots = [("music-song-sheet", song_sheet), ("music-album-header", album_header)]
if phase == "b":
    shots = [("share-sheet-scheduled", share_scheduled), ("party-guest-scheduled", party("guest-early")), ("party-guest-doors-ready", party_ready("guest-doors")), ("party-host-doors", party("host-doors")), ("chat-party-card-scheduled", cards_scheduled)]
    label = "after"

if phase == "c":
    shots = [("party-guest-chat", party_chat("guest-chat")), ("party-host-chat", party_chat("host-chat"))]
    label = "after"

if label == "after" and phase == "a":
    shots += [("share-sheet-song", share_song), ("share-sheet-album", share_album), ("party-host", party("host")), ("party-guest", party("guest")), ("party-ended", party("guest-ended")), ("chat-party-cards", cards)]

errors = []
with sync_playwright() as p:
    b = p.chromium.launch()
    for width in (390, 320):
        for name, fn in shots:
            pg = b.new_page(viewport={"width": width, "height": 844}, device_scale_factor=2)
            pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
            fn(pg)
            overflow = pg.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1")
            path = os.path.join(out, f"{label}-{phase}-{name}-{width}.png")
            pg.screenshot(path=path)
            print(path, "horizontal-overflow" if overflow else "")
            pg.close()
    b.close()
print("page errors:", errors or "none")
