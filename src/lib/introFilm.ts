export const INTRO_FILM_STORAGE_KEY = "ether:intro-film-seen";

type IntroStorage = Pick<Storage, "getItem" | "setItem">;

let seenInMemory = false;

function deviceStorage(): IntroStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function hasSeenIntroFilm(storage?: IntroStorage): boolean {
  try {
    const saved = (storage ?? deviceStorage())?.getItem(INTRO_FILM_STORAGE_KEY) === "1";
    return saved || (!storage && seenInMemory);
  } catch {
    return seenInMemory;
  }
}

export function rememberIntroFilm(storage?: IntroStorage): void {
  seenInMemory = true;
  try {
    (storage ?? deviceStorage())?.setItem(INTRO_FILM_STORAGE_KEY, "1");
  } catch {
    // Private browsing may block storage. The in-memory flag still applies for this visit.
  }
}

export type IntroDecision = "wait" | "intro" | "landing";

export function introFilmDecision(input: {
  pathname: string;
  search?: string;
  hash?: string;
  authLoading: boolean;
  signedIn: boolean;
  seen: boolean;
  dismissed?: boolean;
  replay?: boolean;
}): IntroDecision {
  if (input.signedIn || input.pathname !== "/") return "landing";
  if (input.replay) return input.authLoading ? "wait" : "intro";
  if (input.dismissed) return "landing";

  const query = new URLSearchParams(input.search ?? "");
  const hash = new URLSearchParams((input.hash ?? "").replace(/^#/, ""));
  const callback = ["access_token", "refresh_token", "code", "token_hash", "error", "error_description"];
  if (callback.some((key) => query.has(key) || hash.has(key))) return "landing";
  // An anchor on the landing page opens that part of the page directly.
  if (input.hash && input.hash !== "#") return "landing";

  if (input.seen) return "landing";
  if (input.authLoading) return "wait";
  return "intro";
}

export type IntroPhase = "playing" | "ready" | "logo" | "ended" | "failed";
export type IntroEvent = "play" | "skip" | "ended" | "error" | "blocked" | "logoFinished";

export const INTRO_LOGO_MS = 1300;
export const INTRO_LOGO_REDUCED_MS = 1000;

export function initialIntroPhase(reducedMotion: boolean): IntroPhase {
  return reducedMotion ? "ready" : "playing";
}

export function nextIntroPhase(phase: IntroPhase, event: IntroEvent): IntroPhase {
  if (phase === "ended" || phase === "failed") return phase;
  if (phase === "logo") {
    return event === "logoFinished" || event === "skip" ? "ended" : phase;
  }
  switch (event) {
    case "play":
      return "playing";
    case "ended":
      return "logo";
    case "skip":
      return "ended";
    case "error":
      return "failed";
    case "blocked":
      return "ready";
    case "logoFinished":
      return phase;
  }
}

export function introFinished(phase: IntroPhase): boolean {
  return phase === "ended" || phase === "failed";
}

/** Normal visits use the standard sign-up URL; keep an invitation if the visitor arrived with one. */
export function introJoinPath(search = ""): string {
  const incoming = new URLSearchParams(search);
  const next = new URLSearchParams({ tab: "join" });
  for (const key of ["ref", "invite"]) {
    const value = incoming.get(key)?.trim();
    if (value) next.set(key, value);
  }
  return `/auth?${next.toString()}`;
}
