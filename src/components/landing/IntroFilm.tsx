import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation } from "react-router-dom";
import { Play, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { captureSignupAttribution } from "@/lib/signupAttribution";
import {
  initialIntroPhase,
  introFinished,
  introJoinPath,
  nextIntroPhase,
  rememberIntroFilm,
  type IntroEvent,
  type IntroPhase,
} from "@/lib/introFilm";
import "./IntroFilm.css";

const TITLE = "ETHER — The Feeling Behind Creating";
const POSTER = "/films/ether-feeling-poster.jpg";

function splashVisible(): boolean {
  const splash = document.querySelector("#boot-splash, .ether-splash");
  return Boolean(splash && !splash.classList.contains("is-lifting"));
}

export default function IntroFilm({ onClose }: { onClose: () => void }) {
  const location = useLocation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLHeadingElement>(null);
  const [phase, setPhase] = useState<IntroPhase>(() =>
    initialIntroPhase(window.matchMedia("(prefers-reduced-motion: reduce)").matches),
  );
  const phaseRef = useRef(phase);
  const [muted, setMuted] = useState(true);
  const [revealed, setRevealed] = useState(() => !splashVisible());
  const finished = introFinished(phase);

  const transition = (event: IntroEvent) => {
    const next = nextIntroPhase(phaseRef.current, event);
    phaseRef.current = next;
    if (introFinished(next)) {
      rememberIntroFilm();
      const video = videoRef.current;
      if (video) {
        video.pause();
        video.muted = true;
        for (const track of Array.from(video.textTracks)) track.mode = "hidden";
      }
    }
    setPhase(next);
  };

  const transitionRef = useRef(transition);
  transitionRef.current = transition;

  const play = () => {
    const video = videoRef.current;
    if (!video || phaseRef.current !== "playing") return;
    void video.play().catch((error: DOMException) => {
      if (phaseRef.current !== "playing") return;
      if (video.error || error.name === "NotSupportedError") {
        transitionRef.current("error");
      } else if (error.name === "NotAllowedError") {
        transitionRef.current("blocked");
      }
    });
  };
  const playRef = useRef(play);
  playRef.current = play;

  useEffect(() => {
    try {
      captureSignupAttribution(location.search, location.pathname, window.localStorage);
    } catch {
      // Attribution is optional when storage is unavailable.
    }
  }, [location.pathname, location.search]);

  // Start the film once the launch splash lifts, so its opening isn't hidden.
  useEffect(() => {
    if (revealed) return;
    const check = () => {
      if (!splashVisible()) setRevealed(true);
    };
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true });
    for (const splash of Array.from(document.querySelectorAll("#boot-splash, .ether-splash"))) {
      observer.observe(splash, { attributes: true, attributeFilter: ["class"] });
    }
    check();
    const timer = window.setTimeout(() => setRevealed(true), 5000);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [revealed]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = true;
    for (const track of Array.from(video.textTracks)) {
      if (track.kind === "captions") track.mode = "showing";
    }
    if (video.error) transitionRef.current("error");

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMotion = () => {
      if (motion.matches && phaseRef.current === "playing") {
        video.pause();
        transitionRef.current("blocked");
      }
    };
    motion.addEventListener("change", onMotion);
    return () => {
      motion.removeEventListener("change", onMotion);
      video.pause();
    };
  }, []);

  useEffect(() => {
    if (phase === "playing" && revealed) playRef.current();
  }, [phase, revealed]);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const root = document.getElementById("root");
    const wasInert = root?.hasAttribute("inert") ?? false;
    const bodyOverflow = document.body.style.overflow;
    const htmlOverflow = document.documentElement.style.overflow;
    root?.setAttribute("inert", "");
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    dialogRef.current?.focus({ preventScroll: true });
    return () => {
      if (root && !wasInert) root.removeAttribute("inert");
      document.body.style.overflow = bodyOverflow;
      document.documentElement.style.overflow = htmlOverflow;
      if (previousFocus?.isConnected && previousFocus !== document.body) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, []);

  useEffect(() => {
    if (finished) endRef.current?.focus({ preventScroll: true });
  }, [finished]);

  const close = () => {
    rememberIntroFilm();
    videoRef.current?.pause();
    onClose();
  };

  const startManually = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = muted;
    transition("play");
    // Call play during the tap itself for iOS.
    play();
  };

  const toggleSound = () => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !muted;
    video.muted = nextMuted;
    setMuted(nextMuted);
    if (!nextMuted && phaseRef.current === "playing") {
      void video.play().catch((error: DOMException) => {
        if (phaseRef.current !== "playing" || error.name === "AbortError") return;
        video.muted = true;
        setMuted(true);
        playRef.current();
      });
    }
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      if (finished) close();
      else transition("skip");
      return;
    }
    if (event.key !== "Tab") return;
    const items = Array.from(
      dialogRef.current?.querySelectorAll<HTMLElement>("button:not([disabled]), a[href]") ?? [],
    ).filter((item) => item.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !items.includes(active as HTMLElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !items.includes(active as HTMLElement))) {
      event.preventDefault();
      first.focus();
    }
  };

  return createPortal(
    <div
      ref={dialogRef}
      className="intro-film"
      data-testid="intro-film"
      data-phase={phase}
      role="dialog"
      aria-modal="true"
      aria-label={TITLE}
      tabIndex={-1}
      onKeyDown={onKeyDown}
    >
      <div className="intro-film-frame">
        {phase === "failed" ? (
          <img className="intro-film-media" src={POSTER} alt="" />
        ) : (
          <video
            ref={videoRef}
            className="intro-film-media"
            src="/films/ether-feeling.mp4"
            poster={POSTER}
            preload={phase === "ready" ? "metadata" : "auto"}
            autoPlay={phase === "playing" && revealed}
            muted={muted}
            playsInline
            disablePictureInPicture
            aria-label={TITLE}
            onError={() => transitionRef.current("error")}
            onEnded={() => transitionRef.current("ended")}
            onLoadedMetadata={() => {
              const video = videoRef.current;
              if (!video) return;
              for (const track of Array.from(video.textTracks)) {
                if (track.kind === "captions") {
                  track.mode = introFinished(phaseRef.current) ? "hidden" : "showing";
                }
              }
            }}
          >
            <track
              kind="captions"
              src="/films/ether-feeling.en.vtt"
              srcLang="en"
              label="English"
              default
            />
          </video>
        )}

        <div className="intro-film-overlay">
          {!finished && (
            <div className="intro-film-top">
              <button
                type="button"
                className="intro-film-control"
                onClick={toggleSound}
                aria-label={muted ? "Tap for sound" : "Mute"}
                aria-pressed={!muted}
              >
                {muted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
                <span>{muted ? "Tap for sound" : "Mute"}</span>
              </button>
              <button
                type="button"
                className="intro-film-control intro-film-skip"
                onClick={() => transition("skip")}
              >
                Skip
              </button>
            </div>
          )}

          {phase === "playing" && (
            <p className="intro-film-title mono-label" aria-hidden="true">
              {TITLE}
            </p>
          )}

          {phase === "ready" && (
            <div className="intro-film-play-area">
              <button type="button" className="intro-film-play" onClick={startManually}>
                <Play className="h-5 w-5" fill="currentColor" aria-hidden="true" />
                Play film
              </button>
            </div>
          )}

          {(finished || phase === "ready") && (
            <div className="intro-film-actions">
              {finished ? (
                <h2 ref={endRef} tabIndex={-1} className="ether-title text-[1.65rem] leading-tight">
                  {TITLE}
                </h2>
              ) : null}
              {phase === "failed" && (
                <p className="text-sm text-muted-foreground" role="status">
                  The film could not load. You can still join or sign in.
                </p>
              )}
              <Button asChild className="h-12 w-full">
                <Link to={introJoinPath(location.search)} onClick={() => rememberIntroFilm()}>
                  Join Ether
                </Link>
              </Button>
              <Button asChild variant="outline" className="intro-film-signin h-12 w-full border border-solid bg-background text-foreground">
                <Link to="/auth" onClick={() => rememberIntroFilm()}>
                  Sign in
                </Link>
              </Button>
              <a
                href="/"
                className="intro-film-continue"
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  close();
                }}
              >
                Continue to Ether
              </a>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
