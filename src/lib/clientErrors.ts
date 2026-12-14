import { Capacitor } from "@capacitor/core";
import { supabase } from "@/integrations/supabase/client";
import { createErrorReporter, type ErrorReport, type ErrorSource } from "@/lib/errorReporter";

// Sends crashes to the report-client-error function, which stores them and
// alerts the team once per new bug. The alert webhook never reaches the app.

const REPORT_URL = import.meta.env.VITE_SUPABASE_URL
  ? import.meta.env.VITE_SUPABASE_URL + "/functions/v1/report-client-error"
  : "";

let userId: string | null = null;
let nativeVersion: string | null = null;

async function resolveNativeVersion(): Promise<string> {
  try {
    const { CapacitorUpdater } = await import("@capgo/capacitor-updater");
    const { bundle } = await CapacitorUpdater.current();
    if (bundle.version && bundle.version !== "builtin") return bundle.version;
    const { App } = await import("@capacitor/app");
    const info = await App.getInfo();
    return info.version + " (" + info.build + ")";
  } catch {
    return "unknown";
  }
}

async function appVersion(): Promise<string> {
  if (!Capacitor.isNativePlatform()) return "web-" + __BUILD_ID__;
  nativeVersion ??= await resolveNativeVersion();
  return nativeVersion;
}

async function post(report: ErrorReport): Promise<void> {
  try {
    await fetch(REPORT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
      body: JSON.stringify({ ...report, app_version: await appVersion() }),
      keepalive: true,
    });
  } catch {
    // A failed report is dropped. It must never surface in the app.
  }
}

const report = createErrorReporter({
  send: (r) => void post(r),
  context: () => ({
    route: window.location.pathname,
    platform: Capacitor.getPlatform(),
    userId,
  }),
});

/** Report an error the app caught itself, such as a React render crash. */
export function reportClientError(source: ErrorSource, error: unknown, componentStack?: string): void {
  report(source, error, { componentStack });
}

/** Call once at startup, before React renders. */
export function installClientErrorReporting(): void {
  if (import.meta.env.DEV || !REPORT_URL) return;
  window.addEventListener("error", (event) => report("error", event.error ?? event.message, { filename: event.filename }));
  window.addEventListener("unhandledrejection", (event) => report("unhandledrejection", event.reason));
  supabase.auth.onAuthStateChange((_event, session) => {
    userId = session?.user?.id ?? null;
  });
}
