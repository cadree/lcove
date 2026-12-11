import assert from "node:assert/strict";
import test from "node:test";
import {
  applyProfileCustomization,
  editorSectionsFrom,
  sectionSpanClass,
  hexToHslChannels,
  sectionFieldsForSave,
  sectionStateFromLayout,
  withoutRetiredProfileSections,
  isMusicTabVisible,
} from "./profileSections.ts";

const layout = [
  { id: "stats", visible: true, order: 0 },
  { id: "friends", visible: true, order: 1 },
  { id: "about", visible: true, order: 2 },
  { id: "portfolio", visible: true, order: 5 },
  { id: "music", visible: false, order: 10 },
  { id: "posts_tabs", visible: true, order: 11 },
];

test("section toggles hide the matching profile blocks without moving them", () => {
  const next = applyProfileCustomization(layout, {
    section_order: ["about"],
    show_top_friends: false,
  });
  const byId = Object.fromEntries(next.map((section) => [section.id, section]));
  assert.equal(byId.about.visible, true);
  assert.equal(byId.about.order, 2);
  assert.equal(byId.portfolio.visible, false);
  assert.equal(byId.portfolio.order, 5);
  assert.equal(byId.friends.visible, false);
  assert.equal(byId.friends.order, 1);
  assert.equal(byId.posts_tabs.visible, true);
  assert.equal(byId.stats.order, 0);
});

test("show top friends turns the friends section on", () => {
  const hidden = layout.map((section) =>
    section.id === "friends" ? { ...section, visible: false } : section,
  );
  const next = applyProfileCustomization(hidden, { show_top_friends: true });
  assert.equal(next.find((section) => section.id === "friends")?.visible, true);
});

test("the old font-save defaults leave the profile untouched", () => {
  const next = applyProfileCustomization(layout, {
    section_order: ["about", "music", "stats", "links"],
    show_top_friends: false,
  });
  assert.deepEqual(next, layout);
});

test("saving the current sections persists no section override", () => {
  const derived = sectionStateFromLayout(layout);
  assert.equal(derived.showTopFriends, true);
  assert.equal(derived.sectionOrder.includes("music"), false);
  assert.deepEqual(sectionFieldsForSave(derived, layout), {
    section_order: null,
    show_top_friends: null,
  });
});

test("hiding top friends does not rewrite the other sections", () => {
  const derived = sectionStateFromLayout(layout);
  const fields = sectionFieldsForSave({ ...derived, showTopFriends: false }, layout);
  assert.equal(fields.section_order, null);
  assert.equal(fields.show_top_friends, false);
  const next = applyProfileCustomization(layout, fields);
  const byId = Object.fromEntries(next.map((section) => [section.id, section]));
  assert.equal(byId.friends.visible, false);
  assert.equal(byId.stats.order, 0);
  assert.equal(byId.about.order, 2);
  assert.equal(byId.music.visible, false);
});

test("accent hex becomes hsl channels", () => {
  assert.equal(hexToHslChannels("#00ff9f"), "157 100% 50%");
});

test("star reviews are dropped from saved layouts so vouches remain the reputation section", () => {
  const next = withoutRetiredProfileSections([
    { id: "about", visible: true, order: 0 },
    { id: "reviews", visible: true, order: 12 },
    { id: "vouches", visible: true, order: 2.2 },
  ]);
  assert.deepEqual(next.map((section) => section.id), ["about", "vouches"]);
});

test("the layout editor starts from what the profile shows, not stale hidden flags", () => {
  const saved = [
    { id: "stats", visible: false, order: 0 },
    { id: "about", visible: false, order: 1 },
    { id: "friends", visible: false, order: 3 },
    { id: "boards", visible: false, order: 5 },
  ];
  const prefs = { section_order: ["stats", "about"], show_top_friends: true };
  const sections = editorSectionsFrom(saved, prefs);
  assert.deepEqual(
    sections.map((s) => [s.id, s.visible, s.order]),
    [["stats", true, 0], ["about", true, 1], ["friends", true, 2], ["boards", false, 3]],
  );
  // Once the editor saves (overrides cleared), the profile follows its flags.
  assert.deepEqual(applyProfileCustomization(sections, { section_order: null, show_top_friends: null }), sections);
});

test("section size changes the column span from tablet width up, full width on a phone", () => {
  assert.equal(sectionSpanClass("small"), "col-span-6 md:col-span-2");
  assert.equal(sectionSpanClass("medium"), "col-span-6 md:col-span-3");
  assert.equal(sectionSpanClass("large"), "col-span-6");
  assert.equal(sectionSpanClass(undefined), "col-span-6 md:col-span-3");
});

test("every default profile module lands in one tab, in layout order", async () => {
  const { groupProfileSections } = await import("./profileSections.ts");
  const ids = [
    "stats", "friends", "about", "credits", "vouches", "pipeline", "boards", "portfolio", "store",
    "calendar", "events_dashboard", "my_tickets", "creator_modules", "music", "posts_tabs", "quick_links",
  ];
  const sections = ids.map((id, order) => ({ id, visible: true, order }));
  const groups = groupProfileSections(sections);
  const placed = Object.values(groups).flat().map((section) => section.id);
  assert.deepEqual([...placed].sort(), ids.filter((id) => id !== "stats").sort());
  assert.deepEqual(groups.posts.map((s) => s.id), ["posts_tabs", "portfolio"]);
  assert.deepEqual(groups.about.map((s) => s.id), ["friends", "about", "credits", "vouches", "music", "quick_links"]);
  assert.deepEqual(groups.work.map((s) => s.id), ["pipeline", "boards", "store", "creator_modules"]);
  assert.deepEqual(groups.events.map((s) => s.id), ["calendar", "events_dashboard", "my_tickets"]);
});

test("hidden modules stay hidden and reordering inside a tab is kept", async () => {
  const { groupProfileSections } = await import("./profileSections.ts");
  const groups = groupProfileSections([
    { id: "vouches", visible: true, order: 0 },
    { id: "credits", visible: true, order: 1 },
    { id: "music", visible: false, order: 2 },
  ]);
  assert.deepEqual(groups.about.map((s) => s.id), ["vouches", "credits"]);
});

test("unknown modules fall back to About and links open the right tab", async () => {
  const { groupProfileSections, profileGroupForLink, isProfileGroup } = await import("./profileSections.ts");
  assert.deepEqual(groupProfileSections([{ id: "future_thing", visible: true, order: 0 }]).about.map((s) => s.id), ["future_thing"]);
  assert.equal(profileGroupForLink("credits"), "about");
  assert.equal(profileGroupForLink("events_dashboard"), "events");
  assert.equal(profileGroupForLink("novi"), "work");
  assert.equal(profileGroupForLink(null), null);
  assert.equal(isProfileGroup("work"), true);
  assert.equal(isProfileGroup("dashboard"), false);
});

test("hiding music in Edit Layout hides the Music tab even when they have music", () => {
  assert.equal(isMusicTabVisible([{ id: "music", visible: true, order: 10 }], true), true);
  assert.equal(isMusicTabVisible([{ id: "music", visible: false, order: 10 }], true), false);
  assert.equal(isMusicTabVisible([{ id: "music", visible: true, order: 10 }], false), false);
  assert.equal(isMusicTabVisible([{ id: "about", visible: true, order: 0 }], true), true);
  const hidden = applyProfileCustomization(layout, { section_order: ["about"] });
  assert.equal(isMusicTabVisible(hidden, true), false);
  const shown = applyProfileCustomization(
    layout.map((section) => section.id === "music" ? { ...section, visible: true } : section),
    { section_order: ["about", "music"] },
  );
  assert.equal(isMusicTabVisible(shown, true), true);
});
