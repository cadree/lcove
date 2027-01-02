import { useEffect, useMemo, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useUserBlocks } from '@/hooks/useUserBlocks';
import {
  applyReactionToggle,
  reactionChips,
  reactionToggle,
  type ReactionEmoji,
  type ReactionRow,
  type ReactionToggle,
} from '@/lib/messageReactions';

/**
 * Reactions in one chat. The database decides who sees what (only reactions
 * on messages you can see, never from someone you blocked or who blocked you);
 * the block list is applied here too so a new block hides chips at once.
 * Realtime: new reactions arrive filtered by chat. Removals arrive with only
 * the row id (Supabase sends no other fields for deletes under RLS), so a
 * removal we hold triggers a refetch.
 */
export function useMessageReactions(conversationId: string | null) {
  const { user } = useAuth();
  const { blockedIds } = useUserBlocks();
  const queryClient = useQueryClient();
  const key = useMemo(() => ['message-reactions', conversationId] as const, [conversationId]);

  const { data: rows = [], refetch } = useQuery({
    queryKey: key,
    queryFn: async (): Promise<ReactionRow[]> => {
      if (!conversationId) return [];
      const { data, error } = await supabase
        .from('message_reactions')
        .select('id, message_id, user_id, emoji')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!conversationId && !!user,
  });

  const heldIds = useRef(new Set<string>());
  useEffect(() => {
    heldIds.current = new Set(rows.map((row) => row.id));
  }, [rows]);

  useEffect(() => {
    if (!conversationId || !user) return;
    const channel = supabase
      .channel(`reactions-${conversationId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'message_reactions', filter: `conversation_id=eq.${conversationId}` },
        () => refetch(),
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'message_reactions' },
        (payload) => {
          const id = (payload.old as { id?: string } | null)?.id;
          if (id && heldIds.current.has(id)) refetch();
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [conversationId, user, refetch]);

  // The tap is decided once, against what is on screen, before the optimistic
  // update; removal matches on message, member and emoji so a reaction still
  // waiting for its server id can be taken back too.
  const toggle = useMutation({
    mutationFn: async (next: ReactionToggle & { emoji: ReactionEmoji; messageId: string }) => {
      if (!user) throw new Error('Must be logged in');
      if (next.kind === 'remove') {
        const { error } = await supabase
          .from('message_reactions')
          .delete()
          .eq('message_id', next.messageId)
          .eq('user_id', user.id)
          .eq('emoji', next.emoji);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('message_reactions')
          .insert({ message_id: next.messageId, user_id: user.id, emoji: next.emoji });
        // Already there (a second device or a raced tap): nothing to add.
        if (error && error.code !== '23505') throw error;
      }
    },
    onMutate: async (next) => {
      if (!user) return {};
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<ReactionRow[]>(key) ?? [];
      queryClient.setQueryData<ReactionRow[]>(key, applyReactionToggle(previous, next, user.id, `pending-${next.messageId}-${next.emoji}`));
      return { previous };
    },
    onError: (error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
      toast.error(error instanceof Error ? error.message : 'Could not update the reaction');
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: key });
    },
  });

  const react = (messageId: string, emoji: ReactionEmoji) => {
    if (!user) return;
    const current = queryClient.getQueryData<ReactionRow[]>(key) ?? [];
    toggle.mutate({ ...reactionToggle(current, messageId, emoji, user.id), messageId, emoji });
  };

  const chips = useMemo(() => reactionChips(rows, user?.id, blockedIds), [rows, user?.id, blockedIds]);

  return {
    chips,
    react,
  };
}
