import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  hasSeenIntroFilm,
  initialIntroPhase,
  introFilmDecision,
  introFinished,
  introJoinPath,
  INTRO_FILM_STORAGE_KEY,
  nextIntroPhase,
  rememberIntroFilm,
} from "./introFilm.ts";

const visitor = { pathname: "/", authLoading: false, signedIn: false, seen: false };

test("first signed-out visit to the root shows the film", () => {
  assert.equal(introFilmDecision(visitor), "intro");
  assert.equal(introFilmDecision({ ...visitor, search: "?utm_source=instagram" }), "intro");
});

test("waits for auth and never shows the film to signed-in users", () => {
  assert.equal(introFilmDecision({ ...visitor, authLoading: true }), "wait");
  assert.equal(introFilmDecision({ ...visitor, signedIn: true }), "landing");
  assert.equal(introFilmDecision({ ...visitor, signedIn: true, authLoading: true }), "landing");
  assert.equal(introFilmDecision({ ...visitor, signedIn: true, replay: true }), "landing");
});

test("deep links and auth callbacks bypass the film", () => {
  for (const pathname of ["/auth", "/project/123", "/profile/123", "/e/123", "/event/123", "/pending"]) {
    assert.equal(introFilmDecision({ ...visitor, pathname }), "landing");
    assert.equal(introFilmDecision({ ...visitor, pathname, authLoading: true }), "landing");
  }
  assert.equal(introFilmDecision({ ...visitor, search: "?code=callback" }), "landing");
  assert.equal(introFilmDecision({ ...visitor, hash: "#access_token=callback" }), "landing");
  assert.equal(introFilmDecision({ ...visitor, hash: "#community" }), "landing");
});

test("ending, skipping and errors finish the film", () => {
  assert.equal(initialIntroPhase(false), "playing");
  assert.equal(initialIntroPhase(true), "ready");
  assert.equal(nextIntroPhase("playing", "skip"), "ended");
  assert.equal(nextIntroPhase("playing", "ended"), "logo");
  assert.equal(nextIntroPhase("logo", "ended"), "logo");
  assert.equal(nextIntroPhase("logo", "logoFinished"), "ended");
  assert.equal(nextIntroPhase("logo", "skip"), "ended");
  assert.equal(nextIntroPhase("playing", "error"), "failed");
  assert.equal(nextIntroPhase("ready", "error"), "failed");
  assert.equal(nextIntroPhase("ready", "skip"), "ended");
  assert.equal(nextIntroPhase("ready", "play"), "playing");
  assert.equal(nextIntroPhase("playing", "blocked"), "ready");
  for (const phase of ["ended", "failed"] as const) {
    assert.equal(introFinished(phase), true);
    assert.equal(nextIntroPhase(phase, "play"), phase);
    assert.equal(nextIntroPhase(phase, "error"), phase);
  }
  assert.equal(introFinished("playing"), false);
  assert.equal(introFinished("ready"), false);
});

const data = new Map<string, string>();
beforeEach(() => {
  data.clear();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => data.get(key) ?? null,
        setItem: (key: string, value: string) => { data.set(key, value); },
      },
    },
  });
});

test("returns to landing after a saved visit and allows an explicit replay", () => {
  assert.equal(hasSeenIntroFilm(), false);
  data.set(INTRO_FILM_STORAGE_KEY, "1");
  const saved = { ...visitor, seen: hasSeenIntroFilm() };
  assert.equal(introFilmDecision(saved), "landing");
  assert.equal(introFilmDecision({ ...saved, authLoading: true }), "landing");
  assert.equal(introFilmDecision({ ...saved, replay: true }), "intro");
  assert.equal(introFilmDecision({ ...visitor, dismissed: true }), "landing");
});

test("sign-up destination preserves invitations", () => {
  assert.equal(introJoinPath(), "/auth?tab=join");
  assert.equal(introJoinPath("?utm_source=instagram"), "/auth?tab=join");
  assert.equal(introJoinPath("?ref=abc&invite=xyz"), "/auth?tab=join&ref=abc&invite=xyz");
});

test("skipping or finishing is remembered, including when storage is blocked", () => {
  const blocked = {
    getItem(): string | null { throw new Error("Storage blocked"); },
    setItem(): void { throw new Error("Storage blocked"); },
  };
  assert.equal(hasSeenIntroFilm(blocked), false);
  rememberIntroFilm();
  assert.equal(data.get(INTRO_FILM_STORAGE_KEY), "1");
  assert.equal(hasSeenIntroFilm(), true);
  assert.doesNotThrow(() => rememberIntroFilm(blocked));
  assert.equal(hasSeenIntroFilm(blocked), true);
});
