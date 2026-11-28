"""Three-browser listening-party sync test (host Chromium, guest WebKit, late guest Firefox).

Runs the real listen-together code against staging Realtime (broadcast and presence,
no database rows, no notifications). Usage, from the repo root:
  npx vite --config e2e/listening-party/vite.config.ts &   # serves http://127.0.0.1:5199
  /workspace/.venv-pw/bin/python e2e/listening-party/sync_test.py [out.json]
"""
import json, math, os, struct, sys, time, uuid, wave
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
BASE = "http://127.0.0.1:5199/"
TOL = 1.0  # seconds of drift allowed between host and guest (follower corrects above 0.8)
results = []

def make_audio():
    d = os.path.join(HERE, ".audio"); os.makedirs(d, exist_ok=True)
    for name, hz in (("a", 330), ("b", 440), ("c", 550)):
        p = os.path.join(d, f"{name}.wav")
        if os.path.exists(p): continue
        with wave.open(p, "wb") as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(8000)
            w.writeframes(b"".join(struct.pack("<h", int(3000 * math.sin(2 * math.pi * hz * i / 8000))) for i in range(8000 * 90)))

def check(name, ok, detail=""):
    results.append({"check": name, "ok": bool(ok), "detail": detail})
    print(("ok   - " if ok else "FAIL - ") + name + (f"  [{detail}]" if detail else ""), flush=True)

def st(page):
    return page.evaluate("harness.state()")

def expected_pos(s):
    return s["position"] + ((time.time() * 1000 - s["at"]) / 1000 if s["playing"] else 0)

def wait_for(fn, timeout=12.0, step=0.25):
    end = time.time() + timeout
    last = None
    while time.time() < end:
        last = fn()
        if last[0]: return last
        time.sleep(step)
    return last

def synced(host, guest):
    def probe():
        h, g = st(host), st(guest)
        diff = abs(expected_pos(h) - expected_pos(g))
        ok = h["trackId"] and h["trackId"] == g["trackId"] and h["playing"] == g["playing"] and diff <= TOL
        return ok, f"host={h['trackId']}@{expected_pos(h):.2f} playing={h['playing']} guest={g['trackId']}@{expected_pos(g):.2f} playing={g['playing']} drift={diff:.2f}s"
    return probe

def main(out):
    make_audio()
    party = str(uuid.uuid4())
    with sync_playwright() as p:
        chromium = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        webkit = p.webkit.launch()
        firefox = p.firefox.launch(firefox_user_prefs={"media.autoplay.default": 0, "media.autoplay.blocking_policy": 0})
        host = chromium.new_page(); g1 = webkit.new_page(); g2 = firefox.new_page()
        for page, who in ((host, "host"), (g1, "g1"), (g2, "g2")):
            page.goto(f"{BASE}?party={party}&who={who}")
            page.wait_for_function("window.harness !== undefined")

        host.click("#host")
        ok, d = wait_for(lambda: (st(host)["playing"] and st(host)["position"] > 0.5, json.dumps(st(host))), 10)
        check("host starts the party (Chromium)", ok, d)
        time.sleep(2)

        g1.click("#join")
        ok, d = wait_for(synced(host, g1), 15)
        check("guest joins and syncs to the host (WebKit)", ok, d)
        ok, d = wait_for(lambda: (st(host)["others"] == ["harness-g1"] and "harness-host" in st(g1)["others"], f"host sees {st(host)['others']}, g1 sees {st(g1)['others']}"), 10)
        check("presence: host and guest see each other", ok, d)

        host.evaluate("harness.toggle()")
        ok, d = wait_for(lambda: (not st(g1)["playing"] and not st(host)["playing"], json.dumps(st(g1))), 6)
        check("host pause pauses the guest", ok, d)
        ok2 = st(g1)["inParty"]
        check("guest stays in the party through a host pause", ok2)
        host.evaluate("harness.toggle()")
        ok, d = wait_for(synced(host, g1), 8)
        check("host play resumes the guest in sync", ok and st(g1)["playing"], d)

        host.evaluate("harness.next()")
        ok, d = wait_for(lambda: (st(g1)["trackId"] == st(host)["trackId"] and st(host)["trackId"].endswith("b") and st(g1)["playing"], json.dumps(st(g1))), 10)
        check("host skip to song 2 moves the guest to song 2", ok, d)
        ok, d = wait_for(synced(host, g1), 8)
        check("guest is in sync on song 2", ok, d)
        time.sleep(3)

        g2.click("#join")
        ok, d = wait_for(synced(host, g2), 15)
        check("late joiner lands on the current song and position (Firefox)", ok and st(g2)["trackId"].endswith("b"), d)
        ok, d = wait_for(lambda: (st(host)["others"] == ["harness-g1", "harness-g2"], f"host sees {st(host)['others']}"), 10)
        check("presence: host sees both guests", ok, d)

        host.evaluate("harness.seek(40)")
        ok1, d1 = wait_for(synced(host, g1), 8); ok2, d2 = wait_for(synced(host, g2), 8)
        check("host seek moves both guests", ok1 and ok2 and expected_pos(st(g1)) > 39, f"{d1} | {d2}")

        host.evaluate("harness.next()")
        ok1, d1 = wait_for(lambda: (st(g1)["trackId"] and st(g1)["trackId"].endswith("c") and st(g2)["trackId"] and st(g2)["trackId"].endswith("c"), f"g1={st(g1)['trackId']} g2={st(g2)['trackId']}"), 10)
        check("second skip moves both guests to song 3", ok1, d1)
        ok1, d1 = wait_for(synced(host, g1), 8); ok2, d2 = wait_for(synced(host, g2), 8)
        check("all three in sync on song 3", ok1 and ok2, f"{d1} | {d2}")

        host.evaluate("harness.prev()")
        ok1, d1 = wait_for(lambda: (st(g1)["trackId"].endswith("b") and st(g2)["trackId"].endswith("b"), f"g1={st(g1)['trackId']} g2={st(g2)['trackId']}"), 10)
        check("previous song propagates to both guests", ok1, d1)

        # Natural end of a song: the host's queue already has the next song (prefetched), the guests follow.
        host.evaluate("harness.seek(87)")
        ok, d = wait_for(lambda: (st(host)["trackId"].endswith("c") and st(host)["playing"], json.dumps(st(host))), 12)
        check("host moves to the next song by itself at the end (prefetched queue)", ok, d)
        ok1, d1 = wait_for(synced(host, g1), 10); ok2, d2 = wait_for(synced(host, g2), 10)
        check("guests follow the automatic next song", ok1 and ok2 and st(g1)["inParty"] and st(g2)["inParty"], f"{d1} | {d2}")

        # Steady state: once synced, followers should not keep correcting (that would also swallow a real pause).
        time.sleep(1.5)
        s1, s2 = st(g1)["seeks"], st(g2)["seeks"]
        time.sleep(8)
        d1, d2 = st(g1)["seeks"] - s1, st(g2)["seeks"] - s2
        check("steady state: guests make at most one correction in 8 s", d1 <= 1 and d2 <= 1, f"g1 seeks={d1} g2 seeks={d2}")

        g2.evaluate("harness.leave()")
        ok, d = wait_for(lambda: (st(host)["others"] == ["harness-g1"], f"host sees {st(host)['others']}"), 10)
        check("a guest leaving drops out of presence", ok, d)
        ok, d = wait_for(synced(host, g1), 6)
        check("remaining guest stays in sync after someone leaves", ok, d)

        time.sleep(2)
        g1.evaluate("harness.toggle()")
        ok, d = wait_for(lambda: (not st(g1)["inParty"], json.dumps(st(g1))), 6)
        check("a guest pausing on their own leaves the party (existing listen-together rule)", ok, d)
        host.evaluate("harness.leave()")
        for b in (chromium, webkit, firefox): b.close()
    passed = sum(r["ok"] for r in results)
    summary = {"party_session": party, "passed": passed, "total": len(results), "browsers": ["chromium (host)", "webkit (guest)", "firefox (late guest)"], "results": results}
    if out:
        with open(out, "w") as f: json.dump(summary, f, indent=1)
    print(f"# {passed}/{len(results)} checks passed")
    return 0 if passed == len(results) else 1

if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else None))
