import { safeWebLink } from "./tripMoney.ts";
import type { RoleStyle } from "./groupChatRoleStyles.ts";

export type GroupBoardKind = "moodboard" | "checklist" | "location";
export type GroupBoardItemType = "image" | "file" | "link";
export type GroupClaimStatus = "none" | "pending" | "approved";

export interface GroupChatDetails {
  conversation_id: string;
  event_date: string | null;
  event_time: string | null;
  notes: string | null;
  updated_by: string | null;
  updated_at: string;
}

export interface GroupChatBoardItem {
  id: string;
  conversation_id: string;
  kind: GroupBoardKind;
  item_type?: GroupBoardItemType | null;
  title: string;
  detail: string | null;
  image_url: string | null;
  file_path?: string | null;
  file_name?: string | null;
  file_mime?: string | null;
  file_size?: number | null;
  link_url?: string | null;
  map_url: string | null;
  done: boolean;
  claimed_by: string | null;
  claim_status: GroupClaimStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface GroupChatRole {
  id: string;
  conversation_id: string;
  role_name: string;
  description: string | null;
  slots_available: number;
  style: RoleStyle;
  created_by: string;
  created_at: string;
}

export interface GroupChatRoleRequest {
  id: string;
  conversation_id: string;
  user_id: string;
  role_id?: string | null;
  role_title: string;
  status: "pending" | "approved" | "declined";
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface GroupChatSubchat {
  id: string;
  name: string | null;
  created_by: string;
  created_at: string;
  member_count: number;
  is_member: boolean;
  oversight: boolean;
}

export interface GroupParticipantLike {
  user_id: string;
  role?: "owner" | "moderator" | "member" | string | null;
  project_role_name?: string | null;
}

export interface GroupConversationLike {
  id: string;
  created_by?: string | null;
  participants?: GroupParticipantLike[] | null;
}

/** True if userId is the group creator or a promoted co-organizer (owner/moderator). */
export function isGroupChatOrganizer(
  rootConversation: GroupConversationLike | null | undefined,
  userId: string | null | undefined,
): boolean {
  if (!rootConversation || !userId) return false;
  if (rootConversation.created_by === userId) return true;
  const part = rootConversation.participants?.find((p) => p.user_id === userId);
  return part?.role === "owner" || part?.role === "moderator";
}

/** Returns all organizer user IDs (creator + promoted co-organizers) for a group chat. */
export function groupChatOrganizerIds(
  rootConversation: GroupConversationLike | null | undefined,
): string[] {
  if (!rootConversation) return [];
  const ids = new Set<string>();
  if (rootConversation.created_by) ids.add(rootConversation.created_by);
  for (const p of rootConversation.participants || []) {
    if (p.role === "owner" || p.role === "moderator") ids.add(p.user_id);
  }
  return [...ids];
}

/** Safe map URL for a location: explicit safe URL if provided, otherwise Google Maps search link. */
export function buildLocationMapUrl(
  title: string,
  detail?: string | null,
  explicitUrl?: string | null,
): string | null {
  const safe = safeWebLink(explicitUrl);
  if (safe) return safe;
  const query = [detail?.trim(), title.trim()].filter(Boolean).join(", ");
  if (!query) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/** Count how many participants currently hold a given role name (case-insensitive). */
export function countRoleFilledSlots(
  roleName: string,
  participants: readonly GroupParticipantLike[] | null | undefined,
): number {
  const target = roleName.trim().toLowerCase();
  if (!target || !participants?.length) return 0;
  let count = 0;
  for (const p of participants) {
    if (p.project_role_name?.trim().toLowerCase() === target) count += 1;
  }
  return count;
}

/** Checklist completion percentage (0..100), or null if there are no checklist items. */
export function groupPlanProgressPercent(items: readonly GroupChatBoardItem[]): number | null {
  const checklist = items.filter((i) => i.kind === "checklist");
  if (checklist.length === 0) return null;
  const done = checklist.filter((i) => i.done).length;
  return Math.round((done / checklist.length) * 100);
}

/** Extract YouTube video ID from standard watch, short, embed, or youtu.be URLs. */
export function getYouTubeId(url: string | null | undefined): string | null {
  if (!url) return null;
  const match = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : null;
}

/** Friendly hostname from a web URL, stripping leading www. */
export function hostnameFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch {
    return null;
  }
}

/** Human-readable file size (e.g. "240 KB", "1.4 MB"). */
export function formatFileSize(bytes: number | null | undefined): string | null {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** True when a file looks like an image by MIME type or extension. */
export function isImageFile(fileName?: string | null, mime?: string | null): boolean {
  if (mime && mime.toLowerCase().startsWith("image/")) return true;
  if (!fileName) return false;
  return /\.(png|jpe?g|gif|webp|avif|heic|heif|bmp|svg)$/i.test(fileName);
}

/** Effective moodboard item type for both legacy and new rows. */
export function resolveMoodboardItemType(item: Pick<GroupChatBoardItem, "item_type" | "link_url" | "file_path" | "file_mime" | "file_name" | "image_url">): GroupBoardItemType {
  if (item.item_type === "link" || (!item.item_type && item.link_url)) return "link";
  if (item.item_type === "file") return "file";
  if (item.file_path && !isImageFile(item.file_name, item.file_mime)) return "file";
  return "image";
}

/** Counts items and pending approvals for compact header/tab indicators. */
export function summarizeGroupPlan(
  items: GroupChatBoardItem[],
  roleRequests: GroupChatRoleRequest[],
  details: GroupChatDetails | null | undefined,
  openRoles: GroupChatRole[] = [],
) {
  const moodboard = items.filter((i) => i.kind === "moodboard").length;
  const checklist = items.filter((i) => i.kind === "checklist").length;
  const locations = items.filter((i) => i.kind === "location").length;
  const pendingRoleRequests = roleRequests.filter((r) => r.status === "pending").length;
  const pendingTaskClaims = items.filter(
    (i) => i.kind === "checklist" && i.claim_status === "pending" && !!i.claimed_by,
  ).length;
  const hasDetails = Boolean(details?.event_date || details?.event_time?.trim() || details?.notes?.trim());
  const totalItems = moodboard + checklist + locations + openRoles.length + (hasDetails ? 1 : 0);
  return {
    moodboard,
    checklist,
    locations,
    openRoles: openRoles.length,
    hasDetails,
    totalItems,
    pendingRoleRequests,
    pendingTaskClaims,
    totalPendingApprovals: pendingRoleRequests + pendingTaskClaims,
  };
}

/** Header subtitle text for regular group chats. */
export function groupChatRoleSubtitle(opts: {
  myRole: string | null;
  myPendingRole: string | null;
  isOrganizer: boolean;
  pendingCount: number;
}): string {
  if (opts.myRole) {
    if (opts.isOrganizer && opts.pendingCount > 0) {
      return `Your role: ${opts.myRole} · ${opts.pendingCount} pending`;
    }
    return `Your role: ${opts.myRole}`;
  }
  if (opts.myPendingRole) {
    return `Role requested: ${opts.myPendingRole}`;
  }
  if (opts.isOrganizer && opts.pendingCount > 0) {
    return `${opts.pendingCount} role ${opts.pendingCount === 1 ? "request" : "requests"} pending`;
  }
  return opts.isOrganizer ? "Set your role" : "Request a role";
}
