import { describe, it, expect } from "vitest";
import { fnsLabelForDate } from "./fnsOnDate.js";

describe("calendar chip: every shift of the client on that date (no function names)", () => {
  const eo = { shift: "Night", functionsDetail: [
    { type: "Cocktail", shift: "Night", date: "2026-12-05" },
    { type: "Engagement", shift: "Lunch", date: "2026-12-05" },
    { type: "Sangeet", shift: "night", date: "2026-12-05" },
    { type: "Reception", shift: "Night", date: "2026-12-06" },
  ] };
  it("that day's shifts, each once, joined with /", () => {
    expect(fnsLabelForDate(eo, "2026-12-05")).toBe("Night / Lunch");
    expect(fnsLabelForDate(eo, "2026-12-06")).toBe("Night");
  });
  it("no function on the date -> the first's shift; none -> the event shift", () => {
    expect(fnsLabelForDate(eo, "2027-01-01")).toBe("Night");
    expect(fnsLabelForDate({ shift: "Morning" }, "2026-12-05")).toBe("Morning");
    expect(fnsLabelForDate({ shift: "Morning", functionsDetail: [{ type: "Haldi", date: "2026-12-05" }] }, "2026-12-05")).toBe("Morning");
  });
});
