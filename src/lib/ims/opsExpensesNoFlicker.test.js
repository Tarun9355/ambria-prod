import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fetchOpsExpensesFor, opsExpensesKey, peekOpsExpenses } from "./opsExpenses.js";

// Owner report 2026-12-16 (Khyati Hans): "price na fluctuate hoke dikha ra hai pehle 200 fir ekdum se 1400". Switching Dept Ops from
// Transport to Lighting kept showing Transport's Ops ₹200 until Lighting's ₹1,400 came back. Each answer now belongs to the deal +
// department it was fetched for; a department seen before shows its last answer at once, one never seen shows "Checking Ops…".

afterEach(() => vi.unstubAllGlobals());
const stubFetch = (byDept) => vi.stubGlobal("fetch", vi.fn(async (url) => {
  const d = new URL(url).searchParams.get("department");
  return { ok: true, json: async () => byDept[d] || [] };
}));

describe("Ops expenses per department, remembered", () => {
  const t = [{ no: "00512", lmsDept: "Decor" }];

  it("the key tells departments and contracts apart", () => {
    expect(opsExpensesKey(t, "Transport")).not.toBe(opsExpensesKey(t, "Lighting"));
    expect(opsExpensesKey(t, "Lighting")).not.toBe(opsExpensesKey([{ no: "00513", lmsDept: "Decor" }], "Lighting"));
    expect(opsExpensesKey(t, "Lighting")).not.toBe(opsExpensesKey([{ no: "00512", lmsDept: "Venue" }], "Lighting"));
    expect(opsExpensesKey(t, "Lighting")).toBe(opsExpensesKey({ no: "00512", lmsDept: "Decor" }, "Lighting"));
  });

  it("after a fetch, peek gives that department's own rows - never another department's", async () => {
    stubFetch({ Transport: [{ allocationId: 1, department: "Transport", amount: 200 }], Lighting: [{ allocationId: 2, department: "Lighting", amount: 1400 }] });
    expect(peekOpsExpenses(t, "Lighting")).toBeNull();
    await fetchOpsExpensesFor(t, "Transport");
    expect(peekOpsExpenses(t, "Transport").map((r) => r.amount)).toEqual([200]);
    expect(peekOpsExpenses(t, "Lighting")).toBeNull(); // not fetched yet: nothing, not Transport's ₹200
    await fetchOpsExpensesFor(t, "Lighting");
    expect(peekOpsExpenses(t, "Lighting").map((r) => r.amount)).toEqual([1400]);
    expect(peekOpsExpenses(t, "Transport").map((r) => r.amount)).toEqual([200]);
  });

  it("an empty or failed answer is not remembered", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, json: async () => [] })));
    expect(await fetchOpsExpensesFor(t, "Structure")).toEqual([]);
    expect(peekOpsExpenses(t, "Structure")).toBeNull();
  });
});

describe("Dept Ops shows only the open department's Ops rows (shipped code)", () => {
  const src = readFileSync(resolve(__dirname, "../../pages/ims/DepartmentOpsTab.jsx"), "utf8").replace(/\r\n/g, "\n");

  it("the rows on screen are the answer for the open deal + department, else its remembered answer, else none", () => {
    // Homed rows since 2026-12-18 (conveyance → Transport, mandi → Floral) - same rule: open answer, else remembered, else none.
    expect(src).toContain("const opsPeek = opsState.key === opsKey ? null : peekOpsExpensesHomed(opsTargets, dept, DEPTS);");
    expect(src).toContain("const opsExpenses = opsState.key === opsKey ? opsState.rows : (opsPeek || NO_OPS_ROWS);");
    expect(src).toContain("setOpsState({ key, rows })");
    expect(src).not.toMatch(/setOpsExpenses\(/);
  });

  it("while the open department's rows are on their way: Actual cost, Net and the Actuals tile say Checking Ops, not a figure", () => {
    expect(src).toContain('{opsLoading ? "Checking Ops…" : hasActuals ? "Actually spent" : "Not logged yet"}');
    expect(src).toContain('{opsLoading ? "—" : fmt(netAmount)}');
    expect(src).toContain('sub: opsLoading ? "checking Ops…"');
    expect(src).toContain("value: hasActuals && !opsLoading ? fmt(actualCost) : null");
  });
});
