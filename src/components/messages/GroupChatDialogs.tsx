import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Search } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useUserBlocks } from "@/hooks/useUserBlocks";
import { callRpc } from "@/lib/rpc";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface GroupMemberOption {
  user_id: string;
  project_role_name?: string | null;
  profile?: { display_name?: string | null; avatar_url?: string | null } | null;
}

/** Add people to an existing regular group chat (organizers & co-organizers). */
export function AddGroupMembersDialog({
  open,
  onOpenChange,
  conversationId,
  existingMemberIds,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversationId: string;
  existingMemberIds: string[];
}) {
  const { user } = useAuth();
  const { blockedIds } = useUserBlocks();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);

  const { data: users = [], isLoading } = useQuery({
    queryKey: ["group-add-users", user?.id, search],
    enabled: open && !!user,
    queryFn: async () => {
      let query = supabase
        .from("profiles_public")
        .select("user_id, display_name, avatar_url")
        .order("display_name")
        .limit(40);
      if (search.trim()) {
        query = query.ilike("display_name", `%${search.trim()}%`);
      }
      const { data, error } = await query;
      if (error) throw error;
      return data ?? [];
    },
  });

  const existingSet = new Set(existingMemberIds);
  const blockedSet = new Set(blockedIds);
  const candidates = users.filter((u) => !existingSet.has(u.user_id) && !blockedSet.has(u.user_id));

  const add = useMutation({
    mutationFn: () =>
      callRpc<number>("group_chat_add_members", {
        p_conversation: conversationId,
        p_users: selected,
      }),
    onSuccess: async (count) => {
      setSelected([]);
      setSearch("");
      await queryClient.invalidateQueries({ queryKey: ["conversations"] });
      toast.success(count === 1 ? "Added 1 person" : `Added ${count} people`);
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const toggle = (id: string) =>
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setSelected([]);
          setSearch("");
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display">Add people</DialogTitle>
          <DialogDescription>Invite creatives into this group chat.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name"
              className="pl-9"
            />
          </div>
          <div className="max-h-64 space-y-1.5 overflow-y-auto">
            {isLoading ? (
              <p className="py-4 text-center text-xs text-muted-foreground">Loading...</p>
            ) : candidates.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">No one else to add.</p>
            ) : (
              candidates.map((person) => {
                const picked = selected.includes(person.user_id);
                return (
                  <button
                    key={person.user_id}
                    type="button"
                    onClick={() => toggle(person.user_id)}
                    className="gc-press flex min-h-11 w-full items-center justify-between gap-2.5 rounded-xl border border-border/60 bg-background/60 px-3 py-2 text-left hover:bg-muted/50"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Avatar className="h-8 w-8 shrink-0">
                        <AvatarImage src={person.avatar_url || undefined} />
                        <AvatarFallback>{(person.display_name || "U")[0]?.toUpperCase()}</AvatarFallback>
                      </Avatar>
                      <span className="truncate text-sm text-foreground">
                        {person.display_name || "Member"}
                      </span>
                    </div>
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                        picked ? "border-primary bg-primary text-primary-foreground" : "border-border"
                      }`}
                    >
                      {picked && <Check className="h-3 w-3" />}
                    </span>
                  </button>
                );
              })
            )}
          </div>
          <Button
            type="button"
            className="gc-press min-h-11 w-full rounded-[14px]"
            disabled={add.isPending || selected.length === 0}
            onClick={() => add.mutate()}
          >
            {add.isPending
              ? "Adding..."
              : selected.length
                ? `Add ${selected.length} ${selected.length === 1 ? "person" : "people"}`
                : "Select people"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Create a sub-chat under a regular group chat (mirrors NewTripSubchatDialog). */
export function NewGroupSubchatDialog({
  open,
  onOpenChange,
  parentConversationId,
  members,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  parentConversationId: string;
  members: GroupMemberOption[];
  onCreated: (conversationId: string) => void;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const others = members.filter((m) => m.user_id !== user?.id);

  const create = useMutation({
    mutationFn: () =>
      callRpc<string>("group_chat_subchat_create", {
        p_parent: parentConversationId,
        p_name: name,
        p_members: picked,
      }),
    onSuccess: async (id) => {
      setName("");
      setPicked([]);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["group-chat-subchats", parentConversationId] }),
        queryClient.invalidateQueries({ queryKey: ["conversations"] }),
      ]);
      onOpenChange(false);
      onCreated(id);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setName("");
          setPicked([]);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display">New sub chat</DialogTitle>
          <DialogDescription>
            Spin up a focused thread with part of the group. Organizers can still read it.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return toast.error("Name this sub chat");
            if (!picked.length) return toast.error("Pick at least one person");
            create.mutate();
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="group-subchat-name">Name</Label>
            <Input
              id="group-subchat-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Camera crew, Styling, Location scout"
              maxLength={60}
            />
          </div>
          <div className="max-h-60 space-y-2 overflow-y-auto">
            {others.map((m) => (
              <label key={m.user_id} className="file-panel flex min-h-11 cursor-pointer items-center gap-3 p-3">
                <Checkbox
                  checked={picked.includes(m.user_id)}
                  onCheckedChange={() =>
                    setPicked((cur) =>
                      cur.includes(m.user_id) ? cur.filter((id) => id !== m.user_id) : [...cur, m.user_id],
                    )
                  }
                />
                <span className="min-w-0 truncate text-sm text-foreground">
                  {m.profile?.display_name || "Member"}
                  {m.project_role_name ? (
                    <span className="mono-label ml-2 text-[9px] text-muted-foreground">
                      {m.project_role_name}
                    </span>
                  ) : null}
                </span>
              </label>
            ))}
          </div>
          <Button type="submit" className="gc-press min-h-11 w-full rounded-[14px]" disabled={create.isPending}>
            {create.isPending ? "Creating..." : "Create sub chat"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Add members from the parent group chat into an existing sub-chat. */
export function AddGroupSubchatMembersDialog({
  open,
  onOpenChange,
  subchatId,
  subchatName,
  parentConversationId,
  parentMembers,
  currentMemberIds,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subchatId: string;
  subchatName?: string | null;
  parentConversationId: string;
  parentMembers: GroupMemberOption[];
  currentMemberIds: string[];
}) {
  const queryClient = useQueryClient();
  const [picked, setPicked] = useState<string[]>([]);
  const existing = new Set(currentMemberIds);
  const candidates = parentMembers.filter((m) => !existing.has(m.user_id));

  const add = useMutation({
    mutationFn: () =>
      callRpc<number>("group_chat_subchat_add", {
        p_chat: subchatId,
        p_members: picked,
      }),
    onSuccess: async (count) => {
      setPicked([]);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["conversations"] }),
        queryClient.invalidateQueries({ queryKey: ["group-chat-subchats", parentConversationId] }),
      ]);
      toast.success(count === 1 ? "Added 1 person" : `Added ${count} people`);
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
          <DialogDescription>Pick people from the main group to add to this sub chat.</DialogDescription>
        </DialogHeader>
        {candidates.length === 0 ? (
          <p className="text-sm text-muted-foreground">Everyone in the group is already in this sub chat.</p>
        ) : (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!picked.length) return toast.error("Pick at least one person");
              add.mutate();
            }}
          >
            <div className="max-h-60 space-y-2 overflow-y-auto">
              {candidates.map((m) => (
                <label key={m.user_id} className="file-panel flex min-h-11 cursor-pointer items-center gap-3 p-3">
                  <Checkbox
                    checked={picked.includes(m.user_id)}
                    onCheckedChange={() =>
                      setPicked((cur) =>
                        cur.includes(m.user_id) ? cur.filter((id) => id !== m.user_id) : [...cur, m.user_id],
                      )
                    }
                  />
                  <span className="min-w-0 truncate text-sm text-foreground">
                    {m.profile?.display_name || "Member"}
                    {m.project_role_name ? (
                      <span className="mono-label ml-2 text-[9px] text-muted-foreground">
                        {m.project_role_name}
                      </span>
                    ) : null}
                  </span>
                </label>
              ))}
            </div>
            <Button type="submit" className="gc-press min-h-11 w-full rounded-[14px]" disabled={add.isPending}>
              {add.isPending ? "Adding..." : "Add to sub chat"}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
