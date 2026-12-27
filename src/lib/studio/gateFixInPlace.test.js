import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner ask 2026-12-03: "summary mai jo fix ka aata hai usko click krke wahi fix krne ke liye modal kholdo, aur agar kisi mai quantity
// change kri ho toh vo bhi summary page mai hi ho jaye modal ke through" - every stock gate fixes in place.
const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
const modals = readFileSync(new URL("../../pages/studio/StudioModals.jsx", import.meta.url), "utf8");

describe("a gate's fix runs on its own function, then the gate re-checks", () => {
  it("runs at once on the active function, else after switching to it", () => {
    expect(app).toMatch(/if \(fnIdx == null \|\| fnIdx === activeFnIdx\) \{ if \(swap\) openOosPicker\(swap\); else run\(\); setGateRecheck\(kind\); \}\s*else \{ setGateFixPending\(\{ fnIdx, kind, run, swap \}\); switchActiveFn\(fnIdx\); \}/);
    expect(app).toContain("if (p.swap) openOosPicker(p.swap); else p.run();");
  });
  it("a Swap on another function opens the picker AFTER the switch, with that render's picker (its date and venue), not a stored closure", () => {
    expect(app).toContain('const swapFromLedgerGate = useCallback((f) => { setLedgerStockGateModal(null); runGateFix(f.fnIdx, "ledger", null, f); }, [runGateFix]);');
    expect(app).toMatch(/\}, \[activeFnIdx, gateFixPending, openOosPicker\]\);/);
  });
  it("a booked deal's Apply changes re-check counts only the shortages this edit raised", () => {
    expect(app).toContain("shortagesRaisedHere(fresh, client, collectAllFunctionData(), imsInventory, openedUnitsRef.current[cid])");
  });
  it("FOC elements are not listed in the ledger gate (the ledger never counts them)", () => {
    expect(app).toContain('.filter(({ el }) => el && !el.foc && String(el.invId || "") === String(s.itemId)');
  });
  it("re-checks once the picker is shut: the gate comes back with what is still short, or a toast", () => {
    expect(app).toContain("if (!gateRecheck || availModal || gateFixPending) return;");
    expect(app).toContain('const fresh = kind === "oos" ? scanOutOfStockElements() : kind === "ledger" ? scanLedgerShortfalls() : scanTrussStockShortage();');
  });
});

describe("qty set from the gate", () => {
  it("writes only that element (same invId still there), keeps Scale By's baseQty in step and respects a paint split", () => {
    const body = app.slice(app.indexOf("const setGateItemQty = useCallback("), app.indexOf("const swapFromLedgerGate"));
    expect(body).toContain("if (!el || el.invId !== f.invId) return p;");
    expect(body).toContain("(Number(el.baseQty) || 0) * n / cur");
    expect(body).toContain("Can't go below ${painted} - a paint split is set."); // plain wording, owner 2026-12-27
  });
  it("the out-of-stock gate has a Qty box beside Fix on an item row (a kit part's qty stays on its card)", () => {
    expect(modals).toContain('{!f.partId && setGateItemQty && <GateQtyFix');
    expect(modals).toContain('onSet={(n) => setGateItemQty(f, "oos", n)}');
  });
  it("the stock-committed gate lists where this deal uses the item, each with Qty and Swap", () => {
    expect(app).toContain("detail: `${s.short}× ${s.name} short of what this date really needs`, els: elsOf(s) }));");
    expect(modals).toContain('onSet={(n) => setGateItemQty(e, "ledger", n)}');
    expect(modals).toContain("onClick={() => swapFromLedgerGate(e)}");
  });
});

describe("truss gate: Build's 'Fits in stock' options, applied from the gate", () => {
  it("each short truss shows its options; a tap changes that truss's size or material", () => {
    expect(modals).toContain("onClick={() => applyTrussAltFromGate(k, a)}");
    expect(app).toMatch(/if \(alt\.type !== "dim"\) return \{ \.\.\.r, trussMaterial: alt\.mat \};/);
    expect(app).toContain('return { ...r, dims, trT: n >= 3 ? "box" : n === 2 ? "singleU" : r.trT };');
  });
});
