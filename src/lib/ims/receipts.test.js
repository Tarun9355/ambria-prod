import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { receiptFilesOf, receiptsOncePerExpense } from "./receipts.js";
import { plCostHow } from "../studio/plCostHow.js";

const IMG = "https://x.supabase.co/storage/v1/object/sign/receipts/a.jpg?token=t1";
const VOICE = "https://x.supabase.co/storage/v1/object/sign/receipts/a.webm?token=t2";
const PDF = "https://x.supabase.co/storage/v1/object/sign/receipts/a.pdf?token=t3";

describe("receiptFilesOf", () => {
  it("keeps https files with their kind", () => {
    expect(receiptFilesOf({ receiptFiles: [{ url: IMG, kind: "image" }, { url: VOICE, kind: "voice" }, { url: PDF, kind: "pdf" }] }))
      .toEqual([{ url: IMG, kind: "image" }, { url: VOICE, kind: "voice" }, { url: PDF, kind: "pdf" }]);
  });
  it("nothing when the row has no files (or the field isn't there yet)", () => {
    expect(receiptFilesOf({ receiptFiles: [] })).toEqual([]);
    expect(receiptFilesOf({ receiptPath: "receipts/a.jpg" })).toEqual([]);
    expect(receiptFilesOf(null)).toEqual([]);
  });
  it("drops non-https links, blanks and repeats; an unknown kind is a plain file", () => {
    expect(receiptFilesOf({ receiptFiles: [{ url: "javascript:alert(1)", kind: "image" }, { url: "http://x/a.jpg", kind: "image" }, { url: "", kind: "image" }, { url: IMG, kind: "image" }, { url: IMG, kind: "image" }, { url: PDF, kind: "doc" }] }))
      .toEqual([{ url: IMG, kind: "image" }, { url: PDF, kind: "file" }]);
  });
});

describe("receiptsOncePerExpense", () => {
  it("a bill split over several rows shows its files once, on its first row", () => {
    const f = [{ url: IMG, kind: "image" }];
    const rows = [{ expenseId: 7, receiptFiles: f }, { expenseId: 8, receiptFiles: [] }, { expenseId: 7, receiptFiles: f }, { receiptFiles: f }];
    expect(receiptsOncePerExpense(rows)).toEqual([[{ url: IMG, kind: "image" }], [], [], [{ url: IMG, kind: "image" }]]);
  });
});

describe("Deal Check P&L how: each Ops bill carries its receipt", () => {
  const ctx = { depts: ["Transport", "Furniture"], fmt: String, plActual: { Furniture: { expenses: [{ label: "Food", category: "ADD-Food", amount: 300, expenseId: 2, receiptFiles: [{ url: IMG, kind: "image" }] }, { label: "Tea", amount: 50 }] } },
    opsRows: [{ category: "Conveyance & Cartage", amount: 4000, department: "Transport", expenseId: 1, receiptFiles: [{ url: IMG, kind: "image" }, { url: VOICE, kind: "voice" }] }] };
  it("vehicle bills", () => {
    expect(plCostHow("transport", ctx).items[0].receipts).toEqual([{ url: IMG, kind: "image" }, { url: VOICE, kind: "voice" }]);
  });
  it("on-site expenses; a row typed in IMS has none", () => {
    const items = plCostHow("expenses", ctx).items;
    expect(items.find((i) => i.amount === 300).receipts).toEqual([{ url: IMG, kind: "image" }]);
    expect(items.find((i) => i.amount === 50).receipts).toBeUndefined();
  });
});

describe("wiring", () => {
  const how = readFileSync(new URL("../../pages/studio/dealcheck/PLCostHow.jsx", import.meta.url), "utf8");
  const ops = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
  const comp = readFileSync(new URL("../../components/shared/ReceiptFiles.jsx", import.meta.url), "utf8");
  it("the P&L how panel shows each item's receipts", () => {
    expect(how.match(/<ReceiptFiles files=\{it\.receipts\}/g)).toHaveLength(2);
  });
  it("IMS Dept Ops shows them on Ops expenses and casual labour bills", () => {
    expect(ops).toContain("<ReceiptFiles files={casualReceipts[i]}");
    expect(ops).toContain("<ReceiptFiles files={otherReceipts[i]} />");
  });
  it("photos open in a new tab safely and fall back when the link expired", () => {
    expect(comp).toContain('rel="noopener noreferrer"');
    expect(comp).toContain("onError={() => setBroken(true)}");
    expect(comp).toContain('preload="none"');
  });
});
