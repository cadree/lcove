import { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { formatDistanceToNow } from 'date-fns';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Search, Plus, Users, MoreVertical, BellOff, Bell, MessageSquare, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useConversations } from '@/hooks/useConversations';
import { usePresence } from '@/hooks/usePresence';
import { supabase } from '@/integrations/supabase/client';
import { selectActiveNow, type ActiveNowProfile } from '@/lib/activeNow';
import { shotOnline, shotPeople, shotSessionEnabled } from '@/lib/shotSession';
import { messagePreview } from '@/lib/shareCard';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { ClickDropdownMenu } from '@/components/messages/ClickDropdownMenu';
import { Input } from '@/components/ui/input';
import { OnlineIndicator } from '@/components/ui/online-indicator';
import {
  DropdownMenuContent,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu';

interface ConversationListProps {
  selectedId: string | null;
  onSelect: (id: string) => void;
  onNewChat: () => void;
  onDeleteConversation?: (id: string) => void;
  /** Shown above the chats, e.g. quiet message requests. */
  beforeChats?: React.ReactNode;
}

function profilesOnConversations(
  conversations: { participants?: { user_id: string; profile?: { display_name: string | null; avatar_url: string | null } | null }[] }[],
): ActiveNowProfile[] {
  const rows: ActiveNowProfile[] = [];
  for (const conv of conversations) {
    for (const participant of conv.participants ?? []) {
      rows.push({
        user_id: participant.user_id,
        display_name: participant.profile?.display_name ?? null,
        avatar_url: participant.profile?.avatar_url ?? null,
      });
    }
  }
  return rows;
}

const ConversationList = ({ selectedId, onSelect, onNewChat, onDeleteConversation, beforeChats }: ConversationListProps) => {
  const { user } = useAuth();
  const { conversations, isLoading, toggleMute, deleteConversation, createDirectConversation } = useConversations();
  const { onlineUsers, isOnline: presenceOnline } = usePresence();
  const shot = shotSessionEnabled();
  const isOnline = (userId: string) => (shot ? shotOnline(userId) : presenceOnline(userId));
  const [search, setSearch] = useState('');
  const [openingId, setOpeningId] = useState<string | null>(null);

  const onlineUserIds = useMemo(() => {
    if (shot) return shotPeople.map((person) => person.user_id).filter((id) => shotOnline(id));
    return [...onlineUsers];
  }, [shot, onlineUsers]);

  const knownProfiles = useMemo(() => {
    const rows = profilesOnConversations(conversations);
    if (!shot) return rows;
    return [
      ...rows,
      ...shotPeople.map((person) => ({
        user_id: person.user_id,
        display_name: person.display_name,
        avatar_url: person.avatar_url,
      })),
    ];
  }, [conversations, shot]);

  const profileKey = useMemo(
    () => selectActiveNow({ onlineUserIds, selfId: user?.id }).map((person) => person.userId).sort().join(','),
    [onlineUserIds, user?.id],
  );

  const { data: fetchedProfiles = [] } = useQuery({
    queryKey: ['active-now-profiles', profileKey],
    enabled: !shot && profileKey.length > 0,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const ids = profileKey.split(',').filter(Boolean);
      const { data, error } = await supabase
        .from('profiles_public')
        .select('user_id, display_name, avatar_url')
        .in('user_id', ids);
      if (error) throw error;
      return (data ?? []).flatMap((row) =>
        row.user_id
          ? [{ user_id: row.user_id, display_name: row.display_name, avatar_url: row.avatar_url }]
          : [],
      );
    },
  });

  const activeNow = useMemo(
    () => selectActiveNow({
      onlineUserIds,
      selfId: user?.id,
      profiles: [...knownProfiles, ...fetchedProfiles],
    }),
    [onlineUserIds, user?.id, knownProfiles, fetchedProfiles],
  );

  const openActiveUser = async (userId: string) => {
    if (openingId) return;
    const existing = conversations.find((conv) => getOtherUserId(conv) === userId);
    if (existing) {
      onSelect(existing.id);
      return;
    }
    setOpeningId(userId);
    try {
      const conv = await createDirectConversation.mutateAsync(userId);
      onSelect(conv.id);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to start conversation');
    } finally {
      setOpeningId(null);
    }
  };

  const isConversationMuted = (conv: typeof conversations[0]) =>
    !!conv.participants?.find(p => p.user_id === user?.id)?.is_muted;

  const getOtherUserId = (conv: typeof conversations[0]) => {
    if (conv.type !== 'direct') return null;
    const otherParticipant = conv.participants?.find(p => p.user_id !== user?.id);
    return otherParticipant?.user_id || null;
  };

  const getConversationName = (conv: typeof conversations[0]) => {
    if (conv.type === 'group') return conv.name || 'Group';
    const otherParticipant = conv.participants?.find(p => p.user_id !== user?.id);
    return otherParticipant?.profile?.display_name || 'User';
  };

  const getConversationAvatar = (conv: typeof conversations[0]) => {
    if (conv.type === 'group') return conv.avatar_url;
    const otherParticipant = conv.participants?.find(p => p.user_id !== user?.id);
    return otherParticipant?.profile?.avatar_url;
  };

  const getLastMessagePreview = (conv: typeof conversations[0]) => {
    if (!conv.last_message) return 'No messages yet';
    if (conv.last_message.media_type === 'image') return '📷 Photo';
    if (conv.last_message.media_type === 'video') return '🎥 Video';
    if (conv.last_message.media_type === 'audio') return '🎵 Audio';
    const content = conv.last_message.content;
    const card = messagePreview(content);
    if (card) return card;
    if (typeof content === "string" && content.includes("ether-card:")) return "sent you something";
    return content || "Message";
  };

  const filteredConversations = conversations.filter(conv => {
    const name = getConversationName(conv).toLowerCase();
    return name.includes(search.toLowerCase());
  });

  if (!user) {
    return (
      <div className="h-full flex items-center justify-center text-muted-foreground">
        Please sign in to view messages
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="border-b border-border p-4">
        <div className="mb-3 flex items-start justify-between gap-2">
          <div>
            <p className="kicker">// Encrypted channel</p>
            <h1 className="ether-title text-[34px] text-foreground">Messages</h1>
          </div>
          <Button variant="ghost" size="icon" onClick={onNewChat} aria-label="New message">
            <Plus className="h-5 w-5" />
          </Button>
        </div>

        <div className="relative mb-3">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="SEARCH"
            aria-label="Search conversations"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-11 rounded-[14px] border-border bg-input pl-10 font-mono text-[12px] uppercase tracking-[0.14em]"
          />
        </div>

        <div>
            <p className="kicker mb-2">// Active now</p>
          {activeNow.length === 0 ? (
            <p className="pb-1 text-sm text-muted-foreground">Nobody is online</p>
          ) : (
          <div className="flex gap-3 overflow-x-auto pb-1 scrollbar-hide">
          {activeNow.map((person) => (
            <button
              key={person.userId}
              type="button"
              onClick={() => { void openActiveUser(person.userId); }}
              className="flex w-16 shrink-0 flex-col items-center gap-1"
            >
              <span className="relative rounded-full bg-[conic-gradient(from_140deg,#FF9FC8,#8B7CFF,#79C3CF,#FF9FC8)] p-[2px]">
                <Avatar className="h-14 w-14 rounded-full border-2 border-card">
                  <AvatarImage src={person.avatarUrl || undefined} />
                  <AvatarFallback className="rounded-full font-body text-sm font-extrabold">{person.displayName.charAt(0)}</AvatarFallback>
                </Avatar>
                <OnlineIndicator isOnline size="sm" className="absolute bottom-0 right-0" />
              </span>
              <span className="w-full truncate text-center font-body text-[10px] text-foreground">{person.displayName.split(" ")[0]}</span>
            </button>
          ))}
          </div>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {beforeChats}
        <p className="kicker px-4 pt-3">// Chats</p>
        {isLoading ? (
          <div className="p-4 space-y-4">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="flex gap-3 animate-pulse">
                <div className="w-12 h-12 rounded-full bg-muted" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 bg-muted rounded w-3/4" />
                  <div className="h-3 bg-muted rounded w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredConversations.length === 0 ? (
          <div className="p-6">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.4 }}
              className="flex flex-col items-center justify-center py-12 px-4 text-center glass-strong rounded-2xl"
            >
              <motion.div
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: 0.1 }}
                className="w-16 h-16 rounded-2xl bg-gradient-to-br from-primary/20 to-primary/5 flex items-center justify-center mb-5"
              >
                <MessageSquare className="w-8 h-8 text-primary/60" />
              </motion.div>
              <h3 className="font-display text-lg font-medium text-foreground mb-2">
                {search ? 'No conversations found' : 'Your conversations start here'}
              </h3>
              <p className="text-muted-foreground text-sm max-w-[200px] mb-5">
                {search 
                  ? 'Try a different search term' 
                  : 'Reach out to someone you want to collaborate with or just say hello.'}
              </p>
              {!search && (
                <Button onClick={onNewChat} size="sm">
                  Start a Conversation
                </Button>
              )}
            </motion.div>
          </div>
        ) : (
          <AnimatePresence>
            {filteredConversations.map((conv) => (
              <motion.div
                key={conv.id}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                className={`flex w-full items-center ${selectedId === conv.id ? "bg-accent/40" : ""}`}
              >
              <button
                type="button"
                onClick={() => onSelect(conv.id)}
                className="flex min-w-0 flex-1 items-center gap-3 p-4 text-left transition-colors hover:bg-accent/30"
              >
                <div className="relative">
                  <Avatar className="w-12 h-12 border-2 border-border/50">
                    <AvatarImage src={getConversationAvatar(conv) || undefined} />
                    <AvatarFallback className="bg-muted text-muted-foreground">
                      {conv.type === 'group' ? (
                        <Users className="w-5 h-5" />
                      ) : (
                        getConversationName(conv).charAt(0).toUpperCase()
                      )}
                    </AvatarFallback>
                  </Avatar>
                  {/* Online indicator for direct messages */}
                  {conv.type === 'direct' && getOtherUserId(conv) && (
                    <OnlineIndicator 
                      isOnline={isOnline(getOtherUserId(conv)!)} 
                      size="md"
                      className="absolute bottom-0 right-0"
                    />
                  )}
                  {conv.unread_count > 0 && (
                    <span className="absolute -top-1 -right-1 w-5 h-5 bg-primary text-primary-foreground text-xs rounded-full flex items-center justify-center font-medium">
                      {conv.unread_count > 9 ? '9+' : conv.unread_count}
                    </span>
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-0.5">
                    <span className={`font-medium text-sm truncate ${
                      conv.unread_count > 0 ? 'text-foreground' : 'text-foreground/80'
                    }`}>
                      {getConversationName(conv)}
                    </span>
                    <span className="text-xs text-muted-foreground shrink-0 ml-2">
                      {conv.last_message?.created_at
                        ? formatDistanceToNow(new Date(conv.last_message.created_at), { addSuffix: false })
                        : ''}
                    </span>
                  </div>
                  <p className={`text-xs truncate ${
                    conv.unread_count > 0 ? 'text-foreground/70 font-medium' : 'text-muted-foreground'
                  }`}>
                    {conv.project_id ? (
                    <span className="mono-label mr-1 rounded-full border border-[hsl(var(--scan))] px-1.5 text-[8px] text-[hsl(var(--scan))]">Project</span>
                  ) : conv.type === "group" ? (
                    <span className="mono-label mr-1 rounded-full border border-border px-1.5 text-[8px]">Group</span>
                  ) : null}
                  {conv.parent_conversation_id ? (
                      <span className="mono-label text-[9px] text-muted-foreground">Subgroup · </span>
                    ) : null}
                    {conv.oversight ? (
                      <span className="mono-label text-[9px] text-muted-foreground">Owner view · </span>
                    ) : null}
                    {getLastMessagePreview(conv)}
                  </p>
                </div>
              </button>

                <ClickDropdownMenu
                  trigger={
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Conversation options"
                      className="shrink-0 text-muted-foreground"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <MoreVertical className="w-4 h-4" />
                    </Button>
                  }
                >
                  <DropdownMenuContent align="end" className="z-[80] bg-card border-border">
                    <DropdownMenuItem
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleMute.mutate({ conversationId: conv.id, muted: !isConversationMuted(conv) });
                      }}
                    >
                      {isConversationMuted(conv) ? (
                        <>
                          <Bell className="w-4 h-4 mr-2" />
                          Unmute
                        </>
                      ) : (
                        <>
                          <BellOff className="w-4 h-4 mr-2" />
                          Mute
                        </>
                      )}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (confirm('Remove this chat from your list? Other members keep it, and it comes back if someone sends a new message.')) {
                          deleteConversation.mutate(conv.id);
                          if (selectedId === conv.id && onDeleteConversation) {
                            onDeleteConversation(conv.id);
                          }
                        }
                      }}
                    >
                      <Trash2 className="w-4 h-4 mr-2" />
                      Delete Chat
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </ClickDropdownMenu>
              </motion.div>
            ))}
          </AnimatePresence>
        )}
      </div>
    </div>
  );
};

export default ConversationList;
