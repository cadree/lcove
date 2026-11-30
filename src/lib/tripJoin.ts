/** Joining a trip: ask the organizer when the server supports requests, otherwise the older direct join. */
export type JoinState = "member" | "invited" | "pending" | "declined" | "full" | "open";

export function joinState(
  trip: { id: string; joined: boolean; member_count: number; capacity: number; invited?: boolean },
  mine: { trip_id: string; status: string }[] | undefined
): JoinState {
  if (trip.joined) return "member";
  if (trip.invited) return trip.member_count >= trip.capacity ? "full" : "invited";
  const request = mine?.find((r) => r.trip_id === trip.id);
  if (request?.status === "pending") return "pending";
  if (request?.status === "declined") return "declined";
  if (trip.member_count >= trip.capacity) return "full";
  return "open";
}

/** True when the database has not been migrated to join requests yet (function missing). */
export function requestsUnavailable(error: unknown): boolean {
  const e = error as { code?: string; message?: string } | null;
  return e?.code === "PGRST202" || /creative_trip_request/.test(e?.message || "") && /function|schema cache/i.test(e?.message || "");
}

export const JOIN_LABEL: Record<JoinState, string> = {
  member: "Open trip & budget",
  invited: "Accept invite",
  pending: "Requested · waiting for the organizer",
  declined: "Not this time",
  full: "Trip is full",
  open: "Request to join",
};

/** How a trip takes new travelers, in the words the trip page uses. */
export const VISIBILITY_COPY = {
  public: { label: "Public", detail: "Anyone on Ether can find it and ask to join. You approve each request." },
  private: { label: "Private", detail: "Hidden from the trip list. Only people you invite can join." },
} as const;

/** True when an RPC is not on the server yet (web shipped before its migration). */
export function rpcMissing(error: unknown, fn: string): boolean {
  const e = error as { code?: string; message?: string } | null;
  const message = e?.message || "";
  return e?.code === "PGRST202" || (message.includes(fn) && /function|schema cache/i.test(message));
}
