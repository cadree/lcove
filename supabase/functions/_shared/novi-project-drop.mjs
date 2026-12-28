// Shared by the browser fallback and the novi-parse-project edge function.
export const EXPECTED_OUTCOMES = ['Portfolio piece', 'Paid production', 'Experimental', 'Community collab'];
export const DELIVERABLE_TYPES = ['Photos', 'Film', 'Edited reels', 'Final garment', 'Event', 'Music', 'Other'];
export const BUDGET_RANGES = ['$0 (Volunteer)', '$1 - $500', '$500 - $2,000', '$2,000 - $5,000', '$5,000 - $10,000', '$10,000+'];

export const DROP_LIMITS = { rawText: 12000, links: 20, attachments: 20, url: 2048, attachmentName: 255 };

/**
 * @typedef {{role_name: string, description: string, payout_amount: number, credit_amount: number, slots_available: number}} NoviRole
 * @typedef {{type: string, publish_date: string, publish_location: string}} NoviDeliverable
 * @typedef {{url: string, name: string, type: string}} NoviLink
 * @typedef {{
 * title: string, description: string, project_type: 'paid'|'volunteer'|'hybrid',
 * listing_type: 'project'|'gig', total_budget: number|null, budget_range: string,
 * expected_outcomes: string[], venue: string, equipment_needed: string, props_needed: string,
 * start_date: string, end_date: string, roles: NoviRole[], deliverables: NoviDeliverable[], links: NoviLink[]
 * }} NoviProjectDraft
 * @typedef {{rawText: string, links: string[], attachmentNames: string[]}} NoviDropInput
 */

/** @returns {Record<string, any>} */
function obj(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? v : {};
}
function isObj(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}
function str(v, max) {
  if (typeof v !== 'string') return '';
  return v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
}
function line(v, max) {
  return str(v, max * 2).replace(/\s+/g, ' ').trim().slice(0, max);
}
function num(v) {
  if (typeof v === 'string' && /^\s*\d+(?:\.\d+)?\s*$/.test(v)) v = Number(v);
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100000000 ? Math.round(v * 100) / 100 : null;
}
function arr(v, max) {
  return Array.isArray(v) ? v.slice(0, max) : [];
}
function cap(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}
function pick(v, choices) {
  if (typeof v !== 'string') return '';
  return choices.find((c) => c.toLowerCase() === v.trim().toLowerCase()) || '';
}
const has = (v, key) => Object.prototype.hasOwnProperty.call(v, key);

/** @returns {string} */
export function validDate(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return '';
  const [y, m, d] = v.split('-').map(Number);
  if (y < 1900 || y > 2200) return '';
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? v : '';
}

/** @returns {NoviLink|null} */
export function classifyProjectLink(value) {
  const raw = isObj(value) ? value.url : value;
  if (typeof raw !== 'string') return null;
  let input = raw.trim();
  if (!input || input.length > DROP_LIMITS.url || /[\u0000-\u0020\u007F\\]/.test(input)) return null;
  if (/^www\./i.test(input)) input = 'https://' + input;
  if (!/^https?:\/\//i.test(input)) return null;
  let u;
  try { u = new URL(input); } catch { return null; }
  if ((u.protocol !== 'http:' && u.protocol !== 'https:') || !u.hostname || u.username || u.password) return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const on = (domain) => host === domain || host.endsWith('.' + domain);
  let name = host;
  let type = 'link';
  if (on('youtube.com') || on('youtu.be')) { name = 'YouTube Reference'; type = 'video'; }
  else if (on('vimeo.com')) { name = 'Vimeo Reference'; type = 'video'; }
  else if (on('tiktok.com')) { name = 'TikTok Reference'; type = 'video'; }
  else if (/\.(mp4|mov|webm|m4v)$/i.test(u.pathname)) { name = 'Video Reference'; type = 'video'; }
  else if (on('figma.com')) name = 'Figma Design';
  else if (on('drive.google.com') || on('docs.google.com')) name = 'Google Drive';
  else if (on('notion.so') || on('notion.site')) name = 'Notion';
  else if (on('instagram.com')) name = 'Instagram';
  else if (on('pinterest.com') || on('pin.it')) name = 'Pinterest';
  else if (on('behance.net')) name = 'Behance';
  else if (on('spotify.com')) name = 'Spotify';
  else if (on('soundcloud.com')) name = 'SoundCloud';
  if (u.href.length > DROP_LIMITS.url) return null;
  return { url: u.href, name, type };
}

/** @returns {NoviLink[]} */
export function mergeProjectLinks(...groups) {
  /** @type {NoviLink[]} */
  const out = [];
  const seen = new Set();
  for (const group of groups) {
    for (const item of Array.isArray(group) ? group : []) {
      const link = classifyProjectLink(item);
      if (link && !seen.has(link.url)) {
        seen.add(link.url);
        out.push(link);
        if (out.length >= DROP_LIMITS.links) return out;
      }
    }
  }
  return out;
}

const URL_PATTERN = /(?:\b[a-z][a-z0-9+.-]*:\/\/|www\.)[^\s<>"']+/gi;

function trimUrl(s) {
  let out = s;
  while (out) {
    const last = out[out.length - 1];
    if (/[.,;:!?\]}]/.test(last)) { out = out.slice(0, -1); continue; }
    if (last === ')' && (out.match(/\)/g) || []).length > (out.match(/\(/g) || []).length) {
      out = out.slice(0, -1); continue;
    }
    break;
  }
  return out;
}

/** @returns {NoviLink[]} */
export function extractProjectLinks(text) {
  if (typeof text !== 'string') return [];
  return mergeProjectLinks((text.slice(0, DROP_LIMITS.rawText).match(URL_PATTERN) || []).map(trimUrl));
}

/** Reject oversized or malformed requests instead of silently changing them. */
export function dropInputError(value) {
  if (!isObj(value)) return 'Send your project notes, links, or media.';
  const { rawText = '', links = [], attachmentNames = [] } = value;
  if (typeof rawText !== 'string' || rawText.length > DROP_LIMITS.rawText) return 'Keep your notes under 12,000 characters.';
  if (!Array.isArray(links) || links.length > DROP_LIMITS.links) return 'Add up to 20 links.';
  if (links.some((l) => typeof l !== 'string' || l.length > DROP_LIMITS.url)) return 'One of the links is invalid or too long.';
  if (!Array.isArray(attachmentNames) || attachmentNames.length > DROP_LIMITS.attachments) return 'Add up to 20 photos or videos.';
  if (attachmentNames.some((n) => typeof n !== 'string' || n.length > DROP_LIMITS.attachmentName)) return 'One of the file names is invalid or too long.';
  if (!rawText.trim() && !links.some((l) => classifyProjectLink(l)) && !attachmentNames.length) return 'Add notes, a link, a photo, or a video.';
  return null;
}

/** @returns {NoviDropInput} */
export function normalizeDropInput(value) {
  const v = obj(value);
  return {
    rawText: str(v.rawText, DROP_LIMITS.rawText),
    links: mergeProjectLinks(arr(v.links, DROP_LIMITS.links)).map((l) => l.url),
    attachmentNames: arr(v.attachmentNames, DROP_LIMITS.attachments).filter((n) => typeof n === 'string').map((n) => line(n, DROP_LIMITS.attachmentName)).filter(Boolean),
  };
}

export function budgetRangeFor(amount, projectType = 'paid') {
  if (projectType === 'volunteer') return '$0 (Volunteer)';
  if (amount === null || amount === undefined || amount === 0) return '';
  if (amount < 500) return '$1 - $500';
  if (amount < 2000) return '$500 - $2,000';
  if (amount < 5000) return '$2,000 - $5,000';
  if (amount < 10000) return '$5,000 - $10,000';
  return '$10,000+';
}

/** Coerce untrusted output into the fields Ether accepts. */
/** @returns {NoviProjectDraft} */
export function sanitizeProjectDraft(value, fallback = null) {
  const v = obj(value);
  const f = obj(fallback);
  const text = (key, max) => typeof v[key] === 'string' ? str(v[key], max) : str(f[key], max);
  /** @type {'paid'|'volunteer'|'hybrid'} */
  let projectType = ['paid', 'volunteer', 'hybrid'].includes(v.project_type)
    ? v.project_type
    : ['paid', 'volunteer', 'hybrid'].includes(f.project_type) ? f.project_type : 'volunteer';
  const listing = v.listing_type === 'project' || v.listing_type === 'gig'
    ? v.listing_type : f.listing_type === 'gig' ? 'gig' : 'project';
  let budget = has(v, 'total_budget') ? num(v.total_budget) : num(f.total_budget);
  const roles = arr(Array.isArray(v.roles) ? v.roles : f.roles, 20).flatMap((item) => {
    const r = obj(item);
    const name = line(r.role_name, 100);
    if (!name) return [];
    const slots = num(r.slots_available);
    return [{
      role_name: name,
      description: str(r.description, 1000),
      payout_amount: projectType === 'volunteer' ? 0 : (num(r.payout_amount) ?? 0),
      credit_amount: Math.round(num(r.credit_amount) ?? 0),
      slots_available: slots !== null && slots >= 1 ? Math.min(100, Math.floor(slots)) : 1,
    }];
  });
  if (projectType === 'volunteer') budget = 0;
  const start = has(v, 'start_date') ? validDate(v.start_date) : validDate(f.start_date);
  let end = has(v, 'end_date') ? validDate(v.end_date) : validDate(f.end_date);
  if (start && end && end < start) end = '';
  const outcomes = [...new Set(arr(Array.isArray(v.expected_outcomes) ? v.expected_outcomes : f.expected_outcomes, 20)
    .map((o) => pick(o, EXPECTED_OUTCOMES)).filter(Boolean))];
  const deliverables = arr(Array.isArray(v.deliverables) ? v.deliverables : f.deliverables, 20).flatMap((item) => {
    const d = obj(item);
    const type = pick(d.type, DELIVERABLE_TYPES);
    return type ? [{ type, publish_date: validDate(d.publish_date), publish_location: line(d.publish_location, 200) }] : [];
  });
  let range = pick(v.budget_range, BUDGET_RANGES);
  if (projectType === 'volunteer') range = '$0 (Volunteer)';
  else if (!range) {
    range = budget !== null && budget > 0 ? budgetRangeFor(budget, projectType) : pick(f.budget_range, BUDGET_RANGES);
    if (range === '$0 (Volunteer)' && budget !== 0) range = '';
  }
  return {
    title: line(typeof v.title === 'string' ? v.title : f.title, 120),
    description: text('description', 5000),
    project_type: projectType,
    listing_type: listing,
    total_budget: budget,
    budget_range: range,
    expected_outcomes: /** @type {string[]} */ (outcomes),
    venue: line(text('venue', 200), 200),
    equipment_needed: text('equipment_needed', 1000),
    props_needed: text('props_needed', 1000),
    start_date: start,
    end_date: end,
    roles,
    deliverables,
    links: mergeProjectLinks(arr(v.links, 20)),
  };
}

/** AI may organize a draft, but only links supplied by the creative are attached. */
export function sanitizeAiProjectDraft(value, input) {
  let v = value;
  if (typeof v === 'string') {
    if (v.length > 100000) return null;
    const fence = String.fromCharCode(96).repeat(3);
    let cleaned = v.trim();
    if (cleaned.startsWith(fence)) {
      cleaned = cleaned.slice(3).replace(/^json\s*/i, '');
      if (cleaned.endsWith(fence)) cleaned = cleaned.slice(0, -3);
    }
    try { v = JSON.parse(cleaned.trim()); } catch { return null; }
  }
  if (!isObj(v) || typeof v.title !== 'string' || !v.title.trim()) return null;
  const fallback = parseProjectDrop(input);
  const draft = sanitizeProjectDraft(v, fallback);
  draft.links = fallback.links;
  return boundAiDraft(draft, fallback);
}

// An AI draft is a suggestion the creative reviews, so absurd numbers are dropped
// instead of shown. Values the creative typed into their notes still win.
export const AI_DRAFT_CAPS = { money: 250000, credits: 10000, slots: 50 };

function boundAiDraft(draft, fallback) {
  const sane = (n, max) => typeof n === 'number' && n <= max;
  if (draft.total_budget !== null && !sane(draft.total_budget, AI_DRAFT_CAPS.money)) {
    const fromNotes = fallback.project_type === "volunteer" ? null : fallback.total_budget;
    draft.total_budget = fromNotes !== null && sane(fromNotes, AI_DRAFT_CAPS.money) ? fromNotes : (draft.project_type === 'volunteer' ? 0 : null);
    if (draft.project_type !== 'volunteer') {
      draft.budget_range = draft.total_budget ? budgetRangeFor(draft.total_budget, draft.project_type) : '';
    }
  }
  draft.roles = draft.roles.map((role) => {
    const noted = fallback.roles.find((r) => r.role_name.toLowerCase() === role.role_name.toLowerCase());
    const pickNoted = (key, max) => (noted && sane(noted[key], max) ? noted[key] : 0);
    return {
      ...role,
      payout_amount: sane(role.payout_amount, AI_DRAFT_CAPS.money) ? role.payout_amount : pickNoted('payout_amount', AI_DRAFT_CAPS.money),
      credit_amount: sane(role.credit_amount, AI_DRAFT_CAPS.credits) ? role.credit_amount : pickNoted('credit_amount', AI_DRAFT_CAPS.credits),
      slots_available: sane(role.slots_available, AI_DRAFT_CAPS.slots) ? role.slots_available : Math.max(1, pickNoted('slots_available', AI_DRAFT_CAPS.slots)),
    };
  });
  return draft;
}

const MONEY = String.raw`(?:\$\s*|USD\s*)(\d[\d,]*(?:\.\d{1,2})?)\s*([kK]\b)?|(\d[\d,]*(?:\.\d{1,2})?)\s*([kK]\b)?\s*(?:dollars|USD)\b`;
function moneyValues(text) {
  const out = [];
  const re = new RegExp(MONEY, 'gi');
  let m;
  while ((m = re.exec(text))) {
    const n = Number((m[1] || m[3] || '').replace(/,/g, ''));
    const value = (m[2] || m[4]) ? n * 1000 : n;
    if (num(value) !== null) out.push(value);
  }
  return out;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(?:January|Jan|February|Feb|March|Mar|April|Apr|May|June|Jun|July|Jul|August|Aug|September|Sept|Sep|October|Oct|November|Nov|December|Dec)';
function iso(y, m, d) {
  return validDate(String(y).padStart(4, '0') + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'));
}
function datesIn(text, now) {
  const found = [];
  const today = now.toISOString().slice(0, 10);
  const re = new RegExp(
    '\\b(\\d{4}-\\d{2}-\\d{2})\\b' +
    '|\\b(\\d{1,2})\\/(\\d{1,2})\\/(\\d{4}|\\d{2})\\b' +
    '|\\b(' + MONTH + ')\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b' +
    '|\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(' + MONTH + ')\\.?(?:,?\\s+(\\d{4}))?\\b', 'gi');
  let m;
  while ((m = re.exec(text))) {
    let date = '';
    if (m[1]) date = validDate(m[1]);
    else if (m[2]) date = iso(m[4].length === 2 ? 2000 + Number(m[4]) : Number(m[4]), Number(m[2]), Number(m[3]));
    else {
      const month = MONTHS.indexOf((m[5] || m[9]).slice(0, 3).toLowerCase()) + 1;
      const day = Number(m[6] || m[8]);
      const year = m[7] || m[10];
      date = iso(year ? Number(year) : now.getUTCFullYear(), month, day);
      if (!year && date && date < today) date = iso(now.getUTCFullYear() + 1, month, day);
    }
    if (date) found.push({ date, index: m.index });
  }
  // "January 10-12, 2027": the second day shares the month.
  const shared = new RegExp('\\b(' + MONTH + ')\\.?\\s+(\\d{1,2})\\s*(?:-|–|—|to)\\s*(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b', 'gi');
  while ((m = shared.exec(text))) {
    const first = found.find((d) => d.index === m.index);
    if (!first) continue;
    const month = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1;
    const year = m[4] ? Number(m[4]) : Number(first.date.slice(0, 4));
    const start = iso(year, month, Number(m[2]));
    const end = iso(year, month, Number(m[3]));
    if (start) first.date = start;
    if (end) found.push({ date: end, index: m.index + m[0].length - 1 });
  }
  return found.sort((a, b) => a.index - b.index);
}

const ROLE_NAMES = [
  ['Creative director', 'creative directors?'], ['Art director', 'art directors?'],
  ['Cinematographer', 'cinematographers?|directors? of photography|DPs?'],
  ['Sound designer', 'sound designers?|sound engineers?|sound recordists?'],
  ['Makeup artist', 'make-?up artists?|MUAs?'], ['Hair stylist', 'hair stylists?|hairstylists?'],
  ['Wardrobe stylist', 'wardrobe stylists?'], ['Set designer', 'set designers?'],
  ['Graphic designer', 'graphic designers?'], ['Fashion designer', 'fashion designers?'],
  ['Production assistant', 'production assistants?'], ['Camera operator', 'camera operators?'],
  ['Lighting technician', 'lighting technicians?|gaffers?'],
  ['Photographer', 'photographers?'], ['Videographer', 'videographers?'],
  ['Director', 'directors?'], ['Producer', 'producers?'], ['Editor', 'editors?'],
  ['Model', 'models?'], ['Stylist', 'stylists?'], ['Actor', 'actors?|actresses|actress'],
  ['Dancer', 'dancers?'], ['Choreographer', 'choreographers?'], ['Musician', 'musicians?'],
  ['Singer', 'singers?|vocalists?'], ['Writer', 'writers?|screenwriters?'],
  ['Illustrator', 'illustrators?'], ['Designer', 'designers?'], ['Animator', 'animators?'],
  ['DJ', 'DJs?'], ['Developer', 'developers?'], ['Assistant', 'assistants?'],
  ['Performer', 'performers?'], ['Painter', 'painters?'], ['Tailor', 'seamstresses|tailors?'],
];
const COUNTS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

function parseRoles(lines) {
  /** @type {NoviRole[]} */
  const roles = [];
  const add = (name, segment, slots = 1, description = '') => {
    const clean = cap(line(name, 100).replace(/[.;]+$/, ''));
    if (!clean || roles.length >= 20 || roles.some((r) => r.role_name.toLowerCase() === clean.toLowerCase())) return;
    const xp = segment.match(/\b(\d+)\s*(?:XP|credits?)\b/i);
    roles.push({
      role_name: clean,
      description: line(description, 1000),
      payout_amount: moneyValues(segment)[0] ?? 0,
      credit_amount: xp ? Number(xp[1]) : 0,
      slots_available: Math.max(1, Math.min(100, slots)),
    });
  };
  for (const l of lines) {
    const explicit = l.match(/^(?:roles?(?: needed)?|open roles|casting|crew needed)\s*:\s*(.*)$/i);
    const request = l.match(/\b(?:looking for|seeking|need(?:ing)?|hiring|searching for)\s+(.+)/i);
    const standalone = ROLE_NAMES.some(([, pattern]) => new RegExp('^(?:\\d+\\s*[x×]?\\s*)?(?:' + pattern + ')(?:\\s*[:–—-]|\\s*\\(|\\s*$)', 'i').test(l));
    if (!explicit && !request && !standalone) continue;
    const segment = explicit ? explicit[1] : request ? request[1] : l;
    const matches = [];
    for (const [name, pattern] of ROLE_NAMES) {
      const re = new RegExp('\\b(?:' + pattern + ')\\b', 'gi');
      let m;
      while ((m = re.exec(segment))) {
        const start = m.index, end = re.lastIndex;
        if (matches.some((x) => start < x.end && end > x.start)) continue;
        matches.push({ name, start, end });
      }
    }
    matches.sort((a, b) => a.start - b.start);
    matches.forEach((m, i) => {
      const before = segment.slice(i ? matches[i - 1].end : 0, m.start);
      const count = before.match(/(?:\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|a|an)\s*[x×]?\s*)$/i);
      const slots = count ? (COUNTS[count[1].toLowerCase()] || Number(count[1])) : 1;
      const end = matches[i + 1]?.start ?? segment.length;
      const detail = segment.slice(m.end, end).split(/[.;]\s|\b(?:total budget|budget)\b/i)[0];
      const description = detail.match(/^\s*(?:to|who|for)\s+(.+)/i)?.[1] || '';
      add(m.name, detail, slots, description.replace(/\s+(?:and|or)\s*$/i, ''));
    });
    if (explicit && !matches.length) {
      for (const part of explicit[1].split(/[,;]|\band\b/i)) {
        const name = part.replace(/\(?\$\s*[\d,.]+\s*k?\)?/gi, '').replace(/\b\d+\s*XP\b/gi, '').replace(/[()–—-]+$/g, '').trim();
        if (name && name.length <= 60) add(name, part);
      }
    }
  }
  return roles;
}

/** @type {[string, RegExp][]} */
const DELIVERABLE_PATTERNS = [
  ['Photos', /\b(?:photos?|photographs?|photography|photo series|stills|lookbook)\b/i],
  ['Film', /\b(?:film|movie|documentary|music video|short video|video)\b/i],
  ['Edited reels', /\b(?:reels?|tiktoks?|short-form)\b/i],
  ['Final garment', /\b(?:garments?|clothing collection|fashion collection|outfits?)\b/i],
  ['Event', /\b(?:event|exhibition|showcase|popup|pop-up|gallery show)\b/i],
  ['Music', /\b(?:music|songs?|album|EP|tracks?|soundtrack)\b/i],
];
/** @type {[string, RegExp][]} */
const PLATFORMS = [
  ['Instagram', /\binstagram\b/i], ['YouTube', /\byoutube\b/i], ['TikTok', /\btiktok\b/i],
  ['Vimeo', /\bvimeo\b/i], ['Spotify', /\bspotify\b/i], ['Behance', /\bbehance\b/i],
  ['Ether', /\bether\b/i], ['Website', /\bwebsite\b/i],
];

function shorten(text, max = 80) {
  const clean = line(text, 500).replace(/^[#>*\-\s]+/, '').replace(/^(?:project\s+)?(?:title|name)\s*:\s*/i, '').replace(/^project\s*:\s*/i, '').replace(/[.!?:;,]+$/, '').trim();
  if (clean.length <= max) return cap(clean);
  const cut = clean.slice(0, max + 1);
  const space = cut.lastIndexOf(' ');
  return cap(cut.slice(0, space > 20 ? space : max).replace(/[.,;:\s]+$/, ''));
}

/**
 * @param {Partial<NoviDropInput>|string} input
 * @param {Date} [now]
 * @returns {NoviProjectDraft}
 */
export function parseProjectDrop(input, now = new Date()) {
  const data = normalizeDropInput(typeof input === 'string' ? { rawText: input } : input);
  const links = mergeProjectLinks(data.links, extractProjectLinks(data.rawText));
  const withoutUrls = data.rawText
    .replace(URL_PATTERN, '')
    .replace(/\b(?:javascript|data|file|vbscript):\S*/gi, '');
  const lines = withoutUrls.split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').replace(/^\s*[-*•]\s+/, '').trim())
    .filter((l) => l && !/^(?:links?|references?|refs?|url|video|mood ?board)\s*:\s*$/i.test(l));
  const text = lines.join('\n');
  const field = (pattern) => {
    const re = new RegExp('^(?:' + pattern + ')\\s*:\\s*(.+)$', 'i');
    for (const l of lines) { const m = l.match(re); if (m) return m[1].trim(); }
    return '';
  };

  const explicitTitle = field('title|project title|project name|name|project');
  const first = lines[0] || '';
  let title = explicitTitle;
  if (!title && first) {
    const firstSentence = first.split(/(?<=[.!?])\s+/)[0];
    title = shorten(firstSentence.replace(/^(?:i(?:'m| am| have been)|we(?:'re| are| have been))\s+(?:working on|making|creating|planning)\s+/i, ''));
  }
  if (!title && data.attachmentNames.length) {
    const base = data.attachmentNames[0].replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
    if (base && !/^(?:img|image|photo|video|mov|dsc|screenshot)\s*\d*$/i.test(base)) title = shorten(base);
  }
  if (!title && links.length) title = 'New project';

  const roles = parseRoles(lines);
  const budgetSource = lines.find((l) => /\bbudget\b/i.test(l)) || '';
  let budget = null;
  if (budgetSource) {
    const values = moneyValues(budgetSource);
    const rangeMatch = budgetSource.match(/(?:\$\s*)?(\d[\d,]*(?:\.\d+)?)\s*([kK])?\s*(?:-|–|—|to)\s*(?:\$\s*)?(\d[\d,]*(?:\.\d+)?)\s*([kK])?/i);
    if (rangeMatch && (values.length || /\bbudget(?:\s+range)?\s*:/i.test(budgetSource))) {
      const upper = Number(rangeMatch[3].replace(/,/g, '')) * ((rangeMatch[4] || rangeMatch[2]) ? 1000 : 1);
      budget = num(upper);
    } else if (values.length) budget = values[0];
    else {
      const plain = budgetSource.match(/\bbudget(?:\s+range)?\s*(?::|is|of|=)?\s*(\d[\d,]*(?:\.\d+)?)\s*([kK])?\b/i);
      if (plain) budget = num(Number(plain[1].replace(/,/g, '')) * (plain[2] ? 1000 : 1));
    }
  } else {
    const rolePay = roles.reduce((sum, r) => sum + r.payout_amount * r.slots_available, 0);
    const nonRoleMoney = lines.filter((l) => !parseRoles([l]).length).flatMap(moneyValues);
    const money = moneyValues(text);
    if (nonRoleMoney.length) budget = nonRoleMoney[0];
    else if (rolePay > 0) budget = rolePay;
    else if (money.length) budget = money[0];
  }

  /** @type {'paid'|'volunteer'|'hybrid'} */
  let projectType = 'volunteer';
  const hasXp = /\b\d+\s*(?:XP|credits?)\b/i.test(text);
  if (/\bhybrid\b/i.test(text) || ((budget ?? 0) > 0 && hasXp)) projectType = 'hybrid';
  else if ((budget ?? 0) > 0) projectType = 'paid';
  else if (/\b(?:volunteer(?:ing)?|unpaid|no pay|for exposure|trade|barter|TFP|XP only|credits only)\b/i.test(text) || budget === 0) projectType = 'volunteer';
  else if (/\bpaid\b|\bpaying\b|\bcommission(?:ed)?\b/i.test(text)) projectType = 'paid';
  if (projectType === 'volunteer') budget = 0;

  let start = '', end = '';
  const generalDates = [];
  for (const l of lines) {
    const ds = datesIn(l, now);
    if (!ds.length) continue;
    if (/^(?:deliverables?|publish(?:ing)?|release|due)\b/i.test(l)) continue;
    if (/^(?:start(?:s| date)?|begin(?:s)?|starting)\b/i.test(l)) start = ds[0].date;
    else if (/^(?:end(?:s| date)?|finish(?:es)?|until|deadline)\b/i.test(l)) end = ds[0].date;
    else generalDates.push(...ds.map((d) => d.date));
  }
  for (const d of generalDates) {
    if (!start) start = d;
    else if (!end && d > start) end = d;
  }
  if (start && end && end < start) end = '';

  const outcomes = [];
  if (/\bportfolio\b/i.test(text)) outcomes.push('Portfolio piece');
  if (projectType !== 'volunteer' && /\b(?:paid|production|commission|commercial|client)\b/i.test(text)) outcomes.push('Paid production');
  if (/\bexperiment(?:al|ation)?\b/i.test(text)) outcomes.push('Experimental');
  if (/\b(?:community|collab(?:oration|orative)?)\b/i.test(text)) outcomes.push('Community collab');

  /** @type {NoviDeliverable[]} */
  const deliverables = [];
  const addDeliverables = (l, explicit) => {
    let types = DELIVERABLE_PATTERNS.filter(([, re]) => re.test(l)).map(([name]) => name);
    if (!types.length && explicit) types = ['Other'];
    const ds = datesIn(l, now);
    const platforms = PLATFORMS.filter(([, re]) => re.test(l)).map(([name]) => name);
    for (const type of types) {
      if (!deliverables.some((d) => d.type === type)) {
        deliverables.push({ type, publish_date: ds[0]?.date || '', publish_location: platforms.join(', ') });
      }
    }
  };
  for (const l of lines) {
    if (/^(?:deliverables?|final (?:product|output|cut)|output|publish(?:ing)?|release)\b/i.test(l) ||
        /\b(?:we(?:'ll| will)|i(?:'ll| will)|going to)\s+(?:deliver|publish|release|create|make|produce)\b/i.test(l)) {
      addDeliverables(l, /^(?:deliverables?|output)\s*:/i.test(l));
    }
  }
  if (!deliverables.length) addDeliverables(title, false);

  let venue = field('venue|location|place|studio');
  if (!venue) {
    const m = text.match(/\b(?:shooting|filming|filmed|shot|taking place|held|meeting)\s+(?:at|in)\s+([^\n.;]+)/i);
    if (m) venue = m[1].replace(/\s+(?:on|from)\s+.*$/i, '').trim();
  }
  const description = lines
    .filter((l, i) => !(i === 0 && lines.length > 1 && (shorten(l) === title || /^(?:title|project title|project name)\s*:/i.test(l))))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return sanitizeProjectDraft({
    title,
    description,
    project_type: projectType,
    listing_type: /\b(?:gig|one[- ]day job|freelance job)\b/i.test(text) ? 'gig' : 'project',
    total_budget: budget,
    budget_range: budgetRangeFor(budget, projectType),
    expected_outcomes: outcomes,
    venue,
    equipment_needed: field('equipment(?: needed)?|gear(?: needed)?'),
    props_needed: field('props(?: needed)?|wardrobe'),
    start_date: start,
    end_date: end,
    roles,
    deliverables,
    links,
  });
}

const s = (extra = {}) => ({ type: 'string', ...extra });
const objectSchema = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
export const NOVI_DRAFT_SCHEMA = objectSchema({
  title: s(),
  description: s(),
  project_type: s({ enum: ['paid', 'volunteer', 'hybrid'] }),
  listing_type: s({ enum: ['project', 'gig'] }),
  total_budget: { type: ['number', 'null'] },
  budget_range: s({ enum: ['', ...BUDGET_RANGES] }),
  expected_outcomes: { type: 'array', items: s({ enum: EXPECTED_OUTCOMES }) },
  venue: s(),
  equipment_needed: s(),
  props_needed: s(),
  start_date: s(),
  end_date: s(),
  roles: { type: 'array', items: objectSchema({
    role_name: s(), description: s(), payout_amount: { type: 'number' },
    credit_amount: { type: 'number' }, slots_available: { type: 'integer' },
  }) },
  deliverables: { type: 'array', items: objectSchema({
    type: s({ enum: DELIVERABLE_TYPES }), publish_date: s(), publish_location: s(),
  }) },
  links: { type: 'array', items: objectSchema({ url: s(), name: s(), type: s({ enum: ['link', 'video'] }) }) },
});
