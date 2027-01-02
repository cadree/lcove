import { Capacitor } from "@capacitor/core";
import { Contacts } from "@capacitor-community/contacts";
import type { LocalContact } from "./contactMatch";

export type ContactsSource = "native" | "web-picker" | "unsupported";

interface WebContactEntry {
  name?: string[];
  email?: string[];
  tel?: string[];
}

interface NavigatorWithContacts extends Navigator {
  contacts?: {
    select: (
      properties: Array<"name" | "email" | "tel">,
      options?: { multiple?: boolean },
    ) => Promise<WebContactEntry[]>;
  };
}

export function getContactsSource(): ContactsSource {
  if (Capacitor.isNativePlatform()) {
    // Older installed iOS builds do not include the contacts plugin.
    // Hide the address-book button and use the manual check instead.
    return Capacitor.isPluginAvailable("Contacts") ? "native" : "unsupported";
  }
  if (typeof navigator !== "undefined" && typeof window !== "undefined") {
    const nav = navigator as NavigatorWithContacts;
    if (nav.contacts && typeof nav.contacts.select === "function" && "ContactsManager" in window) {
      return "web-picker";
    }
  }
  return "unsupported";
}

export type PickContactsResult =
  | { status: "ok"; contacts: LocalContact[] }
  | { status: "denied" }
  | { status: "cancelled" }
  | { status: "unsupported" }
  | { status: "error"; message: string };

/**
 * Ask for contacts ONLY after an explicit user tap.
 * Returns normalized local contact records; raw address book data stays on-device.
 */
export async function pickDeviceContacts(): Promise<PickContactsResult> {
  const source = getContactsSource();
  if (source === "unsupported") return { status: "unsupported" };

  if (source === "native") {
    try {
      const current = await Contacts.checkPermissions();
      let granted = current.contacts === "granted" || current.contacts === "limited";
      if (!granted) {
        const requested = await Contacts.requestPermissions();
        granted = requested.contacts === "granted" || requested.contacts === "limited";
      }
      if (!granted) return { status: "denied" };

      const result = await Contacts.getContacts({
        projection: {
          name: true,
          phones: true,
          emails: true,
        },
      });

      const contacts: LocalContact[] = (result.contacts || [])
        .map((c, index) => {
          const display =
            c.name?.display?.trim() ||
            [c.name?.given, c.name?.family].filter(Boolean).join(" ").trim() ||
            "Contact";
          const emails = (c.emails || [])
            .map((e) => e.address?.trim())
            .filter((v): v is string => Boolean(v));
          const phones = (c.phones || [])
            .map((p) => p.number?.trim())
            .filter((v): v is string => Boolean(v));
          return {
            id: c.contactId || "native-" + index,
            name: display,
            emails,
            phones,
          };
        })
        .filter((c) => c.emails.length > 0 || c.phones.length > 0);

      return { status: "ok", contacts };
    } catch (err) {
      return {
        status: "error",
        message: err instanceof Error ? err.message : "Could not read contacts.",
      };
    }
  }

  // Web Contact Picker API (Android Chrome / supported mobile browsers)
  try {
    const nav = navigator as NavigatorWithContacts;
    const picked = await nav.contacts!.select(["name", "email", "tel"], { multiple: true });
    if (!picked || picked.length === 0) return { status: "cancelled" };
    const contacts: LocalContact[] = picked
      .map((entry, index) => ({
        id: "web-" + index,
        name: entry.name?.[0]?.trim() || "Contact",
        emails: (entry.email || []).map((e) => e.trim()).filter(Boolean),
        phones: (entry.tel || []).map((t) => t.trim()).filter(Boolean),
      }))
      .filter((c) => c.emails.length > 0 || c.phones.length > 0);
    return { status: "ok", contacts };
  } catch (err) {
    if (err instanceof Error && (err.name === "AbortError" || err.name === "NotAllowedError")) {
      return { status: "cancelled" };
    }
    return {
      status: "error",
      message: err instanceof Error ? err.message : "Could not open contact picker.",
    };
  }
}
