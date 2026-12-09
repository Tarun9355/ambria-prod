import { describe, it, expect } from "vitest";
import { renderToString } from "react-dom/server";
import { readFileSync } from "node:fs";
import VenueSearchSelect from "./VenueSearchSelect.jsx";

// Owner ask 2026-12-09: the venue list was a native dropdown of 100+ names with no search, and "Others" only existed on Function 1.
const groups = [{ label: "Other Outside Venues", items: [{ value: "Evara Farms", label: "Evara Farms" }, { value: "Taj Vivanta", label: "Taj Vivanta" }] }];
const info = readFileSync(new URL("../../pages/studio/views/StudioEventInfo.jsx", import.meta.url), "utf8");

describe("venue picker", () => {
  it("closed: a typeable combobox showing the picked venue (or the placeholder)", () => {
    const picked = renderToString(<VenueSearchSelect value="Taj Vivanta" valueLabel="Taj Vivanta" groups={groups} onPick={() => {}} onOther={() => {}} />);
    expect(picked).toContain('role="combobox"');
    expect(picked).toContain('value="Taj Vivanta"');
    expect(picked).toContain('aria-expanded="false"');
    const none = renderToString(<VenueSearchSelect value="" groups={groups} onPick={() => {}} />);
    expect(none).toContain('placeholder="Select venue"');
  });
  it("Event Info uses it for every function, with Others on all of them and a panel to save a new venue on Function 2+", () => {
    expect(info).toContain("<VenueSearchSelect");
    expect(info).not.toContain('{idx === 0 && <option value="Others">Others (type custom)</option>}');
    expect(info).toContain("idx > 0 && otherVenue?.idx === idx");
    expect(info).toContain("registerCustomVenue(typedName, Number(otherVenue.rate), Number(otherVenue.gensets))");
  });
});
