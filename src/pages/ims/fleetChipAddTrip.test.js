import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner ask 2026-12-03: a fleet chip greyed out as "on this event" should start that truck's next trip when tapped.
describe("New truck → Pick from fleet: a vehicle already on the event adds a trip", () => {
  const s = readFileSync(new URL("./DepartmentOpsTab.jsx", import.meta.url), "utf8");
  it("only a vehicle picked in another new-truck form stays disabled", () => {
    expect(s).toContain("const blocked = used && inOtherDraft.has(vKey);");
    expect(s).toContain("disabled={blocked}");
    expect(s).not.toContain("disabled={used}");
  });
  it("a truck already on the event: tap → confirm → addTrip on that truck", () => {
    expect(s).toContain("onClick={() => (nextTrip ? tripOnTruck(f) :");
    expect(s).toContain(".then(ok => { if (!ok) return; dropDraft(dk); addTrip(t.id); setOpenTruck(t.id); });");
    expect(s).toContain('{nextTrip ? "+ Add trip" :');
  });
});
