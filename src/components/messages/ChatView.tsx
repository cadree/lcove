import { callRpc } from '@/lib/rpc';
import { useState, useRef, useEffect, useMemo } from 'react';
import { pinMessageListToEnd, pinMessageListToLatest } from '@/lib/liveKeyboard';
import { useNativeKeyboardInset } from '@/hooks/useNativeKeyboardInset';
import { useThreadShellStyle } from '@/hooks/useThreadShellStyle';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { format } from 'date-fns';
import { calendarDayKey, dayDividerLabel, localCalendarDayDelta } from '@/lib/calendarDay';
import { 
  ArrowLeft, MoreVertical, Trash2, 
  Check, CheckCheck, Play, Pause, Image as ImageIcon,
  Users, UserPlus, Calendar, Info, ClipboardList, ChevronDown, ChevronUp, LogOut, Flag, MoreHorizontal, Reply, Copy
} from 'lucide-react';
import { REPLY_MISSING_TEXT, replyAuthor, replySnippet, resolveReply } from '@/lib/messageReply';
import { REACTION_EMOJI, REACTION_LABEL, reactionChipLabel } from '@/lib/messageReactions';
import { useMessageReactions } from '@/hooks/useMessageReactions';
import { useLongPress } from '@/hooks/useLongPress';
import { messagePhotos, photoGrid } from '@/lib/messagePhotos';
import { PhotoViewer } from '@/components/messages/PhotoViewer';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { useMessages } from '@/hooks/useMessages';
import { useConversations } from '@/hooks/useConversations';
import { useUserBlocks } from '@/hooks/useUserBlocks';
import { usePresence } from '@/hooks/usePresence';
import { useProjectChatData } from '@/hooks/useProjectChatData';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { ShareCardBubble } from '@/components/messages/ShareCardBubble';
import { ListenCardBubble, ListeningStrip } from '@/components/music/ListenCardBubble';
import { splitShareMessage } from '@/lib/shareCard';
import { Button } from '@/components/ui/button';
import { ClickDropdownMenu } from '@/components/messages/ClickDropdownMenu';
import { Badge } from '@/components/ui/badge';
import { OnlineIndicator } from '@/components/ui/online-indicator';
import MessageComposer from './MessageComposer';
import { CreateSubgroupDialog } from './CreateSubgroupDialog';
import { ChatMembersSheet } from './ChatMembersSheet';
import { GroupChatPlanPanel } from './GroupChatPlanPanel';
import { AddGroupMembersDialog, AddGroupSubchatMembersDialog, NewGroupSubchatDialog } from './GroupChatDialogs';
import { useGroupChatPlan } from '@/hooks/useGroupChatPlan';
import {
  groupChatOrganizerIds,
  groupChatRoleSubtitle,
  isGroupChatOrganizer as checkGroupChatOrganizer,
  summarizeGroupPlan,
} from '@/lib/groupChatPlan';
import { resolveRoleStyle, roleStyleMap } from '@/lib/groupChatRoleStyles';
import { RolePill } from '@/components/messages/RolePill';
import '@/components/messages/groupChatMotion.css';
import { ChatBackgroundDialog } from './ChatBackgroundDialog';
import { GroupChatPhotoDialog } from './GroupChatPhotoDialog';
import { GroupInviteSheet } from './GroupInviteSheet';
import { useChatBackground } from '@/hooks/useChatBackground';
import { backgroundEventText, presetCss } from '@/lib/chatBackground';
import '@/components/messages/chatBackground.css';
import { AddSubchatMembersDialog, NewTripSubchatDialog } from '@/components/travel/TripSubchatsPanel';
import { TripInviteDialog } from '@/components/travel/TripInvitesPanel';
import { tripChatActions } from '@/lib/tripChatActions';
import { discovery } from '@/lib/creativeDiscovery';
import { useTripSubchats } from '@/hooks/useTripSubchats';
import { TripSubchatTasks } from '@/components/travel/TripSubchatTasks';
import ProjectCommandCenter from './ProjectCommandCenter';
import { toast } from 'sonner';
import { ReportDialog } from '@/components/safety/ReportDialog';
import { SharedContentCard } from '@/components/share/SharedContentCard';
import { InviteCard } from '@/components/messages/InviteCard';
import {
  DropdownMenuContent,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu';

interface ChatViewProps {
  conversationId: string;
  onBack: () => void;
}

const ChatView = ({ conversationId, onBack }: ChatViewProps) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { conversations, toggleMute, leaveConversation } = useConversations();
  const { 
    messages, 
    isLoading, 
    sendMessage, 
    deleteMessage, 
    markAsRead,
    setTypingIndicator,
    typingUsers 
  } = useMessages(conversationId);
  const { blockUser } = useUserBlocks();
  const { isOnline } = usePresence();
  
  const conversation = conversations.find(c => c.id === conversationId);
  const { data: travelTripId } = useQuery({
    queryKey: ['trip-for-chat', conversationId, user?.id],
    queryFn: () => callRpc<string | null>('creative_trip_for_chat', { p_chat: conversationId }),
    enabled: !!user && conversation?.type === 'group',
  });
  const projectId = conversation?.project_id ?? null;
  const isProjectChat = !!projectId;
  const { data: projectChatData } = useProjectChatData(projectId);
  const isOwner = !!(projectChatData && user && projectChatData.creator_id === user.id);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesListRef = useRef<HTMLDivElement>(null);
  const keyboardInset = useNativeKeyboardInset();
  const threadShellStyle = useThreadShellStyle();
  const [playingAudio, setPlayingAudio] = useState<string | null>(null);
  const [showProjectInfo, setShowProjectInfo] = useState(false);
  const [reportMessageId, setReportMessageId] = useState<string | null>(null);
  const [reportProfileId, setReportProfileId] = useState<string | null>(null);
  const [subgroupOpen, setSubgroupOpen] = useState(false);
  const [selectingShare, setSelectingShare] = useState(false);
  const [shareIds, setShareIds] = useState<string[]>([]);
  const [sharing, setSharing] = useState(false);
  const [replyTo, setReplyTo] = useState<{ id: string; author: string; text: string } | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const loadedById = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);
  const { chips: reactionsByMessage, react } = useMessageReactions(conversationId);
  // The message whose options menu is open (from its button or a long-press).
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const longPress = useLongPress(setMenuFor);
  const [viewer, setViewer] = useState<{ photos: string[]; index: number } | null>(null);
  const [backgroundOpen, setBackgroundOpen] = useState(false);
  const [groupPhotoFor, setGroupPhotoFor] = useState<string | null>(null);

  // A reply belongs to one chat; switching chats drops it.
  useEffect(() => {
    setReplyTo(null);
    setMenuFor(null);
  }, [conversationId]);

  // Tap a quote: bring the original into view and mark it for a moment.
  const jumpToMessage = (id: string) => {
    const target = messagesListRef.current?.querySelector<HTMLElement>(`[data-message-id="${id}"]`);
    if (!target) return;
    target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setHighlightId(id);
    window.setTimeout(() => setHighlightId((current) => (current === id ? null : current)), 1400);
  };
  const queryClient = useQueryClient();

  
  // Get the other participant's user ID for direct messages
  const getOtherUserId = () => {
    if (!conversation || conversation.type !== 'direct') return null;
    const otherParticipant = conversation.participants?.find(p => p.user_id !== user?.id);
    return otherParticipant?.user_id || null;
  };
  
  const otherUserId = getOtherUserId();
  const isMuted = conversation?.participants?.find(p => p.user_id === user?.id)?.is_muted || false;
  const project = conversation?.project;
  const isParticipant = conversation?.participants?.some((participant) => participant.user_id === user?.id) ?? !conversation?.oversight;
  const isSubgroup = Boolean(conversation?.parent_conversation_id);
  const chatBackground = useChatBackground(conversationId, conversation?.parent_conversation_id ?? null);
  const activeBackground = chatBackground.background && chatBackground.background.kind !== 'none' ? chatBackground.background : null;
  const canSetBackground = !!chatBackground.background?.can_set;
  const [membersOpen, setMembersOpen] = useState(false);
  const [inviteLinkOpen, setInviteLinkOpen] = useState(false);
  const [editMyRole, setEditMyRole] = useState(false);
  const [tripSubchatOpen, setTripSubchatOpen] = useState(false);
  const [tripInviteOpen, setTripInviteOpen] = useState(false);
  const [subchatAddOpen, setSubchatAddOpen] = useState(false);
  const [showGroupPlan, setShowGroupPlan] = useState(true);
  const [groupAddOpen, setGroupAddOpen] = useState(false);
  const [groupSubchatOpen, setGroupSubchatOpen] = useState(false);
  const [groupSubchatAddOpen, setGroupSubchatAddOpen] = useState(false);
  // Trip chats: the organizer created the main chat; a sub chat's parent is that main chat.
  const parentConversation = conversations.find((c) => c.id === conversation?.parent_conversation_id);
  const tripMainChat = travelTripId ? (isSubgroup ? parentConversation : conversation) : undefined;
  const tripOrganizerId = tripMainChat?.created_by;
  const isTripOrganizer = !!user && !!tripOrganizerId && tripOrganizerId === user.id;
  const isRegularGroupChat = conversation?.type === 'group' && !isProjectChat && !travelTripId;
  const groupRootChat = isRegularGroupChat ? (isSubgroup ? parentConversation : conversation) : undefined;
  const groupRootId = isRegularGroupChat
    ? (groupRootChat?.id ?? conversation?.parent_conversation_id ?? conversation?.id)
    : null;
  const isGroupOrganizer = isRegularGroupChat && checkGroupChatOrganizer(groupRootChat, user?.id);
  const inviteJoins = useQuery({
    queryKey: ['group-invite-joins', conversationId],
    enabled: isRegularGroupChat,
    queryFn: () => callRpc<{ id: string; user_id: string; display_name: string | null; created_at: string }[]>('group_chat_invite_joins_for', { p_conversation: conversationId }),
  });
  const inviteRequests = useQuery({
    queryKey: ['group-invite-requests', conversationId],
    enabled: isRegularGroupChat && isGroupOrganizer && !isSubgroup,
    queryFn: () => callRpc<{ id: string; user_id: string; display_name: string }[]>('group_chat_invite_requests', { p_conversation: conversationId }),
  });
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('members') === '1') setMembersOpen(true);
  }, [conversationId]);
  const groupOrganizerIds = isRegularGroupChat ? groupChatOrganizerIds(groupRootChat) : [];
  const groupPlan = useGroupChatPlan(groupRootId, isRegularGroupChat);
  const groupPlanSummary = summarizeGroupPlan(groupPlan.items, groupPlan.roleRequests, groupPlan.details, groupPlan.openRoles);
  const myPendingRole = isRegularGroupChat
    ? (groupPlan.roleRequests.find((r) => r.user_id === user?.id && r.status === 'pending')?.role_title ?? null)
    : null;
  const { data: tripSubchats = [] } = useTripSubchats(travelTripId);
  const tripActions = tripChatActions({
    travelTripId,
    isSubgroup,
    isParticipant,
    isTripOrganizer,
    isSubchatOpener: !!user && conversation?.created_by === user.id,
    participantCount: conversation?.participants?.length ?? 0,
    conversationType: conversation?.type,
  });
  const canAddGroupMembers = isRegularGroupChat && !isSubgroup && isGroupOrganizer;
  const canCreateGroupSubchat =
    isRegularGroupChat && !isSubgroup && isParticipant && (conversation?.participants?.length ?? 0) >= 2;
  const canAddToGroupSubchat =
    isRegularGroupChat && isSubgroup && (isGroupOrganizer || (!!user && conversation?.created_by === user.id));
  const canSetAnyRole = !!user && (conversation?.created_by === user.id || isTripOrganizer || isGroupOrganizer || isOwner);
  const myRole = conversation?.participants?.find((p) => p.user_id === user?.id)?.project_role_name || null;
  const groupRoleStyles = roleStyleMap(isRegularGroupChat ? groupPlan.roleStyles : []);
  // Approved roles in regular group chats (and their sub chats) get their role's look.
  const styledRoles = isRegularGroupChat;
  const openMembers = (self: boolean) => {
    setEditMyRole(self);
    setMembersOpen(true);
  };

  const { data: subgroups = [] } = useQuery({
    queryKey: ['project-subgroups', projectId],
    queryFn: async () => {
      if (!projectId) return [];
      const { data, error } = await supabase
        .from('conversations')
        .select('id, name, parent_conversation_id')
        .eq('project_id', projectId)
        .not('parent_conversation_id', 'is', null)
        .order('created_at', { ascending: true });
      if (error) throw error;
      return data;
    },
    enabled: !!projectId && !!isProjectChat,
  });
  const chips = isProjectChat ? subgroups : travelTripId ? tripSubchats : isRegularGroupChat ? groupPlan.subchats : [];
  const showChips = (isProjectChat || !!travelTripId || isRegularGroupChat) && (chips.length > 0 || isSubgroup);

  const getConversationName = () => {
    if (!conversation) return 'Chat';
    if (conversation.type === 'group') return conversation.name || 'Group';
    const otherParticipant = conversation.participants?.find(p => p.user_id !== user?.id);
    return otherParticipant?.profile?.display_name || 'User';
  };

  const getConversationAvatar = () => {
    if (!conversation) return null;
    if (conversation.type === 'group') return conversation.avatar_url;
    const otherParticipant = conversation.participants?.find(p => p.user_id !== user?.id);
    return otherParticipant?.profile?.avatar_url;
  };

  const canSetGroupPhoto = !!user && conversation?.type === 'group' && !isSubgroup
    && (checkGroupChatOrganizer(conversation, user.id) || isOwner);

  const getParticipantRole = (participant: { project_role_name?: string | null }) => {
    return participant.project_role_name || null;
  };

  // Scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // The keyboard overlays the page; it must not shrink this column (see
  // html.ether-thread-open in index.css, which holds off the body padding and
  // Capacitor's body resize). The shell follows the visual viewport (and
  // pads or sizes itself for the keyboard). The composer keeps its own
  // safe-area pad.
  useEffect(() => {
    pinMessageListToEnd(messagesListRef.current, keyboardInset);
  }, [keyboardInset]);

  // Keep the latest message in view as the composer grows or the shell
  // resizes to follow the visual viewport.
  useEffect(() => {
    pinMessageListToLatest(messagesListRef.current);
  }, [threadShellStyle]);

  useEffect(() => {
    const list = messagesListRef.current;
    if (!list) return;
    const shell = list.closest(".ether-thread-shell");
    const composer = shell?.querySelector("[data-testid=message-composer]");
    const pin = () => pinMessageListToLatest(list);
    const observer = new ResizeObserver(pin);
    observer.observe(list);
    if (composer) observer.observe(composer);
    if (shell && shell !== list) observer.observe(shell);
    return () => observer.disconnect();
  }, [conversationId]);

  // Mark messages as read when viewing
  useEffect(() => {
    markAsRead();
  }, [markAsRead, messages]);

  const formatMessageTime = (date: Date) => {
    const time = format(date, 'h:mm a');
    const delta = localCalendarDayDelta(date, new Date());
    if (delta === 0) return time;
    if (delta === -1) return `Yesterday ${time}`;
    return format(date, 'MMM d, h:mm a');
  };

  const groupMessagesByDate = () => {
    type TimelineEntry =
      | { kind: 'message'; at: string; message: (typeof messages)[number] }
      | { kind: 'event'; at: string; event: (typeof chatBackground.events)[number] };
    type InviteJoin = { id: string; user_id: string; display_name: string | null; created_at: string };
    type TimelineEntry2 =
      | TimelineEntry
      | { kind: 'invite'; at: string; join: InviteJoin };
    const timeline: TimelineEntry2[] = [
      ...messages.map((message) => ({ kind: 'message' as const, at: message.created_at, message })),
      ...chatBackground.events.map((event) => ({ kind: 'event' as const, at: event.created_at, event })),
      ...(inviteJoins.data ?? []).map((join) => ({ kind: 'invite' as const, at: join.created_at, join })),
    ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
    const groups: { date: string; entries: TimelineEntry2[] }[] = [];
    let currentDate = '';

    timeline.forEach((entry) => {
      const msgDate = calendarDayKey(entry.at);
      if (msgDate !== currentDate) {
        currentDate = msgDate;
        groups.push({ date: msgDate, entries: [entry] });
      } else {
        groups[groups.length - 1].entries.push(entry);
      }
    });

    return groups;
  };

  const handleSend = async (content?: string, file?: File, mediaType?: 'image' | 'video' | 'audio', photos?: File[]) => {
    const result = await sendMessage.mutateAsync({ content, file, mediaType, photos, replyToId: replyTo?.id ?? null });
    setReplyTo(null);
    return result;
  };

  const toggleShare = (messageId: string) => {
    setShareIds((current) =>
      current.includes(messageId) ? current.filter((id) => id !== messageId) : [...current, messageId],
    );
  };

  const shareToMain = async () => {
    if (shareIds.length === 0) return;
    setSharing(true);
    try {
      const { error } = await supabase.rpc('share_messages_to_project_main', {
        p_message_ids: shareIds,
      });
      if (error) throw error;
      const mainId = conversation?.parent_conversation_id;
      if (mainId && user) {
        const { data: shared } = await supabase
          .from('messages')
          .select('id')
          .eq('conversation_id', mainId)
          .eq('sender_id', user.id)
          .not('shared_from_message_id', 'is', null)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (shared) {
          supabase.functions.invoke('notify-chat-message', {
            body: { conversation_id: mainId, message_id: shared.id },
          }).catch(() => undefined);
        }
      }
      toast.success('Shared to the main project chat');
      setShareIds([]);
      setSelectingShare(false);
      queryClient.invalidateQueries({ queryKey: ['messages'] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not share those messages');
    } finally {
      setSharing(false);
    }
  };

  return (
    <div
      className="ether-thread-shell flex h-full min-h-0 w-full flex-col overflow-hidden bg-background"
      style={threadShellStyle}
      data-chat-bg={activeBackground ? activeBackground.kind : undefined}
    >
      {/* Header stays in this column; safe-area padding is on the shell. */}
      <div data-testid="chat-thread-header" className="relative z-20 flex shrink-0 flex-wrap items-center gap-2 bg-background px-2 py-1.5">
        <Button variant="ghost" size="icon" onClick={onBack} aria-label="Back to chats" className="h-9 w-9 shrink-0">
          <ArrowLeft className="w-5 h-5" />
        </Button>

        <div className="relative">
          <Avatar className="h-8 w-8 border border-border/50">
            <AvatarImage src={getConversationAvatar() || undefined} />
            <AvatarFallback className="bg-muted text-muted-foreground">
              {getConversationName().charAt(0).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          {canSetGroupPhoto && (
            <button
              type="button"
              aria-label="Change group photo"
              data-testid="group-photo-header-button"
              className="absolute inset-0 rounded-full"
              onClick={() => setGroupPhotoFor(conversationId)}
            />
          )}
          {/* Online indicator for direct messages */}
          {conversation?.type === 'direct' && otherUserId && (
            <OnlineIndicator 
              isOnline={isOnline(otherUserId)} 
              size="md"
              className="absolute bottom-0 right-0"
            />
          )}
        </div>

        <div className="min-w-0 flex-1 max-sm:order-last max-sm:basis-full max-sm:px-1">
          <div className="flex items-center gap-2">
            <h3 className="line-clamp-2 break-normal font-body text-[15px] font-bold leading-tight text-foreground">{getConversationName()}</h3>
            {isProjectChat && (
              <Badge variant="secondary" className="text-xs">Project</Badge>
            )}
          </div>
          {typingUsers.length > 0 ? (
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="text-xs text-primary"
            >
              {typingUsers.map(t => t.profile?.display_name || 'Someone').join(', ')} typing...
            </motion.p>
          ) : conversation?.type === 'direct' && otherUserId ? (
            <p className="text-xs text-muted-foreground">
              {isOnline(otherUserId) ? 'Online' : 'Offline'}
            </p>
          ) : isProjectChat ? (
            <p className="text-xs text-muted-foreground">
              {(() => {
                const participants = conversation?.participants || [];
                const onlineCount = participants.filter(p => isOnline(p.user_id)).length;
                return `${onlineCount} of ${participants.length} online`;
              })()}
            </p>
          ) : conversation?.type === 'group' && isParticipant ? (
            <button
              type="button"
              data-testid="chat-my-role"
              className="gc-press-soft block max-w-full line-clamp-2 break-normal text-left text-xs leading-tight text-muted-foreground underline-offset-2 hover:underline"
              onClick={() => openMembers(true)}
            >
              {isRegularGroupChat ? (
                (() => {
                  const participants = conversation?.participants || [];
                  const onlineCount = participants.filter((p) => isOnline(p.user_id)).length;
                  const onlineText = `${onlineCount} of ${participants.length} online`;
                  return myRole ? (
                    <>
                      <span>{onlineText} · </span>
                      <span
                        data-testid="chat-header-approved-role"
                        data-role-look={resolveRoleStyle(myRole, groupRoleStyles)}
                        className={`gc-role-text gc-role-text--${resolveRoleStyle(myRole, groupRoleStyles)}`}
                      >
                        {myRole}
                      </span>
                      {isGroupOrganizer && groupPlanSummary.pendingRoleRequests > 0
                        ? ` · ${groupPlanSummary.pendingRoleRequests} pending`
                        : ''}
                    </>
                  ) : (
                    <>
                      <span>{onlineText} · </span>
                      <span>
                        {groupChatRoleSubtitle({
                          myRole,
                          myPendingRole,
                          isOrganizer: isGroupOrganizer,
                          pendingCount: groupPlanSummary.pendingRoleRequests,
                        })}
                      </span>
                    </>
                  );
                })()
              ) : myRole ? (
                `Your role: ${myRole}`
              ) : (
                'Add your role'
              )}
            </button>
          ) : null}
        </div>

        <div className="flex shrink-0 gap-1">
          {tripActions.canInviteToTrip && (
            <Button variant="ghost" size="icon" className="gc-press h-9 w-9 shrink-0 text-muted-foreground hover:text-primary" aria-label="Invite travelers" onClick={() => setTripInviteOpen(true)}>
              <UserPlus className="w-5 h-5" />
            </Button>
          )}
          {tripActions.canAddToSubchat && (
            <Button variant="ghost" size="icon" className="gc-press h-9 w-9 shrink-0 text-muted-foreground hover:text-primary" aria-label="Add to sub chat" onClick={() => setSubchatAddOpen(true)}>
              <UserPlus className="w-5 h-5" />
            </Button>
          )}
          {canAddGroupMembers && (
            <Button variant="ghost" size="icon" className="gc-press h-9 w-9 shrink-0 text-muted-foreground hover:text-primary" aria-label="Add people" data-testid="group-add-people-btn" onClick={() => setGroupAddOpen(true)}>
              <UserPlus className="w-5 h-5" />
            </Button>
          )}
          {canAddToGroupSubchat && (
            <Button variant="ghost" size="icon" className="gc-press h-9 w-9 shrink-0 text-muted-foreground hover:text-primary" aria-label="Add to sub chat" onClick={() => setGroupSubchatAddOpen(true)}>
              <UserPlus className="w-5 h-5" />
            </Button>
          )}
          {isRegularGroupChat && (
            <Button
              variant={showGroupPlan ? 'secondary' : 'ghost'}
              size="icon"
              className="gc-press relative h-9 w-9 shrink-0 text-muted-foreground hover:text-primary"
              aria-label="Group plan"
              data-testid="group-plan-toggle"
              onClick={() => setShowGroupPlan((v) => !v)}
            >
              <ClipboardList className="w-5 h-5" />
              {(groupPlanSummary.totalItems > 0 || (isGroupOrganizer && groupPlanSummary.totalPendingApprovals > 0)) && (
                <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-primary" />
              )}
            </Button>
          )}
          {travelTripId && (
            <Button variant="outline" className="min-h-11 shrink-0 px-3" aria-label="Trip plan & budget" onClick={() => navigate(`/travel?trip=${travelTripId}`)}>
              <span className="sm:hidden">Trip</span>
              <span className="hidden sm:inline">Trip plan & budget</span>
            </Button>
          )}
          {isProjectChat && (
            <Button 
              variant="ghost" 
              size="icon" 
              className="text-muted-foreground hover:text-primary"
              aria-label="Project details"
              onClick={() => setShowProjectInfo(!showProjectInfo)}
            >
              <Info className="w-5 h-5" />
            </Button>
          )}
          <ClickDropdownMenu
            trigger={
              <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0 text-muted-foreground" aria-label="Chat options">
                <MoreVertical className="w-5 h-5" />
              </Button>
            }
          >
            <DropdownMenuContent align="end" className="z-[80] bg-card border-border">
              {otherUserId && conversation?.type === 'direct' && (
                <DropdownMenuItem onClick={() => navigate(`/profile/${otherUserId}`)}>
                  View profile
                </DropdownMenuItem>
              )}
              {isParticipant && (
                <DropdownMenuItem 
                  onClick={() => {
                    toggleMute.mutate({ conversationId, muted: !isMuted });
                    toast.success(isMuted ? 'Notifications unmuted' : 'Notifications muted');
                  }}
                >
                  {isMuted ? 'Unmute notifications' : 'Mute notifications'}
                </DropdownMenuItem>
              )}
              {isRegularGroupChat && (
                <DropdownMenuItem onClick={() => setShowGroupPlan((v) => !v)}>
                  {showGroupPlan ? 'Hide group plan' : 'Group plan'}
                </DropdownMenuItem>
              )}
      {canSetBackground && (
                <DropdownMenuItem onClick={() => setBackgroundOpen(true)} data-testid="chat-background-menu-item">
                  Chat background
                </DropdownMenuItem>
              )}
              {canSetGroupPhoto && (
                <DropdownMenuItem onClick={() => setGroupPhotoFor(conversationId)} data-testid="group-photo-menu-item">
                  Group photo
                </DropdownMenuItem>
              )}
              {conversation?.type === 'group' && (
                <DropdownMenuItem onClick={() => openMembers(false)}>
                  Members and roles
                </DropdownMenuItem>
              )}
              {canAddGroupMembers && (
                <DropdownMenuItem onClick={() => setGroupAddOpen(true)}>
                  Add people
                </DropdownMenuItem>
              )}
              {canAddToGroupSubchat && (
                <DropdownMenuItem onClick={() => setGroupSubchatAddOpen(true)}>
                  Add to sub chat
                </DropdownMenuItem>
              )}
              {canCreateGroupSubchat && (
                <DropdownMenuItem onClick={() => setGroupSubchatOpen(true)}>
                  New sub chat
                </DropdownMenuItem>
              )}
              {isProjectChat && isParticipant && !isSubgroup && (
                <DropdownMenuItem onClick={() => setSubgroupOpen(true)}>
                  New subgroup
                </DropdownMenuItem>
              )}
              {tripActions.canInviteToTrip && (
                <DropdownMenuItem onClick={() => setTripInviteOpen(true)}>
                  Invite travelers
                </DropdownMenuItem>
              )}
              {tripActions.canAddToSubchat && (
                <DropdownMenuItem onClick={() => setSubchatAddOpen(true)}>
                  Add to sub chat
                </DropdownMenuItem>
              )}
              {tripActions.canCreateSubchat && (
                <DropdownMenuItem onClick={() => setTripSubchatOpen(true)}>
                  New sub chat
                </DropdownMenuItem>
              )}
              {isSubgroup && isParticipant && (
                <DropdownMenuItem onClick={() => {
                  setSelectingShare((current) => !current);
                  setShareIds([]);
                }}>
                  {selectingShare ? 'Cancel share' : 'Share to main chat'}
                </DropdownMenuItem>
              )}
              {tripActions.canDirectLeave && !(isRegularGroupChat && isSubgroup) && (
                <DropdownMenuItem 
                  className="text-destructive"
                  onClick={() => {
                    leaveConversation.mutate(conversationId, {
                      onSuccess: () => {
                        onBack();
                      }
                    });
                  }}
                >
                  <LogOut className="w-4 h-4 mr-2" />
                  Leave group
                </DropdownMenuItem>
              )}
              {tripActions.mustLeaveViaTripPlanner && travelTripId && (
                <DropdownMenuItem onClick={() => navigate(`/travel?trip=${travelTripId}`)}>
                  <LogOut className="w-4 h-4 mr-2" />
                  Leave trip in planner
                </DropdownMenuItem>
              )}
              {isRegularGroupChat && isSubgroup && isParticipant && user && (
                <DropdownMenuItem
                  className="text-destructive"
                  onClick={async () => {
                    try {
                      await callRpc('group_chat_subchat_remove', { p_chat: conversationId, p_user: user.id });
                      await Promise.all(
                        [['conversations'], ['group-chat-subchats']].map((queryKey) =>
                          queryClient.invalidateQueries({ queryKey }),
                        ),
                      );
                      toast.success('You left the sub chat');
                      onBack();
                    } catch (e) {
                      toast.error(e instanceof Error ? e.message : 'Could not leave sub chat');
                    }
                  }}
                >
                  <LogOut className="w-4 h-4 mr-2" />
                  Leave sub chat
                </DropdownMenuItem>
              )}
              {tripActions.canLeaveSubchat && user && (
                <DropdownMenuItem
                  className="text-destructive"
                  onClick={async () => {
                    try {
                      await discovery.tripSubchatRemove(conversationId, user.id);
                      await Promise.all(
                        [['conversations'], ['trip-subchats'], ['trip-board']].map((queryKey) =>
                          queryClient.invalidateQueries({ queryKey }),
                        ),
                      );
                      toast.success('You left the sub chat');
                      onBack();
                    } catch (e) {
                      toast.error(e instanceof Error ? e.message : 'Could not leave sub chat');
                    }
                  }}
                >
                  <LogOut className="w-4 h-4 mr-2" />
                  Leave sub chat
                </DropdownMenuItem>
              )}
              {otherUserId && conversation?.type === 'direct' && (
                <DropdownMenuItem 
                  className="text-destructive"
                  onClick={() => {
                    blockUser.mutate(otherUserId, {
                      onSuccess: () => {
                        onBack();
                      }
                    });
                  }}
                >
                  Block user
                </DropdownMenuItem>
              )}
              {otherUserId && conversation?.type === 'direct' && (
                <DropdownMenuItem onClick={() => setReportProfileId(otherUserId)}>
                  <Flag className="w-4 h-4 mr-2" />
                  Report profile
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </ClickDropdownMenu>
        </div>
      </div>

      <ListeningStrip participantIds={conversation?.participants?.map((p) => p.user_id) ?? []} />

      {/* Presence Bar for Project & Standalone Group Chats */}
      {(isProjectChat || isRegularGroupChat) && conversation?.participants && conversation.participants.length > 0 && (
        <div className="ether-project-panel flex items-center gap-1.5 px-4 py-2 border-b border-border/30 bg-card/20 overflow-x-auto">
          {conversation.participants.map(p => (
            <div key={p.user_id} className="relative shrink-0">
              <Avatar className="w-7 h-7">
                <AvatarImage src={p.profile?.avatar_url || undefined} />
                <AvatarFallback className="text-[10px] bg-muted">
                  {p.profile?.display_name?.charAt(0)?.toUpperCase() || '?'}
                </AvatarFallback>
              </Avatar>
              <OnlineIndicator
                isOnline={isOnline(p.user_id)}
                size="sm"
                showOffline
                className="absolute -bottom-0.5 -right-0.5"
              />
            </div>
          ))}
        </div>
      )}

      {/* Project Command Center */}
      {isProjectChat && projectChatData && (
        <div className="ether-project-panel">
          <ProjectCommandCenter project={projectChatData} isOwner={isOwner} />
        </div>
      )}

      {showChips && (
        <div className="flex gap-2 overflow-x-auto border-b border-border px-4 py-2">
          {isSubgroup && conversation?.parent_conversation_id && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gc-press mono-label h-8 rounded-full border-border px-3 text-[10px]"
              onClick={() => navigate(`/messages?chat=${conversation.parent_conversation_id}`)}
            >
              Main chat
            </Button>
          )}
          {chips.map((subgroup) => (
            <Button
              key={subgroup.id}
              type="button"
              size="sm"
              variant={subgroup.id === conversationId ? 'default' : 'outline'}
              className="gc-press mono-label h-8 rounded-full px-3 text-[10px]"
              onClick={() => navigate(`/messages?chat=${subgroup.id}`)}
            >
              {subgroup.name || 'Subgroup'}
            </Button>
          ))}
        </div>
      )}

      {!isParticipant && isProjectChat && (
        <p className="mono-label border-b border-border px-4 py-2 text-[9px] text-muted-foreground">
          You can read this chat as the project owner.
        </p>
      )}
      {!isParticipant && !isProjectChat && isTripOrganizer && (
        <p className="mono-label border-b border-border px-4 py-2 text-[9px] text-muted-foreground">
          You can read this sub chat as the trip organizer.
        </p>
      )}
      {!isParticipant && isRegularGroupChat && isGroupOrganizer && (
        <p
          data-testid="group-oversight-banner"
          className="mono-label border-b border-border px-4 py-2 text-[9px] text-muted-foreground"
        >
          You can read this sub chat as a group organizer.
        </p>
      )}
      {isRegularGroupChat && (
        <div className="ether-project-panel">
          <GroupChatPlanPanel
            me={user?.id}
            isOrganizer={isGroupOrganizer}
            canEdit={isParticipant || isGroupOrganizer}
            expanded={showGroupPlan}
            onToggleExpanded={() => setShowGroupPlan((v) => !v)}
            people={Object.fromEntries(
              (groupRootChat?.participants || conversation?.participants || []).map((p) => [
                p.user_id,
                p.profile?.display_name || 'Member',
              ]),
            )}
            participants={groupRootChat?.participants || conversation?.participants || []}
            details={groupPlan.details}
            items={groupPlan.items}
            signedUrls={groupPlan.signedUrls}
            openRoles={groupPlan.openRoles}
            roleRequests={groupPlan.roleRequests}
            roleStyles={groupRoleStyles}
            pendingRoleCount={groupPlanSummary.pendingRoleRequests}
            onOpenRoles={() => openMembers(false)}
            onSaveDetails={(patch) => groupPlan.saveDetails.mutate(patch)}
            savingDetails={groupPlan.saveDetails.isPending}
            onAddBoardItem={(row) => groupPlan.addBoardItem.mutate(row)}
            onUploadMoodboard={(file, caption, forceType) =>
              groupPlan.uploadMoodboardAsset.mutate({ file, caption, forceType })
            }
            onAddMoodboardLink={(url, title) => groupPlan.addMoodboardLink.mutate({ url, title })}
            uploadingPhoto={groupPlan.uploadMoodboardAsset.isPending}
            onUpdateItem={(id, patch) => groupPlan.updateBoardItem.mutate({ id, patch })}
            onDeleteItem={(id) => groupPlan.deleteBoardItem.mutate(id)}
            onCreateRole={(input) => groupPlan.createRole.mutate(input)}
            onDeleteRole={(roleId) => groupPlan.deleteRole.mutate(roleId)}
            onApplyForRole={(roleId) => groupPlan.applyForRole.mutate(roleId)}
            onCancelRoleRequest={(requestId) => groupPlan.cancelRoleRequest.mutate(requestId)}
            onReviewRoleRequest={(requestId, approve, style) =>
              groupPlan.reviewRoleRequest.mutate({ requestId, approve, style })
            }
            busy={
              groupPlan.addBoardItem.isPending ||
              groupPlan.updateBoardItem.isPending ||
              groupPlan.deleteBoardItem.isPending ||
              groupPlan.addMoodboardLink.isPending ||
              groupPlan.createRole.isPending ||
              groupPlan.deleteRole.isPending ||
              groupPlan.applyForRole.isPending ||
              groupPlan.cancelRoleRequest.isPending ||
              groupPlan.reviewRoleRequest.isPending
            }
          />
        </div>
      )}

      {isSubgroup && travelTripId && (
        <TripSubchatTasks
          tripId={travelTripId}
          subchatId={conversationId}
          organizer={isTripOrganizer}
          people={Object.fromEntries((parentConversation?.participants || conversation?.participants || []).map((p) => [p.user_id, p.profile?.display_name || 'Member']))}
          subchats={tripSubchats}
          canEdit={isParticipant || isTripOrganizer}
        />
      )}

      {/* Messages */}
      <div className="chat-bg-frame relative flex min-h-0 flex-1 flex-col">
      {activeBackground && (
        <div className="chat-bg-layer" aria-hidden="true" data-testid="chat-background-layer">
          <div
            className="chat-bg-image"
            data-blur={activeBackground.blur ? 'true' : undefined}
            style={
              activeBackground.kind === 'photo' && activeBackground.imageUrl
                ? { backgroundImage: `url("${activeBackground.imageUrl}")` }
                : { background: presetCss(activeBackground.preset) ?? undefined }
            }
          />
          <div className="chat-bg-scrim" style={{ '--chat-bg-dim': String(activeBackground.dim) } as React.CSSProperties} />
        </div>
      )}
      <div ref={messagesListRef} data-testid="chat-message-list" className="relative z-[1] min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-2 pb-1">
        {isLoading ? (
          <div className="flex items-center justify-center h-full">
            <div className="animate-spin w-8 h-8 border-2 border-primary border-t-transparent rounded-full" />
          </div>
        ) : messages.length === 0 && chatBackground.events.length === 0 && (inviteJoins.data ?? []).length === 0 ? (
          <div className="flex items-center justify-center h-full text-muted-foreground text-center">
            <div data-testid="chat-empty">
              <p className="text-lg mb-2">No messages yet</p>
              <p className="text-sm">Send a message to start the conversation</p>
            </div>
          </div>
        ) : (
          groupMessagesByDate().map(group => (
            <div key={group.date}>
              {/* Date Header */}
              <div className="flex items-center justify-center my-3">
                <span className="mono-label rounded-full border border-border px-3 py-1 text-[10px] text-muted-foreground">
                  {dayDividerLabel(group.entries[0].at)}
                </span>
              </div>

              {/* Messages. space-y-2 on this wrap keeps bubbles tight and does not pad the list end. */}
              <div className="space-y-2">
              <AnimatePresence>
                {group.entries.map((entry) => {
                  if (entry.kind === 'invite') {
                    const who = entry.join.user_id === user?.id ? 'You' : (entry.join.display_name || 'Someone');
                    return (
                      <div key={`invite-${entry.join.id}`} className="flex justify-center py-1" data-testid="chat-invite-system-line">
                        <span className="chat-bg-system">{who} joined via invite link</span>
                      </div>
                    );
                  }
                  if (entry.kind === 'event') {
                    const ev = entry.event;
                    const actor = ev.actor_name || conversation?.participants?.find((p) => p.user_id === ev.actor_id)?.profile?.display_name || 'Someone';
                    return (
                      <div key={`bg-${ev.id}`} className="flex justify-center py-1" data-testid="chat-background-system-line">
                        <span className="chat-bg-system">{backgroundEventText(ev.action, actor, ev.actor_id === user?.id)}</span>
                      </div>
                    );
                  }
                  const msg = entry.message;
                  const isOwn = msg.sender_id === user?.id;
                  const isRead = msg.read_by && msg.read_by.length > 0;
                  const senderParticipant = conversation?.participants?.find(p => p.user_id === msg.sender_id);
                  const senderRole = senderParticipant ? getParticipantRole(senderParticipant) : null;

                  return (
                    <motion.div
                      key={msg.id}
                      data-message-id={msg.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className={`flex rounded-[20px] transition-colors duration-500 ${highlightId === msg.id ? 'bg-primary/15' : ''} ${isOwn ? 'justify-end' : 'justify-start'}`}
                    >
                      <div className={`flex gap-2.5 max-w-[86%] ${isOwn ? 'flex-row-reverse' : ''}`}>
                        {!isOwn && (
                          <Avatar className="w-9 h-9 shrink-0">
                            <AvatarImage src={msg.profile?.avatar_url || undefined} />
                            <AvatarFallback className="bg-muted text-muted-foreground text-xs">
                              {msg.profile?.display_name?.charAt(0).toUpperCase() || '?'}
                            </AvatarFallback>
                          </Avatar>
                        )}

                        <div className={`group flex flex-col ${isOwn ? 'items-end' : 'items-start'}`}>
                          {/* Sender name with role for group chats */}
                          {conversation?.type === 'group' && (senderRole || !isOwn) && (
                            <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 mb-1 max-w-full ${isOwn ? 'justify-end' : ''}`}>
                              {!isOwn && (
                                <span className="chat-bg-name max-w-full truncate text-[13px] font-medium text-foreground">
                                  {msg.profile?.display_name || conversation?.participants?.find(p => p.user_id === msg.sender_id)?.profile?.display_name || 'Member'}
                                </span>
                              )}
                              {senderRole && (
                                styledRoles ? (
                                  <RolePill look={resolveRoleStyle(senderRole, groupRoleStyles)}>{senderRole}</RolePill>
                                ) : (
                                  <Badge variant="outline" className="mono-label min-h-4 border-border py-0.5 leading-tight text-[9px]">
                                    {senderRole}
                                  </Badge>
                                )
                              )}
                              {selectingShare && (
                                <input
                                  type="checkbox"
                                  checked={shareIds.includes(msg.id)}
                                  onChange={() => toggleShare(msg.id)}
                                  aria-label="Share this message"
                                />
                              )}
                            </div>
                          )}
                          
                          {(() => {
                            const reply = resolveReply(msg.reply_to_id, loadedById, user?.id);
                            if (!reply) return null;
                            if (reply.kind === 'missing') {
                              return (
                                <div data-testid="reply-quote" className="mb-1 max-w-full rounded-[12px] border-l-2 border-border bg-muted/30 px-3 py-2 text-[13px] italic text-muted-foreground">
                                  {REPLY_MISSING_TEXT}
                                </div>
                              );
                            }
                            return (
                              <button
                                type="button"
                                data-testid="reply-quote"
                                onClick={() => jumpToMessage(reply.id)}
                                aria-label={`Show the message from ${reply.author} this replies to`}
                                className="mb-1 block max-w-full touch-manipulation rounded-[12px] border-l-2 border-primary bg-muted/40 px-3 py-2 text-left"
                              >
                                <span className="block text-[12px] font-semibold text-foreground/80">{reply.author}</span>
                                <span className="line-clamp-2 text-[14px] leading-snug text-muted-foreground">{reply.text}</span>
                              </button>
                            );
                          })()}

                          {msg.share && msg.share.kind !== 'story' && (
                            <div className="mb-1">
                              <SharedContentCard share={msg.share} />
                            </div>
                          )}

                          {/* Media */}
                          {msg.media_type === 'image' && (() => {
                            const photos = messagePhotos(msg);
                            if (!photos.length) return null;
                            if (photos.length === 1) {
                              return (
                                <button
                                  type="button"
                                  aria-label="Open photo"
                                  onClick={() => setViewer({ photos, index: 0 })}
                                  className="mb-1 block touch-manipulation overflow-hidden rounded-xl"
                                >
                                  <img
                                    src={photos[0]}
                                    alt=""
                                    className="max-h-[320px] w-[min(72vw,300px)] rounded-xl bg-muted object-contain"
                                  />
                                </button>
                              );
                            }
                            const grid = photoGrid(photos);
                            return (
                              <div
                                data-testid="message-photo-grid"
                                className="mb-1 grid w-[min(72vw,300px)] grid-cols-2 gap-1 overflow-hidden rounded-xl"
                              >
                                {grid.tiles.map((tile) => {
                                  const last = grid.more > 0 && tile.index === grid.tiles.length - 1;
                                  // Three photos: the first runs the full width on top.
                                  const wide = photos.length === 3 && tile.index === 0;
                                  return (
                                    <button
                                      key={tile.index}
                                      type="button"
                                      aria-label={last ? `Open photos, ${grid.more} more` : `Open photo ${tile.index + 1} of ${photos.length}`}
                                      onClick={() => setViewer({ photos, index: tile.index })}
                                      className={`relative touch-manipulation overflow-hidden bg-muted ${wide ? 'col-span-2 aspect-[2/1]' : 'aspect-square'}`}
                                    >
                                      <img src={tile.url} alt="" loading="lazy" className="h-full w-full object-cover" />
                                      {last && (
                                        <span className="absolute inset-0 flex items-center justify-center bg-black/55 text-[20px] font-semibold text-white">
                                          +{grid.more}
                                        </span>
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            );
                          })()}
                          {msg.media_url && msg.media_type !== 'image' && (
                            <div className="mb-1 rounded-xl overflow-hidden">
                              {msg.media_type === 'video' && (
                                <video preload="metadata"
                                  src={msg.media_url}
                                  controls
                                  playsInline
                                  className="max-h-[320px] w-[min(72vw,300px)] rounded-xl bg-black object-contain"
                                />
                              )}
                              {msg.media_type === 'audio' && (
                                <audio src={msg.media_url} controls className="max-w-[250px]" />
                              )}
                            </div>
                          )}

                          {/* Project/event invite card (direct chats; the text is the fallback) */}
                          {msg.shared_invite_id ? (
                            <InviteCard inviteId={msg.shared_invite_id} />
                          ) : (() => {
                            const shared = splitShareMessage(msg.content);
                            const note = shared.card || shared.listen ? shared.note : msg.content;
                            return (
                              <>
                                {shared.card && <ShareCardBubble card={shared.card} />}
                                {shared.listen && <ListenCardBubble card={shared.listen} />}
                                {note && (
                                  <div
                                    data-testid="message-bubble"
                                    {...(isParticipant ? longPress(msg.id) : {})}
                                    data-held={menuFor === msg.id ? 'true' : undefined}
                                    className={`gc-hold select-none [-webkit-touch-callout:none] px-4 py-3 ${
                                      isOwn
                                        ? 'rounded-[18px] rounded-br-[6px] bg-gradient-to-br from-[#FFD6E8] to-[#FF9FC8] text-[#0A0A0A]'
                                        : 'file-panel rounded-[18px] rounded-bl-[6px] px-4 py-3 text-foreground'
                                    }`}
                                  >
                                    <p className="text-[16px] leading-[1.4] whitespace-pre-wrap break-words">{note}</p>
                                  </div>
                                )}
                              </>
                            );
                          })()}
                          {msg.share?.kind === 'story' && (
                            <div className="mt-1">
                              <SharedContentCard share={msg.share} compact />
                            </div>
                          )}

                          {/* Reactions */}
                          {(() => {
                            const chips = reactionsByMessage.get(msg.id);
                            if (!chips?.length) return null;
                            return (
                              <div data-testid="reaction-chips" className={`mt-1.5 flex flex-wrap gap-1.5 ${isOwn ? 'justify-end' : ''}`}>
                                {chips.map((chip) => (
                                  <button
                                    key={chip.emoji}
                                    type="button"
                                    disabled={!isParticipant}
                                    aria-pressed={chip.mine}
                                    aria-label={reactionChipLabel(chip)}
                                    onClick={() => react(msg.id, chip.emoji)}
                                    className={`flex h-9 min-w-11 touch-manipulation items-center justify-center gap-1 rounded-full border px-2.5 text-[15px] leading-none transition-colors disabled:opacity-100 ${
                                      chip.mine ? 'border-primary bg-primary/15 text-foreground' : 'border-border bg-muted/40 text-foreground'
                                    }`}
                                  >
                                    <span aria-hidden="true">{chip.emoji}</span>
                                    <span className="mono-label text-[12px] text-muted-foreground">{chip.count}</span>
                                  </button>
                                ))}
                              </div>
                            );
                          })()}

                          {/* Time & Read Receipt */}
                          <div className={`mt-0.5 flex items-center gap-0.5 ${isOwn ? 'justify-end' : ''}`}>
                            <span className="chat-bg-meta mono-label px-1 text-[10px] text-muted-foreground">
                              {formatMessageTime(new Date(msg.created_at))}
                            </span>
                            {isOwn && (
                              <span className="text-muted-foreground">
                                {isRead ? (
                                  <CheckCheck className="h-3.5 w-3.5 text-primary" />
                                ) : (
                                  <Check className="h-3.5 w-3.5" />
                                )}
                              </span>
                            )}
                            {isParticipant && (
                              <ClickDropdownMenu
                                open={menuFor === msg.id}
                                onOpenChange={(open) => setMenuFor(open ? msg.id : null)}
                                trigger={
                                  <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground" aria-label="Message options">
                                    <MoreHorizontal className="h-3.5 w-3.5" />
                                  </Button>
                                }
                              >
                                <DropdownMenuContent align={isOwn ? 'end' : 'start'} collisionPadding={12} className="min-w-44 max-w-[calc(100vw-24px)]">
                                  <div role="group" aria-label="React" data-testid="reaction-picker" className="flex items-center justify-between gap-0.5 px-1 pb-1">
                                    {REACTION_EMOJI.map((emoji) => {
                                      const mine = reactionsByMessage.get(msg.id)?.some((chip) => chip.emoji === emoji && chip.mine) ?? false;
                                      return (
                                        <DropdownMenuItem
                                          key={emoji}
                                          aria-label={mine ? `Remove ${REACTION_LABEL[emoji]}` : `React with ${REACTION_LABEL[emoji]}`}
                                          onSelect={() => react(msg.id, emoji)}
                                          className={`h-10 w-10 sm:h-11 sm:w-11 justify-center rounded-full p-0 text-[20px] sm:text-[22px] ${mine ? 'bg-primary/20' : ''}`}
                                        >
                                          <span aria-hidden="true">{emoji}</span>
                                        </DropdownMenuItem>
                                      );
                                    })}
                                  </div>
                                  <DropdownMenuItem
                                    className="min-h-11 gap-2 text-[15px]"
                                    onSelect={() => setReplyTo({ id: msg.id, author: replyAuthor(msg, user?.id), text: replySnippet(msg) })}
                                  >
                                    <Reply className="h-4 w-4" />
                                    Reply
                                  </DropdownMenuItem>
                                  {msg.content && (
                                    <DropdownMenuItem
                                      className="min-h-11 gap-2 text-[15px]"
                                      onSelect={() => {
                                        const shared = splitShareMessage(msg.content);
                                        navigator.clipboard?.writeText((shared.card || shared.listen ? shared.note : msg.content) ?? '').then(
                                          () => toast.success('Copied'),
                                          () => toast.error('Could not copy'),
                                        );
                                      }}
                                    >
                                      <Copy className="h-4 w-4" />
                                      Copy text
                                    </DropdownMenuItem>
                                  )}
                                  {isOwn && (
                                    <DropdownMenuItem
                                      className="min-h-11 gap-2 text-[15px] text-destructive focus:text-destructive"
                                      onSelect={() => deleteMessage.mutate(msg.id)}
                                    >
                                      <Trash2 className="h-4 w-4" />
                                      Unsend
                                    </DropdownMenuItem>
                                  )}
                                </DropdownMenuContent>
                              </ClickDropdownMenu>
                            )}
                            {!isOwn && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-6 w-6 text-muted-foreground"
                                aria-label="Report message"
                                onClick={() => setReportMessageId(msg.id)}
                              >
                                <Flag className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </div>

                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
              </div>
            </div>
          ))
        )}

        {/* Typing Indicator */}
        <AnimatePresence>
          {typingUsers.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              className="mt-2 flex gap-2"
            >
              <Avatar className="w-9 h-9">
                <AvatarImage src={typingUsers[0]?.profile?.avatar_url || undefined} />
                <AvatarFallback className="bg-muted text-muted-foreground text-xs">
                  {typingUsers[0]?.profile?.display_name?.charAt(0) || '?'}
                </AvatarFallback>
              </Avatar>
              <div className="file-panel rounded-[18px] rounded-bl-[6px] px-4 py-3">
                <div className="flex gap-1">
                  <span className="w-2 h-2 bg-muted-foreground rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-2 h-2 bg-muted-foreground rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-2 h-2 bg-muted-foreground rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div ref={messagesEndRef} />
      </div>
      </div>

      {selectingShare && (
        <div className="tab-bar flex items-center justify-between gap-3 border-t border-border px-4 py-3">
          <span className="mono-label text-[10px] text-muted-foreground">{shareIds.length} selected</span>
          <Button type="button" size="sm" className="rounded-[14px]" onClick={shareToMain} disabled={sharing || shareIds.length === 0}>
            {sharing ? 'Sharing...' : 'Share to main chat'}
          </Button>
        </div>
      )}

      {isParticipant ? (
        <MessageComposer 
          onSend={handleSend} 
          onTyping={setTypingIndicator}
          isSending={sendMessage.isPending}
          replyTo={replyTo}
          onCancelReply={() => setReplyTo(null)}
        />
      ) : null}
      {projectId && !isSubgroup && (
        <CreateSubgroupDialog
          open={subgroupOpen}
          onOpenChange={setSubgroupOpen}
          projectId={projectId}
          mainConversationId={conversationId}
          members={conversation?.participants || []}
          onCreated={(id) => navigate(`/messages?chat=${id}`)}
        />
      )}
      {travelTripId && !isSubgroup && (
        <NewTripSubchatDialog
          open={tripSubchatOpen}
          onOpenChange={setTripSubchatOpen}
          tripId={travelTripId}
          travelers={(conversation?.participants || []).map((p) => ({
            user_id: p.user_id,
            display_name: p.profile?.display_name || 'Member',
            role: p.project_role_name ?? null,
          }))}
          onCreated={(id) => navigate(`/messages?chat=${id}`)}
          onInviteClick={tripActions.canInviteToTrip ? () => setTripInviteOpen(true) : undefined}
        />
      )}
      {travelTripId && tripActions.canInviteToTrip && (
        <TripInviteDialog
          open={tripInviteOpen}
          onOpenChange={setTripInviteOpen}
          tripId={travelTripId}
          memberIds={(conversation?.participants || []).map((p) => p.user_id)}
        />
      )}
      {travelTripId && tripActions.canAddToSubchat && (
        <AddSubchatMembersDialog
          open={subchatAddOpen}
          onOpenChange={setSubchatAddOpen}
          subchatId={conversationId}
          subchatName={conversation?.name}
          tripTravelers={(parentConversation?.participants || []).map((p) => ({
            user_id: p.user_id,
            display_name: p.profile?.display_name || 'Member',
            role: p.project_role_name ?? null,
          }))}
          currentMemberIds={(conversation?.participants || []).map((p) => p.user_id)}
        />
      )}
      {isRegularGroupChat && groupRootId && (
        <>
          <AddGroupMembersDialog
            open={groupAddOpen}
            onOpenChange={setGroupAddOpen}
            conversationId={groupRootId}
            existingMemberIds={(groupRootChat?.participants || conversation?.participants || []).map((p) => p.user_id)}
          />
          <NewGroupSubchatDialog
            open={groupSubchatOpen}
            onOpenChange={setGroupSubchatOpen}
            parentConversationId={groupRootId}
            members={groupRootChat?.participants || conversation?.participants || []}
            onCreated={(id) => navigate(`/messages?chat=${id}`)}
          />
          {isSubgroup && (
            <AddGroupSubchatMembersDialog
              open={groupSubchatAddOpen}
              onOpenChange={setGroupSubchatAddOpen}
              subchatId={conversationId}
              subchatName={conversation?.name}
              parentConversationId={groupRootId}
              parentMembers={groupRootChat?.participants || []}
              currentMemberIds={(conversation?.participants || []).map((p) => p.user_id)}
            />
          )}
        </>
      )}
      {conversation?.type === 'group' && (
        <ChatMembersSheet
          open={membersOpen}
          onOpenChange={setMembersOpen}
          conversationId={conversationId}
          members={conversation.participants || []}
          me={user?.id}
          boss={canSetAnyRole}
          bossIds={[conversation.created_by, tripOrganizerId, ...groupOrganizerIds].filter((id): id is string => !!id)}
          editSelf={editMyRole && isParticipant}
          subchat={
            travelTripId && isSubgroup
              ? { openerId: conversation.created_by, organizerId: tripOrganizerId }
              : isRegularGroupChat && isSubgroup
                ? { openerId: conversation.created_by, organizerId: groupRootChat?.created_by }
                : undefined
          }
          subchatRemoveRpc={isRegularGroupChat ? 'group_chat_subchat_remove' : 'creative_trip_subchat_remove'}
          onLeft={onBack}
          onAddPeople={
            tripActions.canInviteToTrip
              ? () => setTripInviteOpen(true)
              : tripActions.canAddToSubchat
                ? () => setSubchatAddOpen(true)
                : canAddGroupMembers
                  ? () => setGroupAddOpen(true)
                  : canAddToGroupSubchat
                    ? () => setGroupSubchatAddOpen(true)
                    : undefined
          }
          addPeopleLabel={
            tripActions.canInviteToTrip
              ? 'Invite travelers'
              : tripActions.canAddToSubchat || canAddToGroupSubchat
                ? 'Add to sub chat'
                : 'Add people'
          }
          requireRoleApproval={isRegularGroupChat}
          creatorId={isRegularGroupChat ? (groupRootChat?.created_by ?? null) : null}
          roleRequests={isRegularGroupChat ? groupPlan.roleRequests : []}
          onRequestRole={(title) => groupPlan.requestRole.mutate(title)}
          onCancelRoleRequest={(id) => groupPlan.cancelRoleRequest.mutate(id)}
          onReviewRoleRequest={(requestId, approve, style) => groupPlan.reviewRoleRequest.mutate({ requestId, approve, style })}
          roleStyles={groupRoleStyles}
          onSetRoleStyle={(title, style) => groupPlan.setRoleStyle.mutate({ title, style })}
          onSetCoOrganizer={(userId, promote) => groupPlan.setCoOrganizer.mutate({ userId, promote })}
          onInviteLink={canAddGroupMembers ? () => setInviteLinkOpen(true) : undefined}
          inviteRequests={inviteRequests.data ?? []}
          onReviewInvite={(requestId, approve) => {
            void callRpc('group_chat_invite_review', { p_request: requestId, p_approve: approve })
              .then(() => {
                void inviteRequests.refetch();
                void inviteJoins.refetch();
              })
              .catch((err: Error) => toast.error(err.message));
          }}
          onRemoveMember={canAddGroupMembers ? (userId) => {
            void callRpc('group_chat_remove_member', { p_conversation: conversationId, p_user: userId })
              .then(() => {
                void queryClient.invalidateQueries({ queryKey: ['conversation', conversationId] });
                void inviteRequests.refetch();
              })
              .catch((err: Error) => toast.error(err.message));
          } : undefined}
          busyAction={
            groupPlan.requestRole.isPending ||
            groupPlan.cancelRoleRequest.isPending ||
            groupPlan.reviewRoleRequest.isPending ||
            groupPlan.setCoOrganizer.isPending
          }
        />
      )}
              {canAddGroupMembers && groupRootId && (
        <GroupInviteSheet
          open={inviteLinkOpen}
          onOpenChange={setInviteLinkOpen}
          conversationId={groupRootId}
          chatName={conversation?.name || 'Group chat'}
        />
      )}
      {canSetBackground && (
        <ChatBackgroundDialog
          open={backgroundOpen}
          onOpenChange={setBackgroundOpen}
          api={chatBackground}
          isGroup={conversation?.type === 'group'}
        />
      )}
      {canSetGroupPhoto && conversation && (
        <GroupChatPhotoDialog
          key={conversation.id}
          open={groupPhotoFor === conversation.id}
          onOpenChange={(next) => setGroupPhotoFor(next ? conversation.id : null)}
          conversationId={conversation.id}
          name={getConversationName()}
          photoUrl={conversation.avatar_url || null}
        />
      )}
      <PhotoViewer photos={viewer?.photos ?? null} startIndex={viewer?.index ?? 0} onClose={() => setViewer(null)} />

      {reportMessageId && (
        <ReportDialog
          open
          onOpenChange={(open) => {
            if (!open) setReportMessageId(null);
          }}
          targetType="message"
          targetId={reportMessageId}
        />
      )}
      {reportProfileId && (
        <ReportDialog
          open
          onOpenChange={(open) => {
            if (!open) setReportProfileId(null);
          }}
          targetType="profile"
          targetId={reportProfileId}
        />
      )}
    </div>
  );
};

export default ChatView;
