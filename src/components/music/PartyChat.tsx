import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, MessageCircle, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useMessages } from "@/hooks/useMessages";
import { partyChatLine } from "@/lib/listeningParty";

const SHOWN = 40;

/**
 * The party's group chat, inline on the party page. It is an ordinary group
 * conversation, so it uses the normal message hook (realtime, push, read state)
 * and opens in Messages for photos, replies and the rest of the chat tools.
 */
export function PartyChat({ conversationId }: { conversationId: string }) {
  const { user } = useAuth();
  const { messages, isLoading, sendMessage, markAsRead } = useMessages(conversationId);
  const [text, setText] = useState("");
  const listRef = useRef<HTMLOListElement>(null);
  const shown = useMemo(() => messages.slice(-SHOWN), [messages]);
  const lastId = shown[shown.length - 1]?.id;

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
    if (lastId) void markAsRead();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastId]);

  const send = () => {
    const content = text.trim();
    if (!content || sendMessage.isPending) return;
    sendMessage.mutate(
      { content },
      { onSuccess: () => setText(""), onError: (e) => toast.error(e instanceof Error ? e.message : "Could not send") },
    );
  };

  return (
    <section aria-label="Party chat" data-testid="party-chat" className="rounded-[20px] border border-border bg-card">
      <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold text-foreground">
          <MessageCircle className="h-4 w-4" /> Party chat
        </h2>
        <Link to={`/messages?chat=${conversationId}`} className="min-h-9 shrink-0 content-center text-xs text-muted-foreground underline-offset-2 hover:underline">
          Open in Messages
        </Link>
      </header>
      <ol ref={listRef} className="max-h-72 space-y-2 overflow-y-auto px-4 py-3" data-testid="party-chat-list">
        {isLoading && <li className="flex justify-center py-4"><Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /></li>}
        {!isLoading && shown.length === 0 && <li className="py-4 text-center text-sm text-muted-foreground">Say hi to everyone listening.</li>}
        {shown.map((m) => {
          const mine = m.sender_id === user?.id;
          const { text: body, card } = partyChatLine(m.content, !!m.media_url);
          return (
            <li key={m.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
              {!mine && <span className="mb-0.5 max-w-full truncate text-[11px] text-muted-foreground">{m.profile?.display_name ?? "Someone"}</span>}
              <span className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm ${mine ? "bg-foreground text-background" : "bg-muted text-foreground"} ${card ? "italic" : ""}`}>
                {body}
              </span>
            </li>
          );
        })}
      </ol>
      <form
        className="flex items-center gap-2 border-t border-border p-3"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={2000}
          placeholder="Message the party"
          aria-label="Message the party"
          className="min-h-11 min-w-0 flex-1 rounded-full border border-border bg-background px-4 text-sm text-foreground outline-none focus:border-foreground"
          data-testid="party-chat-input"
        />
        <Button type="submit" size="icon" className="h-11 w-11 shrink-0 rounded-full" disabled={!text.trim() || sendMessage.isPending} aria-label="Send">
          {sendMessage.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </Button>
      </form>
    </section>
  );
}
