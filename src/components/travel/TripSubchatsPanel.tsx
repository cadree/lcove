import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTripSubchats } from "@/hooks/useTripSubchats";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { discovery, type TripSubchat } from "@/lib/creativeDiscovery";
import { subchatAddCandidates } from "@/lib/tripChatActions";
import { useAuth } from "@/contexts/AuthContext";

/** Sub chats inside a trip ("Chef", "Drivers"). The organizer sees every one; others see theirs. */
export function TripSubchatsPanel({
  tripId,
  organizer,
  closed,
  travelers,
}: {
  tripId: string;
  organizer: boolean;
  closed: boolean;
  travelers: { user_id: string; display_name: string; role?: string | null }[];
}) {
  const navigate = useNavigate();
  const subchats = useTripSubchats(tripId);
  const [open, setOpen] = useState(false);
  if (subchats.isError) return null; // Server not migrated yet.
  const list = subchats.data || [];
  return (
    <section className="file-panel space-y-3 p-5" aria-label="Sub chats">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-medium">Sub chats</h3>
          <p className="text-xs text-muted-foreground">
            {organizer ? "Smaller groups inside the trip. As organizer you can read all of them." : "Smaller groups inside the trip, like Chef or Drivers."}
          </p>
        </div>
        {!closed && travelers.length > 1 && (
          <Button size="sm" variant="outline" className="min-h-11 shrink-0 rounded-full px-4" onClick={() => setOpen(true)}>
            New sub chat
          </Button>
        )}
      </div>
      {list.length === 0 ? (
        <p className="text-sm text-muted-foreground">None yet. Open one to organize a crew and its tasks.</p>
      ) : (
        <ul className="divide-y divide-border/30">
          {list.map((s) => (
            <SubchatRow key={s.id} subchat={s} onOpen={() => navigate(`/messages?chat=${s.id}`)} />
          ))}
        </ul>
      )}
      <NewTripSubchatDialog open={open} onOpenChange={setOpen} tripId={tripId} travelers={travelers} onCreated={(id) => navigate(`/messages?chat=${id}`)} />
    </section>
  );
}

function SubchatRow({ subchat, onOpen }: { subchat: TripSubchat; onOpen: () => void }) {
  const names = subchat.members.map((m) => (m.role ? `${m.display_name} (${m.role})` : m.display_name)).join(", ");
  const total = subchat.open_tasks + subchat.done_tasks;
  return (
    <li className="flex items-center gap-3 py-2">
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{subchat.name}</span>
        <span className="block text-xs text-muted-foreground">{names}</span>
        <span className="block text-xs text-muted-foreground">
          {total ? `${subchat.done_tasks} of ${total} tasks done` : "No tasks yet"}
          {!subchat.is_member ? " · Read only" : ""}
        </span>
      </span>
      <Button size="sm" variant="ghost" className="min-h-11 shrink-0 rounded-full px-4" onClick={onOpen}>
        Open
      </Button>
    </li>
  );
}

/** Name it and pick travelers. Opened from the trip page or the trip's chat. */
export function NewTripSubchatDialog({
  open,
  onOpenChange,
  tripId,
  travelers,
  onCreated,
  onInviteClick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tripId: string;
  travelers: { user_id: string; display_name: string; role?: string | null }[];
  onCreated?: (id: string) => void;
  onInviteClick?: () => void;
}) {
  const { user } = useAuth();
  const cache = useQueryClient();
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const create = useMutation({
    mutationFn: () => discovery.tripSubchatCreate(tripId, name.trim(), picked),
    onSuccess: async (id) => {
      await Promise.all(["trip-subchats", "conversations", "project-subgroups"].map((key) => cache.invalidateQueries({ queryKey: [key] })));
      toast.success("Sub chat created");
      setName("");
      setPicked([]);
      onOpenChange(false);
      onCreated?.(id);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const others = travelers.filter((t) => t.user_id !== user?.id);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display">New sub chat</DialogTitle>
          <DialogDescription>Pick travelers for this crew. The organizer can read it too.</DialogDescription>
        </DialogHeader>
        {others.length === 0 ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Invite at least one other traveler to this trip before opening a sub chat.
            </p>
            {onInviteClick && (
              <Button
                type="button"
                className="min-h-11 w-full rounded-[14px]"
                onClick={() => {
                  onOpenChange(false);
                  onInviteClick();
                }}
              >
                Invite travelers
              </Button>
            )}
          </div>
        ) : (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim() || !picked.length) {
                toast.error("Name the sub chat and pick at least one traveler");
                return;
              }
              create.mutate();
            }}
          >
            <div>
              <Label htmlFor="trip-subchat-name">Name</Label>
              <Input id="trip-subchat-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Chef, Drivers, Glam" />
            </div>
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {others.map((t) => (
                <label key={t.user_id} className="file-panel flex min-h-11 cursor-pointer items-center gap-3 p-3">
                  <Checkbox
                    checked={picked.includes(t.user_id)}
                    onCheckedChange={() => setPicked((cur) => (cur.includes(t.user_id) ? cur.filter((id) => id !== t.user_id) : [...cur, t.user_id]))}
                  />
                  <span className="text-sm text-foreground">
                    {t.display_name}
                    {t.role ? <span className="mono-label ml-2 text-[9px] text-muted-foreground">{t.role}</span> : null}
                  </span>
                </label>
              ))}
            </div>
            <Button type="submit" className="min-h-11 w-full rounded-[14px]" disabled={create.isPending}>
              {create.isPending ? "Creating..." : "Create sub chat"}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Add trip travelers who are not yet in this sub chat. Opened from inside a trip sub chat. */
export function AddSubchatMembersDialog({
  open,
  onOpenChange,
  subchatId,
  subchatName,
  tripTravelers,
  currentMemberIds,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subchatId: string;
  subchatName?: string | null;
  tripTravelers: { user_id: string; display_name: string; role?: string | null }[];
  currentMemberIds: string[];
}) {
  const cache = useQueryClient();
  const [picked, setPicked] = useState<string[]>([]);
  const candidates = subchatAddCandidates(tripTravelers, currentMemberIds);
  const add = useMutation({
    mutationFn: () => discovery.tripSubchatAdd(subchatId, picked),
    onSuccess: async () => {
      await Promise.all(["trip-subchats", "conversations"].map((key) => cache.invalidateQueries({ queryKey: [key] })));
      toast.success("Added to sub chat");
      setPicked([]);
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setPicked([]);
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display">Add to {subchatName || "sub chat"}</DialogTitle>
          <DialogDescription>Pick travelers from this trip to add to this crew.</DialogDescription>
        </DialogHeader>
        {candidates.length === 0 ? (
          <p className="text-sm text-muted-foreground">Everyone on this trip is already in this sub chat.</p>
        ) : (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!picked.length) {
                toast.error("Pick at least one traveler");
                return;
              }
              add.mutate();
            }}
          >
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {candidates.map((t) => (
                <label key={t.user_id} className="file-panel flex min-h-11 cursor-pointer items-center gap-3 p-3">
                  <Checkbox
                    checked={picked.includes(t.user_id)}
                    onCheckedChange={() => setPicked((cur) => (cur.includes(t.user_id) ? cur.filter((id) => id !== t.user_id) : [...cur, t.user_id]))}
                  />
                  <span className="text-sm text-foreground">
                    {t.display_name}
                    {t.role ? <span className="mono-label ml-2 text-[9px] text-muted-foreground">{t.role}</span> : null}
                  </span>
                </label>
              ))}
            </div>
            <Button type="submit" className="min-h-11 w-full rounded-[14px]" disabled={add.isPending}>
              {add.isPending ? "Adding..." : "Add to sub chat"}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
