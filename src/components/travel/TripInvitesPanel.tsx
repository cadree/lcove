import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { discovery } from "@/lib/creativeDiscovery";
import { safeWebLink } from "@/lib/tripMoney";
import { useUserBlocks } from "@/hooks/useUserBlocks";

/** Organizer only: find people and invite them. The only way onto a private trip. */
export function TripInvitesPanel({ tripId, memberIds, isPrivate }: { tripId: string; memberIds: string[]; isPrivate: boolean }) {
  const cache = useQueryClient();
  const { blockedIds } = useUserBlocks();
  const [search, setSearch] = useState("");
  const term = search.trim();
  const invites = useQuery({
    queryKey: ["trip-invites", tripId],
    queryFn: () => discovery.tripInvites(tripId),
    retry: false,
  });
  const people = useQuery({
    queryKey: ["trip-invite-search", term],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles_public")
        .select("user_id, display_name, avatar_url")
        .ilike("display_name", `%${term.replace(/[%_]/g, "")}%`)
        .order("display_name")
        .limit(8);
      if (error) throw error;
      return data || [];
    },
    enabled: term.length >= 2,
  });
  const refresh = () => Promise.all(["trip-invites", "trip", "trips"].map((key) => cache.invalidateQueries({ queryKey: [key] })));
  const invite = useMutation({
    mutationFn: (user: string) => discovery.tripInvite(tripId, user),
    onSuccess: async () => {
      await refresh();
      toast.success("Invite sent");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const revoke = useMutation({
    mutationFn: (user: string) => discovery.tripInviteRevoke(tripId, user),
    onSuccess: () => void refresh(),
    onError: (e: Error) => toast.error(e.message),
  });
  if (invites.isError) return null; // Server not migrated yet.
  const sent = invites.data || [];
  const invitedIds = new Set(sent.map((i) => i.user_id));
  const results = (people.data || []).filter(
    (p) => p.user_id && !memberIds.includes(p.user_id) && !blockedIds.includes(p.user_id),
  );
  return (
    <section className="file-panel space-y-3 p-5" aria-label="Invite travelers">
      <div>
        <h3 className="font-medium">Invite travelers</h3>
        <p className="text-xs text-muted-foreground">
          {isPrivate ? "This trip is private. Only people you invite can join." : "Invited people join without asking."}
        </p>
      </div>
      <Input
        type="search"
        aria-label="Search people to invite"
        placeholder="Search by name"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {term.length >= 2 && (
        <ul className="space-y-1">
          {results.map((p) => {
            const photo = safeWebLink(p.avatar_url);
            const already = invitedIds.has(p.user_id!) && sent.find((i) => i.user_id === p.user_id)?.status === "pending";
            return (
              <li key={p.user_id} className="flex items-center gap-3">
                <span className="h-8 w-8 shrink-0 overflow-hidden rounded-full bg-white/10">{photo && <img src={photo} alt="" className="h-full w-full object-cover" />}</span>
                <span className="min-w-0 flex-1 truncate text-sm">{p.display_name || "Creative"}</span>
                <Button size="sm" variant={already ? "outline" : "default"} className="min-h-11 shrink-0 rounded-full px-4" disabled={already || invite.isPending} onClick={() => invite.mutate(p.user_id!)}>
                  {already ? "Invited" : "Invite"}
                </Button>
              </li>
            );
          })}
          {!people.isPending && !results.length && <li className="text-sm text-muted-foreground">No one found.</li>}
        </ul>
      )}
      {sent.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs uppercase tracking-widest text-muted-foreground">Invited</p>
          <ul className="divide-y divide-border/30">
            {sent.map((i) => (
              <li key={i.user_id} className="flex items-center gap-3">
                <span className="min-w-0 flex-1 truncate py-2 text-sm">{i.display_name}</span>
                {i.status === "pending" ? (
                  <Button size="sm" variant="ghost" className="min-h-11 shrink-0" disabled={revoke.isPending} onClick={() => revoke.mutate(i.user_id)}>
                    Cancel invite
                  </Button>
                ) : (
                  <span className="text-xs text-muted-foreground">Passed</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
