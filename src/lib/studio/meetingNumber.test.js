import { describe, it, expect } from "vitest";
import { meetingNumberFor } from "./sessionData.js";

const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();
const now = at(2026, 12, 15, 16);

describe("meetingNumberFor: one meeting per day with the client", () => {
  it("a new client is meeting #1", () => {
    expect(meetingNumberFor([], now)).toBe(1);
    expect(meetingNumberFor(undefined, now)).toBe(1);
  });
  it("Loads / refreshes on the same day do not add meetings", () => {
    const today = [{ savedAt: at(2026, 12, 15, 15) }, { savedAt: at(2026, 12, 15, 11) }, { savedAt: at(2026, 12, 15, 10) }];
    expect(meetingNumberFor(today, now)).toBe(1);
  });
  it("earlier days count once each, plus today when nothing is saved today yet", () => {
    const s = [{ savedAt: at(2026, 12, 10, 18) }, { savedAt: at(2026, 12, 10, 11) }, { savedAt: at(2026, 12, 3) }];
    expect(meetingNumberFor(s, now)).toBe(3);
  });
  it("does not tick when today's first save lands", () => {
    const before = [{ savedAt: at(2026, 12, 10) }];
    const after = [{ savedAt: at(2026, 12, 15, 15) }, ...before];
    expect(meetingNumberFor(before, now)).toBe(2);
    expect(meetingNumberFor(after, now)).toBe(2);
  });
  it("a session with no savedAt is its own meeting", () => {
    expect(meetingNumberFor([{ id: "old" }, { savedAt: at(2026, 12, 15) }], now)).toBe(2);
  });
});
