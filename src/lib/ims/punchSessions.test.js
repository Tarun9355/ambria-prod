import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { pairPunches, sessionMinutes, fmtMinutes } from "./punchSessions.js";

// Owner ask 2026-12-04: "isme in out ek hi sath dikhao double entry mt kro" - the attendance log showed raja In 09:37 and raja Out 09:38
// as two lines.
const P = (id, user_id, type, hhmm, extra = {}) => ({ id, user_id, user_name: user_id, type, at: `2026-12-04T${hhmm}:00+05:30`, ...extra });

describe("pairPunches", () => {
  it("an In and the next Out of the same person are one row", () => {
    const s = pairPunches([P(2, "raja", "out", "09:38"), P(1, "raja", "in", "09:37")]);
    expect(s).toHaveLength(1);
    expect([s[0].in.id, s[0].out.id]).toEqual([1, 2]);
    expect(sessionMinutes(s[0])).toBe(1);
  });
  it("still in / an Out with no In / two Ins in a row / two people kept apart; newest first", () => {
    const s = pairPunches([
      P(1, "umakant", "in", "00:14"),
      P(2, "raja", "out", "08:00"), // its In was the day before
      P(3, "raja", "in", "09:00"), P(4, "raja", "in", "10:00"), P(5, "raja", "out", "18:30"),
    ]);
    expect(s.map((x) => [x.in?.id ?? null, x.out?.id ?? null])).toEqual([[4, 5], [3, null], [null, 2], [1, null]]);
    expect(sessionMinutes(s[0])).toBe(510);
    expect(sessionMinutes(s[1])).toBeNull();
  });
  it("time worked reads 8h 30m / 12m", () => {
    expect(fmtMinutes(510)).toBe("8h 30m");
    expect(fmtMinutes(65)).toBe("1h 05m");
    expect(fmtMinutes(12)).toBe("12m");
  });
  it("the daily log renders one row per pair, each punch with its own edit / delete", () => {
    const s = readFileSync(new URL("../../pages/ims/AttendanceAdminLog.jsx", import.meta.url), "utf8");
    expect(s).toContain("const sessions = pairPunches(deptFiltered);");
    expect(s).toContain('{x.in && punchActions(x.in, "in")}');
    expect(s).toContain('{x.out && punchActions(x.out, "out")}');
    expect(s).toContain("{fmtMinutes(mins)} worked");
  });
});
