import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import OpsStatusNote from "./OpsStatusNote.jsx";

const read = (p) => fs.readFileSync(path.resolve(__dirname, p), "utf8");
const app = read("../StudioApp.jsx");
const dc = read("./DealCheckOverlay.jsx");
const ims = read("../../ims/DepartmentOpsTab.jsx");

// QA RC-307 (2026-12-24): Pradeep's P&L lost every IMS and Ops actual while the data sat untouched - Deal Check fetched only when
// the client changed, so opened before the event orders had loaded it found no order and never fetched again.
describe("Deal Check fetches its actuals again when the deal's event order turns up", () => {
  it("the fetch key is the resolved event order and its Ops contracts", () => {
    expect(app).toContain("return eo ? `${eo.id}|${JSON.stringify(opsContractNosFor(eo))}` : \"\";");
    expect(app).toContain("refreshDcOpsExpenses, dcActualsKey,");
  });
  it("the overlay refetches on that key, not only on the client", () => {
    expect(dc).toContain("}, [activeClientId, dcActualsKey]);");
    expect(dc).not.toContain("refreshDcOpsExpenses(); }, [activeClientId]);");
  });
  it("an order with no Ops contract says so instead of a silent none", () => {
    expect(app).toContain('setDcOpsStatus(eo ? "nolink" : "none")');
    const html = renderToStaticMarkup(createElement(OpsStatusNote, { status: "nolink" }));
    expect(html).toContain("No Ambria Ops contract is linked to this deal");
    expect(renderToStaticMarkup(createElement(OpsStatusNote, { status: "none" }))).toBe("");
    expect(renderToStaticMarkup(createElement(OpsStatusNote, { status: "ok" }))).toBe("");
  });
});

// QA RC-306 (2026-12-24): the Manpower plan's "changed since you last looked" note kept the last department's figures and items.
describe("the Manpower plan's change note is the open department's alone", () => {
  it("is cleared when the department has no snapshot or no change", () => {
    expect(ims).toContain("if (!sel || !hasMpSnapshot) { setMpNote(null); return; }");
    expect(ims).toContain("if (!mpChanged) setMpNote(null);");
  });
});
