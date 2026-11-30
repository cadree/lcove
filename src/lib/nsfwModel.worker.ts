/// <reference lib="webworker" />
import { createModel, type LoadedModel } from "./nsfwModel.ts";

/**
 * The image-check model lives here so its load (about 1.5 s of solid
 * main-thread work, then a warm-up predict) never freezes taps and scrolling.
 */
type Request = { type: "load" } | { type: "classify"; id: number; image: ImageData };

const scope = self as unknown as DedicatedWorkerGlobalScope;
let model: Promise<LoadedModel> | null = null;

function getModel(): Promise<LoadedModel> {
  if (!model) {
    model = createModel().catch((error) => {
      model = null;
      throw error;
    });
  }
  return model;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

scope.onmessage = async (event: MessageEvent<Request>) => {
  const request = event.data;
  if (request.type === "load") {
    try {
      await getModel();
      scope.postMessage({ type: "ready" });
    } catch (error) {
      scope.postMessage({ type: "failed", error: message(error) });
    }
    return;
  }
  try {
    const loaded = await getModel();
    const predictions = await loaded.classify(request.image);
    scope.postMessage({ type: "result", id: request.id, predictions });
  } catch (error) {
    scope.postMessage({ type: "result", id: request.id, error: message(error) });
  }
};
