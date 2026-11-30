import { test } from "node:test";
import assert from "node:assert/strict";
import { CHAT_ROLE_MAX, canEditChatRole, normalizeChatRole, sortChatMembers, subchatRemoval } from "./chatRoles.ts";

test("a chat role is trimmed, can be cleared, and has a length cap", () => {
  assert.deepEqual(normalizeChatRole("  Head   chef "), { value: "Head chef", error: null });
  assert.deepEqual(normalizeChatRole("   "), { value: null, error: null });
  assert.match(normalizeChatRole("x".repeat(CHAT_ROLE_MAX + 1)).error ?? "", /under 40/);
  assert.equal(normalizeChatRole("x".repeat(CHAT_ROLE_MAX)).error, null);
});

test("titles that read as authority are kept for the organizer", () => {
  assert.match(normalizeChatRole("Organizer").error ?? "", /describes what you do/);
  assert.match(normalizeChatRole("ether staff").error ?? "", /describes what you do/);
  assert.equal(normalizeChatRole("Organizer", { canUseReserved: true }).error, null);
  assert.equal(normalizeChatRole("Chef").error, null);
});

test("you edit your own role; the organizer edits anyone's", () => {
  assert.equal(canEditChatRole("a", "a", false), true);
  assert.equal(canEditChatRole("a", "b", false), false);
  assert.equal(canEditChatRole("a", "b", true), true);
  assert.equal(canEditChatRole(undefined, "b", true), false);
});

test("the members list shows you first, then people with roles", () => {
  const m = (user_id: string, name: string, role: string | null = null) => ({ user_id, project_role_name: role, profile: { display_name: name } });
  const order = sortChatMembers([m("1", "Zed"), m("2", "Amy"), m("3", "Bo", "Chef"), m("me", "Me")], "me").map((x) => x.user_id);
  assert.deepEqual(order, ["me", "3", "2", "1"]);
});

test("trip sub chats: anyone leaves; the opener or the organizer removes others; nobody removes the organizer", () => {
  const chat = { openerId: "amy", organizerId: "org" };
  assert.equal(subchatRemoval("bo", "bo", chat), "leave");
  assert.equal(subchatRemoval("amy", "bo", chat), "remove");
  assert.equal(subchatRemoval("org", "bo", chat), "remove");
  assert.equal(subchatRemoval("org", "amy", chat), "remove");
  assert.equal(subchatRemoval("cy", "bo", chat), null);
  assert.equal(subchatRemoval("amy", "org", chat), null);
  assert.equal(subchatRemoval(undefined, "bo", chat), null);
});
