/**
 * Builds the nsfwjs MobileNetV2 classifier. Runs inside nsfwModel.worker.ts,
 * so parsing the graph, compiling the backend, and the warm-up predict stay
 * off the UI thread. nsfwImageCheck falls back to calling this in the page
 * only when the worker cannot start.
 */
export const MODEL_URL = "/nsfw/mobilenet_v2/model.json";
const MODEL_CACHE = "indexeddb://ether-nsfw-mobilenet-v2-1";
const WASM_PATH = "/nsfw/wasm/";

export type Prediction = { className: string; probability: number };
export type ClassifyInput = ImageData | HTMLCanvasElement;

export type LoadedModel = {
  classify: (image: ClassifyInput) => Promise<Prediction[]>;
  model: { save: (url: string) => Promise<unknown> };
};

export async function createModel(): Promise<LoadedModel> {
  const tf = await import("@tensorflow/tfjs");
  const wasm = await import("@tensorflow/tfjs-backend-wasm");
  const { load } = await import("nsfwjs/core");
  tf.enableProdMode();
  // The threaded wasm binary needs cross-origin isolation, which this app
  // does not set. Force the single-thread binary we ship.
  tf.env().set("WASM_HAS_MULTITHREAD_SUPPORT", false);
  wasm.setWasmPaths(WASM_PATH);
  wasm.setThreadsCount(1);
  await selectBackend(tf);
  try {
    return (await load(MODEL_CACHE)) as unknown as LoadedModel;
  } catch {
    // No cached copy yet, or this WebView has no IndexedDB.
  }

  const model = (await load(MODEL_URL)) as unknown as LoadedModel;
  void model.model.save(MODEL_CACHE).catch((error) => {
    console.error("NSFW model cache skipped", error);
  });
  return model;
}

async function selectBackend(tf: typeof import("@tensorflow/tfjs")): Promise<void> {
  try {
    const webgl = await tf.setBackend("webgl");
    if (webgl && tf.getBackend() === "webgl") return;
  } catch {
    // This browser (or this worker) has no GPU backend.
  }
  try {
    const wasm = await tf.setBackend("wasm");
    if (wasm && tf.getBackend() === "wasm") return;
  } catch (error) {
    console.error("Image check wasm backend failed", error);
  }
  await tf.setBackend("cpu");
  await tf.ready();
}
