export interface TripChatActionState {
  /** Organizer inside a trip's main group chat can invite new travelers directly. */
  canInviteToTrip: boolean;
  /** Sub chat opener or trip organizer inside a trip sub chat can add existing trip travelers. */
  canAddToSubchat: boolean;
  /** Travelers inside a trip's main group chat can open a sub chat once at least 2 travelers are on the trip. */
  canCreateSubchat: boolean;
  /** Direct conversation_participants delete ("Leave group") is forbidden by DB trigger on trip main chats. */
  canDirectLeave: boolean;
  /** Trip main chat participants must leave via the trip planner so shares/budget stay consistent. */
  mustLeaveViaTripPlanner: boolean;
  /** Trip sub chat participants leave via creative_trip_subchat_remove. */
  canLeaveSubchat: boolean;
}

export function tripChatActions(input: {
  travelTripId: string | null | undefined;
  isSubgroup: boolean;
  isParticipant: boolean;
  isTripOrganizer: boolean;
  isSubchatOpener: boolean;
  participantCount: number;
  conversationType: string | null | undefined;
}): TripChatActionState {
  const isTrip = Boolean(input.travelTripId);
  const isGroup = input.conversationType === "group";
  const isTripMain = isTrip && !input.isSubgroup;
  const isTripSub = isTrip && input.isSubgroup;

  return {
    canInviteToTrip: isTripMain && input.isTripOrganizer,
    canAddToSubchat: isTripSub && (input.isTripOrganizer || input.isSubchatOpener),
    canCreateSubchat: isTripMain && input.isParticipant && input.participantCount > 1,
    canDirectLeave: isGroup && input.isParticipant && !isTrip,
    mustLeaveViaTripPlanner: isTripMain && input.isParticipant,
    canLeaveSubchat: isTripSub && input.isParticipant,
  };
}

export interface SubchatCandidate {
  user_id: string;
  display_name: string;
  role?: string | null;
}

/** Travelers on the trip who are not yet in this sub chat. */
export function subchatAddCandidates(
  tripTravelers: SubchatCandidate[],
  subchatMemberIds: string[],
): SubchatCandidate[] {
  const inSubchat = new Set(subchatMemberIds);
  return tripTravelers.filter((t) => !inSubchat.has(t.user_id));
}
