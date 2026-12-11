"""Browser test for the owner's Hide and Delete buttons on the hosted song sheet
(fixture-backed screens harness; nothing leaves the browser). Also writes
before/after screenshots at 390 and 320.
usage: track_actions_test.py <base_url> <before|after> <out_dir> [results.json]"""
import json, os, sys
from playwright.sync_api import sync_playwright

base, label, out = sys.argv[1], sys.argv[2], sys.argv[3]
results_path = sys.argv[4] if len(sys.argv) > 4 else None
ME = "00000000-0000-4000-8000-0000000000aa"
FRIEND = "00000000-0000-4000-8000-0000000000b1"
T1 = "0e000000-0000-4000-8000-0000000000e1"
os.makedirs(out, exist_ok=True)
checks = []

def check(name, ok, detail=""):
    checks.append({"name": name, "ok": bool(ok), "detail": detail})
    print(("ok   - " if ok else "FAIL - ") + name + (f"  [{detail}]" if detail else ""))

def open_sheet(pg, user=ME):
    pg.goto(f"{base}/profile/{user}/music?s=album"); pg.wait_for_selector("text=Late Bloom"); pg.wait_for_timeout(800)
    pg.get_by_text("Late Bloom").first.click()
    pg.wait_for_selector("[role=dialog]"); pg.wait_for_timeout(700)

def scroll_sheet(pg):
    pg.locator("[role=dialog]").evaluate("el => el.scrollTo(0, el.scrollHeight)"); pg.wait_for_timeout(300)

def writes(pg):
    return pg.evaluate("window.__writes || []")

def shot(pg, name, width):
    path = os.path.join(out, f"{label}-hide-delete-{name}-{width}.png"); pg.screenshot(path=path); print(path)

errors = []
with sync_playwright() as p:
    b = p.chromium.launch()
    for width in (390, 320):
        first = width == 390
        # Hide toggles published -> hidden -> published.
        pg = b.new_page(viewport={"width": width, "height": 844}, device_scale_factor=2)
        pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
        open_sheet(pg); scroll_sheet(pg)
        hide = pg.get_by_role("button", name="Hide from profile")
        if first: check("owner sees Hide and Delete on the song sheet", hide.count() == 1 and pg.get_by_role("button", name="Delete track").count() == 1)
        hide.click(); pg.wait_for_timeout(1200); scroll_sheet(pg)
        shot(pg, "after-hide-click", width)
        if label == "after" and first:
            w = writes(pg)
            check("Hide writes is_published=false for that song, scoped to the owner", any(x["op"] == "update" and x["payload"] == {"is_published": False} and x["filters"] == {"id": T1, "artist_user_id": ME} for x in w), json.dumps(w))
            check("the sheet flips to Publish right away", pg.get_by_role("button", name="Publish to profile").count() == 1)
            pg.get_by_role("button", name="Publish to profile").click(); pg.wait_for_timeout(1200)
            check("Publish writes is_published=true and flips back", writes(pg)[-1]["payload"] == {"is_published": True} and pg.get_by_role("button", name="Hide from profile").count() == 1)
        pg.close()

        # Delete asks first; cancel keeps everything, OK deletes and closes the sheet.
        pg = b.new_page(viewport={"width": width, "height": 844}, device_scale_factor=2)
        pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
        open_sheet(pg); scroll_sheet(pg)
        prompts = []
        if label == "after" and first:
            pg.once("dialog", lambda d: (prompts.append(d.message), d.dismiss()))
            pg.get_by_role("button", name="Delete track").click(); pg.wait_for_timeout(700)
            check("Delete asks for confirmation with the song name", bool(prompts) and prompts[0].startswith('Delete "Late Bloom"?'), prompts[0] if prompts else "no dialog")
            check("cancel deletes nothing and keeps the sheet open", not [x for x in writes(pg) if x["op"] == "delete"] and pg.locator("[role=dialog]").count() == 1)
        pg.once("dialog", lambda d: (prompts.append(d.message), d.accept()))
        pg.get_by_role("button", name="Delete track").click(); pg.wait_for_timeout(1500)
        shot(pg, "after-delete-confirm", width)
        if label == "after" and first:
            w = writes(pg)
            check("OK deletes that song, scoped to the owner", any(x["op"] == "delete" and x["table"] == "exclusive_tracks" and x["filters"] == {"id": T1, "artist_user_id": ME} for x in w), json.dumps(w))
            check("the sheet closes and the song leaves the list", pg.locator("[role=dialog]").count() == 0 and pg.get_by_text("Late Bloom").count() == 0)
        if label == "before" and first:
            check("before: Delete does nothing (no dialog, no write, sheet stays)", not prompts and pg.locator("[role=dialog]").count() == 1)
        pg.close()

        if label == "after" and first:
            pg = b.new_page(viewport={"width": width, "height": 844})
            open_sheet(pg, FRIEND)
            check("someone else's song sheet has no Hide or Delete", pg.get_by_role("button", name="Hide from profile").count() == 0 and pg.get_by_role("button", name="Delete track").count() == 0)
            pg.close()
    b.close()
check("no page errors", not errors, "; ".join(errors))
passed = sum(c["ok"] for c in checks)
print(f"# {passed}/{len(checks)} checks passed")
if results_path:
    with open(results_path, "w") as f: json.dump({"label": label, "checks": checks}, f, indent=1)
sys.exit(0 if passed == len(checks) else 1)
