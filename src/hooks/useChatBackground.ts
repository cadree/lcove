import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { callRpc } from "@/lib/rpc";
import { useAuth } from "@/contexts/AuthContext";
import {
  CHAT_BACKGROUND_BUCKET,
  chatBackgroundPath,
  prepareChatBackgroundPhoto,
  type ChatBackgroundEvent,
  type ChatBackgroundRow,
} from "@/lib/chatBackground";

export interface ChatBackgroundState extends ChatBackgroundRow {
  /** Signed URL for a photo background. */
  imageUrl: string | null;
}

async function signedUrl(path: string | null): Promise<string | null> {
  if (!path) return null;
  const { data, error } = await supabase.storage.from(CHAT_BACKGROUND_BUCKET).createSignedUrl(path, 60 * 60 * 6);
  if (error) return null;
  return data?.signedUrl ?? null;
}

export function useChatBackground(conversationId: string, parentConversationId: string | null | undefined) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const key = ["chat-background", conversationId];
  const eventsKey = ["chat-background-events", conversationId];

  const background = useQuery({
    queryKey: key,
    enabled: !!user && !!conversationId,
    queryFn: async (): Promise<ChatBackgroundState | null> => {
      const rows = await callRpc<ChatBackgroundRow[]>("get_chat_background", { p_conversation_id: conversationId });
      const row = rows?.[0];
      if (!row) return null;
      return { ...row, imageUrl: row.kind === "photo" ? await signedUrl(row.image_path) : null };
    },
  });

  const events = useQuery({
    queryKey: eventsKey,
    enabled: !!user && !!conversationId,
    queryFn: async () => {
      const rows = await callRpc<ChatBackgroundEvent[]>("chat_background_events_for", { p_conversation_id: conversationId });
      return rows ?? [];
    },
  });

  // Live updates: this chat's own row, and the parent row a sub-chat inherits.
  useEffect(() => {
    if (!user || !conversationId) return;
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: ["chat-background", conversationId] });
      void queryClient.invalidateQueries({ queryKey: ["chat-background-events", conversationId] });
    };
    const channel = supabase.channel(`chat-background-${conversationId}`);
    for (const id of [conversationId, parentConversationId].filter(Boolean) as string[]) {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table: "chat_backgrounds", filter: `conversation_id=eq.${id}` },
        refresh,
      );
    }
    channel.on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "chat_background_events", filter: `conversation_id=eq.${conversationId}` },
      refresh,
    );
    channel.subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [conversationId, parentConversationId, user, queryClient]);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["chat-background", conversationId] });
    void queryClient.invalidateQueries({ queryKey: ["chat-background-events", conversationId] });
  };

  const removeStored = async (path: string | null | undefined) => {
    if (!path) return;
    await supabase.storage.from(CHAT_BACKGROUND_BUCKET).remove([path]).catch(() => undefined);
  };

  const setPreset = useMutation({
    mutationFn: async ({ preset, dim, blur }: { preset: string; dim: number; blur: boolean }) => {
      const previous = background.data?.has_own ? background.data.image_path : null;
      await callRpc("set_chat_background", {
        p_conversation_id: conversationId,
        p_kind: "preset",
        p_preset: preset,
        p_image_path: null,
        p_dim: dim,
        p_blur: blur,
      });
      await removeStored(previous);
    },
    onSuccess: invalidate,
  });

  const setPhoto = useMutation({
    mutationFn: async ({ file, dim, blur }: { file: File; dim: number; blur: boolean }) => {
      if (!user) throw new Error("Sign in first");
      const previous = background.data?.has_own ? background.data.image_path : null;
      const body = await prepareChatBackgroundPhoto(file);
      const path = chatBackgroundPath(user.id, conversationId, crypto.randomUUID());
      const { error } = await supabase.storage
        .from(CHAT_BACKGROUND_BUCKET)
        .upload(path, body, { contentType: "image/jpeg", upsert: false });
      if (error) throw new Error(error.message || "The photo did not upload");
      try {
        await callRpc("set_chat_background", {
          p_conversation_id: conversationId,
          p_kind: "photo",
          p_preset: null,
          p_image_path: path,
          p_dim: dim,
          p_blur: blur,
        });
      } catch (e) {
        await removeStored(path);
        throw e;
      }
      if (previous && previous !== path) await removeStored(previous);
    },
    onSuccess: invalidate,
  });

  const updateLook = useMutation({
    mutationFn: async ({ dim, blur }: { dim: number; blur: boolean }) => {
      const current = background.data;
      if (!current || current.kind === "none") return;
      // Tuning an inherited background makes a copy for this sub-chat.
      if (current.kind === "photo") {
        if (!current.imageUrl) throw new Error("Could not load the current photo");
        if (!user) throw new Error("Sign in first");
        let path = current.image_path!;
        if (current.inherited) {
          const blob = await (await fetch(current.imageUrl)).blob();
          path = chatBackgroundPath(user.id, conversationId, crypto.randomUUID());
          const { error } = await supabase.storage
            .from(CHAT_BACKGROUND_BUCKET)
            .upload(path, blob, { contentType: "image/jpeg" });
          if (error) throw new Error(error.message);
        }
        await callRpc("set_chat_background", {
          p_conversation_id: conversationId,
          p_kind: "photo",
          p_preset: null,
          p_image_path: path,
          p_dim: dim,
          p_blur: blur,
        });
        return;
      }
      await callRpc("set_chat_background", {
        p_conversation_id: conversationId,
        p_kind: "preset",
        p_preset: current.preset,
        p_image_path: null,
        p_dim: dim,
        p_blur: blur,
      });
    },
    onSuccess: invalidate,
  });

  const reset = useMutation({
    mutationFn: async ({ plain }: { plain: boolean }) => {
      const previous = background.data?.has_own ? background.data.image_path : null;
      await callRpc("reset_chat_background", { p_conversation_id: conversationId, p_plain: plain });
      await removeStored(previous);
    },
    onSuccess: invalidate,
  });

  return { background: background.data ?? null, events: events.data ?? [], setPreset, setPhoto, updateLook, reset };
}
