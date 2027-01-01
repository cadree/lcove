import { callRpc } from '@/lib/rpc';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useUserBlocks } from '@/hooks/useUserBlocks';
import { toast } from 'sonner';
import { shotConversations, shotSessionEnabled } from '@/lib/shotSession';
import { isHiddenForMe } from '@/lib/conversationHidden';

interface Participant {
  user_id: string;
  joined_at: string;
  last_read_at: string | null;
  is_muted: boolean;
  role?: 'owner' | 'moderator' | 'member' | null;
  project_role_name?: string | null;
  profile?: {
    display_name: string | null;
    avatar_url: string | null;
  };
}

interface ProjectInfo {
  id: string;
  title: string;
  description: string | null;
  cover_image_url: string | null;
  status: string;
  timeline_start: string | null;
  timeline_end: string | null;
}

interface Conversation {
  id: string;
  type: 'direct' | 'group';
  name: string | null;
  avatar_url: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  project_id?: string | null;
  parent_conversation_id?: string | null;
  oversight?: boolean;
  project?: ProjectInfo | null;
  participants?: Participant[];
  last_message?: {
    content: string | null;
    media_type: string | null;
    created_at: string;
    sender_id: string;
  };
  unread_count?: number;
}

export function useConversations() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { blockedIds } = useUserBlocks();

  const { data: conversations = [], isLoading, refetch } = useQuery({
    queryKey: ['conversations', user?.id],
    queryFn: async () => {
      if (!user) return [];
      if (shotSessionEnabled()) return shotConversations(user.id);

      // Get all conversations user is part of
      const { data: participations, error: partError } = await supabase
        .from('conversation_participants')
        .select('conversation_id, last_read_at, is_muted')
        .eq('user_id', user.id);

      if (partError) throw partError;

      const participationIds = new Set((participations ?? []).map((row) => row.conversation_id));
      // Chats I can read without being in them: project chats I own, and sub chats of a
      // trip I organize. RLS decides; this only asks for chats that can be oversight.
      const { data: projectChats, error: projectChatError } = await supabase
        .from('conversations')
        .select('id')
        .or('project_id.not.is.null,parent_conversation_id.not.is.null');
      if (projectChatError) throw projectChatError;

      const oversightIds = (projectChats ?? [])
        .map((row) => row.id)
        .filter((id) => !participationIds.has(id));
      const conversationIds = [...participationIds, ...oversightIds];
      if (conversationIds.length === 0) return [];

      // Get conversation details
      const { data: convos, error: convError } = await supabase
        .from('conversations')
        .select('*')
        .in('id', conversationIds)
        .order('updated_at', { ascending: false });

      if (convError) throw convError;

      // Get all participants for these conversations
      const { data: allParticipants } = await supabase
        .from('conversation_participants')
        .select('conversation_id, user_id, joined_at, last_read_at, is_muted, role, project_role_name')
        .in('conversation_id', conversationIds);

      // Fetch project details for project-linked conversations
      const projectIds = (convos ?? []).flatMap((c) => (c.project_id ? [c.project_id] : []));
      let projectMap = new Map<string, ProjectInfo>();
      
      if (projectIds.length > 0) {
        const { data: projects } = await supabase
          .from('projects')
          .select('id, title, description, cover_image_url, status, timeline_start, timeline_end')
          .in('id', projectIds);
        
        projectMap = new Map(projects?.map(p => [p.id, p as ProjectInfo]) || []);
      }

      // Get profiles for all participants using profiles table for authenticated identity resolution
      const userIds = [...new Set(allParticipants?.map(p => p.user_id) || [])];
      const { data: profiles } = await supabase
        .from('profiles_public')
        .select('user_id, display_name, avatar_url')
        .in('user_id', userIds);

      const profileMap = new Map(profiles?.map(p => [p.user_id, p]));

      // Get last message for each conversation
      const lastMessages = await Promise.all(
        conversationIds.map(async (convId) => {
          const { data } = await supabase
            .from('messages')
            .select('content, media_type, created_at, sender_id')
            .eq('conversation_id', convId)
            .is('deleted_at', null)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          return { convId, message: data };
        })
      );

      const lastMessageMap = new Map(lastMessages.map(lm => [lm.convId, lm.message]));

      // Get unread counts
      const unreadCounts = await Promise.all(
        participations.map(async (p) => {
          const { count } = await supabase
            .from('messages')
            .select('*', { count: 'exact', head: true })
            .eq('conversation_id', p.conversation_id)
            .is('deleted_at', null)
            .neq('sender_id', user.id)
            .gt('created_at', p.last_read_at || '1970-01-01');
          return { convId: p.conversation_id, count: count || 0 };
        })
      );

      // Chats this member removed from their list. Tolerate a missing table so
      // the list still loads if the web ships before the migration.
      const hiddenClient = supabase as unknown as {
        from: (table: string) => {
          select: (columns: string) => {
            eq: (column: string, value: string) => Promise<{
              data: { conversation_id: string; hidden_at: string }[] | null;
              error: unknown;
            }>;
          };
        };
      };
      const { data: hiddenRows, error: hiddenError } = await hiddenClient
        .from('conversation_hidden')
        .select('conversation_id, hidden_at')
        .eq('user_id', user.id);
      const hiddenMap = new Map(
        hiddenError ? [] : (hiddenRows ?? []).map((row) => [row.conversation_id, row.hidden_at]),
      );

      const unreadMap = new Map(unreadCounts.map(uc => [uc.convId, uc.count]));
      const mutedMap = new Map(participations.map(p => [p.conversation_id, p.is_muted]));

      return (convos || [])
        .filter((conv) => !isHiddenForMe(hiddenMap.get(conv.id), lastMessageMap.get(conv.id)?.created_at))
        .map(conv => {
        const projectId = conv.project_id;
        return {
          ...conv,
          project_id: projectId,
          project: projectId ? projectMap.get(projectId) : null,
          participants: allParticipants
            ?.filter(p => p.conversation_id === conv.id)
            .map(p => ({
              ...p,
              project_role_name: p.project_role_name,
              profile: profileMap.get(p.user_id),
            })),
          last_message: lastMessageMap.get(conv.id),
          unread_count: unreadMap.get(conv.id) || 0,
          is_muted: mutedMap.get(conv.id) || false,
          oversight: !participationIds.has(conv.id),
        };
      }) as Conversation[];
    },
    enabled: !!user,
  });

  // Create direct conversation
  const createDirectConversation = useMutation({
    mutationFn: async (otherUserId: string) => {
      if (!user) throw new Error('Must be logged in');

      const id = await callRpc<string>('get_or_create_direct_conversation', { p_other: otherUserId });
      const { data: conv, error } = await supabase.from('conversations').select('*').eq('id', id).single();
      if (error) throw error;
      return conv;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
    },
  });

  // Create group conversation
  const createGroupConversation = useMutation({
    mutationFn: async ({ name, participantIds }: { name: string; participantIds: string[] }) => {
      if (!user) throw new Error('Must be logged in');

      const id = await callRpc<string>('create_group_with_privacy', { p_name: name, p_members: participantIds });
      const { data: conv, error } = await supabase.from('conversations').select('*').eq('id', id).single();
      if (error) throw error;
      return conv;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
      toast.success('Group created');
    },
  });

  // Mute/unmute conversation
  const toggleMute = useMutation({
    mutationFn: async ({ conversationId, muted }: { conversationId: string; muted: boolean }) => {
      if (!user) throw new Error('Must be logged in');

      const { error } = await supabase
        .from('conversation_participants')
        .update({ is_muted: muted })
        .eq('conversation_id', conversationId)
        .eq('user_id', user.id);

      if (error) throw error;
    },
    onSuccess: (_, { muted }) => {
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
      toast.success(muted ? 'Conversation muted' : 'Conversation unmuted');
    },
  });

  // Leave group conversation
  const leaveConversation = useMutation({
    mutationFn: async (conversationId: string) => {
      if (!user) throw new Error('Must be logged in');

      const { error } = await supabase
        .from('conversation_participants')
        .delete()
        .eq('conversation_id', conversationId)
        .eq('user_id', user.id);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
      toast.success('You left the group');
    },
    onError: () => {
      toast.error('Failed to leave group');
    },
  });

  // "Delete Chat" removes the chat from this member's list only. It never
  // deletes the conversation, its messages or anyone's membership, so a
  // project chat, a creative-trip chat and the other members' history stay
  // intact. The chat comes back when someone sends a newer message.
  const deleteConversation = useMutation({
    mutationFn: async (conversationId: string) => {
      if (!user) throw new Error('Must be logged in');
      await callRpc<string>('hide_conversation_for_me', { p_conversation_id: conversationId });
    },
    onSuccess: (_data, conversationId) => {
      // Drop it from the list now; the refetch can take a moment on a slow phone.
      queryClient.setQueriesData<{ id: string }[]>({ queryKey: ['conversations'] }, (old) =>
        Array.isArray(old) ? old.filter((conversation) => conversation.id !== conversationId) : old,
      );
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
      toast.success('Chat removed from your list');
    },
    onError: (error) => {
      toast.error('Failed to delete conversation', {
        description: error instanceof Error ? error.message : undefined,
      });
    },
  });

  // Real-time subscription for conversation updates
  useEffect(() => {
    if (!user) return;

    const channel = supabase
      .channel('conversations-updates')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages' },
        () => refetch()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'conversation_participants' },
        () => refetch()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, refetch]);

  const visibleConversations = useMemo(() => {
    const blocked = new Set(blockedIds);
    return conversations
      .filter((conversation) => {
        if (conversation.type !== 'direct') return true;
        const other = conversation.participants?.find((participant) => participant.user_id !== user?.id);
        return !other || !blocked.has(other.user_id);
      })
      .map((conversation) => {
        if (conversation.last_message && blocked.has(conversation.last_message.sender_id)) {
          return { ...conversation, last_message: undefined };
        }
        return conversation;
      });
  }, [conversations, blockedIds, user?.id]);

  return {
    conversations: visibleConversations,
    isLoading,
    createDirectConversation,
    createGroupConversation,
    toggleMute,
    leaveConversation,
    deleteConversation,
    refetch,
  };
}
