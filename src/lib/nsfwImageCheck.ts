import { decideExplicit, shouldCheckImage } from "@/lib/nsfwGate";

/**
 * Lazy image check. TensorFlow, its wasm backend, and nsfwjs load after
 * sign-in (idle, or when an upload control mounts), not with the first
 * paint, and inside nsfwModel.worker.ts so the load never freezes the app.
 * Weights and wasm binaries stay in /nsfw as static files.
 *
 * The picture is drawn with its long side at 224 pixels before classify.
 * The model input is 224. A full-resolution photo is not the slow part.
 * The published MobileNetV2 weights are already small on disk. A larger
 * nsfwjs graph would be slower. The wasm backend runs that graph. WebGL
 * is used when this browser actually selects it.
 *
 * On iOS, CapacitorHttp leaves same-origin requests on the WebView, so
 * this file, the wasm binaries, and the code-split chunk load from the
 * app bundle. If the model cannot load or the picture cannot be decoded,
 * the upload proceeds.
 */
const MODEL_INPUT = 224;

type Prediction = { className: string; probability: number };

/** Classifies a 224px canvas, in the model worker when it started, else in the page. */
type Classifier = { classify: (canvas: HTMLCanvasElement) => Promise<Prediction[]> };

export type ImageReview = { ok: true } | { ok: false; message: string };

let loading: Promise<Classifier | null> | null = null;
let classifyChain: Promise<unknown> = Promise.resolve();

export async function reviewImageUpload(file: Blob, name = ""): Promise<ImageReview> {
  try {
    const header = new Uint8Array(await file.slice(0, 32).arrayBuffer());
    if (!shouldCheckImage(name, file.type || "", header)) return { ok: true };

    const model = await loadModel();
    if (!model) return { ok: true };

    const canvas = await imageCanvas(file);
    if (!canvas) {
      console.error("Image check could not read the file; allowing the upload");
      return { ok: true };
    }

    const predictions = await enqueue(() => model.classify(canvas));
    const decision = decideExplicit(predictions);
    if (decision.action === "block") {
      console.warn(`Image upload blocked (${decision.label} ${decision.probability.toFixed(2)})`);
      return { ok: false, message: decision.message };
    }
    return { ok: true };
  } catch (error) {
    console.error("Image check failed open", error);
    return { ok: true };
  }
}

/**
 * Signed-in only, and only after the document load event, so landing and
 * the signed-out feed never request the model and the download is off the
 * first paint. A file input mounted later (a composer or upload control)
 * starts the same load without waiting out the idle timeout.
 * Returns a cleanup that cancels a start that has not run yet.
 */
export function watchImageCheckPrefetch(signedIn: boolean): () => void {
  if (!signedIn || typeof window === "undefined") return () => {};
  let stopped = false;
  let armed = false;
  let idle: number | undefined;
  let fallback: number | undefined;
  const start = () => {
    if (!stopped) void loadModel();
  };
  const arm = () => {
    if (stopped || armed) return;
    armed = true;
    const id = window.requestIdleCallback?.(start, { timeout: 3_000 });
    if (id !== undefined) idle = id;
    else fallback = window.setTimeout(start, 1_500);
  };
  const onLoad = () => arm();
  if (document.readyState === "complete") arm();
  else window.addEventListener("load", onLoad, { once: true });
  const observer = new MutationObserver((mutations) => {
    if (stopped || document.readyState !== "complete") return;
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.matches('input[type="file"]') || node.querySelector('input[type="file"]')) {
          start();
          return;
        }
      }
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  return () => {
    stopped = true;
    observer.disconnect();
    window.removeEventListener("load", onLoad);
    if (idle !== undefined) window.cancelIdleCallback?.(idle);
    if (fallback !== undefined) window.clearTimeout(fallback);
  };
}

function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const run = classifyChain.then(job, job);
  classifyChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function loadModel(): Promise<Classifier | null> {
  if (!loading) {
    loading = workerClassifier()
      .catch((error) => {
        if (error instanceof ModelLoadError) throw error;
        // Only when the worker itself cannot start (very old WebViews).
        console.error("Image check worker unavailable; checking in the page", error);
        return pageClassifier();
      })
      .catch((error) => {
        console.error("NSFW model failed to load; allowing the upload", error);
        loading = null;
        return null;
      });
  }
  return loading;
}

/** The model loaded in the worker and failed there; the page would fail the same way. */
class ModelLoadError extends Error {}

type WorkerReply =
  | { type: "ready" }
  | { type: "failed"; error: string }
  | { type: "result"; id: number; predictions?: Prediction[]; error?: string };

function workerClassifier(): Promise<Classifier> {
  if (typeof Worker === "undefined") return Promise.reject(new Error("No Worker in this WebView"));
  return new Promise<Classifier>((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL("./nsfwModel.worker.ts", import.meta.url), { type: "module" });
    } catch (error) {
      reject(error);
      return;
    }
    let ready = false;
    let nextId = 0;
    const pending = new Map<number, { resolve: (value: Prediction[]) => void; reject: (error: Error) => void }>();
    const fail = (error: Error) => {
      worker.terminate();
      pending.forEach((job) => job.reject(error));
      pending.clear();
      // A dead worker should not keep answering: the next upload loads again.
      if (ready) loading = null;
      else reject(error);
    };
    worker.onerror = (event) => {
      event.preventDefault();
      fail(new Error(event.message || "Image check worker failed"));
    };
    worker.onmessageerror = () => fail(new Error("Image check worker message failed"));
    worker.onmessage = (event: MessageEvent<WorkerReply>) => {
      const reply = event.data;
      if (reply.type === "ready") {
        ready = true;
        resolve({
          classify: (canvas) =>
            new Promise<Prediction[]>((done, failed) => {
              const context = canvas.getContext("2d", { willReadFrequently: true });
              if (!context) {
                failed(new Error("Image check could not read the canvas"));
                return;
              }
              const id = nextId++;
              pending.set(id, { resolve: done, reject: failed });
              worker.postMessage({ type: "classify", id, image: context.getImageData(0, 0, canvas.width, canvas.height) });
            }),
        });
        return;
      }
      if (reply.type === "failed") {
        worker.terminate();
        reject(new ModelLoadError(reply.error));
        return;
      }
      const job = pending.get(reply.id);
      if (!job) return;
      pending.delete(reply.id);
      if (reply.predictions) job.resolve(reply.predictions);
      else job.reject(new Error(reply.error || "Image check failed"));
    };
    worker.postMessage({ type: "load" });
  });
}

async function pageClassifier(): Promise<Classifier> {
  const { createModel } = await import("./nsfwModel.ts");
  const model = await createModel();
  return { classify: (canvas) => model.classify(canvas) };
}

async function imageCanvas(file: Blob): Promise<HTMLCanvasElement | null> {
  try {
    const bitmap = await createImageBitmap(file);
    try {
      return drawImage(bitmap, bitmap.width, bitmap.height);
    } finally {
      bitmap.close();
    }
  } catch {
    // HEIC and some phone pictures decode through an element when
    // createImageBitmap refuses the container.
  }

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    const loaded = await new Promise<boolean>((resolve) => {
      image.onload = () => resolve(true);
      image.onerror = () => resolve(false);
      image.src = url;
    });
    if (!loaded) return null;
    return drawImage(image, image.naturalWidth, image.naturalHeight);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function drawImage(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement | null {
  if (!(width > 0) || !(height > 0)) return null;
  const scale = Math.min(1, MODEL_INPUT / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}
