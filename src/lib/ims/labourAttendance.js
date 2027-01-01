// ─── Labour (group) punch: data access + access rules ─────────────────────────
// Backed by supabase/migrations/033_labour_attendance.sql — `labours` (roster),
// `labour_attendance` (append-only punch events) and `labour_punch_access` (who may punch which
// department's labours). Labours never log in: a user with access punches them from their own phone.
import { supabase } from "../supabase";
import { DEPTS } from "./deptClassify";
import { ATTENDANCE_QUIZ_DEPT_ICON } from "./attendance";

// Labour names arrive from the vendor sheet with a Hindi transliteration in parens
// (e.g. "Amit (अमित)"). Owner ask 2026-11-28: show English only across the app; the Hindi stays
// on the DB row so a Hindi-only search still finds a labour.
export const displayName = (name) => String(name || "").replace(/\s*\([^)]*\)\s*$/, "").trim();
import { ATTENDANCE_ONLY_DEPTS } from "./staffImport";
import { hasAttPage } from "./constants";

// The build departments plus the attendance-only ones (ADD - owner ask 2026-11-28).
export const LABOUR_DEPTS = [...DEPTS, ...ATTENDANCE_ONLY_DEPTS];
// The quiz departments' icons, plus Transport (which has labours but no briefing).
export const DEPT_ICON = { ...ATTENDANCE_QUIZ_DEPT_ICON, Transport: "🚚", ADD: "🧰" };

const isAdminUser = (u) => (u?.role || "").toLowerCase() === "admin" || u?.id === "u_admin";

/** Departments whose labours this user can punch, add and remove (every one): Admin (owner decision) and anyone given "Labour Punch ·
 * all departments" in Users & Roles (owner ask 2027-01-01) - department heads otherwise get access the same way everyone else does, by
 * someone granting it. */
export function labourManageDepts(user) {
  return isAdminUser(user) || hasAttPage(user, "att_labour") ? [...LABOUR_DEPTS] : [];
}

/** Departments this user can give / take away labour-punch access for - the "Who can punch labours" card: Admin, and anyone given
 * "Who can punch labours" in Users & Roles (owner ask 2027-01-01: "who can punch ka access bs ompal ko dena hai"). */
export function labourGrantDepts(user) {
  return isAdminUser(user) || hasAttPage(user, "att_grant") ? [...LABOUR_DEPTS] : [];
}

/** Departments whose labours this user may punch: every one for Admin, else only those granted. */
export function labourPunchDepts(user, myAccessRows) {
  const out = new Set(labourManageDepts(user));
  (myAccessRows || []).forEach((r) => { if (r.user_id === user?.id && LABOUR_DEPTS.includes(r.department)) out.add(r.department); });
  return LABOUR_DEPTS.filter((d) => out.has(d));
}

const newId = (p) => `${p}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
export const newLabourId = () => newId("lab");
export const newLabourPunchId = () => newId("latt");

// ── Roster ──
export async function fetchLabours(depts) {
  if (!depts?.length) return [];
  const { data, error } = await supabase.from("labours").select("*").in("department", depts).eq("active", true).order("name");
  if (error) throw error;
  return data || [];
}
export async function insertLabour(row) {
  const { data, error } = await supabase.from("labours").insert(row).select().single();
  if (error) throw error;
  return data;
}
/** Change a labour's name / phone / department (Attendance → Manage People). Their past punches keep their own copy. */
export async function updateLabour(id, patch) {
  const { data, error } = await supabase.from("labours").update(patch).eq("id", id).select().single();
  if (error) throw error;
  return data;
}
/** Soft delete — punches keep pointing at the row, so history stays readable. */
export async function deactivateLabour(id) {
  const { error } = await supabase.from("labours").update({ active: false }).eq("id", id);
  if (error) throw error;
}

// ── Punches ──
/** Every punch for these departments on one day, oldest first. */
export async function fetchDayLabourPunches(dateStr, depts) {
  if (!depts?.length) return [];
  const { data, error } = await supabase.from("labour_attendance").select("*").eq("date", dateStr).in("department", depts).order("at", { ascending: true });
  if (error) throw error;
  return data || [];
}
/** Every department's labour punches between two dates (inclusive), oldest first — Admin's log. */
export async function fetchLabourPunchesRange(fromDate, toDate) {
  const { data, error } = await supabase.from("labour_attendance").select("*").gte("date", fromDate).lte("date", toDate).order("at", { ascending: true });
  if (error) throw error;
  return data || [];
}
/** The whole active roster, every department — Admin's log uses it to list who did NOT punch. */
export async function fetchAllActiveLabours() {
  const { data, error } = await supabase.from("labours").select("*").eq("active", true).order("name");
  if (error) throw error;
  return data || [];
}
// Same last-second guard against double-punching that attendance.insertPunch uses — a guard at a
// busy gate tapping Punch In twice on the same labour inside a second used to insert two `in` rows
// back-to-back (see attendance.js header for why). Advisory only; proper RLS + a server unique
// index per (labour_id, date, type, bucket) would close this fully.
// Admin-only overrides on a labour punch row — same shape as attendance.updatePunchRow /
// deletePunchRow. Owner ask 2026-11-28.
export async function updateLabourPunchRow(id, patch) {
  const { data, error } = await supabase.from("labour_attendance").update(patch).eq("id", id).select().single();
  if (error) throw error;
  return data;
}
export async function deleteLabourPunchRow(id) {
  const { error } = await supabase.from("labour_attendance").delete().eq("id", id);
  if (error) throw error;
}

export async function insertLabourPunch(row) {
  if (row?.labour_id && row?.date && row?.type) {
    const { data: last } = await supabase
      .from("labour_attendance")
      .select("type, at")
      .eq("labour_id", row.labour_id)
      .eq("date", row.date)
      .order("at", { ascending: false })
      .limit(1);
    const prior = last?.[0];
    if (prior && prior.type === row.type && (Date.now() - new Date(prior.at).getTime()) < 30000) {
      throw new Error("Already punched " + (row.type === "in" ? "in" : "out") + " a moment ago — the previous punch is already saved.");
    }
  }
  const { data, error } = await supabase.from("labour_attendance").insert(row).select().single();
  if (error) throw error;
  return data;
}

// ── Access ──
export async function fetchMyLabourAccess(userId) {
  if (!userId) return [];
  const { data, error } = await supabase.from("labour_punch_access").select("*").eq("user_id", userId);
  if (error) throw error;
  return data || [];
}
export async function fetchLabourAccessForDepts(depts) {
  if (!depts?.length) return [];
  const { data, error } = await supabase.from("labour_punch_access").select("*").in("department", depts).order("granted_at");
  if (error) throw error;
  return data || [];
}
export async function grantLabourAccess({ userId, department, grantedBy }) {
  const { data, error } = await supabase.from("labour_punch_access")
    .upsert({ id: `lpa_${userId}_${department}`, user_id: userId, department, granted_by: grantedBy || null, granted_at: new Date().toISOString() }, { onConflict: "user_id,department" })
    .select().single();
  if (error) throw error;
  return data;
}
export async function revokeLabourAccess(id) {
  const { error } = await supabase.from("labour_punch_access").delete().eq("id", id);
  if (error) throw error;
}

/** Latest punch per labour from a day's oldest-first list → { [labourId]: row }. */
export function lastPunchByLabour(dayPunches) {
  const m = {};
  (dayPunches || []).forEach((p) => { m[p.labour_id] = p; });
  return m;
}
