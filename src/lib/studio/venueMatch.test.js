import { describe, it, expect } from "vitest";
import { matchVenueName, venueNorm } from "./venueMatch";

// A slice of the live venue list (2026-12-17), junk and near-duplicates included on purpose.
const VENUES = ["Emerald Green", "Alstonia", "Aura", "Valencia", "Poolside", "Pushpanjali", "Kaara Farm", "Evara Farms", "Grand",
  "The grand", "Tivoli Grand", "Roseate Aerocity", "Country Inn", "Best Western Resort", "Aura Retreat Chattarpur", "chattarpur",
  "dlf", "Taj Vivanta", "Taj Hotels", "Restro Lawn", "Restro Banquet"];

describe("venueNorm", () => {
  it("ignores case, punctuation, extra spaces and a plural s", () => {
    expect(venueNorm("  Evara   Farms. ")).toBe("evara farm");
    expect(venueNorm("H14 pushpanjali Farm.")).toBe("h14 pushpanjali farm");
    expect(venueNorm("Rose & Co")).toBe("rose and co");
  });
});

describe("matchVenueName (retest EI-21)", () => {
  it("picks the Studio venue an LMS name holds", () => {
    expect(matchVenueName("Aura Lawn", VENUES)).toBe("Aura");
    expect(matchVenueName("Ambria Exotica Aura", VENUES)).toBe("Aura");
    expect(matchVenueName("AMBRIA EXOTICA VALENCIA", VENUES)).toBe("Valencia");
  });
  it("matches the same name written differently", () => {
    expect(matchVenueName("Evara farm ", VENUES)).toBe("Evara Farms");
    expect(matchVenueName("country inn  ", VENUES)).toBe("Country Inn");
    expect(matchVenueName("The Grand", VENUES)).toBe("The grand");
  });
  it("takes a short LMS name that starts exactly one venue", () => {
    expect(matchVenueName("kaara", VENUES)).toBe("Kaara Farm");
    expect(matchVenueName("Roseate", VENUES)).toBe("Roseate Aerocity");
    expect(matchVenueName("Best Western", VENUES)).toBe("Best Western Resort");
  });
  it("prefers the longest name it holds", () => {
    expect(matchVenueName("Aura Retreat Chattarpur", VENUES)).toBe("Aura Retreat Chattarpur");
    expect(matchVenueName("radission country inn", VENUES)).toBe("Country Inn");
  });
  it("leaves it unpicked when only a common word or a short name fits", () => {
    expect(matchVenueName("Hotel Grand Mercure", VENUES)).toBe(null);
    expect(matchVenueName("DLF Farms Gurgaon", VENUES)).toBe(null);
    expect(matchVenueName("Tivoli bijwasan", VENUES)).toBe(null);
    expect(matchVenueName("Taj", VENUES)).toBe(null); // starts two venues
    expect(matchVenueName("Restro", VENUES)).toBe(null); // starts two venues
    expect(matchVenueName("", VENUES)).toBe(null);
  });
  it("calls a tie between two different names of the same length a tie", () => {
    expect(matchVenueName("Aura Valencia joint", ["Aura Hall", "Valencia", "Alpha"])).toBe("Valencia");
    expect(matchVenueName("Alpha Gamma", ["Alpha", "Gamma"])).toBe(null);
  });
});
