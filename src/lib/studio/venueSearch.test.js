import { describe, it, expect } from "vitest";
import { searchVenues, sameVenueName } from "./venueSearch";

const opts = [
  { value: "Aura Retreat Chattarpur", label: "Aura Retreat Chattarpur", group: "Other Outside Venues" },
  { value: "Evara Farms", label: "Evara Farms", group: "Other Outside Venues" },
  { value: "Tivoli Omnia", label: "Tivoli Omnia", group: "Other Outside Venues" },
  { value: "Taj Vivanta", label: "Taj Vivanta", group: "Empanelled Outside Venues" },
  { value: "Pushpanjali.", label: "Pushpanjali.", group: "Other Outside Venues" },
  { value: "Restro Lawn", label: "Restro Lawn", group: "Ambria Mehrauli" },
  { value: "Grand", label: "Grand", group: "Ambria Mehrauli" },
  { value: "The grand", label: "The grand", group: "Other Outside Venues" },
];
const names = (q) => searchVenues(q, opts).map((o) => o.value);

describe("searchVenues", () => {
  it("nothing typed: the whole list in its own order", () => {
    expect(names("")).toEqual(opts.map((o) => o.value));
    expect(names("   ")).toEqual(opts.map((o) => o.value));
  });
  it("any part of a name, any case", () => {
    expect(names("OMNIA")).toEqual(["Tivoli Omnia"]);
    expect(names("viva")).toEqual(["Taj Vivanta"]);
  });
  it("every typed word must match, in any order", () => {
    expect(names("vivanta taj")).toEqual(["Taj Vivanta"]);
    expect(names("taj zzz")).toEqual([]);
  });
  it("punctuation and accents are ignored", () => {
    expect(names("pushpanjali")).toEqual(["Pushpanjali."]);
    expect(names("Pushpānjali")).toEqual(["Pushpanjali."]);
  });
  it("one wrong, missing or extra letter still finds it (4+ letters)", () => {
    expect(names("eavra")).toEqual(["Evara Farms"]);
    expect(names("tivli")).toEqual(["Tivoli Omnia"]);
    expect(names("vivantaa")).toEqual(["Taj Vivanta"]);
    expect(names("xyz")).toEqual([]);
    expect(names("aur")).toEqual(["Aura Retreat Chattarpur"]); // 3 letters: prefix only, no typo guessing
  });
  it("a whole word beats a word start, which beats a part inside a word", () => {
    expect(names("grand")).toEqual(["Grand", "The grand"]); // both whole words, "Grand" starts with it
    expect(searchVenues("rand", opts).map((o) => o.value)).toEqual(["Grand", "The grand"]);
  });
  it("the group counts, a little less than the name", () => {
    expect(names("mehrauli")).toEqual(["Restro Lawn", "Grand"]);
    expect(names("empanelled")).toEqual(["Taj Vivanta"]);
  });
});

describe("sameVenueName", () => {
  it("finds the venue a typed name already is", () => {
    expect(sameVenueName("  taj   vivanta ", opts)?.value).toBe("Taj Vivanta");
    expect(sameVenueName("Pushpanjali", opts)?.value).toBe("Pushpanjali.");
    expect(sameVenueName("Taj Vivanta Delhi", opts)).toBeNull();
    expect(sameVenueName("", opts)).toBeNull();
  });
});
