// Venue "stops" of a booking, for planning and loading (owner ask 2026-12-10): one client, three functions - two at one venue, one at
// another - is two separate plans. Opening the 12th at Deewan Palace shows only Deewan Palace; the two Evara Farms functions (10th
// and 11th) load together as one stop and show on their own dates. A stop is every function of the booking at one venue.
import { tripServesFn } from "./eventTrucks.js";
import { normVenue } from "./fixedVenues.js";

const dateOf = (f) => String(f?.date || "").slice(0, 10);

// [{ key, venue, date (first), dates, fis: [function indexes] }] in order of each venue's first date. A function with no venue is a
// stop of its own venue "" (every venue-less function together).
export function loadingStops(fns, fallbackVenue = "") {
  const list = Array.isArray(fns) ? fns : [];
  const byKey = new Map();
  list.forEach((f, fi) => {
    // a function with no venue of its own is at the booking's venue - the same fallback the header and chips use
    const venue = String(f?.venue || fallbackVenue || "").trim();
    const key = normVenue(venue);
    if (!byKey.has(key)) byKey.set(key, { key, venue, date: "", dates: [], fis: [] });
    const st = byKey.get(key);
    st.fis.push(fi);
    const d = dateOf(f);
    if (d && !st.dates.includes(d)) st.dates.push(d);
  });
  const out = [...byKey.values()];
  out.forEach((st) => { st.dates.sort(); st.date = st.dates[0] || ""; });
  // date order; a venue with no dated function last
  return out.sort((a, b) => (a.date && b.date ? a.date.localeCompare(b.date) : a.date ? -1 : b.date ? 1 : 0));
}

// The stop a calendar date opens: the first function on that date (the one the calendar chip itself names). null when no
// function is on that date.
// The function a calendar date opens: the first one on that date (the one the calendar chip names); null when none is.
export function fnIdxForDate(fns, date) {
  const d = String(date || "").slice(0, 10);
  if (!d) return null;
  const fi = (Array.isArray(fns) ? fns : []).findIndex((f) => dateOf(f) === d);
  return fi < 0 ? null : fi;
}

export function stopKeyForDate(fns, date, fallbackVenue = "") {
  const list = Array.isArray(fns) ? fns : [];
  const fi = fnIdxForDate(list, date);
  if (fi == null) return null;
  const st = loadingStops(list, fallbackVenue).find((s) => s.fis.includes(fi));
  return st ? st.key : null;
}

// Does this trip belong on a stop's loading screen? Its own "Goes to" function is in the stop. "All functions", no destination yet,
// or a "Goes to" that no longer exists shows on every stop - nothing on its way is ever hidden (tripServesFn).
export function tripInStop(trip, stop, mpFns) {
  if (!stop) return true;
  return stop.fis.some((f) => tripServesFn(trip, f, mpFns));
}

// A truck shows on a stop when one of its trips still LOADING does (a dispatched trip to another venue does not pull the truck onto
// this one's loading list); a truck with no trip loading is judged on all of them.
export function truckInStop(truck, stop, mpFns) {
  if (!stop) return true;
  const trips = Array.isArray(truck?.trips) && truck.trips.length ? truck.trips : [truck || {}];
  const loading = trips.filter((tr) => (tr?.status || "loading") === "loading");
  return (loading.length ? loading : trips).some((tr) => tripInStop(tr, stop, mpFns));
}

// "Goes to" for a new trip started on a stop: its one function; a stop with several functions leaves it to be picked.
export function newTripFnForStop(stop) {
  return stop && stop.fis.length === 1 ? stop.fis[0] : null;
}

