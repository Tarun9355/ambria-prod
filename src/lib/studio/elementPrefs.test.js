import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { itemTakesChoices, elementChoices, hasChoices, withChoices, withoutChoices, applyChoicePicks, applyChoicesToAll, applyPartChoicesToAll, ELEMENT_PREF_MAX } from "./elementPrefs.js";

const P = (id, free = 100) => ({ id, name: "n" + id, free });

describe("itemTakesChoices — overlays and cushion covers only", () => {
  it("every overlay", () => {
    expect(itemTakesChoices({ subCat: "OVERLAYS", name: "Table Top Green Patti" })).toBe(true);
    expect(itemTakesChoices({ subcategory: "overlays", name: "x" })).toBe(true);
  });
  it("cushion covers, in any case, but not inserts or made-to-order cushions", () => {
    expect(itemTakesChoices({ subCat: "Cushion", name: "Cushion Cover Sona Gold Print" })).toBe(true);
    expect(itemTakesChoices({ subCat: "Cushion", name: "cushion cover silver print" })).toBe(true);
    expect(itemTakesChoices({ subCat: "Cushion", name: "White Square Cushion Insert (approx 16x16 inch)" })).toBe(false);
    expect(itemTakesChoices({ subCat: "Cushion", name: "Custom Printed Cushions" })).toBe(false);
  });
  it("nothing else", () => {
    ["BOLSTER", "Runner", "PRINTED WALLS", "carpet", "", undefined].forEach((s) => expect(itemTakesChoices({ subCat: s, name: "Cushion Cover" })).toBe(false));
    expect(itemTakesChoices(null)).toBe(false);
    expect(itemTakesChoices(undefined)).toBe(false);
  });
});

describe("elementChoices", () => {
  it("an ordinary element has none", () => {
    expect(elementChoices({ invId: "A" })).toEqual([]);
    expect(hasChoices({ invId: "A" })).toBe(false);
    expect(elementChoices(null)).toEqual([]);
  });
  it("the list in rank order, up to three, no repeats", () => {
    const el = { invId: "A", prefs: [P("A"), P("B"), P("B"), P("C"), P("D"), P("E")] };
    expect(elementChoices(el).map((p) => p.id)).toEqual(["A", "B", "C"]);
    expect(ELEMENT_PREF_MAX).toBe(3);
  });
  it("a single entry is not 'choices'", () => {
    expect(elementChoices({ invId: "A", prefs: [P("A")] })).toEqual([]);
  });
  it("stale: the element was swapped to another item through the ordinary picker, so the old list no longer applies", () => {
    expect(elementChoices({ invId: "Z", prefs: [P("A"), P("B")] })).toEqual([]);
    expect(elementChoices({ invId: null, prefs: [P("A"), P("B")] })).toEqual([]);
  });
  it("junk entries are skipped", () => {
    expect(elementChoices({ invId: "A", prefs: [P("A"), {}, null, P("B")] }).map((p) => p.id)).toEqual(["A", "B"]);
  });
});

describe("withChoices", () => {
  it("stores the picks as the element's choices and gives it a stable pid", () => {
    const n = withChoices({ invId: "A", name: "na", qty: 20 }, [P("A"), P("B"), P("C")], () => "pid1");
    expect(n.prefs.map((p) => p.id)).toEqual(["A", "B", "C"]);
    expect(n.pid).toBe("pid1");
    expect(n.qty).toBe(20);
  });
  it("keeps the pid it already had (a decision made for it must keep finding it)", () => {
    const n = withChoices({ invId: "A", pid: "keep" }, [P("A"), P("B")], () => "new");
    expect(n.pid).toBe("keep");
  });
  it("fewer than two picks means no alternatives: the choices are dropped, the pid is left alone", () => {
    const had = withChoices({ invId: "A" }, [P("A"), P("B")], () => "p1");
    const n = withChoices(had, [P("A")]);
    expect("prefs" in n).toBe(false);
    expect(n.pid).toBe("p1");
  });
  it("picks whose first is not the element's own item are refused (the caller must apply the 1st pick first)", () => {
    const n = withChoices({ invId: "A" }, [P("B"), P("C")], () => "p");
    expect("prefs" in n).toBe(false);
  });
  it("caps at three and removes repeats and junk", () => {
    const n = withChoices({ invId: "A" }, [P("A"), P("A"), {}, P("B"), P("C"), P("D"), P("E")], () => "p");
    expect(n.prefs.map((p) => p.id)).toEqual(["A", "B", "C"]);
  });
  it("never changes the element it was given", () => {
    const e = { invId: "A", qty: 5 };
    const copy = JSON.parse(JSON.stringify(e));
    withChoices(e, [P("A"), P("B")], () => "p");
    expect(e).toEqual(copy);
  });
  it("withoutChoices drops only the list", () => {
    const n = withoutChoices({ invId: "A", pid: "p1", prefs: [P("A"), P("B")], qty: 3 });
    expect(n).toEqual({ invId: "A", pid: "p1", qty: 3 });
  });
});

describe("applyChoicePicks — what saving the choices picker does", () => {
  const items = [{ id: "A", name: "na", free: 0, unit: "Pieces" }, { id: "B", name: "nb", free: 40, unit: "Pieces" }, { id: "C", name: "nc", free: 30, unit: "Pieces" }];
  const base = { invId: "A", name: "na", unit: "Pieces", qty: 20 };
  it("keeping the element's own item first: it only gains the choices", () => {
    const n = applyChoicePicks(base, [P("A"), P("B"), P("C")], items, () => "pid");
    expect(n.invId).toBe("A");
    expect(n.prefs.map((p) => p.id)).toEqual(["A", "B", "C"]);
    expect(n.pid).toBe("pid");
    expect(n.qty).toBe(20);
  });
  it("another item first: the element is swapped to it (pinned, original remembered) and the choices follow", () => {
    const n = applyChoicePicks(base, [P("B"), P("C")], items, () => "pid");
    expect(n).toMatchObject({ invId: "B", name: "nb", imsId: "B", baseInvId: "A", swappedFrom: "A" });
    expect(n.prefs.map((p) => p.id)).toEqual(["B", "C"]);
  });
  it("one pick is an ordinary pick: no choices, and old ones are cleared", () => {
    const had = applyChoicePicks(base, [P("A"), P("B")], items, () => "pid");
    const n = applyChoicePicks(had, [P("A")], items);
    expect("prefs" in n).toBe(false);
    expect(n.invId).toBe("A");
    const swapped = applyChoicePicks(had, [P("C")], items);
    expect(swapped.invId).toBe("C");
    expect("prefs" in swapped).toBe(false);
  });
  it("no picks leaves the element alone", () => {
    expect(applyChoicePicks(base, [], items)).toBe(base);
  });
  it("re-saving keeps the pid so a decision made for the element still finds it", () => {
    const first = applyChoicePicks(base, [P("A"), P("B")], items, () => "pid1");
    const again = applyChoicePicks(first, [P("A"), P("C")], items, () => "other");
    expect(again.pid).toBe("pid1");
  });
});

import { partChoices, applyPartChoicePicks } from "./elementPrefs";
describe("choices for a part inside a kit", () => {
  const mk = () => "pNEW";
  it("picks become the part's choices; the 1st is its item and it gets a pid", () => {
    const part = applyPartChoicePicks({ itemId: "A", qty: 2 }, [P("B"), P("C")], mk);
    expect(part).toMatchObject({ itemId: "B", qty: 2, pid: "pNEW" });
    expect(partChoices(part).map((c) => c.id)).toEqual(["B", "C"]);
  });
  it("keeps an existing pid so a saved decision stays valid", () => {
    const part = applyPartChoicePicks({ itemId: "A", qty: 1, pid: "pOLD" }, [P("A"), P("D")], mk);
    expect(part.pid).toBe("pOLD");
  });
  it("one pick is an ordinary swap: no choices, item changed", () => {
    const part = applyPartChoicePicks({ itemId: "A", qty: 1, prefs: [P("A"), P("B")], pid: "pX" }, [P("C")], mk);
    expect(part.itemId).toBe("C");
    expect(part.prefs).toBeUndefined();
    expect(partChoices(part)).toEqual([]);
  });
  it("swapping the part's item by hand (prefs no longer led by it) drops the choices", () => {
    expect(partChoices({ itemId: "Z", prefs: [P("A"), P("B")] })).toEqual([]);
    expect(partChoices(null)).toEqual([]);
  });
  it("no picks: the part is returned as it is", () => {
    const part = { itemId: "A", qty: 1 };
    expect(applyPartChoicePicks(part, [], mk)).toBe(part);
  });
});

describe("applyChoicesToAll — Save to all for overlays / cushion covers", () => {
  const inv = [
    { id: "O1", name: "Overlay Gold", subCat: "Overlays" },
    { id: "O2", name: "Overlay Red", subCat: "Overlays" },
    { id: "O3", name: "Overlay Ivory", subCat: "Overlays" },
    { id: "C1", name: "Cushion Cover Pink", subCat: "Cushion" },
    { id: "C2", name: "Cushion Cover Blue", subCat: "Cushion" },
    { id: "CI", name: "Cushion Insert", subCat: "Cushion" },
    { id: "T1", name: "Table", subCat: "Tables" },
  ];
  const picks = [{ id: "O2", name: "Overlay Red", free: 50 }, { id: "O3", name: "Overlay Ivory", free: 40 }];
  const mk = () => "pX";
  const ze = {
    stage: [{ invId: "O1", name: "Overlay Gold", qty: 4 }, { invId: "T1", name: "Table", qty: 2 }, { invId: "C1", name: "Cushion Cover Pink", qty: 10 }],
    lounge: [{ invId: "O1", name: "Overlay Gold", qty: 8 }, { invId: "CI", name: "Cushion Insert", qty: 6 }],
    off: [{ invId: "O1", name: "Overlay Gold", qty: 1 }],
  };
  it("every overlay in the given zones gets the picks, keeps its own qty; nothing else changes", () => {
    const { next, count } = applyChoicesToAll(ze, ["stage", "lounge"], picks, inv, inv, "overlay", mk);
    expect(count).toBe(2);
    expect(next.stage[0]).toMatchObject({ invId: "O2", qty: 4, pid: "pX" });
    expect(next.stage[0].prefs.map((p) => p.id)).toEqual(["O2", "O3"]);
    expect(next.lounge[0]).toMatchObject({ invId: "O2", qty: 8 });
    expect(next.stage[1]).toBe(ze.stage[1]);
    expect(next.stage[2]).toBe(ze.stage[2]);
    expect(next.lounge[1]).toBe(ze.lounge[1]);
  });
  it("a zone not passed in (switched off) is left alone", () => {
    const { next } = applyChoicesToAll(ze, ["stage", "lounge"], picks, inv, inv, "overlay", mk);
    expect(next.off).toBe(ze.off);
  });
  it("cushion covers only cross to cushion covers — not inserts, not overlays", () => {
    const cp = [{ id: "C2", name: "Cushion Cover Blue", free: 30 }, { id: "C1", name: "Cushion Cover Pink", free: 30 }];
    const { next, count } = applyChoicesToAll(ze, ["stage", "lounge"], cp, inv, inv, "cushion cover", mk);
    expect(count).toBe(1);
    expect(next.stage[2]).toMatchObject({ invId: "C2", qty: 10 });
    expect(next.stage[0]).toBe(ze.stage[0]);
    expect(next.lounge[1]).toBe(ze.lounge[1]);
  });
  it("no picks or no kind changes nothing", () => {
    expect(applyChoicesToAll(ze, ["stage"], [], inv, inv, "overlay").count).toBe(0);
    expect(applyChoicesToAll(ze, ["stage"], picks, inv, inv, null).count).toBe(0);
  });
});

describe("applyPartChoicesToAll — Save to all for a cushion cover / overlay part inside a kit", () => {
  const inv = [
    { id: "C1", name: "Cushion Cover Pink", subCat: "Cushion" },
    { id: "C2", name: "Cushion Cover Blue", subCat: "Cushion" },
    { id: "C3", name: "Cushion Cover Navy", subCat: "Cushion" },
    { id: "CI", name: "Cushion Insert", subCat: "Cushion" },
    { id: "O1", name: "Overlay Gold", subCat: "Overlays" },
    { id: "S1", name: "Sofa", subCat: "Sofa" },
    { id: "KSOFA", name: "Sofa Kit", subCat: "Sofa", subItems: [{ itemId: "S1", qty: 1 }, { itemId: "C1", qty: 4 }, { itemId: "CI", qty: 4 }] },
    { id: "KTAB", name: "Table Kit", subCat: "Tables", subItems: [{ itemId: "O1", qty: 1 }] },
  ];
  const picks = [{ id: "C2", name: "Cushion Cover Blue", free: 50 }, { id: "C3", name: "Cushion Cover Navy", free: 40 }];
  const mk = () => "pK";
  const ze = {
    lounge: [
      { invId: "KSOFA", name: "Sofa Kit", qty: 2 },                                                                           // on the kit's own parts
      { invId: "KSOFA", name: "Sofa Kit", qty: 1, kitId: "k2", kitOverrides: [{ itemId: "C1", qty: 6 }, { itemId: "S1", qty: 1 }], kitPartRepeat: { C1: true } },
      { invId: "C1", name: "Cushion Cover Pink", qty: 10 },                                                                   // loose - not touched
      { invId: "KTAB", name: "Table Kit", qty: 3 },                                                                           // no cushion part
    ],
    off: [{ invId: "KSOFA", name: "Sofa Kit", qty: 1 }],
  };

  it("every cushion-cover part in every kit of the given zones gets the picks, keeping its own qty", () => {
    const { next, count, kits } = applyPartChoicesToAll(ze, ["lounge"], picks, inv, "cushion cover", mk);
    expect(count).toBe(2);
    expect(kits.map((x) => [x.k, x.idx])).toEqual([["lounge", 0], ["lounge", 1]]);
    expect(next.lounge[0].kitOverrides).toEqual([
      { itemId: "S1", qty: 1 },
      { itemId: "C2", qty: 4, prefs: expect.any(Array), pid: "pK" },
      { itemId: "CI", qty: 4 },
    ]);
    expect(next.lounge[0].kitOverrides[1].prefs.map((p) => p.id)).toEqual(["C2", "C3"]);
    expect(next.lounge[1].kitOverrides[0]).toMatchObject({ itemId: "C2", qty: 6 });
    expect(kits[1].parts).toBe(next.lounge[1].kitOverrides);
  });

  it("a kit changed this way holds its own parts (kitCustom) and its per-part Repeat follows the swapped part", () => {
    const { next } = applyPartChoicesToAll(ze, ["lounge"], picks, inv, "cushion cover", mk);
    expect(next.lounge[1].kitCustom).toBe(true);
    expect(next.lounge[1].kitPartRepeat).toEqual({ C2: true });
  });

  it("loose cushion covers, kits without that kind of part and zones not passed in are left alone", () => {
    const { next } = applyPartChoicesToAll(ze, ["lounge"], picks, inv, "cushion cover", mk);
    expect(next.lounge[2]).toBe(ze.lounge[2]);
    expect(next.lounge[3]).toBe(ze.lounge[3]);
    expect(next.off).toBe(ze.off);
  });

  it("overlay parts only cross to overlay parts; no picks or no kind changes nothing", () => {
    const op = [{ id: "O1", name: "Overlay Gold", free: 9 }];
    const r = applyPartChoicesToAll(ze, ["lounge"], op, inv, "overlay", mk);
    expect(r.count).toBe(1);
    expect(r.kits.map((x) => x.idx)).toEqual([3]);
    expect(applyPartChoicesToAll(ze, ["lounge"], [], inv, "cushion cover").count).toBe(0);
    expect(applyPartChoicesToAll(ze, ["lounge"], picks, inv, null).count).toBe(0);
  });
});

describe("Build wires Save to all into a kit part's choices picker", () => {
  const build = readFileSync(new URL("../../pages/studio/views/StudioBuild.jsx", import.meta.url), "utf8");
  const kit = readFileSync(new URL("../../components/shared/KitComponentsEditor.jsx", import.meta.url), "utf8");
  it("the kit part's picker has onSaveAll (not inside a kit within a kit), saving Deal Check's kit copies in one go", () => {
    expect(build).toMatch(/onSaveAll:o\?\.nested\?null:\(\(picks\)=>\{/);
    expect(build).toMatch(/applyPartChoicesToAll\(zoneElements,zoneKeys,picks,imsInventory,kind\)/);
    expect(build).toMatch(/persistDcKitEditsNow\?\.\(fi,rows\)/);
  });
  it("a kit inside a kit passes nested: true down", () => {
    expect(kit).toContain("onCheckChoices(ci, pt, save, { ...(o || {}), nested: true })");
  });
});
