import { ListenCardBubble } from "@/components/music/ListenCardBubble";
import { partyCard } from "@/lib/listeningParty";
import { FRIEND, ME, PARTY, T1 } from "./fixtures";

/** Chat bubbles as they appear in a thread: an invite from a friend, and my own. */
export function CardsScreen() {
  const fromFriend = partyCard({ partyId: PARTY, kind: "album", hostId: FRIEND, title: "Night Drive", artist: "Jordan Reyes", artwork: "https://picsum.photos/seed/ether-party-9/600/600", firstTrackId: T1 });
  const mine = partyCard({ partyId: PARTY, kind: "track", hostId: ME, title: "Late Bloom", artist: "Maya Torres", artwork: "https://picsum.photos/seed/ether-party-1/600/600", firstTrackId: T1 });
  const scheduled = partyCard({ partyId: PARTY, kind: "album", hostId: FRIEND, title: "Night Drive", artist: "Jordan Reyes", artwork: "https://picsum.photos/seed/ether-party-9/600/600", firstTrackId: T1, startsAt: new Date(Date.now() + 26 * 3600_000).toISOString() });
  return (
    <div className="min-h-dvh bg-background px-3 py-6">
      <p className="mono-label mb-4 text-center text-[10px] text-muted-foreground">Chat with Jordan Reyes</p>
      <div className="flex flex-col items-start gap-1">
        <ListenCardBubble card={fromFriend} />
        <span className="text-[10px] text-muted-foreground">Jordan · 10:02 PM</span>
      </div>
      {new URLSearchParams(location.search).get("s") === "scheduled" && (
        <div className="mt-6 flex flex-col items-start gap-1">
          <ListenCardBubble card={scheduled} />
          <span className="text-[10px] text-muted-foreground">Jordan · 10:04 PM</span>
        </div>
      )}
      <div className="mt-6 flex flex-col items-end gap-1">
        <ListenCardBubble card={mine} />
        <span className="text-[10px] text-muted-foreground">You · 10:05 PM</span>
      </div>
    </div>
  );
}
