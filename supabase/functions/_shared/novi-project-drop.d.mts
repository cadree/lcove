export interface NoviRole {
  role_name: string;
  description: string;
  payout_amount: number;
  credit_amount: number;
  slots_available: number;
}
export interface NoviDeliverable {
  type: string;
  publish_date: string;
  publish_location: string;
}
export interface NoviLink {
  url: string;
  name: string;
  type: string;
}
export interface NoviProjectDraft {
  title: string;
  description: string;
  project_type: "paid" | "volunteer" | "hybrid";
  listing_type: "project" | "gig";
  total_budget: number | null;
  budget_range: string;
  expected_outcomes: string[];
  venue: string;
  equipment_needed: string;
  props_needed: string;
  start_date: string;
  end_date: string;
  roles: NoviRole[];
  deliverables: NoviDeliverable[];
  links: NoviLink[];
}
export interface NoviDropInput {
  rawText: string;
  links: string[];
  attachmentNames: string[];
}
export const EXPECTED_OUTCOMES: string[];
export const DELIVERABLE_TYPES: string[];
export const BUDGET_RANGES: string[];
export const DROP_LIMITS: { rawText: number; links: number; attachments: number; url: number; attachmentName: number };
export function validDate(value: unknown): string;
export function classifyProjectLink(value: unknown): NoviLink | null;
export function mergeProjectLinks(...groups: unknown[][]): NoviLink[];
export function extractProjectLinks(text: string): NoviLink[];
export function dropInputError(value: unknown): string | null;
export function normalizeDropInput(value: unknown): NoviDropInput;
export function budgetRangeFor(amount: number | null, projectType?: NoviProjectDraft["project_type"]): string;
export function sanitizeProjectDraft(value: unknown, fallback?: NoviProjectDraft | null): NoviProjectDraft;
export const AI_DRAFT_CAPS: { money: number; credits: number; slots: number };
export function sanitizeAiProjectDraft(value: unknown, input: Partial<NoviDropInput> | string, clock?: NoviDropClock | null): NoviProjectDraft | null;
export function parseProjectDrop(input: Partial<NoviDropInput> | string, now?: Date, clock?: NoviDropClock | null): NoviProjectDraft;
export const NOVI_DRAFT_SCHEMA: Record<string, unknown>;
export interface NoviDropClock {
  today: string;
  timeZone: string;
  weekday: string;
}
export function validTimeZone(value: unknown): string;
export function dateInTimeZone(now: Date, timeZone: string): string;
export function resolveDropClock(value: unknown, now?: Date): NoviDropClock;
export function relativeDatesInNotes(text: string, today: string): { date: string; index: number; relative: boolean }[];
export function reconcileDraftRoles(draft: NoviProjectDraft, fallback: NoviProjectDraft | null): NoviProjectDraft;
