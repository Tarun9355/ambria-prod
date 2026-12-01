import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToString } from "react-dom/server";
import ChangeLogEntry from "./ChangeLogEntry.jsx";

const render = (props) => renderToString(h(ChangeLogEntry, { by: "Tarun", when: "1 hr ago", stamp: "", ...props }));

describe("ChangeLogEntry — recipe_changed", () => {
  it("gets its own headline and mark, never reads as an inventory 'Added'", () => {
    const html = render({ items: [{ name: "Rajnigandha 3ft", change: "recipe_changed" }] });
    expect(html).toContain("Recipe changed 1 item");
    expect(html).toContain("🌸");
    expect(html).not.toContain("Added 1 item");
  });
  it("lists the recipe's own name, with no qty figure (a recipe change has no before/after count)", () => {
    const html = render({ items: [{ name: "Rajnigandha 3ft", change: "recipe_changed" }] });
    expect(html).toContain("Rajnigandha 3ft");
    expect(html).not.toMatch(/×\d/);
  });
  it("a mixed entry (a Build edit alongside a recipe change) lists both groups separately", () => {
    const html = render({ items: [{ name: "Round Table", change: "added", to: 2 }, { name: "Rajnigandha 3ft", change: "recipe_changed" }] });
    expect(html).toContain("2 items changed");
    expect(html).toContain("Recipe changed");
    expect(html).toContain("Added");
  });
});

describe("ChangeLogEntry — mandi_changed", () => {
  it("gets its own headline/mark too, distinct from a recipe change", () => {
    const html = render({ items: [{ name: "Rose", change: "mandi_changed" }] });
    expect(html).toContain("Mandi flower changed 1 item");
    expect(html).toContain("🌼");
    expect(html).not.toContain("Recipe changed");
    expect(html).not.toContain("Added 1 item");
  });
});
