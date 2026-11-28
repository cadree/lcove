/**
 * Message reactions: the fixed emoji set (the database refuses anything
 * else), the chips under a bubble, and what a tap on a chip or picker
 * button does. The emoji are what members send; the app chrome around
 * them stays text and icons.
 */

export const REACTION_EMOJI = ["❤️", "👍", "😂", "😮", "😢", "🔥"] as const;
export type ReactionEmoji = (typeof REACTION_EMOJI)[number];

/** Spoken names for the picker buttons and chips. */
export const REACTION_LABEL: Record<ReactionEmoji, string> = {
  "❤️": "Love",
  "👍": "Like",
  "😂": "Laugh",
  "😮": "Wow",
  "😢": "Sad",
  "🔥": "Fire",
};

export type ReactionRow = { id: string; message_id: string; user_id: string; emoji: string };

export type ReactionChip = { emoji: ReactionEmoji; count: number; mine: boolean; myReactionId: string | null };

export function isReactionEmoji(value: string): value is ReactionEmoji {
  return (REACTION_EMOJI as readonly string[]).includes(value);
}

/**
 * Chips per message, in the picker's order. Rows from blocked members and
 * unknown emoji are left out.
 */
export function reactionChips(
  rows: readonly ReactionRow[],
  me: string | null | undefined,
  hidden: readonly string[] = [],
): Map<string, ReactionChip[]> {
  const byMessage = new Map<string, Map<ReactionEmoji, ReactionChip>>();
  for (const row of rows) {
    if (!isReactionEmoji(row.emoji) || hidden.includes(row.user_id)) continue;
    let chips = byMessage.get(row.message_id);
    if (!chips) byMessage.set(row.message_id, (chips = new Map()));
    const chip = chips.get(row.emoji) ?? { emoji: row.emoji, count: 0, mine: false, myReactionId: null };
    chip.count += 1;
    if (me && row.user_id === me) {
      chip.mine = true;
      chip.myReactionId = row.id;
    }
    chips.set(row.emoji, chip);
  }
  const out = new Map<string, ReactionChip[]>();
  for (const [messageId, chips] of byMessage) {
    out.set(messageId, REACTION_EMOJI.flatMap((emoji) => (chips.has(emoji) ? [chips.get(emoji)!] : [])));
  }
  return out;
}

export type ReactionToggle =
  | { kind: "add"; messageId: string; emoji: ReactionEmoji }
  | { kind: "remove"; reactionId: string };

/** Tapping an emoji you already left removes it; otherwise it adds it. */
export function reactionToggle(
  rows: readonly ReactionRow[],
  messageId: string,
  emoji: ReactionEmoji,
  me: string,
): ReactionToggle {
  const mine = rows.find((row) => row.message_id === messageId && row.user_id === me && row.emoji === emoji);
  return mine ? { kind: "remove", reactionId: mine.id } : { kind: "add", messageId, emoji };
}

/** The local list after a toggle, before the server answers. */
export function applyReactionToggle(
  rows: readonly ReactionRow[],
  toggle: ReactionToggle,
  me: string,
  tempId: string,
): ReactionRow[] {
  if (toggle.kind === "remove") return rows.filter((row) => row.id !== toggle.reactionId);
  return [...rows, { id: tempId, message_id: toggle.messageId, user_id: me, emoji: toggle.emoji }];
}

/** Screen reader text for a chip, e.g. "Love, 3, including you". */
export function reactionChipLabel(chip: ReactionChip): string {
  const base = `${REACTION_LABEL[chip.emoji]}, ${chip.count}`;
  return chip.mine ? `${base}, including you. Tap to remove yours` : `${base}. Tap to add yours`;
}
