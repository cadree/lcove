export const REPORT_TARGET_TYPES = ["post", "profile", "message", "comment", "project", "stream_message", "stream", "event", "vouch", "story"] as const;

export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];

export const REPORT_REASONS = [
  "Harassment or abuse",
  "Spam",
  "Hate or violence",
  "Sexual content",
  "Scam or fraud",
  "Intellectual property / copyright infringement",
  "Violent extremism or terrorism",
  "Fake or AI-generated person",
  "Fully AI-generated scene passed off as real work",
  "AI slop / spam promotion",
  "Plagiarized or stolen work",
  "Impersonation",
  "Other",
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

export const AI_VIOLATION_REASONS = [
  "AI-generated or fake content",
  "Fake or AI-generated person",
  "Fully AI-generated scene passed off as real work",
  "AI slop / spam promotion",
] as const;

export function isAiViolationReport(reason: string): boolean {
  return (AI_VIOLATION_REASONS as readonly string[]).includes(reason);
}

export const REPORT_STATUSES = ["open", "actioned", "dismissed"] as const;

export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const IP_REPORT_REASONS = [
  "Intellectual property / copyright infringement",
  "Plagiarized or stolen work",
] as const;

export const EXTREMISM_REPORT_REASONS = [
  "Violent extremism or terrorism",
] as const;

export const STRIKE_REPORT_REASONS = [
  ...IP_REPORT_REASONS,
  ...EXTREMISM_REPORT_REASONS,
] as const;

export const STRIKE_LIMIT = 3;

export function isIpInfringementReport(reason: string): boolean {
  return (IP_REPORT_REASONS as readonly string[]).includes(reason);
}

export function isExtremismReport(reason: string): boolean {
  return (EXTREMISM_REPORT_REASONS as readonly string[]).includes(reason);
}

export function isStrikeReason(reason: string): boolean {
  return (STRIKE_REPORT_REASONS as readonly string[]).includes(reason);
}
