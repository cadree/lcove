export interface LocalContact {
  id: string;
  name: string;
  emails: string[];
  phones: string[];
}

export interface ContactMatchRow {
  matched_hash: string;
  user_id: string;
  display_name: string | null;
  avatar_url: string | null;
  city: string | null;
  city_display: string | null;
  member_of: string | null;
  is_favorite: boolean;
}

export interface MatchedContactMember extends ContactMatchRow {
  contactName: string | null;
}

export const MAX_CONTACT_HASHES = 500;

export function normalizeContactEmail(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;
  const at = cleaned.indexOf("@");
  if (at < 1) return null;
  const domain = cleaned.slice(at + 1);
  if (!domain || domain.indexOf(".") < 1 || domain.endsWith(".") || /\s/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function normalizeContactPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/[^0-9]/g, "");
  if (digits.length === 10) return "+1" + digits;
  if (digits.length === 11 && digits.startsWith("1")) return "+" + digits;
  if (digits.length >= 7 && digits.length <= 15) return "+" + digits;
  return null;
}

export async function hashContactIdentifier(
  kind: "email" | "phone",
  normalized: string | null,
): Promise<string | null> {
  if (!normalized) return null;
  const payload = new TextEncoder().encode(kind + ":" + normalized);
  const digest = await crypto.subtle.digest("SHA-256", payload);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export interface PreparedContactLookup {
  hashes: string[];
  hashToContactId: Map<string, string>;
  contactHashes: Map<string, string[]>;
}

/** Hash all valid contact emails and phones locally; never returns raw identifiers in hashes. */
export async function prepareContactLookup(
  contacts: LocalContact[],
  limit = MAX_CONTACT_HASHES,
): Promise<PreparedContactLookup> {
  const hashToContactId = new Map<string, string>();
  const contactHashes = new Map<string, string[]>();
  const uniqueHashes: string[] = [];
  const seen = new Set<string>();

  for (const contact of contacts) {
    const ids: string[] = [];
    for (const rawEmail of contact.emails) {
      const normalized = normalizeContactEmail(rawEmail);
      const hash = await hashContactIdentifier("email", normalized);
      if (!hash) continue;
      ids.push(hash);
      if (!hashToContactId.has(hash)) hashToContactId.set(hash, contact.id);
      if (!seen.has(hash) && uniqueHashes.length < limit) {
        seen.add(hash);
        uniqueHashes.push(hash);
      }
    }
    for (const rawPhone of contact.phones) {
      const normalized = normalizeContactPhone(rawPhone);
      const hash = await hashContactIdentifier("phone", normalized);
      if (!hash) continue;
      ids.push(hash);
      if (!hashToContactId.has(hash)) hashToContactId.set(hash, contact.id);
      if (!seen.has(hash) && uniqueHashes.length < limit) {
        seen.add(hash);
        uniqueHashes.push(hash);
      }
    }
    contactHashes.set(contact.id, ids);
  }

  return { hashes: uniqueHashes, hashToContactId, contactHashes };
}

export function partitionMatchedContacts(
  contacts: LocalContact[],
  matches: ContactMatchRow[],
  lookup: PreparedContactLookup,
): { onEther: MatchedContactMember[]; toInvite: LocalContact[] } {
  const contactById = new Map(contacts.map((c) => [c.id, c]));
  const matchedContactIds = new Set<string>();
  const seenUsers = new Set<string>();
  const onEther: MatchedContactMember[] = [];

  for (const match of matches) {
    if (seenUsers.has(match.user_id)) continue;
    seenUsers.add(match.user_id);
    const contactId = lookup.hashToContactId.get(match.matched_hash);
    if (contactId) matchedContactIds.add(contactId);
    const local = contactId ? contactById.get(contactId) : undefined;
    onEther.push({
      ...match,
      contactName: local?.name?.trim() || null,
    });
  }

  const matchedHashSet = new Set(matches.map((m) => m.matched_hash));
  for (const contact of contacts) {
    const hashes = lookup.contactHashes.get(contact.id) || [];
    if (hashes.some((h) => matchedHashSet.has(h))) {
      matchedContactIds.add(contact.id);
    }
  }

  const toInvite = contacts.filter(
    (c) => !matchedContactIds.has(c.id) && (c.phones.length > 0 || c.emails.length > 0),
  );

  return { onEther, toInvite };
}

export function buildPersonalInviteMessage(params: {
  inviterName?: string | null;
  role?: string | null;
  recipientName?: string | null;
  mode: "vouch" | "referral";
  url: string;
}): string {
  const greeting = params.recipientName?.trim()
    ? "Hey " + params.recipientName.trim().split(/\s+/)[0] + ", "
    : "";
  const inviter = params.inviterName?.trim();
  const role = params.role?.trim();
  const signature = inviter
    ? role
      ? " — " + inviter + " (" + role + ")"
      : " — " + inviter
    : "";

  const pitch =
    params.mode === "vouch"
      ? "I'm vouching for you to join ETHER, a creative community built for real collaborations."
      : "I'm joining ETHER, a creative community built for real collaborations — come apply with me.";

  return (greeting + pitch + signature + " " + params.url).trim();
}

export function buildSmsHref(phone: string | null | undefined, body: string): string {
  const cleanPhone = phone ? phone.replace(/[^0-9+]/g, "") : "";
  const encoded = encodeURIComponent(body);
  return cleanPhone ? "sms:" + cleanPhone + "?&body=" + encoded : "sms:?&body=" + encoded;
}
