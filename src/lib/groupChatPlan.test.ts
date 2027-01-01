import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildLocationMapUrl,
  groupChatOrganizerIds,
  groupChatRoleSubtitle,
  isGroupChatOrganizer,
  summarizeGroupPlan,
} from "./groupChatPlan.ts";

describe("groupChatPlan", () => {
  it("recognizes creator and co-organizers", () => {
    const conv = {
      id: "c1",
      created_by: "ada",
      participants: [
        { user_id: "ada", role: "owner" },
        { user_id: "nico", role: "moderator" },
        { user_id: "sam", role: "member" },
      ],
    };
    assert.equal(isGroupChatOrganizer(conv, "ada"), true);
    assert.equal(isGroupChatOrganizer(conv, "nico"), true);
    assert.equal(isGroupChatOrganizer(conv, "sam"), false);
    assert.deepEqual(groupChatOrganizerIds(conv).sort(), ["ada", "nico"]);
  });

  it("builds safe map URLs and blocks unsafe schemes", () => {
    assert.equal(
      buildLocationMapUrl("Studio A", "123 Main St, Charlotte NC"),
      "https://www.google.com/maps/search/?api=1&query=123%20Main%20St%2C%20Charlotte%20NC%2C%20Studio%20A",
    );
    assert.equal(
      buildLocationMapUrl("Studio A", null, "https://maps.apple.com/?q=Studio"),
      "https://maps.apple.com/?q=Studio",
    );
    assert.equal(
      buildLocationMapUrl("Studio A", null, "javascript:alert(1)"),
      "https://www.google.com/maps/search/?api=1&query=Studio%20A",
    );
  });

  it("summarizes board items and pending approvals", () => {
    const summary = summarizeGroupPlan(
      [
        {
          id: "1",
          conversation_id: "c1",
          kind: "moodboard",
          title: "Ref 1",
          detail: null,
          image_url: "https://example.com/1.jpg",
          map_url: null,
          done: false,
          claimed_by: null,
          claim_status: "none",
          created_by: "ada",
          created_at: "",
          updated_at: "",
        },
        {
          id: "2",
          conversation_id: "c1",
          kind: "checklist",
          title: "Bring 50mm lens",
          detail: null,
          image_url: null,
          map_url: null,
          done: false,
          claimed_by: "nico",
          claim_status: "pending",
          created_by: "ada",
          created_at: "",
          updated_at: "",
        },
        {
          id: "3",
          conversation_id: "c1",
          kind: "location",
          title: "Warehouse Loft",
          detail: "400 Trade St",
          image_url: null,
          map_url: null,
          done: false,
          claimed_by: null,
          claim_status: "none",
          created_by: "ada",
          created_at: "",
          updated_at: "",
        },
      ],
      [
        {
          id: "r1",
          conversation_id: "c1",
          user_id: "nico",
          role_title: "Videographer",
          status: "pending",
          reviewed_by: null,
          reviewed_at: null,
          created_at: "",
        },
      ],
      { conversation_id: "c1", event_date: "2027-01-09", event_time: "2:00 PM", notes: null, updated_by: "ada", updated_at: "" },
    );
    assert.equal(summary.moodboard, 1);
    assert.equal(summary.checklist, 1);
    assert.equal(summary.locations, 1);
    assert.equal(summary.hasDetails, true);
    assert.equal(summary.totalItems, 4);
    assert.equal(summary.pendingRoleRequests, 1);
    assert.equal(summary.pendingTaskClaims, 1);
    assert.equal(summary.totalPendingApprovals, 2);
  });

  it("formats header subtitles clearly", () => {
    assert.equal(
      groupChatRoleSubtitle({ myRole: null, myPendingRole: null, isOrganizer: false, pendingCount: 0 }),
      "Request a role",
    );
    assert.equal(
      groupChatRoleSubtitle({ myRole: null, myPendingRole: "Photographer", isOrganizer: false, pendingCount: 0 }),
      "Role requested: Photographer",
    );
    assert.equal(
      groupChatRoleSubtitle({ myRole: "Director", myPendingRole: null, isOrganizer: true, pendingCount: 2 }),
      "Your role: Director · 2 pending",
    );
  });
});
