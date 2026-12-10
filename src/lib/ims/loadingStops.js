// Date + venue "stops" of a booking, for loading (owner ask 2026-12-10): clicking the 12th on the calendar opens only the 12th's
// loading, and a client with two venues gets each venue's loading on its own. A stop is every function of the booking on one
// date at one venue (Haldi + Mehendi at the same hotel on the 11th load together as one stop; the Wedding at another venue
// on the 12th is a stop of its own).
import { tripFnOf } from "./eventTrucks.js";
import { normVenue } from "./fixedVenues.js";

const dateOf = (f) => String(f?.date || "").slice(0, 10);

// [{ key, date, venue, fis: [function indexes] }] in date order (then first-seen order). A function with no date still gets a stop.
export function loadingStops(fns) {
  const list = Array.isArray(fns) ? fns : [];
  const byKey = new Map();
  list.forEach((f, fi) => {
    const date = dateOf(f);
    const venue = String(f?.venue || "").trim();
    const key = `${date}|${normVenue(venue)}`;
    if (!byKey.has(key)) byKey.set(key, { key, date, venue, fis: [] });
    byKey.get(key).fis.push(fi);
  });
  return [...byKey.values()].sort((a, b) => (a.date && b.date ? a.date.localeCompare(b.date) : 0));
}

// The stop a calendar date opens: the first function on that date (the one the calendar chip itself names). null when no
// function is on that date.
export function stopKeyForDate(fns, date) {
  const d = String(date || "").slice(0, 10);
  if (!d) return null;
  const list = Array.isArray(fns) ? fns : [];
  const fi = list.findIndex((f) => dateOf(f) === d);
  if (fi < 0) return null;
  return loadingStops(list).find((s) => s.fis.includes(fi))?.key || null;
}

// Does this trip belong on a stop's loading screen? Its own "Goes to" function is in the stop. A trip with no single function
// ("All functions", loaded before it had a destination, or a fresh trip not yet pointed anywhere) shows on every stop, so
// nothing loaded and no truck just added is ever hidden.
export function tripInStop(trip, stop) {
  if (!stop) return true;
  const fi = tripFnOf(trip);
  if (fi != null) return stop.fis.includes(fi);
  return true;
}

// A truck shows on a stop when any of its trips does. A truck whose every trip goes to another date / venue is hidden there.
export function truckInStop(truck, stop) {
  if (!stop) return true;
  const trips = Array.isArray(truck?.trips) && truck.trips.length ? truck.trips : [truck || {}];
  return trips.some((tr) => tripInStop(tr, stop));
}

// "Goes to" for a new trip started on a stop: its one function; a stop with several functions leaves it to be picked.
export function newTripFnForStop(stop) {
  return stop && stop.fis.length === 1 ? stop.fis[0] : null;
}

