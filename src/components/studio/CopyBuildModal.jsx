import { useState, useMemo, useEffect, useRef, useDeferredValue } from "react";
import { fnSnapHasData } from "../../lib/studio/sessionData";
import { CLIENT_SHIFTS_DD, FUNCTIONS, taxOr, mergeUniqueCI } from "../../lib/studio/taxonomy";
import { LMS_FUNCTION_TYPE_NAMES } from "../../lib/ims/lms";
import { copyPickTypes, typeKey } from "../../lib/studio/copyBuildTypes";
import { isPastFunction, localToday } from "../../lib/studio/pastFunctionLock";
import { IconSearch, IconChevron } from "../icons.jsx";
import VenueSearchSelect from "./VenueSearchSelect.jsx";
import ThemedSelect from "./ThemedSelect.jsx";

// "Copy a build from an existing client" — lets a salesperson search for any other deal, pick one
// or more of ITS functions (each one individually, not the whole deal), and drop that function's
// whole build (zones/elements/reference photo — everything snapshotBuildState/restoreBuildState in
// StudioApp.jsx carry) into THIS deal as a brand-new function, re-dated and re-venued on the way in.
//
// Reads only from clientLedger, already fully loaded with every client's sessions (StudioApp's mount
// effect bulk-fetches studio_sessions once and attaches `.sessions` to every row) — no extra fetch.
// A function's build lives at `client.sessions[0].fnSnapshots[idx]`, exactly the shape
// restoreBuildState expects; its label/date/venue/shift/pax metadata lives in `client.functions[idx]`
// (both arrays share the same index — fn 1 is index 0, "extra" functions are index 1+).
//
// Look: the same ink head bar with gold on it as Event Info's cards, a serif title, a search field with its icon,
// client rows with an initial tile and a function-count pill, and the same themed dropdowns the rest of Studio uses.
//
// This deal itself is listed first (owner 2026-12-27: "isme apni khud ki deal nhi dikhri"), read live from Studio when the picker
// opens (getOwnDeal - StudioApp's ownDealForCopy): a function of it copies into a NEW function, which always asks for its type.
// A copy that would land as a type this deal already has (or that another copy is landing as) asks for a different one - two
// "Wedding" pills on one deal is the confusion the owner named (lib/studio/copyBuildTypes).
// Copy into (owner 2026-12-27: "copy into wala bana do"): a ticked copy can go into a function of this deal that has no build yet -
// one made in Event Info, its date / venue / shift already set - instead of a new function; then nothing is asked.
//
// Scrolling: the list is the only thing that scrolls (overscroll-behavior: contain so a wheel at its end never drags the
// page behind), the page behind is locked and its ambient animation paused while this is open (that churn under a
// scrolling list is what made it stutter), and the hover is CSS - not a style write on every row the pointer crosses.
const EXIT_MS = 220;

export default function CopyBuildModal({
  clientLedger, activeClientId, currentVenue, currentFnType, getOwnDeal = null, taxonomyEventTypes = null,
  allInhouseGroups = [], allOutdoorDB = [],
  isDark, border, textP, textS, cardBg, accent,
  onCopy, onClose,
}) {
  const [q, setQ] = useState("");
  const dq = useDeferredValue(q); // typing stays instant; the list catches up a beat later
  const [pickedClientId, setPickedClientId] = useState(null);
  // fnIdx -> { date, venue } for the function(s) ticked on the currently-open client
  const [picks, setPicks] = useState({});
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef(null);
  // this deal, as it is on screen when the picker opens - its functions and their live builds
  const [own] = useState(() => { try { return getOwnDeal ? getOwnDeal() : null; } catch { return null; } });
  const ownHasBuild = !!own && Object.values(own.snapshots || {}).some((b) => fnSnapHasData(b));
  const typeOptions = useMemo(() => mergeUniqueCI(taxOr(taxonomyEventTypes, FUNCTIONS), LMS_FUNCTION_TYPE_NAMES), [taxonomyEventTypes]);

  const close = () => {
    if (closing) return;
    setClosing(true);
    closeTimer.current = setTimeout(onClose, EXIT_MS);
  };
  useEffect(() => () => clearTimeout(closeTimer.current), []);
  // Esc closes; the page behind neither scrolls nor animates while this is up.
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
    document.addEventListener("keydown", onKey);
    const root = document.documentElement;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    root.setAttribute("data-modal-open", "1");
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      root.removeAttribute("data-modal-open");
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const ink = isDark ? "#E8EBF2" : "#14141F";
  const gold = isDark ? "#D9BE86" : "#8A6A2F";
  const muted = isDark ? "#A6ADC0" : "#5A6076";
  const hair = isDark ? "rgba(255,255,255,0.1)" : "rgba(26,26,46,0.1)";
  const field = isDark ? "#12121F" : "#fff";
  const wash = isDark ? "rgba(201,169,110,0.12)" : "#FBF4E6";
  // The page's own wash colours (gold, violet, rose), held still and faint behind the list - static paint, so nothing repaints while it scrolls.
  const ground = isDark ? "#0F0F1A" : "#FFFEFB";
  const groundArt = isDark
    ? "radial-gradient(60% 38% at 100% 0%, rgba(201,169,110,0.10), transparent 70%), radial-gradient(55% 42% at 0% 100%, rgba(124,92,214,0.13), transparent 70%), radial-gradient(40% 28% at 92% 100%, rgba(214,158,140,0.07), transparent 70%)"
    : "radial-gradient(60% 38% at 100% 0%, rgba(201,169,110,0.20), transparent 70%), radial-gradient(55% 42% at 0% 100%, rgba(124,92,214,0.10), transparent 70%), radial-gradient(40% 28% at 92% 100%, rgba(214,158,140,0.14), transparent 70%)";
  const headFill = isDark ? "linear-gradient(180deg,#17142B,#100E1F)" : "linear-gradient(180deg,#221C42 0%,#15122A 100%)";

  // Real venue names only (the same in-house/outdoor catalog Event Info's own venue dropdown
  // offers) — "venue" used to be a flat text field here, free to typo or drift from what's
  // actually bookable (owner report, 2026-12-03).
  const knownVenueNames = useMemo(() => new Set([...allInhouseGroups.flatMap((g) => g.subVenues), ...allOutdoorDB.map((v) => v.name)]), [allInhouseGroups, allOutdoorDB]);
  // A venue already set (e.g. this session's own, carried in as the default) that isn't in the
  // catalog still needs to show up as something, not silently blank — same "Others" sentinel +
  // side text field Event Info itself falls back to for a not-yet-listed venue.
  const venueFilled = (p) => !!(p?.venue && (p.venue !== "Others" || (p.venueOther || "").trim()));
  const venueGroups = useMemo(() => [
    ...allInhouseGroups.map((g) => ({ label: `Ambria ${g.parent}`, items: g.subVenues.map((sv) => ({ value: sv, label: sv })) })),
    { label: "Empanelled Outside Venues", items: allOutdoorDB.filter((v) => v.empanelled).map((v) => ({ value: v.name, label: v.name, badge: "★" })) },
    { label: "Other Outside Venues", items: allOutdoorDB.filter((v) => !v.empanelled).map((v) => ({ value: v.name, label: v.name })) },
  ].filter((g) => g.items.length > 0), [allInhouseGroups, allOutdoorDB]);

  // this deal as a list row (its own id, so picking it opens its functions like any other client)
  const ownRow = useMemo(() => (ownHasBuild ? {
    id: activeClientId, name: own.name, venue: own.functions?.[0]?.venue || "", eventDate: own.functions?.[0]?.date || "",
    phone: (clientLedger || []).find((c) => c.id === activeClientId)?.phone || "", functions: own.functions, _own: true,
  } : null), [ownHasBuild, own, activeClientId, clientLedger]);
  const others = useMemo(() => {
    const tokens = dq.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const match = (c) => !tokens.length || tokens.every((t) => `${c.name || ""} ${c.phone || ""} ${c.venue || ""}`.toLowerCase().includes(t));
    return {
      own: ownRow && match(ownRow) ? ownRow : null,
      list: (clientLedger || [])
        .filter((c) => c.id !== activeClientId && (c.sessions?.length || 0) > 0)
        .filter(match)
        .slice(0, 40),
    };
  }, [clientLedger, activeClientId, dq, ownRow]);
  const candidates = others.own ? [others.own, ...others.list] : others.list;

  const isOwn = !!pickedClientId && pickedClientId === activeClientId && !!ownRow;
  const pickedClient = isOwn ? ownRow : pickedClientId ? (clientLedger || []).find((c) => c.id === pickedClientId) : null;
  const session = isOwn ? { fnSnapshots: own.snapshots || {} } : (pickedClient?.sessions?.[0] || null);
  const fns = pickedClient?.functions || (pickedClient ? [{ type: pickedClient.fn, date: pickedClient.eventDate, venue: pickedClient.venue, shift: pickedClient.shift, pax: pickedClient.pax, palette: pickedClient.clientPalette }] : []);

  const openClient = (c) => { setPickedClientId(c.id); setPicks({}); };
  const back = () => { setPickedClientId(null); setPicks({}); };

  // this deal's functions - where a copy can go instead of a new function. One with nothing built yet takes it as-is; one with a
  // build has it replaced (Studio asks first) - owner 2026-12-27: "mujhe wedding ka hi dalna hai toh merse kyu puchra hai ye".
  const dealTargets = own ? (own.functions || []).map((f, i) => ({ i, f, hasBuild: fnSnapHasData(own.snapshots?.[i]) })) : [];
  const emptyTargets = dealTargets.filter((t) => !t.hasBuild);
  const fnName = (f, i) => (f?.type && String(f.type).trim()) || `Function ${i + 1}`;
  const togglePick = (idx) => {
    setPicks((p) => {
      if (p[idx]) { const n = { ...p }; delete n[idx]; return n; }
      const initVenue = currentVenue && knownVenueNames.has(currentVenue) ? currentVenue : (currentVenue ? "Others" : "");
      // into this deal's first empty function no other ticked copy holds (not the copy's own source, for this deal)
      const held = new Set(Object.values(p).map((x) => x?.into).filter((v) => Number.isInteger(v)));
      // an empty function first; copying within this deal with none empty, the next function that has a build (replaced, asked first)
      const free = emptyTargets.find(({ i: t }) => !held.has(t) && !(isOwn && t === idx))
        || (isOwn ? dealTargets.find(({ i: t }) => !held.has(t) && t !== idx) : null);
      return { ...p, [idx]: { date: "", venue: initVenue, venueOther: initVenue === "Others" ? currentVenue : "", shift: "", into: free ? free.i : "new" } };
    });
  };
  const setPickField = (idx, field, v) => setPicks((p) => ({ ...p, [idx]: { ...(p[idx] || {}), [field]: v } }));

  // Same event type as the function already open here (Event Info's own type, e.g. "Wedding")
  // copies straight into THIS session's canvas — no new pill, no date/venue ask, since the date/
  // venue/shift/pax this deal already has apply to it unchanged. A different type still becomes a
  // brand-new function, dated and venued on the way in, exactly as before.
  const sameTypeKey = currentFnType ? String(currentFnType).trim().toLowerCase() : "";
  const isSameType = (idx) => {
    if (isOwn) return false; // a function of this deal never loads into the one open here - it is that deal already
    const t = fns[idx]?.type;
    return !!(sameTypeKey && t && String(t).trim().toLowerCase() === sameTypeKey);
  };

  const pickedIdxs = Object.keys(picks).map(Number);
  // Only ONE ticked function can load into the current session — there is only one slot. The
  // lowest-indexed same-type pick claims it; a second same-type pick (or any different-type pick)
  // falls back to the normal "new function" path and needs its own date/venue.
  const sameTypePicked = pickedIdxs.filter(isSameType).sort((a, b) => a - b);
  const claimedIdx = sameTypePicked.length ? sameTypePicked[0] : null;
  // the function open here is already taken when a same-type copy loads into it
  const targetsFor = (i) => dealTargets.filter(({ i: t }) => !(claimedIdx != null && t === own?.activeIdx) && !(isOwn && t === i));
  // where each copy goes: a number = that function of this deal, "new" = a new function. Ticking a copy sends it into this deal's
  // first empty function no other copy holds (togglePick) - owner 2026-12-27: "ye puche hi na agar dala hua hai event info pe toh",
  // a function already set up in Event Info is not asked for again - and it stays there until the salesperson picks otherwise.
  // A copy aimed at the function open here gives way when a same-type copy loads into it.
  const intoOf = (i) => {
    const v = picks[i]?.into;
    if (!Number.isInteger(v)) return "new";
    return claimedIdx != null && v === own?.activeIdx ? "new" : v;
  };
  const targetTakenBy = (t, i) => pickedIdxs.some((j) => j !== i && j !== claimedIdx && intoOf(j) === t);
  // the type each copy lands as: this deal's own types are taken (the live list when Studio gave it, else the open function's)
  const takenTypes = own ? (own.functions || []).map((f) => f?.type) : [currentFnType];
  // only copies that become NEW functions need a type (one going into an existing function keeps that function's)
  const newIdxs = pickedIdxs.filter((i) => i === claimedIdx || intoOf(i) === "new");
  const typeInfo = copyPickTypes({ picks: Object.fromEntries(newIdxs.map((i) => [i, picks[i]])), srcTypes: Object.fromEntries(newIdxs.map((i) => [i, fns[i]?.type || ""])), takenTypes, own: isOwn, claimedIdx });
  const allFilled = pickedIdxs.length > 0 && pickedIdxs.every((i) => i === claimedIdx || intoOf(i) !== "new" || (picks[i].date && !isPastFunction(picks[i].date) && venueFilled(picks[i]) && picks[i].shift && !typeInfo[i]?.error));

  const doCopy = () => {
    if (closing || !session || !allFilled) return;
    let intoCurrent = null;
    const newItems = [];
    const intoExisting = [];
    pickedIdxs.sort((a, b) => a - b).forEach((idx) => {
      const build = session.fnSnapshots?.[idx];
      if (idx === claimedIdx) { intoCurrent = { build: JSON.parse(JSON.stringify(build)) }; return; }
      const into = intoOf(idx);
      if (into !== "new") {
        // the function on screen takes it straight onto the canvas; any other goes into its own build slot
        if (into === own?.activeIdx) intoCurrent = { build: JSON.parse(JSON.stringify(build)) };
        else intoExisting.push({ fnIdx: into, build: JSON.parse(JSON.stringify(build)) });
        return;
      }
      const meta = fns[idx] || {};
      const venue = picks[idx].venue === "Others" ? (picks[idx].venueOther || "").trim() : picks[idx].venue;
      newItems.push({
        build: JSON.parse(JSON.stringify(build)),
        meta: {
          // date/venue/shift are THIS deal's own, as typed below — never the source deal's, which
          // described a different client's event entirely.
          type: typeInfo[idx]?.type || meta.type || "", date: picks[idx].date, venue, shift: picks[idx].shift,
          pax: meta.pax || "", palette: meta.palette || "Custom",
          flowerPalette: meta.flowerPalette || "",
        },
      });
    });
    onCopy({ intoCurrent, newItems, intoExisting });
    close();
  };

  const fmtDate = (d) => { if (!d) return "—"; try { return new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }); } catch { return d; } };
  const initial = (name) => (String(name || "?").trim()[0] || "?").toUpperCase();
  const fieldBase = { width: "100%", boxSizing: "border-box", padding: "9px 12px", borderRadius: 10, background: field, color: textP || ink, fontSize: 12.5, outline: "none", fontFamily: "inherit" };
  const eyebrow = { fontSize: 9.5, fontWeight: 700, letterSpacing: 1.1, textTransform: "uppercase", color: muted, marginBottom: 5 };

  const css = `
.cbm-row{transition:border-color .2s ease, background-color .2s ease, box-shadow .22s ease, scale .42s var(--ease-spring, ease)}
.cbm-row:focus-visible{outline:2px solid ${accent};outline-offset:2px}
.cbm-x,.cbm-back{transition:background-color .2s ease, border-color .2s ease, color .2s ease, scale .42s var(--ease-spring, ease)}
.cbm-x:active,.cbm-back:active{scale:.92}
.cbm-x:focus-visible,.cbm-back:focus-visible,.cbm-search:focus-visible{outline:2px solid ${accent};outline-offset:2px}
.cbm-search{transition:border-color .2s ease, box-shadow .22s ease}
.cbm-search:focus{border-color:${accent} !important;box-shadow:0 0 0 3px ${accent}33}
.cbm-input{transition:border-color .2s ease, box-shadow .22s ease}
.cbm-input:focus{border-color:${accent} !important;box-shadow:0 0 0 3px ${accent}33;outline:none}
.cbm-btn{transition:background-color .2s ease, filter .18s ease, box-shadow .2s ease, scale .42s var(--ease-spring, ease)}
.cbm-btn:not(:disabled):active{scale:.97}
.cbm-btn:focus-visible{outline:2px solid ${accent};outline-offset:2px}
@media (hover: hover) and (pointer: fine){
  .cbm-row:hover{border-color:${accent} !important;background:${wash} !important;box-shadow:0 10px 22px -14px rgba(26,26,46,0.45)}
  .cbm-x:hover,.cbm-back:hover{background:rgba(255,255,255,0.14) !important;border-color:rgba(255,255,255,0.4) !important;color:#fff !important}
  .cbm-btn:not(:disabled):hover{filter:brightness(1.06)}
}
.cbm-head > *:not(svg){position:relative;z-index:1}
.cbm-list{overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;scrollbar-width:thin;scrollbar-color:${accent}88 transparent}
@media (prefers-reduced-motion: reduce){
  .cbm-row,.cbm-x,.cbm-back,.cbm-btn,.cbm-search,.cbm-input{transition:none}
  .cbm-x:active,.cbm-back:active,.cbm-btn:not(:disabled):active{scale:1}
}`;

  return (
    <div className={closing ? "ui-overlay-out" : "ui-overlay-in"} inert={closing || undefined} onClick={close}
      style={{ position: "fixed", inset: 0, zIndex: 10500, background: "rgba(10,10,20,0.78)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <style>{css}</style>
      <div role="dialog" aria-modal="true" aria-label="Copy a build"
        className={(closing ? "ui-pop-out" : "ui-spring-in") + " ui-press-scope"} onClick={(e) => e.stopPropagation()}
        style={{ width: "min(660px, 100%)", maxHeight: "86vh", backgroundColor: ground, backgroundImage: groundArt, borderRadius: 18, border: `1px solid ${accent}55`, display: "flex", flexDirection: "column", overflow: "hidden", boxShadow: "0 30px 80px -20px rgba(0,0,0,0.7)" }}>
        {/* ink head with the gold on it, as on Event Info's cards */}
        <div className="cbm-head" style={{ background: headFill, borderBottom: `1px solid ${accent}38`, padding: "16px 20px", display: "flex", alignItems: "center", gap: 12, flexShrink: 0, position: "relative", overflow: "hidden" }}>
          {/* the heading bars' drifting waves, held still: gold, violet and rose folds fading out under the title */}
          <svg aria-hidden="true" focusable="false" viewBox="0 0 400 64" preserveAspectRatio="none"
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", WebkitMaskImage: "linear-gradient(90deg,transparent 0%,transparent 30%,rgba(0,0,0,.55) 62%,#000 100%)", maskImage: "linear-gradient(90deg,transparent 0%,transparent 30%,rgba(0,0,0,.55) 62%,#000 100%)" }}>
            <path d="M0 40 C66 29 134 29 200 40 C266 51 334 51 400 40 L400 64 L0 64 Z" fill={accent} fillOpacity=".18" />
            <path d="M0 50 C66 40 134 40 200 50 C266 60 334 60 400 50 L400 64 L0 64 Z" fill="#7C5CD6" fillOpacity=".28" />
            <path d="M0 32 C66 20 134 20 200 32 C266 44 334 44 400 32 L400 64 L0 64 Z" fill="#D69E8C" fillOpacity=".15" />
          </svg>
          {pickedClient && (
            <button type="button" className="cbm-back" onClick={back} aria-label="Back to search"
              style={{ width: 32, height: 32, borderRadius: 10, border: "1px solid rgba(255,255,255,0.2)", background: "transparent", color: "rgba(245,241,231,0.85)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <span style={{ display: "flex", transform: "rotate(90deg)" }}><IconChevron size={14} /></span>
            </button>
          )}
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontFamily: "'Playfair Display',Georgia,serif", fontSize: 17, fontWeight: 600, color: "#F5F1E7", letterSpacing: 0.1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {isOwn ? "Copy from this deal" : pickedClient ? `Copy from ${pickedClient.name || "client"}` : "Copy a build"}
            </div>
            <div style={{ fontSize: 10.5, color: "rgba(201,169,110,0.85)", marginTop: 3 }}>
              {isOwn ? "Into another function of this deal, or a new one" : pickedClient ? "Tick the functions to bring over" : "From this deal or another client's"}
            </div>
          </div>
          <button type="button" className="cbm-x" onClick={close} aria-label="Close"
            style={{ width: 32, height: 32, borderRadius: 10, border: "1px solid rgba(255,255,255,0.2)", background: "transparent", color: "rgba(245,241,231,0.85)", cursor: "pointer", fontSize: 14, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>✕</button>
        </div>

        {!pickedClient ? (
          <>
            <div style={{ padding: "14px 20px 10px", flexShrink: 0 }}>
              <div style={{ position: "relative" }}>
                <span aria-hidden="true" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", display: "flex", color: muted, pointerEvents: "none" }}><IconSearch size={14} /></span>
                <input className="cbm-search" value={q} onChange={(e) => setQ(e.target.value)} autoFocus placeholder="Search by client name, phone or venue…"
                  style={{ ...fieldBase, paddingLeft: 36, border: `1px solid ${hair}` }} />
              </div>
              <div style={{ fontSize: 10.5, color: muted, marginTop: 8 }}>
                {candidates.length === 0 ? "No matches" : `${others.list.length}${others.list.length === 40 ? "+" : ""} other deal${others.list.length === 1 ? "" : "s"} with a saved build${others.own ? " · this deal first" : ""}`}
              </div>
            </div>
            <div className="cbm-list" style={{ padding: "2px 20px 18px", flex: 1, minHeight: 0 }}>
              {candidates.length === 0 ? (
                <div style={{ padding: "28px 10px", textAlign: "center", color: muted, fontSize: 12, borderRadius: 12, border: `1px dashed ${hair}` }}>
                  No matching deals with a saved build.
                </div>
              ) : candidates.map((c) => {
                const nFns = Math.max(1, (c.functions || []).length);
                const mine = !!c._own;
                return (
                  <div key={c.id} className="cbm-item" style={{ marginBottom: 8 }}>
                    <div className="cbm-row" role="button" tabIndex={0} onClick={() => openClient(c)}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openClient(c); } }}
                      style={{ padding: "10px 12px", borderRadius: 12, cursor: "pointer", border: `1px solid ${hair}`, background: cardBg || field, display: "flex", alignItems: "center", gap: 12 }}>
                      <div aria-hidden="true" style={{ width: 36, height: 36, borderRadius: 11, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'Playfair Display',Georgia,serif", fontSize: 15, fontWeight: 600, color: gold, background: wash, border: `1px solid ${accent}44` }}>{initial(c.name)}</div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: textP || ink, display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.name || "—"}</span>
                          {mine && <span style={{ flexShrink: 0, fontSize: 9.5, fontWeight: 700, padding: "2px 7px", borderRadius: 999, background: isDark ? "rgba(16,185,129,0.18)" : "rgba(5,150,105,0.1)", color: "#059669" }}>This deal</span>}
                        </div>
                        <div style={{ fontSize: 11, color: muted, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.venue || "—"} · {fmtDate(c.eventDate)}</div>
                      </div>
                      <div style={{ fontSize: 10, fontWeight: 700, color: gold, flexShrink: 0, padding: "3px 9px", borderRadius: 999, border: `1px solid ${accent}55`, background: wash }}>
                        {nFns} fn{nFns === 1 ? "" : "s"}
                      </div>
                      <span aria-hidden="true" style={{ display: "flex", color: muted, transform: "rotate(-90deg)", flexShrink: 0 }}><IconChevron size={12} /></span>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <>
            <div className="cbm-list" style={{ padding: "0 20px 16px", flex: 1, minHeight: 0 }}>
              <div style={{ fontSize: 11.5, color: muted, margin: "14px 0 10px", lineHeight: 1.5 }}>
                {isOwn
                  ? "Only the zones and elements get copied. Put each copy into another function of this deal (one with a build has it replaced), or make it a new function with a type this deal doesn't have."
                  : dealTargets.length > 0
                    ? "Only the zones and elements get copied. Put each one into a function of this deal (one with a build has it replaced), or make it a new function with its own date, venue and shift."
                    : "Only the zones and elements get copied. Give each function its own date, venue and shift for this deal."}
              </div>
              {fns.map((f, idx) => {
                const build = session?.fnSnapshots?.[idx];
                const hasData = fnSnapHasData(build);
                const totalInfo = session?.fnTotals?.[idx];
                const checked = !!picks[idx];
                const label = (f.type && String(f.type).trim()) || `Function ${idx + 1}`;
                const sameType = isSameType(idx);
                const claimsCurrent = checked && idx === claimedIdx;
                const p = picks[idx];
                return (
                  <div key={idx} style={{ borderRadius: 12, border: `1px solid ${checked ? accent : hair}`, background: checked ? wash : (cardBg || field), marginBottom: 9, overflow: "hidden", transition: "border-color .2s ease, background-color .2s ease" }}>
                    <div className={hasData ? "cbm-row" : undefined} role="checkbox" aria-checked={checked} aria-disabled={!hasData} tabIndex={hasData ? 0 : -1}
                      onClick={() => hasData && togglePick(idx)}
                      onKeyDown={(e) => { if (hasData && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); togglePick(idx); } }}
                      style={{ padding: "11px 12px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, cursor: hasData ? "pointer" : "not-allowed", opacity: hasData ? 1 : 0.5, border: "none" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0 }}>
                        <span aria-hidden="true" style={{ width: 18, height: 18, borderRadius: 6, flexShrink: 0, border: `1.5px solid ${checked ? accent : muted}`, background: checked ? accent : "transparent", display: "flex", alignItems: "center", justifyContent: "center", transition: "background-color .2s ease, border-color .2s ease" }}>
                          {checked && <svg width="11" height="11" viewBox="0 0 13 13" fill="none"><path d="M2.5 6.8 5.3 9.5 10.5 3.8" stroke="#1a1a2e" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>}
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: textP || ink, display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                            {label}
                            {sameType && <span style={{ fontSize: 9.5, fontWeight: 700, padding: "2px 7px", borderRadius: 999, background: isDark ? "rgba(16,185,129,0.18)" : "rgba(5,150,105,0.1)", color: "#059669" }}>Same type as this session</span>}
                          </div>
                          <div style={{ fontSize: 11, color: muted, marginTop: 2 }}>{fmtDate(f.date)}{f.shift ? ` · ${f.shift}` : ""} · {f.venue || "—"}</div>
                        </div>
                      </div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: hasData ? "#059669" : muted, flexShrink: 0, textAlign: "right" }}>
                        {hasData ? (totalInfo ? `₹${Math.round(totalInfo.total).toLocaleString("en-IN")}${totalInfo.tier ? ` · ${totalInfo.tier}` : ""}` : "has a build") : "no build saved"}
                      </div>
                    </div>
                    {/* Claims the current session's slot: same event type, so the date/venue/shift
                        already set in Event Info apply as-is — nothing to ask, no new pill. A second
                        same-type pick (or any different-type one) still needs its own date/venue,
                        since only one ticked function can land in the slot already open here. */}
                    {claimsCurrent ? (
                      <div className="ui-reveal-soft" style={{ padding: "0 12px 12px 41px", fontSize: 11, color: "#059669", lineHeight: 1.5 }}>
                        ↳ Loads directly into this session — keeps its current date, venue and shift. No new function is created.
                      </div>
                    ) : checked && (<>
                      {targetsFor(idx).length > 0 && (
                        <div className="ui-reveal-soft" style={{ padding: "2px 12px 10px" }}>
                          <div style={eyebrow}>Copy into</div>
                          <div role="radiogroup" aria-label="Copy into" style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
                            {[...targetsFor(idx).map(({ i: t, f: tf, hasBuild: hasB }) => ({ key: t, label: fnName(tf, t), sub: [fmtDate(tf.date), tf.shift, ...(hasB ? ["has a build"] : [])].filter((x) => x && x !== "—").join(" · "), taken: targetTakenBy(t, idx) })),
                              { key: "new", label: "New function", sub: "", taken: false }].map((o) => {
                              const on = intoOf(idx) === o.key;
                              return (
                                <button key={o.key} type="button" role="radio" aria-checked={on} disabled={o.taken} className="cbm-btn"
                                  title={o.taken ? "Another copy is already going here" : undefined}
                                  onClick={() => setPickField(idx, "into", o.key)}
                                  style={{ minHeight: 34, padding: "6px 12px", borderRadius: 999, border: `1px solid ${on ? accent : hair}`, background: on ? accent : (cardBg || field), color: on ? "#1a1a2e" : (textP || ink), fontSize: 12, fontWeight: on ? 700 : 600, cursor: o.taken ? "not-allowed" : "pointer", opacity: o.taken ? 0.45 : 1, display: "inline-flex", alignItems: "baseline", gap: 6, fontFamily: "inherit" }}>
                                  {o.label}{o.sub && <span style={{ fontSize: 10.5, fontWeight: 500, opacity: 0.75 }}>{o.sub}</span>}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                      {intoOf(idx) !== "new" ? (
                        dealTargets[intoOf(idx)]?.hasBuild ? (
                          <div className="ui-reveal-soft" style={{ padding: "0 12px 12px 12px", fontSize: 11, color: isDark ? "#F5C46B" : "#B45309", lineHeight: 1.5 }}>
                            ↳ Replaces the build already on {fnName(own.functions[intoOf(idx)], intoOf(idx))} - it keeps its date, venue and shift. You'll be asked to confirm.
                          </div>
                        ) : (
                          <div className="ui-reveal-soft" style={{ padding: "0 12px 12px 12px", fontSize: 11, color: "#059669", lineHeight: 1.5 }}>
                            ↳ Goes into {fnName(own.functions[intoOf(idx)], intoOf(idx))} - keeps the date, venue and shift set in Event Info. No new function is created.
                          </div>
                        )
                      ) : (
                      <div className="ui-reveal-soft" style={{ padding: "2px 12px 14px", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
                        {typeInfo[idx]?.ask && (
                          <div style={{ gridColumn: "1 / -1" }}>
                            <div style={eyebrow}>Function type <span style={{ color: "#DC2626" }}>*</span></div>
                            <ThemedSelect ariaLabel="Function type" value={p.type || ""} onChange={(v) => setPickField(idx, "type", v)}
                              options={typeOptions.filter((t) => !takenTypes.some((x) => typeKey(x) === typeKey(t)))}
                              placeholder="Select function type" zIndex={11000} accent={accent} isDark={isDark} textP={textP} textM={muted}
                              triggerStyle={{ ...fieldBase, border: `1px solid ${typeInfo[idx].error ? "#F87171" : hair}` }} />
                            {typeInfo[idx].error && <div role="alert" style={{ fontSize: 11, color: "#DC2626", marginTop: 5 }}>{typeInfo[idx].error}</div>}
                          </div>
                        )}
                        <div>
                          <div style={eyebrow}>Date <span style={{ color: "#DC2626" }}>*</span></div>
                          <input className="cbm-input" type="date" min={localToday()} value={p.date} onChange={(e) => setPickField(idx, "date", e.target.value)}
                            title={isPastFunction(p.date) ? "Past dates can't be picked" : undefined}
                            style={{ ...fieldBase, border: `1px solid ${p.date && !isPastFunction(p.date) ? hair : "#F87171"}` }} />
                        </div>
                        <div>
                          <div style={eyebrow}>Shift <span style={{ color: "#DC2626" }}>*</span></div>
                          <ThemedSelect ariaLabel="Shift" value={p.shift || ""} onChange={(v) => setPickField(idx, "shift", v)} options={CLIENT_SHIFTS_DD}
                            placeholder="Select shift" zIndex={11000} accent={accent} isDark={isDark} textP={textP} textM={muted}
                            triggerStyle={{ ...fieldBase, border: `1px solid ${p.shift ? hair : "#F87171"}` }} />
                        </div>
                        <div style={{ gridColumn: "1 / -1" }}>
                          <div style={eyebrow}>Venue <span style={{ color: "#DC2626" }}>*</span></div>
                          <VenueSearchSelect
                            value={p.venue} valueLabel={p.venue === "Others" ? "Others (type custom)" : p.venue}
                            groups={venueGroups} zIndex={11000} accent={accent} isDark={isDark} textP={textP} textM={muted}
                            inputStyle={{ ...fieldBase, border: `1px solid ${venueFilled(p) ? hair : "#F87171"}` }}
                            onPick={(v) => setPickField(idx, "venue", v)}
                            onOther={() => setPicks((all) => ({ ...all, [idx]: { ...(all[idx] || {}), venue: "Others", venueOther: all[idx]?.venueOther || "" } }))}
                          />
                          {p.venue === "Others" && (
                            <input className="cbm-input" value={p.venueOther || ""} onChange={(e) => setPickField(idx, "venueOther", e.target.value)} placeholder="Venue name"
                              style={{ ...fieldBase, marginTop: 8, border: `1px solid ${(p.venueOther || "").trim() ? hair : "#F87171"}` }} />
                          )}
                        </div>
                      </div>
                      )}
                    </>)}
                  </div>
                );
              })}
            </div>
            <div style={{ padding: "13px 20px", borderTop: `1px solid ${hair}`, display: "flex", alignItems: "center", gap: 10, flexShrink: 0, background: isDark ? "rgba(15,15,26,0.82)" : "rgba(255,254,251,0.82)" }}>
              <div style={{ flex: 1, fontSize: 11, color: muted }}>
                {pickedIdxs.length === 0 ? "Nothing ticked yet" : allFilled ? "Ready to copy" : "Fill the red fields to continue"}
              </div>
              <button type="button" className="cbm-btn" onClick={close} style={{ padding: "9px 16px", borderRadius: 10, border: `1px solid ${hair}`, background: "transparent", color: muted, fontSize: 12.5, fontWeight: 600, cursor: "pointer" }}>Cancel</button>
              <button type="button" className="cbm-btn" onClick={doCopy} disabled={!allFilled}
                style={{ padding: "9px 20px", borderRadius: 10, border: "none", background: allFilled ? accent : hair, color: allFilled ? "#1a1a2e" : muted, fontSize: 12.5, fontWeight: 700, cursor: allFilled ? "pointer" : "not-allowed" }}>
                Copy {pickedIdxs.length || ""} function{pickedIdxs.length === 1 ? "" : "s"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
