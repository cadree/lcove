"""Scheduled listening party, three browsers. Uses the same start code as the party screen.
1) On time: host (Chromium) and a guest (WebKit) tap "I'll be there" before the start; both start by
   themselves at the start time, in sync. A late guest (Firefox) joins after and lands in place.
2) Host absent: the start passed 100 s ago; two guests join by the clock alone (song 2, ~10 s in),
   then the host arrives and everyone stays in sync.
usage: schedule_test.py [out.json]   (harness server on :5199, see sync_test.py)
"""
import json, sys, time, uuid, datetime
sys.path.insert(0, __file__.rsplit("/", 1)[0])
from sync_test import make_audio, check, st, expected_pos, wait_for, synced, results, BASE
from playwright.sync_api import sync_playwright

def iso(offset_s):
    return (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(seconds=offset_s)).isoformat(timespec="milliseconds").replace("+00:00", "Z")

def open_pages(browsers, party, start):
    pages = []
    for b, who in browsers:
        pg = b.new_page()
        pg.goto(f"{BASE}?party={party}&who={who}&start={start}")
        pg.wait_for_function("window.harness !== undefined")
        pages.append(pg)
    return pages

def main(out):
    make_audio()
    with sync_playwright() as p:
        chromium = p.chromium.launch(args=["--autoplay-policy=user-gesture-required"])
        webkit = p.webkit.launch()
        firefox = p.firefox.launch(firefox_user_prefs={"media.autoplay.default": 0})

        # 1) on time
        lead = 15
        start = iso(lead); t_start = time.time() + lead
        host, g1, g2 = open_pages([(chromium, "host"), (webkit, "g1"), (firefox, "g2")], str(uuid.uuid4()), start)
        host.click("#ready"); g1.click("#ready")
        time.sleep(1)
        check("before the start, nobody is playing", not st(host)["playing"] and not st(g1)["playing"], f"host={st(host)['playing']} g1={st(g1)['playing']}")
        while time.time() < t_start - 0.2: time.sleep(0.1)
        ok, d = wait_for(lambda: (st(host)["playing"] and st(g1)["playing"], f"host={st(host)['playing']}@{st(host)['position']:.2f} g1={st(g1)['playing']}@{st(g1)['position']:.2f}"), 6, 0.1)
        lag = time.time() - t_start
        check("host and guest start by themselves at the start time (no tap at that moment)", ok and st(host)["autoStarted"] and st(g1)["autoStarted"], f"{d} (+{lag:.1f}s after start)")
        ok, d = wait_for(synced(host, g1), 8)
        check("they are in sync on song 1", ok and st(g1)["trackId"].endswith("a"), d)
        elapsed = time.time() - t_start
        drift = abs(expected_pos(st(host)) - elapsed)
        check("the host is where the clock says (within 2 s)", drift < 2.0, f"pos={expected_pos(st(host)):.2f} clock={elapsed:.2f}")
        time.sleep(3)
        g2.click("#join")
        ok, d = wait_for(synced(host, g2), 12)
        check("a guest who was not ready joins late and lands in place", ok, d)
        for pg in (host, g1, g2): pg.evaluate("harness.leave()"); pg.close()

        # 2) host absent at the start
        start = iso(-100); t_start = time.time() - 100
        host, g1, g2 = open_pages([(chromium, "host"), (webkit, "g1"), (firefox, "g2")], str(uuid.uuid4()), start)
        g1.click("#join")
        ok, d = wait_for(lambda: (st(g1)["playing"] and (st(g1)["trackId"] or "").endswith("b"), json.dumps(st(g1))), 10)
        check("with no host, a guest joins by the clock: song 2, about 10 s in", ok and abs(expected_pos(st(g1)) - (time.time() - t_start - 90)) < 2.0, f"pos={expected_pos(st(g1)):.2f} expected={time.time() - t_start - 90:.2f}")
        g2.click("#join")
        ok, d = wait_for(synced(g1, g2), 10)
        check("a second guest lands in the same place by the clock", ok, d)
        host.click("#host")
        ok1, d1 = wait_for(synced(host, g1), 12); ok2, d2 = wait_for(synced(host, g2), 12)
        check("the host arrives late, starts in place, and all three are in sync", ok1 and ok2 and st(host)["trackId"].endswith("b"), f"{d1} | {d2}")
        host.evaluate("harness.next()")
        ok1, d1 = wait_for(lambda: (st(g1)["trackId"].endswith("c") and st(g2)["trackId"].endswith("c"), f"g1={st(g1)['trackId']} g2={st(g2)['trackId']}"), 10)
        check("after that the host leads: a skip moves both guests", ok1, d1)
        for pg in (host, g1, g2): pg.evaluate("harness.leave()")
        for b in (chromium, webkit, firefox): b.close()
    passed = sum(r["ok"] for r in results)
    if out:
        with open(out, "w") as f: json.dump({"passed": passed, "total": len(results), "results": results}, f, indent=1)
    print(f"# {passed}/{len(results)} checks passed")
    return 0 if passed == len(results) else 1

if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else None))
