export const GROUP_INVITE_RETURN_KEY = "ether-group-invite-return";

const TOKEN = /^[0-9a-f]{64}$/;

export function groupInvitePath(token: string): string | null {
  const clean = token.trim().toLowerCase();
  if (!TOKEN.test(clean)) return null;
  return `/invite/${clean}`;
}

export function groupInvitePathFromUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  let path = value.trim();
  try {
    path = decodeURIComponent(path);
  } catch {
    return null;
  }
  if (!path.startsWith("/invite/")) return null;
  return groupInvitePath(path.slice("/invite/".length).split(/[?#]/)[0] || "");
}

export function rememberGroupInvite(path: string | null | undefined): string | null {
  const safe = groupInvitePathFromUrl(path);
  if (!safe || typeof localStorage === "undefined") return null;
  localStorage.setItem(GROUP_INVITE_RETURN_KEY, safe);
  return safe;
}

export function peekGroupInvite(): string | null {
  if (typeof localStorage === "undefined") return null;
  return groupInvitePathFromUrl(localStorage.getItem(GROUP_INVITE_RETURN_KEY));
}

export function takeGroupInvite(): string | null {
  const path = peekGroupInvite();
  if (path && typeof localStorage !== "undefined") localStorage.removeItem(GROUP_INVITE_RETURN_KEY);
  return path;
}

export function inviteUrl(token: string, origin = "https://etherbylcove.com"): string {
  return `${origin.replace(/\/$/, "")}/invite/${token}`;
}

export type InviteExpiry = "24h" | "7d" | "never";

export interface GroupInviteLink {
  id: string;
  token: string;
  expires_at: string | null;
  max_uses: number | null;
  use_count: number;
  requires_approval: boolean;
  created_at: string;
  revoked_at: string | null;
  state: "ok" | "revoked" | "expired" | "exhausted";
}

export interface GroupInvitePreview {
  status: "ok" | "invalid" | "expired" | "revoked" | "exhausted" | "rate_limited";
  conversation_id?: string;
  name?: string;
  organizer_name?: string;
  member_count?: number;
  background_kind?: "preset" | "photo" | "none";
  background_preset?: string | null;
  requires_approval?: boolean;
  viewer?: "signed_out" | "member" | "pending" | "none" | "removed";
}

export function inviteProblem(status: GroupInvitePreview["status"] | string): string {
  if (status === "expired") return "This invite link has expired.";
  if (status === "revoked") return "This invite link was turned off.";
  if (status === "exhausted") return "This invite link has been used up.";
  if (status === "rate_limited") return "Too many attempts. Try again in a minute.";
  return "This invite link is not valid.";
}
