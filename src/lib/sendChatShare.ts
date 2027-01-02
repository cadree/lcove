import { supabase } from "@/integrations/supabase/client";
import { encodeShareCard, type ShareCard } from "@/lib/shareCard";
import { encodeListenCard, type ListenCard } from "@/lib/listenTogether";

export async function sendChatShare(input: {
  conversationId: string;
  senderId: string;
  card: ShareCard | ListenCard;
  note?: string;
  /** Default true. False when another notice covers this message (a scheduled listening party sends its own invite). */
  notify?: boolean;
}) {
  const note = input.note?.trim();
  const content = [note, input.card.kind === "listen" ? encodeListenCard(input.card) : encodeShareCard(input.card)].filter(Boolean).join("\n");
  const { data, error } = await supabase
    .from("messages")
    .insert({
      conversation_id: input.conversationId,
      sender_id: input.senderId,
      content,
    })
    .select("id")
    .single();
  if (error) throw error;

  if (input.notify === false) return data;
  supabase.functions.invoke("notify-chat-message", {
    body: { conversation_id: input.conversationId, message_id: data.id },
  }).catch((err) => {
    console.error("Chat notification failed", err);
  });

  return data;
}
