import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { sendChatShare } from "@/lib/sendChatShare";
import { parsePartyView, partyCard, partyPlayerId, type PartyView } from "@/lib/listeningParty";
import type { PartyQueue } from "@/lib/listenRealtime";
import type { PlayerTrack } from "@/lib/musicPlayer";

export function useListeningParty(partyId: string | undefined) {
  return useQuery({
    queryKey: ["listening-party", partyId],
    enabled: !!partyId,
    staleTime: 30_000,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("listening_party_view", { p_party: partyId as string });
      if (error) throw error;
      return parsePartyView(data);
    },
  });
}

/** A short-lived URL for one party song, signed by the server only for the host and invited guests. */
export async function fetchPartyTrackUrl(partyId: string, trackId: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke("party-track-url", { body: { party_id: partyId, track_id: trackId } });
  if (error) throw error;
  const url = (data as { url?: unknown } | null)?.url;
  if (typeof url !== "string" || !url.startsWith("https://")) throw new Error("Song unavailable");
  return url;
}

export function partyPlayerTrack(view: PartyView, trackId: string, src: string): PlayerTrack | null {
  const t = view.tracks.find((x) => x.id === trackId);
  if (!t) return null;
  return { id: partyPlayerId(t.id), title: t.title, artist: t.artist || view.host_name, artwork: t.cover, src, artistUserId: view.host_id };
}

export function partyQueue(view: PartyView): PartyQueue {
  return {
    trackIds: view.tracks.map((t) => partyPlayerId(t.id)),
    resolve: async (playerId) => {
      const trackId = playerId.replace(/^track:/, "");
      const url = await fetchPartyTrackUrl(view.id, trackId);
      return partyPlayerTrack(view, trackId, url);
    },
  };
}

/** Resolve the first song before the tap, so the tap itself can start sound on iOS. */
export function usePartyOpeningTrack(view: PartyView | null | undefined, enabled: boolean) {
  // Guests can only load songs once the doors are open; the page re-enables this then.
  const first = view?.tracks[0]?.id;
  return useQuery({
    queryKey: ["listening-party-open", view?.id, first],
    enabled: enabled && !!view?.open && !!first,
    staleTime: 4 * 60_000,
    refetchInterval: 4 * 60_000,
    retry: false,
    queryFn: async () => {
      const url = await fetchPartyTrackUrl(view!.id, first!);
      return partyPlayerTrack(view!, first!, url);
    },
  });
}

export interface CreatePartyInput {
  hostId: string;
  kind: "track" | "album";
  title: string;
  artist: string;
  artwork: string | null;
  trackIds: string[];
  sectionId?: string | null;
  conversationIds: string[];
  note?: string;
  /** ISO start time; empty for a party that starts now. */
  startsAt?: string | null;
}

/** Create the party (the server checks songs, chats and blocks), then post its card in each chat. */
export function useCreateListeningParty() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreatePartyInput) => {
      const { data: partyId, error } = await supabase.rpc("create_listening_party", {
        p_track_ids: input.trackIds,
        p_conversation_ids: input.conversationIds,
        p_title: input.title,
        p_section_id: input.sectionId ?? null,
        p_starts_at: input.startsAt ?? null,
        p_starts_tz: input.startsAt ? Intl.DateTimeFormat().resolvedOptions().timeZone : null,
      });
      if (error) throw error;
      const id = partyId as string;
      const card = partyCard({ partyId: id, kind: input.kind, hostId: input.hostId, title: input.title, artist: input.artist, artwork: input.artwork, firstTrackId: input.trackIds[0], startsAt: input.startsAt });
      const scheduled = !!input.startsAt;
      const failed: string[] = [];
      for (const conversationId of input.conversationIds) {
        try {
          // A scheduled party sends its own invite (push, in-app, email with the time), so the chat card stays quiet.
          await sendChatShare({ conversationId, senderId: input.hostId, card, note: input.note, notify: !scheduled });
        } catch {
          failed.push(conversationId);
        }
      }
      // The party's own group chat gets the card too, quietly: everyone was just told through their chats.
      const { data: row } = await supabase.from("listening_parties").select("conversation_id").eq("id", id).maybeSingle();
      const partyChat = (row as { conversation_id?: string | null } | null)?.conversation_id ?? null;
      if (partyChat) {
        try {
          await sendChatShare({ conversationId: partyChat, senderId: input.hostId, card, notify: false });
        } catch {
          // The chat still works without the card; the party page links it.
        }
      }
      let invited = true;
      if (scheduled) {
        const { error: inviteError } = await supabase.functions.invoke("notify-listening-party", { body: { mode: "invite", party_id: id } });
        invited = !inviteError;
      }
      return { partyId: id, failed, invited, partyChat };
    },
    onSuccess: (_r, input) => {
      for (const id of input.conversationIds) queryClient.invalidateQueries({ queryKey: ["messages", id] });
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
    },
  });
}

export function useEndListeningParty(partyId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("end_listening_party", { p_party: partyId as string });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["listening-party", partyId] }),
  });
}
