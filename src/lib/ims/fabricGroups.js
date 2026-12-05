// The Fabric department's blocked-inventory lines are one row per (zone x fabric x Old/New tier) —
// "Liza Fabric (Old) · stage", "Velvet Curtains (Old) · entry", … — with no photo, because they are
// calculated lines and not IMS inventory items. A planner reads them as three fabrics used across zones,
// so this folds them into exactly that: ONE group per fabric (Liza / Velvet / Wall Masking) with its total,
// the colour(s) allocated for it (with the colour's own stock photo), and a zone-by-zone breakdown that says
// how the fabric is applied there and shows the zone's photo.
//
// Pure: the component feeds it what it already has. `entries` come from the event's own zone layout (the same
// calcZoneFabric Deal Check uses), so the figures are the current plan; the dept `lines` only supply money
// and are the fallback for an event whose layout has not synced.

import { trussBaseArea } from "../studio/taxonomy.js";
import { anchorsForPaletteByMaterial, resolveFabricAllocation, fabricAnchorsForRow, looseFabricRows, fabricKindRepeatOn } from "../studio/pricing.js";

export const FABRIC_KINDS = [
  { key: "liza", label: "Liza Fabric", lineName: "Liza Fabric", unit: "kg", stockKey: "lizaStock", qtyField: "stockKg", allocField: "lizaAllocation", emoji: "🧣", qtyOf: (f) => f.lizaKg },
  { key: "curtain", label: "Velvet Curtains", lineName: "Velvet Curtains", unit: "pcs", stockKey: "curtainStock", qtyField: "stockPieces", allocField: "curtainAllocation", emoji: "🎀", qtyOf: (f) => f.curtainPieces },
  { key: "masking", label: "Wall Masking", lineName: "Wall Masking", unit: "pcs", stockKey: "maskingStock", qtyField: "stockPieces", allocField: "maskingAllocation", emoji: "🧱", qtyOf: (f) => f.maskingPieces },
];

const LINE_RE = /^(Liza Fabric|Velvet Curtains|Wall Masking) \((Old|New)\)$/;
export const isFabricLine = (line) => LINE_RE.test(String(line?.name || "").trim());

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const pretty = (zk) => String(zk || "").replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
// "kg · entry" -> "entry"
const zoneOfLine = (line) => String(line?.sub || "").split("·").slice(1).join("·").trim();

const num = (v) => Number(v) || 0;
const colourKey = (c) => String(c || "").trim().replace(/\s+/g, " ").toLowerCase();

// "16 × 12 ft U truss" / "16 × 16 × 12 ft box truss" - the truss row's own dimensions, the way Build charges them (see trussBaseArea).
export function trussDimsText(row) {
  if (!row) return "";
  const d = row.dims || {};
  const base = trussBaseArea(row);
  if (!(base.area > 0)) return "";
  const ft = (n) => String(Math.round(n * 100) / 100);
  const text = base.mode === "box"
    ? `${ft(num(d.L))} × ${ft(num(d.W || d.S))} × ${ft(num(d.H))} ft box truss`
    : `${ft(base.a)} × ${ft(base.b)} ft U truss`;
  const mat = String(row.trussMaterial || "").trim();
  return mat ? `${text} · ${mat.charAt(0).toUpperCase()}${mat.slice(1)}` : text;
}

// The colour(s) one truss row's fabric of this kind went to: what Deal Check recorded for that row when the event was synced (fabricPlan.rows), else the
// row's own saved allocation. [] when neither exists (an event synced before this was recorded).
function rowColours(kind, entry, fabricPlan) {
  // what Deal Check worked out for this row when the event was synced (it weighs the saved colour against the Fabric Palette), else the row's own saved colour
  const rec = Array.isArray(fabricPlan?.rows) ? fabricPlan.rows : [];
  const recorded = rec.filter((r) => r.kind === kind.key && r.fi === entry.fi && r.zk === entry.zk && (r.ri || 0) === (entry.ri || 0)).map((r) => ({ colour: r.colour, qty: num(r.qty) }));
  if (recorded.length) return recorded;
  const own = Array.isArray(entry.row?.[kind.allocField]) ? entry.row[kind.allocField].filter((a) => a && (Number(a.qty) || 0) > 0) : [];
  return own.map((a) => ({ colour: a.colour || "(unassigned)", qty: num(a.qty) }));
}

function applicationText(kind, fab, row) {
  if (!fab) return "";
  if (kind.key === "liza") {
    const wrap = Number(fab.lizaWrapKg) || 0, ceil = Number(fab.lizaCeilingKg) || 0;
    if (wrap > 0 && ceil > 0) return `Wrap ${r2(wrap)} kg + ceiling ${r2(ceil)} kg${fab.density ? ` (${fab.density})` : ""}`;
    if (wrap > 0) return `Wrap ${r2(wrap)} kg around the truss (no ceiling)`;
    if (ceil > 0) return `Ceiling ${r2(ceil)} kg`;
    return "";
  }
  if (kind.key === "curtain") {
    const pillars = Number(fab.curtainPillarCount) || 0, pieces = Number(fab.curtainPieces) || 0;
    // The maths spelled out (6 pillars × 4 curtains each = 24 pcs), not just "6 pillars × 4 curtains" —
    // that read as two separate counts, not one multiplied into the other (owner report 2026-12-01).
    if (pillars > 0 && pieces > 0) return `${pillars} pillar${pillars === 1 ? "" : "s"} × ${Math.round(pieces / pillars)} curtains each = ${pieces} pcs`;
    return "";
  }
  // Only the walls the masking FABRIC goes on - the rule the pieces are counted by (pricing.js calcZoneFabric wallIsFabric): masking
  // switched on, the wall ticked, and the wall's own material (else the truss's) fabric. An Acrylic / Flex wall or a custom panel used to
  // be named here too, so "Back + left walls" read as fabric on a wall that takes none.
  const wallIsFabric = (w) => {
    if (!row?.mkOn || !(row.mkWalls || {})[w]) return false;
    const ov = (row.mkWallMat || {})[w];
    return /fabric/i.test(String(ov?.matKey || (ov?.customItemId ? "" : row.mkT) || ""));
  };
  const walls = ["back", "left", "right"].filter(wallIsFabric);
  const side = walls.length ? `${walls.map((w, i) => (i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w)).join(" + ")} wall${walls.length === 1 ? "" : "s"}` : "";
  return `${side ? side + " · " : ""}13 ft panels`;
}

// onlyFi: show one function's zones only. Money is split over ALL functions first (the priced lines name a zone, not
// a function — a "stage" line is the sum of every function's stage), then the other functions' zones are dropped.
// fnPalettes ({ [function index]: the function's Fabric Palette string }) makes the colours live: each truss row's colour is worked out here from its palette
// and the current fabric stock - the same rule Deal Check applies (resolveFabricAllocation) - so a palette change made in Build shows at once, without a Deal
// Check sync. A function with no palette entry (an event not touched since this was added) keeps the colours Deal Check recorded. An entry's `repeat` (a zone
// reusing standing fabric) takes no new fabric, so it adds nothing to the fabric's colours to pull, as in Deal Check's fabric plan - but the zone still shows
// the colour its standing fabric is in (the palette's), marked `standing`; it used to show none, so an event whose zones were all Repeat read "No colour picked".
export function buildFabricGroups({ entries = [], lines = [], fabricPlan = null, stock = {}, multiFn = false, onlyFi = null, fnPalettes = null } = {}) {
  const fabricLines = (lines || []).filter(isFabricLine);
  const groupedLineIds = new Set();
  const groups = [];
  FABRIC_KINDS.forEach((kind) => {
    const kindLines = fabricLines.filter((l) => String(l.name).trim().startsWith(kind.lineName));
    // money per zone, from the lines Deal Check priced
    const moneyByZone = new Map();
    kindLines.forEach((l) => { const z = zoneOfLine(l); moneyByZone.set(z, (moneyByZone.get(z) || 0) + (Number(l.total) || 0)); });
    // zones from the event's own layout: one per (function, zone), extra trusses in a zone added together
    const byZone = new Map();
    const liveStock = Array.isArray(stock?.[kind.stockKey]) ? stock[kind.stockKey] : [];
    const liveGroup = new Map(); // colour -> { colour, old, new } over the event, from the live rule
    // a kit's cloth Deal Check's recorded plan does not hold yet (a deal recorded before kit cloth existed, 2026-12-04):
    // added on top of that plan below, or the fabric's colours - what Planning pulls from stock and the shortfall /
    // auto-PO buy against (lib/ims/fabricNeed.js) - would leave it out while the zone card shows it
    const kitExtra = new Map(); // colourKey -> { colour, qty }
    let allLive = true, anyEntry = false;
    const recRows = (Array.isArray(fabricPlan?.rows) ? fabricPlan.rows : []).filter((r) => r.kind === kind.key);
    // Is this kit entry's cloth already in Deal Check's recorded plan? Yes when recorded under ri "kit"; ALSO when the plan was
    // recorded on 2026-12-04 between 76d34fdd and 0e1cfeee, which filed the kit's cloth under the zone's own row (ri 0): then
    // the zone's recorded rows hold the zone's own fabric AND the kit's (within the per-row rounding up), in the kit's colour -
    // adding it again counted it twice (testing agent 2026-12-04)
    const kitRecorded = (e, kitQ) => {
      const zoneRec = recRows.filter((r) => r.fi === e.fi && r.zk === e.zk);
      if (zoneRec.some((r) => r.ri === "kit")) return true;
      const legacy = zoneRec.filter((r) => r.ri !== "kit");
      if (!legacy.length || !(kitQ > 0)) return false;
      const kitCols = new Set(looseFabricRows(e.row).filter((lf) => lf?.kind === kind.key && lf.inKit).map((lf) => colourKey(String(lf.colour || "").trim() || "(unassigned)")));
      // recorded before the Master default colour (2026-12-05): an unpicked kit cloth went in as "(unassigned)"
      kitCols.add(colourKey("(unassigned)"));
      if (!legacy.some((r) => kitCols.has(colourKey(r.colour)))) return false;
      const own = entries.filter((x) => !x.kit && x.fi === e.fi && x.zk === e.zk)
        .reduce((t, x) => t + (num(kind.qtyOf(x.fab || {})) || 0) + looseFabricRows(x.row).filter((lf) => lf?.kind === kind.key).reduce((s, lf) => s + num(lf.qty), 0), 0);
      const kitAll = entries.filter((x) => x.kit && x.fi === e.fi && x.zk === e.zk)
        .reduce((t, x) => t + looseFabricRows(x.row).filter((lf) => lf?.kind === kind.key && lf.inKit).reduce((s, lf) => s + num(lf.qty), 0), 0);
      const recSum = legacy.reduce((t, r) => t + num(r.qty), 0);
      return recSum >= own + kitAll - 0.01;
    };
    entries.forEach((e) => {
      const q = Number(kind.qtyOf(e.fab || {})) || 0;
      // Build's own "Loose fabric" rows on this truss (row.looseFabric: [{ kind, colour, qty }], the salesperson's colour) - priced
      // with the rest (pricing.js looseFabricQty) and recorded by Deal Check, but left out here, so a zone's loose Liza / masking /
      // curtains never reached the Setup Book or the Fabric block (owner report 2026-11-03).
      const looseRows = looseFabricRows(e.row).filter((lf) => lf?.kind === kind.key && num(lf.qty) > 0);
      const looseQ = looseRows.reduce((t, lf) => t + num(lf.qty), 0);
      // how much of it is a kit's own cloth (lib/studio/kitFabric.js) - named after the kit, not as cloth added by hand
      const kitQ = looseRows.filter((lf) => lf.inKit).reduce((t, lf) => t + num(lf.qty), 0);
      const kitNames = [...new Set(looseRows.filter((lf) => lf.inKit && lf.fromKit).map((lf) => lf.fromKit))].join(", ");
      const extraTxt = kitQ > 0 ? (kitQ < looseQ ? `${r2(looseQ - kitQ)} ${kind.unit} extra (added) + ${r2(kitQ)} ${kind.unit} in kit (${kitNames})` : `${r2(kitQ)} ${kind.unit} in kit (${kitNames})`) : `${r2(looseQ)} ${kind.unit} extra (added)`;
      const looseCols = looseRows.map((lf) => ({ colour: String(lf.colour || "").trim() || "(unassigned)", qty: num(lf.qty) }));
      if (!(q > 0) && !(looseQ > 0)) return;
      // The event-wide colour summary (liveGroup below) must obey the SAME onlyFi scoping `zones` is
      // filtered by further down — otherwise a one-function view's card still folds in every OTHER
      // function's colours too (owner report 2026-11-28: Wedding's card read "Teal 125 kg · Ivory 78
      // kg" while every one of Wedding's own zones was Teal; Reception, a different function on the
      // same event, was the source of the Ivory). zones/byZone still walk every entry regardless
      // (unchanged) - they need the WHOLE event to split a zone-name's money across functions that
      // share it (qtyByZoneKey below) - only this accumulator needs narrowing.
      const inScope = onlyFi === null || onlyFi === undefined || e.fi === onlyFi;
      if (inScope) anyEntry = true;
      const isLive = !!fnPalettes && typeof fnPalettes[e.fi] === "string";
      if (inScope && !isLive) allLive = false;
      // Two or more trusses in a zone, each with fabric, each get their own entry - own size, own colours, own working, named #1, #2 -
      // not added into one (owner report 2026-12-04: a zone showed the first truss's size next to the second truss's quantities)
      const hasFabric = (x) => num(kind.qtyOf(x.fab || {})) > 0 || looseFabricRows(x.row).some((lf) => lf?.kind === kind.key && num(lf.qty) > 0);
      const multiRows = entries.filter((x) => !x.kit && x.fi === e.fi && x.zk === e.zk && hasFabric(x)).length > 1;
      // a kit element's cloth (eventPlans, ri "kit") is its own card: a FOC / ♻ Repeat truss beside it stays standing, the kit's cloth goes new
      const k = e.kit ? `${e.fi}|${e.zk}|kit` : multiRows ? `${e.fi}|${e.zk}|${e.ri || 0}` : `${e.fi}|${e.zk}`;
      // named after the kit itself (owner report 2026-12-04: ops read "Stage · kit cl..." and did not find the Buffet table cloth)
      const zName = e.kit ? `${kitNames || "Kit"} (kit cloth) · in ${e.zLabel}` : multiRows && !/\(truss #\d+\)/.test(String(e.zLabel || "")) ? `${e.zLabel} (truss #${(e.ri || 0) + 1})` : e.zLabel;
      const z = byZone.get(k) || { fi: e.fi, zoneKey: e.zk, name: zName, fnLabel: e.fnLabel || "", photo: e.photo || "", qty: 0, billQty: 0, notes: [], tier: new Set(), dims: [], colours: new Map(), standing: true };
      z.qty += q + looseQ;
      // the part of it that is billed - a kit's cloth is in the kit's rate, so it takes no share of the zone's fabric money
      z.billQty += q + looseQ - kitQ;
      // THIS kind's Repeat, not the zone chip's alone: Build's Fabric card can take masking (or Liza / curtains) off Repeat on a
      // Repeat zone (mkRep / fabLizaRep / fabCurtainRep = false) - that part is new fabric (owner report 2026-12-03).
      const kindMarked = fabricKindRepeatOn(e.row, kind.key, typeof e.repeatMarked === "boolean" ? e.repeatMarked : !!e.repeat);
      const kindRepeat = !!e.foc || (kindMarked && (typeof e.repeatBacked === "boolean" ? e.repeatBacked : !!e.repeat));
      if (!kindRepeat) z.standing = false;
      if (kindMarked && !kindRepeat) z.repeatLoaded = true; // ♻ Repeat in Build, nothing standing there before: new fabric, still marked
      const dt = trussDimsText(e.row);
      if (dt && !z.dims.includes(dt)) z.dims.push(dt);
      let rowCols;
      if (isLive) {
        // the colour this row's fabric goes in under the function's palette - a repeat zone's standing fabric too
        rowCols = [...(q > 0 ? resolveFabricAllocation(e.row?.[kind.allocField], Math.ceil(q), fabricAnchorsForRow(e.row, kind.key, anchorsForPaletteByMaterial([], fnPalettes[e.fi], kind.key)), liveStock, kind.qtyField)
          .map((a) => ({ colour: a.colour || "(unassigned)", qty: num(a.qty) })) : []), ...looseCols];
        // only new fabric counts towards what is pulled from stock; a repeat zone's is already standing
        if (!kindRepeat && inScope) rowCols.forEach((c) => {
          const ck = colourKey(c.colour);
          const g = liveGroup.get(ck) || { colour: c.colour, old: 0, new: 0 };
          g[e.row?.useNewFabric ? "new" : "old"] += c.qty;
          liveGroup.set(ck, g);
        });
      } else {
        rowCols = rowColours(kind, e, fabricPlan);
        // Deal Check's record of this row already holds its loose fabric; the row's own saved allocation (no record yet) does not
        const recorded = (Array.isArray(fabricPlan?.rows) ? fabricPlan.rows : []).some((r) => r.kind === kind.key && r.fi === e.fi && r.zk === e.zk && (r.ri || 0) === (e.ri || 0));
        if (!recorded) rowCols = [...rowCols, ...looseCols];
      }
      // collected in BOTH branches: when only some functions have a live palette the colours come from the recorded plan,
      // which a live function's kit cloth is not in either (testing agent 2026-12-04)
      if (e.kit && inScope && !kitRecorded(e, looseQ)) looseCols.forEach((c) => {
        const ck = colourKey(c.colour);
        const g = kitExtra.get(ck) || { colour: c.colour, qty: 0 };
        g.qty += c.qty;
        kitExtra.set(ck, g);
      });
      rowCols.forEach((c) => { const ck = colourKey(c.colour); const cur = z.colours.get(ck) || { colour: c.colour, qty: 0 }; cur.qty += c.qty; z.colours.set(ck, cur); });
      const note = q > 0 ? applicationText(kind, e.fab, e.row) : "";
      // Loose fabric used to just get tacked on as its own "8 pcs loose" note, joined to the main
      // one with " · " — read as one more unrelated fact, not what it actually is: extra pieces
      // ADDED on top of the calculated amount (owner ask 2026-12-01: spell out the maths, then add
      // the loose amount to it, then show the real total). Folded into one note when both exist, so
      // the whole chain (base math -> what's added -> the true total) reads left to right.
      if (note && looseQ > 0) z.notes.push(`${note} + ${extraTxt} = ${r2(q + looseQ)} ${kind.unit} total`);
      else if (note) z.notes.push(note);
      else if (looseQ > 0) z.notes.push(extraTxt);
      z.tier.add(e.row?.useNewFabric ? "New" : "Old");
      byZone.set(k, z);
    });
    // A priced line is per ZONE NAME, so a zone that exists in two functions ("stage" in Wedding and Mehendi) shares
    // one line. Each function's zone takes its share of that money by quantity — never the whole line twice.
    const qtyByZoneKey = new Map();
    byZone.forEach((z) => qtyByZoneKey.set(z.zoneKey, (qtyByZoneKey.get(z.zoneKey) || 0) + z.billQty));
    let zones = [...byZone.values()].map((z) => {
      const share = qtyByZoneKey.get(z.zoneKey) > 0 ? z.billQty / qtyByZoneKey.get(z.zoneKey) : 0;
      const exact = (moneyByZone.get(z.zoneKey) || 0) * share;
      return {
        fi: z.fi, zoneKey: z.zoneKey, name: z.name, fnLabel: multiFn ? z.fnLabel : "", photo: z.photo,
        qty: r2(z.qty), application: z.notes.join(" · "), tier: [...z.tier].join(" + "),
        dims: z.dims.join(" + "), colours: [...z.colours.values()].map((c) => ({ colour: c.colour, qty: r2(c.qty) })).sort((a, b) => b.qty - a.qty), standing: z.standing,
        repeatLoaded: !z.standing && !!z.repeatLoaded,
        amount: Math.round(exact), exactAmount: exact,
      };
    });
    // Layout not synced yet: fall back to the priced lines themselves, so the fabric still shows.
    if (!zones.length) {
      zones = kindLines.map((l) => ({
        fi: null, zoneKey: zoneOfLine(l), name: pretty(zoneOfLine(l)) || "Zone", fnLabel: "", photo: "", dims: "", colours: [],
        qty: r2(l.qty), application: "", tier: (String(l.name).match(LINE_RE) || [])[2] || "", amount: Math.round(Number(l.total) || 0),
      }));
    }
    if (!zones.length) return;
    // every line of this fabric is folded away, whichever function is being looked at
    kindLines.forEach((l) => groupedLineIds.add(l.id));
    const allFnAmount = Math.round(kindLines.length ? kindLines.reduce((s, l) => s + (Number(l.total) || 0), 0) : zones.reduce((s, z) => s + (z.exactAmount ?? z.amount), 0));
    if (onlyFi !== null && onlyFi !== undefined) {
      zones = zones.filter((z) => z.fi === onlyFi);
      if (!zones.length) return;
    }
    const qty = r2(zones.reduce((s, z) => s + z.qty, 0));
    const amount = (onlyFi === null || onlyFi === undefined) ? allFnAmount : Math.round(zones.reduce((s, z) => s + (z.exactAmount ?? z.amount), 0));
    const stockRows = Array.isArray(stock?.[kind.stockKey]) ? stock[kind.stockKey] : [];
    // a colour can have several stock rows (grades): the one carrying the reference photo first, so the photo is not lost to a bare row
    const stockOf = (name) => stockRows.find((r) => r && colourKey(r.colour) === colourKey(name) && r.photo) || stockRows.find((r) => r && colourKey(r.colour) === colourKey(name)) || {};
    // the colours of the whole fabric: worked out live when every row of it belongs to a function with a palette, else what Deal Check recorded
    let planColours = (anyEntry && allLive)
      ? [...liveGroup.values()].map((g) => ({ colour: g.colour, qty: Math.ceil(g.old + g.new), qtyOld: Math.ceil(g.old), qtyNew: Math.ceil(g.new) })).filter((c) => c.qty > 0)
      : (Array.isArray(fabricPlan?.[kind.key]) ? fabricPlan[kind.key] : []);
    // only on top of a plan that HAS colours: with none, the pull falls back to the zones' fresh total (which holds the kit
    // cloth already) - adding the kit alone would turn that fallback off and drop the truss's own fabric (testing agent 2026-12-04)
    if (!(anyEntry && allLive) && kitExtra.size && planColours.length) {
      // the kit cloth the recorded plan is missing, as Old stock (it is in the kit's rate) - same rounding up per colour
      const merged = new Map(planColours.map((c) => [colourKey(c.colour), { ...c }]));
      kitExtra.forEach((k, ck) => {
        const cur = merged.get(ck) || { colour: k.colour, qty: 0, qtyOld: 0, qtyNew: 0 };
        // rounded up once: on the recorded rows' own (unrounded) old qty of this colour when the plan has them, not on its
        // already-rounded total (ceil(ceil(10.2) + 12.5) = 24 where 23 is the need)
        const rawRows = recRows.filter((r) => r.tier !== "new" && colourKey(r.colour) === ck);
        const base = rawRows.length ? rawRows.reduce((t, r) => t + num(r.qty), 0) : (Number(cur.qtyOld) || 0);
        const old = Math.max(Number(cur.qtyOld) || 0, Math.ceil(base + k.qty));
        merged.set(ck, { ...cur, qtyOld: old, qty: old + (Number(cur.qtyNew) || 0) });
      });
      planColours = [...merged.values()];
    }
    let colours = planColours
      .map((c) => {
        const s = stockOf(c.colour);
        // what Fabric Stock holds of this colour, every grade row added (old + new) - shown when a planner taps the colour
        const rowsOf = stockRows.filter((r) => r && colourKey(r.colour) === colourKey(c.colour));
        const stockOld = r2(rowsOf.reduce((t, r) => t + num(r[kind.qtyField]), 0));
        const stockNew = r2(rowsOf.reduce((t, r) => t + num(r[`${kind.qtyField}New`]), 0));
        return { colour: c.colour || "(unassigned)", qty: r2(c.qty), qtyOld: r2(c.qtyOld), qtyNew: r2(c.qtyNew), photo: s.photo || "", hex: s.hex || "", stockOld, stockNew, inStock: rowsOf.length > 0 };
      })
      .sort((a, b) => b.qty - a.qty);
    // each zone's colours with the colour's own stock photo; an event without per-zone colours yet shows its one colour when the fabric has just one
    zones = zones.map((z) => {
      // (not on a ♻ Repeat zone: the plan's colours are the NEW fabric's, the standing fabric's colour is not recorded there)
      const list = (z.colours && z.colours.length) ? z.colours : (colours.length === 1 && z.fi != null && !z.standing ? [{ colour: colours[0].colour, qty: z.qty }] : []);
      return { ...z, colours: list.map((c) => { const s = stockOf(c.colour); return { ...c, photo: s.photo || "", hex: s.hex || "" }; }) };
    });
    zones.sort((a, b) => b.qty - a.qty);
    zones = zones.map(({ exactAmount, ...z }) => z);
    // every zone of this fabric is on Repeat: nothing new to pull, so no colours to pull - which is not the same as no colour picked
    const standingOnly = zones.length > 0 && zones.every((z) => z.standing);
    const standingCols = standingOnly ? [...new Set(zones.flatMap((z) => (z.colours || []).map((c) => c.colour)))] : [];
    const firstStanding = standingOnly ? zones.flatMap((z) => z.colours || [])[0] : null;
    // Every zone on Repeat pulls nothing, whatever an older Deal Check sync recorded: an event whose zones were set to Repeat after its
    // last sync still carries that sync's colours (fabricPlan), which the load list would load while the same pieces are listed as
    // standing at the venue (test report 2026-11-27). The live palette path has no colours here already.
    if (standingOnly) colours = [];
    // What is pulled from stock - always the NEW fabric only (a ♻ Repeat zone's fabric is already standing at the venue):
    //  - colours picked (whole event): the colours added up, each rounded UP to a whole kg / piece, so a little more than the zones'
    //    exact figure (owner report 2026-11-26, Rajiv Tangri: Maroon 10 + Ivory 8 = 18 kg while the card said 16 kg);
    //  - otherwise (no colour yet, or a function with no live palette of its own, whose colours fall back to the whole
    //    event's fabricPlan - onlyFi alone no longer forces this fallback, see liveGroup's own onlyFi scoping above):
    //    the non-Repeat zones' total.
    // qty stays every zone's total (the zone list and its share bar); standingQty is the Repeat zones' part of it.
    const freshQty = r2(zones.filter((z) => !z.standing).reduce((s, z) => s + (Number(z.qty) || 0), 0));
    const standingQty = r2(Math.max(0, qty - freshQty));
    const pullQty = (onlyFi === null || onlyFi === undefined) && colours.length ? r2(colours.reduce((s, c) => s + (Number(c.qty) || 0), 0)) : freshQty;
    const roundedUp = (onlyFi === null || onlyFi === undefined) && colours.length > 0;
    groups.push({
      key: kind.key, label: kind.label, unit: kind.unit, emoji: kind.emoji, qty, pullQty, freshQty, standingQty, roundedUp, amount, zones, colours, standingOnly,
      photo: colours[0]?.photo || firstStanding?.photo || "", hex: colours[0]?.hex || firstStanding?.hex || "",
      colourText: colours.length ? colours.map((c) => `${c.colour} ${c.qty} ${kind.unit}`).join(" · ")
        : standingOnly ? `♻ Repeat · standing${standingCols.length ? " " + standingCols.join(", ") : ""}` : "No colour picked yet",
    });
  });
  return { groups, groupedLineIds };
}

// What a fabric's ♻ Repeat zones already have standing at the venue (no new fabric loaded for them), per colour when the zone's
// colour is known: [{ key, label, colour, qty, unit, photo }]. Owner ask 2026-11-26: the site / ops must see the exact extra to bring,
// with what is already there from the Repeat zones apart.
export function fabricStandingOf(groups) {
  const out = [];
  (Array.isArray(groups) ? groups : []).forEach((g) => {
    const by = new Map();
    (g.zones || []).filter((z) => z.standing && z.qty > 0).forEach((z) => {
      const cols = (z.colours || []).filter((c) => c.qty > 0);
      if (!cols.length) { const cur = by.get("") || { colour: "", qty: 0, photo: "" }; cur.qty += z.qty; by.set("", cur); return; }
      // the zone's own exact figure, split over its colours by their share (a row's colours are rounded up, or a saved allocation can be stale)
      const tot = cols.reduce((s, c) => s + c.qty, 0);
      cols.forEach((c) => { const k = colourKey(c.colour); const cur = by.get(k) || { colour: c.colour, qty: 0, photo: c.photo || "" }; cur.qty += z.qty * (c.qty / tot); by.set(k, cur); });
    });
    by.forEach((v) => out.push({ key: g.key, label: v.colour ? `${g.label} - ${v.colour}` : g.label, colour: v.colour, qty: r2(v.qty), unit: g.unit, photo: v.photo || g.photo || "" }));
  });
  return out;
}

// The flat load list (Truck planning, loading checklist, receiving) carries the same per-zone fabric lines ("Liza Fabric (Old) · stage", "· entry" ...)
// with no photo, and trucks key them by name, so the zones of one fabric share one load. Fold them into what is physically loaded: one line per fabric
// colour ("Liza Fabric - Powder Blue", 112 kg, with the colour's photo), or one line for the fabric when no colour is picked yet.
// `flat` is the list, `groups` come from buildFabricGroups (whole event). Lines that are not fabric lines keep their place; the folded lines go where the
// first fabric line was.
export function foldFabricLines(flat, groups) {
  const list = Array.isArray(flat) ? flat : [];
  if (!list.some((l) => isFabricLine(l)) || !Array.isArray(groups) || !groups.length) return list;
  const folded = [];
  groups.forEach((g) => {
    const colours = (g.colours || []).filter((c) => c.qty > 0);
    const sum = colours.reduce((s, c) => s + c.qty, 0);
    // a ♻ Repeat zone's fabric is already standing at the venue: never part of what is loaded (the colours above already leave it out)
    const standing = r2((g.zones || []).filter((z) => z.standing).reduce((s, z) => s + (Number(z.qty) || 0), 0));
    if (colours.length) {
      colours.forEach((c) => folded.push({ id: `fabric:${g.key}:${c.colour}`, invId: null, name: `${g.label} - ${c.colour}`, photo: c.photo || "", hex: c.hex || "", qty: c.qty, qtyUnit: g.unit, unit: 0,
        total: sum > 0 ? Math.round((g.amount * c.qty) / sum) : 0, sub: `${g.unit} · fabric`, prodOrBuy: null, byFn: null }));
    } else {
      // no colour picked yet: the fabric's total less its Repeat zones (owner report 2026-11-26: Liza 33.58 kg "need" counted the Repeat zones' fabric too)
      const fresh = r2(Math.max(0, (Number(g.qty) || 0) - standing));
      // the money follows the quantity: the Repeat zones' share is not on this line
      const total = (Number(g.qty) || 0) > 0 ? Math.round((g.amount * fresh) / g.qty) : g.amount;
      if (fresh > 0) folded.push({ id: `fabric:${g.key}`, invId: null, name: g.label, photo: "", hex: "", qty: fresh, qtyUnit: g.unit, unit: 0, total, sub: `${g.unit} · fabric`, prodOrBuy: null, byFn: null });
    }
  });
  const out = [];
  let placed = false;
  list.forEach((l) => {
    if (!isFabricLine(l)) { out.push(l); return; }
    if (!placed) { out.push(...folded); placed = true; }
  });
  return out;
}
