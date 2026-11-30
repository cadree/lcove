/** A member's role or title in a group chat ("Chef"). Same rules as set_chat_role on the server. */
export const CHAT_ROLE_MAX = 40;

const RESERVED = new Set([
  "owner", "organizer", "organiser", "admin", "administrator", "moderator", "host",
  "ether", "lcove", "ether team", "ether staff", "support",
]);

/** Trim and collapse spaces. Empty clears the role. Returns an error the sheet can show. */
export function normalizeChatRole(raw: string, opts: { canUseReserved?: boolean } = {}): { value: string | null; error: string | null } {
  const value = raw.trim().replace(/\s+/g, " ");
  if (!value) return { value: null, error: null };
  if (value.length > CHAT_ROLE_MAX) return { value, error: `Keep your role under ${CHAT_ROLE_MAX} characters` };
  if (!opts.canUseReserved && RESERVED.has(value.toLowerCase())) return { value, error: "Pick a role that describes what you do" };
  return { value, error: null };
}

/** Who may edit whose role: yourself always; the chat owner or trip organizer anyone's. */
export function canEditChatRole(me: string | undefined, target: string, boss: boolean): boolean {
  return !!me && (me === target || boss);
}

/** Members sorted for the members sheet: you first, then people with a role, then by name. */
export function sortChatMembers<T extends { user_id: string; project_role_name?: string | null; profile?: { display_name?: string | null } | null }>(
  members: T[],
  me: string | undefined,
): T[] {
  const name = (m: T) => (m.profile?.display_name || "").toLowerCase();
  return [...members].sort(
    (a, b) =>
      Number(b.user_id === me) - Number(a.user_id === me) ||
      Number(!!b.project_role_name) - Number(!!a.project_role_name) ||
      name(a).localeCompare(name(b)),
  );
}

/**
 * Trip sub chats: who may take whom out. Same rules as creative_trip_subchat_remove: you can always
 * leave; the sub chat's opener and the trip organizer can remove others; nobody but the organizer
 * removes the organizer (and only by leaving).
 */
export function subchatRemoval(
  me: string | undefined,
  target: string,
  chat: { openerId: string | null | undefined; organizerId: string | null | undefined },
): "leave" | "remove" | null {
  if (!me) return null;
  if (me === target) return "leave";
  if (target === chat.organizerId) return null;
  return me === chat.openerId || me === chat.organizerId ? "remove" : null;
}
