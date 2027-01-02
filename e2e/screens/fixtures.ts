import { encodeListenCard } from "@/lib/listenTogether";
import { partyCard } from "@/lib/listeningParty";
export const ME = "00000000-0000-4000-8000-0000000000aa"; // shot session user (Maya Torres)
export const FRIEND = "00000000-0000-4000-8000-0000000000b1";
export const PARTY = "0d0d0d0d-0000-4000-8000-0000000000d1";
const cover = (n: number) => `https://picsum.photos/seed/ether-party-${n}/600/600`;
export const T1 = "0e000000-0000-4000-8000-0000000000e1";
export const T2 = "0e000000-0000-4000-8000-0000000000e2";
export const T3 = "0e000000-0000-4000-8000-0000000000e3";
export const SECTION = "0f000000-0000-4000-8000-0000000000f1";

const track = (id: string, title: string, n: number, extra: Record<string, unknown> = {}) => ({
  id, artist_user_id: ME, title, description: null, cover_image_url: cover(n), audio_file_path: `${ME}/${n}.mp3`, audio_file_url: null,
  preview_clip_url: null, preview_start_seconds: 0, preview_duration_seconds: 30, duration_seconds: 200 + n * 7, genre: null,
  price_cents: 500, access_type: "purchase", is_published: true, allow_downloads: false, created_at: `2026-11-2${n}T12:00:00Z`, updated_at: `2026-11-2${n}T12:00:00Z`,
  artist_name: null, ...extra,
});

export function tables(scenario: string): Record<string, unknown[]> {
  return {
    profiles: [{ user_id: ME, display_name: "Maya Torres", avatar_url: null, username: "maya", access_status: "active", onboarding_completed: true }],
    profiles_public: [
      { user_id: ME, display_name: "Maya Torres", avatar_url: null },
      { user_id: FRIEND, display_name: "Jordan Reyes", avatar_url: null },
      { user_id: "x3", display_name: "Kofi Mensah", avatar_url: null },
    ],
    messages: scenario.includes("chat") ? partyChat() : [],
    music_profiles: [{ user_id: ME, display_name: "Maya Torres", genres: ["R&B", "Soul"], albums: [], top_tracks: [], profile_url: null, spotify_url: null }],
    exclusive_tracks: [track(T1, "Late Bloom", 1), track(T2, "Glass House", 2), track(T3, "Northside", 3)],
    exclusive_access_rules: [],
    exclusive_track_purchases: [],
    artist_subscriptions: [],
    music_sections: scenario.includes("album") ? [{ id: SECTION, user_id: ME, title: "Night Drive", cover_url: cover(9), position: 0, created_at: "2026-11-20T00:00:00Z" }] : [],
    music_section_items: scenario.includes("album")
      ? [T1, T2, T3].map((t, i) => ({ id: `0f000000-0000-4000-8000-00000000010${i}`, section_id: SECTION, item_key: `track:${t}`, exclusive_track_id: t, position: i }))
      : [],
    music_page_prefs: [],
  };
}

export const PARTY_CHAT = "0c0c0c0c-0000-4000-8000-0000000000c1";
const PARTY_CARD = encodeListenCard(partyCard({ partyId: PARTY, kind: "album", hostId: FRIEND, title: "Night Drive", artist: "Jordan Reyes", artwork: null, firstTrackId: T1 }));
function partyChat() {
  const at = (m: number) => new Date(Date.now() - m * 60000).toISOString();
  const msg = (n: number, sender: string, content: string, m: number) => ({
    id: `0c000000-0000-4000-8000-00000000010${n}`, conversation_id: PARTY_CHAT, sender_id: sender, content, media_url: null, media_type: null, media_urls: null,
    reply_to_id: null, created_at: at(m), updated_at: at(m), deleted_at: null, read_by: [],
  });
  return [
    msg(1, FRIEND, PARTY_CARD, 14),
    msg(2, FRIEND, "Doors are open, grab a seat", 12),
    msg(3, "x3", "Here. Volume up for the second one", 9),
    msg(4, ME, "Glass House is the one for me", 5),
    msg(5, FRIEND, "Wait for the bridge on Northside", 2),
  ];
}

export const conversations = [
  { id: "c1", type: "direct", name: null, avatar_url: null, created_by: ME, created_at: "2026-11-27T00:00:00Z", updated_at: "2026-11-28T15:00:00Z", participants: [{ user_id: ME, joined_at: "", last_read_at: null, is_muted: false }, { user_id: FRIEND, joined_at: "", last_read_at: null, is_muted: false, profile: { display_name: "Jordan Reyes", avatar_url: null } }], unread_count: 0 },
  { id: "c2", type: "group", name: "Studio crew", avatar_url: null, created_by: ME, created_at: "2026-11-27T00:00:00Z", updated_at: "2026-11-28T14:00:00Z", participants: [], unread_count: 0 },
  { id: "c3", type: "direct", name: null, avatar_url: null, created_by: ME, created_at: "2026-11-27T00:00:00Z", updated_at: "2026-11-28T13:00:00Z", participants: [{ user_id: ME, joined_at: "", last_read_at: null, is_muted: false }, { user_id: "x3", joined_at: "", last_read_at: null, is_muted: false, profile: { display_name: "Kofi Mensah", avatar_url: null } }], unread_count: 0 },
];

export function partyView(scenario: string) {
  const host = scenario.includes("guest") ? FRIEND : ME;
  return {
    id: PARTY, kind: "album", title: "Night Drive", host_id: host, host_name: host === ME ? "Maya Torres" : "Jordan Reyes", host_avatar: null,
    open: !scenario.includes("ended"), ended_at: scenario.includes("ended") ? "2026-11-28T23:00:00Z" : null,
    expires_at: "2026-11-29T10:00:00Z", created_at: "2026-11-28T22:00:00Z",
    starts_at: scenario.includes("early") ? new Date(Date.now() + (2 * 3600 + 12 * 60) * 1000).toISOString() : scenario.includes("doors") ? new Date(Date.now() + (9 * 60 + 30) * 1000).toISOString() : null,
    conversation_id: scenario.includes("chat") ? PARTY_CHAT : null,
    starts_tz: scenario.includes("early") || scenario.includes("doors") ? "America/New_York" : null,
    tracks: [
      { id: T1, title: "Late Bloom", artist: "Maya Torres", cover: cover(1), duration: 207 },
      { id: T2, title: "Glass House", artist: "Maya Torres feat. Kofi", cover: cover(2), duration: 214 },
      { id: T3, title: "Northside", artist: "Maya Torres", cover: cover(3), duration: 221 },
    ],
    guests: [
      { user_id: host === ME ? FRIEND : ME, name: host === ME ? "Jordan Reyes" : "Maya Torres", avatar: null },
      { user_id: "x3", name: "Kofi Mensah", avatar: null },
      { user_id: "x4", name: "Ari Bell", avatar: null },
    ],
  };
}
