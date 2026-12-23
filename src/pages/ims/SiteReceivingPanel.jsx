import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { truckManifest, incomingTransfersFor, hasUnmigratedLegacyTrucks, tripsOf, trucksForFn, tripFnOf, fnLabelOf, truckOrderOf, sameDayTripGroup } from "../../lib/ims/eventTrucks";
import { loadPdfLibs, loadPdfLogosOnce, isStaleChunk, reloadForUpdate } from "../../lib/ims/deptBookPdf";
import { challanLinesOfTrip, challanToolsOfTrip, truckSenderText } from "../../lib/ims/challanPdf";
import { LOGO_BOX } from "../../lib/studio/brand.js";
import { FLAG_REASONS, receivingOf, setItemReceiptPatch, clearItemReceiptPatch, setTransferReceiptPatch } from "../../lib/ims/receiving";
import { mergeNeedByItem, mergeTruckLinesByItem, mergedReceipt, receiptSplit } from "../../lib/ims/receivingMerge";
import { catToDept as sharedCatToDept, DEPTS } from "../../lib/ims/deptClassify";
import { actualsLockState } from "../../lib/ims/actualsLock";
import { hasTabPerm } from "../../lib/ims/tabAccess";
import useFixedVenueSettings from "../../lib/ims/useFixedVenueSettings";
import { atVenueOfEvent } from "../../lib/ims/atVenue";
import { truckLines, printTransferChallan } from "../../lib/ims/transferTrucks";
import { buildFabricGroups, fabricStandingOf } from "../../lib/ims/fabricGroups";
import { platformPullPlansByFn, PLATFORM_MATERIAL_LABEL } from "../../lib/ims/platformEngine";
import { expandPlatformLoadList, platformLoadMode } from "../../lib/ims/platformLoadRows";
import { scopeLineToFn, qtyMapsOfFn } from "../../lib/ims/siteFunctionScope";
import { isStandingPart } from "../../lib/repeatGuard.js";
import { makeEventPlans } from "../../lib/ims/eventPlans";
import { buildLiveFloralPlan } from "../../lib/ims/liveFloralPlan";
import { truckKeyOf, mappedStockRowsOf, blockedGroupedFor, blockedFlatFor, loadSplitOf, mergeLegacyTrucks, tripChallanRows, mergeAtVenueRows } from "../../lib/ims/deptLoadList";
import { choiceNotesForRows } from "../../lib/ims/elementPlan";
import { carpetNotesForRows } from "../../lib/ims/carpetPlan";
import { rowMatchesQuery, statusWords } from "../../lib/ims/receivingSearch";
import ClickablePhoto from "../../components/shared/ClickablePhoto.jsx"; // tap a thumbnail for the full photo

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
// A figure as the supervisor counts it. Two ways a line ends up "in pieces": its own unit already is "pc" (Platform once its
// event has moved to real piece loading, owner ask 2026-11-28 - see platformLoadMode/expandPlatformLoadList in build() below),
// or `perPiece` converts a still-pooled sqft line made of one piece size (Platform 8x4, loaded/kept as sqft underneath). A part
// piece shows one decimal (51 sqft of 32 sqft pieces = 1.6 pc).
const qtyText = (q, line) => {
  const per = Number(line?.perPiece) || 0;
  if (per > 0) return `${Math.round(((Number(q) || 0) / per) * 10) / 10} pc`;
  return `${r2(q)}${line?.unit ? ` ${line.unit}` : ""}`;
};

// The "how many arrived" box: what is typed stays in the box until Enter or leaving it, then saves once (owner's QA audit
// 2026-11-26: clearing the box saved "no figure" and snapped back to the planned one, so backspacing 10 and typing 3 gave 103,
// and every keystroke wrote the whole event). Empty on leaving = back to the expected figure.
// Saves only what this person actually typed (a re-test finding: focusing the box and leaving it without typing saved the old figure
// over a newer one that had come in meanwhile - another supervisor's receipt, or a trip dispatched). Escape cancels, never saves.
function GotBox({ value, onCommit, className }) {
  const [draft, setDraft] = useState(String(value ?? ""));
  const editing = useRef(false);
  const dirty = useRef(false);
  const cancel = useRef(false);
  useEffect(() => { if (!editing.current) setDraft(String(value ?? "")); }, [value]);
  const commit = () => {
    editing.current = false;
    const typed = dirty.current, cancelled = cancel.current;
    dirty.current = false; cancel.current = false;
    if (cancelled || !typed) { setDraft(String(value ?? "")); return; }
    const v = draft.trim();
    if (v === String(value ?? "")) return;
    onCommit(v === "" ? null : Math.max(0, Number(v) || 0));
  };
  return (
    <input type="number" min="0" inputMode="numeric" value={draft} aria-label="Pieces arrived"
      onFocus={() => { editing.current = true; dirty.current = false; cancel.current = false; }}
      onChange={(e) => { dirty.current = true; setDraft(e.target.value); }} onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { cancel.current = true; e.currentTarget.blur(); } }}
      className={className} />
  );
}

// The Flag note field, with an optional 🎤 dictation button (owner ask, 2026-11-28) — a site
// supervisor typing a damage/shortage note one-handed, phone in the other, is the exact case voice
// input is for. Browser-native (SpeechRecognition/webkitSpeechRecognition) — no server, no extra
// dependency; the button simply doesn't render where the API isn't available (Safari/Firefox today),
// same as GotBox above's own commit-on-blur pattern, so a half-finished dictation or a stray blur
// mid-listen never loses what was already said - only ever appends onto the current draft.
function NoteField({ value, onCommit, placeholder, className }) {
  const [draft, setDraft] = useState(String(value ?? ""));
  const [listening, setListening] = useState(false);
  const editing = useRef(false);
  const dirty = useRef(false);
  const recogRef = useRef(null);
  // toggleMic's onresult closure is created once per mic tap and otherwise would hold the `draft`/
  // `onCommit` from that render forever - a flag-reason chip tap, a Got-count edit or "Clear this
  // flag" landing WHILE dictation is still listening would have its own onCommit call overwritten by
  // dictation's stale one once the result finally arrives (found during regression review). Reading
  // through refs instead means the committed text always lands on top of whatever is current.
  const draftRef = useRef(draft);
  const commitRef = useRef(onCommit);
  useEffect(() => { draftRef.current = draft; commitRef.current = onCommit; });
  useEffect(() => { if (!editing.current) setDraft(String(value ?? "")); }, [value]);
  const commit = () => {
    editing.current = false;
    if (!dirty.current) return;
    dirty.current = false;
    if (draft === String(value ?? "")) return;
    onCommit(draft);
  };
  const Recognition = typeof window !== "undefined" ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
  const toggleMic = () => {
    if (!Recognition) return;
    if (listening) { recogRef.current?.stop(); return; }
    const r = new Recognition();
    r.lang = "en-IN"; r.interimResults = false; r.continuous = false;
    r.onresult = (e) => {
      const said = Array.from(e.results).map((res) => res[0]?.transcript || "").join(" ").trim();
      if (!said) return;
      // Commits immediately, same as hitting Enter — a supervisor tapping away to the next trip (or
      // closing the panel) right after speaking must not lose what was just said waiting for a manual
      // blur that may never come (found live during regression review: the dictated text showed on
      // screen but nothing was ever saved unless the field was separately tapped into and back out of).
      // Reads draftRef/commitRef (not the closed-over draft/onCommit) so a flag/got change made while
      // dictation was still listening is never clobbered by this call landing on top of it afterward.
      const d = draftRef.current.trim();
      const next = d ? d + " " + said : said;
      setDraft(next);
      editing.current = false;
      dirty.current = false;
      commitRef.current(next);
    };
    r.onend = () => { setListening(false); editing.current = false; };
    r.onerror = () => { setListening(false); editing.current = false; };
    recogRef.current = r;
    try {
      r.start();
      setListening(true);
      editing.current = true;
    } catch {
      // A denied mic permission or an insecure (non-HTTPS) context can throw synchronously here —
      // without this, the button was left stuck reading "Stop dictating" forever with nothing listening.
      recogRef.current = null;
    }
  };
  // abort(), not stop() — stop() still asks the API to deliver whatever it already has, which can fire
  // onresult (and call onCommit) after this field has already unmounted.
  useEffect(() => () => recogRef.current?.abort(), []);
  return (
    <div className="flex items-center gap-1.5">
      <input value={draft} aria-label={placeholder} placeholder={placeholder}
        onFocus={() => { editing.current = true; }}
        onChange={(e) => { dirty.current = true; setDraft(e.target.value); }}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
        className={className} />
      {Recognition && (
        <button type="button" onClick={toggleMic} title={listening ? "Stop dictating" : "Dictate note"}
          aria-label={listening ? "Stop dictating" : "Dictate note"}
          className={"shrink-0 h-7 w-7 rounded-full flex items-center justify-center text-[12px] " + (listening ? "bg-red-100 text-red-600 animate-pulse" : "bg-gray-100 text-gray-500 hover:bg-gray-200")}>
          🎤
        </button>
      )}
    </div>
  );
}

const TRIP_LABEL = { loading: "Loading", dispatched: "Dispatched", "at-site": "At site", returned: "Returned" };

const DEPT_ICON = { Furniture: "🛋️", Floral: "🌸", Structure: "🏛️", Tenting: "⛺", Transport: "🚚", Lighting: "💡", Fabric: "🧵", Others: "📦" };

// Receiving, as a flat list of ITEMS (owner ask 2026-11-24: a supervisor checking something in
// thinks "where's my X", not "what's on truck 3") — each row carries its own truck/driver inline, with
// a one-tap call, instead of the old truck-grouped accordion cards. Per-item confirm/flag replaces the
// old whole-truck "Arrived as planned" button entirely — that one used to mark every department on a
// truck arrived in a single tap, which a dept head filtering to their own department could trigger by
// accident for departments they'd never actually looked at.
export default function SiteReceivingPanel({ sel, setEventOrders, inventory, eventOrders, authUser, mode, settings, trussInv, blocks = {}, rcItems = [], rateCardCategories = [], onlyFns = null, startFn = null }) {
  const [flaggingKey, setFlaggingKey] = useState(null); // `${truckId}|${dept}|${key}` currently showing its issue panel
  const [challanPdfBusy, setChallanPdfBusy] = useState(null); // the (truck,trip) id currently building its PDF
  // "all" (default) or one department — a supervisor checking in a truck usually cares about every
  // department on it, but a dept head who only wants to confirm THEIR OWN pieces arrived (owner ask
  // 2026-11-24) needs to cut the noise of every other department's lines on the same shared truck.
  const [deptFilter, setDeptFilter] = useState("all");
  // the search box above the list (lib/ims/receivingSearch): item, department, truck number, driver, note or state ("short")
  const [query, setQuery] = useState("");
  // another event opened: start with no search (a leftover query would hide its rows for no visible reason)
  useEffect(() => { setQuery(""); }, [sel?.id]);
  // One function of the booking, or all (owner ask 2026-11-27: function-wise like Planning - one client at Exotica on the 27th and
  // Pushpanjali on the 28th). Held per event, so opening another event starts at All.
  const [fnPick, setFnPick] = useState({ id: null, fi: "all" });
  // the function of the calendar date the event was opened from (SiteSupervisorTab startFn) - opening the 28th shows the 28th's function
  useEffect(() => { if (sel?.id && startFn != null) setFnPick({ id: sel.id, fi: startFn }); }, [sel?.id, startFn]);
  const fnsOfSel = Array.isArray(sel?.functionsDetail) ? sel.functionsDetail : [];
  // onlyFns: a logged-in site supervisor's own functions (SiteSupervisorTab myFns) - no All, no other function; null = every function
  const allowedFns = Array.isArray(onlyFns) ? onlyFns.filter((i) => fnsOfSel[i] || (i === 0 && !fnsOfSel.length)) : null;
  const picked = fnPick.id === sel?.id && fnPick.fi !== "all" && fnsOfSel[fnPick.fi] ? fnPick.fi : "all";
  const fnSel = allowedFns && fnsOfSel.length > 1
    ? (allowedFns.includes(picked) ? picked : (allowedFns[0] ?? "all"))
    : picked;
  // ── WHAT SHOULD COME: THE VERY LIST PLANNING LOADS FROM ── (owner's QA audit 2026-11-26)
  // Each department's to-load list is built by lib/ims/deptLoadList - the code Dept Ops itself runs (Deal Check's department
  // snapshot: kits as shell + this department's parts, recipe parts, Floral's mapped artificial items worked out live, Fabric
  // folded per colour, platform / carpet / print / truss lines, less what stands at the venue) - and keyed by the same truck keys.
  // It used to be worked out here from Studio's functions list instead, which disagreed with Planning in many ways (summed
  // functions where Planning loads the peak, kits within kits, platform lines missing, mapped items "need 0", a kit part counted
  // twice, the wrong department chip).
  const catDeptCfg = (settings && settings.categoryDepartments && typeof settings.categoryDepartments === "object") ? settings.categoryDepartments : {};
  const catToDept = (cat) => sharedCatToDept(cat, catDeptCfg);
  const fvSettings = useFixedVenueSettings(settings);
  const atVenueOf = useMemo(() => atVenueOfEvent(sel, fvSettings, inventory, eventOrders), [sel, fvSettings, inventory, eventOrders]);
  const liveFloral = useMemo(() => {
    if (!sel) return null;
    try { return buildLiveFloralPlan(sel.functionsDetail, { settings: settings || {}, rcItems, rateCardCategories, inventory }); } catch { return null; }
  }, [sel, settings, rcItems, rateCardCategories, inventory]);
  const plans = useMemo(() => {
   // fi: null = the whole event, else one function (its own needs, its own venue's standing stock, its own fabric / platform parts)
   const build = (fi) => {
    const fd = fi == null ? null : (Array.isArray(sel?.functionsDetail) ? sel.functionsDetail[fi] : null);
    const fnMaps = fd ? qtyMapsOfFn(fd, inventory) : null;
    // keeps .repeatBacked, which loadSplitOf reads for Repeat platform / carpet floors (review 2026-11-27)
    const atVenueUse = fd?.venue ? Object.assign((it) => atVenueOf({ ...it, venue: fd.venue }), { repeatBacked: atVenueOf.repeatBacked }) : atVenueOf;
    const need = new Map(); // `${dept}|${truckKey}` -> { dept, key, qty, label, photo, unit, invId }
    let atVenue = [];
    const flatByDept = new Map();
    let fabricGroups = [];
    let fabricGroupsAll = [];
    if (!sel) return { need, atVenue, fabricGroups, trucks: [], flatByDept };
    let pl = null;
    try { pl = makeEventPlans({ sel, inventory, blocks, eventOrders, settings, trussInv }); } catch (e) { console.error("[site-receiving] plans:", e); }
    // Planning's Fabric block (Liza / Velvet / Wall Masking, colour photo, total, zones) - shown on top, no money.
    try {
      const fnsF = Array.isArray(sel?.functionsDetail) ? sel.functionsDetail : [];
      const fabArgs = { entries: pl ? pl.fabricEntriesOf() : [], lines: Array.isArray(sel?.deptInventory?.Fabric) ? sel.deptInventory.Fabric : [],
        fabricPlan: sel?.fabricPlan, stock: trussInv, multiFn: fnsF.length > 1, fnPalettes: pl ? pl.fabricPalettesOf() : null };
      fabricGroupsAll = buildFabricGroups(fabArgs).groups;
      fabricGroups = fd ? buildFabricGroups({ ...fabArgs, onlyFi: fi }).groups : fabricGroupsAll;
    } catch (e) { console.error("[site-receiving] fabric groups:", e); }
    let mapped = [];
    try { mapped = mappedStockRowsOf(liveFloral, sel, inventory); } catch { /* no live floral plan: none */ }
    const deptsHere = [...new Set([...DEPTS, ...Object.keys(sel?.deptInventory || {})])];
    const perDept = [];
    deptsHere.forEach((d) => {
      try {
        // trussZones: Dept Ops' own Truss plan edits reach the truss lines here too (lib/ims/trussPlanEdits)
        const grouped = blockedGroupedFor(d, { sel, inventory, blocks, catToDept, mappedStockRows: mapped, trussInv, trussZones: d === "Tenting" && pl ? pl.trussPlanOf() : null });
        if (!grouped.length) return;
        const flat = blockedFlatFor(grouped, d, { sel, trussInv, fabricEntriesOf: pl?.fabricEntriesOf, fabricPalettesOf: pl?.fabricPalettesOf });
        flatByDept.set(d, flat);
        // one function: its share of each line; a line no function can be tied to is the whole event's and shows in every function, as
        // on Planning's trips (never left out of every function's view)
        const ctxOf = (f2, j) => ({ fd: f2, fi: j, inventory, blocks, eventId: sel.id, fabricGroups: fabricGroupsAll, floralDetail: sel?.floralDetail, maps: j === fi ? fnMaps : qtyMapsOfFn(f2, inventory) });
        const fnsAll = Array.isArray(sel?.functionsDetail) ? sel.functionsDetail : [];
        const flatUse = fd ? flat.map((it) => scopeLineToFn(it, ctxOf(fd, fi)) || (fnsAll.some((f2, j) => j !== fi && scopeLineToFn(it, ctxOf(f2, j))) ? null : { ...it, anyFn: true })).filter(Boolean) : flat;
        const { load, atVenue: av } = loadSplitOf(flatUse, atVenueUse);
        // The design Planning chose for an overlay / cushion cover (Fabric) or a carpet floor (Tenting) - what is actually on the
        // truck - with the line's notes ("not decided yet ..."), as Planning's truck list and challan name it (owner's QA audit
        // 2026-11-26: Site still named sales' 1st choice).
        let choice = new Map();
        try {
          if (pl && d === "Fabric") choice = choiceNotesForRows(flat, pl.elementPlanOf().rows);
          else if (pl && d === "Tenting") choice = carpetNotesForRows(flat, pl.carpetPlanOf().rows);
        } catch { /* no plan for the choices: the line's own name */ }
        perDept.push({ d, load, av, choice });
      } catch (e) { console.error("[site-receiving] dept list", d, e); }
    });
    // the trucks as Planning reads them: the shared list with any department's older per-department trucks folded in - computed
    // here, before need is built below, because whether Platform is still one pooled sqft line or real "plat:<id>" piece lines
    // (platformLoadMode) depends on what's actually saved on THIS event's own trucks, and must be known before need is built
    let trucks = Array.isArray(sel.trucks) ? sel.trucks : [];
    try { trucks = mergeLegacyTrucks(sel, (d) => flatByDept.get(d) || []); } catch (e) { console.error("[site-receiving] legacy trucks:", e); }
    const platMode = platformLoadMode(trucks).mode;
    // Platform: the pieces to pull, as Planning's Inventory blocked list shows them (owner report 2026-11-27: Planning shows pieces, the
    // Site page only sqft). Still used as a note on the pooled line itself while this event's trucks haven't started loading
    // Platform in real pieces yet (platMode "pooled") - once they have (or the event is brand new, "pieces"/"mixed"), the pooled
    // row is expanded below into real "plat:<id>" rows instead, matching what the truck actually saved (owner ask 2026-11-28).
    const piecesOf = (it) => {
      if (!trussInv || !/^platform structure/i.test(String(it.sub || "").trim()) || !Array.isArray(it.parts)) return null;
      try {
        const by = new Map();
        platformPullPlansByFn(it.parts.filter((p) => !isStandingPart(p, atVenueOf.repeatBacked)), trussInv).forEach(({ plan }) => (plan?.pieces || []).forEach((p) => {
          const k = `${p.label}|${p.material}|${p.thicknessIn ?? ""}`;
          const cur = by.get(k) || { ...p, qty: 0 }; cur.qty += p.qty; by.set(k, cur);
        }));
        const list = [...by.values()].filter((p) => p.qty > 0);
        if (!list.length) return null;
        const sizes = [...new Set(list.map((p) => Number(p.sqftPerPiece) || 0))];
        return {
          text: list.map((p) => `${p.qty} pc ${p.label} ${PLATFORM_MATERIAL_LABEL[p.material] || p.material || ""}${p.thicknessIn ? ` ${p.thicknessIn}″` : ""}`.trim()).join(" · "),
          // one piece size: the line can be read in pieces (owner ask 2026-11-27: "need 4 pcs, not 128 sqft") - the truck still loads sqft
          perPiece: sizes.length === 1 && sizes[0] > 0 ? sizes[0] : null,
        };
      } catch { return null; }
    };
    perDept.forEach(({ d, load, av, choice }) => {
      const loadX = d === "Tenting" ? expandPlatformLoadList(load, trussInv, { repeatBacked: atVenueOf.repeatBacked, mode: platMode }) : load;
      loadX.forEach((it) => {
        const key = truckKeyOf(it);
        const pcs = piecesOf(it);
        const id = d + "|" + key;
        const cv = choice.get(it.id);
        const fresh = !need.has(id);
        const c = need.get(id) || { dept: d, key, qty: 0, label: cv?.name || it.name, photo: cv?.name ? (cv.photo || "") : (it.photo || ""), unit: it.qtyUnit || "", invId: it.invId || null,
          perPiece: pcs?.perPiece || null,
          notes: [...(cv?.notes || []).map((n) => n.text).filter(Boolean), ...(it.blockedOnly && it.partOfKit ? [`Part of ${it.partOfKit}`] : []), ...(pcs?.text ? [`Pieces: ${pcs.text}`] : []), ...(it.anyFn ? ["not tied to one function - the whole event's"] : []), ...(it.grandfathered ? ["Loaded here as sqft before piece loading started - kept as-is, not grown further"] : [])] };
        // the same line from another function: pieces only while every part is the same piece size
        if (!fresh && c.perPiece !== (pcs?.perPiece || null)) c.perPiece = null;
        c.qty += Number(it.qty) || 0;
        need.set(id, c);
      });
      av.forEach(({ it, a }) => atVenue.push({ dept: d, key: truckKeyOf(it), label: it.name, photo: it.photo || "", qty: Number(it.fullQty ?? it.qty) || 0, unit: it.qtyUnit || "", a }));
    });
    // ♻ Repeat zones' fabric (Liza / curtains / masking) is already standing at the venue: listed there, and its need line says how much
    // more is there besides what comes on the trucks (owner ask 2026-11-26: show the exact extra to bring)
    try {
      const standing = fabricStandingOf(fabricGroups);
      standing.forEach((s) => {
        atVenue.push({ dept: "Fabric", key: `fabric:${s.key}:repeat:${s.colour}`, label: s.label, photo: s.photo, qty: s.qty, unit: s.unit, a: { repeat: true, fixed: 0, foc: false, load: 0 } });
      });
      // per fabric and per colour: a colour line gets only its own colour's standing fabric; the no-colour line gets the fabric's whole
      const ck = (c) => String(c || "").trim().replace(/\s+/g, " ").toLowerCase();
      const repeatOf = (key, colour) => r2(standing.filter((s) => s.key === key && (colour == null || ck(s.colour) === ck(colour))).reduce((t, s) => t + s.qty, 0));
      need.forEach((n) => {
        if (n.dept !== "Fabric" || n.invId || !String(n.key).startsWith("nm:")) return;
        const label = String(n.label || "");
        const g = (fabricGroups || []).find((x) => label === x.label || label.startsWith(x.label + " - "));
        if (!g) return;
        const colour = label === g.label ? null : label.slice(g.label.length + 3);
        const rq = repeatOf(g.key, colour);
        if (rq > 0) n.notes = [...(n.notes || []), `Only the extra to bring - ${rq} ${g.unit} more already at the venue (♻ Repeat zones)`];
      });
    } catch (e) { console.error("[site-receiving] repeat fabric:", e); }
    // one row per item: the same item in several kits stood once each in the list (mergeAtVenueRows)
    atVenue = mergeAtVenueRows(atVenue);
    atVenue.sort((x, y) => String(x.label || "").localeCompare(String(y.label || "")));
    return { need, atVenue, fabricGroups, trucks, flatByDept };
   };
   const all = build(null);
   return { all, fn: fnSel === "all" ? null : build(fnSel) };
  }, [sel, inventory, blocks, eventOrders, settings, trussInv, liveFloral, atVenueOf, fnSel]); // eslint-disable-line react-hooks/exhaustive-deps
  const plan = plans.fn || plans.all;
  const planAll = plans.all;
  const fabricGroups = plan.fabricGroups;

  // one function picked: only the trips going to it (and trips with no destination, or one that no longer exists)
  const trucksShown = trucksForFn(plan.trucks, fnSel, Array.isArray(sel?.functionsDetail) ? sel.functionsDetail : []);
  const manifest = truckManifest(sel ? { ...sel, trucks: trucksShown } : sel, inventory, { trussInv });
  const transfers = incomingTransfersFor(eventOrders, sel?.id);
  const receiving = receivingOf(sel);
  // Flattened — every line carries its OWN truck back-reference, so the list is items-first; a
  // truck with nothing loaded contributes no rows to this (nothing to show "about" an empty truck
  // in an items list). allLines is the UNFILTERED flat list — used below for the top-level empty
  // check, which must still fire for an event whose only trucks are empty ones (regression review,
  // 2026-11-24: the old check read the grouped `manifest`, which still counts an empty truck as one
  // entry, so the panel rendered a blank page instead of either empty-state message).
  // one row per item: a kit's part ("inv:X@kit") and the same item loose fold together, per truck (lib/ims/receivingMerge)
  const allLines = mergeTruckLinesByItem(manifest.flatMap(({ truck, lines }) => lines.map((ln) => ({ ...ln, truck }))));
  const needM = mergeNeedByItem(plan.need);
  const needAllM = plans.fn ? mergeNeedByItem(planAll.need) : needM;
  // what has gone out for each `${dept}|${key}` on any truck, plus same-day reuse arriving from another event
  const loadedByKey = new Map();
  allLines.forEach((ln) => { const id = ln.dept + "|" + ln.key; loadedByKey.set(id, (loadedByKey.get(id) || 0) + Number(ln.planned || 0) + Number(ln.extra || 0)); });
  // Same-day reuse from another event never rides on one of THIS event's trucks - counted as arriving for its item.
  // Matched to the need line it covers: its own department and key, else the first need line with that inventory id in any
  // department or kit (a re-test finding: a kit part "inv:X@kit", or an item the other event filed elsewhere, never matched).
  transfers.forEach((t) => {
    if (!t.invId) return;
    let id = (t.fromDept || "") + "|inv:" + t.invId;
    if (!needM.has(id)) {
      const hit = [...needM.values()].find((n) => n.invId && String(n.invId) === String(t.invId));
      if (hit) id = hit.dept + "|" + hit.key;
    }
    loadedByKey.set(id, (loadedByKey.get(id) || 0) + (Number(t.qty) || 0));
  });
  const needOf = (dept, key) => needM.get(dept + "|" + key) || null;
  // a merged row's receipt: its truck lines' receipts together
  const receiptOf = (ln) => mergedReceipt(receiving.trucks[ln.truck?.id], ln.dept, ln.parts || [{ key: ln.key, gone: 0 }]);
  const atVenueRows = plan.atVenue;
  // In Planning's list but on no truck yet: its own "Not loaded" row - every kind of line (platform, carpet, print, recipe parts too).
  const missingItems = [...needM.values()].filter((n) => !(loadedByKey.get(n.dept + "|" + n.key) > 0))
    .map((n) => ({ invId: n.dept + "|" + n.key, qty: n.qty, unit: n.unit, perPiece: n.perPiece || null, dept: n.dept, label: n.label, photo: n.photo, notes: n.notes || [] }))
    .sort((a, b) => String(a.label || "").localeCompare(String(b.label || "")) || String(a.dept || "").localeCompare(String(b.dept || "")));

  const allDepts = [...new Set([...manifest.flatMap((m) => m.lines.map((l) => l.dept)), ...transfers.map((t) => t.fromDept), ...missingItems.map((m) => m.dept), ...atVenueRows.map((r) => r.dept)])].filter(Boolean).sort();
  // Falls back to "all" the instant the picked department doesn't exist on THIS event (switching to
  // a different event in the picker above doesn't remount this panel, so a stale filter from the
  // last event — one this event may not even have — would otherwise hide every item here with no
  // obvious reason why, same for a department's last line simply being removed while looking at it).
  const activeFilter = deptFilter === "all" || allDepts.includes(deptFilter) ? deptFilter : "all";
  const searching = query.trim().length > 0;
  const lineHit = (ln) => {
    if (!searching) return true;
    const nd = needOf(ln.dept, ln.key);
    const r = receiptOf(ln);
    return rowMatchesQuery(query, [ln.label, ln.dept, ln.truck?.vehicle, ln.truck?.driver, ln.truck?.phone, ...(nd?.notes || []),
      statusWords({ short: !!nd && nd.qty > (loadedByKey.get(ln.dept + "|" + ln.key) || 0), flagged: !!r.flag, arrived: r.got != null })]);
  };
  const flatLines = allLines
    .filter((ln) => activeFilter === "all" || ln.dept === activeFilter)
    .filter(lineHit)
    .filter((ln) => !plans.fn || needM.has(ln.dept + "|" + ln.key) || !needAllM.has(ln.dept + "|" + ln.key))
    .sort((a, b) => String(a.label || "").localeCompare(String(b.label || "")) || String(a.dept || "").localeCompare(String(b.dept || "")));
  const visibleTransfers = (activeFilter === "all" ? transfers : transfers.filter((t) => t.fromDept === activeFilter))
    .filter((t) => !searching || rowMatchesQuery(query, [t.name, t.fromEvent, t.fromDept, t.vehicle, t.driver, t.transferTruck?.vehicle, t.transferTruck?.driver, statusWords({ transfer: true })]));
  const visibleMissing = missingItems.filter((m) => activeFilter === "all" || m.dept === activeFilter)
    .filter((m) => !searching || rowMatchesQuery(query, [m.label, m.dept, ...(m.notes || []), statusWords({ missing: true, short: true })]));
  const visibleAtVenue = atVenueRows.filter((r) => activeFilter === "all" || r.dept === activeFilter)
    .filter((r) => !searching || rowMatchesQuery(query, [r.label, r.dept, "at venue already there standing"]));
  // Post-event actuals lock (lib/ims/actualsLock.js) — every write this panel makes is a receiving
  // actual, so once locked the whole panel is read-only.
  const lock = actualsLockState(sel, settings);

  // Build each patch from the freshest row INSIDE the updater (`e`, not the render-time `sel`) —
  // two supervisors (or a supervisor and a dept head's unrelated write) landing close together
  // must not let the later write silently revert the earlier one. Also re-checks the lock against
  // that same freshest row, so a realtime reopen/lock landing between render and this click is
  // honoured immediately rather than the render-time `lock` above.
  // Edit Access/per-user override, Admin → Users & Roles → Site tab — a standing permission,
  // separate from the actuals lock above (that's time-based and locks everyone equally once a
  // booking's done; this applies regardless of time).
  const canSiteEdit = hasTabPerm(authUser, settings, "ims", "site", "edit");
  const canSiteDel = hasTabPerm(authUser, settings, "ims", "site", "del");
  const write = (build) => setEventOrders((prev) => prev.map((e) => {
    if (e.id !== sel.id) return e;
    if (!canSiteEdit) return e;
    if (actualsLockState(e, settings).locked) return e;
    return { ...e, receiving: build(e) };
  }));
  // A merged row (lib/ims/receivingMerge) writes each of its truck lines: the count split over them, the flag / note on each.
  const setLine = (ln, patch) => write((e) => {
    const parts = ln.parts || [{ key: ln.key, gone: 0 }];
    const split = "got" in patch ? receiptSplit(parts, patch.got) : null;
    let rec = e.receiving;
    parts.forEach((p, i) => {
      const one = split ? { ...patch, got: split[i].got } : patch;
      rec = setItemReceiptPatch({ ...e, receiving: rec }, ln.truck.id, ln.dept, p.key, one, authUser?.name);
    });
    return rec;
  });
  const clearLine = (ln) => {
    if (!canSiteDel) return;
    write((e) => (ln.parts || [{ key: ln.key }]).reduce((rec, p) => clearItemReceiptPatch({ ...e, receiving: rec }, ln.truck.id, ln.dept, p.key, authUser?.name), e.receiving));
  };

  const flagKeyOf = (truckId, ln) => `${truckId}|${ln.dept}|${ln.key}`;
  // Only gates WRITE controls (confirm/flag/edit) — view-only things (reading a flag's reason) stay
  // usable on a locked event.
  const canEdit = mode === "actual" && !lock.locked && canSiteEdit;

  // Truck numbers as Planning gives them (sorted by the number in the id, else list order), so "Truck 2" is the same truck on both pages
  const truckNum = (() => { const nOf = truckOrderOf; return new Map([...plan.trucks].sort((x, y) => nOf(x.id) - nOf(y.id)).map((t, i) => [t.id, i + 1])); })();
  const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  // One truck can carry several of a day's functions (owner ask, 2026-12-02): every trip of this
  // truck sharing the clicked trip's own calendar day — via sameDayTripGroup, the SAME decision
  // Planning's own Dept Ops challan uses, so the two never disagree about what "same day" means.
  // A restricted site-supervisor login (`allowedFns` — this panel's own existing restriction) never
  // gets another function's page in the combined challan: a function-scoped trip outside it is
  // dropped, same as trucksForFn already keeps an "all functions" trip visible regardless of it.
  const challanGroupOf = (truckId, refTrip) => {
    const allTrips = tripsOf(plan.trucks.find((x) => x.id === truckId) || { id: truckId });
    const group = sameDayTripGroup(allTrips, refTrip, fnsOfSel);
    if (!allowedFns) return group;
    return group.filter((tr) => { const fi = tripFnOf(tr); return fi == null || allowedFns.includes(fi); });
  };
  // A truck's creation order within one event, resolved per-page below (an "all functions"/other-
  // booking page's own truck numbering is unrelated to this event's).
  const truckNumberIn = (eo, truckId) => {
    const trucks = Array.isArray(eo?.trucks) ? eo.trucks : [];
    const sorted = [...trucks].sort((a, b) => truckOrderOf(a?.id) - truckOrderOf(b?.id));
    const idx = sorted.findIndex((t) => t?.id === truckId);
    return idx >= 0 ? idx + 1 : 0;
  };
  // Every page a combined challan should show: this event's own same-day trips (challanGroupOf)
  // PLUS any OTHER sold booking sharing the same physical truck (by registration) on every candidate
  // day for this trip (owner ask, 2026-12-02/03) — the same cross-event matching Dept Ops' own
  // buttons use (crossEventPagesFor, lib/ims/eventTrucks), so the two can never disagree. Skipped
  // entirely for a function-restricted site-supervisor login (`allowedFns` set) — their own access
  // is scoped to specific functions of THIS event; another booking's details are out of scope for
  // that restriction to begin with, so this stays conservative rather than guessing at a wider rule.
  const combinedChallanPagesOf = (truck, refTrip) => {
    // The FULL truck (every trip), never the row's own `truck` — a function-picked view (or a
    // function-restricted site-supervisor login) hands this function a truck already narrowed to
    // just that function's own trips (`trucksShown = trucksForFn(plan.trucks, fnSel)`), which would
    // silently mis-number "Trip N" (and misplace a sibling same-day trip entirely) once more than
    // one function is in play (QA agent catch, 2026-12-02).
    const fullTruck = plan.trucks.find((x) => x.id === truck.id) || truck;
    const ownGroup = challanGroupOf(fullTruck.id, refTrip);
    const ownPages = ownGroup.map((tr) => ({ eo: sel, truck: fullTruck, trip: tr, own: true }));
    // this booking's own pages only, as Planning (owner ask 2026-12-05) - another booking's trip on the same vehicle is not added
    return ownPages;
  };
  const when = (Array.isArray(sel?.functionsDetail) ? sel.functionsDetail : []).map((f) => [f?.date, f?.venue].filter(Boolean).join(" · ")).filter(Boolean).join(" + ") || sel?.date || "-";
  // A trip's combined challan in a new window, as Planning prints it (item, department, qty), with the design Planning chose.
  const printChallan = (truck, pages, n) => {
    const w = window.open("", "_blank");
    if (!w) return;
    const pageHtml = (page, i) => {
      const otherTrips = tripsOf(page.truck);
      const tripN = otherTrips.findIndex((x) => x.id === page.trip.id) + 1;
      const truckN = page.own ? n : truckNumberIn(page.eo, page.truck.id);
      const fns = page.own ? fnsOfSel : (Array.isArray(page.eo?.functionsDetail) ? page.eo.functionsDetail : []);
      const fnTo = tripFnOf(page.trip);
      const toLabel = fnTo != null && fns[fnTo] ? fnLabelOf(fns[fnTo], fnTo) : (pages.length > 1 ? "All functions" : "");
      const rows = page.own ? tripChallanRows(page.trip, (d) => plan.flatByDept.get(d) || [], { trussInv }) : challanLinesOfTrip(page.trip, inventory, trussInv);
      const body = rows.map((it) => {
        const name = page.own ? (planAll.need.get(it.dept + "|" + it.key)?.label || it.name) : it.name;
        return `<tr><td>${esc(name)}${it.added ? ' <span style="font-size:11px;color:#92400e">(added, not in Build)</span>' : ""}</td><td>${esc(it.dept)}</td><td style="text-align:center">${it.qty}${it.extra ? ` + ${it.extra} extra` : ""}</td></tr>`;
      }).join("");
      const toolRows = (page.own ? Object.entries(page.trip?.tools || {}).flatMap(([d, m]) => Object.entries(m || {}).filter(([, q]) => Number(q) > 0).map(([nm, q]) => ({ dept: d, name: nm, qty: Number(q) }))) : challanToolsOfTrip(page.trip))
        .map((t) => `<tr><td>🛠️ ${esc(t.name)}</td><td>${esc(t.dept)}</td><td style="text-align:center">${t.qty}</td></tr>`).join("");
      // THIS page's own function's date/venue only, not every function the booking has (QA report,
      // 2026-12-02: a combined, one-day-at-a-time challan showed a booking's OTHER, unrelated dates
      // next to the one trip actually on this page). No single function ("All functions") keeps the
      // full summary — nothing more specific to narrow to.
      const fullWhen = page.own ? when : ((Array.isArray(page.eo?.functionsDetail) ? page.eo.functionsDetail : []).map((f) => [f?.date, f?.venue].filter(Boolean).join(" · ")).filter(Boolean).join(" + ") || page.eo?.date || "-");
      const eventWhen = (fnTo != null && fns[fnTo]) ? [String(fns[fnTo].date || "").slice(0, 10), fns[fnTo].venue].filter(Boolean).join(" · ") : fullWhen;
      const otherBooking = !page.own ? `<p style="color:#4f46e5;font-size:12px;"><b>↔ Same truck, different booking:</b> ${esc(page.eo?.clientName || "-")}</p>` : "";
      return `<div style="${i < pages.length - 1 ? "page-break-after: always;" : ""}">
        <h2>🚚 Ambria — Combined Challan · Truck ${truckN} · Trip ${tripN}</h2>
        ${otherBooking}
        <div style="background:#EEECFD;border-left:4px solid #4f46e5;border-radius:6px;padding:8px 12px;margin:8px 0 10px;">
          <div style="font-size:9.5px;font-weight:700;letter-spacing:0.5px;text-transform:uppercase;color:#4f46e5;">Event</div>
          <div style="font-size:16px;font-weight:700;color:#1e1b4b;">${esc(page.eo?.clientName || "-")} &nbsp;·&nbsp; ${esc(eventWhen)}</div>
        </div>
        <p>Vehicle: ${esc(page.truck.vehicle || "______")} &nbsp;|&nbsp; Driver: ${esc(page.truck.driver || "______")} &nbsp;|&nbsp; Phone: ${esc(page.truck.phone || "______")}</p>
        <p>${esc(truckSenderText(page.truck, " | "))}</p>
        ${toLabel ? `<p><b>Goes to: ${esc(toLabel)}</b></p>` : ""}
        <h4>Inventory on this trip — every department</h4>
        <table><tr><th>Item</th><th>Dept</th><th>Qty</th></tr>${body || '<tr><td colspan="3" style="text-align:center;color:#999">No items assigned to this trip</td></tr>'}</table>
        ${toolRows ? `<h4>Essentials / tools on this trip</h4><table><tr><th>Item</th><th>Dept</th><th>Qty</th></tr>${toolRows}</table>` : ""}
        <br><p>Dispatched by: _______________ &nbsp;&nbsp; Received by: _______________</p>
        <p>Date: ____________ &nbsp;&nbsp; Time: ____________</p>
      </div>`;
    };
    const titleSuffix = pages.length > 1 ? "" : ` · Trip ${tripsOf(pages[0]?.truck || truck).findIndex((x) => x.id === pages[0]?.trip?.id) + 1}`;
    w.document.write(`<html><head><title>Combined Challan — Truck ${n}${titleSuffix}</title><style>body{font-family:Arial;padding:24px;color:#111}table{width:100%;border-collapse:collapse;margin-top:8px}th,td{border:1px solid #ddd;padding:8px;font-size:13px}th{background:#f3f4f6;text-align:left}h2{color:#4f46e5;margin-bottom:2px}h4{margin:14px 0 0}@media print{button{display:none}}</style></head><body>
      ${pages.map(pageHtml).join("")}
      <button onclick="window.print()">🖨️ Print</button></body></html>`);
    w.document.close();
  };
  // The same combined, multi-page challan as a downloaded PDF — Planning's own Dept Ops card has had
  // this for a while; the Site page only ever had Print, so a supervisor without a nearby printer had
  // no way to save or share one (owner ask, 2026-12-02). Plain jsPDF text, same convention as every
  // other challan/actuals PDF in this app — its built-in font has no emoji, so icons are left out.
  const downloadChallanPdf = async (truck, pages, n) => {
    if (!sel || challanPdfBusy || !pages.length) return;
    const busyKey = truck.id + "|" + pages[0].trip.id;
    setChallanPdfBusy(busyKey);
    try {
      const [{ jsPDF }] = await loadPdfLibs();
      const pdf = new jsPDF({ unit: "pt", format: "a4" });
      const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight(), M = 40;
      const cx = { name: M + 6, dept: M + 300, qty: W - M - 6 };
      const logos = await loadPdfLogosOnce();

      pages.forEach((page, gi) => {
        if (gi > 0) pdf.addPage();
        let y = M;
        const room = (h) => { if (y + h > H - M) { pdf.addPage(); y = M; } };
        const row = (cells, { bold = false, fill = null, h = 20 } = {}) => {
          room(h);
          if (fill) { pdf.setFillColor(...fill); pdf.rect(M, y - 13, W - M * 2, h, "F"); }
          pdf.setDrawColor(221); pdf.line(M, y - 13 + h, W - M, y - 13 + h);
          pdf.setFont("helvetica", bold ? "bold" : "normal");
          cells.forEach(([t, x, align]) => pdf.text(String(t ?? ""), x, y, { align: align || "left", maxWidth: align === "right" ? undefined : 280 }));
          y += h;
        };
        const header = () => row([["Item", cx.name], ["Dept", cx.dept], ["Qty", cx.qty, "right"]], { bold: true, fill: [243, 244, 246] });
        const otherTrips = tripsOf(page.truck);
        const tripN = otherTrips.findIndex((x) => x.id === page.trip.id) + 1;
        const truckN = page.own ? n : truckNumberIn(page.eo, page.truck.id);
        const fns = page.own ? fnsOfSel : (Array.isArray(page.eo?.functionsDetail) ? page.eo.functionsDetail : []);
        // THIS page's own function's date/venue only, not every function the booking has (QA
        // report, 2026-12-02 — see printChallan's own matching comment above).
        const fi = tripFnOf(page.trip);
        const fullWhen = page.own ? when : ((Array.isArray(page.eo?.functionsDetail) ? page.eo.functionsDetail : []).map((f) => [f?.date, f?.venue].filter(Boolean).join(" · ")).filter(Boolean).join(" + ") || page.eo?.date || "-");
        const eventWhen = (fi != null && fns[fi]) ? [String(fns[fi].date || "").slice(0, 10), fns[fi].venue].filter(Boolean).join(" · ") : fullWhen;

        if (logos.dark) {
          const lh = 34, lw = lh * LOGO_BOX.cw / LOGO_BOX.ch;
          pdf.addImage(logos.dark, "PNG", M, y - 6, lw, lh);
          y += lh + 18;
        }
        pdf.setFont("helvetica", "bold"); pdf.setFontSize(16); pdf.setTextColor(79, 70, 229);
        pdf.text(`Ambria - Combined Challan - Truck ${truckN} - Trip ${tripN}`, M, y); y += 22;
        if (!page.own) {
          pdf.setFontSize(10); pdf.text(`Same truck, different booking: ${page.eo?.clientName || "-"}`, M, y); y += 16;
          pdf.setFontSize(16);
        }
        pdf.setTextColor(17); pdf.setFont("helvetica", "normal"); pdf.setFontSize(10);
        // Event line gets its own highlighted band — the single most important thing to confirm
        // before loading/unloading (owner ask, 2026-12-02).
        room(28);
        pdf.setFillColor(238, 236, 253); pdf.rect(M, y - 10, W - M * 2, 26, "F");
        pdf.setFillColor(79, 70, 229); pdf.rect(M, y - 10, 3, 26, "F");
        pdf.setFont("helvetica", "bold"); pdf.setFontSize(13); pdf.setTextColor(30, 27, 75);
        pdf.text(`Event: ${page.eo?.clientName || "-"}  |  ${eventWhen}`, M + 8, y + 5);
        y += 26;
        pdf.setTextColor(17); pdf.setFont("helvetica", "normal"); pdf.setFontSize(10);
        pdf.text(`Vehicle: ${page.truck.vehicle || "______"}  |  Driver: ${page.truck.driver || "______"}  |  Phone: ${page.truck.phone || "______"}`, M, y); y += 16;
        pdf.text(truckSenderText(page.truck), M, y); y += 16;
        if (fi != null && fns[fi]) { pdf.setFont("helvetica", "bold"); pdf.text(`Goes to: ${fnLabelOf(fns[fi], fi)}`, M, y); pdf.setFont("helvetica", "normal"); y += 16; }
        else if (pages.length > 1) { pdf.setFont("helvetica", "bold"); pdf.text("Goes to: All functions", M, y); pdf.setFont("helvetica", "normal"); y += 16; }
        y += 10;
        pdf.setFontSize(9.5);
        pdf.setFont("helvetica", "bold"); pdf.text("Inventory on this trip — every department", M, y); y += 16;
        header();
        const rows = page.own ? tripChallanRows(page.trip, (d) => plan.flatByDept.get(d) || [], { trussInv }) : challanLinesOfTrip(page.trip, inventory, trussInv);
        if (rows.length) rows.forEach((it) => {
          const name = page.own ? (planAll.need.get(it.dept + "|" + it.key)?.label || it.name) : it.name;
          row([[name + (it.added ? " (added, not in Build)" : ""), cx.name], [it.dept, cx.dept], [`${it.qty}${it.extra ? ` + ${it.extra} extra` : ""}`, cx.qty, "right"]]);
        });
        else row([["No items assigned to this trip", cx.name]]);
        const toolEntries = page.own
          ? Object.entries(page.trip?.tools || {}).flatMap(([d, m]) => Object.entries(m || {}).filter(([, q]) => Number(q) > 0).map(([nm, q]) => ({ dept: d, name: nm, qty: Number(q) })))
          : challanToolsOfTrip(page.trip);
        if (toolEntries.length) {
          y += 12; room(36);
          pdf.setFont("helvetica", "bold"); pdf.text("Essentials / tools on this trip", M, y); y += 16;
          row([["Item", cx.name], ["Dept", cx.dept], ["Qty", cx.qty, "right"]], { bold: true, fill: [243, 244, 246] });
          toolEntries.forEach((t) => row([[t.name, cx.name], [t.dept, cx.dept], [t.qty, cx.qty, "right"]]));
        }
        y += 30; room(40);
        pdf.setFont("helvetica", "normal"); pdf.setFontSize(10);
        pdf.text("Dispatched by: _______________      Received by: _______________", M, y); y += 20;
        pdf.text("Date: ____________      Time: ____________", M, y);
        pdf.setFontSize(8); pdf.setTextColor(120);
        pdf.text(`Generated ${new Date().toLocaleString("en-IN")} - ${authUser?.name || "-"}`, M, H - 20);
      });

      const safe = (t) => String(t || "").replace(/[\\/:*?"<>|]+/g, "-").trim();
      const refFi = tripFnOf(pages[0].trip);
      const dayPart = pages.length > 1 ? (refFi == null ? "All trips" : safe(fnsOfSel[refFi]?.date || "Trip")) : `Trip ${tripsOf(pages[0].truck).findIndex((x) => x.id === pages[0].trip.id) + 1}`;
      pdf.save(`Challan - Combined - Truck ${n} - ${dayPart} - ${safe(sel?.clientName || "Event")} - ${safe(when)}.pdf`);
    } catch (err) {
      if (isStaleChunk(err)) { reloadForUpdate(); return; }
      alert(`Could not make the challan PDF.\n\n${err?.message || err}`);
    } finally {
      setChallanPdfBusy(null);
    }
  };

  if (allowedFns && allowedFns.length === 0) {
    return <div className="bg-white rounded-xl border border-gray-100 p-8 text-center text-sm text-gray-500">{"None of this event's functions are yours to receive."}</div>;
  }
  if (allLines.length === 0 && transfers.length === 0 && missingItems.length === 0 && atVenueRows.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-gray-100 p-8 text-center text-sm text-gray-400">
        {hasUnmigratedLegacyTrucks(sel)
          ? "This event's trucks haven't moved to the shared truck list yet — ask the dept head to open Planning → Dept Ops once (loading them re-saves the list) so they show up here."
          : "Nothing loaded on a truck for this event yet."}
      </div>
    );
  }
  // One merged, sorted list — a loaded truck line and a never-loaded item sort together by label/dept
  // instead of living in two separate sections (owner ask 2026-11-25: no dedicated "not loaded"
  // pill/section, show it in the list itself).
  const combinedRows = [
    ...flatLines.map((ln) => ({ kind: "line", label: ln.label, dept: ln.dept, ln })),
    ...visibleMissing.map((m) => ({ kind: "missing", label: m.label, dept: m.dept, m })),
    // Two-key compare (label, then dept), matching flatLines'/missingItems' own sort above — a
    // single joined "label|dept" string sorts differently under ICU collation (regression review,
    // 2026-11-25: e.g. "Chair" vs "Chair Cover" can interleave wrongly against the joined form).
  ].sort((a, b) => String(a.label || "").localeCompare(String(b.label || "")) || String(a.dept || "").localeCompare(String(b.dept || "")));
  // Short items first, the rest after, each part still by label / dept (owner ask 2026-12-05: "site wale ko pehle sare short
  // dikhenge uske baad baaki items"). Short = the same test the card's "N short" count uses below: never loaded, or less
  // loaded than needed.
  const rowIsShort = (row) => {
    if (row.kind === "missing") return true;
    const nd = needOf(row.ln.dept, row.ln.key);
    return !!nd && nd.qty > (loadedByKey.get(row.ln.dept + "|" + row.ln.key) || 0);
  };
  combinedRows.sort((a, b) => Number(rowIsShort(b)) - Number(rowIsShort(a)));
  const searchBox = (
    <>
          {/* Search (owner ask 2026-12-10): the right corner of the function chips row (of the department chips when the event has one function); on a phone full width on top. Full width on a phone, 16px text there so iOS
              doesn't zoom the page on focus. Esc or ✕ clears it. lib/ims/receivingSearch says what it matches. */}
          <div className="relative w-full sm:w-64 shrink-0 order-first sm:order-none sm:ml-auto">
            <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">🔍</span>
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape") setQuery(""); }}
              placeholder="Search item, truck, driver, short…" aria-label="Search receiving"
              enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false}
              className="w-full h-10 sm:h-9 pl-9 pr-10 rounded-full border border-gray-200 bg-white text-base sm:text-[13px] text-gray-900 placeholder:text-gray-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus:border-blue-500 [&::-webkit-search-cancel-button]:hidden" />
            {searching && (
              <button type="button" onClick={() => setQuery("")} aria-label="Clear search"
                className="absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 inline-flex items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">✕</button>
            )}
          </div>
    </>
  );

  return (
    <div className="space-y-3">
      {lock.locked && (
        <div className="rounded-xl bg-gray-800 text-white px-4 py-2.5 text-xs font-semibold flex items-center gap-2">
          🔒 Actuals locked for this event — an admin can reopen it above to make changes.
        </div>
      )}
      {mode === "actual" && !lock.locked && !canSiteEdit && (
        <div className="rounded-xl bg-gray-100 text-gray-500 px-4 py-2.5 text-xs font-semibold flex items-center gap-2">
          👁 View only — your access to Site doesn't include editing
        </div>
      )}
      {/* A ♻ Repeat with nothing set up at its venue just before is loaded like a new item (lib/repeatGuard) - said so, so sales can fix the Build */}
      {(atVenueOf.repeatWithoutSetup || []).length > 0 && (
        <div role="alert" className="rounded-xl bg-amber-50 ring-1 ring-amber-200 px-3 py-2 text-[12px] text-amber-900">
          <b>{"Repeat with nothing set up here before:"}</b>{" "}
          {atVenueOf.repeatWithoutSetup.map((u) => [fnsOfSel[u.fi]?.type, u.venue, u.date].filter(Boolean).join(" · ")).join(", ")}
          {" - "}{"its items are listed to bring. Ask sales to check the Repeat chips in Build."}
        </div>
      )}
      {/* One function, like Planning's chips: its own items, its own venue's standing stock, its own fabric and platform */}
      {fnsOfSel.length > 1 && (
        <div className="space-y-1.5">
          <div className="flex flex-col sm:flex-row sm:items-start gap-2">
          <div className="flex gap-2 flex-wrap min-w-0">
            {!allowedFns && (
              <button type="button" onClick={() => setFnPick({ id: sel.id, fi: "all" })} aria-pressed={fnSel === "all"}
                className={"h-9 inline-flex items-center gap-1.5 text-[13px] font-semibold px-3.5 rounded-full border transition-colors " + (fnSel === "all" ? "bg-blue-600 text-white border-transparent" : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50")}>
                {"All functions"}
              </button>
            )}
            {fnsOfSel.map((f, i) => (allowedFns && !allowedFns.includes(i)) ? null : (
              <button key={i} type="button" onClick={() => setFnPick({ id: sel.id, fi: i })} aria-pressed={fnSel === i}
                className={"h-9 inline-flex items-center gap-1.5 text-[13px] font-semibold px-3.5 rounded-full border transition-colors " + (fnSel === i ? "bg-blue-600 text-white border-transparent" : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50")}>
                {[f?.type || `Function ${i + 1}`, f?.venue, String(f?.date || "").slice(0, 10)].filter(Boolean).join(" · ")}
              </button>
            ))}
          </div>
          {searchBox}
          </div>
          {fnSel !== "all" && (
            <div className="text-[11px] text-gray-500">{"Showing this function's items and the trips going to it. A trip with no destination set in Planning counts for every function."}</div>
          )}
        </div>
      )}
      {allDepts.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-start gap-2">
        <div className="flex gap-2 flex-wrap min-w-0">
          <button onClick={() => setDeptFilter("all")}
            className={"h-9 inline-flex items-center gap-1.5 text-[13px] font-semibold px-3.5 rounded-full border transition-colors " + (activeFilter === "all" ? "bg-gray-900 text-white border-transparent" : "bg-white text-gray-500 border-gray-200 hover:bg-gray-50")}>
            All departments
          </button>
          {allDepts.map((d) => (
            <button key={d} onClick={() => setDeptFilter(d)}
              className={"h-9 inline-flex items-center gap-1.5 text-[13px] font-semibold px-3.5 rounded-full border transition-colors " + (activeFilter === d ? "bg-gray-900 text-white border-transparent" : "bg-white text-gray-500 border-gray-200 hover:bg-gray-50")}>
              {DEPT_ICON[d] || ""} {d}
            </button>
          ))}
        </div>
          {fnsOfSel.length > 1 ? null : searchBox}
        </div>
      )}
      {searching && (
        <div role="status" aria-live="polite" className="text-[12px] text-gray-500 px-1">
          {combinedRows.length + visibleTransfers.length + visibleAtVenue.length === 0
            ? <>No match for <b className="text-gray-700">“{query.trim()}”</b>{activeFilter !== "all" ? ` in ${activeFilter}` : ""}. <button type="button" onClick={() => setQuery("")} className="font-semibold text-blue-600 hover:underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">Clear search</button></>
            : <>{combinedRows.length + visibleTransfers.length + visibleAtVenue.length} match{combinedRows.length + visibleTransfers.length + visibleAtVenue.length === 1 ? "" : "es"} for <b className="text-gray-700">“{query.trim()}”</b></>}
        </div>
      )}
      {/* on top, not under the whole receiving list (owner report 2026-12-07: "kanishk ke usme show kyu ni kr ra challan aur kya
          items aane wale hai") - a dispatched transfer truck's challan and its items are the first thing the site sees */}
      {visibleTransfers.length > 0 && (
        <div className="bg-white rounded-2xl shadow-[0_2px_4px_rgba(15,23,42,0.08),0_14px_32px_-10px_rgba(15,23,42,0.35)] overflow-hidden">
          <div className="px-4 py-3 bg-sky-50 flex items-center gap-3">
            <span aria-hidden="true" className="shrink-0 w-9 h-9 rounded-lg bg-white shadow-[0_1px_3px_rgba(15,23,42,0.12),0_4px_10px_-4px_rgba(15,23,42,0.22)] flex items-center justify-center text-base leading-none">↪️</span>
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-semibold text-gray-900">Coming from another site</div>
              <div className="text-xs text-gray-500">{visibleTransfers.length} item{visibleTransfers.length === 1 ? "" : "s"} · {visibleTransfers.reduce((n, t) => n + (Number(t.qty) || 0), 0)} pc - tick each as it arrives</div>
            </div>
          </div>
          <div className="px-4 py-3 space-y-2">
            {/* a dispatched transfer truck's lines together under it, with its challan (owner ask 2026-12-07); loose ones last */}
            {[...visibleTransfers].sort((a, b) => (a.transferTruck ? 0 : 1) - (b.transferTruck ? 0 : 1) || String(a.transferTruck?.id || "").localeCompare(String(b.transferTruck?.id || ""))).map((t, i, arr) => {
              const tt = t.transferTruck;
              const head = tt && (i === 0 || arr[i - 1].transferTruck?.id !== tt.id) ? (() => {
                const fromEo = (eventOrders || []).find((e) => e.id === t.fromEventId) || null;
                return (
                  <div className={"flex items-center gap-2 flex-wrap " + (i ? "pt-2.5 mt-1 border-t border-sky-100" : "")}>
                    <div className="min-w-0 flex-1 text-[14px] text-sky-900">
                      <span className="font-semibold">🚚 Challan{tt.serial ? " #" + tt.serial : ""}</span> · <span data-no-hi>{[tt.vehicle, tt.driver, tt.phone].filter(Boolean).join(" · ") || "Truck"}</span>
                      <span className="text-sky-700"> · from {t.fromEvent}{tt.dispatchedAt ? ` · dispatched ${new Date(tt.dispatchedAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}` : ""}{tt.dispatchedBy ? ` by ${tt.dispatchedBy}` : ""}</span>
                    </div>
                    <button type="button" onClick={() => printTransferChallan({ fromEo, toEo: sel, truck: tt, lines: fromEo ? truckLines(fromEo, tt.id) : [] })}
                      className="shrink-0 h-9 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[13px] font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-1">🖨 Print challan</button>
                  </div>
                );
              })() : (!tt && i > 0 && arr[i - 1].transferTruck ? <div className="pt-2.5 mt-1 border-t border-sky-100 text-[11px] font-semibold text-sky-700">Not on a truck</div> : null);
              // received like a truck line (owner's QA audit 2026-11-26: they could only be read): how many came, a tick, or a flag
              const tid = t.id || ("tr" + i);
              const tr = receiving.transfers?.[tid] || {};
              const tGot = tr.got != null ? tr.got : (Number(t.qty) || 0);
              const tShort = tr.got != null && Number(tr.got) < (Number(t.qty) || 0);
              const setT = (patch) => write((e) => setTransferReceiptPatch(e, tid, { got: tr.got, flag: tr.flag, note: tr.note, ...patch }, authUser?.name));
              const tfk = "tr|" + tid;
              const tOpen = canEdit && (flaggingKey === tfk || !!tr.flag);
              return (
                <Fragment key={tid}>{head}
                <div className="flex items-center gap-2.5 flex-wrap text-[14px] text-gray-800 py-1">
                  {(() => { const inv = t.invId ? (inventory || []).find((r) => String(r.id) === String(t.invId)) : null; const ph = inv?.img || (Array.isArray(inv?.photoUrls) && inv.photoUrls[0]) || ""; return ph ? <ClickablePhoto src={ph} thumbSize={40} alt={t.name || ""} name={t.name} className="w-10 h-10 rounded-lg object-cover border border-gray-100 shrink-0" /> : <div className="w-10 h-10 rounded-lg bg-gray-50 flex items-center justify-center text-gray-300 text-sm shrink-0">📦</div>; })()}
                  <span className="min-w-[10rem] flex-1"><b>{t.name}</b> ×{t.qty} <span className="text-[12px] text-gray-500">from {t.fromEvent} ({t.fromDept})</span>{!t.transferTruck && (t.vehicle || t.driver) ? <> · <span data-no-hi>{[t.vehicle, t.driver].filter(Boolean).join(" · ")}</span></> : ""}
                    {tr.flag ? <span className="ml-1.5 text-[11px] font-bold px-1.5 py-0.5 rounded-full bg-red-50 text-red-700">⚑ {FLAG_REASONS.find((f) => f.key === tr.flag)?.label || "Flagged"}</span>
                      : tShort ? <span className="ml-1.5 text-[11px] font-bold px-1.5 py-0.5 rounded-full bg-red-50 text-red-700">Short — {tr.got} of {t.qty}</span>
                      : tr.got != null ? <span className="ml-1.5 text-[11px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700">Confirmed OK</span> : null}
                  </span>
                  {canEdit && (
                    <span className="ml-auto flex items-center gap-2 shrink-0 flex-wrap justify-end">
                      {/* how many came, out of how many were sent - the same shape as a truck line's (owner ask 2026-12-07: "improve ui") */}
                      <label className="inline-flex items-center gap-1.5 text-[12px] text-gray-500">
                        <GotBox value={tGot} onCommit={(v) => setT({ got: v })}
                          className={"w-16 h-10 rounded-lg text-center text-[15px] font-bold tabular-nums ring-1 focus:outline-none focus:ring-2 focus:ring-blue-400 " + (tShort || tr.flag ? "bg-red-50 ring-red-200 text-red-700" : "bg-white ring-gray-200 text-gray-900")} />
                        <span className="tabular-nums">of {t.qty}</span>
                      </label>
                      {tr.got == null && !tr.flag && (
                        <button onClick={() => setT({ got: Number(t.qty) || 0, flag: null })} title="Arrived as planned"
                          className="h-10 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-1">✓ Arrived</button>
                      )}
                      <button onClick={() => setFlaggingKey(tOpen ? null : tfk)} aria-expanded={tOpen}
                        className={"h-10 px-3 rounded-lg text-[13px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-red-300 " + (tr.flag ? "bg-red-50 text-red-700 ring-1 ring-red-200" : "bg-white ring-1 ring-gray-200 text-gray-600 hover:bg-gray-50")}>
                        {tr.flag ? "⚑ Issue reported" : "⚑ Report issue"}
                      </button>
                    </span>
                  )}
                </div>
                {tOpen && (
                  <div className="mt-1 ml-[50px] bg-red-50 rounded-lg p-3 space-y-2">
                    <div className="text-[11px] font-semibold text-red-800">{"What is wrong? The site that sent it sees this on its challan."}</div>
                    <div className="flex gap-1.5 flex-wrap">
                      {FLAG_REASONS.map((fr) => (
                        <button key={fr.key} onClick={() => setT({ flag: fr.key, ...(fr.key === "missing" ? { got: 0 } : {}) })} aria-pressed={tr.flag === fr.key}
                          className={"h-9 text-[13px] font-semibold px-3 rounded-full border " + (tr.flag === fr.key ? "bg-red-600 text-white border-transparent" : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50")}>
                          {fr.label}
                        </button>
                      ))}
                    </div>
                    <NoteField value={tr.note || ""} onCommit={(v) => setT({ note: v })}
                      placeholder="Note for the site that sent it" className="w-full rounded-lg border border-gray-200 px-2.5 py-2 text-[13px]" />
                    {tr.flag && canSiteDel && (
                      <button onClick={() => { setT({ flag: null }); setFlaggingKey(null); }} className="h-8 text-[12px] font-semibold text-gray-600 hover:text-gray-900">Clear this flag</button>
                    )}
                  </div>
                )}
                {!canEdit && !!tr.flag && tr.note && <div className="ml-[50px] text-[12px] text-gray-500 italic">"{tr.note}"</div>}
                </Fragment>
              );
            })}
          </div>
        </div>
      )}
      {/* Only when a department IS actually picked — "all" showing zero items means this event
          genuinely has nothing to receive yet, and the panel's own top-level empty state (manifest
          and transfers both empty) already covers that; this message must never replace the
          transfers list below when an event has transfers but no trucks at all. */}
      {!searching && activeFilter !== "all" && combinedRows.length === 0 && visibleTransfers.length === 0 && (
        <div className="bg-white rounded-xl border border-gray-100 p-6 text-center text-sm text-gray-400">
          Nothing for {activeFilter} for this event yet.
        </div>
      )}
      {/* The Fabric block moved above the tabs, the Site page's own 🧵 Fabric plan card (SiteFabricPlanCard, owner ask 2026-12-07). */}

      {/* One raised card holding every item, rows split by hairlines - the Planning Receiving card's look (owner ask 2026-11-25),
          instead of a floating card per item. Its head says what it is and how many items are still short. */}
      {combinedRows.length > 0 && (() => {
        const shortIds = new Set();
        combinedRows.forEach((row) => {
          if (row.kind === "missing") { shortIds.add("m|" + row.m.invId); return; }
          const nd = needOf(row.ln.dept, row.ln.key);
          if (nd && nd.qty > (loadedByKey.get(row.ln.dept + "|" + row.ln.key) || 0)) shortIds.add(row.ln.dept + "|" + row.ln.key);
        });
        const nShort = shortIds.size;
        // what the supervisor found on arrival: a line received short or flagged (the plan can be fully sourced and still arrive short)
        const nIssues = combinedRows.filter((row) => {
          if (row.kind !== "line") return false;
          const ln = row.ln, r = receiptOf(ln);
          const gone = Math.max(0, ln.planned + ln.extra - (Number(ln.loadingQty) || 0));
          const expected = (Number(ln.arrivedQty) || 0) > 0 ? Number(ln.arrivedQty) : gone;
          return !!r.flag || (r.got != null && expected > 0 && Number(r.got) < expected);
        }).length;
        return (
      <div className="bg-white rounded-2xl shadow-[0_2px_4px_rgba(15,23,42,0.08),0_14px_32px_-10px_rgba(15,23,42,0.35)] overflow-hidden">
        <div className="px-4 py-3 bg-gray-50 flex items-center gap-3">
          <span aria-hidden="true" className="shrink-0 w-9 h-9 rounded-lg bg-white shadow-[0_1px_3px_rgba(15,23,42,0.12),0_4px_10px_-4px_rgba(15,23,42,0.22)] flex items-center justify-center text-base leading-none">📥</span>
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-semibold text-gray-900">Receiving</div>
            <div className="text-xs text-gray-500 truncate">Who&apos;s bringing what, on which truck</div>
          </div>
          <span className="shrink-0 flex flex-col items-end gap-1">
            <span className={"text-xs font-semibold px-2 py-0.5 rounded-full " + (nShort > 0 ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700")}>
              {nShort > 0 ? `⚠️ ${nShort} short` : "✓ all sourced"}
            </span>
            {nIssues > 0 && <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-red-600 text-white tabular-nums"><span>⚑ {nIssues}</span> <span>{"arrival issues"}</span></span>}
          </span>
        </div>
        <div className="divide-y divide-gray-100">
      {combinedRows.map((row) => {
        // What Studio's build needs that's never gone out on ANY truck at all (owner ask
        // 2026-11-25), merged directly into the same list every loaded item renders in — not a
        // separate toggle/section (owner ask 2026-11-25, follow-up: "show me in the list itself").
        if (row.kind === "missing") {
          const m = row.m;
          return (
            <div key={"missing|" + m.invId} className="px-4 py-3">
              <div className="flex items-center gap-2.5">
                {m.photo ? <ClickablePhoto src={m.photo} thumbSize={40} alt={m.label || ""} name={m.label} className="w-10 h-10 rounded-lg object-cover border border-gray-100 shrink-0" /> : <div className="w-10 h-10 rounded-lg bg-gray-50 flex items-center justify-center text-gray-300 text-sm shrink-0">📦</div>}
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-semibold text-gray-900 truncate flex items-center gap-1.5 flex-wrap">
                    {m.label}
                    <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-500">Not loaded</span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap mt-0.5 text-[10.5px]">
                    <span className="font-bold text-gray-500 bg-gray-50 rounded px-1.5 py-0.5">{DEPT_ICON[m.dept] || ""} {m.dept}</span>
                    <span className="text-gray-500">No truck assigned yet.</span>
                  </div>
                  {m.notes?.length > 0 && <div className="mt-1 text-[11px] text-gray-500 leading-snug">{m.notes.join(" · ")}</div>}
                </div>
              </div>
              <div className="mt-2 ml-[50px]">
                <span className="inline-block text-[11.5px] font-semibold px-2 py-0.5 rounded-full bg-red-50 text-red-700 tabular-nums">
                  need {qtyText(m.qty, m)} · arriving {qtyText(0, m)} · short {qtyText(m.qty, m)}
                </span>
              </div>
            </div>
          );
        }
        const ln = row.ln;
        const r = receiptOf(ln);
        // What has left so far: a trip still "Loading" has not gone (owner's QA audit 2026-11-26: those pieces read as arriving and
        // a tick marked them received). Receipts stay one per truck line, against what has gone.
        const loadingQty = Number(ln.loadingQty) || 0;
        const gone = Math.max(0, ln.planned + ln.extra - loadingQty);
        // Receipts are one per truck line, so a truck's second trip still on its way must not make the first trip's receipt "short"
        // (a re-test finding): once any trip is marked At site / Returned, a receipt is weighed against what has reached the site.
        const arrivedQty = Number(ln.arrivedQty) || 0;
        const expected = arrivedQty > 0 ? arrivedQty : gone;
        const onTheWay = arrivedQty > 0 ? Math.max(0, gone - arrivedQty) : 0;
        const got = r.got != null ? r.got : gone;
        const short = mode === "actual" && expected > 0 && Number(got) < expected;
        // Also true from the OLD whole-truck "Arrived as planned" button, which only ever stamped
        // receiving.trucks[id].confirmedAt and never wrote a per-item `got` at all — without this,
        // every item on an already-confirmed truck reads as freshly "Not arrived" the moment this
        // panel switched from a per-truck to a per-item status (regression review, 2026-11-24).
        const confirmed = gone > 0 && !r.flag && !short && (r.got != null || !!receiving.trucks[ln.truck.id]?.confirmedAt);
        const fk = flagKeyOf(ln.truck.id, ln);
        const showIssue = canEdit && (flaggingKey === fk || !!r.flag);
        // Against what Studio's build NEEDS overall (not what's on THIS line/truck) — same figure a
        // multi-truck split of the same item shows on every one of its lines, matching how the
        // merged "missing" rows above state it (owner ask 2026-11-25: "for each item, even it is
        // loaded or not loaded" — so a line loaded beyond/outside what Studio's build asked for
        // still gets a "need 0" row, not silence). Only skipped for a custom/named truck line with
        // no inventory id at all — there's no Studio quantity to compare it against.
        // a fabric line (Liza / Velvet / Masking by colour) is weighed against the fabric plan instead
        // weighed against the same line in Planning's to-load list (same department, same truck key)
        const nd = needOf(ln.dept, ln.key);
        const need = nd ? nd.qty : null;
        const arriving = loadedByKey.get(ln.dept + "|" + ln.key) || 0;
        const allCustom = ln.customQty > 0 && ln.customQty >= ln.planned + ln.extra;
        return (
          <div key={ln.truck.id + "|" + ln.dept + "|" + ln.key} className="px-4 py-3">
            <div className="flex items-center gap-2.5">
              {(nd?.photo || ln.photo) ? <ClickablePhoto src={nd?.photo || ln.photo} thumbSize={40} alt={nd?.label || ln.label || ""} name={nd?.label || ln.label} className="w-10 h-10 rounded-lg object-cover border border-gray-100 shrink-0" /> : <div className="w-10 h-10 rounded-lg bg-gray-50 flex items-center justify-center text-gray-300 text-sm shrink-0">📦</div>}
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-semibold text-gray-900 truncate flex items-center gap-1.5 flex-wrap">
                  {nd?.label || ln.label}
                  {r.flag
                    ? <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-full bg-red-50 text-red-700">⚑ {FLAG_REASONS.find((f) => f.key === r.flag)?.label || "Flagged"}</span>
                    : short
                    ? <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-full bg-red-50 text-red-700">Short — {qtyText(got, nd?.perPiece ? nd : null)} of {qtyText(expected, nd?.perPiece ? nd : null)}</span>
                    : confirmed
                    ? <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700">Confirmed OK</span>
                    : gone === 0
                    ? <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700">{"Still loading"}</span>
                    : <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-500">Not arrived</span>}
                  {onTheWay > 0 && <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-full bg-sky-50 text-sky-700 tabular-nums"><span>{nd?.perPiece ? qtyText(onTheWay, nd) : onTheWay}</span> <span>{"on the way"}</span></span>}
                  {gone > 0 && loadingQty > 0 && <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 tabular-nums"><span>{nd?.perPiece ? qtyText(loadingQty, nd) : loadingQty}</span> <span>{"still loading"}</span></span>}
                </div>
                {/* Dept badge, which truck/driver it's riding on, and a one-tap call — the whole reason
                    this is a flat items list instead of a truck-grouped accordion (owner ask
                    2026-11-24): "where's my item" answered without opening anything first. */}
                <div className="flex items-center gap-1.5 flex-wrap mt-0.5 text-[10.5px]">
                  <span className="font-bold text-gray-500 bg-gray-50 rounded px-1.5 py-0.5">{DEPT_ICON[ln.dept] || ""} {ln.dept}</span>
                  <span className="text-gray-500">🚛 {ln.truck.vehicle || ln.truck.driver ? <span data-no-hi>{[ln.truck.vehicle, ln.truck.driver].filter(Boolean).join(" · ")}</span> : "No vehicle assigned yet"}</span>
                  {ln.truck.phone && (
                    <a href={`tel:${ln.truck.phone}`} className="font-semibold text-blue-600 hover:underline">📞 Call{ln.truck.driver ? ` ${ln.truck.driver}` : ""}</a>
                  )}
                </div>
                {/* Planning's note on a chosen design (overlay / cushion / carpet): which one was chosen, or that it is not decided yet */}
                {nd?.notes?.length > 0 && <div className="mt-1 text-[11px] text-gray-500 leading-snug">{nd.notes.join(" · ")}</div>}
                {/* added on the truck at dispatch ("Add an item not in this deal") - not in the build, so there is no need to weigh it
                    against: said plainly instead of "need 0" (owner report 2026-11-26) */}
                {ln.customQty > 0 && (
                  <div className="mt-1.5">
                    <span className="inline-block text-[11.5px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 tabular-nums">
                      {/* "not in the deal" only when it truly is not: the whole line was added on the truck and the build needs none of it.
                          An item the deal has, with some pieces added on the truck on top, says how many extra (a number and a fixed
                          phrase as separate pieces, so the Hindi screen finds the phrase). */}
                      {need == null && allCustom
                        ? "Added on truck · not in the deal"
                        : <><span>+{ln.customQty}</span> <span>{"extra, added on truck"}</span></>}
                    </span>
                  </div>
                )}
                {/* On a truck but not in Planning's list any more (the item was swapped out, a kit renamed, moved to another
                    department after it was loaded): said so in amber - never shown as arrived and fine. */}
                {need == null && !allCustom && (
                  <div className="mt-1.5">
                    <span className="inline-block text-[11.5px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800">{"Not in Planning's list now — loaded before a change"}</span>
                  </div>
                )}
                {need != null && (
                  <div className="mt-1.5">
                    <span className={"inline-block text-[11.5px] font-semibold px-2 py-0.5 rounded-full tabular-nums " + (Math.max(0, need - arriving) > 0 ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700")}>
                      need {qtyText(need, nd)} · arriving {qtyText(arriving, nd)} · short {qtyText(Math.max(0, need - arriving), nd)}
                    </span>
                  </div>
                )}
              </div>
              {canEdit ? (
                <div className="flex items-center gap-1.5 shrink-0">
                  <GotBox value={nd?.perPiece && got != null ? Math.round((Number(got) / nd.perPiece) * 10) / 10 : got}
                    onCommit={(v) => setLine(ln, { got: v != null && nd?.perPiece ? Math.round(v * nd.perPiece * 100) / 100 : v, flag: r.flag, note: r.note })}
                    className={"w-14 h-8 rounded-lg text-center text-[12.5px] font-bold tabular-nums ring-1 focus:outline-none focus:ring-2 " + (short || r.flag ? "bg-red-50 ring-red-200 text-red-700" : "bg-gray-50 ring-gray-200 text-gray-800")} />
                  {/* One-tap "it's exactly what was planned" — the per-item replacement for the old
                      whole-truck "Arrived as planned" button, now scoped to just this line. Hidden on
                      an already-flagged line (!r.flag) — clearing a flag is a DELETE-permission action
                      elsewhere in this panel ("Clear this flag" below is gated on canSiteDel); this
                      button must never be a back door around that for someone with edit-only access
                      (regression review, 2026-11-24). */}
                  {!confirmed && !r.flag && gone > 0 && (
                    <button onClick={() => setLine(ln, { got: gone, flag: null, note: r.note })} title="Arrived as planned"
                      className="h-8 w-8 rounded-lg bg-emerald-50 text-emerald-700 text-sm font-bold hover:bg-emerald-100">✓</button>
                  )}
                  <button onClick={() => setFlaggingKey(showIssue ? null : fk)}
                    className={"h-8 px-2.5 rounded-lg text-[11px] font-semibold " + (r.flag ? "bg-red-50 text-red-700" : "bg-white ring-1 ring-gray-200 text-gray-500 hover:bg-gray-50")}>
                    {r.flag ? "⚑ Flagged" : "⚑ Flag"}
                  </button>
                </div>
              ) : (
                // Locked: the final actual, read-only — not the planned figure, the real one.
                <div className="text-[12.5px] font-bold tabular-nums shrink-0 text-right">
                  <div className={short || r.flag ? "text-red-700" : "text-gray-800"}>{got}</div>
                </div>
              )}
            </div>
            {showIssue && (
              <div className="mt-2 ml-[50px] bg-red-50 rounded-lg p-2.5">
                <div className="flex gap-1.5 flex-wrap mb-2">
                  {FLAG_REASONS.map((fr) => (
                    <button key={fr.key} onClick={() => setLine(ln, { got: fr.key === "missing" ? 0 : got, flag: fr.key, note: r.note })}
                      className={"text-[11px] font-semibold px-2.5 py-1 rounded-full border " + (r.flag === fr.key ? "bg-red-600 text-white border-transparent" : "bg-white text-gray-500 border-gray-200")}>
                      {fr.label}
                    </button>
                  ))}
                </div>
                <NoteField value={r.note || ""} onCommit={(v) => setLine(ln, { got, flag: r.flag, note: v })}
                  placeholder="Note for the dept head" className="w-full rounded-lg border border-gray-200 px-2.5 py-1.5 text-[11.5px]" />
                {r.flag && canSiteDel && (
                  <button onClick={() => { clearLine(ln); setFlaggingKey(null); }} className="mt-1.5 text-[10.5px] font-semibold text-gray-400 hover:text-gray-700">Clear this flag</button>
                )}
              </div>
            )}
            {!canEdit && mode === "actual" && !!r.flag && r.note && (
              <div className="mt-1.5 ml-[50px] text-[11px] text-gray-500 italic">"{r.note}"</div>
            )}
          </div>
        );
      })}
        </div>
      </div>
        );
      })()}

      {/* ── ALREADY AT THE VENUE · NOT LOADED ── the Planning list's twin: fixed stock standing there, or set to ♻ Repeat in Build.
          Shown so the supervisor knows they are there, not counted short; a partly standing item says how many stand. */}
      {visibleAtVenue.length > 0 && (
        <div className="bg-white rounded-2xl shadow-[0_2px_4px_rgba(15,23,42,0.08),0_14px_32px_-10px_rgba(15,23,42,0.35)] overflow-hidden">
          <div className="px-4 py-3 bg-gray-50 flex items-center gap-3">
            <span aria-hidden="true" className="shrink-0 w-9 h-9 rounded-lg bg-white shadow-[0_1px_3px_rgba(15,23,42,0.12),0_4px_10px_-4px_rgba(15,23,42,0.22)] flex items-center justify-center text-base leading-none">📌</span>
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-semibold text-gray-900">Already at the venue · not loaded</div>
              <div className="text-xs text-gray-500 truncate">Fixed stock standing there, set to Repeat in the build, or FOC</div>
            </div>
            <span className="shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 tabular-nums">{visibleAtVenue.length}</span>
          </div>
          <div className="divide-y divide-gray-100">
            {visibleAtVenue.map((r) => (
              <div key={"av|" + r.dept + "|" + r.key} className="px-4 py-3 flex items-center gap-2.5">
                {r.photo ? <ClickablePhoto src={r.photo} thumbSize={40} alt={r.label || ""} name={r.label} className="w-10 h-10 rounded-lg object-cover border border-gray-100 shrink-0" /> : <div className="w-10 h-10 rounded-lg bg-gray-50 flex items-center justify-center text-gray-300 text-sm shrink-0">📦</div>}
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-semibold text-gray-900 truncate">{r.label}</div>
                  <div className="flex items-center gap-1.5 flex-wrap mt-0.5 text-[10.5px]">
                    <span className="font-bold text-gray-500 bg-gray-50 rounded px-1.5 py-0.5">{DEPT_ICON[r.dept] || ""} {r.dept}</span>
                    <span className="text-gray-500 tabular-nums">
                      {(() => { const q = r.unit ? `${r.qty} ${r.unit}` : r.qty; return r.a.foc ? `all ${q} FOC - left at the venue` : r.a.repeat ? `all ${q} stay from before` : r.a.repeatPart > 0 ? `${r.a.repeatPart} of ${q} stay from before (♻ Repeat) · ${r.a.load} on a truck` : r.a.load > 0 ? `${r.a.fixed} of ${q} standing here · ${r.a.load} on a truck` : `all ${q} standing here`; })()}
                    </span>
                  </div>
                </div>
                <span className={"shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded " + (r.a.foc || r.a.repeat || r.a.repeatPart > 0 ? "bg-violet-100 text-violet-700" : "bg-sky-100 text-sky-700")}>{r.a.foc ? "🎁 FOC" : r.a.repeat || r.a.repeatPart > 0 ? "♻ REPEAT" : "📌 FIXED"}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── TRUCKS & CHALLANS ── every truck and trip on the event, with its combined challan (every department's items on that
          run) to print - the same rows Planning's challan prints (lib/ims/deptLoadList tripChallanRows), the chosen design's name. */}
      {trucksShown.length > 0 && (
        <div className="bg-white rounded-2xl shadow-[0_2px_4px_rgba(15,23,42,0.08),0_14px_32px_-10px_rgba(15,23,42,0.35)] overflow-hidden">
          <div className="px-4 py-3 bg-gray-50 flex items-center gap-3">
            <span aria-hidden="true" className="shrink-0 w-9 h-9 rounded-lg bg-white shadow-[0_1px_3px_rgba(15,23,42,0.12),0_4px_10px_-4px_rgba(15,23,42,0.22)] flex items-center justify-center text-base leading-none">🚛</span>
            <div className="min-w-0 flex-1">
              <div className="text-[15px] font-semibold text-gray-900">{"Trucks & challans"}</div>
              <div className="text-xs text-gray-500 truncate">{"Each trip's challan - every department's items on it"}</div>
            </div>
          </div>
          <div className="divide-y divide-gray-100">
            {trucksShown.map((t, ti) => tripsOf(t).map((tr) => {
              const rows = tripChallanRows(tr, (d) => plan.flatByDept.get(d) || [], { trussInv });
              const st = tr.status || "loading";
              // the trip's own number on its truck (a picked function shows only some trips), and where it goes
              const allTrips = tripsOf(plan.trucks.find((x) => x.id === t.id) || t);
              const tripN = allTrips.findIndex((x) => x.id === tr.id) + 1;
              const fnTo = tripFnOf(tr);
              const toLabel = fnTo != null && fnsOfSel[fnTo] ? fnLabelOf(fnsOfSel[fnTo], fnTo) : "";
              // Every same-day trip of this truck, within this booking or (same physical truck,
              // same day) a different one entirely (owner ask, 2026-12-02) — what Print/Download
              // actually produce now: one combined, multi-page challan, not just this one row's trip.
              const pages = combinedChallanPagesOf(t, tr);
              const crossCount = pages.filter((p) => !p.own).length;
              const pagesHaveContent = pages.some((p) => {
                const r = p.own ? tripChallanRows(p.trip, (d) => plan.flatByDept.get(d) || [], { trussInv }) : challanLinesOfTrip(p.trip, inventory, trussInv);
                return r.length > 0 || Object.values(p.trip?.tools || {}).some((m) => Object.values(m || {}).some((q) => Number(q) > 0));
              });
              const busyKey = t.id + "|" + pages[0]?.trip?.id;
              return (
                <div key={t.id + "|" + tr.id} className="px-4 py-2.5 flex items-center gap-3 flex-wrap">
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] font-semibold text-gray-900 truncate">
                      <span>{"Truck"} {truckNum.get(t.id) || ti + 1}</span>{allTrips.length > 1 && <span className="text-gray-500 font-medium"> · <span>{"Trip"}</span> {tripN}</span>}
                      <span data-no-hi className="ml-1.5 text-gray-500 font-medium tabular-nums">{[t.vehicle, t.driver].filter(Boolean).join(" · ") || "—"}</span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] flex-wrap">
                      <span className={"font-bold px-1.5 py-0.5 rounded-full " + (st === "loading" ? "bg-amber-50 text-amber-700" : st === "returned" ? "bg-gray-100 text-gray-500" : "bg-emerald-50 text-emerald-700")}>{TRIP_LABEL[st] || st}</span>
                      <span className="text-gray-500 tabular-nums">{rows.length} <span>{"items"}</span></span>
                      {toLabel && <span className="text-blue-700 font-semibold truncate">→ {toLabel}</span>}
                      {pages.length > 1 && <span className="text-gray-400">{"· combined with " + (pages.length - 1) + " more trip" + (pages.length - 1 === 1 ? "" : "s") + (fnTo != null ? " (same day)" : "") + (crossCount ? `, ${crossCount} from ${crossCount === 1 ? "a different booking" : "different bookings"}` : "") + " on the challan"}</span>}
                    </div>
                  </div>
                  <button type="button" onClick={() => downloadChallanPdf(t, pages, truckNum.get(t.id) || ti + 1)} disabled={!pagesHaveContent || !!challanPdfBusy}
                    className="shrink-0 h-8 px-3 rounded-lg bg-white ring-1 ring-blue-200 text-blue-700 hover:bg-blue-50 text-[12px] font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors">
                    {challanPdfBusy === busyKey ? "Making PDF…" : "Download PDF"}
                  </button>
                  <button type="button" onClick={() => printChallan(t, pages, truckNum.get(t.id) || ti + 1)} disabled={!pagesHaveContent}
                    className="shrink-0 h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[12px] font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors">
                    {"Print challan"}
                  </button>
                </div>
              );
            }))}
          </div>
        </div>
      )}

    </div>
  );
}
