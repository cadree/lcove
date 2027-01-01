import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { discovery } from "@/lib/creativeDiscovery";

/** The invitee's answer to an organizer's invite: join the trip and its chat (or open pledge gate for escrow trips), or pass. */
export function TripInviteAnswer({ tripId, onJoined, size }: { tripId: string; onJoined: () => void; size?: "sm" | "default" }) {
  const cache = useQueryClient();
  const answer = useMutation({
    mutationFn: (accept: boolean) => discovery.tripInviteAnswer(tripId, accept),
    onSuccess: async (result, accept) => {
      await Promise.all(["trips", "trip", "trip-pledge-preview", "my-trip-invites", "conversations"].map((key) => cache.invalidateQueries({ queryKey: [key] })));
      if (accept) {
        if (result && "status" in result && result.status === "pledge_required") {
          toast.success("Invite accepted. Save a card and pledge your share to enter the group chat.");
        } else {
          toast.success("You're in. The group chat is open.");
        }
        onJoined();
      } else toast("Invite declined.");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <div className="flex flex-wrap gap-2">
      <Button size={size} className="min-h-11" disabled={answer.isPending} onClick={() => answer.mutate(true)}>
        Accept invite
      </Button>
      <Button size={size} variant="outline" className="min-h-11" disabled={answer.isPending} onClick={() => answer.mutate(false)}>
        Decline
      </Button>
    </div>
  );
}
