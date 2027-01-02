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
import type { GroupChatRoleRequest } from '@/lib/groupChatPlan';
import { fallbackRoleStyle, resolveRoleStyle, roleKey, type RoleStyle } from '@/lib/groupChatRoleStyles';
import { RolePill, RoleStylePicker } from '@/components/messages/RolePill';

interface Member {
  user_id: string;
  role?: 'owner' | 'moderator' | 'member' | null;
  project_role_name?: string | null;
  profile?: { display_name?: string | null; avatar_url?: string | null } | null;
}

/**
 * Everyone in a group chat with their role ("Photographer").
 * On regular group chats (requireRoleApproval=true), members request a role and an organizer or
 * co-organizer approves it; once approved, everyone sees the role on every message and in the header.
 * Trip and project chats preserve direct role editing.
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
  subchatRemoveRpc = 'creative_trip_subchat_remove',
  onLeft,
  onAddPeople,
  addPeopleLabel,
  requireRoleApproval = false,
  creatorId,
  roleRequests = [],
  onRequestRole,
  onCancelRoleRequest,
  onReviewRoleRequest,
  roleStyles,
  onSetRoleStyle,
  onSetCoOrganizer,
  busyAction = false,
  onInviteLink,
  inviteRequests = [],
  onReviewInvite,
  onRemoveMember,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversationId: string;
  members: Member[];
  me: string | undefined;
  /** I organize this chat (creator, co-organizer, trip organizer, or project owner). */
  boss: boolean;
  /** People who may use titles like "Organizer". */
  bossIds?: string[];
  /** Open straight into editing/requesting my own role. */
  editSelf?: boolean;
  /** A sub chat: its opener and organizer can remove people, anyone can leave. */
  subchat?: { openerId: string | null | undefined; organizerId: string | null | undefined };
  subchatRemoveRpc?: 'creative_trip_subchat_remove' | 'group_chat_subchat_remove';
  /** Called after I leave the sub chat from this sheet. */
  onLeft?: () => void;
  /** Optional action to invite/add people right from the members sheet. */
  onAddPeople?: () => void;
  addPeopleLabel?: string;
  /** When true, non-organizers submit role requests for organizer approval instead of self-assigning. */
  requireRoleApproval?: boolean;
  /** Creator of the root group chat (only the creator can promote/demote co-organizers). */
  creatorId?: string | null;
  roleRequests?: GroupChatRoleRequest[];
  onRequestRole?: (title: string) => void;
  onCancelRoleRequest?: (requestId: string) => void;
  onReviewRoleRequest?: (requestId: string, approve: boolean, style?: RoleStyle | null) => void;
  /** Regular group chats: stored style per normalized role title. */
  roleStyles?: Map<string, RoleStyle>;
  /** Organizer changes the look of an approved role. */
  onSetRoleStyle?: (title: string, style: RoleStyle) => void;
  onSetCoOrganizer?: (userId: string, promote: boolean) => void;
  busyAction?: boolean;
  /** Regular group chat organizers: open the shareable invite link sheet. */
  onInviteLink?: () => void;
  inviteRequests?: { id: string; user_id: string; display_name: string }[];
  onReviewInvite?: (requestId: string, approve: boolean) => void;
  /** Regular group chat organizers can remove a member. Removed people cannot rejoin by invite link. */
  onRemoveMember?: (userId: string) => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [removing, setRemoving] = useState<string | null>(null);
  /** Style picked per pending request before approving. */
  const [approveStyle, setApproveStyle] = useState<Record<string, RoleStyle>>({});
  /** Approved role whose look the organizer is changing. */
  const [stylingRole, setStylingRole] = useState<string | null>(null);
  const styled = requireRoleApproval;
  const lookFor = (title: string) => resolveRoleStyle(title, roleStyles);

  const pendingRequests = roleRequests.filter((r) => r.status === 'pending');
  const pendingByUser = new Map(pendingRequests.map((r) => [r.user_id, r]));
  const isCreator = !!me && !!creatorId && me === creatorId;

  useEffect(() => {
    if (!open) {
      setRemoving(null);
      return setEditing(null);
    }
    if (editSelf && me) {
      setEditing(me);
      const pending = roleRequests.find((r) => r.user_id === me && r.status === 'pending');
      setDraft(pending?.role_title || members.find((m) => m.user_id === me)?.project_role_name || '');
    }
  }, [open, editSelf, me, members, roleRequests]);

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
      callRpc<{ status: string }>(subchatRemoveRpc, { p_chat: conversationId, p_user: userId }),
    onSuccess: async (_, userId) => {
      setRemoving(null);
      await Promise.all(
        [['conversations'], ['trip-subchats'], ['trip-board'], ['group-chat-subchats']].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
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
    // Regular group chat non-organizer: submit a role request for organizer approval
    if (requireRoleApproval && !boss && userId === me) {
      if (!value) {
        // Clearing own approved role is allowed directly
        save.mutate({ userId, title: null });
        return;
      }
      onRequestRole?.(value);
      setEditing(null);
      return;
    }
    save.mutate({ userId, title: value });
  };

  const memberName = (uid: string) =>
    members.find((m) => m.user_id === uid)?.profile?.display_name || 'Member';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display">Members and roles</DialogTitle>
          <DialogDescription>
            {requireRoleApproval
              ? 'Request a role so everyone knows who is handling what. An organizer approves roles before they show in chat.'
              : "Add your role so everyone knows what you're handling, like Chef or Driver."}
          </DialogDescription>
        </DialogHeader>

        {onInviteLink && (
          <Button
            type="button"
            variant="outline"
            className="gc-press min-h-11 w-full rounded-full"
            data-testid="group-invite-link-btn"
            onClick={() => {
              onOpenChange(false);
              onInviteLink();
            }}
          >
            Invite link
          </Button>
        )}

        {onAddPeople && (
          <Button
            type="button"
            variant="outline"
            className="gc-press min-h-11 w-full rounded-full"
            onClick={() => {
              onOpenChange(false);
              onAddPeople();
            }}
          >
            {addPeopleLabel || 'Add people'}
          </Button>
        )}

        {boss && inviteRequests.length > 0 && (
          <div className="rounded-2xl border border-border p-3" data-testid="pending-invite-requests">
            <p className="text-sm font-medium">Join requests ({inviteRequests.length})</p>
            <div className="mt-2 flex flex-col gap-2">
              {inviteRequests.map((req) => (
                <div key={req.id} className="flex flex-col gap-1">
                  <p className="text-sm">{req.display_name}</p>
                  <div className="flex gap-1">
                    <Button type="button" size="sm" className="min-h-11 rounded-full" onClick={() => onReviewInvite?.(req.id, true)}>Approve</Button>
                    <Button type="button" size="sm" variant="ghost" className="min-h-11 rounded-full" onClick={() => onReviewInvite?.(req.id, false)}>Decline</Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Organizer pending role requests queue */}
        {requireRoleApproval && boss && pendingRequests.length > 0 && (
          <div
            data-testid="pending-role-requests"
            className="space-y-2 rounded-2xl border border-border bg-muted/30 p-3"
          >
            <p className="mono-label text-[10px] text-muted-foreground">
              Pending role requests ({pendingRequests.length})
            </p>
            <ul className="space-y-2">
              {pendingRequests.map((req) => (
                <li
                  key={req.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 bg-background/80 px-2.5 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">{memberName(req.user_id)}</p>
                    <p className="text-xs text-muted-foreground">Requested: {req.role_title}</p>
                  </div>
                  <div className="w-full">
                    <RoleStylePicker
                      idPrefix={req.id}
                      value={approveStyle[req.id] ?? roleStyles?.get(roleKey(req.role_title)) ?? fallbackRoleStyle(req.role_title)}
                      onChange={(style) => setApproveStyle((cur) => ({ ...cur, [req.id]: style }))}
                    />
                  </div>
                  <div className="flex shrink-0 gap-2 pt-0.5">
                    <Button
                      type="button"
                      size="sm"
                      disabled={busyAction}
                      data-testid={`approve-role-${req.user_id}`}
                      className="gc-press h-9 rounded-full px-3.5 text-xs"
                      onClick={() =>
                          onReviewRoleRequest?.(
                            req.id,
                            true,
                            approveStyle[req.id] ?? roleStyles?.get(roleKey(req.role_title)) ?? fallbackRoleStyle(req.role_title),
                          )
                        }
                    >
                      Approve
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busyAction}
                      data-testid={`decline-role-${req.user_id}`}
                      className="gc-press h-9 rounded-full px-3 text-xs"
                      onClick={() => onReviewRoleRequest?.(req.id, false)}
                    >
                      Decline
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        <ul className="max-h-[55vh] space-y-1 overflow-y-auto">
          {sortChatMembers(members, me).map((m) => {
            const name = m.profile?.display_name || 'Member';
            const mine = m.user_id === me;
            const editable = canEditChatRole(me, m.user_id, boss);
            const pendingReq = pendingByUser.get(m.user_id);
            const memberIsCreator = !!creatorId && m.user_id === creatorId;
            const memberIsCoOrg = !memberIsCreator && (m.role === 'moderator' || m.role === 'owner');
            const actionLabel = requireRoleApproval && !boss
              ? pendingReq
                ? 'Update request'
                : m.project_role_name
                  ? 'Request change'
                  : 'Request role'
              : m.project_role_name
                ? 'Edit role'
                : mine
                  ? 'Add your role'
                  : 'Add role';

            return (
              <li key={m.user_id} className="rounded-2xl px-1 py-1.5">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    className="shrink-0"
                    aria-label={`View ${name}`}
                    onClick={() => navigate(`/profile/${m.user_id}`)}
                  >
                    <Avatar className="h-9 w-9">
                      <AvatarImage src={m.profile?.avatar_url || undefined} />
                      <AvatarFallback className="bg-muted text-xs">{name.charAt(0).toUpperCase()}</AvatarFallback>
                    </Avatar>
                  </button>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
                    {mine ? `${name} (you)` : name}
                  </span>
                  {editable && editing !== m.user_id && removing !== m.user_id && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      data-testid={mine ? 'member-role-action-self' : `member-role-action-${m.user_id}`}
                      className="min-h-10 shrink-0 rounded-full px-2.5 text-xs"
                      onClick={() => {
                        setEditing(m.user_id);
                        setDraft(pendingReq?.role_title || m.project_role_name || '');
                      }}
                    >
                      {actionLabel}
                    </Button>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 pl-11">
                  {memberIsCreator && (
                    styled ? (
                      <RolePill look="organizer">Organizer</RolePill>
                    ) : (
                      <Badge variant="secondary" className="mono-label min-h-4 py-0.5 leading-tight text-[9px]">
                        Organizer
                      </Badge>
                    )
                  )}
                  {memberIsCoOrg && (
                    styled ? (
                      <RolePill look="co-organizer">Co-organizer</RolePill>
                    ) : (
                      <Badge variant="secondary" className="mono-label min-h-4 py-0.5 leading-tight text-[9px]">
                        Co-organizer
                      </Badge>
                    )
                  )}
                  {m.project_role_name ? (
                    styled ? (
                      boss ? (
                        <button
                          type="button"
                          className="gc-press max-w-full rounded-full"
                          aria-label={`Change the look of ${m.project_role_name}`}
                          data-testid={`style-role-${m.user_id}`}
                          onClick={() => setStylingRole((cur) => (cur === m.user_id ? null : m.user_id))}
                        >
                          <RolePill look={lookFor(m.project_role_name)}>{m.project_role_name}</RolePill>
                        </button>
                      ) : (
                        <RolePill look={lookFor(m.project_role_name)}>{m.project_role_name}</RolePill>
                      )
                    ) : (
                      <Badge variant="outline" className="mono-label min-h-4 border-border py-0.5 leading-tight text-[9px]">
                        {m.project_role_name}
                      </Badge>
                    )
                  ) : !pendingReq ? (
                    <span className="block text-xs text-muted-foreground">No role yet</span>
                  ) : null}
                  {pendingReq && (
                    <Badge variant="secondary" className="mono-label max-w-full truncate min-h-4 py-0.5 leading-tight text-[9px]">
                      Pending: {pendingReq.role_title}
                    </Badge>
                  )}
                </div>

                {styled && boss && m.project_role_name && stylingRole === m.user_id && (
                  <div className="mt-2 pl-12">
                    <RoleStylePicker
                      idPrefix={`member-${m.user_id}`}
                      value={lookFor(m.project_role_name)}
                      onChange={(style) => {
                        onSetRoleStyle?.(m.project_role_name!, style);
                        setStylingRole(null);
                      }}
                    />
                  </div>
                )}

                {/* Cancel own pending role request */}
                {requireRoleApproval && mine && !boss && pendingReq && editing !== m.user_id && (
                  <div className="mt-1 flex justify-end">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busyAction}
                      className="h-8 rounded-full px-3 text-xs text-muted-foreground"
                      onClick={() => onCancelRoleRequest?.(pendingReq.id)}
                    >
                      Cancel request
                    </Button>
                  </div>
                )}

                {/* Creator co-organizer promotion/demotion */}
                {requireRoleApproval && isCreator && !memberIsCreator && !subchat && editing !== m.user_id && (
                  <div className="mt-1 flex justify-end">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busyAction}
                      data-testid={`toggle-coorg-${m.user_id}`}
                      className="h-8 rounded-full px-3 text-xs text-muted-foreground hover:text-foreground"
                      onClick={() => onSetCoOrganizer?.(m.user_id, !memberIsCoOrg)}
                    >
                      {memberIsCoOrg ? 'Remove co-organizer' : 'Make co-organizer'}
                    </Button>
                  </div>
                )}

                {onRemoveMember && boss && !subchat && !mine && !memberIsCreator && editing !== m.user_id && (
                  <div className="mt-1 flex justify-end">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="min-h-11 rounded-full px-3 text-muted-foreground"
                      data-testid={`remove-group-member-${m.user_id}`}
                      onClick={() => onRemoveMember(m.user_id)}
                    >
                      Remove from group
                    </Button>
                  </div>
                )}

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
                  <div
                    className="mt-2 rounded-2xl border border-border p-3"
                    role="group"
                    aria-label={mine ? 'Leave this sub chat' : `Remove ${name}`}
                  >
                    <p className="text-sm text-foreground">
                      {mine ? 'Leave this sub chat?' : `Remove ${name} from this sub chat?`}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {mine
                        ? "You'll stop seeing it."
                        : "They'll stop seeing it right away."}
                    </p>
                    <div className="mt-2 flex justify-end gap-2">
                      <Button type="button" variant="ghost" className="min-h-11 px-3" onClick={() => setRemoving(null)}>
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        className="min-h-11"
                        disabled={remove.isPending}
                        onClick={() => remove.mutate(m.user_id)}
                      >
                        {mine ? 'Leave' : 'Remove'}
                      </Button>
                    </div>
                  </div>
                )}
                {editing === m.user_id && (
                  <form
                    className="mt-2 flex flex-wrap gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      submit(m.user_id);
                    }}
                  >
                    <Input
                      autoFocus
                      className="min-w-[9rem] flex-1 basis-[9rem]"
                      aria-label={mine ? 'Your role in this chat' : `${name}'s role`}
                      placeholder="Photographer, Stylist, PA"
                      value={draft}
                      maxLength={CHAT_ROLE_MAX}
                      data-testid="role-title-input"
                      onChange={(e) => setDraft(e.target.value)}
                    />
                    <Button
                      type="submit"
                      className="min-h-11 shrink-0"
                      data-testid="role-title-submit"
                      disabled={save.isPending || busyAction}
                    >
                      {requireRoleApproval && !boss && mine ? 'Request' : 'Save'}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="min-h-11 shrink-0 px-3"
                      onClick={() => setEditing(null)}
                    >
                      Cancel
                    </Button>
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
