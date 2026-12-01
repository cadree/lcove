export interface LayoutSection {
  id: string;
  visible: boolean;
  order: number;
}

/** Star reviews were retired in favor of vouches. Saved layouts may still list this id. */
export const RETIRED_PROFILE_SECTIONS = new Set(["reviews"]);

export function withoutRetiredProfileSections<T extends { id: string }>(sections: T[]): T[] {
  return sections.filter((section) => !RETIRED_PROFILE_SECTIONS.has(section.id));
}


/** Dialog section ids mapped onto the sections the profile actually renders. */
const CUSTOM_TO_LAYOUT: Record<string, string[]> = {
  about: ["about"],
  music: ["music"],
  stats: ["stats"],
  links: ["quick_links"],
  projects: ["portfolio"],
  store: ["store"],
  events: ["calendar", "events_dashboard"],
};

export interface ProfileSectionPrefs {
  section_order?: string[] | null;
  show_top_friends?: boolean | null;
}

/** Written by the old dialog for every save, including a font-only save. */
export const LEGACY_SECTION_ORDER = ["about", "music", "stats", "links"];

const LAYOUT_TO_CUSTOM: Record<string, string> = {
  about: "about",
  music: "music",
  stats: "stats",
  quick_links: "links",
  portfolio: "projects",
  store: "store",
  calendar: "events",
  events_dashboard: "events",
};

export function isLegacySectionOrder(order: string[] | null | undefined): boolean {
  if (!order || order.length !== LEGACY_SECTION_ORDER.length) return false;
  return LEGACY_SECTION_ORDER.every((id, index) => order[index] === id);
}

/** What the profile already shows, so an untouched save can persist "no override". */
export function sectionStateFromLayout(layout: LayoutSection[]): {
  sectionOrder: string[];
  showTopFriends: boolean;
} {
  const sectionOrder: string[] = [];
  let showTopFriends = true;
  let sawFriends = false;
  for (const section of [...layout].sort((a, b) => a.order - b.order)) {
    if (section.id === "friends") {
      sawFriends = true;
      showTopFriends = section.visible;
      continue;
    }
    if (!section.visible) continue;
    const customId = LAYOUT_TO_CUSTOM[section.id];
    if (customId && !sectionOrder.includes(customId)) sectionOrder.push(customId);
  }
  if (!sawFriends) showTopFriends = true;
  return { sectionOrder, showTopFriends };
}

export function sameSectionSelection(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const ids = new Set(a);
  return b.every((id) => ids.has(id));
}

/** Null when the stored value is absent or the old implicit default. */
export function explicitSectionOrder(prefs: ProfileSectionPrefs | null | undefined): string[] | null {
  const order = prefs?.section_order;
  if (!Array.isArray(order) || isLegacySectionOrder(order)) return null;
  return order;
}

export function explicitShowTopFriends(prefs: ProfileSectionPrefs | null | undefined): boolean | null {
  if (!prefs || typeof prefs.show_top_friends !== "boolean") return null;
  if (isLegacySectionOrder(prefs.section_order) && prefs.show_top_friends === false) return null;
  return prefs.show_top_friends;
}

export function sectionFieldsForSave(
  state: { sectionOrder: string[]; showTopFriends: boolean },
  layout: LayoutSection[],
): { section_order: string[] | null; show_top_friends: boolean | null } {
  const derived = sectionStateFromLayout(layout);
  return {
    section_order: sameSectionSelection(state.sectionOrder, derived.sectionOrder) ? null : state.sectionOrder,
    show_top_friends: state.showTopFriends === derived.showTopFriends ? null : state.showTopFriends,
  };
}

export function applyProfileCustomization<T extends LayoutSection>(
  layout: T[],
  customization: ProfileSectionPrefs | null | undefined,
): T[] {
  const order = explicitSectionOrder(customization);
  const showTopFriends = explicitShowTopFriends(customization);
  if (!order && showTopFriends === null) return layout;

  let next = layout.map((section) => ({ ...section }));

  if (order) {
    const controlled = new Set(Object.values(CUSTOM_TO_LAYOUT).flat());
    const visibleIds = new Set(order.flatMap((id) => CUSTOM_TO_LAYOUT[id] ?? []));
    next = next.map((section) => {
      if (!controlled.has(section.id)) return section;
      return { ...section, visible: visibleIds.has(section.id) };
    });
  }

  if (showTopFriends !== null) {
    next = next.map((section) =>
      section.id === "friends" ? { ...section, visible: showTopFriends } : section,
    );
  }

  return next;
}

/**
 * What the layout editor starts from: the layout as the profile renders it
 * (Customize-dialog overrides applied), ordered, with orders renumbered.
 */
export function editorSectionsFrom<T extends LayoutSection>(
  layout: T[],
  customization: ProfileSectionPrefs | null | undefined,
): T[] {
  return applyProfileCustomization(layout, customization)
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((section, index) => ({ ...section, order: index }));
}

export type SectionSize = "small" | "medium" | "large";

/**
 * Grid span for a profile module. On a phone every module is full width (half
 * width clips stats and lists at 390px). From tablet width up the grid has six
 * columns: Small takes a third, Medium half, Large the full row.
 */
export function sectionSpanClass(size: SectionSize | string | null | undefined): string {
  switch (size) {
    case "small":
      return "col-span-6 md:col-span-2";
    case "large":
      return "col-span-6";
    default:
      return "col-span-6 md:col-span-3";
  }
}

/** Hex color to "H S% L%" channels for hsl(var(--primary)). */
export function hexToHslChannels(hex: string): string | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const value = Number.parseInt(match[1], 16);
  const r = ((value >> 16) & 255) / 255;
  const g = ((value >> 8) & 255) / 255;
  const b = (value & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  let hue = 0;
  let saturation = 0;
  if (max !== min) {
    const delta = max - min;
    saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
    switch (max) {
      case r:
        hue = (g - b) / delta + (g < b ? 6 : 0);
        break;
      case g:
        hue = (b - r) / delta + 2;
        break;
      default:
        hue = (r - g) / delta + 4;
    }
    hue /= 6;
  }
  return `${Math.round(hue * 360)} ${Math.round(saturation * 100)}% ${Math.round(lightness * 100)}%`;
}

/** The Music tab follows Edit Layout: hide the Music Player module and the tab goes too. */
export function isMusicTabVisible(sections: LayoutSection[] | undefined, hasMusic: boolean): boolean {
  if (!hasMusic) return false;
  const music = sections?.find((section) => section.id === "music");
  if (!music) return true;
  return music.visible;
}

/** Profile tabs. Every module lives in exactly one, so nothing is lost. */
export type ProfileGroup = "posts" | "music" | "about" | "work" | "events";

export const PROFILE_GROUPS: { id: ProfileGroup; label: string }[] = [
  { id: "posts", label: "Posts" },
  // Shown when the person has music and Edit Layout has not hidden it.
  { id: "music", label: "Music" },
  { id: "about", label: "About" },
  { id: "work", label: "Work" },
  { id: "events", label: "Events" },
];

const SECTION_GROUP: Record<string, ProfileGroup> = {
  posts_tabs: "posts",
  portfolio: "posts",
  about: "about",
  friends: "about",
  credits: "about",
  vouches: "about",
  music: "about",
  quick_links: "about",
  creator_modules: "work",
  pipeline: "work",
  boards: "work",
  store: "work",
  calendar: "events",
  events_dashboard: "events",
  my_tickets: "events",
};

/** Unknown or future module ids fall back to About instead of disappearing. */
export function profileGroupOf(sectionId: string): ProfileGroup {
  return SECTION_GROUP[sectionId] ?? "about";
}

/**
 * Visible modules split into tabs. Order inside a tab keeps the layout
 * editor's order. "stats" is shown in the header stat row, not as a module.
 */
export function groupProfileSections<T extends LayoutSection>(sections: T[]): Record<ProfileGroup, T[]> {
  const groups: Record<ProfileGroup, T[]> = { posts: [], music: [], about: [], work: [], events: [] };
  for (const section of [...sections].sort((a, b) => a.order - b.order)) {
    if (!section.visible || section.id === "stats") continue;
    groups[profileGroupOf(section.id)].push(section);
  }
  // The post grid always opens the Posts tab, as it sat above every module before.
  groups.posts.sort((a, b) => Number(b.id === "posts_tabs") - Number(a.id === "posts_tabs"));
  return groups;
}

/** A ?section= link opens the tab that holds it. Fixed blocks map here too. */
export function profileGroupForLink(sectionId: string | null | undefined): ProfileGroup | null {
  if (!sectionId) return null;
  if (sectionId === "novi" || sectionId === "studio") return "work";
  if (sectionId === "films") return "posts";
  return profileGroupOf(sectionId);
}

export function isProfileGroup(value: string | null | undefined): value is ProfileGroup {
  return PROFILE_GROUPS.some((group) => group.id === value);
}
