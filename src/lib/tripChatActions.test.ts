import { describe, expect, it } from "vitest";
import { subchatAddCandidates, tripChatActions } from "./tripChatActions";

describe("tripChatActions", () => {
  it("lets the organizer invite from a 1-member trip main chat, hides broken New sub chat and direct Leave", () => {
    expect(
      tripChatActions({
        travelTripId: "trip-1",
        isSubgroup: false,
        isParticipant: true,
        isTripOrganizer: true,
        isSubchatOpener: true,
        participantCount: 1,
        conversationType: "group",
      }),
    ).toEqual({
      canInviteToTrip: true,
      canAddToSubchat: false,
      canCreateSubchat: false,
      canDirectLeave: false,
      mustLeaveViaTripPlanner: true,
      canLeaveSubchat: false,
    });
  });

  it("enables New sub chat once a trip main chat has 2+ travelers", () => {
    expect(
      tripChatActions({
        travelTripId: "trip-1",
        isSubgroup: false,
        isParticipant: true,
        isTripOrganizer: false,
        isSubchatOpener: false,
        participantCount: 2,
        conversationType: "group",
      }),
    ).toEqual({
      canInviteToTrip: false,
      canAddToSubchat: false,
      canCreateSubchat: true,
      canDirectLeave: false,
      mustLeaveViaTripPlanner: true,
      canLeaveSubchat: false,
    });
  });

  it("lets the organizer or sub chat opener add travelers inside a trip sub chat", () => {
    expect(
      tripChatActions({
        travelTripId: "trip-1",
        isSubgroup: true,
        isParticipant: true,
        isTripOrganizer: false,
        isSubchatOpener: true,
        participantCount: 2,
        conversationType: "group",
      }),
    ).toEqual({
      canInviteToTrip: false,
      canAddToSubchat: true,
      canCreateSubchat: false,
      canDirectLeave: false,
      mustLeaveViaTripPlanner: false,
      canLeaveSubchat: true,
    });

    // Organizer viewing a sub chat in oversight mode (not a participant) can still add travelers
    expect(
      tripChatActions({
        travelTripId: "trip-1",
        isSubgroup: true,
        isParticipant: false,
        isTripOrganizer: true,
        isSubchatOpener: false,
        participantCount: 2,
        conversationType: "group",
      }),
    ).toEqual({
      canInviteToTrip: false,
      canAddToSubchat: true,
      canCreateSubchat: false,
      canDirectLeave: false,
      mustLeaveViaTripPlanner: false,
      canLeaveSubchat: false,
    });
  });

  it("preserves direct Leave group for normal non-trip group chats", () => {
    expect(
      tripChatActions({
        travelTripId: null,
        isSubgroup: false,
        isParticipant: true,
        isTripOrganizer: false,
        isSubchatOpener: false,
        participantCount: 3,
        conversationType: "group",
      }),
    ).toEqual({
      canInviteToTrip: false,
      canAddToSubchat: false,
      canCreateSubchat: false,
      canDirectLeave: true,
      mustLeaveViaTripPlanner: false,
      canLeaveSubchat: false,
    });
  });
});

describe("subchatAddCandidates", () => {
  it("returns only trip travelers not already in the sub chat", () => {
    const travelers = [
      { user_id: "u1", display_name: "Ada", role: "Organizer" },
      { user_id: "u2", display_name: "Nico", role: "Driver" },
      { user_id: "u3", display_name: "Maya", role: null },
    ];
    expect(subchatAddCandidates(travelers, ["u1", "u2"])).toEqual([
      { user_id: "u3", display_name: "Maya", role: null },
    ]);
    expect(subchatAddCandidates(travelers, ["u1", "u2", "u3"])).toEqual([]);
  });
});
