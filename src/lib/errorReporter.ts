import { isNoise, LIMITS, scrub } from "../../supabase/functions/_shared/client-error.mjs";

export type ErrorSource = "error" | "unhandledrejection" | "react";

export interface ErrorReport {
  message: string;
  stack: string;
  route: string;
  source: ErrorSource;
  platform: string;
  user_id: string | null;
}

export interface ReporterDeps {
  send: (report: ErrorReport) => void;
  context: () => { route: string; platform: string; userId: string | null };
}

export const MAX_REPORTS_PER_SESSION = 5;

function describe(error: unknown): { message: string; stack: string } {
  if (error instanceof Error) {
    const name = error.name && error.name !== "Error" ? error.name + ": " : "";
    return { message: name + error.message, stack: error.stack ?? "" };
  }
  if (typeof error === "string") return { message: error, stack: "" };
  if (error && typeof error === "object" && typeof (error as { message?: unknown }).message === "string") {
    return { message: (error as { message: string }).message, stack: "" };
  }
  try {
    return { message: "Non-error thrown: " + JSON.stringify(error), stack: "" };
  } catch {
    return { message: "Non-error thrown", stack: "" };
  }
}

/**
 * Builds reports from caught errors. Each distinct error is reported once per
 * page load, and at most MAX_REPORTS_PER_SESSION in total. Nothing in here
 * may throw: reporting must never break the app.
 */
export function createErrorReporter({ send, context }: ReporterDeps) {
  const seen = new Set<string>();
  return function report(
    source: ErrorSource,
    error: unknown,
    extra: { filename?: string; componentStack?: string } = {},
  ): void {
    try {
      if (seen.size >= MAX_REPORTS_PER_SESSION) return;
      const { message, stack } = describe(error);
      if (!message || isNoise({ message, stack, filename: extra.filename })) return;
      const key = message + "|" + (stack.split("\n").find((line) => /:\d+/.test(line)) ?? "");
      if (seen.has(key)) return;
      seen.add(key);
      const ctx = context();
      const fullStack = extra.componentStack ? stack + "\n--- components ---" + extra.componentStack : stack;
      send({
        message: scrub(message, LIMITS.message),
        stack: scrub(fullStack, LIMITS.stack),
        route: ctx.route,
        source,
        platform: ctx.platform,
        user_id: ctx.userId,
      });
    } catch {
      // Reporting is best effort.
    }
  };
}
