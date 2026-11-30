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
import { CHAT_ROLE_MAX, canEditChatRole, normalizeChatRole, sortChatMembers } from '@/lib/chatRoles';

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
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  useEffect(() => {
    if (!open) return setEditing(null);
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
                  {editable && editing !== m.user_id && (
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
