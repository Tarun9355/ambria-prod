import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";

vi.mock("../supabase.js", () => ({ supabase: {} }));
const { filterGuestChallans, guestChallanErrorText, guestChallanRecord, guestChallanFromRecord, recentGuestChallans, guestChallanCutoff, GUEST_CHALLAN_KEEP_DAYS } = await import("./guestChallanStore.js");

// Owner ask 2026-12-15: a History button in the guest challan - every challan made is kept, and deleted after 30 days.
describe("guest challan history", () => {
  const form = {
    guest: " Rohan ", phone: "9876543210", date: "2026-12-15", shift: "Lunch", venue: "Manaktala › Alstonia",
    driver: "Ramesh", driverPhone: "9811100000", vehicle: "DL01AB1234", senderPhone: "9811122233",
    rows: [{ name: "Gold Chair", qty: "10", price: "150", itemId: "inv_chair" }, { name: "", qty: "", price: "", itemId: "" }, { name: "Round Table", qty: "2", price: "1,200" }],
  };
  it("the saved row: proper columns, only the lines that count, the total, who made it", () => {
    const r = guestChallanRecord(form, "Bhaskar", "gc_1");
    expect(r).toEqual({
      id: "gc_1", guest: "Rohan", phone: "9876543210", challan_date: "2026-12-15", shift: "Lunch", venue: "Manaktala › Alstonia",
      driver: "Ramesh", driver_phone: "9811100000", vehicle: "DL01AB1234", sender_phone: "9811122233",
      lines: [{ name: "Gold Chair", qty: 10, price: 150, amount: 1500, itemId: "inv_chair" }, { name: "Round Table", qty: 2, price: 1200, amount: 2400 }],
      total: 3900, created_by: "Bhaskar",
    });
    expect(guestChallanRecord(form).id).toMatch(/^gc_/);
  });
  it("a saved row opens back into the form (and makes the same PDF again)", () => {
    const back = guestChallanFromRecord(guestChallanRecord(form, "Bhaskar", "gc_1"));
    expect(back).toEqual({ ...form, guest: "Rohan", rows: [{ name: "Gold Chair", qty: 10, price: 150, itemId: "inv_chair" }, { name: "Round Table", qty: 2, price: 1200, itemId: "" }] });
  });
  it("only the last 30 days are listed, newest first", () => {
    const now = Date.parse("2026-12-15T12:00:00Z");
    expect(GUEST_CHALLAN_KEEP_DAYS).toBe(30);
    expect(guestChallanCutoff(now)).toBe("2026-11-15T12:00:00.000Z");
    const list = [
      { id: "old", created_at: "2026-11-14T10:00:00.000Z" },
      { id: "a", created_at: "2026-12-01T10:00:00.000Z" },
      { id: "b", created_at: "2026-12-15T09:00:00.000Z" },
    ];
    expect(recentGuestChallans(list, now).map((r) => r.id)).toEqual(["b", "a"]);
  });
  it("History filters: the challan date and the guest name (owner ask 2026-12-15)", () => {
    const list = [
      { id: "a", guest: "Rohan Mehta", challan_date: "2026-12-15" },
      { id: "b", guest: "Simran Kaur", challan_date: "2026-12-15" },
      { id: "c", guest: "Rohan Gupta", challan_date: "2026-12-10" },
    ];
    const ids = (f) => filterGuestChallans(list, f).map((r) => r.id);
    expect(ids({})).toEqual(["a", "b", "c"]);
    expect(ids({ date: "2026-12-15" })).toEqual(["a", "b"]);
    expect(ids({ guest: " rohan " })).toEqual(["a", "c"]);
    expect(ids({ date: "2026-12-15", guest: "ROHAN" })).toEqual(["a"]);
    expect(ids({ date: "2026-12-01" })).toEqual([]);
    const f = readFileSync(new URL("../../pages/ims/GuestChallanForm.jsx", import.meta.url), "utf8");
    expect(f).toContain("filterGuestChallans(list, { date: fDate, guest: fGuest })");
    expect(f).not.toContain("Search guest, phone, venue, vehicle");
  });
  it("a missing table (migration 083 not run) reads plainly", () => {
    expect(guestChallanErrorText({ code: "PGRST205", message: "Could not find the table 'public.guest_challans' in the schema cache" })).toBe("History is not switched on yet (database migration 083 still to run)");
    expect(guestChallanErrorText({ message: "network down" })).toBe("network down");
  });
  it("migration 083: the table, RLS, realtime and the nightly 30-day delete", () => {
    const sql = readFileSync(new URL("../../../supabase/migrations/083_guest_challans.sql", import.meta.url), "utf8");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.guest_challans");
    expect(sql).toContain("CREATE POLICY ambria_authenticated_all ON public.guest_challans");
    expect(sql).toContain("ALTER PUBLICATION supabase_realtime ADD TABLE public.guest_challans");
    expect(sql).toMatch(/cron\.schedule\('guest-challans-30d'.*DELETE FROM public\.guest_challans WHERE created_at < now\(\) - interval '30 days'/);
  });
  it("the form saves after the PDF, never blocks the PDF on a failed save, and has the History tab in a bigger modal", () => {
    const f = readFileSync(new URL("../../pages/ims/GuestChallanForm.jsx", import.meta.url), "utf8");
    expect(f).toContain('title="🧾 Guest rental challan" wide="xl"');
    expect(f).toContain("🕘 History");
    const dl = f.slice(f.indexOf("const download = async"), f.indexOf("const pdfAgain"));
    expect(dl.indexOf("downloadGuestChallanPdf")).toBeLessThan(dl.indexOf("saveGuestChallan"));
    expect(dl).toContain("PDF made, but not saved to History");
    // each row shows its picked item's photo beside the name (owner ask 2026-12-15)
    expect(f).toContain("<RowPhoto src={photoOf(String(r.name || \"\").trim())} name={r.name} />");
    const ui = readFileSync(new URL("../../components/ui/index.jsx", import.meta.url), "utf8");
    expect(ui).toContain('wide === "xl" ? "w-full max-w-6xl"');
  });
});
