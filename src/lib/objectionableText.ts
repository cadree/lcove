// cspell:ignore isil qaeda qaida boko haram shabaab hayat tahrir sieg
/** Text filter for posts, comments, messages, live chat, profiles, and repost captions. */

export const OBJECTIONABLE_MESSAGE = "That text isn't allowed.";
export const EXTREMISM_MESSAGE =
  "This text isn't allowed under our rules against violent extremism.";

const BANNED_TOKENS = [
  "porn",
  "porno",
  "xxx",
  "nude",
  "nudes",
  "slut",
  "whore",
  "faggot",
  "nigger",
  "nigga",
  "retard",
  "kike",
] as const;

// Short, conservative list: known org names and explicit calls to violence.
// Single common words and news-topic names are left out to limit false positives.
const BANNED_PHRASES = ["kill yourself"] as const;

const EXTREMISM_TOKENS = ["isis", "isil"] as const;

const EXTREMISM_PHRASES = [
  "kill yourself",
  "islamic state",
  "al qaeda",
  "al qaida",
  "boko haram",
  "al shabaab",
  "hayat tahrir",
  "tahrir al sham",
  "heil hitler",
  "sieg heil",
  "make a bomb",
  "build a bomb",
  "pipe bomb",
  "join isis",
  "join isil",
] as const;

export const EXTREMISM_TERMS = [...EXTREMISM_TOKENS, ...EXTREMISM_PHRASES] as const;

export function normalizeObjectionableText(value: string): string {
  const leet = value
    .toLowerCase()
    .replace(/0/g, "o")
    .replace(/1/g, "i")
    .replace(/3/g, "e")
    .replace(/4/g, "a")
    .replace(/5/g, "s")
    .replace(/@/g, "a")
    .replace(/\$/g, "s");
  return leet.replace(/[^a-z]+/g, " ").replace(/\s+/g, " ").trim();
}

function hasPhrase(normalized: string, phrase: string): boolean {
  return ` ${normalized} `.includes(` ${phrase} `);
}

export function objectionableMessage(value: string | null | undefined): string | null {
  if (!value?.trim()) return null;
  const normalized = normalizeObjectionableText(value);
  if (!normalized) return null;
  if (EXTREMISM_PHRASES.some((phrase) => hasPhrase(normalized, phrase))) {
    return EXTREMISM_MESSAGE;
  }
  const tokens = new Set(normalized.split(" "));
  if (EXTREMISM_TOKENS.some((token) => tokens.has(token))) return EXTREMISM_MESSAGE;
  if (BANNED_PHRASES.some((phrase) => hasPhrase(normalized, phrase))) {
    return OBJECTIONABLE_MESSAGE;
  }
  if (BANNED_TOKENS.some((token) => tokens.has(token))) return OBJECTIONABLE_MESSAGE;
  return null;
}

export function assertCleanText(value: string | null | undefined) {
  const message = objectionableMessage(value);
  if (message) throw new Error(message);
}
