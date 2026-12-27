// Loading an LMS lead for a phone that already has a BOOKED deal opens that booking (loadLmsLead's
// "a single booked match" rule) and replaces its functions with the lead's. That is right when the
// lead IS that booking (its lead number, its contract, a date change), and wrong when the lead is the
// same client's NEXT event: on 2026-12-22 lead #00656 (mehak, 27 Dec) opened the booked "Pranay 5th
// Dec" deal (#00601), its 5 Dec Reception was dropped for the 27 Dec Ring Ceremony, and the 5 Dec
// event's 9 dispatched truck trips and challans came along to 27 Dec (owner report 2026-12-27).
// Owner decision: warn and let the salesperson choose (new deal, or attach anyway) - never block.
import { sentTripsSummary } from "../ims/sentTrips.js";

const day = (d) => String(d || "").slice(0, 10);
const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d);

// The dates an LMS lead is for (its functions, else its own fnDate).
export function leadDates(lead) {
  const fns = Array.isArray(lead?.functions) && lead.functions.length ? lead.functions : [{ fnDate: lead?.fnDate }];
  return [...new Set(fns.map((f) => day(f?.fnDate)).filter(isDay))].sort();
}

// The dates a booked deal's IMS event order is for.
export function eventOrderDates(eo) {
  const fns = Array.isArray(eo?.functionsDetail) ? eo.functionsDetail : [];
  const ds = fns.map((f) => day(f?.date)).filter(isDay);
  if (!ds.length && isDay(day(eo?.date))) ds.push(day(eo.date));
  return [...new Set(ds)].sort();
}

// booked: the booked client loadLmsLead is about to open for this lead's phone (not one already linked
// to this lead). eo: that client's event order (or null). Returns null when attaching is the expected
// thing to do, else what to tell the salesperson.
export function lmsAttachRisk({ lead, booked, eo }) {
  if (!lead || !booked || booked.status !== "booked") return null;
  const oldNo = String(booked.lmsLeadId || "").trim();
  const newNo = String(lead.entryNo || "").trim();
  // no LMS number on the booking, or the same one: this lead is that booking
  if (!oldNo || !newNo || oldNo === newNo) return null;
  const newDates = leadDates(lead);
  const oldDates = eventOrderDates(eo);
  // a date in common: the same event under another LMS number (lead → contract), not a new one
  if (newDates.some((d) => oldDates.includes(d))) return null;
  const sent = sentTripsSummary(eo?.trucks).sent;
  return { oldNo, newNo, oldDates, newDates, sentTrips: sent };
}
