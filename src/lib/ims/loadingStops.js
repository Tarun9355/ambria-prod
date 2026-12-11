// Venue "stops" of a booking, for planning and loading (owner ask 2026-12-10): one client, three functions - two at one venue, one at
// another - is two separate plans. Opening the 12th at Deewan Palace shows only Deewan Palace; the two Evara Farms functions (10th
// and 11th) load together as one stop and show on their own dates. A stop is every function of the booking at one venue.
import { tripFnOf, tripServesFn } from "./eventTrucks.js";
import { normVenue } from "./fixedVenues.js";

const dateOf = (f) => String(f?.date || "").slice(0, 10);

// [{ key, venue, date (first), dates, fis: [function indexes] }] in order of each venue's first date. A function with no venue is a
// stop of its own venue "" (every venue-less function together).
export function loadingStops(fns) {
  const list = Array.isArray(fns) ? fns : [];
  const byKey = new Map();
  list.forEach((f, fi) => {
    const venue = String(f?.venue || "").trim();
    const key = normVenue(venue);
    if (!byKey.has(key)) byKey.set(key, { key, venue, date: "", dates: [], fis: [] });
    const st = byKey.get(key);
    st.fis.push(fi);
    const d = dateOf(f);
    if (d && !st.dates.includes(d)) st.dates.push(d);
  });
  const out = [...byKey.values()];
  out.forEach((st) => { st.dates.sort(); st.date = st.dates[0] || ""; });
  return out.sort((a, b) => (a.date && b.date ? a.date.localeCompare(b.date) : 0));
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

export function stopKeyForDate(fns, date) {
  const list = Array.isArray(fns) ? fns : [];
  const fi = fnIdxForDate(list, date);
  if (fi == null) return null;
  return loadingStops(list).find((s) => s.fis.includes(fi))?.key || null;
}

const hasLoads = (trip) =>
  Object.values(trip?.loads || {}).some((d) => Object.values(d || {}).some((q) => Number(q) > 0))
  || Object.values(trip?.extra || {}).some((d) => Object.values(d || {}).some((q) => Number(q) > 0))
  || Object.values(trip?.custom || {}).some((arr) => Array.isArray(arr) && arr.length > 0);

// Does this trip belong on a stop's loading screen? Its own "Goes to" function is in the stop. "All functions", and a fresh trip
// not yet pointed anywhere with nothing on it, show on every stop (a truck just added is never hidden). A trip loaded with no
// destination shows at the venue of the function it was loaded for - the same rule the Site page uses (tripServesFn).
export function tripInStop(trip, stop, mpFns) {
  if (!stop) return true;
  const fi = tripFnOf(trip);
  if (fi != null) return stop.fis.includes(fi);
  if (trip?.fnAll || !hasLoads(trip)) return true;
  return stop.fis.some((f) => tripServesFn(trip, f, mpFns));
}

// A truck shows on a stop when any of its trips does. A truck whose every trip goes to another date / venue is hidden there.
export function truckInStop(truck, stop, mpFns) {
  if (!stop) return true;
  const trips = Array.isArray(truck?.trips) && truck.trips.length ? truck.trips : [truck || {}];
  return trips.some((tr) => tripInStop(tr, stop, mpFns));
}

// "Goes to" for a new trip started on a stop: its one function; a stop with several functions leaves it to be picked.
export function newTripFnForStop(stop) {
  return stop && stop.fis.length === 1 ? stop.fis[0] : null;
}

