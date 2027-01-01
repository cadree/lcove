/**
 * In-app path a database notice opens, for notice types that carry one in
 * data.path. Only known shapes pass, so a crafted notice can't send someone
 * off-app or to an arbitrary route.
 */
const PATHS: Record<string, RegExp> = {
  member_application: /^\/admin\/onboarding\/[0-9a-f-]{36}$/i,
  membership_accepted: /^\/welcome$/,
  referral_accepted: /^\/feed$/,
  credit: /^\/profile\?section=credits$/,
  vouch: /^\/profile\?section=vouches$/,
  listening_party: /^\/party\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  message: /^\/messages\?chat=[0-9a-f-]{36}$/i,
  mention: /^\/messages\?chat=[0-9a-f-]{36}$/i,
  role_request: /^\/messages\?chat=[0-9a-f-]{36}$/i,
  role_approved: /^\/messages\?chat=[0-9a-f-]{36}$/i,
  role_rejected: /^\/messages\?chat=[0-9a-f-]{36}$/i,
  task_claim: /^\/messages\?chat=[0-9a-f-]{36}$/i,
  task_claim_reviewed: /^\/messages\?chat=[0-9a-f-]{36}$/i,
  subchat_created: /^\/messages\?chat=[0-9a-f-]{36}$/i,
  group_chat_invite_request: /^\/messages\?chat=[0-9a-f-]{36}(&members=1)?$/i,
  group_chat_invite_approved: /^\/messages\?chat=[0-9a-f-]{36}$/i,
  trip_invite: /^\/travel$/,
  trip_invite_accepted: /^\/travel$/,
  trip_join_request: /^\/travel$/,
  trip_escrow: /^\/travel$/,
};

export function noticePath(notification: { type: string; data?: unknown }): string | null {
  const shape = PATHS[notification.type];
  if (!shape) return null;
  const data = notification.data && typeof notification.data === "object"
    ? (notification.data as Record<string, unknown>)
    : null;
  const path = typeof data?.path === "string"
    ? data.path
    : notification.type === "listening_party" && typeof data?.url === "string"
      ? data.url
      : null;
  return typeof path === "string" && shape.test(path) ? path : null;
}
