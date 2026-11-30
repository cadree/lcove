import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronUp } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { ClaimList } from "@/components/travel/TripBoard";
import { tasksFor, type BoardItem } from "@/lib/tripBoard";
import { pushTripTaskDone } from "@/lib/tripTaskPush";
import { callRpc } from "@/lib/rpc";
import type { TripSubchat } from "@/lib/creativeDiscovery";

/** A trip sub chat's own task list. Finishing one posts a line in the trip's main chat. */
export function TripSubchatTasks({
  tripId,
  subchatId,
  organizer,
  people,
  subchats,
  canEdit,
}: {
  tripId: string;
  subchatId: string;
  organizer: boolean;
  people: Record<string, string>;
  subchats: TripSubchat[];
  /** Members of the sub chat (and the organizer) add and claim; others only read. */
  canEdit: boolean;
}) {
  const { user } = useAuth();
  const cache = useQueryClient();
  const [open, setOpen] = useState(true);
  const key = ["trip-board", tripId];
  const board = useQuery({
    queryKey: key,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.from("creative_trip_board").select("*").eq("trip_id", tripId).order("created_at");
      if (error) throw error;
      return data as BoardItem[];
    },
  });
  const refresh = () => Promise.all([cache.invalidateQueries({ queryKey: key }), cache.invalidateQueries({ queryKey: ["trip-subchats"] })]);
  const add = useMutation({
    mutationFn: async (title: string) => {
      const { error } = await supabase.from("creative_trip_board").insert({ trip_id: tripId, kind: "task", title, subchat_id: subchatId } as never);
      if (error) throw error;
    },
    onSuccess: () => void refresh(),
    onError: (e: Error) => toast.error(e.message),
  });
  const update = useMutation({
    mutationFn: async ({ item, patch }: { item: BoardItem; patch: Partial<Pick<BoardItem, "claimed_by" | "done">> }) => {
      const { error } = await supabase.from("creative_trip_board").update(patch as never).eq("id", item.id);
      if (error) throw error;
    },
    onMutate: async ({ item, patch }) => {
      cache.setQueryData<BoardItem[]>(key, (rows) => rows?.map((r) => (r.id === item.id ? { ...r, ...patch } : r)));
    },
    onSuccess: (_, { item, patch }) => {
      if (patch.done === true) void pushTripTaskDone(item.id, (name, options) => supabase.functions.invoke(name, options), (fn, args) => callRpc<unknown>(fn, args));
    },
    onSettled: () => void refresh(),
    onError: (e: Error) => toast.error(e.message),
  });
  if (board.isError) return null;
  const tasks = tasksFor(board.data || [], subchatId);
  const openCount = tasks.filter((t) => !t.done).length;
  return (
    <div className="ether-project-panel border-b border-border/30 bg-card/20 px-4 py-2">
      <button
        type="button"
        className="flex min-h-11 w-full items-center justify-between text-left"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="mono-label text-[10px] text-muted-foreground">
          Tasks · {openCount} open{tasks.length - openCount ? ` · ${tasks.length - openCount} done` : ""}
        </span>
        {open ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
      </button>
      {open && (
        <div className="max-h-[38vh] overflow-y-auto pb-2">
          <ClaimList
            items={tasks}
            kind="task"
            me={user?.id}
            organizer={organizer}
            closed={!canEdit}
            people={people}
            subchats={subchats}
            busy={add.isPending || update.isPending}
            fixedSubchat={subchatId}
            onAdd={(title) => add.mutate(title)}
            onUpdate={(item, patch) => update.mutate({ item, patch })}
          />
        </div>
      )}
    </div>
  );
}
