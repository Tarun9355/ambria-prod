// ═══ Guest rental challan history ═══ (owner ask 2026-12-15) Every challan whose PDF is made is saved to `guest_challans`
// (migration 083) so the form's History list can show it and make the PDF again. Kept 30 days: a nightly pg_cron job deletes
// older rows, and the list itself only asks for the last 30 days.
import { supabase } from "../supabase.js";
import { guestChallanLines } from "./guestChallanPdf.js";

export const GUEST_CHALLAN_TABLE = "guest_challans";
export const GUEST_CHALLAN_KEEP_DAYS = 30;

/** ISO time 30 days before `now` - nothing older is listed. */
export const guestChallanCutoff = (now = Date.now()) => new Date(now - GUEST_CHALLAN_KEEP_DAYS * 86400000).toISOString();

const genId = () => "gc_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/** The row saved for a challan the form just made. Only the lines that count are kept, each with its amount. */
export function guestChallanRecord({ guest, phone, date, venue, driver, driverPhone, vehicle, senderPhone, rows }, userName = "", id = genId()) {
  const lines = guestChallanLines(rows);
  const s = (v) => String(v ?? "").trim();
  return {
    id,
    guest: s(guest), phone: s(phone), challan_date: date || null, venue: s(venue),
    driver: s(driver), driver_phone: s(driverPhone), vehicle: s(vehicle), sender_phone: s(senderPhone),
    lines, total: lines.reduce((t, l) => t + l.amount, 0),
    created_by: s(userName),
  };
}

/** A saved row back into the form's fields (Open, or the PDF made again). */
export function guestChallanFromRecord(r) {
  return {
    guest: r?.guest || "", phone: r?.phone || "", date: r?.challan_date || "", venue: r?.venue || "",
    driver: r?.driver || "", driverPhone: r?.driver_phone || "", vehicle: r?.vehicle || "", senderPhone: r?.sender_phone || "",
    rows: (Array.isArray(r?.lines) ? r.lines : []).map((l) => ({ name: l?.name || "", qty: l?.qty ?? "", price: l?.price ?? "" })),
  };
}

/** Newest first, and only the last 30 days (the nightly clean-up may not have run yet). */
export function recentGuestChallans(list, now = Date.now()) {
  const cut = guestChallanCutoff(now);
  return (list || []).filter((r) => r && String(r.created_at || "") >= cut)
    .sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
}

/** A readable reason: the table not being there yet (migration 083 not run) says so plainly. */
export function guestChallanErrorText(e) {
  const m = String(e?.message || e || "");
  if (e?.code === "PGRST205" || e?.code === "42P01" || /guest_challans/.test(m) && /not find|does not exist/i.test(m)) return "History is not switched on yet (database migration 083 still to run)";
  return m || "try again";
}

/** History filters (owner ask 2026-12-15): the challan date (exact day) and the guest's name (any part, any case). Blank = no filter. */
export function filterGuestChallans(list, { date = "", guest = "" } = {}) {
  const g = String(guest || "").trim().toLowerCase();
  return (list || []).filter((r) => (!date || String(r?.challan_date || "").slice(0, 10) === date) && (!g || String(r?.guest || "").toLowerCase().includes(g)));
}

export async function fetchGuestChallans(now = Date.now()) {
  const { data, error } = await supabase.from(GUEST_CHALLAN_TABLE).select("*")
    .gte("created_at", guestChallanCutoff(now)).order("created_at", { ascending: false }).limit(500);
  if (error) throw error;
  return data || [];
}

// One plain insert: no retries and no app-wide save banner - the PDF is already made, and the form itself says when this fails.
export async function saveGuestChallan(record) {
  const { data, error } = await supabase.from(GUEST_CHALLAN_TABLE).insert(record).select().single();
  if (error) throw error;
  return data;
}
