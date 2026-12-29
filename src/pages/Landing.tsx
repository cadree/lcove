import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { Play } from "lucide-react";
import { LandingNav } from "@/components/landing/LandingNav";
import { LandingHero } from "@/components/landing/LandingHero";
import { FeaturePreview } from "@/components/landing/FeaturePreview";
import { BenefitsCarousel } from "@/components/landing/BenefitsCarousel";
import { TrustSection } from "@/components/landing/TrustSection";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { HERO_TAGLINE } from "@/content/copy";
import { PageMeta } from "@/components/seo/PageMeta";
import { useAuth } from "@/contexts/AuthContext";
import { hasSeenIntroFilm, introFilmDecision, rememberIntroFilm } from "@/lib/introFilm";

const IntroFilm = lazy(() => import("@/components/landing/IntroFilm"));

/** If the film's code can't load, show the landing page instead of trapping the visitor. */
class IntroFilmBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    rememberIntroFilm();
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

const Landing = () => {
  const location = useLocation();
  const { user, loading } = useAuth();
  const [dismissed, setDismissed] = useState(false);
  const [replay, setReplay] = useState(false);
  const landingRef = useRef<HTMLDivElement>(null);
  const replayRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef<"landing" | "replay" | null>(null);

  const decision = introFilmDecision({
    pathname: location.pathname,
    search: location.search,
    hash: location.hash,
    authLoading: loading,
    signedIn: user != null,
    seen: hasSeenIntroFilm(),
    dismissed,
    replay,
  });

  useEffect(() => {
    if (user) setReplay(false);
  }, [user]);

  useEffect(() => {
    if (decision !== "landing" || !restoreFocus.current) return;
    const target = restoreFocus.current;
    restoreFocus.current = null;
    if (target === "replay") replayRef.current?.focus({ preventScroll: true });
    else {
      window.scrollTo(0, 0);
      landingRef.current?.focus({ preventScroll: true });
    }
  }, [decision]);

  const closeIntro = () => {
    restoreFocus.current = replay ? "replay" : "landing";
    setReplay(false);
    setDismissed(true);
  };

  const landing = (
    <div ref={landingRef} tabIndex={-1} className="min-h-screen bg-background overflow-x-hidden outline-none">
      <PageMeta title="Ether" description={HERO_TAGLINE} />
      <LandingNav />

      <main className="pt-20">
        <LandingHero />
        {!loading && !user && (
          <div className="relative z-10 -mt-6 flex justify-center">
            <button
              ref={replayRef}
              type="button"
              onClick={() => {
                setReplay(true);
                setDismissed(false);
              }}
              className="mono-label inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-[11px] text-[hsl(var(--brand))] underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Watch the film
            </button>
          </div>
        )}
        <FeaturePreview joinSearch={location.search} />
        <BenefitsCarousel />
        <TrustSection />
      </main>

      <LandingFooter />
    </div>
  );

  if (decision === "landing") return landing;

  return (
    <>
      <PageMeta title="Ether" description={HERO_TAGLINE} />
      {decision === "wait" ? (
        <div className="min-h-screen bg-background" role="status" aria-label="Loading" />
      ) : (
        <IntroFilmBoundary key={replay ? "replay" : "first"} fallback={landing}>
          <Suspense
            fallback={
              <div className="fixed inset-0 z-[75] bg-[#08080a]" role="status" aria-label="Loading">
                <img
                  src="/films/ether-feeling-poster.jpg"
                  alt=""
                  className="h-full w-full object-cover md:object-contain"
                />
              </div>
            }
          >
            <IntroFilm onClose={closeIntro} />
          </Suspense>
        </IntroFilmBoundary>
      )}
    </>
  );
};

export default Landing;
