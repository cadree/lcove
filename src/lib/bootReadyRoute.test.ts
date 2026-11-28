import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { onFirstScreenReady, routeFallbackShown, routeTreeCommitted } from "./bootReady.ts";

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

// One process per file, so the module's one-way "ready" latch starts unset here.
describe("route readiness", () => {
  it("is not ready while the Suspense fallback is on screen, even after the route tree mounted", async () => {
    let ready = 0;
    onFirstScreenReady(() => { ready += 1; });
    const fallbackGone = routeFallbackShown();
    routeTreeCommitted();
    await tick();
    assert.equal(ready, 0);
    fallbackGone();
    assert.equal(ready, 1);
  });
});
