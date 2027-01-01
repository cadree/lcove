import { safeWebLink } from "./tripMoney.ts";

export type GroupBoardKind = "moodboard" | "checklist" | "location";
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
  title: string;
  detail: string | null;
  image_url: string | null;
  map_url: string | null;
  done: boolean;
  claimed_by: string | null;
  claim_status: GroupClaimStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface GroupChatRoleRequest {
  id: string;
  conversation_id: string;
  user_id: string;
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

/** Counts items and pending approvals for compact header/tab indicators. */
export function summarizeGroupPlan(
  items: GroupChatBoardItem[],
  roleRequests: GroupChatRoleRequest[],
  details: GroupChatDetails | null | undefined,
) {
  const moodboard = items.filter((i) => i.kind === "moodboard").length;
  const checklist = items.filter((i) => i.kind === "checklist").length;
  const locations = items.filter((i) => i.kind === "location").length;
  const pendingRoleRequests = roleRequests.filter((r) => r.status === "pending").length;
  const pendingTaskClaims = items.filter(
    (i) => i.kind === "checklist" && i.claim_status === "pending" && !!i.claimed_by,
  ).length;
  const hasDetails = Boolean(details?.event_date || details?.event_time?.trim() || details?.notes?.trim());
  const totalItems = moodboard + checklist + locations + (hasDetails ? 1 : 0);
  return {
    moodboard,
    checklist,
    locations,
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
