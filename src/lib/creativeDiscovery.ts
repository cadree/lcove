import { callRpc } from "@/lib/rpc";
import type { DiscoverySignal } from "@/lib/peopleDiscovery";

export interface DiscoveryCity {
  city_key: string;
  label: string;
  count: number;
  image: string | null;
}
export interface CreativePerson {
  user_id: string;
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  city: string | null;
  city_key: string | null;
  liked: boolean | null;
}
export interface DiscoverySettings {
  discoverable: boolean;
  matches_only: boolean;
  /** Opt-in live city, city level only. Null when off or expired. */
  live_city_key?: string | null;
  live_until?: string | null;
  /** Opt-in live area, [lon, lat] on a 0.01° grid. Only with a live city; older servers omit it. */
  live_area?: number[] | null;
}
export interface CreativeMatch {
  user_id: string;
  display_name: string | null;
  conversation_id: string;
}
export type TripVisibility = "public" | "private";
export interface TripInvite {
  trip_id: string;
  user_id: string;
  status: "pending" | "accepted" | "declined" | "revoked";
  created_at: string;
  display_name: string;
  avatar_url: string | null;
  trip_title: string;
}
export interface TripSubchat {
  id: string;
  name: string;
  created_by: string;
  created_at: string;
  is_member: boolean;
  members: { user_id: string; display_name: string; role: string | null }[];
  open_tasks: number;
  done_tasks: number;
}
export type EscrowStatus =
  | "draft"
  | "funding"
  | "charging"
  | "booking_window"
  | "signoff_window"
  | "booked"
  | "disputed"
  | "releasing"
  | "completed"
  | "refunding"
  | "refunded"
  | "cancelled_unfunded"
  | "cancelled";

export type ReceiptStatus =
  | "unbooked"
  | "pending_signoff"
  | "approved"
  | "transferred"
  | "disputed"
  | "expired_refunded";

export type PledgeStatus =
  | "pending"
  | "card_saved"
  | "charging"
  | "paid"
  | "payment_failed"
  | "forfeited"
  | "refunding"
  | "partially_refunded"
  | "refunded"
  | "disputed"
  | "cancelled";

export interface OrganizerQualification {
  user_id: string;
  completed_trips_count: number;
  avg_rating: number;
  ratings_count: number;
  dispute_count: number;
  connect_verified: boolean;
  qualified_for_margin: boolean;
  qualified_at?: string | null;
  revoked_at?: string | null;
}

export interface TripPledge {
  id: string;
  user_id: string;
  display_name?: string;
  base_share_cents: number;
  organizer_margin_cents: number;
  amount_cents: number;
  status: PledgeStatus;
  card_brand: string | null;
  card_last4: string | null;
  saved_at: string | null;
  paid_at: string | null;
  grace_deadline_at: string | null;
  last_payment_error: string | null;
  refunded_cents: number;
  refunded_at?: string | null;
}

export interface TripPledgePreview {
  id: string;
  title: string;
  city_label: string;
  starts_on: string;
  ends_on: string;
  capacity: number;
  min_travelers: number;
  notes: string;
  status: "planning" | "booked" | "completed" | "cancelled";
  escrow_enabled: boolean;
  escrow_status: EscrowStatus;
  seat_price_cents: number | null;
  organizer_margin_bps: number;
  organizer_margin_cents: number;
  total_pledge_cents: number;
  payment_due_at: string | null;
  booking_deadline_at: string | null;
  organizer_id: string;
  organizer_name: string;
  organizer_qualification: OrganizerQualification | null;
  items: { id: string; label: string; estimate_cents: number; quote_url: string }[];
  my_pledge: TripPledge | null;
  is_member: boolean;
  can_pledge: boolean;
}

export interface TripSummary {
  id: string;
  organizer_id: string;
  city_key: string;
  city_label: string;
  title: string;
  starts_on: string;
  ends_on: string;
  capacity: number;
  notes: string;
  status: "planning" | "booked" | "completed" | "cancelled";
  conversation_id: string;
  /** Public trips take requests; private ones are invite only. Missing before EE-48's migration. */
  visibility?: TripVisibility;
  /** I hold a pending invite from the organizer. */
  invited?: boolean;
  joined: boolean;
  member_count: number;
  roster: { user_id: string; display_name: string }[];
  escrow_enabled?: boolean;
  escrow_status?: EscrowStatus;
  seat_price_cents?: number | null;
  min_travelers?: number;
  payment_due_at?: string | null;
  booking_deadline_at?: string | null;
  organizer_margin_bps?: number;
  organizer_qualified?: boolean;
  organizer_completed_trips?: number;
  organizer_avg_rating?: number;
}
export interface TripJoinRequest {
  trip_id: string;
  user_id: string;
  note: string;
  status: "pending" | "approved" | "declined";
  created_at: string;
  display_name: string;
  avatar_url: string | null;
}
export interface TripMember {
  user_id: string;
  display_name: string;
  share_cents: number;
  pledge_cents: number;
  reported_paid_cents: number;
  approved_revision: number | null;
}
export interface TripItem {
  id: string;
  label: string;
  estimate_cents: number;
  quote_url: string;
  receipt_url: string | null;
  actual_cents: number | null;
  purchased_by: string | null;
  votes: { user_id: string; approved: boolean; dispute_reason?: string | null }[];
  receipt_sha256?: string | null;
  vendor_name?: string | null;
  booking_reference?: string | null;
  booked_starts_on?: string | null;
  booked_ends_on?: string | null;
  is_refundable?: boolean;
  receipt_uploaded_at?: string | null;
  signoff_deadline_at?: string | null;
  receipt_status?: ReceiptStatus;
  stripe_transfer_id?: string | null;
  transferred_at?: string | null;
  transferred_cents?: number | null;
  eligible_voter_count?: number;
}
export interface Trip extends TripSummary {
  revision: number;
  total_cents: number;
  members: TripMember[];
  items: TripItem[];
  pledges?: TripPledge[];
  ledger?: {
    id: number;
    kind: string;
    amount_cents: number;
    stripe_object_id: string | null;
    item_id: string | null;
    pledge_id: string | null;
    created_at: string;
  }[];
  organizer_qualification?: OrganizerQualification | null;
  my_rating?: { rating: number; comment: string; created_at: string } | null;
  ratings_summary?: { count: number; avg: number } | null;
  audit: {
    id: number;
    action: string;
    details?: { cents?: number; actual_cents?: number; approved?: boolean };
    actor_id: string;
    revision: number;
    created_at: string;
  }[];
}
export interface MessageRequest {
  id: string;
  user_id: string;
  body: string;
  sent_at: string;
  display_name?: string;
  avatar_url?: string | null;
  city?: string | null;
}
export interface MessageRequestInbox {
  incoming: MessageRequest[];
  outgoing: MessageRequest[];
}
export const AREA_UNAVAILABLE = "Live areas are not on this server yet";
export const discovery = {
  settings: (
    values: { p_discoverable?: boolean; p_matches_only?: boolean } = {}
  ) => callRpc<DiscoverySettings>("discovery_settings", values),
  people: (city: string | null, query: string, offset = 0) =>
    callRpc<{ cities: DiscoveryCity[]; people: CreativePerson[] }>(
      "discovery_people",
      { p_city: city, p_query: query, p_offset: offset }
    ),
  /** Everyone the viewer can discover, with likes, live cities and travel badges. */
  globe: () => callRpc<DiscoverySignal[]>("discovery_globe"),
  /** Share a live city for 1-168 hours, or pass null to turn it off. */
  liveCity: (cityKey: string | null, hours: number | null) =>
    callRpc<DiscoverySettings>("discovery_live_city", { p_city_key: cityKey, p_hours: hours }),
  /**
   * Share a live city plus the ~1 km area you are in, for 1-168 hours. The server snaps the point
   * to a 0.01° grid again and drops it with the live city. Throws AREA_UNAVAILABLE on servers
   * without this function, so callers can fall back to sharing the city only.
   */
  liveArea: async (cityKey: string, lon: number, lat: number, hours: number) => {
    try {
      return await callRpc<DiscoverySettings>("discovery_live_area", { p_city_key: cityKey, p_lon: lon, p_lat: lat, p_hours: hours });
    } catch (e) {
      if (/Could not find the function|schema cache/i.test((e as Error).message)) throw new Error(AREA_UNAVAILABLE);
      throw e;
    }
  },
  swipe: (target: string, liked: boolean) =>
    callRpc<{ matched: boolean; new_match?: boolean; conversation_id: string | null }>(
      "creative_swipe",
      { p_target: target, p_liked: liked }
    ),
  matches: () => callRpc<CreativeMatch[]>("creative_match_list"),
  /** Write to someone you have not matched with: it waits quietly in their Requests. */
  requestMessage: (recipient: string, body: string) =>
    callRpc<{ status: "sent" | "matched"; conversation_id: string | null }>("send_message_request", { p_recipient: recipient, p_body: body }),
  requests: () => callRpc<MessageRequestInbox>("message_request_inbox"),
  ignoreRequest: (id: string) => callRpc<void>("ignore_message_request", { p_id: id }),
  unmatch: (target: string) =>
    callRpc<void>("creative_unmatch", { p_target: target }),
  trips: (
    city: string | null = null,
    start: string | null = null,
    end: string | null = null
  ) =>
    callRpc<TripSummary[]>("creative_trip_list", {
      p_city: city,
      p_start: start,
      p_end: end,
    }),
  trip: (id: string) => callRpc<Trip>("creative_trip_snapshot", { p_trip: id }),
  /** Ask to join a trip, with an optional note the group sees. The organizer approves. */
  tripRequest: (trip: string, note: string) =>
    callRpc<{ status: "pending" | "declined" | "member" }>("creative_trip_request", { p_trip: trip, p_note: note }),
  tripAnswer: (trip: string, user: string, approve: boolean) =>
    callRpc<Trip>("creative_trip_answer", { p_trip: trip, p_user: user, p_approve: approve }),
  /** My requests everywhere (no trip), or a trip's pending requests for its members. */
  tripRequests: (trip: string | null = null) => callRpc<TripJoinRequest[]>("creative_trip_requests", { p_trip: trip }),
  /** Create a trip (and its chat) as public or private in one step. */
  tripCreate: (data: Record<string, unknown> & { visibility: TripVisibility }) => callRpc<Trip>("creative_trip_create", { p_data: data }),
  tripSetVisibility: (trip: string, visibility: TripVisibility) =>
    callRpc<Trip>("creative_trip_set_visibility", { p_trip: trip, p_visibility: visibility }),
  tripInvite: (trip: string, user: string) => callRpc<{ status: string }>("creative_trip_invite", { p_trip: trip, p_user: user }),
  tripInviteRevoke: (trip: string, user: string) => callRpc<{ status: string }>("creative_trip_invite_revoke", { p_trip: trip, p_user: user }),
  tripInviteAnswer: (trip: string, accept: boolean) =>
    callRpc<Trip | { status: "declined" } | { status: "pledge_required"; trip_id: string }>("creative_trip_invite_answer", { p_trip: trip, p_accept: accept }),
  travelEscrowEnabled: async () => {
    try {
      return Boolean(await callRpc<boolean>("is_travel_escrow_enabled"));
    } catch {
      return false;
    }
  },
  tripPledgePreview: (trip: string) =>
    callRpc<TripPledgePreview>("creative_trip_pledge_preview", { p_trip: trip }),
  tripRate: (trip: string, rating: number, comment = "") =>
    callRpc<Trip>("creative_trip_rate", { p_trip: trip, p_rating: rating, p_comment: comment }),
  organizerBadge: (userId: string | null = null) =>
    callRpc<OrganizerQualification>("creative_trip_organizer_badge", { p_user: userId }),
  /** The organizer's invites for a trip, or (no trip) my pending invites. */
  tripInvites: (trip: string | null = null) => callRpc<TripInvite[]>("creative_trip_invites_list", { p_trip: trip }),
  tripSubchats: (trip: string) => callRpc<TripSubchat[]>("creative_trip_subchats", { p_trip: trip }),
  tripSubchatCreate: (trip: string, name: string, members: string[]) =>
    callRpc<string>("creative_trip_subchat_create", { p_trip: trip, p_name: name, p_members: members }),
  tripSubchatAdd: (chat: string, members: string[]) => callRpc<number>("creative_trip_subchat_add", { p_chat: chat, p_members: members }),
  tripSubchatRemove: (chat: string, user: string) => callRpc<void>("creative_trip_subchat_remove", { p_chat: chat, p_user: user }),
  tripAction: (
    action: string,
    trip: string | null,
    data: Record<string, unknown> = {}
  ) =>
    callRpc<Trip>("creative_trip_action", {
      p_action: action,
      p_trip: trip,
      p_data: data,
    }),
};
