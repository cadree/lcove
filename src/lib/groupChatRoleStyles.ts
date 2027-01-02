/** Looks for approved roles in regular group chats. Stored per role title on the root chat. */
export const ROLE_STYLES = ["neon-red", "purple", "blue", "teal", "amber"] as const;
export type RoleStyle = (typeof ROLE_STYLES)[number];
/** Fixed looks for the people who run the chat; never picked for a role. */
export type FixedRoleLook = "organizer" | "co-organizer";
export type RoleLook = RoleStyle | FixedRoleLook;

export const ROLE_STYLE_LABEL: Record<RoleStyle, string> = {
  "neon-red": "Red neon",
  purple: "Purple",
  blue: "Blue",
  teal: "Teal",
  amber: "Amber",
};

export interface GroupChatRoleStyleRow {
  conversation_id: string;
  role_key: string;
  style: RoleStyle;
}

/** Same normalization as group_chat_role_key on the server. */
export function roleKey(title: string | null | undefined): string {
  return (title ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

export function isRoleStyle(value: unknown): value is RoleStyle {
  return typeof value === "string" && (ROLE_STYLES as readonly string[]).includes(value);
}

/** FNV-1a over the normalized title, so a role without a stored style always gets the same look. */
export function fallbackRoleStyle(title: string): RoleStyle {
  const key = roleKey(title);
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return ROLE_STYLES[h % ROLE_STYLES.length];
}

export function roleStyleMap(rows: GroupChatRoleStyleRow[] | null | undefined): Map<string, RoleStyle> {
  const map = new Map<string, RoleStyle>();
  for (const row of rows ?? []) if (isRoleStyle(row.style)) map.set(row.role_key, row.style);
  return map;
}

/** Stored style for this role title, else the deterministic fallback. */
export function resolveRoleStyle(title: string, stored?: Map<string, RoleStyle> | null): RoleStyle {
  return stored?.get(roleKey(title)) ?? fallbackRoleStyle(title);
}

export function roleLookClass(look: RoleLook): string {
  return `gc-role gc-role--${look}`;
}

// ---- contrast helpers (WCAG 2.x relative luminance) ----
type RGB = [number, number, number];
export function hexToRgb(hex: string): RGB {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function lin(c: number) {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}
export function luminance([r, g, b]: RGB) {
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
export function contrastRatio(a: string, b: string) {
  const la = luminance(hexToRgb(a));
  const lb = luminance(hexToRgb(b));
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
/** Alpha-composite fg over bg. */
export function composite(fg: string, alpha: number, bg: string): string {
  const f = hexToRgb(fg);
  const b = hexToRgb(bg);
  return "#" + f.map((c, i) => Math.round(c * alpha + b[i] * (1 - alpha)).toString(16).padStart(2, "0")).join("");
}
