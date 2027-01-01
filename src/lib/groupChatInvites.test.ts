import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { groupInvitePath, groupInvitePathFromUrl, inviteProblem, inviteUrl } from "./groupChatInvites.ts";

const token = "a".repeat(64);

describe("group chat invite links", () => {
  it("accepts a 64-character hex token and rejects ids", () => {
    assert.equal(groupInvitePath(token), `/invite/${token}`);
    assert.equal(groupInvitePath("123"), null);
    assert.equal(groupInvitePathFromUrl(`/invite/${token}?x=1`), `/invite/${token}`);
    assert.equal(groupInvitePathFromUrl("/messages"), null);
    assert.equal(groupInvitePathFromUrl("//evil.example/invite/" + token), null);
  });

  it("builds the public invite url", () => {
    assert.equal(inviteUrl(token), `https://etherbylcove.com/invite/${token}`);
  });

  it("explains refused links", () => {
    assert.match(inviteProblem("expired"), /expired/);
    assert.match(inviteProblem("revoked"), /turned off/);
    assert.match(inviteProblem("exhausted"), /used up/);
  });
});
