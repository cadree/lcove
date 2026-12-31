import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { subchatAddCandidates, tripChatActions } from "./tripChatActions.ts";

describe("tripChatActions", () => {
  it("lets the organizer invite from a 1-member trip main chat, hides broken New sub chat and direct Leave", () => {
    assert.deepEqual(
      tripChatActions({
        travelTripId: "trip-1",
        isSubgroup: false,
        isParticipant: true,
        isTripOrganizer: true,
        isSubchatOpener: true,
        participantCount: 1,
        conversationType: "group",
      }),
     {
      canInviteToTrip: true,
      canAddToSubchat: false,
      canCreateSubchat: false,
      canDirectLeave: false,
      mustLeaveViaTripPlanner: true,
      canLeaveSubchat: false,
    });
  });

  it("enables New sub chat once a trip main chat has 2+ travelers", () => {
    assert.deepEqual(
      tripChatActions({
        travelTripId: "trip-1",
        isSubgroup: false,
        isParticipant: true,
        isTripOrganizer: false,
        isSubchatOpener: false,
        participantCount: 2,
        conversationType: "group",
      }),
     {
      canInviteToTrip: false,
      canAddToSubchat: false,
      canCreateSubchat: true,
      canDirectLeave: false,
      mustLeaveViaTripPlanner: true,
      canLeaveSubchat: false,
    });
  });

  it("lets the organizer or sub chat opener add travelers inside a trip sub chat", () => {
    assert.deepEqual(
      tripChatActions({
        travelTripId: "trip-1",
        isSubgroup: true,
        isParticipant: true,
        isTripOrganizer: false,
        isSubchatOpener: true,
        participantCount: 2,
        conversationType: "group",
      }),
     {
      canInviteToTrip: false,
      canAddToSubchat: true,
      canCreateSubchat: false,
      canDirectLeave: false,
      mustLeaveViaTripPlanner: false,
      canLeaveSubchat: true,
    });

    // Organizer viewing a sub chat in oversight mode (not a participant) can still add travelers
    assert.deepEqual(
      tripChatActions({
        travelTripId: "trip-1",
        isSubgroup: true,
        isParticipant: false,
        isTripOrganizer: true,
        isSubchatOpener: false,
        participantCount: 2,
        conversationType: "group",
      }),
     {
      canInviteToTrip: false,
      canAddToSubchat: true,
      canCreateSubchat: false,
      canDirectLeave: false,
      mustLeaveViaTripPlanner: false,
      canLeaveSubchat: false,
    });
  });

  it("preserves direct Leave group for normal non-trip group chats", () => {
    assert.deepEqual(
      tripChatActions({
        travelTripId: null,
        isSubgroup: false,
        isParticipant: true,
        isTripOrganizer: false,
        isSubchatOpener: false,
        participantCount: 3,
        conversationType: "group",
      }),
     {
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
    assert.deepEqual(subchatAddCandidates(travelers, ["u1", "u2"]), [
      { user_id: "u3", display_name: "Maya", role: null },
    ]);
    assert.deepEqual(subchatAddCandidates(travelers, ["u1", "u2", "u3"]), []);
  });
});
