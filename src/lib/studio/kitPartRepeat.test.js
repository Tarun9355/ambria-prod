import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { guestRepeatLineCost, kitPartRepeatSplit, kitPartIsRepeat, remapKitPartRepeat, withKitPartRepeatRemapped } from "./repeatPricing.js";
import { syncElementKit } from "./kitVariants.js";
import { elementAfterPick } from "./elementPick.js";
import { priceForInvItem } from "../ims/helpers.js";
import { repeatOffEl, zoneHasRepeat } from "./repeatOff.js";
import { atVenueOfEvent } from "../ims/atVenue.js";

// Owner ask 2026-12-18: a kit's parts each take their own ♻ Repeat / ✨ Fresh in Build (el.kitPartRepeat { itemId: bool }).
// Kit K = base 0 + 2× backdrop B (₹100) + 1× stand S (₹50) + 1× lamp L (₹30, "No repeat discount" in IMS) → ₹280 a kit.
const inv = [
  { id: "K", name: "Kit", kitBase: 0, subItems: [{ itemId: "B", qty: 2 }, { itemId: "S", qty: 1 }, { itemId: "L", qty: 1 }] },
  { id: "B", name: "Backdrop", price: 100 },
  { id: "S", name: "Stand", price: 50 },
  { id: "L", name: "Lamp", price: 30, noRepeatDiscount: true },
];
const kit = inv[0];
const pf = (it, ov) => priceForInvItem(it, {}, inv, ov);
const kitRate = pf(kit);
const line = (isRepeat, partRepeat, extra = {}) => {
  const parts = kitPartRepeatSplit(kit, pf, inv, undefined, partRepeat, isRepeat);
  return guestRepeatLineCost({ qty: 1, unitRate: kitRate, flaggedUnitRate: 30, isRepeat, pct: 25,
    partRepeatRate: parts.repeatRate, partRepeatFlagged: parts.repeatFlagged, partFreshRate: parts.freshRate, ...extra });
};

describe("kit part Repeat / Fresh - guest price", () => {
  it("the kit's own price is the sum of its parts", () => { expect(kitRate).toBe(280); });
  it("no part set on its own: the kit's Repeat as before (lamp never discounted)", () => {
    expect(line(true, undefined)).toBe(Math.round(250 * 0.75 + 30)); // 218
    expect(line(false, undefined)).toBe(280);
    expect(line(true, {})).toBe(218);
  });
  it("a Repeat kit with the stand set Fresh: the stand bills full", () => {
    expect(line(true, { S: false })).toBe(Math.round(200 * 0.75 + 50 + 30)); // 230
  });
  it("a Fresh kit with the backdrop set Repeat: only the backdrop takes 25%", () => {
    expect(line(false, { B: true })).toBe(Math.round(200 * 0.75) + 80); // 230
  });
  it("a part set the same way as its kit changes nothing", () => {
    expect(line(true, { B: true })).toBe(218);
    expect(line(false, { S: false })).toBe(280);
  });
  it("the lamp ('No repeat discount') set Repeat in a Fresh kit stays full", () => {
    expect(line(false, { L: true })).toBe(280);
  });
  it("discount checkbox off: a part set Repeat is not discounted, like any Repeat element", () => {
    expect(line(false, { B: true }, { hidden: true })).toBe(280);
  });
  it("standing stock on a Fresh kit still applies to the rest", () => {
    // 2 kits, 1 standing: rest (₹80 non-lamp rest is ₹50 stand + ₹30 lamp) → 1 standing unit discounted on its ₹50; backdrop Repeat on both
    const parts = kitPartRepeatSplit(kit, pf, inv, undefined, { B: true }, false);
    const got = guestRepeatLineCost({ qty: 2, unitRate: kitRate, flaggedUnitRate: 30, isRepeat: false, standingUnits: 1, pct: 25,
      partRepeatRate: parts.repeatRate, partRepeatFlagged: parts.repeatFlagged, partFreshRate: parts.freshRate });
    expect(got).toBe(Math.round(1 * (50 * 0.75 + 30) + 1 * 80) + Math.round(2 * 150));
  });
  it("an edited part list (kitOverrides) is what the parts are read from", () => {
    const ov = [{ itemId: "B", qty: 1 }, { itemId: "S", qty: 2 }];
    expect(kitPartRepeatSplit(kit, pf, inv, ov, { S: false }, true)).toEqual({ repeatRate: 0, repeatFlagged: 0, freshRate: 100 });
    expect(kitPartRepeatSplit(kit, pf, inv, ov, { B: true }, false)).toEqual({ repeatRate: 100, repeatFlagged: 0, freshRate: 0 });
  });
  it("kitPartIsRepeat: the part's own entry, else the kit's", () => {
    expect(kitPartIsRepeat({ S: false }, "S", true)).toBe(false);
    expect(kitPartIsRepeat({ S: false }, "B", true)).toBe(true);
    expect(kitPartIsRepeat(undefined, "B", false)).toBe(false);
  });
});

describe("kit part Repeat - Repeat with nothing set up before it", () => {
  it("repeatOffEl removes a part's Repeat (so it follows the kit again later) and keeps its Fresh", () => {
    expect(repeatOffEl({ invId: "K", kitPartRepeat: { B: true, S: false } })).toEqual({ invId: "K", kitPartRepeat: { S: false } });
    expect(repeatOffEl({ invId: "K", kitPartRepeat: { B: true } })).toEqual({ invId: "K" });
    const el = { invId: "K", kitPartRepeat: { S: false } };
    expect(repeatOffEl(el)).toBe(el);
  });
  it("zoneHasRepeat sees a part set Repeat", () => {
    expect(zoneHasRepeat({}, [{ invId: "K", kitPartRepeat: { B: true } }])).toBe(true);
    expect(zoneHasRepeat({}, [{ invId: "K", kitPartRepeat: { B: false } }])).toBe(false);
  });
});

describe("kit part Repeat - IMS loading", () => {
  it("a Repeat kit with one part set Fresh loads that part only", () => {
    const sel = { venue: "X", functionsDetail: [{ elements: { z: [{ invId: "K", repeatOverride: true, kitPartRepeat: { S: false } }] } }] };
    const at = atVenueOfEvent(sel, {}, inv);
    expect(at({ id: "B", invId: "B", qty: 2 })).toMatchObject({ repeat: true, load: 0 });
    expect(at({ id: "S", invId: "S", qty: 1 })).toMatchObject({ repeat: false, load: 1 });
  });
  it("a Fresh kit with one part set Repeat keeps that part at the venue", () => {
    const sel = { venue: "X", functionsDetail: [{ elements: { z: [{ invId: "K", kitPartRepeat: { B: true } }] } }] };
    const at = atVenueOfEvent(sel, {}, inv);
    expect(at({ id: "B", invId: "B", qty: 2 })).toMatchObject({ repeat: true, load: 0 });
    expect(at({ id: "S", invId: "S", qty: 1 })).toMatchObject({ repeat: false, load: 1 });
    expect(at.markedRepeat({ invId: "B" })).toBe(true);
  });
});

describe("kit part Repeat - a part swapped keeps its setting", () => {
  const P = [{ itemId: "B", qty: 2 }, { itemId: "S", qty: 1 }, { itemId: "L", qty: 1 }];
  it("a part swapped for another hands its setting over", () => {
    expect(remapKitPartRepeat({ S: false }, P, [{ itemId: "B", qty: 2 }, { itemId: "S2", qty: 1 }, { itemId: "L", qty: 1 }])).toEqual({ S2: false });
  });
  it("a part split into several: each new part takes it", () => {
    expect(remapKitPartRepeat({ S: false }, P, [{ itemId: "B", qty: 2 }, { itemId: "X", qty: 1 }, { itemId: "Y", qty: 1 }, { itemId: "L", qty: 1 }])).toEqual({ X: false, Y: false });
  });
  it("a qty change keeps it; a removed part drops it", () => {
    expect(remapKitPartRepeat({ S: false, B: true }, P, [{ itemId: "B", qty: 5 }, { itemId: "S", qty: 1 }, { itemId: "L", qty: 1 }])).toEqual({ S: false, B: true });
    expect(remapKitPartRepeat({ S: false }, P, [{ itemId: "B", qty: 2 }, { itemId: "L", qty: 1 }])).toBeUndefined();
  });
  it("a part with no setting swapped: nothing invented", () => {
    expect(remapKitPartRepeat({ B: true }, P, [{ itemId: "B", qty: 2 }, { itemId: "S2", qty: 1 }, { itemId: "L", qty: 1 }])).toEqual({ B: true });
  });
  it("withKitPartRepeatRemapped drops the field when nothing is left, leaves elements without it alone", () => {
    expect(withKitPartRepeatRemapped({ invId: "K", kitPartRepeat: { S: false } }, P, [{ itemId: "B", qty: 1 }])).toEqual({ invId: "K" });
    const el = { invId: "K" };
    expect(withKitPartRepeatRemapped(el, P, [])).toBe(el);
  });
  it("the IMS kit coming round with a swapped part carries the setting", () => {
    const item = { id: "K", subItems: P, altKits: [{ id: "k2", name: "Kit 2", subItems: [{ itemId: "B", qty: 2 }, { itemId: "S2", qty: 1 }] }] };
    const el = { invId: "K", kitId: "k2", kitLive: true, kitOverrides: [{ itemId: "B", qty: 2 }, { itemId: "S", qty: 1 }], kitPartRepeat: { S: false } };
    const r = syncElementKit(el, item);
    expect(r?.el?.kitPartRepeat).toEqual({ S2: false });
  });
  it("picking a different item drops the old kit's part settings", () => {
    const out = elementAfterPick({ invId: "K", name: "Kit", kitPartRepeat: { S: false } }, "Z", { name: "Other" }, []);
    expect(out.kitPartRepeat).toBeUndefined();
  });
});

describe("kit part Repeat - wiring", () => {
  const build = readFileSync(new URL("../../pages/studio/views/StudioBuild.jsx", import.meta.url), "utf8");
  const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
  const ed = readFileSync(new URL("../../components/shared/KitComponentsEditor.jsx", import.meta.url), "utf8");
  it("Build hands the kit editor the part flags and refuses a Repeat with nothing set up before it", () => {
    expect(build).toMatch(/partRepeat=\{el\.kitPartRepeat\}/);
    expect(build).toMatch(/onTogglePartRepeat=\{\(itemId\)=>\{[^\n]*repeatBlocked\(\)/);
  });
  it("the editor shows a chip only when Build asks for it", () => {
    expect(ed).toMatch(/cItem && onTogglePartRepeat &&/);
  });
  it("both guest price paths pass el.kitPartRepeat", () => {
    expect((app.match(/el\.kitOverrides, el\.kitPartRepeat\)/g) || []).length).toBe(2);
  });
  it("a photo's recipe never carries a deal's part flags", () => {
    expect((app.match(/kitPartRepeat: _kpr/g) || []).length).toBe(2);
    expect((build.match(/kitPartRepeat: ?_kpr/g) || []).length).toBe(2);
  });
});
