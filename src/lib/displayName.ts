import { objectionableMessage } from "./objectionableText.ts";

// iOS and other keyboards insert a typographic apostrophe (O’Neil).
const NAME_CHAR = /[\p{L}\s\-'\u2019.]/u;
const NAME_MARK = /\p{M}/u;
const LETTER = /\p{L}/u;
const INVISIBLE = /\p{Default_Ignorable_Code_Point}/u;

export function displayNameError(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Enter a name to continue.";
  if (trimmed.length < 2) return "Name must be at least 2 characters.";
  if (trimmed.length > 50) return "Name must be 50 characters or less.";
  if (trimmed.includes("@")) return "Use your name here, not your email.";
  let followsLetter = false;
  const rejected = [...new Set([...trimmed].filter((character) => {
    if (INVISIBLE.test(character)) {
      followsLetter = false;
      return true;
    }
    // Combining accents are allowed only after a letter.
    if (NAME_MARK.test(character)) return !followsLetter;
    followsLetter = LETTER.test(character);
    return !NAME_CHAR.test(character);
  }))];
  if (rejected.length > 0) {
    const shown = rejected.map((character) => `“${character}”`).join(", ");
    return `${shown} is not allowed in a name. Use letters, spaces, hyphens, or apostrophes.`;
  }
  if ([...trimmed].some((character) => character.charCodeAt(0) > 127)) {
    const folded = trimmed.normalize("NFKD").replace(/\p{M}/gu, "");
    return objectionableMessage(folded);
  }
  return null;
}

/**
 * A name worth pre-filling. iOS AutoFill can drop the email into the sign-up
 * name field; an email is never shown back as someone's name.
 */
export function prefillName(name: string | null | undefined): string {
  const trimmed = (name ?? "").trim();
  return trimmed.includes("@") ? "" : trimmed;
}
