import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { receiptFilesOf } from "./receipts.js";
import { plCostHow } from "../studio/plCostHow.js";

const IMG = "https://x.supabase.co/storage/v1/object/sign/receipts/a.jpg?token=t1";
const VOICE = "https://x.supabase.co/storage/v1/object/sign/receipts/a.webm?token=t2";
const PDF = "https://x.supabase.co/storage/v1/object/sign/receipts/a.pdf?token=t3";

describe("receiptFilesOf", () => {
  it("keeps https files with their kind", () => {
    expect(receiptFilesOf({ receiptFiles: [{ url: IMG, kind: "image" }, { url: VOICE, kind: "voice" }, { url: PDF, kind: "pdf" }] }))
      .toEqual([{ url: IMG, kind: "image" }, { url: VOICE, kind: "voice" }, { url: PDF, kind: "pdf" }]);
  });
  it("nothing when the row has no files (or the field isn't there)", () => {
    expect(receiptFilesOf({ receiptFiles: [] })).toEqual([]);
    expect(receiptFilesOf({ receiptPath: "receipts/a.jpg" })).toEqual([]);
    expect(receiptFilesOf(null)).toEqual([]);
  });
  it("drops non-https links, blanks and repeats; an unknown kind is a plain file", () => {
    expect(receiptFilesOf({ receiptFiles: [{ url: "javascript:alert(1)", kind: "image" }, { url: "http://x/a.jpg", kind: "image" }, { url: "", kind: "image" }, { url: IMG, kind: "image" }, { url: IMG, kind: "image" }, { url: PDF, kind: "doc" }] }))
      .toEqual([{ url: IMG, kind: "image" }, { url: PDF, kind: "file" }]);
  });
});

describe("Deal Check P&L how: each Ops bill row carries its receipt", () => {
  const f = [{ url: IMG, kind: "image" }];
  const ctx = { depts: ["Transport", "Furniture"], fmt: String, plActual: { Furniture: { expenses: [{ label: "Food", category: "ADD-Food", amount: 300, expenseId: 2, allocationId: 20, receiptFiles: f }, { label: "Tea", amount: 50 }] } },
    opsRows: [
      { category: "Conveyance & Cartage", amount: 4000, department: "Transport", expenseId: 1, receiptFiles: [{ url: IMG, kind: "image" }, { url: VOICE, kind: "voice" }] },
      { category: "Conveyance & Cartage", amount: 1500, department: "Transport", expenseId: 1, receiptFiles: [{ url: IMG, kind: "image" }, { url: VOICE, kind: "voice" }] },
      { category: "Conveyance & Cartage", amount: 900, department: "Transport", expenseId: 5, receiptFiles: [] },
    ] };
  it("every row of a bill split across departments shows its photo; a bill without one is still marked a bill", () => {
    const items = plCostHow("transport", ctx).items;
    expect(items[0]).toMatchObject({ bill: true, receipts: [{ url: IMG, kind: "image" }, { url: VOICE, kind: "voice" }] });
    expect(items[1].receipts).toEqual(items[0].receipts);
    expect(items[2]).toMatchObject({ bill: true });
    expect(items[2].receipts).toBeUndefined();
  });
  it("on-site expenses: an Ops bill has its photo; a row typed in IMS is not a bill", () => {
    const items = plCostHow("expenses", ctx).items;
    expect(items.find((i) => i.amount === 300)).toMatchObject({ bill: true, receipts: f });
    const typed = items.find((i) => i.amount === 50);
    expect(typed.bill).toBeUndefined();
    expect(typed.receipts).toBeUndefined();
  });
});

describe("wiring", () => {
  const how = readFileSync(new URL("../../pages/studio/dealcheck/PLCostHow.jsx", import.meta.url), "utf8");
  const ops = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
  const comp = readFileSync(new URL("../../components/shared/ReceiptFiles.jsx", import.meta.url), "utf8");
  it("the P&L how list lines up photo | what | amount for every item", () => {
    expect(how).toContain('gridTemplateColumns: thumbs ? "40px minmax(0,1fr) auto"');
    expect(how).toContain("<ReceiptThumb files={it.receipts} bill={!!it.bill} />");
    expect(how.match(/<ItemRow /g)).toHaveLength(2);
  });
  it("IMS Dept Ops shows them on Ops expenses and casual labour bills", () => {
    expect(ops).toContain("<ReceiptFiles files={receiptFilesOf(ex)} className=\"mt-1\" size=\"sm\" />");
    expect(ops).toContain("<ReceiptFiles files={receiptFilesOf(ex)} />");
  });
  it("photos open in a new tab safely, preview on hover, and fall back when the link expired", () => {
    expect(comp).toContain('rel="noopener noreferrer"');
    expect(comp).toContain("onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}");
    expect(comp).toContain("createPortal(");
    expect(comp).toContain("onError={() => setBroken(true)}");
    expect(comp).toContain('aria-label={playing ? "Pause the voice note" : "Play the voice note"}');
  });
});

describe("which file stands in a bill row's left column", () => {
  const comp = readFileSync(new URL("../../components/shared/ReceiptFiles.jsx", import.meta.url), "utf8");
  it("photo first, else the voice note, else a PDF; No bill only with no file at all", () => {
    expect(comp).toContain('[by("image"), by("voice"), list.length ? 0 : -1]');
    expect(comp).toContain('title="No bill photo in Ambria Ops for this expense">No bill');
  });
});
