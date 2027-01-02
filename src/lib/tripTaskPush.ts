type Invoke = (name: string, options: { body: Record<string, unknown> }) => Promise<unknown>;
type Rpc = (fn: string, args: Record<string, unknown>) => Promise<unknown>;

/**
 * After someone marks a trip task or supply done, the database has stored a trip_task notice for
 * each person who should hear about it (organizer plus the sub chat or the trip, never the person
 * who finished it). Ask for the ones that also get a push, then hand each to the existing
 * send-push-notification function, which re-checks the stored notice and the person's settings.
 * Best effort: a failed push never undoes the tick.
 */
export async function pushTripTaskDone(
  itemId: string,
  invoke: Invoke,
  rpc: Rpc,
): Promise<number> {
  let targets: unknown;
  try {
    targets = await rpc("creative_trip_task_push_targets", { p_item: itemId });
  } catch {
    return 0;
  }
  const ids = Array.isArray(targets) ? targets.filter((id): id is string => typeof id === "string") : [];
  await Promise.all(
    ids.map((userId) =>
      invoke("send-push-notification", {
        body: { user_id: userId, notification_type: "trip_task", title: "Task done", data: { item_id: itemId } },
      }).catch(() => undefined),
    ),
  );
  return ids.length;
}
