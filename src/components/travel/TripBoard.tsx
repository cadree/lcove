import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ImagePlus, MapPin, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { jpegStorageName } from "@/lib/heicImage";
import { safeWebLink } from "@/lib/tripMoney";
import { tripRange } from "@/lib/tripDates";
import { pushTripTaskDone } from "@/lib/tripTaskPush";
import { callRpc } from "@/lib/rpc";
import { checklist, claimActions, claimState, clock, itineraryDays, tasksFor, tripDays, type BoardItem, type BoardKind } from "@/lib/tripBoard";
import type { TripSubchat } from "@/lib/creativeDiscovery";

type Tab = "plan" | "tasks" | "shopping" | "packing" | "photos";
const TABS: [Tab, string][] = [["plan", "Itinerary"], ["tasks", "Tasks"], ["shopping", "Supplies"], ["packing", "Packing"], ["photos", "Inspiration"]];

/** The trip's shared plan: itinerary, tasks, supplies, packing and inspiration. Travelers only. */
export function TripBoard({
  trip,
  organizer,
  closed,
  people = {},
  subchats = [],
}: {
  trip: { id: string; starts_on: string; ends_on: string };
  organizer: boolean;
  closed: boolean;
  /** user id to display name, for "Bo has it". */
  people?: Record<string, string>;
  /** Sub chats I can see, so a task can belong to one. */
  subchats?: TripSubchat[];
}) {
  const { user } = useAuth();
  const cache = useQueryClient();
  const [tab, setTab] = useState<Tab>("plan");
  const [editing, setEditing] = useState<string | null>(null);
  const key = ["trip-board", trip.id];
  const board = useQuery({
    queryKey: key,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.from("creative_trip_board").select("*").eq("trip_id", trip.id).order("created_at");
      if (error) throw error;
      return data as BoardItem[];
    },
  });
  const refresh = () => cache.invalidateQueries({ queryKey: key });
  const add = useMutation({
    mutationFn: async (row: { kind: BoardKind; title: string; detail?: string; day?: string | null; at_time?: string | null; image_url?: string | null; subchat_id?: string | null }) => {
      const { error } = await supabase.from("creative_trip_board").insert({ trip_id: trip.id, ...row });
      if (error) throw error;
    },
    onSuccess: () => void refresh(),
    onError: (e: Error) => toast.error(e.message),
  });
  const toggle = useMutation({
    mutationFn: async (item: BoardItem) => {
      const { error } = await supabase.from("creative_trip_board").update({ done: !item.done }).eq("id", item.id);
      if (error) throw error;
    },
    onMutate: async (item) => {
      cache.setQueryData<BoardItem[]>(key, (rows) => rows?.map((r) => (r.id === item.id ? { ...r, done: !r.done } : r)));
    },
    onSettled: () => void refresh(),
    onError: (e: Error) => toast.error(e.message),
  });
  // Claim, drop, finish or reopen a task or supply, and edit an itinerary stop.
  const update = useMutation({
    mutationFn: async ({ item, patch }: { item: BoardItem; patch: Partial<Pick<BoardItem, "claimed_by" | "done" | "title" | "detail" | "day" | "at_time">> }) => {
      const { error } = await supabase.from("creative_trip_board").update(patch as never).eq("id", item.id);
      if (error) throw error;
    },
    onMutate: async ({ item, patch }) => {
      cache.setQueryData<BoardItem[]>(key, (rows) => rows?.map((r) => (r.id === item.id ? { ...r, ...patch } : r)));
    },
    onSuccess: (_, { item, patch }) => {
      setEditing(null);
      if (patch.done) void cache.invalidateQueries({ queryKey: ["messages"] });
      if (patch.done === true && (item.kind === "task" || item.kind === "shopping")) {
        void pushTripTaskDone(item.id, (name, options) => supabase.functions.invoke(name, options), (fn, args) => callRpc<unknown>(fn, args));
      }
    },
    onSettled: () => void refresh(),
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("creative_trip_board").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => void refresh(),
    onError: (e: Error) => toast.error(e.message),
  });
  const [uploading, setUploading] = useState(false);
  const uploadPhoto = async (file: File) => {
    if (!user) return;
    setUploading(true);
    try {
      const ext = file.name.split(".").pop() || "jpg";
      const path = jpegStorageName(`${user.id}/trip-board/${trip.id}/${crypto.randomUUID()}.${ext}`, file.type);
      const { error } = await supabase.storage.from("media").upload(path, file);
      if (error) throw error;
      const url = supabase.storage.from("media").getPublicUrl(path).data.publicUrl;
      await add.mutateAsync({ kind: "photo", title: file.name.replace(/\.[^.]+$/, "").slice(0, 140) || "Inspiration", image_url: url });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not add that photo");
    } finally {
      setUploading(false);
    }
  };

  if (board.isError) return null; // Board not available yet (before its migration): the rest of the trip still works.
  const items = board.data || [];
  const mine = (item: BoardItem) => organizer || item.created_by === user?.id;
  const removeButton = (item: BoardItem) =>
    !closed && mine(item) ? (
      <button type="button" aria-label={`Remove ${item.title}`} className="min-h-11 min-w-11 shrink-0 text-muted-foreground hover:text-foreground" onClick={() => remove.mutate(item.id)}>
        <Trash2 size={16} className="mx-auto" />
      </button>
    ) : null;

  return (
    <section className="file-panel space-y-4 p-5" aria-label="Trip board">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-medium">Trip board</h3>
        <p className="text-xs text-muted-foreground">Only travelers on this trip see it.</p>
      </div>
      <div role="tablist" className="flex gap-1 overflow-x-auto">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`min-h-11 shrink-0 rounded-full px-4 text-sm ${tab === id ? "bg-[#faf4ed] text-[#1d1a22]" : "bg-white/5"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "plan" && (
        <div className="space-y-4">
          {itineraryDays(items).map(({ day, stops }) => (
            <div key={day || "undated"}>
              <p className="mb-1 text-xs uppercase tracking-widest text-muted-foreground">{day ? tripRange(day, day) : "Anytime"}</p>
              <ul className="divide-y divide-border/30">
                {stops.map((s) =>
                  editing === s.id ? (
                    <li key={s.id} className="py-2">
                      <StopForm
                        days={tripDays(trip.starts_on, trip.ends_on)}
                        initial={s}
                        busy={update.isPending}
                        submitLabel="Save stop"
                        onCancel={() => setEditing(null)}
                        onSubmit={(row) => update.mutate({ item: s, patch: row })}
                      />
                    </li>
                  ) : (
                    <li key={s.id} className="flex items-start gap-3 py-2">
                      <span className="w-16 shrink-0 pt-3 text-xs text-muted-foreground">{clock(s.at_time)}</span>
                      <span className="min-w-0 flex-1 pt-2.5">
                        <span className="block">{s.title}</span>
                        {s.detail && <span className="flex items-center gap-1 text-xs text-muted-foreground"><MapPin size={12} /> {s.detail}</span>}
                      </span>
                      {!closed && (
                        <button type="button" aria-label={`Edit ${s.title}`} className="min-h-11 min-w-11 shrink-0 text-muted-foreground hover:text-foreground" onClick={() => setEditing(s.id)}>
                          <Pencil size={16} className="mx-auto" />
                        </button>
                      )}
                      {removeButton(s)}
                    </li>
                  ),
                )}
              </ul>
            </div>
          ))}
          {!items.some((i) => i.kind === "stop") && <p className="text-sm text-muted-foreground">No stops yet. Add the first shoot, meal or meetup.</p>}
          {!closed && (
            <StopForm
              days={tripDays(trip.starts_on, trip.ends_on)}
              busy={add.isPending}
              submitLabel="Add to itinerary"
              resetOnSubmit
              onSubmit={(row) => add.mutate({ kind: "stop", ...row })}
            />
          )}
        </div>
      )}

      {tab === "photos" && (
        <div className="space-y-3">
          <ul className="grid grid-cols-3 gap-2">
            {items.filter((i) => i.kind === "photo").map((p) => {
              const src = safeWebLink(p.image_url);
              return (
                <li key={p.id} className="group relative aspect-square overflow-hidden rounded-xl bg-white/5">
                  {src && <img src={src} alt={p.title} loading="lazy" className="h-full w-full object-cover" />}
                  {!closed && mine(p) && (
                    <button type="button" aria-label={`Remove ${p.title}`} onClick={() => remove.mutate(p.id)} className="absolute right-1 top-1 rounded-full bg-black/60 p-1.5">
                      <Trash2 size={14} />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {!items.some((i) => i.kind === "photo") && <p className="text-sm text-muted-foreground">Pin looks, locations and references for the shoot.</p>}
          {!closed && (
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-white/10 px-4 text-sm">
              <ImagePlus size={16} /> {uploading ? "Adding…" : "Add inspiration photo"}
              <input type="file" accept="image/*" className="sr-only" disabled={uploading} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void uploadPhoto(f); }} />
            </label>
          )}
        </div>
      )}

      {(tab === "tasks" || tab === "shopping") && (
        <ClaimList
          items={tab === "tasks" ? tasksFor(items) : checklist(items, "shopping")}
          kind={tab === "tasks" ? "task" : "shopping"}
          me={user?.id}
          organizer={organizer}
          closed={closed}
          people={people}
          subchats={subchats}
          busy={add.isPending || update.isPending}
          onAdd={(title, subchat) => add.mutate({ kind: tab === "tasks" ? "task" : "shopping", title, subchat_id: subchat })}
          onUpdate={(item, patch) => update.mutate({ item, patch })}
          removeButton={removeButton}
        />
      )}

      {tab === "packing" && (
        <div className="space-y-3">
          <ul className="divide-y divide-border/30">
            {checklist(items, "packing").map((i) => (
              <li key={i.id} className="flex items-center gap-3">
                <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3">
                  <input type="checkbox" checked={i.done} disabled={closed} onChange={() => toggle.mutate(i)} className="h-5 w-5 accent-[#ff9fc8]" />
                  <span className={i.done ? "text-muted-foreground line-through" : ""}>{i.title}</span>
                </label>
                {removeButton(i)}
              </li>
            ))}
          </ul>
          {!checklist(items, "packing").length && <p className="text-sm text-muted-foreground">Gear, chargers, permits…</p>}
          {!closed && (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const title = String(new FormData(form).get("item") || "").trim();
                if (title) add.mutate({ kind: "packing", title }, { onSuccess: () => form.reset() });
              }}
            >
              <Input name="item" aria-label="Add to packing list" placeholder="Add something to pack" maxLength={140} />
              <Button type="submit" disabled={add.isPending}>Add</Button>
            </form>
          )}
        </div>
      )}
    </section>
  );
}

type StopRow = { title: string; detail: string; day: string | null; at_time: string | null };

/** Add or edit an itinerary stop: what, day, time, where. */
function StopForm({
  days,
  initial,
  busy,
  submitLabel,
  resetOnSubmit,
  onSubmit,
  onCancel,
}: {
  days: string[];
  initial?: Partial<StopRow>;
  busy: boolean;
  submitLabel: string;
  resetOnSubmit?: boolean;
  onSubmit: (row: StopRow) => void;
  onCancel?: () => void;
}) {
  return (
    <form
      className="grid grid-cols-2 gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = new FormData(form);
        const title = String(data.get("title") || "").trim();
        if (!title) return;
        onSubmit({ title, detail: String(data.get("place") || "").trim(), day: String(data.get("day") || "") || null, at_time: String(data.get("time") || "") || null });
        if (resetOnSubmit) form.reset();
      }}
    >
      <Input name="title" aria-label="What" placeholder="What (e.g. Rooftop shoot)" maxLength={140} className="col-span-2" required defaultValue={initial?.title} />
      <select name="day" aria-label="Day" className="min-h-11 rounded-md border border-border bg-background px-3 text-sm" defaultValue={initial?.day ?? ""}>
        <option value="">Any day</option>
        {days.map((d) => (
          <option key={d} value={d}>{tripRange(d, d)}</option>
        ))}
      </select>
      <Input name="time" type="time" aria-label="Time" defaultValue={initial?.at_time?.slice(0, 5) ?? ""} />
      <Input name="place" aria-label="Where" placeholder="Where (optional)" maxLength={500} className="col-span-2" defaultValue={initial?.detail} />
      {onCancel && (
        <Button type="button" variant="outline" className="min-h-11" onClick={onCancel}>Cancel</Button>
      )}
      <Button type="submit" className={onCancel ? "min-h-11" : "col-span-2 min-h-11"} disabled={busy}>{submitLabel}</Button>
    </form>
  );
}

/** Tasks and supplies: anyone adds, people claim what they will handle, and finishing posts to the trip chat. */
export function ClaimList({
  items,
  kind,
  me,
  organizer,
  closed,
  people,
  subchats,
  busy,
  fixedSubchat,
  onAdd,
  onUpdate,
  removeButton,
}: {
  items: BoardItem[];
  kind: "task" | "shopping";
  me: string | undefined;
  organizer: boolean;
  closed: boolean;
  people: Record<string, string>;
  subchats: TripSubchat[];
  busy: boolean;
  /** Inside a sub chat: new tasks belong to it and the picker is hidden. */
  fixedSubchat?: string;
  onAdd: (title: string, subchat: string | null) => void;
  onUpdate: (item: BoardItem, patch: Partial<Pick<BoardItem, "claimed_by" | "done">>) => void;
  removeButton?: (item: BoardItem) => JSX.Element | null;
}) {
  const [subchat, setSubchat] = useState("");
  const name = (id: string | null | undefined) => (id && id === me ? "You" : (id && people[id]) || "Someone");
  const subName = (id: string | null | undefined) => subchats.find((s) => s.id === id)?.name;
  const mySubchats = subchats.filter((s) => s.is_member);
  const claimLabel = kind === "task" ? "I'll do it" : "I'll bring it";
  return (
    <div className="space-y-3">
      <ul className="divide-y divide-border/30">
        {items.map((i) => {
          const state = claimState(i, me);
          const can = claimActions(state, organizer);
          const status =
            state === "done" ? `Done by ${name(i.completed_by)}` : state === "open" ? "Open" : state === "mine" ? "You have it" : `${name(i.claimed_by)} has it`;
          const group = !fixedSubchat ? subName(i.subchat_id) : undefined;
          return (
            <li key={i.id} className="flex items-center gap-3 py-1">
              <input
                type="checkbox"
                aria-label={i.done ? `Reopen ${i.title}` : `Mark ${i.title} done`}
                checked={i.done}
                disabled={closed || !(i.done ? can.reopen : can.finish)}
                onChange={() => onUpdate(i, { done: !i.done })}
                className="h-5 w-5 shrink-0 accent-[#ff9fc8]"
              />
              <div className="min-w-0 flex-1 py-2">
                <span className={`block break-words ${i.done ? "text-muted-foreground line-through" : ""}`}>{i.title}</span>
                <span className="block text-xs text-muted-foreground">
                  {status}
                  {group ? ` · ${group}` : ""}
                </span>
                {!closed && (can.claim || can.drop) && (
                  <div className="mt-1 flex flex-wrap gap-2">
              {!closed && can.claim && (
                <Button type="button" size="sm" variant="outline" className="min-h-11 shrink-0 rounded-full px-3" disabled={busy} onClick={() => onUpdate(i, { claimed_by: me ?? null })}>
                  {claimLabel}
                </Button>
              )}
              {!closed && can.drop && (
                <Button type="button" size="sm" variant="ghost" className="min-h-11 shrink-0 rounded-full px-3" disabled={busy} onClick={() => onUpdate(i, { claimed_by: null })}>
                  {state === "mine" ? "Drop" : "Clear"}
                </Button>
              )}
                  </div>
                )}
              </div>
              {removeButton?.(i)}
            </li>
          );
        })}
      </ul>
      {!items.length && (
        <p className="text-sm text-muted-foreground">
          {kind === "task" ? "Cooking, driving, scouting, setting up. Add what needs doing and who has it." : "Snacks, props, film. Say what you'll bring."}
        </p>
      )}
      {!closed && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const title = String(new FormData(form).get("item") || "").trim();
            if (!title) return;
            onAdd(title, fixedSubchat ?? (subchat || null));
            form.reset();
          }}
        >
          <div className="flex gap-2">
            <Input name="item" aria-label={kind === "task" ? "Add a task" : "Add a supply"} placeholder={kind === "task" ? "Add a task" : "Add something to bring"} maxLength={140} />
            <Button type="submit" className="min-h-11" disabled={busy}>Add</Button>
          </div>
          {kind === "task" && !fixedSubchat && mySubchats.length > 0 && (
            <select
              aria-label="Sub chat"
              value={subchat}
              onChange={(e) => setSubchat(e.target.value)}
              className="min-h-11 w-full rounded-md border border-border bg-background px-3 text-sm"
            >
              <option value="">Whole trip</option>
              {mySubchats.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          )}
        </form>
      )}
      <p className="text-xs text-muted-foreground">{kind === "task" ? "Finishing a task posts a line in the trip chat." : "Checking one off posts a line in the trip chat."}</p>
    </div>
  );
}
