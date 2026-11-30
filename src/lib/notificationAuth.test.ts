import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  authorizeApplicationAccepted,
  authorizeContentSubmission,
  authorizeDirectMessage,
  authorizeGuestApplication,
  authorizeNewApplication,
  authorizeNewContent,
  authorizePartnerAccepted,
  authorizeRsvpConfirmation,
  authorizeTransactionalEmail,
  authorizeUserNotification,
  invoiceDelivery,
  loadUserNotificationFacts,
  messagePreview,
} from "../../supabase/functions/_shared/notification-auth.mjs";

const caller = "11111111-1111-4111-8111-111111111111";
const recipient = "22222222-2222-4222-8222-222222222222";
const conversation = "33333333-3333-4333-8333-333333333333";
const messageId = "44444444-4444-4444-8444-444444444444";
const projectId = "55555555-5555-4555-8555-555555555555";
const postId = "66666666-6666-4666-8666-666666666666";
const storyId = "77777777-7777-4777-8777-777777777777";
const streamId = "88888888-8888-4888-8888-888888888888";
const eventId = "99999999-9999-4999-8999-999999999999";
const rsvpId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const storedMessage = {
  id: messageId,
  conversation_id: conversation,
  sender_id: caller,
  content: "Meet me at the studio",
  media_type: null,
};

function dm(overrides: Record<string, unknown> = {}) {
  return authorizeDirectMessage({
    callerId: caller,
    recipientId: recipient,
    conversationId: conversation,
    messageId,
    message: storedMessage,
    participantIds: [caller, recipient],
    ...overrides,
  });
}

describe("direct message notification", () => {
  it("rejects a caller the session cannot identify", () => {
    const result = dm({ callerId: null });
    assert.equal(result.ok, false);
    assert.equal(result.status, 401);
  });

  it("requires a conversation or a message", () => {
    const result = dm({ conversationId: "", messageId: "" });
    assert.equal(result.status, 400);
  });

  it("rejects a caller who did not send the stored message", () => {
    const result = dm({ message: { ...storedMessage, sender_id: recipient } });
    assert.equal(result.status, 403);
  });

  it("rejects a recipient who is not in the conversation", () => {
    const result = dm({ participantIds: [caller] });
    assert.equal(result.status, 403);
  });

  it("uses the stored message, ignoring any preview supplied beside it", () => {
    const result = dm();
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.preview, "Meet me at the studio");
    assert.equal(messagePreview({ content: "  ", media_type: "video" }), "Sent a video");
  });

  it("renders a listening-party card as a human line, not the raw payload", () => {
    const content = 'ether-card:{"kind":"listen","session":"09bd2855-8788-4972-a97d-88128838e38c","hostId":"db971d12-6b59-4cca-af17-96adc6cd486a","source":"ether","title":"Alone","artist":"Cadre","href":"/profile/x/music","trackId":"t1","party":"09bd2855-8788-4972-a97d-88128838e38c","partyKind":"track"}';
    const result = dm({ message: { ...storedMessage, content } });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.preview, "invited you to a listening party: Alone");
    assert.equal(result.preview.includes("ether-card"), false);
    assert.equal(result.preview.includes("09bd2855"), false);
    assert.equal(result.preview.includes("db971"), false);
  });
});

describe("user push and email", () => {
  it("builds a follow notice from the profile, not a supplied title", () => {
    const result = authorizeUserNotification({
      callerId: caller,
      recipientId: recipient,
      notificationType: "follow",
      data: {},
      facts: { callerName: "Ada", followsRecipient: true },
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.title, "New follower");
    assert.equal(result.body, "Ada added you to favorites");
  });

  it("refuses a follow that is not stored", () => {
    const result = authorizeUserNotification({
      callerId: caller,
      recipientId: recipient,
      notificationType: "follow",
      data: {},
      facts: { callerName: "Ada", followsRecipient: false },
    });
    assert.equal(result.status, 403);
  });

  it("refuses a like when the post belongs to someone else", () => {
    const result = authorizeUserNotification({
      callerId: caller,
      recipientId: recipient,
      notificationType: "like",
      data: { post_id: postId },
      facts: { postLike: { ownerId: caller, content: "nope" } },
    });
    assert.equal(result.status, 403);
  });

  it("uses the stored post caption", () => {
    const result = authorizeUserNotification({
      callerId: caller,
      recipientId: recipient,
      notificationType: "like",
      data: { post_id: postId },
      facts: { callerName: "Ada", postLike: { ownerId: recipient, content: "Real caption" } },
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.body, "Real caption");
    assert.equal(result.title, "Ada liked your post");
  });

  it("requires a story reaction on that recipient's story", () => {
    const missing = authorizeUserNotification({
      callerId: caller,
      recipientId: recipient,
      notificationType: "like",
      data: { story_id: storyId },
      facts: {},
    });
    assert.equal(missing.status, 403);
  });

  it("refuses a live alert from someone who is not the host", () => {
    const result = authorizeUserNotification({
      callerId: caller,
      recipientId: recipient,
      notificationType: "live_stream",
      data: { stream_id: streamId },
      facts: { stream: { hostId: recipient }, recipientFollowsCaller: true },
    });
    assert.equal(result.status, 403);
  });

  it("refuses message, invite, and other freeform types", () => {
    for (const notificationType of ["message", "project_invite", "event_reminder", "admin"]) {
      const result = authorizeUserNotification({
        callerId: caller,
        recipientId: recipient,
        notificationType,
        data: {},
        facts: {},
      });
      assert.equal(result.status, 403, notificationType);
    }
  });

  it("loads the follow and the caller name the notice is allowed to use", async () => {
    const facts = await loadUserNotificationFacts(stubDb({
      profiles: [{ user_id: caller, display_name: "Ada" }],
      favorite_friends: [{ user_id: caller, friend_user_id: recipient }],
    }), {
      callerId: caller,
      recipientId: recipient,
      notificationType: "follow",
      data: {},
    });
    const result = authorizeUserNotification({
      callerId: caller,
      recipientId: recipient,
      notificationType: "follow",
      data: { title: "You won a prize" },
      facts,
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.body, "Ada added you to favorites");
  });
});

describe("application and content notices", () => {
  it("notifies the project's creator with the stored application", () => {
    const spoofed = authorizeNewApplication({
      callerId: caller,
      role: "authenticated",
      project: { id: projectId, creator_id: recipient, title: "Real film" },
      application: {
        project_id: projectId,
        applicant_id: caller,
        applicant_name: "Ada",
        role_name: "Editor",
      },
    });
    assert.equal(spoofed.ok, true);
    if (!spoofed.ok) return;
    assert.equal(spoofed.recipientId, recipient);
    assert.equal(spoofed.projectTitle, "Real film");
    assert.equal(spoofed.applicantName, "Ada");
  });

  it("refuses an application the caller did not file", () => {
    const result = authorizeNewApplication({
      callerId: caller,
      role: "authenticated",
      project: { id: projectId, creator_id: recipient, title: "Real film" },
      application: { project_id: projectId, applicant_id: recipient, applicant_name: "Fake" },
    });
    assert.equal(result.status, 403);
  });

  it("lets only the owner announce an accepted application", () => {
    const denied = authorizeApplicationAccepted({
      callerId: caller,
      role: "authenticated",
      project: { id: projectId, creator_id: recipient, title: "Real film" },
      application: { project_id: projectId, applicant_id: caller, status: "accepted", role_name: "Editor" },
    });
    assert.equal(denied.status, 403);
    const allowed = authorizeApplicationAccepted({
      callerId: recipient,
      role: "authenticated",
      project: { id: projectId, creator_id: recipient, title: "Real film" },
      application: { project_id: projectId, applicant_id: caller, status: "accepted", role_name: "Editor" },
    });
    assert.equal(allowed.ok, true);
    if (!allowed.ok) return;
    assert.equal(allowed.roleTitle, "Editor");
  });

  it("sends a guest application to the stored creator and applicant", () => {
    const result = authorizeGuestApplication({
      role: "anon",
      project: { id: projectId, creator_id: recipient, title: "Real film" },
      application: {
        project_id: projectId,
        email: "guest@example.com",
        name: "Guest",
        role_name: "PA",
        portfolio_link: "javascript:alert(1)",
        message: "Hello",
      },
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.creatorId, recipient);
    assert.equal(result.applicantEmail, "guest@example.com");
    assert.equal(result.portfolioLink, null);
    assert.equal(result.applicantName, "Guest");
  });

  it("requires the caller to own the content submission", () => {
    const result = authorizeContentSubmission({
      callerId: caller,
      role: "authenticated",
      network: { id: projectId, owner_id: recipient, name: "LC Cinema" },
      submission: { network_id: projectId, submitter_id: recipient, title: "Short", content_type: "short_film" },
      submitterName: "Ada",
    });
    assert.equal(result.status, 403);
  });

  it("uses the stored event title and requires the creator", () => {
    const denied = authorizeNewContent({
      callerId: caller,
      role: "authenticated",
      contentType: "event",
      record: { id: eventId, creator_id: recipient, title: "Opening night" },
      creatorName: "Ada",
    });
    assert.equal(denied.status, 403);
    const allowed = authorizeNewContent({
      callerId: recipient,
      role: "authenticated",
      contentType: "event",
      record: { id: eventId, creator_id: recipient, title: "Opening night", description: "Doors at 7" },
      creatorName: "Host",
    });
    assert.equal(allowed.ok, true);
    if (!allowed.ok || allowed.skip) return;
    assert.equal(allowed.title, "Opening night");
    assert.equal(allowed.creatorName, "Host");
  });
});

describe("other senders", () => {
  it("allows transactional email only from the service role", () => {
    assert.equal(authorizeTransactionalEmail({ role: "anon" }).status, 401);
    assert.equal(authorizeTransactionalEmail({ role: "authenticated" }).status, 401);
    assert.equal(authorizeTransactionalEmail({ role: "service_role" }).ok, true);
  });

  it("sends an RSVP confirmation only to the person on the row", () => {
    const guest = authorizeRsvpConfirmation({
      callerId: null,
      role: "anon",
      eventId,
      rsvpId,
      rsvp: { event_id: eventId, user_id: null },
      eventCreatorId: recipient,
    });
    assert.equal(guest.ok, true);
    const stranger = authorizeRsvpConfirmation({
      callerId: caller,
      role: "authenticated",
      eventId,
      rsvpId,
      rsvp: { event_id: eventId, user_id: recipient },
      eventCreatorId: projectId,
    });
    assert.equal(stranger.status, 403);
    const host = authorizeRsvpConfirmation({
      callerId: caller,
      role: "authenticated",
      eventId,
      rsvpId,
      rsvp: { event_id: eventId, user_id: recipient },
      eventCreatorId: caller,
    });
    assert.equal(host.ok, true);
    const mismatch = authorizeRsvpConfirmation({
      callerId: null,
      role: "anon",
      eventId,
      rsvpId,
      rsvp: { event_id: projectId, user_id: null },
      eventCreatorId: recipient,
    });
    assert.equal(mismatch.status, 400);
    const missing = authorizeRsvpConfirmation({
      callerId: null,
      role: "anon",
      eventId: "",
      rsvpId: "",
      rsvp: null,
      eventCreatorId: null,
    });
    assert.equal(missing.status, 400);
  });

  it("sends a partner welcome to the stored contact", () => {
    const result = authorizePartnerAccepted({
      callerIsAdmin: true,
      application: { id: projectId, status: "approved", contact_email: "ada@example.com", business_name: "Ada Studio" },
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.email, "ada@example.com");
    assert.equal(result.businessName, "Ada Studio");
    assert.equal(authorizePartnerAccepted({
      callerIsAdmin: true,
      application: { id: projectId, status: "pending", contact_email: "ada@example.com", business_name: "Ada" },
    }).status, 403);
  });

  it("sends an invoice to the stored recipient from the owner's account", () => {
    const result = invoiceDelivery({
      profileName: "Ada <script>",
      accountEmail: "ada@example.com",
      storedRecipient: "client@example.com",
    });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.destination, "client@example.com");
    assert.equal(result.senderName, "Ada script");
    assert.equal(result.replyTo, "ada@example.com");
    assert.equal(invoiceDelivery({ profileName: "Ada", accountEmail: "ada@example.com", storedRecipient: "  " }).status, 400);
  });
});

function stubDb(tables: Record<string, Array<Record<string, unknown>>>) {
  return {
    from(table: string) {
      const filters: Array<[string, unknown]> = [];
      const api = {
        select() {
          return api;
        },
        eq(column: string, value: unknown) {
          filters.push([column, value]);
          return api;
        },
        async maybeSingle() {
          const found = (tables[table] ?? []).find((row) => filters.every(([column, value]) => row[column] === value));
          return { data: found ?? null };
        },
      };
      return api;
    },
  };
}

describe("match notifications", () => {
  it("only a live mutual connection can notify, and the copy says connected", () => {
    const allowed = authorizeUserNotification({
      callerId: caller,
      recipientId: recipient,
      notificationType: "match",
      data: {},
      facts: { callerName: "Rezza", match: { active: true, conversationId: conversation } },
    });
    assert.deepEqual(allowed, { ok: true, title: "You connected", body: "You and Rezza both connected. Say hello.", data: { user_id: caller, conversation_id: conversation } });
    for (const match of [null, { active: false, conversationId: conversation }]) {
      const denied = authorizeUserNotification({ callerId: caller, recipientId: recipient, notificationType: "match", data: {}, facts: { callerName: "Rezza", match } });
      assert.equal(denied.ok, false);
    }
  });

  it("looks the match up by the sorted pair", async () => {
    const seen = [];
    const supabase = {
      from(table) {
        const filters = [];
        const query = {
          select: () => query,
          eq: (column, value) => { filters.push([column, value]); return query; },
          maybeSingle: async () => {
            seen.push([table, filters]);
            if (table === "creative_matches") return { data: { active: true, conversation_id: conversation } };
            return { data: { display_name: "Rezza" } };
          },
        };
        return query;
      },
    };
    const facts = await loadUserNotificationFacts(supabase, { callerId: recipient, recipientId: caller, notificationType: "match", data: {} });
    assert.deepEqual(facts.match, { active: true, conversationId: conversation });
    assert.deepEqual(seen.find(([table]) => table === "creative_matches")[1], [["first_id", caller], ["second_id", recipient]]);
  });
});

describe("item invite notifications", () => {
  const inviteId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const fresh = (overrides: Record<string, unknown> = {}) => ({
    id: inviteId,
    status: "pending",
    createdAt: new Date().toISOString(),
    itemType: "event",
    itemId: eventId,
    title: "Gallery night",
    ...overrides,
  });
  const ask = (itemInvite: unknown) =>
    authorizeUserNotification({
      callerId: caller,
      recipientId: recipient,
      notificationType: "item_invite",
      data: { invite_id: inviteId, title: "Ignored from the body" },
      facts: { callerName: "Cadre", itemInvite },
    });

  it("builds the copy from the stored invite, not the request", () => {
    assert.deepEqual(ask(fresh()), {
      ok: true,
      title: "Cadre invited you to Gallery night",
      body: "Tap RSVP to see the event.",
      data: { invite_id: inviteId, item_type: "event", item_id: eventId, path: `/event/${eventId}` },
    });
    const project = ask(fresh({ itemType: "project", itemId: projectId, title: null }));
    assert.equal(project.ok && project.title, "Cadre invited you to a project");
    assert.equal(project.ok && project.data.path, `/project/${projectId}`);
  });

  it("refuses a missing, answered, stale or odd invite", () => {
    for (const invite of [
      null,
      fresh({ status: "accepted" }),
      fresh({ status: "declined" }),
      fresh({ createdAt: new Date(Date.now() - 16 * 60_000).toISOString() }),
      fresh({ createdAt: "not a date" }),
      fresh({ itemType: "post" }),
    ]) {
      assert.equal(ask(invite).ok, false);
    }
  });

  it("loads the invite by sender and recipient, and needs the in-app notice", async () => {
    const seen: [string, [string, string][]][] = [];
    const build = (hasNotice: boolean) => ({
      from(table: string) {
        const filters: [string, string][] = [];
        const query = {
          select: () => query,
          eq: (column: string, value: string) => { filters.push([column, value]); return query; },
          maybeSingle: async () => {
            seen.push([table, filters]);
            if (table === "item_invites") return { data: { id: inviteId, status: "pending", created_at: "2026-11-15T12:00:00Z", item_type: "event", item_id: eventId } };
            if (table === "notifications") return { data: hasNotice ? { id: "n1" } : null };
            if (table === "events") return { data: { title: "Gallery night" } };
            return { data: { display_name: "Cadre" } };
          },
        };
        return query;
      },
    });
    const facts = await loadUserNotificationFacts(build(true), { callerId: caller, recipientId: recipient, notificationType: "item_invite", data: { invite_id: inviteId } });
    assert.equal(facts.itemInvite.title, "Gallery night");
    assert.deepEqual(seen.find(([table]) => table === "item_invites")?.[1], [["id", inviteId], ["sender_id", caller], ["recipient_id", recipient]]);
    const quiet = await loadUserNotificationFacts(build(false), { callerId: caller, recipientId: recipient, notificationType: "item_invite", data: { invite_id: inviteId } });
    assert.equal(quiet.itemInvite, null);
  });
});

describe("trip_task push (EE-48 follow-up)", () => {
  const itemId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const tripId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const recent = () => new Date(Date.now() - 60_000).toISOString();
  const facts = (over: Record<string, unknown> = {}, notice: Record<string, unknown> | null = {}) => ({
    callerName: "Bo",
    tripTask: {
      done: true,
      completedBy: caller,
      completedAt: recent(),
      notice: notice && {
        push: true,
        completedBy: caller,
        tripId,
        conversationId: conversation,
        title: "Task done · Chef week",
        body: "Bo finished: Prep sauces (Chef)",
        createdAt: recent(),
        ...notice,
      },
      ...over,
    },
  });
  const ask = (f: unknown, data: Record<string, unknown> = { item_id: itemId }, recipientId = recipient) =>
    authorizeUserNotification({ callerId: caller, recipientId, notificationType: "trip_task", data, facts: f });

  it("sends the stored notice copy to a stored recipient, opening the item's chat", () => {
    assert.deepEqual(ask(facts()), {
      ok: true,
      title: "Task done · Chef week",
      body: "Bo finished: Prep sauces (Chef)",
      data: { item_id: itemId, trip_id: tripId, conversation_id: conversation },
    });
  });

  it("refuses the completer themselves, people without a notice, muted (push=false) and stale items", () => {
    assert.equal(ask(facts(), undefined, caller).ok, false);
    assert.equal(ask(facts({}, null)).status, 403);
    assert.equal(ask(facts({}, { push: false })).status, 403);
    assert.equal(ask(facts({ completedBy: recipient })).status, 403);
    assert.equal(ask(facts({ done: false })).status, 403);
    assert.equal(ask(facts({ completedAt: new Date(Date.now() - 16 * 60_000).toISOString() })).status, 403);
    assert.equal(ask(facts({}, { createdAt: new Date(Date.now() - 16 * 60_000).toISOString() })).status, 403);
    assert.equal(ask(facts(), {}).status, 400);
    assert.equal(ask(null).status, 403);
  });

  it("loads the item and the recipient's newest trip_task notice for it", async () => {
    const seen: [string, [string, string][]][] = [];
    const client = {
      from(table: string) {
        const filters: [string, string][] = [];
        const query = {
          select: () => query,
          eq: (column: string, value: string) => { filters.push([column, value]); return query; },
          order: () => query,
          limit: async () => {
            seen.push([table, filters]);
            return { data: [{ title: "Task done · Chef week", body: "Bo finished: Prep sauces", created_at: "2026-11-30T12:00:00Z",
              data: { push: true, completed_by: caller, trip_id: tripId, conversation_id: conversation } }] };
          },
          maybeSingle: async () => {
            seen.push([table, filters]);
            if (table === "creative_trip_board") return { data: { id: itemId, done: true, completed_by: caller, completed_at: "2026-11-30T12:00:00Z" } };
            return { data: { display_name: "Bo" } };
          },
        };
        return query;
      },
    };
    const f = await loadUserNotificationFacts(client, { callerId: caller, recipientId: recipient, notificationType: "trip_task", data: { item_id: itemId } });
    assert.deepEqual(seen.find(([t]) => t === "notifications")?.[1], [["user_id", recipient], ["type", "trip_task"], ["data->>item_id", itemId]]);
    assert.equal(f.tripTask.completedBy, caller);
    assert.deepEqual(f.tripTask.notice, { push: true, completedBy: caller, tripId, conversationId: conversation, title: "Task done · Chef week",
      body: "Bo finished: Prep sauces", createdAt: "2026-11-30T12:00:00Z" });
  });
});
