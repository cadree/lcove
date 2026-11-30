import { StorageApiError } from "@supabase/storage-js";
import type { HttpRequest, HttpResponse, HttpStack } from "tus-js-client";
import { createWebViewXhr } from "./webViewXhr.ts";
import { UPLOAD_STALL_MESSAGE } from "./uploadQueue.ts";

/** Supabase's resumable endpoint takes exactly 6 MB chunks. */
export const RESUMABLE_CHUNK_BYTES = 6 * 1024 * 1024;
const FIND_PREVIOUS_TIMEOUT_MS = 2500;

export interface SendObject {
  url: string;
  apiKey: string;
  token: string;
  bucketId: string;
  path: string;
  body: Blob;
  contentType: string;
  cacheControl: string;
  onProgress: (ratio: number) => void;
  signal?: AbortSignal;
}

type SendResult = { data: { id: string; path: string; fullPath: string }; error: null } | { data: null; error: StorageApiError };

function stored(input: SendObject) {
  return { id: "", path: input.path, fullPath: `${input.bucketId}/${input.path}` };
}

export function objectUrl(url: string, bucketId: string, path: string): string {
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  return `${url.replace(/\/$/, "")}/storage/v1/object/${encodeURIComponent(bucketId)}/${encoded}`;
}

/** Storage error bodies look like {statusCode: "409", error: "Duplicate", message: "..."}. */
export function storageError(status: number, text: string): StorageApiError {
  let message = text || `Upload failed (${status || "network"})`;
  let code = status;
  try {
    const parsed = JSON.parse(text) as { statusCode?: string | number; message?: string; error?: string };
    message = parsed.message || parsed.error || message;
    code = Number(parsed.statusCode) || status;
  } catch {
    // Plain-text or empty body.
  }
  if (!status && !text) message = "Network connection lost";
  return new StorageApiError(message, code, String(code));
}

function abortedError(signal?: AbortSignal): StorageApiError {
  if (signal?.aborted) return new StorageApiError(UPLOAD_STALL_MESSAGE, 0, "0");
  return storageError(0, "");
}

/** Report bytes even when the XHR says the total is not length-computable. */
export function progressRatio(loaded: number, eventTotal: number, lengthComputable: boolean, knownSize: number): number | null {
  const total = lengthComputable && eventTotal ? eventTotal : knownSize;
  if (!total || !Number.isFinite(loaded) || loaded < 0) return null;
  return Math.max(0, Math.min(1, loaded / total));
}

export function sendStorageObject(input: SendObject): Promise<SendResult> {
  return input.body.size > RESUMABLE_CHUNK_BYTES ? sendResumable(input) : sendSimple(input);
}

function sendSimple(input: SendObject): Promise<SendResult> {
  return new Promise((resolve) => {
    if (input.signal?.aborted) {
      resolve({ data: null, error: abortedError(input.signal) });
      return;
    }
    const xhr = createWebViewXhr();
    xhr.open("POST", objectUrl(input.url, input.bucketId, input.path));
    xhr.setRequestHeader("authorization", `Bearer ${input.token}`);
    xhr.setRequestHeader("apikey", input.apiKey);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.setRequestHeader("cache-control", `max-age=${input.cacheControl}`);
    xhr.setRequestHeader("content-type", input.contentType);
    const report = (loaded: number, eventTotal: number, lengthComputable: boolean) => {
      const ratio = progressRatio(loaded, eventTotal, lengthComputable, input.body.size);
      if (ratio != null) input.onProgress(ratio);
    };
    xhr.upload.onprogress = (event) => {
      report(event.loaded, event.total, event.lengthComputable);
    };
    const finish = (result: SendResult) => {
      input.signal?.removeEventListener("abort", onAbort);
      resolve(result);
    };
    const onAbort = () => {
      xhr.abort();
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        input.onProgress(1);
        finish({ data: stored(input), error: null });
      } else {
        finish({ data: null, error: storageError(xhr.status, xhr.responseText) });
      }
    };
    xhr.onerror = () => finish({ data: null, error: abortedError(input.signal) });
    xhr.onabort = () => finish({ data: null, error: abortedError(input.signal) });
    xhr.ontimeout = xhr.onerror;
    input.signal?.addEventListener("abort", onAbort, { once: true });
    xhr.send(input.body);
  });
}

class WebViewRequest implements HttpRequest {
  private xhr: XMLHttpRequest;
  private method: string;
  private url: string;
  private headers: Record<string, string> = {};
  constructor(method: string, url: string) {
    this.method = method;
    this.url = url;
    this.xhr = createWebViewXhr();
    this.xhr.open(method, url, true);
  }

  getMethod() {
    return this.method;
  }

  getURL() {
    return this.url;
  }

  setHeader(header: string, value: string) {
    this.xhr.setRequestHeader(header, value);
    this.headers[header] = value;
  }

  getHeader(header: string) {
    return this.headers[header];
  }

  setProgressHandler(handler: (bytesSent: number) => void) {
    if (!("upload" in this.xhr)) return;
    this.xhr.upload.onprogress = (event) => {
      const loaded = event.loaded;
      if (Number.isFinite(loaded) && loaded >= 0) handler(loaded);
    };
  }

  send(body: unknown) {
    return new Promise<HttpResponse>((resolve, reject) => {
      this.xhr.onload = () => resolve(new WebViewResponse(this.xhr));
      this.xhr.onerror = (error) => reject(error);
      this.xhr.onabort = () => reject(new Error(UPLOAD_STALL_MESSAGE));
      this.xhr.send(body as XMLHttpRequestBodyInit | Document | null);
    });
  }

  abort() {
    this.xhr.abort();
    return Promise.resolve();
  }

  getUnderlyingObject() {
    return this.xhr;
  }
}

class WebViewResponse implements HttpResponse {
  private xhr: XMLHttpRequest;
  constructor(xhr: XMLHttpRequest) {
    this.xhr = xhr;
  }
  getStatus() {
    return this.xhr.status;
  }
  getHeader(header: string) {
    return this.xhr.getResponseHeader(header) ?? undefined;
  }
  getBody() {
    return this.xhr.responseText;
  }
  getUnderlyingObject() {
    return this.xhr;
  }
}

export function createWebViewHttpStack(): HttpStack {
  return {
    createRequest(method: string, url: string) {
      return new WebViewRequest(method, url);
    },
    getName() {
      return "WebViewXHRHttpStack";
    },
  };
}

async function sendResumable(input: SendObject): Promise<SendResult> {
  const { Upload } = await import("tus-js-client");
  return new Promise((resolve) => {
    if (input.signal?.aborted) {
      resolve({ data: null, error: abortedError(input.signal) });
      return;
    }
    const upload = new Upload(input.body, {
      endpoint: `${input.url.replace(/\/$/, "")}/storage/v1/upload/resumable`,
      retryDelays: [0, 2000, 5000, 10000],
      httpStack: createWebViewHttpStack(),
      headers: {
        authorization: `Bearer ${input.token}`,
        apikey: input.apiKey,
        "x-upsert": "false",
      },
      uploadDataDuringCreation: true,
      // A retry in this session or after a reload picks up from the last chunk.
      removeFingerprintOnSuccess: true,
      chunkSize: RESUMABLE_CHUNK_BYTES,
      metadata: {
        bucketName: input.bucketId,
        objectName: input.path,
        contentType: input.contentType,
        cacheControl: input.cacheControl,
      },
      onProgress: (sent, total) => {
        const size = total || input.body.size;
        if (size) input.onProgress(sent / size);
      },
      // Chunk boundaries still move the bar if a mid-chunk byte event is dropped.
      onChunkComplete: (_chunk, accepted, total) => {
        const size = total || input.body.size;
        if (size) input.onProgress(accepted / size);
      },
      onError: (error) => {
        input.signal?.removeEventListener("abort", onAbort);
        if (input.signal?.aborted) {
          resolve({ data: null, error: abortedError(input.signal) });
          return;
        }
        const response = (error as { originalResponse?: { getStatus(): number; getBody(): string } | null }).originalResponse;
        resolve({ data: null, error: storageError(response?.getStatus() ?? 0, response?.getBody() ?? "") });
      },
      onSuccess: () => {
        input.signal?.removeEventListener("abort", onAbort);
        input.onProgress(1);
        resolve({ data: stored(input), error: null });
      },
    });
    const onAbort = () => {
      void upload.abort();
    };
    input.signal?.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => startWith([]), FIND_PREVIOUS_TIMEOUT_MS);
    let started = false;
    const startWith = (found: unknown[]) => {
      if (started) return;
      started = true;
      clearTimeout(timer);
      if (found.length) upload.resumeFromPreviousUpload(found[0] as never);
      upload.start();
    };
    void upload.findPreviousUploads().then(
      (found) => startWith(found),
      () => startWith([]),
    );
  });
}
