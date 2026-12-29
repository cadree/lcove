export interface ParsedVoiceProfile {
  displayName?: string;
  passions: string[];
  city?: string;
  memberOf?: string;
}

const ROLE_TO_PASSION: Record<string, string> = {
  photographer: "Photography",
  photography: "Photography",
  videographer: "Videography",
  videography: "Videography",
  filmmaker: "Filmmaking",
  filmmaking: "Filmmaking",
  director: "Directing",
  directing: "Directing",
  musician: "Music",
  music: "Music",
  "music producer": "Music Production",
  producer: "Music Production",
  "music production": "Music Production",
  singer: "Singing",
  songwriter: "Songwriting",
  rapper: "Hip-Hop",
  dj: "DJing",
  designer: "Design",
  "graphic designer": "Graphic Design",
  "visual designer": "Visual Design",
  "fashion designer": "Fashion Design",
  fashion: "Fashion",
  stylist: "Styling",
  styling: "Styling",
  model: "Modeling",
  painter: "Painting",
  painting: "Painting",
  illustrator: "Illustration",
  illustration: "Illustration",
  artist: "Visual Art",
  "visual artist": "Visual Art",
  writer: "Writing",
  writing: "Writing",
  poet: "Poetry",
  dancer: "Dance",
  dance: "Dance",
  choreographer: "Choreography",
  architect: "Architecture",
  developer: "Creative Tech",
  engineer: "Audio Engineering",
  "audio engineer": "Audio Engineering",
  editor: "Video Editing",
  animator: "Animation",
  animation: "Animation",
  "creative director": "Creative Direction",
  "art director": "Art Direction",
  chef: "Culinary Arts",
  sculptor: "Sculpture",
  ceramicist: "Ceramics",
  podcaster: "Podcasting",
};

function titleCase(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, " ")
    .split(" ")
    .map((word) => {
      if (!word) return "";
      if (word.toUpperCase() === "DJ" || word.toUpperCase() === "NYC" || word.toUpperCase() === "LA") {
        return word.toUpperCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(" ");
}

function normalizePassionPhrase(raw: string): string | null {
  const cleaned = raw
    .trim()
    .replace(/^(?:a|an|the|some|into|doing|making|creating|working\s+in|i\s+do|i\s+make|i'm\s+a|i\s+am\s+a)\s+/i, "")
    .replace(/[.,!?]+$/, "")
    .trim();
  if (!cleaned || cleaned.length < 2 || cleaned.length > 40) return null;
  const lower = cleaned.toLowerCase();
  if (ROLE_TO_PASSION[lower]) return ROLE_TO_PASSION[lower];
  return titleCase(cleaned);
}

/**
 * Parse a spoken introduction sentence such as:
 *   "I'm Maya, a photographer in Atlanta"
 *   "My name is Jordan Lee, I do music production and filmmaking based in Los Angeles"
 * into structured profile fields. Pure, deterministic, works offline.
 */
export function parseVoiceProfileIntro(transcript: string): ParsedVoiceProfile {
  const result: ParsedVoiceProfile = { passions: [] };
  const raw = transcript.trim().replace(/\s+/g, " ");
  if (!raw) return result;

  let working = raw;

  const collectiveMatch = working.match(
    /(?:,?\s*(?:with|part of|member of|founder of)\s+)([A-Za-z0-9&' -]{2,40})(?=(?:,|\s+(?:in|from|based in)\b|[.!?]|$))/i,
  );
  if (collectiveMatch) {
    result.memberOf = collectiveMatch[1].trim().replace(/[.,!?]+$/, "");
    working = working.replace(collectiveMatch[0], " ");
  }

  const cityMatch = working.match(
    /(?:,?\s*(?:based in|living in|located in|out of|from|in)\s+)([A-Za-z][A-Za-z.' -]{1,36}?)(?=(?:,|\s+(?:and\s+i|i\s+do|i\s+make|doing|working)\b|[.!?]|$))/i,
  );
  if (cityMatch) {
    const candidateCity = cityMatch[1].trim().replace(/[.,!?]+$/, "");
    if (candidateCity && !ROLE_TO_PASSION[candidateCity.toLowerCase()]) {
      result.city = titleCase(candidateCity);
      working = working.replace(cityMatch[0], " ");
    }
  }

  const nameMatch = working.match(
    /^(?:hey|hi|hello|yo)?[,!\s]*(?:my name is|i'm|i am|this is|call me)\s+([A-Za-z][A-Za-z'-]*(?:\s+[A-Za-z][A-Za-z'-]*){0,2}?)(?=(?:\s*,|\s+(?:and\s+i|i'm|i\s+am|i\s+do|i\s+make|a\s+|an\s+)|\s*[.!?]|$))/i,
  );
  if (nameMatch) {
    const candidateName = nameMatch[1].trim();
    if (candidateName && !ROLE_TO_PASSION[candidateName.toLowerCase()]) {
      result.displayName = titleCase(candidateName);
      working = working.slice(nameMatch[0].length);
    }
  }

  const remainder = working
    .replace(/^[,.\s-]+/, "")
    .replace(/^(?:and\s+)?(?:i'm|i am|i do|i make|i work as|i love|into|doing)\s+/i, "")
    .trim();

  if (remainder) {
    const parts = remainder
      .split(/\s*(?:,|\/|\band\b|&)\s*/i)
      .map((p) => normalizePassionPhrase(p))
      .filter((p): p is string => Boolean(p));

    const seen = new Set<string>();
    for (const p of parts) {
      const key = p.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        result.passions.push(p);
      }
      if (result.passions.length >= 5) break;
    }
  }

  return result;
}

/** Convert spoken email dictation ("maya dot lin at gmail dot com") into an email string. */
export function normalizeSpokenEmail(transcript: string): string {
  return transcript
    .trim()
    .toLowerCase()
    .replace(/\s+at\s+/g, "@")
    .replace(/\s+dot\s+/g, ".")
    .replace(/\s+underscore\s+/g, "_")
    .replace(/\s+dash\s+|\s+hyphen\s+/g, "-")
    .replace(/\s+/g, "");
}

/** Convert spoken social handle or link dictation cleanly. */
export function normalizeSpokenHandle(transcript: string): string {
  const cleaned = transcript
    .trim()
    .replace(/^at\s+/i, "@")
    .replace(/\s+dot\s+/gi, ".")
    .replace(/\s+slash\s+/gi, "/");
  if (cleaned.startsWith("@") || cleaned.includes(".")) {
    return cleaned.replace(/\s+/g, "");
  }
  return cleaned;
}
