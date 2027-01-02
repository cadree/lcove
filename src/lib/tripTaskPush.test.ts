import { test } from "node:test";
import assert from "node:assert/strict";
import { pushTripTaskDone } from "./tripTaskPush.ts";

const item = "11111111-1111-4111-8111-111111111111";
const org = "22222222-2222-4222-8222-222222222222";
const amy = "33333333-3333-4333-8333-333333333333";

function recorder(fail: number[] = []) {
  const calls: [string, { body: Record<string, unknown> }][] = [];
  const invoke = async (name: string, options: { body: Record<string, unknown> }) => {
    calls.push([name, options]);
    if (fail.includes(calls.length)) throw new Error("boom");
    return {};
  };
  return { calls, invoke };
}

test("each push target the database returns goes to send-push-notification with only the item id", async () => {
  const asked: [string, Record<string, unknown>][] = [];
  const { calls, invoke } = recorder();
  const sent = await pushTripTaskDone(item, invoke, async (fn, args) => {
    asked.push([fn, args]);
    return [org, amy];
  });
  assert.equal(sent, 2);
  assert.deepEqual(asked, [["creative_trip_task_push_targets", { p_item: item }]]);
  assert.deepEqual(
    calls,
    [org, amy].map((user_id) => ["send-push-notification", { body: { user_id, notification_type: "trip_task", title: "Task done", data: { item_id: item } } }]),
  );
});

test("nothing is pushed when nobody should be, or the lookup fails", async () => {
  const { calls, invoke } = recorder();
  assert.equal(await pushTripTaskDone(item, invoke, async () => []), 0);
  assert.equal(await pushTripTaskDone(item, invoke, async () => null), 0);
  assert.equal(await pushTripTaskDone(item, invoke, async () => { throw new Error("offline"); }), 0);
  assert.equal(calls.length, 0);
});

test("one failed push does not stop the others", async () => {
  const { calls, invoke } = recorder([1]);
  assert.equal(await pushTripTaskDone(item, invoke, async () => [org, amy]), 2);
  assert.equal(calls.length, 2);
});
