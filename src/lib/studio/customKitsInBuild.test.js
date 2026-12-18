import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { customKitsInBuild, elementWithParts, currentKitId, syncElementKit } from "./kitVariants.js";

// Owner ask 2026-12-09: a kit customised once is offered in Exchange Kit to every card of the same function with the same
// kit (the same item, or another kit of its sub-category), so it is not built again zone by zone.
const wooden = { id: "W", name: "Wooden Console", subCat: "Console Table", subItems: [{ itemId: "A", qty: 2 }, { itemId: "B", qty: 6 }], altKits: [{ id: "k2", name: "Kit 2", subItems: [{ itemId: "C", qty: 5 }] }] };
const cabinet = { id: "CAB", name: "Cabinet Console", subCat: "Console Table", subItems: [{ itemId: "D", qty: 1 }] };
const vase = { id: "V", name: "Vase", subCat: "Decor", subItems: [{ itemId: "E", qty: 1 }] };
const inv = [wooden, cabinet, vase];
const custom = [{ itemId: "A", qty: 3 }, { itemId: "D", qty: 1 }];

describe("customKitsInBuild", () => {
  const zones = {
    stage: [{ invId: "W", name: "Wooden Console", kitOverrides: custom, kitCustom: true }, { invId: "V", kitOverrides: [{ itemId: "Z", qty: 9 }] }],
    lounge: [{ invId: "CAB", name: "Cabinet Console", kitOverrides: custom }],
    entry: [{ invId: "W", kitOverrides: [{ itemId: "C", qty: 5 }] }], // exactly Kit 2 - a master kit, not custom
    off: [{ invId: "W", kitOverrides: [{ itemId: "Q", qty: 1 }] }],
  };
  it("same parts used in two zones are one custom kit, used in both; a master kit, another sub-category and an off zone are not", () => {
    const got = customKitsInBuild(zones, wooden, inv, { stage: true, lounge: true, entry: true, off: false });
    expect(got).toHaveLength(1);
    expect(got[0].parts).toEqual(custom);
    expect(got[0].uses.map((u) => u.k)).toEqual(["stage", "lounge"]);
  });
  it("nothing customised: none", () => {
    expect(customKitsInBuild({ stage: [{ invId: "W" }] }, wooden, inv, {})).toEqual([]);
  });
});

describe("elementWithParts", () => {
  it("loads a copy of the parts, hand-edited, no master kit named - IMS never overwrites it", () => {
    const el = elementWithParts({ invId: "W", qty: 4, kitId: "k2", kitLive: true, kitFrom: "CAB", kitOverrides: [{ itemId: "C", qty: 5 }] }, custom);
    expect(el).toEqual({ invId: "W", qty: 4, kitOverrides: custom, kitCustom: true });
    expect(currentKitId(el, wooden)).toBe(null);
    expect(syncElementKit(el, wooden, () => null)).toBe(null);
  });
});

describe("Build's Exchange Kit", () => {
  const src = readFileSync(new URL("../../pages/studio/views/StudioBuild.jsx", import.meta.url), "utf8");
  it("has ✎ Customise on top and a 'Customised in this function' section", () => {
    expect(src).toContain(">✎ Customise</button>");
    expect(src).toContain("✎ Customised in this function");
    expect(src).toContain("const customs=customKitsInBuild(zoneElements,item,imsInventory,enabledEls);");
  });
  it("✎ Customise opens the kit's parts editor inside the modal, editing this card at once (owner report 2026-12-09)", () => {
    expect(src).toContain("const customise=()=>setKitPicker(p=>p?{...p,edit:true}:p);");
    expect(src).toMatch(/\{editing\?\(\s*<div[^>]*>\s*<KitComponentsEditor\s+item=\{item\}\s+overrides=\{el\.kitOverrides\}\s+onChange=\{setParts\}/);
    expect(src).toContain("elems[idx]=markKitCustom(withKitPartRepeatRemapped({...elems[idx],kitOverrides:next},elems[idx].kitOverrides??item.subItems,next??item.subItems));");
    expect(src).toContain(">← Kits</button>");
  });
  it("a customised / loaded kit reaches Deal Check's own copy (dcKitEdits) and is saved at once - what goes to IMS Planning", () => {
    const setParts = src.slice(src.indexOf("const setParts=(next)=>{"), src.indexOf("const zoneNameOf="));
    expect(setParts).toContain("setDcKitEdits(prev=>");
    expect(setParts).toContain("persistDcKitEditsNow?.(fi,ck,");
    const useCustom = src.slice(src.indexOf("const useCustom=(c)=>{"), src.indexOf("const editing=!!kitPicker.edit;"));
    expect(useCustom).toContain("setDcKitEdits(prev=>");
    expect(useCustom).toContain("persistDcKitEditsNow?.(fi,ck,ov);");
  });
});
