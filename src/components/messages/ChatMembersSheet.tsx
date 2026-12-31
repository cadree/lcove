import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { callRpc } from '@/lib/rpc';
import { CHAT_ROLE_MAX, canEditChatRole, normalizeChatRole, sortChatMembers, subchatRemoval } from '@/lib/chatRoles';

interface Member {
  user_id: string;
  project_role_name?: string | null;
  profile?: { display_name?: string | null; avatar_url?: string | null } | null;
}

/**
 * Everyone in a group chat with their role ("Chef"). You set your own; the chat's owner or the
 * trip organizer can set anyone's. Roles show next to names on every message.
 */
export function ChatMembersSheet({
  open,
  onOpenChange,
  conversationId,
  members,
  me,
  boss,
  bossIds = [],
  editSelf,
  subchat,
  onLeft,
  onAddPeople,
  addPeopleLabel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversationId: string;
  members: Member[];
  me: string | undefined;
  /** I own this chat or organize its trip, so I can set anyone's role. */
  boss: boolean;
  /** People who may use titles like "Organizer". */
  bossIds?: string[];
  /** Open straight into editing my own role. */
  editSelf?: boolean;
  /** A trip sub chat: its opener and the trip organizer can remove people, anyone can leave. */
  subchat?: { openerId: string | null | undefined; organizerId: string | null | undefined };
  /** Called after I leave the sub chat from this sheet. */
  onLeft?: () => void;
  /** Optional action to invite/add people right from the members sheet. */
  onAddPeople?: () => void;
  addPeopleLabel?: string;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [removing, setRemoving] = useState<string | null>(null);
  useEffect(() => {
    if (!open) {
      setRemoving(null);
      return setEditing(null);
    }
    if (editSelf && me) {
      setEditing(me);
      setDraft(members.find((m) => m.user_id === me)?.project_role_name || '');
    }
  }, [open, editSelf, me, members]);
  const save = useMutation({
    mutationFn: ({ userId, title }: { userId: string; title: string | null }) =>
      callRpc<string | null>('set_chat_role', { p_conversation: conversationId, p_user: userId, p_title: title ?? '' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['conversations'] });
      setEditing(null);
      toast.success('Role saved');
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: (userId: string) =>
      callRpc<{ status: string }>('creative_trip_subchat_remove', { p_chat: conversationId, p_user: userId }),
    onSuccess: async (_, userId) => {
      setRemoving(null);
      await Promise.all(
        [['conversations'], ['trip-subchats'], ['trip-board']].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      );
      if (userId === me) {
        toast.success('You left the sub chat');
        onOpenChange(false);
        onLeft?.();
      } else {
        toast.success('Removed from the sub chat');
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const submit = (userId: string) => {
    const { value, error } = normalizeChatRole(draft, { canUseReserved: bossIds.includes(userId) });
    if (error) return toast.error(error);
    save.mutate({ userId, title: value });
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display">Members</DialogTitle>
          <DialogDescription>Add your role so everyone knows what you're handling, like Chef or Driver.</DialogDescription>
        </DialogHeader>
        {onAddPeople && (
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full rounded-full"
            onClick={() => {
              onOpenChange(false);
              onAddPeople();
            }}
          >
            {addPeopleLabel || 'Add people'}
          </Button>
        )}
        <ul className="max-h-[60vh] space-y-1 overflow-y-auto">
          {sortChatMembers(members, me).map((m) => {
            const name = m.profile?.display_name || 'Member';
            const mine = m.user_id === me;
            const editable = canEditChatRole(me, m.user_id, boss);
            return (
              <li key={m.user_id} className="rounded-2xl px-1 py-1.5">
                <div className="flex items-center gap-3">
                  <button type="button" className="shrink-0" aria-label={`View ${name}`} onClick={() => navigate(`/profile/${m.user_id}`)}>
                    <Avatar className="h-9 w-9">
                      <AvatarImage src={m.profile?.avatar_url || undefined} />
                      <AvatarFallback className="bg-muted text-xs">{name.charAt(0).toUpperCase()}</AvatarFallback>
                    </Avatar>
                  </button>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-foreground">{mine ? `${name} (you)` : name}</span>
                    {m.project_role_name ? (
                      <Badge variant="outline" className="mono-label mt-0.5 h-4 border-border py-0 text-[9px]">{m.project_role_name}</Badge>
                    ) : (
                      <span className="block text-xs text-muted-foreground">No role yet</span>
                    )}
                  </span>
                  {editable && editing !== m.user_id && removing !== m.user_id && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="min-h-11 shrink-0 rounded-full px-3"
                      onClick={() => {
                        setEditing(m.user_id);
                        setDraft(m.project_role_name || '');
                      }}
                    >
                      {m.project_role_name ? 'Edit role' : mine ? 'Add your role' : 'Add role'}
                    </Button>
                  )}
                </div>
                {subchat && editing !== m.user_id && removing !== m.user_id && subchatRemoval(me, m.user_id, subchat) && (
                  <div className="mt-1 flex justify-end">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="min-h-11 rounded-full px-3 text-muted-foreground"
                      onClick={() => setRemoving(m.user_id)}
                    >
                      {mine ? 'Leave sub chat' : 'Remove'}
                    </Button>
                  </div>
                )}
                {removing === m.user_id && (
                  <div className="mt-2 rounded-2xl border border-border p-3" role="group" aria-label={mine ? 'Leave this sub chat' : `Remove ${name}`}>
                    <p className="text-sm text-foreground">
                      {mine ? 'Leave this sub chat?' : `Remove ${name} from this sub chat?`}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {mine
                        ? "You'll stop seeing it, and tasks you claimed here go back to open."
                        : "They'll stop seeing it right away, and tasks they claimed here go back to open."}
                    </p>
                    <div className="mt-2 flex justify-end gap-2">
                      <Button type="button" variant="ghost" className="min-h-11 px-3" onClick={() => setRemoving(null)}>Cancel</Button>
                      <Button type="button" variant="destructive" className="min-h-11" disabled={remove.isPending} onClick={() => remove.mutate(m.user_id)}>
                        {mine ? 'Leave' : 'Remove'}
                      </Button>
                    </div>
                  </div>
                )}
                {editing === m.user_id && (
                  <form
                    className="mt-2 flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      submit(m.user_id);
                    }}
                  >
                    <Input
                      autoFocus
                      aria-label={mine ? 'Your role in this chat' : `${name}'s role`}
                      placeholder="Chef, Driver, Photographer"
                      value={draft}
                      maxLength={CHAT_ROLE_MAX}
                      onChange={(e) => setDraft(e.target.value)}
                    />
                    <Button type="submit" className="min-h-11 shrink-0" disabled={save.isPending}>Save</Button>
                    <Button type="button" variant="ghost" className="min-h-11 shrink-0 px-3" onClick={() => setEditing(null)}>Cancel</Button>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
