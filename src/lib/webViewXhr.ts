/**
 * CapacitorHttp patches window.XMLHttpRequest for cross-origin calls and sends
 * the body over the native bridge. That path has no upload byte events (the
 * bridge comments "TODO: Add progress event emission on native side") and it
 * base64-encodes a File in JavaScript first. A large iPhone video then sits
 * at 0% for a long time, and can hang before storage ever sees the object.
 *
 * Capacitor keeps the real WebView XHR on window.CapacitorWebXMLHttpRequest.
 * Storage uploads use that when it exists, so progress events and the body
 * stay in the WebView. On the web, or in tests, this is just XMLHttpRequest.
 */
type CapacitorWebXhr = {
  fullObject?: typeof XMLHttpRequest;
};

export function webViewXhrConstructor(): typeof XMLHttpRequest {
  const cap = typeof window === "undefined"
    ? undefined
    : (window as unknown as { CapacitorWebXMLHttpRequest?: CapacitorWebXhr }).CapacitorWebXMLHttpRequest;
  return cap?.fullObject ?? XMLHttpRequest;
}

export function createWebViewXhr(): XMLHttpRequest {
  const Xhr = webViewXhrConstructor();
  return new Xhr();
}
