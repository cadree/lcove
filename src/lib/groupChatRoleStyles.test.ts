import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ROLE_STYLES,
  composite,
  contrastRatio,
  fallbackRoleStyle,
  resolveRoleStyle,
  roleKey,
  roleStyleMap,
} from "./groupChatRoleStyles.ts";

describe("groupChatRoleStyles", () => {
  it("normalizes titles like the server", () => {
    assert.equal(roleKey("  Lead   Videographer "), "lead videographer");
  });

  it("falls back deterministically and ignores case/spacing", () => {
    const a = fallbackRoleStyle("Lead Videographer");
    assert.equal(fallbackRoleStyle("lead   videographer"), a);
    assert.ok(ROLE_STYLES.includes(a));
    const seen = new Set(["Photographer", "Stylist", "Director", "PA", "Gaffer", "Editor", "MUA", "Driver"].map(fallbackRoleStyle));
    assert.ok(seen.size >= 3, "fallback spreads roles across styles");
  });

  it("prefers the stored style for the same role title", () => {
    const map = roleStyleMap([{ conversation_id: "c", role_key: "lead videographer", style: "blue" }]);
    assert.equal(resolveRoleStyle("Lead  Videographer", map), "blue");
    assert.equal(resolveRoleStyle("Stylist", map), fallbackRoleStyle("Stylist"));
  });
});

describe("role look contrast (WCAG AA, >= 4.5:1)", () => {
  const lightBg = "#f5f1ea";
  const darkBg = "#0b0b0d";
  const cases: [string, string, string][] = [
    // [name, text, background]
    ["light neon-red", "#8f0d24", "#fff1f3"],
    ["light purple start", "#ffffff", "#6d28d9"],
    ["light purple end", "#ffffff", "#9333ea"],
    ["light blue start", "#ffffff", "#1d4ed8"],
    ["light blue end", "#ffffff", "#0369a1"],
    ["light teal start", "#ffffff", "#0f766e"],
    ["light teal end", "#ffffff", "#115e59"],
    ["light amber start", "#ffffff", "#92400e"],
    ["light amber end", "#ffffff", "#b45309"],
    ["light organizer start", "#5c3b00", "#fff4d6"],
    ["light organizer end", "#5c3b00", "#f3d38a"],
    ["light co-organizer start", "#1f2937", "#f8fafc"],
    ["light co-organizer end", "#1f2937", "#cbd5e1"],
    ["dark neon-red", "#ffd6dc", composite("#ff2d55", 0.16, darkBg)],
    ["dark purple start", "#ffffff", "#6d28d9"],
    ["dark purple end", "#ffffff", "#9333ea"],
    ["dark blue start", "#ffffff", "#1e40af"],
    ["dark blue end", "#ffffff", "#0369a1"],
    ["dark teal start", "#ecfeff", "#115e59"],
    ["dark teal end", "#ecfeff", "#0f766e"],
    ["dark amber start", "#fffbeb", "#92400e"],
    ["dark amber end", "#fffbeb", "#b45309"],
    ["dark organizer start", "#ffe9b0", composite("#b8860b", 0.28, darkBg)],
    ["dark organizer end", "#ffe9b0", composite("#785000", 0.35, darkBg)],
    ["dark co-organizer start", "#e5e7eb", composite("#94a3b8", 0.28, darkBg)],
    ["dark co-organizer end", "#e5e7eb", composite("#475569", 0.4, darkBg)],
    // header role line text on the chat background
    ["light header neon-red", "#b3122f", lightBg],
    ["light header purple", "#6d28d9", lightBg],
    ["light header blue", "#1d4ed8", lightBg],
    ["light header teal", "#0f766e", lightBg],
    ["light header amber", "#92400e", lightBg],
    ["dark header neon-red", "#ff8a9c", darkBg],
    ["dark header purple", "#d8b4fe", darkBg],
    ["dark header blue", "#93c5fd", darkBg],
    ["dark header teal", "#5eead4", darkBg],
    ["dark header amber", "#fcd34d", darkBg],
  ];
  for (const [name, fg, bg] of cases) {
    it(name, () => {
      const ratio = contrastRatio(fg, bg);
      assert.ok(ratio >= 4.5, `${name}: ${ratio.toFixed(2)}`);
    });
  }
});
