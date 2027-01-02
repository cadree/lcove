import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Search, UserPlus } from "lucide-react";
import PageLayout from "@/components/layout/PageLayout";
import { CommunityMall } from "@/components/explore/CommunityMall";
import { ExploreBrowse } from "@/components/explore/ExploreBrowse";
import { PeopleDiscovery } from "@/components/people/PeopleDiscovery";
import { OpenCallsNearby } from "@/components/openCalls/OpenCallsNearby";
import { QuestCard } from "@/components/novi/QuestCard";
import { NoviProjectDropEntry } from "@/components/novi/NoviProjectDropEntry";
import { ContactsCircleSheet } from "@/components/people/ContactsCircleSheet";
import { VoiceMicButton } from "@/components/ui/VoiceMicButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useNoviQuests } from "@/hooks/useNoviQuests";
import { homeQuestCard } from "@/lib/noviQuests";

const sections = [
  { id: "for-you", label: "For you" },
  { id: "people", label: "People" },
  { id: "browse", label: "Reels & posts" },
  { id: "mall", label: "Mall" },
] as const;
type SectionId = (typeof sections)[number]["id"];

const elsewhere = [
  { label: "Events", to: "/calendar" },
  { label: "Live", to: "/live" },
  { label: "Community", to: "/community" },
  { label: "Collectives", to: "/collectives" },
  { label: "Portfolios", to: "/portfolios" },
  { label: "Travel", to: "/travel" },
];

function isSection(value: string | null): value is SectionId {
  return sections.some((s) => s.id === value);
}

const Explore = () => {
  const [params, setParams] = useSearchParams();
  const section: SectionId = isSection(params.get("section")) ? (params.get("section") as SectionId) : "for-you";
  const [query, setQuery] = useState(params.get("q") || "");
  const { quests } = useNoviQuests();
  const openQuest = homeQuestCard(quests);
  const choose = (id: SectionId) => {
    const next = new URLSearchParams(params);
    if (id === "for-you") next.delete("section");
    else next.set("section", id);
    setParams(next, { replace: true });
    window.scrollTo({ top: 0 });
  };
  const chip = (active: boolean) =>
    `mono-label inline-flex h-11 shrink-0 items-center rounded-full border px-3 text-[11px] ${
      active
        ? "border-[hsl(var(--scan))] text-foreground shadow-[inset_0_0_12px_rgba(121,195,207,0.35)]"
        : "border-border text-muted-foreground"
    }`;

  return (
    <PageLayout>
      <div className="mx-auto max-w-3xl px-4 pb-8 pt-4 sm:px-6 lg:max-w-5xl">
        <header className="pb-3">
          <p className="kicker">In the archive</p>
          <h1 className="ether-title text-[34px]">Explore</h1>
        </header>

        <div className="relative mb-3">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="SEARCH PEOPLE, CITIES, STORES"
            aria-label="Search people, cities, stores"
            className="h-11 rounded-[14px] pl-10 pr-11 font-mono text-[11px] uppercase tracking-[0.14em] max-[360px]:tracking-normal"
          />
          <div className="absolute right-1.5 top-1/2 -translate-y-1/2">
            <VoiceMicButton
              ariaLabel="Speak to search people, cities, or stores"
              onTranscript={(text) => setQuery(text)}
            />
          </div>
        </div>

        <nav aria-label="Explore sections" className="mb-5 flex gap-2 overflow-x-auto scrollbar-hide">
          {sections.map((item) => (
            <button key={item.id} type="button" onClick={() => choose(item.id)} className={chip(section === item.id)} aria-pressed={section === item.id}>
              {item.label}
            </button>
          ))}
          <span className="mx-1 w-px shrink-0 self-stretch bg-border" aria-hidden="true" />
          {elsewhere.map((item) => (
            <Link key={item.to} to={item.to} className={chip(false)}>
              {item.label}
            </Link>
          ))}
        </nav>

        {section === "people" && params.get("welcome") === "1" && !query && (
          <div className="mb-4 space-y-3">
            <NoviProjectDropEntry variant="onboarding" />
            <div className="rounded-2xl border border-primary/25 bg-gradient-to-br from-card via-card to-primary/10 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="mono-label text-[10px] tracking-[0.14em] text-primary">YOUR CIRCLE</p>
                <p className="font-display text-lg text-foreground">See who from your contacts is already on ETHER</p>
                <p className="text-xs text-muted-foreground">Private hash matching — your address book stays on your device.</p>
              </div>
              <ContactsCircleSheet>
                <Button type="button" size="sm" className="h-10 shrink-0 gap-1.5">
                  <UserPlus className="h-4 w-4" />
                  Find your circle
                </Button>
              </ContactsCircleSheet>
            </div>
          </div>
        )}
        {section === "people" && params.get("welcome") !== "1" && !query && (
          <div className="mb-4 flex items-center justify-between gap-2 rounded-2xl border border-border/70 bg-card/60 px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground truncate">Know creatives already here?</p>
              <p className="text-xs text-muted-foreground truncate">Match contacts privately or send your personal invite pass.</p>
            </div>
            <ContactsCircleSheet>
              <Button type="button" size="sm" variant="outline" className="h-9 shrink-0 gap-1.5 text-xs">
                <UserPlus className="h-3.5 w-3.5" />
                Contacts
              </Button>
            </ContactsCircleSheet>
          </div>
        )}
        {(section === "for-you" || section === "people") && (
          <PeopleDiscovery query={query} />
        )}
        {(section === "for-you" || section === "people") && <OpenCallsNearby />}

        {section === "for-you" && openQuest && <div className="mt-6"><QuestCard quest={openQuest} /></div>}

        {section === "for-you" && (
          <div className="mt-8">
            <ExploreBrowse
              query={query}
              heading={
                <div className="mb-2 flex items-end justify-between">
                  <h2 className="ether-title text-[22px]">Reels & posts</h2>
                  <button type="button" onClick={() => choose("browse")} className="mono-label min-h-11 text-[10px] text-muted-foreground">See all</button>
                </div>
              }
            />
          </div>
        )}
        {section === "browse" && <ExploreBrowse query={query} />}

        {(section === "for-you" || section === "mall") && (
          <div className="mt-8">
            <CommunityMall query={query} />
          </div>
        )}
      </div>
    </PageLayout>
  );
};

export default Explore;
