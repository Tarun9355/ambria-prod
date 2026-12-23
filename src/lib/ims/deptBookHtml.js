// ═══ The department production book's HTML content ═══
// Ported out of DepartmentOpsTab.jsx's own `buildReportHtml` closure so a second caller (the Site
// Supervisor page's "Download PDF (all departments)" button) can build the exact same combined
// book without re-deriving this ~1700-line template a second time. DepartmentOpsTab.jsx itself now
// calls `buildDeptBookHtml` too, instead of keeping a second copy.
//
// Every former free variable this closure read from DepartmentOpsTab.jsx's component scope is now
// a field on the `ctx` object passed in — see `buildDeptBookHtml`'s own destructure for the exact
// list. The dead money/inventory/crew/spend block (`moneyBlock`/`invRows`/`crewRows`/`spendRows` —
// built but never put into the printed template) was dropped during this move, along with the
// `income`/`discount`/`hasActuals`/`actualCost`/`mandiSpend`/`expenses`/`mpRows`/`mpCost`/
// `dayWise`/`lineCost` inputs it alone needed.
import { fmt } from "../format";
import { walkKitUnits, flowerPaletteHexFor } from "./helpers";
import { DEPTS } from "./deptClassify";
import { TRUCK_EXTRA_SRC, truckExtraRowsOf } from "./truckExtraBlocks";
import { tripsOf } from "./eventTrucks";
import { isTrussFoc, isPlatformFoc } from "../studio/foc.js";
import { venueWithParent, standingQty, fixedVenueFor } from "./fixedVenues";
import { ZONE_META, trussBaseArea, CARPET_OFF, carpetPricingFor, carpetTakesStockPick } from "../studio/taxonomy";
import { structureFloorOfRow, structureFloorItemsOf } from "./structureFloor.js";
import { venueKey } from "../venueKey.js";
import { prefsOf, floorSqftOf } from "../studio/carpetPrefs";
import { carpetKey, carpetStockFor, validDecision, carpetNotesForRows, carpetPrefNotesForRows } from "./carpetPlan";
import { elementStockFor, elementKey, choiceNotesForRows, preferenceNotesForRows } from "./elementPlan";
import { loadOnDate } from "./loadByDate";
import { elementChoices } from "../studio/elementPrefs";
import { orderZoneKeys } from "./zoneOrder";
import { calcZoneFabric, dcFabricMultOf, repeatCatFor, trussInvForMaterial, parseFlowerPalette, parseFabricPalette, platformLizaKg } from "../studio/pricing";
import { resolveBeamSegment, resolvePillarHeight } from "./trussEngine";
import { platformPullPlansByFn } from "./platformEngine";
import { riserPullRows } from "./platformRisers";
import { trussDiagramSvg } from "./trussDiagramSvg";
import { editedBayResolver } from "./trussPlanEdits";
import { fitUrl } from "../studio/thumb.js";
import { matchFlowerPattern, resolveSizeKey, sizeClassToPatternKey, resolveMandiFlower, mapIsFull } from "./flowerHelpers";
import { swatchHexFor } from "../studio/colours";
import { buildFabricGroups, isFabricLine, trussDimsText } from "./fabricGroups";
import { mandiHow } from "./floralHow";
import { buildEventSwap, swappedRecipeFlower } from "./mandiSwap";
import { realLineTaker, fullRecipeLines } from "./floralBook";
import { pdfT, pdfUnit, pdfDate, pdfDateTime, hindiReportHtml, HI_FONT_FAMILIES } from "./pdfI18n";
import { nameKey, normName, needsHindi } from "./hindiNames";
import { toHindi } from "./hindiTranslit";
import { splitCrewByDept } from "./crewSplit";
import { roundKg } from "./qtyShown";
import { gensetsForFn, totalKva } from "./gensetPlan";

// ── THE ZONE PAGE'S DOT TILE, AS A PNG ──
// The faint gold dot grid behind each zone page was an SVG data URL. Older WebKit (iOS 14 and
// below, still on the crew's older phones) taints a canvas the moment an SVG image is drawn into
// it, so html2canvas could draw the page but toDataURL then threw "The operation is insecure" —
// for every zone page, photos or not, since the dots are on all of them. A PNG tile drawn here
// looks the same and never taints. Drawn at 2x and shown at 18px so it stays crisp at the export's
// 1.5x scale. Falls back to the SVG if a canvas is unavailable.
const DOT_TILE_SVG = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='18' height='18'%3E%3Ccircle cx='3' cy='3' r='1.1' fill='%23B8935A' fill-opacity='.32'/%3E%3C/svg%3E";
let dotTileOnce = null;
export const dotTileUrl = () => {
  if (dotTileOnce) return dotTileOnce;
  try {
    const c = document.createElement("canvas"); c.width = 36; c.height = 36;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "rgba(184,147,90,0.32)";
    ctx.beginPath(); ctx.arc(6, 6, 2.2, 0, Math.PI * 2); ctx.fill();
    dotTileOnce = c.toDataURL("image/png");
  } catch { dotTileOnce = DOT_TILE_SVG; }
  return dotTileOnce;
};

// ── Paint / print, as the build asked for them ──
// Neither survives Deal Check's department snapshot: a held row is only "Wooden Arch x6", and the
// print row only "🖨 Print / signage" with a count of jobs. The build itself (functionsDetail) still
// carries both — each element's paintAllocation (or the legacy single paintOverride) and each
// zone's prints — so the inventory list and the PDF read them from there.
// Paint is the same rule Studio's normalizePaintAllocation uses: a colour equal to the item's own
// base colour (Ivory when unset) is no repaint. It is keyed by inventory id and by name, matched
// to a held row the same way invFnQty matches quantities.
// A small paint-palette icon beside "Paint" on an item that goes out painted (owner ask 2026-11-21) — inline SVG, not an
// emoji, so it prints the same in every browser and in the PDF.
export const PAINT_ICON = `<svg class="pi" viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path fill="#C2410C" d="M12 3a9 9 0 0 0 0 18c1 0 1.8-.8 1.8-1.8 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-1 .8-1.8 1.8-1.8H16a5 5 0 0 0 5-5c0-3.9-4-7-9-7zm-5.5 9a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm3-4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm5 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm3 4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z"/></svg>`;
export const paintText = (m) => (m ? [...m].map(([c, q]) => `${c} ×${q}`).join(", ") : "");
export const elPaint = (el, inv) => {
  const base = String(inv?.baseColour || "Ivory");
  const allocs = Array.isArray(el?.paintAllocation) && el.paintAllocation.length
    ? el.paintAllocation.map(a => ({ qty: Number(a?.qty) || 0, colour: String(a?.colour || "") }))
    : el?.paintOverride ? [{ qty: Number(el?.qty) || 0, colour: String(el.paintOverride) }] : [];
  return allocs.filter(a => a.qty > 0 && a.colour && a.colour !== base);
};
export const addPaint = (m, allocs) => { allocs.forEach(a => m.set(a.colour, (m.get(a.colour) || 0) + a.qty)); return m; };
export function buildFinish(fnList, inventory, printMaterials) {
  const invMap = new Map((inventory || []).map(i => [String(i.id), i]));
  const paintById = new Map(), paintByName = new Map(), prints = [];
  const add = (m, k, allocs) => { if (k && allocs.length) m.set(k, addPaint(m.get(k) || new Map(), allocs)); };
  const fns = (fnList || []).filter(Boolean);
  fns.forEach((fd, fi) => {
    const on = (zk) => !(fd.enabledEls && fd.enabledEls[zk] === false);
    Object.entries(fd.elements || {}).forEach(([zk, els]) => {
      if (!on(zk)) return;
      (Array.isArray(els) ? els : []).forEach(el => {
        if (el?.foc) return; // left at the venue — nothing gets repainted
        const id = el?.invId || el?.imsId;
        const inv = id ? invMap.get(String(id)) : null;
        const allocs = elPaint(el, inv);
        if (id) add(paintById, String(id), allocs);
        add(paintByName, String(el?.name || inv?.name || "").trim().toLowerCase(), allocs);
      });
    });
    Object.entries(fd.zones || {}).forEach(([zk, z]) => {
      if (!on(zk)) return;
      (Array.isArray(z?.prints) ? z.prints : []).forEach(p => {
        const w = Number(p?.areaW) || 0, d = Number(p?.areaD) || 0;
        if (!(w > 0 && d > 0)) return; // an untouched blank row
        const m = (Array.isArray(printMaterials) ? printMaterials : []).find(x => x && x.id === p.material);
        // Build's print row can name the inventory item it goes on and carry a reference image of
        // the artwork — the "which" and the "what" of the job.
        const onInv = p.invId ? invMap.get(String(p.invId)) : null;
        const ref = String(p.refImageUrl || "").trim();
        prints.push({
          on: onInv?.name || "",
          ref: /^https?:\/\//i.test(ref) ? ref : "",
          material: m?.name || String(p.material || "Print"),
          size: `${w} x ${d} ft`,
          qty: Math.max(1, Math.round(Number(p.qty) || 1)),
          zone: fd.zoneNames?.[zk] || ZONE_META[zk]?.label || String(zk).replace(/[_-]+/g, " ").replace(/\b\w/g, c => c.toUpperCase()),
          fn: fns.length > 1 ? [fd.type || `Function ${fi + 1}`, fd.date].filter(Boolean).join(" · ") : "",
        });
      });
    });
  });
  // the item's paint as colour -> qty (paintMapFor, for the colour squares) and as plain text (paintFor)
  const paintMapFor = (row) => (row?.invId && paintById.get(String(row.invId))) || paintByName.get(String(row?.name || "").trim().toLowerCase()) || null;
  const paintFor = (row) => paintText(paintMapFor(row));
  const printLine = (p) => `${p.material} · ${p.size}${p.qty > 1 ? ` ×${p.qty}` : ""}${p.on ? ` on ${p.on}` : ""} — ${p.zone}${p.fn ? ` (${p.fn})` : ""}`;
  return { paintFor, paintMapFor, prints, printLine };
}

// Builds the production book's HTML — called once per export: one pass with `combined: true` for
// the "All departments" book (dept-agnostic — see the module comment up top), or once per
// department for a single-department book. Ported verbatim out of DepartmentOpsTab.jsx's own
// `buildReportHtml` closure; every former free variable is now read off `ctx` instead, so this
// function has no dependency on which department tab happens to be open in that component.
export function buildDeptBookHtml(ctx, zoneLabels = {}, logos = {}, opts = {}) {
  const {
    dept, sel, inventory, blocks, settings, trussInv, catToDept, authUser,
    flowerPatterns, mandiCatalogue, floralModeBySub, fvSettings, trVenues,
    blockedItemsGrouped = [], blockedItems = [], trucks = [], movements = [], fabricReqRows = [],
    trussPlanOf, fabricEntriesOf, fabricPalettesOf, carpetPlanOf, elementPlanOf, zoneLabelFor,
    zoneAdminOrder, dealCheckMode, preparedBy,
    siteSupervisors = [], // the supervisors fixed at the event's venue (Admin → Supervisors; lib/ims/fixedVenues siteSupervisorsFor)
  } = ctx;
  // Mirrors DepartmentOpsTab.jsx's own `venueOf`/`eventDate` — kept local rather than added to ctx
  // since both are one-line derivations of `sel`/`settings` already in scope.
  const venueOf = (eo) => venueWithParent(settings, eo?.functionsDetail?.[0]?.venue || eo?.venue || "");
  const selDateStr = sel ? (sel?.functionsDetail?.[0]?.date || sel?.date || sel?.eventDate || "") : "";
    const combined = !!opts.combined;
    // A shared book (owner ask 2026-11-11: Fabric and Tenting get ONE common PDF): opts.depts names every department in it; each section that
    // belongs to one of them shows, and an item of any of them is "mine". A single-department book is the set of just `dept`.
    const bookDepts = !combined && Array.isArray(opts.depts) && opts.depts.length > 1 ? opts.depts : [dept];
    const group = bookDepts.length > 1;
    const inBook = (d) => bookDepts.includes(d);
    // department tags on the zone cards: the all-departments book, and a shared book (which of its departments each item is)
    const tagDepts = combined || group;
    // The book's language (Planning's EN | हिं toggle). Every word the book prints goes through t(); data does not.
    const lang = opts.lang === "hi" ? "hi" : "en";
    const t = pdfT(lang);
    // hn(): a DATA name (item, zone, colour, flower, client, venue…) in the Hindi book is printed in Devanagari as the
    // crew says it (lib/ims/hindiNames - opts.names, key → Hindi). A name not known yet prints as it is and is noted in
    // opts.collect, so the export can ask for it and build again; meanwhile it is spelled offline (lib/ims/hindiTranslit), so the
    // book is Hindi even when the AI cannot answer. English: the name exactly as given.
    const nameMap = opts.names instanceof Map ? opts.names : null;
    const nameMiss = opts.collect instanceof Set ? opts.collect : null;
    const hn = (s) => {
      if (lang !== "hi" || s == null || s === "" || !needsHindi(s)) return s;
      const hi = nameMap && nameMap.get(nameKey(s));
      if (hi) return hi;
      if (nameMiss) nameMiss.add(normName(s));
      return toHindi(s);
    };
    // A size ("5 × 12 inches") with its unit word in Hindi - not a name, so not asked of the AI.
    const hd = (d) => lang === "hi" ? toHindi(d) : d;
    // A unit after a quantity ("1.5 bundle") in the book's language - lib/ims/pdfI18n's fixed list, a unit not in it as given.
    const hu = (u) => pdfUnit(lang, u);
    // A paint line ("Gold ×2, Silver ×1") with each colour through hn().
    const paintHn = (txt) => lang !== "hi" ? txt : String(txt || "").split(", ").map(part => part.replace(/^(.*) ×(\S+)$/, (m, c, q) => `${String(c).split(" + ").map(hn).join(" + ")} ×${q}`)).join(", ");
    // Each paint colour with a small square of that colour before it (owner ask 2026-11-21) — "Gold + White" gets one
    // square per colour. The colour comes from the colour catalogue (swatchHexFor), the same as the fabric swatches.
    const paintHtml = (m) => (m && m.size ? [...m].map(([c, q]) => {
      const parts = String(c).split(" + ").map(s => s.trim()).filter(Boolean);
      const squares = parts.map(p => `<i class="psq" style="background:${esc(swatchHexFor(p, settings?.colourCatalogue))}"></i>`).join("");
      // <em>, not <span>: the item card styles every span in a row as its label (uppercase, orange)
      return `<em class="pcol">${squares}${esc(parts.map(p => (lang === "hi" ? hn(p) : p)).join(" + "))} ×${esc(q)}</em>`;
    }).join(", ") : "");
    const bookTitle = combined ? t("All departments") : bookDepts.map(d => t(d)).join(" & ");
    // A flower piece's real / artificial split in numbers, the share that is 0 left out (owner ask 2026-11-11): "Real 100%",
    // "Artificial 100%", else both - "Artificial 70% · Real 30%". `real` is the real share, 0-100.
    const mixText = (real) => real >= 100 ? `${t("Real")} 100%` : real <= 0 ? `${t("Artificial")} 100%` : t("Artificial {art}% · Real {real}%", { art: 100 - real, real });
    // Anything that reaches the page goes through this first. The values are client names,
    // venues, crew types and item names typed by staff in Studio — an apostrophe or a stray
    // "<" in one of them would otherwise break the markup or inject into it.
    const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const money = (v) => esc(fmt(Math.round(Number(v) || 0)));
    // A weight in kilos as the crew loads it (owner ask 2026-11-13): whole kilos, one decimal under a kilo (never "0 kg").
    // Only kilos - a recipe's 0.75 bundle is a real amount and keeps its decimals.
    const kgR = roundKg;
    // data-block marks a unit the paginator will try to keep on one page. Sections are the
    // natural unit: a heading stranded at the foot of a page with its table overleaf is the
    // single thing that makes a generated report look generated.
    // S / M / B spelled out: a lone "S" on a card is a letter, "Small" is an instruction.
    const SMB_LABEL = { S: t("Small"), M: t("Medium"), B: t("Big") };
    // "1st choice" … for a ranked preference (carpets, overlay / cushion cover designs).
    const CHOICE_LBL = [t("1st choice"), t("2nd choice"), t("3rd choice"), t("4th choice")];
    const choiceLbl = (i) => CHOICE_LBL[i] || t("{n}th choice", { n: i + 1 });
    let sectionNo = 0;
    const sect = (title, body) => {
      if (!body) return "";
      sectionNo += 1;
      return `<section data-block><div class="sh"><span class="sn">${String(sectionNo).padStart(2, "0")}</span><h3>${esc(title)}</h3><i></i></div>${body}</section>`;
    };
    /* ── A HEADING IS ALIGNED BY ITS OWN COLUMN, NOT BY ITS POSITION ──
       This right-aligned every heading after the first, on the assumption that only column one
       holds words and the rest hold figures. Half the tables in this book break that assumption
       — the truck list (vehicle, driver, phone, status), tenting by zone, dismantle routing —
       so their headings sat hard right above left-aligned data, a column's width apart from the
       values they name. That is what "nothing lines up" looks like.
       The first body row is the authority: a column whose cell is marked numeric gets a numeric
       heading, everything else gets a plain one. Any table added later inherits it for free,
       which is the point — the old rule was a guess that no new table could know it had to meet. */
    const table = (heads, rows, widths) => {
      if (!rows.length) return "";
      const cells = rows[0].match(/<td\b[^>]*>/g) || [];
      const numeric = (i) => /class="[^"]*\bn\b[^"]*"/.test(cells[i] || "");
      return `<table><colgroup>${widths.map(w => `<col style="width:${w}">`).join("")}</colgroup><thead><tr>${heads.map((h, i) => `<th${numeric(i) ? ' class="n"' : ""}>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>`;
    };

    const venue = venueOf(sel) || "—";

    /* Inventory, with each kit's components indented beneath it — the components sum to the kit
       line, which is the one comparison this section exists to support. */
    const finish = buildFinish(sel?.functionsDetail, inventory, settings?.printMaterials);
    // finish.printLine with its one English word ("on") through t(); the English book keeps finish's own line.
    const printLineT = (p) => lang !== "hi" ? finish.printLine(p)
      : `${hn(p.material)} · ${p.size}${p.qty > 1 ? ` ×${p.qty}` : ""}${p.on ? ` ${t("on {item}", { item: hn(p.on) })}` : ""} — ${hn(p.zone)}${p.fn ? ` (${hn(p.fn)})` : ""}`;

    const truckRows = trucks.map((tk, i) =>
      `<tr><td>${t("Truck {n}", { n: i + 1 })}</td><td>${esc(tk.vehicle || "—")}</td><td>${esc(tk.driver || "—")}</td><td>${esc(tk.phone || "—")}</td><td>${esc(tk.status || "—")}</td></tr>`);

    /* ── WHAT IS ACTUALLY GOING ON THE TRUCKS ──
       The truck table used to carry a "Load" column reading "7 items", which is a number nobody
       can load from: it says how many distinct lines a truck was ticked against, not what they
       are or how many of each. The list below is the thing the loading screen shows and the
       thing a loader needs — every physical item by name with its full quantity.
       Built from the FLAT list (blockedItems), so a kit appears as its shell plus each part as
       its own line, exactly as it is carried, rather than as one row saying "console".
       Ordering is left alone: it is the loading screen's own order, and two lists that disagree
       about sequence are worse than one that is not sorted the way you would choose. */
    const loadUnits = blockedItems.reduce((a, it) => a + (Number(it.qty) || 0), 0);
    // Deal Check's print row is only a count of jobs — each job is spelt out under it, and a
    // painted item carries its colours, so neither is loaded blind.
    // An overlay / cushion cover whose 1st choice is held but Planning decided another design (or arranged it separately): the held line still
    // names the 1st choice, so say what the crew uses instead.
    const decidedInstead = new Map();
    if (!dealCheckMode) elementPlanOf().rows.forEach(r => {
      if (!r.other && (!r.decidedId || r.decidedId === r.prefs[0]?.id)) return;
      const nm = r.other ? t("arranged separately") : ([...r.options, r.manual].filter(Boolean).find(o => o.id === r.decidedId) || {}).name || t("another design");
      const k = String(r.prefs[0]?.id);
      decidedInstead.set(k, [...(decidedInstead.get(k) || []), `${hn(nm)} × ${r.qty}`]);
    });
    const loadRows = blockedItems.map(it => {
      const paint = finish.paintFor(it);
      const paintMap = finish.paintMapFor(it);
      const sub = (it.kitOf ? `<div class="sub">${t("part of {kit}", { kit: esc(hn(it.kitOf)) })}</div>` : "")
        + (it.invId && decidedInstead.has(String(it.invId)) ? `<div class="sub">${t("Planning chose instead: {list}", { list: esc(decidedInstead.get(String(it.invId)).join(", ")) })}</div>` : "")
        + (paint ? `<div class="sub">${PAINT_ICON}${t("Paint: {paint}", { paint: paintMap ? paintHtml(paintMap) : esc(paintHn(paint)) })}</div>` : "")
        + (it.sub === "print" ? finish.prints.map(p => `<div class="sub">${esc(printLineT(p))}</div>`).join("") : "");
      return `<tr><td>${esc(hn(it.name))}${sub}</td><td class="n b">${esc(it.qtyUnit === "kg" ? kgR(it.qty) : it.qty)}</td></tr>`;
    });

    const moveRows = movements.map(m =>
      `<tr><td>${esc(hn(m.name))}</td><td>${esc(m.type === "transfer" ? t("Transfer → {to}", { to: hn(m.toEventName) || t("site") }) : m.type === "damage" ? t("Damaged") : t("Back to production house"))}</td><td class="n">${esc(m.qty)}</td><td>${esc(m.by || "—")}</td></tr>`);

    const fabRows = inBook("Fabric") ? fabricReqRows.flatMap(ft => ft.rows.map(r =>
      `<tr><td>${esc(t(ft.label))} · ${r.colour && r.colour !== "(unassigned)" ? `<span style="display:inline-block;width:9px;height:9px;border-radius:2px;border:1px solid rgba(0,0,0,.18);background:${esc(r.hex)};margin-right:5px;vertical-align:middle"></span>` : ""}${esc(r.colour === "(unassigned)" ? t("(unassigned)") : hn(r.colour))}</td><td class="n">${esc(ft.unit === "kg" ? kgR(r.required) : r.required)} ${esc(hu(ft.unit))}</td><td class="n">${esc(ft.unit === "kg" ? kgR(r.avail) : r.avail)} ${esc(hu(ft.unit))}</td><td class="n ${r.short > 0 ? "bad" : "ok"}">${r.short > 0 ? t("short {n}", { n: `${esc(ft.unit === "kg" ? kgR(r.short) : r.short)} ${esc(hu(ft.unit))}` }) : t("ok")}</td></tr>`)) : [];

    // ── ARTIFICIAL FLOWERS & GREENS ── the bunches the Floral book sends out, worked to kilos the way Deal Check does it (bunches ÷ bunches per kg),
    // and the specific colours to pull. Per function when the event has more than one (floralDetail), then the whole event. No rupees: this book is for the crew.
    // Floral book only: the all-departments book carries no flower sections (owner ask) - its Mandi & Kits pages list kits only.
    const artPlan = !combined && inBook("Floral") ? sel?.floralPlan?.artificial : null;
    // Artificial flowers and greens go out in whole bunches - 10.4 is 11 to pull (owner ask 2026-10-31). Only these two are
    // rounded; the mandi flowers in a recipe keep their decimals. Rounded to 2 places first so a float like 10.000000001 stays 10.
    const artBunches = (n) => Math.ceil(Math.round((Number(n) || 0) * 100) / 100);
    const artRows = [], artColourRows = [];
    if (artPlan && ((Number(artPlan.flowerBunches) || 0) > 0 || (Number(artPlan.greenBunches) || 0) > 0)) {
      const artRow = (label, bunches, bpk, kg) => `<tr><td>${esc(label)}</td><td class="n">${esc(bunches)}</td><td class="n">${esc(bpk)}</td><td class="n">${esc(kg)} kg</td></tr>`;
      const fd = sel?.floralDetail && typeof sel.floralDetail === "object" ? sel.floralDetail : {};
      const fdKeys = Object.keys(fd).sort((a, b) => Number(a) - Number(b));
      // Whole bunches: a function's total adds up each arrangement's own bunches, each rounded up (artBunches) - the same
      // figures the zone pages print under each arrangement, so the two cannot disagree. A function synced before artZones
      // existed keeps Deal Check's own total, rounded up.
      const fnBunches = (f, kind) => Array.isArray(f?.artZones) && f.artZones.length
        ? f.artZones.reduce((t, a) => t + artBunches(a[kind]), 0)
        : artBunches(f?.art?.[kind]?.bunches);
      const kgOf = (b, bpk) => (Number(bpk) > 0 ? kgR(b / bpk) : 0);
      const fnRows = fdKeys.map(k => ({ k, f: fd[k] || {}, fl: fnBunches(fd[k], "flower"), gr: fnBunches(fd[k], "green") }));
      const multi = fnRows.filter(r => r.fl > 0 || r.gr > 0).length > 1;
      if (multi) fnRows.forEach(({ k, f, fl, gr }) => {
        const tag = [hn(f.fnType) || t("Function {n}", { n: Number(k) + 1 }), f.fnDate].filter(Boolean).join(" · ");
        if (fl > 0) artRows.push(artRow(`${tag} — ${t("Flower bunches")}`, fl, `${artPlan.flowerBPK} / kg`, kgOf(fl, artPlan.flowerBPK)));
        if (gr > 0) artRows.push(artRow(`${tag} — ${t("Green bunches")}`, gr, `${artPlan.greenBPK} / kg`, kgOf(gr, artPlan.greenBPK)));
      });
      const allFl = fnRows.length ? fnRows.reduce((s, r) => s + r.fl, 0) : artBunches(artPlan.flowerBunches);
      const allGr = fnRows.length ? fnRows.reduce((s, r) => s + r.gr, 0) : artBunches(artPlan.greenBunches);
      if (allFl > 0) artRows.push(artRow(multi ? `${t("All functions")} — ${t("Flower bunches")}` : t("Flower bunches"), allFl, `${artPlan.flowerBPK} / kg`, kgOf(allFl, artPlan.flowerBPK)));
      if (allGr > 0) artRows.push(artRow(multi ? `${t("All functions")} — ${t("Green bunches")}` : t("Green bunches"), allGr, `${artPlan.greenBPK} / kg`, kgOf(allGr, artPlan.greenBPK)));
      (Array.isArray(artPlan.colorSplit) ? artPlan.colorSplit : []).forEach(c => artColourRows.push(`<tr><td>${esc(hn(c.name) || t("Artificial bunch"))}</td><td class="n">${esc(c.qty)}</td></tr>`));
    }

    /* ── ZONE LAYOUT PAGES ──
       One page per zone of the event: the zone's reference photo in the middle band, and this
       department's items that go into that zone as cards above and below it, each with an arrow
       to the photo. A card carries the item's own photo, qty, dimensions and the zone it goes in.
       Built from the event order's functionsDetail — each function's zone element lists
       (`elements[zoneKey]`), zone photos (`elSelectedPhoto`) and zone dims — with each element
       resolved to its inventory item (by invId / imsId, else by name) for the photo and dims.
       An element whose inventory item belongs to another department is skipped. Items this
       department holds that no zone lists land on a final page of their own, so the PDF never
       drops something that is going to the event.
       Arrows point at the photo's edge, not at a spot inside it: nothing records where in the
       photo an item stands. */
    const invById = new Map((inventory || []).map(i => [String(i.id), i]));
    const invByName = new Map((inventory || []).map(i => [String(i.name || "").trim().toLowerCase(), i]));
    // Every department's items — not just whichever single `dept` happened to be selected before
    // Export was clicked (exportPdf's combined pass never changes it). Needed for the combined book
    // so a kit whose OWN shell line lives on a DIFFERENT department's sheet than the zone it sits
    // in (e.g. a "Floral" zone item whose kit-shell is filed under Furniture) is still found —
    // owner-reported: kits were still missing from the all-departments book after Recipe/Transport
    // were fixed to span every department.
    const allDeptItems = () => {
      const out = [];
      DEPTS.forEach(d => {
        const snap = Array.isArray(sel?.deptInventory?.[d]) ? sel.deptInventory[d] : null;
        if (snap && snap.length) {
          snap.forEach((x, i) => out.push({ id: `${d}:${x.name}:${i}`, invId: x.imsId || null, name: x.name, photo: x.photo || "", qty: x.qty || 0, unit: x.unit || 0, total: x.total || 0, sub: x.sub || "", isKit: !!x.isKit, fromKit: x.fromKit || null, components: Array.isArray(x.components) ? x.components : null, recipeParts: Array.isArray(x.recipeParts) ? x.recipeParts : null }));
          return;
        }
        Object.entries(blocks || {}).forEach(([itemId, arr]) => {
          // an item added on a truck (not in the deal, lib/ims/truckExtraBlocks) is not one of the deal's items
          const qty = (arr || []).filter(b => b.eventId === sel.id && b.source !== TRUCK_EXTRA_SRC).reduce((s, b) => s + (Number(b.qty) || 0), 0);
          if (qty <= 0) return;
          const item = (inventory || []).find(i => String(i.id) === String(itemId));
          if (!item || catToDept(item.cat || item.category) !== d) return;
          const unit = Number(item.price ?? item.rentalCost) || 0;
          out.push({ id: `${itemId}:${d}`, invId: itemId, name: item.name, photo: item.img || (Array.isArray(item.photoUrls) && item.photoUrls[0]) || "", qty, unit, total: unit * qty, sub: item.subCat || item.subcategory || "" });
        });
      });
      return out;
    };
    const kitSourceItems = combined ? allDeptItems() : blockedItemsGrouped;
    // heldByInv/heldByName used to always read blockedItemsGrouped (single-dept-scoped) even in
    // combined mode — the zone-card merge loop below does gate "mine" on `combined`, but it still
    // reads `held` unconditionally for the item's kit/photo/dims/recipe fields, so a kit filed on
    // another department's sheet silently looked un-kitted (held undefined -> kit: 0) instead of
    // missing just its own card. Rebased on kitSourceItems, which is already all-departments-aware.
    // An item can be held twice - loose, and as a part of another department's kit (Deal Check keeps them apart since 2026-11-15):
    // the loose row wins (later entries overwrite), the zone card it describes is the loose placement.
    const heldOrder = [...kitSourceItems.filter(b => b.fromKit), ...kitSourceItems.filter(b => !b.fromKit)];
    const heldByInv = new Map(heldOrder.filter(b => b.invId).map(b => [String(b.invId), b]));
    const heldByName = new Map(heldOrder.map(b => [String(b.name || "").trim().toLowerCase(), b]));
    // ── WHERE A KIT'S PARTS HIDE ──
    // Deal Check splits a kit across departments by each PART's own category, so Floral ends up
    // holding a terracotta element bolted to a coffee table that Furniture owns. The zone lists
    // only ever name the kit and carry no components at all, so such a part is unreachable by
    // name — `fromKit` is the only record of the parent, and this index the only way back to it.
    const partsByKit = new Map();
    kitSourceItems.forEach(b => {
      const p = String(b.fromKit || "").trim().toLowerCase();
      if (!p) return;
      if (!partsByKit.has(p)) partsByKit.set(p, []);
      partsByKit.get(p).push(b);
    });
    const hasDeptSnapshot = bookDepts.some(d => Array.isArray(sel?.deptInventory?.[d]) && sel.deptInventory[d].length > 0);
    const invDims = (inv) => {
      if (!inv) return "";
      if (inv.size) return String(inv.size);
      const d = inv.dims_LxWxH;
      const parts = d ? [d.l, d.w, d.h].filter(v => Number(v) > 0) : [];
      return parts.length ? parts.join(" × ") + (d.unit ? " " + d.unit : "") : "";
    };
    const invPhoto = (inv, held) => (Array.isArray(inv?.photoUrls) && inv.photoUrls[0]) || inv?.img || held?.photo || "";
    // Admin-edited zone names first (Studio's zone settings, fetched at export time), then the
    // built-in defaults, then the key itself tidied up.
    // A custom zone's key is a generated id ("cz_1789…") — its name only reaches IMS through
    // fn.zoneNames (Studio's sync). Without it the title printed as "Cz 1789216840977".
    const zoneName = (zk, fn) => (fn?.zoneNames?.[zk]) || zoneLabels[zk] || ZONE_META[zk]?.label || String(zk).replace(/[_-]+/g, " ").replace(/\b\w/g, c => c.toUpperCase());
    // The truss chip prints the PHYSICAL footprint (owner ask 2026-11-03), never the customer-demand size: the same figure as
    // Planning's "Physical footprint" tile (topology.physicalL / physicalW; a single-U has no depth), with the Tenting head's
    // own edit of it (deptOps.Tenting.trussPlan[key].physical) winning. A zone with no worked-out truss keeps its saved size.
    const physDimsByZone = new Map();
    try {
      const tentingPlanP = sel?.deptOps?.Tenting?.trussPlan || {};
      trussPlanOf().forEach(z => {
        if (z.ri !== 0 || physDimsByZone.has(`${z.fi}|${z.zk}`)) return;
        const topo = z.pv?.topology || {};
        const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
        const H = parseFloat(z.row?.dims?.H) || 0;
        const base = z.pv?.config === "u_only" ? { W: r2(topo.physicalL), H } : { W: r2(topo.physicalW), D: r2(topo.physicalL), H };
        const v = { ...base, ...((tentingPlanP[z.key] || {}).physical || {}) };
        const parts = [["W", v.W], ["D", v.D], ["H", v.H]].filter(([, x]) => Number(x) > 0);
        if (Number(v.W) > 0 && parts.length) physDimsByZone.set(`${z.fi}|${z.zk}`, parts.map(([k, x]) => `${k} ${x}`).join(" × ") + " ft");
      });
    } catch { /* the saved size it is */ }
    const zoneDimsText = (d) => {
      if (!d) return "";
      // d.L is the truss's DEPTH (Build's own W / L / H order — see zoneDims.js), so it prints as
      // "D" here, matching physDimsByZone's own W/D/H labels above (owner report: a truss's depth
      // printed as "L", read as its Length, in the PDF's "Size" chip).
      const parts = [["D", d.L], ["W", d.W], ["H", d.H]].filter(([, v]) => Number(v) > 0);
      return parts.length ? parts.map(([k, v]) => `${k} ${v}`).join(" × ") + " ft" : "";
    };

    // The image goes INSIDE the element's one style attribute. An element that already has a
    // style (the zone photo carries its position) must not get a second style="" — browsers keep
    // only the first, which is how the zone photo came out blank while the cards' photos showed.
    // Photos go into the book at print size, not camera size. They are stored at full resolution
    // (a zone photo ran 1.2 MB); Supabase resizes on the fly, and 1400px is still sharper than an A4
    // page at 2x needs. Full-size images were most of what Safari ran out of memory on.
    // Photos fetched at the size they are drawn, not one size for all. fitUrl doubles the size it is
    // given, so the old flat 700 meant every photo arrived 1400px — a 224px card included — and on
    // a low-end phone decoding and scaling those dozens of large photos was most of the wait.
    // Cards: 180 → 360px (a card is 224px, drawn at ≤1.5x). Zone photo and cover: 560 → 1120px.
    // ── A FRESH URL FOR EVERY EXPORT (Safari) ── "The operation is insecure": Safari hands the report
    // the copy of a photo it already cached for the page, fetched WITHOUT CORS, even though the
    // report asks for it with CORS — the canvas the photo is drawn into is then "tainted" and its
    // pixels cannot be read, so the section drops out of the PDF. A query mark unique to this
    // export makes the URL one Safari has never seen, so it fetches it fresh, with CORS.
    const pdfBust = "pdfx=" + Date.now().toString(36);
    const pdfImg = (url, size = 560) => {
      const u = fitUrl(url, size, 82);
      return (typeof u === "string" && u && !u.startsWith("data:")) ? u + (u.includes("?") ? "&" : "?") + pdfBust : u;
    };
    const bgCss = (url, size) => url ? `background-image:url('${esc(pdfImg(url, size))}');` : "";
    const bgData = (url, size) => url ? `data-bg="${esc(pdfImg(url, size))}"` : "";
    const bg = (url, size) => url ? `style="${bgCss(url, size)}" ${bgData(url, size)}` : "";

    const zonePages = [];
    // ── THIS EVENT'S MANDI SWAPS ──
    // The Floral real-shopping list records a flower the mandi did not have (swappedTo) and its
    // replacement row (swapFor, the qty actually bought). Every arrangement using that flower is
    // made with the replacement instead, scaled by bought ÷ planned so the piece gets its share.
    // Keyed by the shopping-list name — the mandi flower name the recipe resolves to.
    //
    // The shopping list is now one tab per function (owner ask, 2026-11-14 — see
    // DepartmentOpsTab.jsx's own mandiTabs), each with its OWN swaps logged in
    // deptOps.Floral.mandiLinesByFn[fnIdx] — a swap made in one function's own tab must only apply
    // to THAT function's arrangements, never bleed into a different function's (confirmed bug,
    // 2026-11-14 regression review: every deal with a per-function tab, including a single-function
    // deal's lone tab, logged its swaps there instead of the flat `mandiLines` this book exclusively
    // read, so the setup book kept printing the original, unavailable flower). Falls back to the
    // flat legacy list for a function with no per-function entry of its own yet (an already-booked
    // deal not yet resynced, or a function whose own shopping was logged before this feature
    // shipped) — same list every function used before this split existed.
    const legacyFloralLines = Array.isArray(sel?.deptOps?.Floral?.mandiLines) ? sel.deptOps.Floral.mandiLines : [];
    const floralLinesByFn = (sel?.deptOps?.Floral?.mandiLinesByFn && typeof sel.deptOps.Floral.mandiLinesByFn === "object") ? sel.deptOps.Floral.mandiLinesByFn : {};
    // Identity tag written alongside each function's own entry (DepartmentOpsTab.jsx's saveMandi) —
    // same check as that file's own ownsStoredEntry (date+venue+label). Without it, a function
    // removal that lets a LATER function reuse the same numeric fnIdx would apply the EARLIER
    // function's swaps to the new one's arrangements (confirmed bug, 2026-11-14 regression review,
    // third pass) — a disowned entry's swaps are never applied here; DepartmentOpsTab.jsx surfaces
    // that money under its own "Unmatched"/archived tab instead, this book simply ignores it.
    const floralLinesByFnMeta = (sel?.deptOps?.Floral?.mandiLinesByFnMeta && typeof sel.deptOps.Floral.mandiLinesByFnMeta === "object") ? sel.deptOps.Floral.mandiLinesByFnMeta : {};
    const placed = new Set();
    const fns = Array.isArray(sel?.functionsDetail) ? sel.functionsDetail : [];
    const eventSwap = buildEventSwap(legacyFloralLines);
    // Merged with the legacy whole-event map (legacy first, this function's own swaps on top) — a
    // flower this function's own shopping list never mentions can still resolve via the old flat list.
    const eventSwapByFn = new Map();
    Object.entries(floralLinesByFn).forEach(([fnIdx, lines]) => {
      const fn = fns.find((f, i) => (Number.isInteger(f?.fnIdx) ? f.fnIdx : i) === Number(fnIdx));
      if (!fn) return; // no live function at this index at all — disowned, see comment above
      const meta = floralLinesByFnMeta[fnIdx];
      const owns = !meta || (meta.date === (fn.date || "") && meta.venue === (fn.venue || "") && meta.label === (fn.type || ""));
      if (!owns) return;
      eventSwapByFn.set(String(fnIdx), new Map([...eventSwap, ...buildEventSwap(lines)]));
    });
    const eventSwapFor = (fnIdx) => eventSwapByFn.get(String(fnIdx)) || eventSwap;
    // ── WHAT STANDS IN THE ZONE: truss, platform, carpet ──
    // Shown on each zone's own page, in the Tenting and the Structure books (owner ask) — the
    // classifier files truss/platform/carpet under Tenting, but the Structure crew builds on that
    // frame and floor too. It used to be a separate table at the back of the book; the crew reads
    // a zone page, so that is where it belongs.
    const showStruct = combined || inBook("Tenting") || inBook("Structure");
    // Which department an item belongs to, for the combined book: Deal Check's per-department
    // snapshot first (it is what each department actually holds), then the category classifier.
    const deptByInvId = new Map();
    if (tagDepts) Object.entries(sel?.deptInventory || {}).forEach(([d, rows]) => (Array.isArray(rows) ? rows : []).forEach(r => { const id = r?.imsId || r?.invId; if (id && !deptByInvId.has(String(id))) deptByInvId.set(String(id), d); }));
    const carpetName = (id) => {
      if (!id) return "";
      const m = (Array.isArray(settings?.carpetMaterials) ? settings.carpetMaterials : []).find(x => x && x.id === id);
      return m?.name || String(id);
    };
    const trussTypeLbl = (tt) => tt === "box" ? t("Box") : tt === "singleU" ? t("Single U") : (tt ? String(tt) : "");
    // "1ft-3ft" is a flat rate band, not one fixed height — hft (zc.plHft, Build's own "Exact ht"
    // picker) is the salesperson's actual stand height within that band, shown in parens so ops
    // knows exactly what to build rather than just "somewhere between 1 and 3 feet".
    const platLbl = (h, hft) => h === "4in" ? '4"' : h === "1ft" ? t("Raised {n}ft", { n: Number(hft) > 0 ? hft : 1 }) : (h ? String(h) : "");
    const ftArea = (d) => [d?.L, d?.W].every(v => Number(v) > 0) ? `${d.L} x ${d.W} ft` : "";
    const printName = (id) => {
      if (!id) return "";
      const m = (Array.isArray(settings?.printMaterials) ? settings.printMaterials : []).find(x => x && x.id === id);
      return m?.name || String(id);
    };
    // Print jobs (Flex, Vinyl, Sunboard…) — Build's zoneConfig[zk].prints. They belong to the
    // Structure department (owner ask): Deal Check already files every print's cost and its held
    // row under Structure, and that crew gets them printed and put up. Printing them in every other
    // department's book as well told each crew a job was theirs that was not. The combined book
    // still shows them. A row with no size is an untouched blank.
    const printsHere = combined || inBook("Structure");
    // ── A PRINT JOB IS A CARD ON ITS OWN ZONE'S PAGE ──
    // It used to be a one-line chip in the structure strip ("Print Vinyl 9 x 3 ft"), which left
    // out what the crew needs to get it made and put up. Now each job is a card beside the zone's
    // items, pointing at the photo like they do: material, size, total area, how many, the item it
    // goes on (Build's "Link to an inventory item") and the artwork (its reference image, when the
    // row carries a real URL).
    const printCardsOf = (z) => {
      if (!printsHere) return [];
      return (Array.isArray(z?.prints) ? z.prints : []).filter(p => p && Number(p.areaW) > 0 && Number(p.areaD) > 0).map(p => {
        const w = Number(p.areaW), d = Number(p.areaD), q = Math.max(1, Math.round(Number(p.qty) || 1));
        const on = p.invId ? invById.get(String(p.invId)) : null;
        const ref = String(p.refImageUrl || "").trim();
        const area = Math.round(w * d * q * 100) / 100;
        return {
          name: "🖨 " + t("Print") + " · " + (printName(p.material) || "—"), shown: "🖨 " + t("Print") + " · " + (hn(printName(p.material)) || "—"), qty: q, unit: "pc",
          photo: /^https?:\/\//i.test(ref) ? ref : "", dims: `${w} x ${d} ft`, kit: 0, recipe: [],
          deptTag: tagDepts ? "Structure" : "",
          extra: [[t("Area"), `${area} sqft${q > 1 ? " " + t("total") : ""}`], ...(on ? [[t("On"), hn(on.name)]] : [])],
        };
      });
    };
    const carpetDecided = (sel?.deptOps?.Tenting && sel.deptOps.Tenting.carpetChoice) || {};
    // ── THE CARPET THAT GOES DOWN, WITH ITS PHOTO ──
    // A card on the zone's own page (like a print job): the carpet the Tenting head decided in Planning, or — until it is decided —
    // the three sales ranked, 1st to 3rd, each with its photo, so the crew can see which carpet is meant. One per carpet floor.
    const carpetCardsOf = (z, fi, zk, fn) => {
      if (!showStruct || !z) return [];
      const out = [];
      [z, ...(Array.isArray(z.extraPlatformRows) ? z.extraPlatformRows : [])].forEach((row, ri) => {
        if (!row || row.cpT === CARPET_OFF) return;
        const prefs = prefsOf(row);
        const fd = row.floorDims || {};
        const area = Math.round(floorSqftOf(row));
        if (!(area > 0)) return; // a floor with no size has no carpet to lay
        // Acrylic / Flex floor (owner ask 2026-12-04, structureFloor.js): a Structure item, not carpet - Acrylic in 8×4
        // sheets, Flex in sqft, named by the item Platform Config maps (else the material). Never a carpet "1st choice".
        const sFloor = structureFloorOfRow(row, settings?.carpetMaterials);
        if (sFloor) {
          const sId = structureFloorItemsOf(trussInv)[sFloor.kind];
          const sItem = sId ? invById.get(String(sId)) : null;
          const matLabel = carpetPricingFor(row.cpT, settings?.carpetMaterials).label || (sFloor.kind === "acrylic" ? "Acrylic" : "Flex");
          const sTxt = `${sFloor.L} x ${sFloor.W} ft${sFloor.n > 1 ? ` × ${sFloor.n}` : ""}`;
          out.push({ name: sItem?.name || (sFloor.kind === "acrylic" ? `${matLabel} sheet 8×4` : matLabel), qty: sFloor.qty, unit: sFloor.kind === "acrylic" ? t("sheets") : "sqft",
            photo: invPhoto(sItem, {}) || "", dims: "", kit: 0, recipe: [], deptTag: tagDepts ? "Structure" : "", _role: t("To lay"), _floor: sTxt,
            extra: [[matLabel, t("To lay") + (ri === 0 ? "" : " " + t("(floor {n})", { n: ri + 1 }))], [t("Floor"), sTxt]] });
          return;
        }
        // the decision counts only while it still belongs to this function (same date and type)
        const dec = validDecision(carpetDecided[carpetKey(fi, zk, ri)], { date: fn?.date, fnLabel: fn?.type || fn?.name });
        const qtyTxt = Math.max(1, Math.round(Number(row.plQty) || 1)) > 1 ? ` × ${Math.max(1, Math.round(Number(row.plQty) || 1))}` : "";
        const floorTxt = `${Number(fd.L) || Number(fd.S) || 0} x ${Number(fd.W) || Number(fd.S) || 0} ft${qtyTxt}`;
        if (dec?.other && !dealCheckMode) {
          // none of the stock carpets could be used: the carpet is bought or hired outside stock
          out.push({ name: t("Carpet arranged separately"), qty: area, unit: "sqft", photo: "", dims: "", kit: 0, recipe: [], deptTag: tagDepts ? "Tenting" : "", _role: t("To use"), _floor: floorTxt,
            extra: [[t("Carpet"), t("To use") + (ri === 0 ? "" : " " + t("(floor {n})", { n: ri + 1 }))], [t("Source"), t("Bought / hired outside stock")], [t("Floor"), floorTxt]] });
          return;
        }
        // No stock carpets ranked (Flex / New / Acrylic, which take no stock pick, or an Old floor nobody ranked): still a card
        // with the material and its sqft - the floor's carpet was missing from the zone page and the book while Deal Check showed it.
        // A carpet Planning picked by hand for such a floor still wins (the chosen path below).
        if (!prefs.length && !(dec?.manual && dec.id && !dealCheckMode)) {
          if (!row.cpT) return;
          out.push({ name: carpetPricingFor(row.cpT, settings?.carpetMaterials).label || carpetName(row.cpT) || t("Carpet"), qty: area, unit: "sqft", photo: row.cpPhoto || "", dims: "", kit: 0, recipe: [],
            deptTag: tagDepts ? "Tenting" : "", _role: t("To lay"), _floor: floorTxt, extra: [[t("Carpet"), t("To lay") + (ri === 0 ? "" : " " + t("(floor {n})", { n: ri + 1 }))], [t("Floor"), floorTxt]] });
          return;
        }
        // Planning's decided carpet once there is one; otherwise sales' 1st choice ONLY - the 2nd/3rd preferences printed as
        // cards of their own read as three carpets to lay (owner ask 2026-10-31). Deal Check's PDF prints the 1st choice too.
        const chosen = dec && !dealCheckMode ? (prefs.find(p => p.id === dec.id) || (dec.manual ? { id: dec.id, name: dec.name } : null)) : null;
        const byHand = !!chosen && !prefs.some(p => p.id === chosen.id);
        const lbl = ri === 0 ? "" : " " + t("(floor {n})", { n: ri + 1 });
        (chosen ? [{ p: chosen, base: byHand ? t("To use (Planning's pick)") : t("To use") }] : prefs.slice(0, 1).map((p, i) => ({ p, base: choiceLbl(i) }))).forEach(({ p, base }) => {
          const role = base + lbl;
          const inv = invById.get(String(p.id));
          out.push({
            name: inv?.name || p.name || t("Carpet"), qty: area, unit: "sqft", photo: invPhoto(inv, null), dims: invDims(inv), kit: 0, recipe: [],
            deptTag: tagDepts ? "Tenting" : "", _role: base, _floor: floorTxt, _key: "inv:" + p.id,
            extra: [[t("Carpet"), role], [t("Floor"), floorTxt]],
          });
        });
      });
      // The same carpet on two floors of the zone (a stage and its side platform, say) is one card, not two (owner ask 2026-11-03):
      // its sqft added up, every floor's size listed, the role said once. A different carpet keeps its own card.
      const merged = [];
      out.forEach(c => {
        const key = c._key || "name:" + c.name;
        const m = merged.find(x => (x._key || "name:" + x.name) === key);
        if (!m) { merged.push({ ...c, _roles: [c._role], _floors: [c._floor] }); return; }
        m.qty += c.qty;
        if (!m._roles.includes(c._role)) m._roles.push(c._role);
        m._floors.push(c._floor);
      });
      return merged.map(({ _role, _floor, _key, _roles, _floors, ...c }) => _floors.length < 2 ? c : ({ // eslint-disable-line no-unused-vars
        ...c,
        extra: (c.extra || []).map(([k, v]) => k === t("Carpet") ? [k, _roles.join(" · ")] : k === t("Floor") ? [k, _floors.join(" + ")] : [k, v]),
      }));
    };
    const zoneStructOf = (z, fi, zk, fn) => {
      if (!z) return [];
      if (!showStruct) return [];
      const floor = ftArea(z.floorDims);
      const extraTr = Array.isArray(z.extraTrussRows) ? z.extraTrussRows : [];
      const extraPl = Array.isArray(z.extraPlatformRows) ? z.extraPlatformRows : [];
      const out = [];
      // A truss only exists once it has a size — the same rule pricing uses (trussBaseArea; 0 sqft
      // bills ₹0). A zone keeps its truss TYPE (and a Truss Qty) after the dims are cleared, which
      // printed "Truss Single U" / "Truss x4" on zones that have no truss in Build. Extra rows count
      // only when they have a size too.
      const sizedExtra = extraTr.filter(r => (trussBaseArea(r || {}).area || 0) > 0 && r?.trussQty !== 0 && !isTrussFoc(r));
      const hasTruss = (trussBaseArea(z).area || 0) > 0 && z.trussQty !== 0 && !isTrussFoc(z);
      // FOC truss (lib/studio/foc.js): nothing to carry or build - the crew is told it is already standing there
      const focN = [z, ...extraTr].filter(r => r && isTrussFoc(r)).length;
      const truss = hasTruss ? [trussTypeLbl(z.trT), Number(z.trussQty) > 1 ? `x${z.trussQty}` : "", z.trussMaterial ? hn(String(z.trussMaterial)) : ""].filter(Boolean).join(" ") : "";
      if (truss) out.push({ k: t("Truss"), v: truss + (sizedExtra.length ? " " + t("+{n} more", { n: sizedExtra.length }) : "") });
      else if (sizedExtra.length) out.push({ k: t("Truss"), v: t("{n} truss|{n} trusses", { n: sizedExtra.length }) });
      if (focN) out.push({ k: t("Truss"), v: t("FOC — already at the venue") + (focN > 1 ? ` ×${focN}` : "") });
      // Truss & Masking on ♻ Repeat in Build (owner report 2026-12-02): the setup book says so beside the truss; the Loading list decides
      // whether it is standing (a setup there just before) or still loaded (lib/repeatGuard)
      if ((hasTruss || sizedExtra.length) && repeatCatFor(z, "truss")) out.push({ k: t("Truss"), v: "♻ " + t("Repeat") });
      // FOC floor (lib/studio/foc.js isPlatformFoc): platform and carpet already laid - nothing to carry, the crew is told so
      const plats = [
        z.plH && !isPlatformFoc(z) ? [platLbl(z.plH, z.plHft), floor].filter(Boolean).join(" · ") : "",
        ...extraPl.filter(r => !isPlatformFoc(r)).map(r => [platLbl(r?.plH, r?.plHft), ftArea(r?.floorDims)].filter(Boolean).join(" · ")),
      ].filter(Boolean);
      if (plats.length) out.push({ k: t("Platform"), v: plats.join("; ") });
      const platFocN = [z, ...extraPl].filter(r => r && isPlatformFoc(r) && ftArea(r.floorDims) && (r.plH || r.cpT !== CARPET_OFF)).length;
      if (platFocN) out.push({ k: t("Platform"), v: t("FOC — already at the venue") + (platFocN > 1 ? ` ×${platFocN}` : "") });
      // "— None —" is stored as the CARPET_OFF sentinel: no carpet, so no Carpet chip (it printed "Carpet __off__")
      // Only a carpet that is actually chosen (owner ask 2026-11-03): Build defaults every floor to Carpet Old, so a floor nobody
      // picked a carpet for printed "Carpet Old". A stock carpet (Old) shows once sales picked one in Build or Planning decided
      // one; a New / Flex carpet (not picked from stock) shows when that material is set.
      const hasCarpet = (() => {
        if (!z.cpT || z.cpT === CARPET_OFF || isPlatformFoc(z)) return false;
        if (!carpetTakesStockPick(carpetPricingFor(z.cpT, settings?.carpetMaterials).label)) return true;
        if (prefsOf(z).length > 0) return true;
        return fi != null && !!validDecision(carpetDecided[carpetKey(fi, zk, 0)], { date: fn?.date, fnLabel: fn?.type || fn?.name });
      })();
      if (hasCarpet) out.push({ k: t("Carpet"), v: [hn(carpetName(z.cpT)), floor].filter(Boolean).join(" · ") });
      // No "Masking Yes" chip (owner ask 2026-11-03): the wall masking prints with its colour and pieces in the fabric row.
      if (!z.plH && !hasCarpet && floor && !isPlatformFoc(z)) out.push({ k: t("Floor"), v: floor });
      return out;
    };
    // ── THE FABRIC COLOURS ── Liza / Velvet curtain / Wall masking colour of each zone, under the truss size (owner ask 2026-11-01): the
    // colours the Fabric block works out (lib/ims/fabricGroups - Deal Check's allocation, live from Build's Fabric Palette), in the
    // books that put up the truss and its fabric.
    // A fabric colour on the page: its photo from the fabric stock where it has one (owner ask 2026-11-03), else a dot of its colour.
    const colourMark = (name, hex, photo) => photo
      ? `<i class="fph" style="${bgCss(photo, 60)}" ${bgData(photo, 60)}></i>`
      : `<i style="background:${esc(swatchHexFor(name, settings?.colourCatalogue, hex))}"></i>`;
    const fabricByZone = new Map(); // "fi|zk" -> [{ k, html }]
    // The drape density the zone's fabric is worked out at (owner ask 2026-11-03) - each sized truss row's own setting from
    // Build (copied from its photo's library tag), Moderate when unset, the same default the fabric quantities use. Leads the
    // fabric row, so it only shows where there is fabric; two trusses at different densities list both.
    const DRAPE_LBL = { minimum: "Minimum", moderate: "Moderate", dense: "Dense" };
    const withDrape = (fabric, z) => {
      if (!fabric.length || !z) return fabric;
      const rows = [z, ...(Array.isArray(z.extraTrussRows) ? z.extraTrussRows : [])].filter(r => r && (trussBaseArea(r).area || 0) > 0 && r.trussQty !== 0 && !r.noFabric && !isTrussFoc(r));
      const dens = [...new Set(rows.map(r => String(r.drapeDensity || "moderate").toLowerCase()))].filter(d => DRAPE_LBL[d]);
      return dens.length ? [{ k: t("Drape"), html: esc(dens.map(d => t(DRAPE_LBL[d])).join(" / ")) }, ...fabric] : fabric;
    };
    // ── THE MASKING ON EACH WALL ── (owner report 2026-11-13) over a zone's truss rows (the zone and its "+ Add Truss" rows): the walls
    // masked in fabric (Wall Masking pieces, from stock) and those masked in Acrylic / Flex / Vinyl or a custom panel - which printed
    // nowhere in the book, so the crew never learnt that wall needed masking at all.
    const WALL_LBL = { back: "Back wall", left: "Left wall", right: "Right wall" };
    const maskRatesList = Array.isArray(settings?.maskingRates) ? settings.maskingRates : [];
    const maskMatName = (key) => (maskRatesList.find(r => r && r.key === key)?.name) || ({ fabric: "Fabric", acrylic: "Acrylic", flex: "Flex", vinyl: "Vinyl" })[key] || String(key || "");
    // onlyRi: one truss row of the zone (0 = the zone's own, 1+ = its "+ Add Truss" extras) — for that truss's own chips
    const maskWallsOf = (fi, zk, onlyRi = null) => {
      const f = fns.find((x, i) => (x?.fnIdx ?? i) === fi) || fns[fi];
      const zc = f?.zones?.[zk];
      const out = { fabric: [], other: new Map() }; // other: material label -> its walls
      if (!zc) return out;
      const addOther = (label, w) => { const list = out.other.get(label) || []; if (w && !list.includes(w)) list.push(w); out.other.set(label, list); };
      const allRows = [zc, ...(Array.isArray(zc.extraTrussRows) ? zc.extraTrussRows : [])];
      (onlyRi == null ? allRows : [allRows[onlyRi]]).forEach(row => {
        if (!row || isTrussFoc(row)) return; // FOC truss - its masking is already up
        const wallMatAll = row.mkWallMat || {};
        const hasWallOverride = ["back", "left", "right"].some(w => wallMatAll[w] && (wallMatAll[w].matKey || wallMatAll[w].customItemId));
        // A custom panel for the whole truss (no per-wall picks) is priced as one panel whether or not masking is switched on or walls
        // are ticked (pricing.js trussRowCost) - so it prints the same way: its name, with the ticked walls when there are any.
        if (row.customMaskingItemId && !hasWallOverride) {
          const label = invById.get(String(row.customMaskingItemId))?.name || t("Custom panel");
          const ticked = ["back", "left", "right"].filter(w => (row.mkWalls || {})[w]);
          if (!ticked.length) addOther(label, null); else ticked.forEach(w => addOther(label, w));
          return;
        }
        if (!row.mkOn) return;
        ["back", "left", "right"].forEach(w => {
          if (!(row.mkWalls || {})[w]) return;
          const ov = (row.mkWallMat || {})[w];
          const custom = ov?.customItemId || (!ov?.matKey && row.customMaskingItemId);
          const key = ov?.matKey || (ov?.customItemId ? null : row.mkT);
          // a "No fabric" truss takes no masking FABRIC (no pieces) - but its Acrylic / Flex / panel masking is still priced, so it still prints
          if (!custom && /fabric/i.test(String(key || ""))) { if (!row.noFabric && !out.fabric.includes(w)) out.fabric.push(w); return; }
          const label = custom ? (invById.get(String(custom))?.name || t("Custom panel")) : maskMatName(key);
          if (label) addOther(label, w);
        });
      });
      return out;
    };
    if (showStruct || inBook("Fabric")) {
      fns.forEach((f, i) => {
        const fi = f?.fnIdx ?? i;
        Object.keys(f?.zones || {}).forEach(zk => {
          if ((f?.enabledEls || {})[zk] === false) return;
          const { other } = maskWallsOf(fi, zk);
          if (!other.size) return;
          const key = `${fi}|${zk}`;
          const html = [...other].map(([mat, ws]) => `<b class="fpc">${esc(hn(mat))}${ws.length ? ` · ${esc(ws.map(w => t(WALL_LBL[w])).join(" + "))}` : ""}</b>`).join("");
          fabricByZone.set(key, [...(fabricByZone.get(key) || []), { k: t("Masking"), html }]);
        });
      });
    }
    // The fabric chips (Liza / Velvet curtains / Wall masking — each colour with its quantity) for a set of truss rows, by
    // "fi|zk". The whole zone's rows give the zone's chips; ONE row gives that truss's own (fabricChipsOfRow, under its plan
    // on the Truss layouts page). wallsRi: whose walls Wall Masking names — null = the whole zone's, a number = that truss's.
    const fabricChipsFor = (entries, wallsRi = null) => {
      const out = new Map();
      buildFabricGroups({ entries, lines: [], fabricPlan: sel?.fabricPlan, stock: trussInv, fnPalettes: fabricPalettesOf() }).groups.forEach(g => {
        g.zones.forEach(z => {
          if (z.fi == null) return;
          const cols = (z.colours || []).filter(c => c.colour && c.colour !== "(unassigned)");
          // Each colour with its quantity, as Planning's Fabric block shows it (owner ask 2026-11-02: one colour used to print with no
          // quantity, so the crew could not tell how much Liza / Velvet the zone takes); no colour picked yet: the zone's own quantity.
          const qtyTxt = (q) => Number(q) > 0 ? ` ${esc(g.unit === "kg" ? kgR(q) : q)} ${esc(hu(g.unit))}` : "";
          const colHtml = cols.length
            ? cols.map(c => `<b class="fpc">${colourMark(c.colour, c.hex, c.photo)}${esc(hn(c.colour))}${qtyTxt(c.qty)}</b>`).join("")
            : esc(t("Colour not picked")) + (Number(z.qty) > 0 ? ` · <b>${qtyTxt(z.qty).trim()}</b>` : "");
          const repHtml = cols.length && z.standing ? `<b class="fpc">♻ ${t("Repeat")}</b>` : "";
          const key = `${z.fi}|${z.zoneKey}`;
          // Wall Masking: which walls the pieces go on (owner report 2026-11-13: the pieces printed with no wall, so the crew could not
          // tell where they go) - only the walls masked in fabric, the rule the pieces are counted by.
          // Liza: the platform's own share (pricing.js platformLizaKg, owner ask 2026-12-13) - the zone's (or its first truss's) chip,
          // a place like the walls ("Platform (1.17 kg)"); all of it for the platform: just "Platform" - "Ivory 1.17 kg Platform
          // 1.17 kg" read as twice the Liza
          const platKg = g.key === "liza" && (wallsRi == null || wallsRi === 0) ? platformLizaKg(sel?.functionsDetail?.[z.fi]?.zones?.[z.zoneKey]) : 0;
          const maskWalls = g.key === "masking" ? maskWallsOf(z.fi, z.zoneKey, wallsRi).fabric.map(w => t(WALL_LBL[w])) : [];
          const wallsTxt = g.key === "masking" ? maskWalls.join(" + ")
            : platKg > 0 ? (Number(z.qty) > platKg + 0.005 ? `${t("Platform")} (${kgR(platKg)} ${hu("kg")})` : t("Platform")) : "";
          // Two trusses in one zone come back as two zone entries (Planning's Fabric block shows each on its own); this is the
          // zone's chip line, so they are folded into ONE chip per fabric kind - both trusses' colours, the walls and Repeat once.
          const list = out.get(key) || [];
          const label = t(g.label);
          const prev = list.find((x) => x.k === label);
          if (prev) { prev.col += colHtml; prev.rep = prev.rep || repHtml; if (!prev.walls && wallsTxt) prev.walls = ` <b class="fpc">${esc(wallsTxt)}</b>`; }
          else list.push({ k: label, col: colHtml, rep: repHtml, walls: wallsTxt ? ` <b class="fpc">${esc(wallsTxt)}</b>` : "" });
          out.set(key, list);
        });
      });
      out.forEach((list, key) => out.set(key, list.map(({ k, col, rep, walls }) => ({ k, html: col + rep + walls }))));
      return out;
    };
    let fabricEntriesAll = [];
    if (showStruct || inBook("Fabric")) {
      try {
        fabricEntriesAll = fabricEntriesOf();
        fabricChipsFor(fabricEntriesAll, null).forEach((list, key) => fabricByZone.set(key, [...(fabricByZone.get(key) || []), ...list]));
      } catch { /* the zone pages print without the colours */ }
    }
    // One truss's own fabric chips, plus its Acrylic / Flex / Vinyl / panel masking with the walls (the zone gets that as a
    // separate "Masking" chip, built from all its trusses).
    const fabricChipsOfRow = (fi, zk, ri) => {
      const e = fabricEntriesAll.filter(x => x.fi === fi && x.zk === zk && (x.ri || 0) === (ri || 0));
      let out = [];
      if (e.length) { try { out = fabricChipsFor(e, ri || 0).get(`${fi}|${zk}`) || []; } catch { out = []; } }
      const { other } = maskWallsOf(fi, zk, ri || 0);
      if (other.size) out = [...out, { k: t("Masking"), html: [...other].map(([mat, ws]) => `<b class="fpc">${esc(hn(mat))}${ws.length ? ` · ${esc(ws.map(w => t(WALL_LBL[w])).join(" + "))}` : ""}</b>`).join("") }];
      return out;
    };
    // ── REPEAT / FIXED ON AN ITEM ── (owner ask 2026-11-01, like the fabric's ♻ Repeat) the crew sees which items need no fresh
    // pull: ♻ Repeat (the item's own Repeat, else its zone's Elements chip - the rule Studio prices by), ♻ Reused from an EARLIER
    // function of the deal at the same venue the same or the day before (the earlier one is not tagged - it is the one that brings
    // them), and 📌 Fixed when the item is standing stock at this venue.
    const DAY = 24 * 60 * 60 * 1000;
    const normV = venueKey;
    const usedIdsOf = (f) => { const ids = new Set(); const en = f?.enabledEls || {};
      Object.entries(f?.elements || {}).forEach(([zk, list]) => { if (en[zk] === false || !Array.isArray(list)) return; list.forEach(e => { if (e?.foc) return; const id = e?.invId || e?.imsId; if (id) ids.add(String(id)); }); });
      return ids; };
    const reuseSourceOf = (fi) => {
      const f = fns[fi]; const d = Date.parse(f?.date || ""); if (!Number.isFinite(d) || !f?.venue) return null;
      const src = fns.map((g, j) => ({ g, j })).filter(({ g, j }) => {
        if (j === fi || normV(g?.venue) !== normV(f.venue)) return false;
        const dd = Math.round((d - Date.parse(g?.date || "")) / DAY);
        return dd === 1 || (dd === 0 && j < fi);
      });
      if (!src.length) return null;
      const ids = new Set(); src.forEach(({ g }) => usedIdsOf(g).forEach(id => ids.add(id)));
      return { ids, label: src.map(({ g }) => g?.type || g?.name || "").filter(Boolean).join(" + ") };
    };
    const itemStatusOf = (fn, reuseSrc, zk, el, inv) => { // eslint-disable-line no-unused-vars
      const out = [];
      // FOC — left at the venue from a previous event, never blocked/trucked/billed for this one.
      if (el?.foc) out.push("🎁 " + t("FOC – leave at venue, do not pick up"));
      // Only a Repeat set by hand on the item in Build (owner ask 2026-11-03) - not the zone's Elements chip nor the automatic
      // reuse from an earlier function, which marked most of a booking "Repeat" without anyone choosing it.
      if (el?.repeatOverride === true) out.push("♻ " + t("Repeat"));
      // A kit's parts set ♻ / ✨ on their own in Build (el.kitPartRepeat) - named, so the team knows which parts stay and which
      // come fresh. Only a part set the other way from its kit, and only one still in the kit.
      const kpr = el?.kitPartRepeat && typeof el.kitPartRepeat === "object" ? el.kitPartRepeat : null;
      if (kpr && inv) {
        const kitRep = typeof el?.repeatOverride === "boolean" ? el.repeatOverride : repeatCatFor(fn?.zones?.[zk], "elements");
        const inKit = new Set((Array.isArray(el?.kitOverrides) ? el.kitOverrides : (Array.isArray(inv.subItems) ? inv.subItems : [])).map((p) => String(p?.itemId || "")));
        const partsSet = (v) => Object.keys(kpr).filter((id) => kpr[id] === v && v !== !!kitRep && inKit.has(String(id))).map((id) => invById.get(String(id))?.name || "").filter(Boolean);
        const repP = partsSet(true), freshP = partsSet(false);
        if (repP.length) out.push("♻ " + t("Repeat") + ": " + repP.join(", "));
        if (freshP.length) out.push("✨ " + t("Fresh") + ": " + freshP.join(", "));
      }
      const standing = inv ? standingQty(fvSettings, fn?.venue, inv.id) : 0;
      // short enough for one line of the card's value column (the long form wrapped and ran out of the card)
      if (standing > 0) out.push("📌 " + t("Fixed · {n} standing", { n: standing }));
      return out.join(" · ");
    };
    // ── TRUSS BREAKDOWN TABLE (pillars/beams/batta by size), on each truss zone's own page ──
    // Owner ask (2026-11-02): the chip above only says "L 12 × W 26 × H 12 ft" — the crew still has
    // to go find the on-screen Truss plan (trussPlanOf, above) to know what to actually cut. This
    // prints that same breakdown directly on the page the crew is holding.
    // Real resolved stock pieces (resolveBeamSegment/resolvePillarHeight), not the ideal pre-stock
    // length — same reasoning as DCTrussTab.jsx's own Pillars/Beams tiles and the on-screen Truss
    // plan card just above (realGroupsOf) — and the SAME dept-head edits that card lets Tenting
    // make. Read from sel.deptOps.Tenting.trussPlan explicitly, not the generic `deptData` (which
    // is whatever department's book is CURRENTLY being built — a combined book cycles through every
    // department in turn, see opts.combined's own comment) — this plan is always Tenting's own, the
    // same reasoning carpetPlanOf's carpetChoice read above already follows.
    // Tenting's own book only (owner ask), not Structure's, even though the structure strip above
    // shows in both.
    const showTrussTable = combined || inBook("Tenting");
    const trussTableByZone = new Map(); // "fi|zk" -> [{ label, pillars, beams, battaRft }]
    if (showTrussTable && trussInv) {
      const tentingPlan = sel?.deptOps?.Tenting?.trussPlan || {};
      trussPlanOf().forEach(z => {
        const { row, pv, fi, zk, ri, key } = z;
        if (!pv?.topology) return;
        const ed = tentingPlan[key] || null;
        const matInv = trussInvForMaterial(trussInv, row.trussMaterial);
        // A pillar / beam the stock sizes cannot make (a 6 or 9 ft pillar when only 10 and 12 ft are held - owner report 2026-11-03)
        // came back with no pieces and simply vanished, so the card read as if the truss needed none. It is listed at the length it
        // needs, marked missing, so the crew knows to arrange it.
        const realGroupsOf = (arr, resolver, idealOf, markBeams = false) => {
          const m = {}, miss = {};
          (arr || []).forEach(x => {
            const pcs = resolver(x, matInv).pieces || [];
            if (!pcs.length && idealOf) { const L = Number(idealOf(x)) || 0; if (L > 0) miss[L] = (miss[L] || 0) + 1; return; }
            // keyed by kind too: a pillar made up with a beam spacer at the ground (resolvePillarHeight - 14 ft = 12 ft pillar +
            // 2 ft beam) lists that piece as a beam (owner ask 2026-11-18), so the crew loads a beam for it, not a pillar
            pcs.forEach(pc => { const k = `${markBeams && pc.type === "beam" ? "b" : "p"}|${pc.size}`; m[k] = (m[k] || 0) + pc.qty; });
          });
          return [
            ...Object.entries(m).map(([k, n]) => { const [kind, len] = k.split("|"); return { len: Number(len), n, ...(kind === "b" ? { beam: true } : {}) }; })
              .sort((a, b) => b.len - a.len || (a.beam ? 1 : 0) - (b.beam ? 1 : 0)),
            ...Object.entries(miss).sort((a, b) => Number(b[0]) - Number(a[0])).map(([len, n]) => ({ len: Number(len), n, missing: true })),
          ];
        };
        const pillars = Array.isArray(ed?.pillars) ? ed.pillars : realGroupsOf(pv.topology.pillars, (p, inv) => resolvePillarHeight(p.H, inv), p => p.H, true);
        const beams = Array.isArray(ed?.beams) ? ed.beams : realGroupsOf(pv.topology.beams, (b, inv) => resolveBeamSegment(b.lengthFt, inv), b => b.lengthFt);
        const bRft = ed?.batta?.rft ?? pv.batta?.rftRequired ?? 0;
        const bBuf = ed?.batta?.buf ?? pv.batta?.bufferPct ?? 10;
        const battaRft = ed?.batta ? Math.round((Number(bRft) || 0) * (1 + (Number(bBuf) || 0) / 100)) : (pv.batta?.rftWithBuffer ?? 0);
        if (!pillars.length && !beams.length && !(battaRft > 0)) return;
        const zkey = `${fi}|${zk}`;
        if (!trussTableByZone.has(zkey)) trussTableByZone.set(zkey, []);
        // matInv rides along so the plan can split each bay into the very pieces this cut list
        // names — a 22 ft run drawn as the 12 + 10 it is actually built from, joint and all.
        // no "Truss #n" caption beside a zone's 2nd/3rd frame any more (owner ask 2026-11-21: "confusing") — the
        // frames are drawn one under another in their zone, which already says they are separate trusses
        // This truss's OWN chips (owner ask 2026-11-21: a zone's "+ Add Truss" extra has its own type, size, material, drape and
        // fabric, which the zone's chips only summed up as "Box +1 more") — printed above its plan when the zone has more than one.
        const rowChips = [];
        const trTxt = [trussTypeLbl(row.trT), Number(row.trussQty) > 1 ? `x${row.trussQty}` : "", row.trussMaterial ? hn(String(row.trussMaterial)) : ""].filter(Boolean).join(" ");
        // just the size, written like the zone's own ("L 22 × W 12 × H 8 ft"); trussDimsText (no letters, adds "box truss" and the
        // material) only when the row's dims have no L / W / H
        const dimTxt = zoneDimsText(row.dims) || trussDimsText({ ...row, trussMaterial: "" }).replace(/\s*(box|u)\s+truss$/i, "");
        // type and size as two chips with a gap between them (owner ask 2026-11-21: one run-on chip was confusing)
        if (trTxt) rowChips.push({ k: t("Truss"), v: trTxt });
        if (dimTxt) rowChips.push({ k: t("Size"), v: dimTxt });
        {
          const fab = fabricChipsOfRow(fi, zk, ri);
          const dens = String(row.drapeDensity || "moderate").toLowerCase();
          // the drape only where this truss carries fabric (Liza / curtains / masking pieces) — not for an Acrylic panel alone
          if (!row.noFabric && fab.some(c => c.k !== t("Masking")) && DRAPE_LBL[dens]) rowChips.push({ k: t("Drape"), html: esc(t(DRAPE_LBL[dens])) });
          rowChips.push(...fab);
        }
        // editedBeams: Dept Ops' own Beams edit, so the drawing's bays are the edited pieces too (lib/ims/trussPlanEdits)
        trussTableByZone.get(zkey).push({ label: "", chips: rowChips, pillars, beams, battaRft, battaBuf: Number(bBuf) || 0, material: row.trussMaterial || "", topo: pv.topology, matInv, editedBeams: Array.isArray(ed?.beams) ? ed.beams : null });
      });
    }

    // ── PLATFORM PIECES TO PULL ── reuses the exact same engine (and so the exact same answer) as
    // Dept Ops' own on-screen "To pull from stock" breakdown (owner report 2026-11-25: it never
    // reached the PDF, only the screen). One plan per function (each function is its own build), from
    // the SAME held parts the "how?" breakdown reads on screen (sel.deptInventory.Tenting), which
    // exists in both a single-department book and the combined book. Rows/HTML are built here but
    // never numbered here — numbering happens once, inline in the final template, via sect().
    const platformPull = (() => {
      if (!showTrussTable || !trussInv) return null;
      const parts = (Array.isArray(sel?.deptInventory?.Tenting) ? sel.deptInventory.Tenting : [])
        .filter(x => /^platform structure/i.test(String(x?.sub || "").trim()) && Array.isArray(x.parts))
        .flatMap(x => x.parts);
      if (!parts.length) return null;
      const blocks = platformPullPlansByFn(parts, trussInv).filter(b => b.plan.pieces.length);
      if (!blocks.length) return null;
      const floorNotes = (floors) => {
        const seen = new Map();
        // A floor Build couldn't resolve real L/W for (a legacy sqft-only part) has no size to show —
        // "· null × null ft" would print literally, so the size suffix is left out entirely for those.
        const dims = (f) => (f.L != null && f.W != null ? ` · ${f.L} × ${f.W} ft` : "");
        (floors || []).forEach(f => {
          const add = (kind, cls, text) => {
            const key = kind + "|" + f.label + "|" + f.L + "|" + f.W;
            const ex = seen.get(key);
            if (ex) ex.n += 1; else seen.set(key, { cls, text, n: 1 });
          };
          if (f.mixedThickness) add("mix", "bad", `⚠ ${hn(f.label || t("Floor"))}${dims(f)} — ${t("Mixed thickness — the deck will be uneven, check on site")}`);
          else if (f.tilingUnresolved) add("unresolved", "bad", `⚠ ${hn(f.label || t("Floor"))}${dims(f)} — ${t("The stocked sizes do not fit this floor evenly — check on site")}`);
          else if (f.fit === "oversize") add("oversize", "", `${hn(f.label || t("Floor"))} — ${t("Builds as {size} ft", { size: `${f.builtL} × ${f.builtW}` })}`);
        });
        return [...seen.values()].map(({ cls, text, n }) => `<p class="meta${cls ? " " + cls : ""}">${esc(n > 1 ? `${text} (×${n})` : text)}</p>`).join("");
      };
      // One phrase at a time, from riserNote's own fixed shapes (lib/ims/platformRisers.js) - a
      // translation layer only, never a second source of what the note says or how many there are.
      const riserNoteHi = (note) => {
        let m = /^([\d.]+) ft · on its (short side|long end)( ×\d+)?$/.exec(note);
        if (m) return t("{h} ft · on its {side}", { h: m[1], side: t(m[2]) }) + (m[3] || "");
        m = /^([\d.]+) ft · no riser set in Platform Config( ×\d+)?$/.exec(note);
        if (m) return t("{h} ft · no riser set in Platform Config", { h: m[1] }) + (m[2] || "");
        m = /^height band not 1–3 ft · no riser set( ×\d+)?$/.exec(note);
        if (m) return t("height band not 1–3 ft · no riser set") + (m[1] || "");
        return note;
      };
      const tentingLines = Array.isArray(sel?.deptInventory?.Tenting) ? sel.deptInventory.Tenting : [];
      return blocks.map(({ fnIdx, fnLabel, plan }) => {
        const cap = (fns || []).length > 1 ? `<p class="meta"><b>${esc(hn(fns[fnIdx]?.type || fns[fnIdx]?.fnType || fnLabel || ""))}</b></p>` : "";
        const rows = plan.pieces.map(p => `<tr><td>${esc(hn(p.label))}<div class="sub">${esc(p.material === "wood" ? t("Wood") : t("Iron"))}${p.thicknessIn ? ` · ${esc(p.thicknessIn)}″` : ""}</div>${p.overStock > 0 ? `<div class="sub bad">${esc(t("{n} beyond stock", { n: p.overStock }))}</div>` : ""}</td><td class="n b">${esc(p.qty)}</td></tr>`);
        // Risers (Chhota box / Stand) under this function's floors - real items once Platform Config
        // maps the height (riserPullRows, same source Dept Ops' own screen and the truck/challan read),
        // never silently disagreeing with what actually gets loaded. An unmapped height still shows,
        // named for the old generic placeholder (owner report 2026-12-02/plan 2026-12-03).
        riserPullRows(tentingLines, fnIdx).forEach(r => {
          rows.push(`<tr><td>${esc(r.name)}${r.unmapped ? `<div class="sub bad">${esc(t("Not mapped yet in Platform Config"))}</div>` : ""}${r.notes.length ? `<div class="sub">${esc(r.notes.map(riserNoteHi).join(" · "))}</div>` : ""}</td><td class="n b">${esc(r.qty)}</td></tr>`);
        });
        return cap + table([t("Piece"), t("Qty")], rows, ["80%", "20%"]) + floorNotes(plan.floors);
      }).join("");
    })();

    // ── A TRUSS'S CUT LIST ── its pillars, beams and batta side by side, as Planning's Truss plan
    // shows them. Real resolved stock pieces, so a pillar made up with a ground spacer lists that
    // piece as the beam it is, and a length no stock size can cut is listed anyway, marked.
    //
    // Printed under that truss's own plan on the Truss layouts page (owner ask, 2026-11-19): what to
    // cut and where it stands are read together, and the zone's own page is left to the photo and
    // the items that dress it. Hoisted out of zoneSection, which used to render it, so the one copy
    // serves the page that does now.
    const TK_LINE = 19, TK_BASE = 52;
    const cutPx = (tt) => TK_BASE + Math.max(tt.battaRft > 0 && tt.battaBuf > 0 ? 2 : 1, tt.pillars.length, tt.beams.length) * TK_LINE;
    const cutPieces = (groups) => groups.reduce((a, g) => a + (Number(g.n) || 0), 0);
    const cutLines = (groups) => groups.map(g => `<div class="ztk-l${g.missing ? " ztk-miss" : ""}"><b>${esc(g.n)}</b><span>× ${esc(g.len)} ft${g.beam ? ` (${t("Beam")})` : ""}${g.missing ? ` ⚠ ${t("not in stock")}` : ""}</span></div>`).join("");
    const cutCard = (icon, title, count, body) => `<div class="ztk-c"><div class="ztk-h"><span>${icon} ${title}</span>${count != null ? `<b>${esc(count)}</b>` : ""}</div>${body}</div>`;
    // Owner ask (2026-11-07): Pillars/Beams are material-specific stock (iron/pole/aluminium aren't
    // interchangeable), so the crew needs the material named on the card, not just "Pillars"/"Beams".
    // hn() (not a new t() dictionary key) is the same material-translation path the structure strip
    // and the zone header's own truss-dims chip already use, so there's exactly one place a material
    // word's Hindi text lives. Batta stays unprefixed — there's no separate iron/pole/aluminium batta
    // pool to tell apart (unlike pillars/beams, it's one RFT figure either way).
    const cutMatOf = (tt) => (tt.material ? hn(String(tt.material)) : "");
    // The real stock pieces one bay is built from, longest first, for the plan to draw with its
    // joints — the same resolveBeamSegment, against the same material stock, that the cut list
    // beside it is grouped from, so the two can never disagree about where a joint falls. A length
    // no size can make resolves to nothing; the plan then draws that bay whole and the cut list is
    // what marks the piece as not in stock.
    const bayPiecesOf = (matInv) => (lengthFt) => {
      const pcs = resolveBeamSegment(lengthFt, matInv).pieces || [];
      return pcs.flatMap((p) => Array(Math.max(1, Number(p.qty) || 1)).fill(Number(p.size) || 0)).filter((n) => n > 0);
    };
    const cutHtml = (tt) => `<div class="ztk" style="height:${cutPx(tt)}px">
        ${tt.pillars.length ? cutCard("🏛️", cutMatOf(tt) ? `${esc(cutMatOf(tt))} ${t("Pillars")}` : t("Pillars"), cutPieces(tt.pillars), cutLines(tt.pillars)) : ""}
        ${tt.beams.length ? cutCard("🔗", cutMatOf(tt) ? `${esc(cutMatOf(tt))} ${t("Beams")}` : t("Beams"), cutPieces(tt.beams), cutLines(tt.beams)) : ""}
        ${tt.battaRft > 0 ? cutCard("🎗️", t("Batta"), null, `<div class="ztk-l ztk-big"><b>${esc(tt.battaRft)}</b><span>RFT</span></div>${tt.battaBuf > 0 ? `<div class="ztk-s">${t("incl. {pct}% buffer", { pct: esc(tt.battaBuf) })}</div>` : ""}`) : ""}
      </div>`;

    // The zones the Truss layouts page carries, with their chips and cut lists on it — so their own
    // pages drop the chip strips rather than print them twice (owner ask, 2026-11-19).
    //
    // A zone is on that page if it has ANY truss row at all — NOT if a plan could be drawn for one.
    // Those were once two different tests and a zone fell between them: a truss whose topology draws
    // nothing (a span no stock size can make, or dims not typed in yet — buildTopology returns no
    // beams under ~3 ft) counted as "on the page" here and was then dropped when the page was built,
    // so its chips AND its cut list vanished from the book with nothing said. Every row here has
    // pieces or batta worth printing (the loop above drops the empty ones) and the page prints a cut
    // list for each, drawable or not, so row-count is the honest test.
    //
    // A zone with no truss of its own — Food Stalls' curtains, the carpet zone — never reaches the
    // page, so it keeps its strips: they are the only copy there is.
    const zonesOnTrussPage = new Set();
    if (showTrussTable) trussTableByZone.forEach((list, zkey) => { if (list.length) zonesOnTrussPage.add(zkey); });

    fns.forEach((fn, fi) => {
      const els = fn?.elements || {};
      const reuseSrc = reuseSourceOf(fi);
      // ── EVERY ZONE OF THE EVENT, NOT ONLY THE ONES THIS DEPARTMENT FILLS ──
      // A zone is described in three places and none of them is complete on its own: the element
      // lists, the zone config (dims, truss) and the chosen reference photos — a zone can easily
      // have a photo picked and no elements yet. Walking only the element lists dropped those,
      // and dropped every zone whose elements all belong to OTHER departments, which on a Floral
      // book is most of the bar, the food stalls and the centrepieces. The crew sets up alongside
      // everyone else, so those zones belong in the book too — as the reference photo, at least.
      const zoneKeysFound = [...new Set([...Object.keys(els), ...Object.keys(fn?.zones || {}), ...Object.keys(fn?.elSelectedPhoto || {}), ...Object.keys(fn?.notes || {})])]; // a zone with only a note still gets its page, so the note prints
      // ── THE ORDER THE BUILD PAGE SHOWS ──
      // Same rule as Studio's Build / Summary: a hand-dragged order (zoneOrder) first, in the sequence it
      // was dragged; then Admin → Zone Types' order; then the deal's own custom zones in the order they
      // were added; anything unknown last, in the order found. (Before this the zones came out in
      // whatever order their keys happened to be stored in.)
      const zoneKeys = orderZoneKeys(zoneKeysFound, {
        adminOrder: zoneAdminOrder || Object.keys(ZONE_META),
        customKeys: Object.keys(fn?.zoneNames || {}),
        dragged: Array.isArray(fn?.zoneOrder) ? fn.zoneOrder : [],
      });
      zoneKeys.forEach(zk => {
        if (fn.enabledEls && fn.enabledEls[zk] === false) return;
        const merged = new Map();
        (Array.isArray(els[zk]) ? els[zk] : []).forEach((el, ei) => {
          const id = el?.invId || el?.imsId;
          const nm = String(el?.name || "").trim().toLowerCase();
          const inv = (id && invById.get(String(id))) || invByName.get(nm) || null;
          const invNm = String(inv?.name || "").trim().toLowerCase();
          const held = (inv && heldByInv.get(String(inv.id))) || (invNm && heldByName.get(invNm)) || heldByName.get(nm) || null;
          // ── WHICH DEPARTMENT AN ITEM IS ON ──
          // Deal Check's own split is the authority: an item is this department's if this
          // department's Deal Check snapshot holds it. The inventory category is only a fallback
          // for an event never run through Deal Check — the two disagree often enough (Wooden
          // Console is Floral in Deal Check but categorised as Furniture) that the category alone
          // put items on the wrong department's PDF and left Floral's empty.
          // Flower arrangements (patterns) are not inventory at all; they go on the Floral sheet.
          const isPattern = !inv && !!el?.patternId;
          // ── A KIT'S PARTS ARE PLACED WHERE THE KIT IS ──
          // When this department holds parts of the kit named here, they belong on THIS zone's
          // page: they are bolted to something already standing in it. Reporting them as "not in
          // a zone" was worse than useless — it sent someone hunting for a loose item already on
          // the truck inside something else — but merely hiding them (what this did until now)
          // dropped them out of the book altogether, which is worse again.
          // Combined book: a kit is shown as the kit itself, never broken into one department's parts.
          const kitParts = (!combined && nm) ? (partsByKit.get(nm) || []) : [];
          const mine = combined ? true
            : held ? true
            : kitParts.length ? true
            : isPattern ? inBook("Floral")
            : hasDeptSnapshot ? false
            : inv ? inBook(catToDept(inv.category || inv.cat)) : false;
          if (!mine) return;
          const kitLabel = hn(String(inv?.name || el?.name || "").trim()) || t("kit");
          kitParts.forEach(p => {
            if (placed.has(p.id)) return; // one physical part, on the first zone that claims it
            placed.add(p.id);
            let pInv = (p.invId && invById.get(String(p.invId))) || invByName.get(String(p.name || "").trim().toLowerCase()) || null;
            // a part that named designs of its own (cushion cover / overlay): the design Planning decided is the one that goes out
            let partName = p.name;
            const prt = elementPlanOf().rows.find(r => r.fi === (fn?.fnIdx ?? fi) && r.zk === zk && r.ei === ei && r.part !== undefined && String(r.prefs[0]?.id) === String(p.invId));
            if (prt && prt.decidedId && String(prt.decidedId) !== String(p.invId)) {
              const di = invById.get(String(prt.decidedId));
              if (di) { pInv = di; partName = di.name; }
              else partName = ([...prt.options, prt.manual].filter(Boolean).find(o => o.id === prt.decidedId) || {}).name || partName;
            }
            merged.set("p:" + p.id, { name: partName, qty: Number(p.qty) || 0, unit: String(pInv?.unit || p?.unit || "").trim(), photo: invPhoto(pInv, p), dims: invDims(pInv), source: t("Inside {kit}", { kit: kitLabel }) });
          });
          // Only the parts are ours — the kit shell itself sits on another department's sheet.
          if (!held && kitParts.length) return;
          if (held) placed.add(held.id);
          // ── OVERLAYS AND CUSHION COVERS WITH CHOICES ──
          // Planning decides one of sales' designs (or arranges the pieces outside stock). The card shows that design — its own photo and
          // size — and until it is decided, the 1st choice. Deal Check's PDF (pdfAllCarpetsRef) prints the 1st choice as its own card.
          const prow = elementPlanOf().rows.find(r => r.fi === (fn?.fnIdx ?? fi) && r.zk === zk && r.ei === ei && r.part === undefined) || null;
          let invU = inv, arranged = false, choiceExtra = null, decName = "";
          if (prow) {
            if (prow.other) { arranged = true; choiceExtra = [[t("Source"), t("Bought / hired / made outside stock")]]; }
            else if (prow.decidedId) {
              const di = invById.get(String(prow.decidedId));
              if (di) invU = di; else { invU = null; decName = ([...prow.options, prow.manual].filter(Boolean).find(o => o.id === prow.decidedId) || {}).name || ""; }
              choiceExtra = [[t("Design"), t("Chosen in Planning")]];
            } else choiceExtra = [[t("Choice"), t("1st choice (not decided)")]];
          }
          // Deal Check's PDF lists what sales asked for: every design, 1st to 3rd, each as its own card with its photo (like the carpets).
          if (prow && dealCheckMode) {
            // 1st choice only (owner ask 2026-10-31) - same as the carpets.
            prow.options.slice(0, 1).forEach((o, i) => {
              const ci = invById.get(String(o.id));
              merged.set(`c:${el?.pid || ei}:${i}`, { name: ci?.name || o.name || t("Design"), qty: Number(el?.qty) || 1, unit: String(el?.unit || ci?.unit || "").trim(),
                deptTag: tagDepts ? (deptByInvId.get(String(o.id)) || catToDept(ci?.category || ci?.cat)) : "", photo: invPhoto(ci, null), dims: invDims(ci), size: "", kit: 0, recipe: [],
                extra: [[t("Choice"), choiceLbl(i)]] });
            });
            return;
          }
          // ── S / M / B ──
          // Florals (and some lighting) are quoted at a size, not just a count: the same
          // arrangement is a different build at Small than at Big, and `el.size` is where the
          // salesperson's choice lives. It is only ever set where it applies — 118 of 693 live
          // zone elements carry one, always S, M or B — so an item without one simply has none.
          // It joins the merge key because two sizes of one item are two different things to
          // make: merged on name alone they collapsed into a single card with the quantities
          // added, which is the one thing a crew must not read.
          // An UNSET size is not "no size": Studio's Build row highlights B for a floral recipe
          // (and M for anything else with sizes) without ever writing it, so `size` stays ""
          // while the salesperson sees B selected — and Deal Check prices it at B too, via
          // `normalizeSizeClass(el.size || "B")`. Printing nothing there contradicted both the
          // screen and the quote. A recipe element therefore falls back to the same B the price
          // was built on; anything else is left blank, because without the rate card IMS cannot
          // tell an unsized item from an unset one, and a wrong size is worse than none.
          const rawSize = String(el?.size || "").trim().toUpperCase();
          let elSize = SMB_LABEL[rawSize] || (!rawSize && el?.patternId ? SMB_LABEL.B : "");
          // ── REAL OR ARTIFICIAL ── a flower piece says which it is made as, worked out the way Studio prices it
          // (getElPriceFromPattern): the element's own % first, else its sub-category's floral mode (IMS Rate Card),
          // else the function's floral slider (floralRatio = the artificial share, 70 when never set).
          const pat = (el?.patternId && flowerPatterns.find(fp => fp?.id === el.patternId)) || (inv && matchFlowerPattern(inv, flowerPatterns)) || null;
          let floralMix = "";
          let realPct = null; // the real share, 0-100 - what the piece's mandi flowers are bought for (the rest goes as artificial bunches)
          if (pat) {
            const subMode = floralModeBySub.get(String(pat.sub ?? "").trim().replace(/\s+/g, " ").toLowerCase());
            const fnArt = typeof fn?.floralRatio === "number" ? fn.floralRatio : 70;
            // an inventory item of an "Art" sub-category is always 0% real (Build shows it no Ratio / %)
            const invArt = !!inv && floralModeBySub.get(String(inv.subCat ?? inv.subcategory ?? "").trim().replace(/\s+/g, " ").toLowerCase()) === "artificial";
            const real = invArt ? 0 : (typeof el?.realPct === "number" && el.realPct >= 0 && el.realPct <= 100) ? Math.round(el.realPct)
              : subMode === "real" ? 100 : subMode === "artificial" ? 0 : Math.max(0, Math.min(100, Math.round(100 - fnArt)));
            floralMix = mixText(real);
            realPct = real;
            // A flower piece with no size set is priced Big (Studio's el.size || "B"), so it reads Big here too - the flowers
            // under it are for that size (owner ask 2026-11-03: S / M / B wherever a flower piece is in the book).
            if (!elSize && pat.mode === "smb") elSize = SMB_LABEL.B; // only a recipe that comes in sizes; a flat one has none
          }
          const key = (arranged ? "o:" + (el?.pid || ei) : invU ? "i:" + invU.id : "n:" + (decName || nm)) + (elSize ? "|" + elSize : "") + (floralMix ? "|" + floralMix : "")
            // two rows of the same kit edited differently in Build are two cards: each keeps ITS parts and count (merged, the second row's edit was lost)
            + (Array.isArray(el?.kitOverrides) ? "|ko:" + JSON.stringify(el.kitOverrides) : "");
          const prev = merged.get(key);
          const qty = Number(el?.qty) || 1;
          // Paint the build asked for on this item, carried on its own card so the item's
          // department paints it — summed across the zone's rows of the same item.
          const paint = elPaint(el, inv);
          if (prev) { prev.qty += qty; addPaint(prev.paint, paint); return; }
          // The unit the qty is counted in (kg, ft, nos…). "75" alone does not say whether it is 75
          // pieces or 75 kg of petals. The element's own unit first — it is what the quote priced —
          // then the inventory item's, then the held row's.
          // A flower recipe with no unit stored falls back to "pc" — the same default Studio gives a
          // recipe element when it is added (recipeOnlyPatterns in StudioApp.jsx).
          const unit = String(el?.unit || inv?.unit || held?.unit || (isPattern ? "pc" : "")).trim();
          const deptTag = !tagDepts ? "" : isPattern ? "Floral" : invU ? (deptByInvId.get(String(invU.id)) || catToDept(invU.category || invU.cat)) : "";
          // ── WHAT GOES INTO A FLORAL ARRANGEMENT ──
          // A "Flower Reet" is a recipe of several flowers; the crew needs those, not just the
          // count. Recipe found the way Studio prices it — the element's own patternId, else the
          // inventory item's sub-category (matchFlowerPattern) — at the same size, B when unset.
          // Kept PER UNIT; the card multiplies by the zone's summed qty and by the piece's real share - the
          // artificial share goes out as artificial bunches (listed in the same block), so the full recipe
          // amount here counted it twice and disagreed with Deal Check (2.5 bundles printed where Deal Check
          // and the mandi list say 0.75 at 30% real).
          // The recipe size Deal Check works the flowers at (lib/studio/floralCost): an inventory-item element at its size, B when
          // unset; a recipe-only element at its size only for an S/M/B recipe, M when unset - any other recipe at medium.
          const dcSize = (el?.invId && invById.get(String(el.invId))) ? sizeClassToPatternKey(rawSize || "B")
            : pat?.mode === "smb" ? sizeClassToPatternKey(rawSize || "M") : "medium";
          const sizeData = pat?.sizes?.[resolveSizeKey(pat.sizes, dcSize)];
          const recipe = (sizeData?.flowers || []).map(fl => {
            if (fl?.invItemId) { const ing = invById.get(String(fl.invItemId)); return ing ? { name: ing.name, qty: Number(fl.qty) || 0, unit: ing.unit || "", full: true } : null; }
            const mf = resolveMandiFlower(fl?.flowerId, mandiCatalogue)?.parent;
            if (!mf) return null;
            const baseQty = Number(fl.qty) || 0;
            // This event's own mandi swap, made on the Floral shopping list (eventSwap above): the
            // piece is made with the replacement, in its units. Only the replacement is named — the crew makes the piece with
            // what was bought; the flower it stands in for is on the Mandi list, not here.
            const swapped = swappedRecipeFlower(eventSwapFor(fn?.fnIdx ?? fi), mf.name, baseQty);
            // full: an inventory ingredient, or a mandi flower that is real-only, goes in at its whole amount whatever the mix - as Deal Check counts it
            const full = mf.flowerType === "real_only";
            // mapping: its artificial share prints as the mapped ITEM's own row elsewhere (mappedZones, summed across every
            // recipe slot that maps to it); fullRecipeLines prints only its real share here (owner call 2026-12-06, floralBook.js).
            const mapping = mf.flowerType === "mapping";
            const mappingFull = mapIsFull(mf); // "100% inventory" (Rajni chain): no real share at all
            if (swapped) return { ...swapped, full, mapping, mappingFull };
            return { name: mf.name, qty: baseQty, unit: mf.unit || "", full, mapping, mappingFull };
          }).filter(f => f && f.qty > 0);
          // ── THE KIT'S PARTS AS BUILD HAS THEM NOW ──
          // The parts list below the zone came only from Deal Check's snapshot (deptInventory), so a part added to the kit in
          // Build after that never reached the book until Deal Check was opened again (owner ask 2026-10-31). The element's own
          // part list (kitOverrides - an edited kit - else the kit's master list) rides with the layout on every Build save,
          // so it is read here, per kit; zoneDetailPages adds whatever part the snapshot does not have yet.
          const kitInv = invU && Array.isArray(invU.subItems) && invU.subItems.length ? invU : null;
          // A flower part of the kit (a recipe add-on, or a pot whose sub-category has a recipe that comes in sizes) says its size,
          // as Build's kit list sets it: the part's own S / M / B, else the element's, else Big - the size Studio prices it at.
          const kitPartSize = (pt, si) => {
            if (!pt || !(pt.mode === "smb" || Object.keys(pt.sizes || {}).length > 1)) return "";
            const z = String(si?.size || el?.size || "B").trim().toUpperCase()[0];
            return SMB_LABEL[z === "S" ? "S" : z === "M" ? "M" : "B"];
          };
          // A flower part's real / artificial split (owner ask 2026-11-11: the ratio inside kits too), worked out as for a piece on its
          // own: the part's own % (Build's kit list), else its recipe's sub-category floral mode, else the function's floral slider.
          const kitPartMix = (pt, si) => {
            if (!pt) return "";
            const subMode = floralModeBySub.get(String(pt.sub ?? "").trim().replace(/\s+/g, " ").toLowerCase());
            const fnArt = typeof fn?.floralRatio === "number" ? fn.floralRatio : 70;
            const real = (typeof si?.realPct === "number" && si.realPct >= 0 && si.realPct <= 100) ? Math.round(si.realPct)
              : subMode === "real" ? 100 : subMode === "artificial" ? 0 : Math.max(0, Math.min(100, Math.round(100 - fnArt)));
            return mixText(real);
          };
          const liveKit = !kitInv ? [] : (Array.isArray(el?.kitOverrides) ? el.kitOverrides : kitInv.subItems).map(si => {
            if (si?.patternId) {
              const pt = flowerPatterns.find(fp => fp?.id === si.patternId);
              return pt ? { recipe: true, name: pt.name || t("Flower recipe"), per: Number(si.qty) || 0, unit: pt.unit || "", dept: "Floral", size: kitPartSize(pt, si), mix: kitPartMix(pt, si) } : null;
            }
            const ci = invById.get(String(si?.itemId));
            if (!ci) return null;
            const cpt = matchFlowerPattern(ci, flowerPatterns);
            return { name: ci.name, per: Number(si.qty) || 0, unit: String(ci.unit || "").trim(), photo: invPhoto(ci, null),
              dept: heldByInv.has(String(ci.id)) ? dept : catToDept(ci.category || ci.cat), size: kitPartSize(cpt, si), mix: kitPartMix(cpt, si) };
          }).filter(x => x && x.per > 0);
          const statusTxt = arranged ? "" : itemStatusOf(fn, reuseSrc, zk, el, invU || inv);
          // a recipe with no inventory item shows the picture of its size, as Build does (photo below)
          // a flower recipe with no inventory item is named as the recipe is named now - renamed in IMS, it reads the new name
          // here even in a deal not saved since (2026-11-11)
          const recipeName = !invU && el?.patternId ? String((flowerPatterns || []).find(p => p.id === el.patternId)?.name || "").trim() : "";
          // the other names this piece goes by - Deal Check's snapshot keys its flower lines by the element's name as it was then
          // (a recipe renamed in IMS since, "Flower Trail" -> "Flower Trail Rft", printed a second card under the old name)
          const altNames = [...new Set([el?.name, inv?.name, held?.name].map(n => String(n || "").trim()).filter(Boolean))];
          merged.set(key, { altNames, name: arranged ? `${el?.name || inv?.name || t("Item")} — ${t("arranged separately")}` : (invU?.name || decName || recipeName || el?.name || held?.name || t("Item")),
            ...(arranged ? { shown: `${hn(el?.name || inv?.name) || t("Item")} — ${t("arranged separately")}` } : {}), qty, unit, deptTag, photo: arranged ? "" : (invPhoto(invU, invU === inv ? held : null) || (!invU && sizeData?.img) || ""), dims: arranged ? "" : invDims(invU), extra: (choiceExtra || floralMix || statusTxt) ? [...(choiceExtra || []), ...(floralMix ? [[t("Flowers"), floralMix]] : []), ...(statusTxt ? [[t("Status"), statusTxt]] : [])] : undefined, mix: floralMix, realPct, size: elSize, kit: (Array.isArray(el?.kitOverrides) && kitInv) ? liveKit.length : held?.isKit ? (Array.isArray(held.components) ? held.components.length : 0) + (Array.isArray(held.recipeParts) ? held.recipeParts.length : 0) : liveKit.length, liveKit, kitEdited: Array.isArray(el?.kitOverrides) && !!kitInv, recipe, paint: addPaint(new Map(), paint) });
        });
        // ── CUSTOM CEILING ── not a zone element: it sits on the zone's truss rows (customCeilingItemId + its count
        // customCeilingQty, else one per truss), which reach IMS with the layout on every Build save. A card of its own on
        // the zone's page, in the book of the department that pulls it (owner ask 2026-10-31) - it used to appear nowhere.
        const zoneRows = [fn?.zones?.[zk], ...((fn?.zones?.[zk]?.extraTrussRows) || [])].filter(Boolean);
        zoneRows.forEach((row, ri) => {
          if (!row.customCeilingItemId || isTrussFoc(row)) return; // a FOC truss's ceiling is already up
          const ci = invById.get(String(row.customCeilingItemId));
          if (!ci) return;
          const held = heldByInv.get(String(ci.id)) || null;
          if (!(combined || held || inBook(catToDept(ci.category || ci.cat)))) return;
          if (held) placed.add(held.id);
          const cq = Number(row.customCeilingQty) > 0 ? Number(row.customCeilingQty) : Math.max(1, Number(row.trussQty) || 1);
          const key = "ceil:" + ci.id;
          const prev = merged.get(key);
          if (prev) { prev.qty += cq; return; }
          merged.set(key, { name: ci.name, qty: cq, unit: String(ci.unit || "").trim(), photo: invPhoto(ci, held), dims: invDims(ci), size: "", kit: 0, recipe: [],
            deptTag: tagDepts ? (deptByInvId.get(String(ci.id)) || catToDept(ci.category || ci.cat)) : "",
            extra: [[t("Ceiling"), t("Custom ceiling") + (zoneRows.length > 1 ? " " + t("(truss {n})", { n: ri + 1 }) : "")]] });
        });
        const items = [...merged.values()];
        const zPhoto = fn.elSelectedPhoto?.[zk]?.src || "";
        const zDims = physDimsByZone.get(`${fi}|${zk}`) || zoneDimsText(fn.dims?.[zk] || fn.zones?.[zk]?.dims);
        // ── WHOSE DIMENSIONS ARE THESE? ──
        // The chip used to say "Zone", which names where the figures apply, not what they
        // measure. A zone's L x W x H is the span of the STRUCTURE standing in it: across every
        // event on record, all 44 zones carrying dimensions also carry a truss type, and the
        // floor is held separately in floorDims. So the chip names the truss, falling back to
        // the platform and then to the zone itself for a shape that has neither.
        // The short word is deliberate: this chip is nowrap and shares the header with a 38px
        // zone title, and "Single U Truss" there costs enough width to wrap the title onto a
        // second line. The truss TYPE is spelled out in the structure strip under the zone header.
        const zCfg = fn?.zones?.[zk] || {};
        // Owner ask (2026-11-07): the crew needs to know the truss MATERIAL at a glance here too —
        // iron/pole/aluminium pillars and beams aren't interchangeable stock. hn() (not a new t()
        // dictionary key) is the same way the structure strip's own "Single U pole" already names a
        // truss's material (see z.trussMaterial a little above) — reusing it here keeps every
        // Hindi-translated material word in exactly one place instead of a second copy to keep in sync.
        const zTrussMat = zCfg.trussMaterial ? hn(String(zCfg.trussMaterial)) : "";
        const zDimsOf = (zCfg.trT || Number(zCfg.trussQty) > 0) ? (zTrussMat ? `${zTrussMat} ${t("Truss")}` : t("Truss")) + (isTrussFoc(zCfg) ? " · FOC" : "")
          : Number(zCfg.plH) > 0 ? t("Platform")
          : t("Zone");
        // The only zone still worth skipping is one with nothing to put on the page at all: none
        // of our items, no reference photo and no dimensions. That page would be a heading.
        const zStruct = zoneStructOf(zCfg, fi, zk, fn);
        // ── THE FLOWER PALETTE ── what Build set for this function's flowers ("Maroon:60, White:40"), on every zone page of the
        // Floral book only (not the all-departments book — owner ask), each colour as a dot with its share — the colours the florists are building in.
        // (The zone's "Floral mix" chip - the function's floral slider - is gone from the Floral book, owner ask 2026-11-11: each
        // flower piece's card carries its own real / artificial split, so the zone-wide default only confused it.)
        if (!combined && inBook("Floral") && fn?.flowerPalette) {
          const cols = parseFlowerPalette(fn.flowerPalette);
          if (cols.length) zStruct.push({ k: t("Flower palette"), html: cols.map(c => `<b class="fpc"><i style="background:${esc(flowerPaletteHexFor(c.name))}"></i>${esc(hn(c.name))} ${esc(c.pct)}%</b>`).join("") });
        }
        // First, not last: a zone with more than six items splits across pages, and a print
        // appended at the end landed on the zone's second page, away from the one the crew opens.
        items.unshift(...printCardsOf(zCfg), ...carpetCardsOf(zCfg, fn?.fnIdx ?? fi, zk, fn));
        // a zone with nothing but Build's note still gets its page — the note was printed nowhere (owner ask 2026-11-21)
        if (!items.length && !zPhoto && !zDims && !zStruct.length && !String(fn?.notes?.[zk] || "").trim()) return;
        zonePages.push({
          zk,
          fi,
          fnIdx: fn?.fnIdx ?? fi,
          fnType: fn.type || t("Function {n}", { n: fi + 1 }),
          fnDate: fn.date || "",
          title: zoneName(zk, fn),
          fnLabel: [hn(fn.type) || (fns.length > 1 ? t("Function {n}", { n: fi + 1 }) : ""), fn.date].filter(Boolean).join(" · "),
          photo: zPhoto,
          zoneDims: zDims,
          dimsOf: zDimsOf,
          struct: zStruct,
          fabric: withDrape(fabricByZone.get(`${fi}|${zk}`) || [], fn?.zones?.[zk]),
          trussTable: trussTableByZone.get(`${fi}|${zk}`) || [],
          note: String(fn?.notes?.[zk] || "").trim(),
          items,
        });
      });
    });
    // A kit's parts are marked placed by the zone loop above, on the page of the zone their
    // parent stands in. An earlier version instead matched part -> parent by name down here and
    // dropped the match from the loose list; since the parent kit belongs to another department
    // it never appeared on a zone page either, so the part vanished from the book entirely.
    /* ── TENTING, BROKEN DOWN BY ZONE ──
       Tenting's held rows are whole-event totals with no zone on them at all — the Deal Check
       rollup adds every zone's truss together and keeps only "Truss pillar 12ft x6", so there is
       nothing in the item list to attribute. A tenting crew cannot work from that: six pillars
       are useless until you know which structure they belong to.
       The zone CONFIG does survive the sync, though, and it is the part that matters here —
       each zone's span, truss type and material, extra rows, floor area and masking. So this
       table is built from the zones rather than from the items: what to build, zone by zone,
       with the item list left as the loading total it actually is. */
    /* ── THE TRUCKS THIS DEPARTMENT FILLS ──
       Deal Check sizes a booking's transport by filling trucks sub-category by sub-category
       ("Chandelier: 40 pcs, 30 to a truck"), and its Transport tab groups those rows by
       department on screen. That grouping was never written down, so the only transport figure
       reaching IMS was the whole truck cost filed to the Transport department — every other
       book showed transport as zero. transportPlan carries the same grouping, classified the
       same way, so a department can now state its own share: what it sends and how much of a
       truck that fills. Buffer trucks are a booking-wide allowance rather than anyone's load,
       so they stay in their own group and out of this table.
       Absent on any order last synced before this shipped — the section simply does not print
       until Deal Check pushes the department breakdown again. */
    const trPlan = sel?.transportPlan || null;
    const trMine = trPlan?.byDept?.[dept] || null;
    // Transport stays a per-department-only section — not in the combined book (owner call).
    const trRows = (trMine?.rows || []).map(r =>
      `<tr><td><b>${esc(hn(r.label))}</b>${(fns || []).length > 1 && r.fn ? `<div class="sub">${esc(hn(r.fn))}</div>` : ""}</td><td class="n">${esc(r.qty)}${r.unit ? " " + esc(hu(r.unit)) : ""}</td><td class="n">${Number(r.perTruck) > 0 ? t("{n} per truck", { n: esc(r.perTruck) + (r.unit ? " " + esc(hu(r.unit)) : "") }) : "—"}</td><td class="n b">${Number(r.flat) > 0 ? t("{amount} flat", { amount: "₹" + esc(Math.round(r.flat).toLocaleString("en-IN")) }) : esc(r.trucks)}</td></tr>`);
    const trNote = !trMine ? "" : t("{dept} fills {trucks} of the {n} truck this event needs|{dept} fills {trucks} of the {n} trucks this event needs", { dept: esc(t(dept)), trucks: trMine.trucks, n: trPlan.totalTrucks })
      + `${trPlan.tierLabel ? ` · ${esc(trPlan.tierLabel)}` : ""}. ${t("A truck is counted by capacity, so a part-truck share is normal — the loads travel together.")}`;

    // Deal Check's one "🖨 Print / signage" row says only how many jobs there are; it is replaced
    // below by one card per job, read from the build.
    // Deal Check's whole-event fabric lines ("Liza Fabric (Old)", "Wall Masking (New)"...) and truss lines ("Truss pillar 12ft", sub
    // "truss structure") are no zone's item, so they used to land here as "Also on site" (owner report 2026-11-11) - but each zone page
    // already shows them (the fabric strip, the truss table) and the loading list carries the totals. Left out wherever those show.
    // Same reasoning as the fabric/truss lines just above: Deal Check's whole-event artificial
    // flower/green bunch rows (deptInv.Floral's "Artificial flowers"/"Artificial greens", both
    // sub "Artificial Flowers") are no zone's item either. In the single-department Floral book the
    // dedicated section just above (artRows, built straight off floralPlan.artificial) already names
    // them with their real colour split, and the Loading list still carries their totals. In the
    // combined (all-departments) book neither of those prints (artPlan is always null there, and the
    // Loading list itself is Floral-book-only, owner call) — excluded unconditionally anyway, since
    // the alternative there is worse: printing as a loose "no zone" card with no explanation at all.
    const shownOnZones = (b) => (isFabricLine(b) && (showStruct || inBook("Fabric")))
      || (String(b.sub || "").trim().toLowerCase() === "truss structure" && showTrussTable) // truss pillars / beams and Batta
      // Platform (the zone's PLATFORM chip) and a carpet line (sqft, with the zones it covers - each zone's carpet card shows it)
      || (/^platform structure/i.test(String(b.sub || "").trim()) && showStruct)
      || (b.qtyUnit === "sqft" && Array.isArray(b.parts) && b.parts.length > 0 && showStruct)
      // an Acrylic / Flex floor (Structure) - each zone page prints its own card for it (carpetCardsOf)
      || (/^(acrylic|flex) floor/i.test(String(b.sub || "").trim()) && showStruct)
      || String(b.sub || "").trim().toLowerCase() === "artificial flowers";
    const unplaced = blockedItemsGrouped.filter(b => !placed.has(b.id) && b.sub !== "print" && !shownOnZones(b)).map(b => {
      const inv = (b.invId && invById.get(String(b.invId))) || invByName.get(String(b.name || "").trim().toLowerCase()) || null;
      const kitOf = String(b.fromKit || "").trim();
      return { name: b.name, qty: Number(b.qty) || 0, photo: invPhoto(inv, b), dims: invDims(inv), prodOrBuy: b.prodOrBuy || null, kit: b.isKit ? (Array.isArray(b.components) ? b.components.length : 0) + (Array.isArray(b.recipeParts) ? b.recipeParts.length : 0) : 0, source: b.prodOrBuy === "buying" ? t("Buying") : b.prodOrBuy === "production" ? t("Production") : kitOf ? t("Inside {kit}", { kit: hn(kitOf) }) : "" };
    });
    // ── TWO PAGES, AND WHY THEY STAY TWO ──
    // Briefly merged into one "From production" page, which was wrong: on pratik test's 29 Aug
    // event the Floral department holds ten items, eight of which the zone lists claim. The two
    // that are left — "Muradabad Metal Prop " and "S shape Iron Btr Frame " — carry no prodOrBuy
    // at all, so calling their page "From production" told the crew to collect from a production
    // house that was never making them.
    // Not in a zone is a DIFFERENT fact from made by production, and only Deal Check knows the
    // second one. An item landing in the second bucket usually means the Studio build placed it
    // after the last Deal Check sync, so the right response is to go look at the build — which is
    // what the page now says, instead of the silent "Other items" that started all this.
    const prodItems = unplaced.filter(it => it.prodOrBuy === "production");
    // Print jobs are not here: each is a card on its own zone's page (printCardsOf).
    const buyItems = unplaced.filter(it => it.prodOrBuy === "buying");
    const looseItems = unplaced.filter(it => it.prodOrBuy !== "production" && it.prodOrBuy !== "buying");
    // ── ITEMS ADDED STRAIGHT TO A TRUCK, NEVER IN A ZONE AT ALL ──
    // "Add an item not in this deal" (IMS Dept Ops → Loading & dispatch) never goes through Deal
    // Check/the Build at all, so it was never going to be in `blockedItemsGrouped`/`unplaced` above
    // (both start from the Deal Check-synced zone lists) — this book printed nothing for these pieces
    // anywhere, truss/platform extras especially risky since they read as near-identical to a zone's
    // own truss-layout page (QA report RC-237, Truck_Extras_Downstream_Gaps.md: "zone-counts se
    // visually similar hain - site supervisor confused"). Same source `truckExtraRowsOf` (Deal
    // Check's own "Added on trucks" panel, RC-238's pricing fix) reads.
    // `ctx.trucks` is already remapped to ONE department's own flat `custom` array (see its own
    // declaration comment in DepartmentOpsTab.jsx) — `truckExtraRowsOf` needs the raw, un-remapped
    // `trip.custom` (a map keyed by EVERY department), which only `sel.trucks` itself still is; the
    // same raw field Deal Check's own two call sites read (confirmed by regression review, 2026-11-27
    // — reading `ctx.trucks` here silently produced zero rows in the real app despite passing a
    // synthetic test fixture shaped like the raw field).
    const truckExtraRowsAll = truckExtraRowsOf(sel?.trucks, inventory, tripsOf, trussInv);
    // Combined (all-departments) book: every department's rows, each card saying which (tagDepts,
    // same flag the zone cards already use) — this section reads the WHOLE event's trucks regardless
    // of `dept`/`bookDepts`, unlike blockedItemsGrouped (scoped to one department even when combined),
    // which is why unplaced/prodItems/buyItems/looseItems stay excluded from the combined book but
    // this doesn't need to be (regression review, 2026-11-27: that exclusion is about a department-
    // scoped DATA SOURCE being misleading in an all-departments book, not a blanket "no department
    // detail in combined books" rule - this data source was never department-scoped to begin with).
    // Single/shared book: only the department(s) actually in this book (inBook, same as every other
    // department-filtered section in this file).
    const truckExtraItems = truckExtraRowsAll
      .filter(r => combined || inBook(r.dept))
      .map(r => ({ name: r.name, qty: r.qty, photo: r.photo, dims: null, prodOrBuy: null, kit: 0, source: (tagDepts ? `${t(r.dept)} · ` : "") + t("Added on truck") + (r.where ? ` · ${r.where}` : "") }));
    // ── DATE THE ZONE PLAN, DO NOT JUST ASSERT THE ITEM IS LOOSE ──
    // An item lands here for one of two reasons that look identical on the page: it really is an
    // extra nobody put in a zone, or IMS's copy of the zone lists is simply older than the held
    // list. Until 2026-09-25 the zone lists were written only at Sold while deptInventory was
    // refreshed on every sync, so the second reason was routine — and any order last synced
    // before that date still carries the stale lists. Printing the sync date lets whoever reads
    // the book tell the two apart instead of trusting a claim the data cannot actually support.
    const syncedOn = sel?.deptSyncedAt
      ? pdfDate(lang, new Date(sel.deptSyncedAt), { day: "numeric", month: "short", year: "numeric" })
      : "";
    const looseNote = syncedOn
      ? t("Held for this event, but no zone lists these. The zone plan here was last synced from Deal Check on {date} — re-sync if they belong in a zone.", { date: syncedOn })
      : t("Held for this event, but no zone lists these — re-sync Deal Check if they belong in a zone.");

    // Geometry, in the sheet's 706px content width. Cards sit four to a row: top row, the photo
    // band, bottom row. Each card's arrow drops straight onto the photo edge below / above it.
    // A4's usable area is ~1.46× taller than it is wide, so at this 706px column a full page is
    // ~1020px. The stage is sized to fill it: the photo takes whatever height the card rows leave,
    // so a zone with four items gets a large photo instead of a small one and half a blank page.
    // HEAD_PX covers the section's own padding plus the header card (eyebrow, title, ornament,
    // date) and the gap under it — so header + card rows + photo add up to exactly one page.
    const CARD_W = 224, COL_GAP = 17, ROW_H = 300, ARROW = 40, PAGE_PX = 1020, HEAD_PX = 186;
    // A zone that runs over more than one page names itself on its FIRST page only (header: "Zone 03 · Part 1 of 3", the name, the date, the counts); the later
    // pages of the same zone have no header, just a little clear space under the corner brackets, and the photo takes the height the header gave up.
    const CONT_GAP = 34, CONT_HEAD_PX = 20 + CONT_GAP;
    const colX = (i, n) => { const span = n * CARD_W + (n - 1) * COL_GAP; return (706 - span) / 2 + i * (CARD_W + COL_GAP); };
    // No photo → no empty "No photo" box, just the details (owner ask). The card then sizes to its
    // text (np); nb makes room at the top for the size/kit tags the photo used to sit under.
    const npCls = (it) => it.photo ? "" : (it.size || it.kit ? " np nb" : " np");
    // A recipe card used to list its own flowers inline, up to 5 lines — "Flower Trail" (7+
    // flowers) always ran out of room and showed a bare "+3 more" with nowhere to actually see
    // them. Every recipe's FULL ingredient list now lives on its own dedicated page (recipePages
    // below); the card just points there, one line, regardless of how many flowers are in it.
    // A separate "🌸 Flowers" card (names only) used to sit next to each recipe item — the same
    // flowers the zone's Mandi & Kits page lists right after, with quantities. Nothing in the book
    // prints twice (owner ask), so the zone page shows the item only.
    const flowerRows = () => "";
    // The paint line takes its 20px out of the photo.
    // So does every line of the name past the two the card is laid out for: a long name ("Round Metal Ring Arch on
    // Stand - Large (approx 5ft diameter)") wrapped to three, pushed the last row out past the card's fixed 300px,
    // and the arrow below drew straight through it. Wrapped word by word at ~26 characters, the width of a line of
    // the 13.5px name in the 202px the card gives it.
    const nameLines = (name) => {
      let lines = 1, len = 0;
      for (const w of String(name || "").split(/\s+/).filter(Boolean)) {
        if (len && len + 1 + w.length > 26) { lines++; len = w.length; } else len += (len ? 1 : 0) + w.length;
      }
      return lines;
    };
    // An extra row's value (Status "♻ Repeat · 📌 Fixed · 200 standing", a choice) can wrap in the ~140px right of its label -
    // each line it wraps to is counted too, or its second line ran out past the card (owner report 2026-11-11).
    const valueLines = (v) => Math.max(1, Math.ceil([...String(v ?? "")].length / 24)); // ~24 characters of 11px bold a line; an emoji is one
    // the paint row can wrap (two colours, each with its square) — counted like any other value
    const flLines = (it) => (it.paint?.size ? valueLines(paintText(it.paint) + " ".repeat(it.paint.size * 2)) : 0) + (it.extra || []).reduce((n, [, v]) => n + valueLines(v), 0) + Math.max(0, nameLines(it.name) - 2);
    const card = (it, zone, num) => `
      ${it.photo ? `<div class="zc-ph" style="${bgCss(it.photo, 180)}${flLines(it) ? `height:${168 - flLines(it) * 20}px` : ""}" ${bgData(it.photo, 180)}></div>` : ""}
      ${num ? `<div class="zc-no">${num}</div>` : ""}
      ${it.kit ? `<div class="zc-kt">${t("KIT · {n}", { n: esc(it.kit) })}</div>` : ""}
      ${it.size ? `<div class="zc-sz">${esc(it.size)}</div>` : ""}
      <div class="zc-b">
        <div class="zc-n">${esc(it.shown != null ? it.shown : hn(it.name))}</div>
        <div class="zc-r"><span>${t("Qty")}</span><b>${esc(it.qty)}${it.unit ? ` <span style="font-weight:500;font-size:.85em;opacity:.7">${esc(hu(it.unit))}</span>` : ""}</b></div>
        <div class="zc-r"><span>${t("Size")}</span><b>${esc(hd(it.dims) || "—")}</b></div>
        ${it.source ? `<div class="zc-r"><span>${t("From")}</span><b>${esc(it.source)}</b></div>` : it.deptTag ? `<div class="zc-r"><span>${t("Dept")}</span><b>${esc(t(it.deptTag))}</b></div>` : ""}
        ${it.paint?.size ? `<div class="zc-r zc-paint"><span>${PAINT_ICON}${t("Paint")}</span><b>${paintHtml(it.paint)}</b></div>` : ""}
        ${(it.extra || []).map(([k, v]) => `<div class="zc-r"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join("")}
        ${flowerRows(it)}
      </div>`;
    // The header's count. The truss / platform / carpet / masking in the strip are Tenting's own
    // work (the classifier files them there), so in the Tenting and combined books they count —
    // a zone with only those printed "No Tenting items" right above four of them. In the
    // Structure book the strip is reference (Tenting's frame they build on), so it isn't counted.
    const zoneCountText = (pg) => {
      const n = pg.items.length + (combined || inBook("Tenting") ? (pg.struct || []).length : 0);
      // No item count on the page (owner ask 2026-11-03) - only the note that this department has nothing in the zone.
      return n ? "" : (combined ? t("No items") : t("No {dept} items", { dept: esc(bookDepts.map(d => t(d)).join(" & ")) }));
    };
    const zoneSection = (pg, chunk, part, parts, zoneNo, offset) => {
      // A zone this department has nothing in still gets its page — the reference photo, run the
      // full height of the sheet, so the crew can see the setup they are working alongside.
      // Without this the geometry below would reserve a 340px card row and print a blank band.
      const bare = !chunk.length;
      const top = chunk.slice(0, 3), bot = chunk.slice(3, 6);
      const rows = bot.length ? 2 : 1;
      // The structure strip under the header takes its height out of the photo, so the page still
      // adds up to exactly one sheet.
      const cont = part > 1; // a later page of a zone that is already named
      // The strip (structure, floral mix, palette) prints on the zone's first page only — nothing repeats (owner ask).
      // A zone whose frame is drawn on the Truss layouts page at the front has both its strips there
      // already, above that plan, so it does not print them again here (owner ask, 2026-11-19). Every
      // other zone — no truss of its own, or a book with no truss page at all — keeps them: that page
      // never carried them, so this is their only copy.
      const onTrussPage = zonesOnTrussPage.has(`${pg.fi}|${pg.zk}`);
      const strip = !cont && !onTrussPage && (pg.struct || []).length > 0;
      // the fabric colours get a row of their own under it, so the truss strip never wraps past the height set aside for it
      const fabStrip = !cont && !onTrussPage && (pg.fabric || []).length > 0;
      // The truss breakdown that used to sit here is on the Truss layouts page at the front now
      // (owner ask, 2026-11-19), under the plan of the very truss it cuts — see cutHtml above.
      // Build's note for the zone (owner ask 2026-11-03), on its first page under the strips — ALL of it (owner ask
      // 2026-11-21): it used to be clipped at 8 lines (max-height + overflow hidden), so the rest of a longer note simply
      // never reached the crew. Its height comes out of the photo like the strips above (the photo keeps at least its
      // minimum); a note so long the page still runs over is scaled with the sheet, never cut.
      const NOTE_LINE = 18;
      const noteText = !cont ? (pg.note || "") : "";
      const noteLines = noteText ? noteText.split(/\r?\n/).reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 95)), 0) : 0;
      const notePx = noteLines ? 30 + noteLines * NOTE_LINE : 0;
      const noteBox = noteLines ? `<div class="znote"><b>📝 ${t("Note")}</b><span>${esc(noteText)}</span></div>` : "";
      const headPx = (cont ? CONT_HEAD_PX : HEAD_PX) + (strip ? 44 : 0) + (fabStrip ? 44 : 0) + notePx;
      // the fabric row comes out of the photo's floor too, so it never makes a page taller than it was without it
      const PHOTO_H = bare ? PAGE_PX - headPx : Math.max(Math.max(160, 260 - (fabStrip ? 44 : 0) - notePx), PAGE_PX - headPx - rows * (ROW_H + ARROW));
      const photoTop = bare ? 0 : ROW_H + ARROW;
      const botTop = photoTop + PHOTO_H + ARROW;
      const stageH = bare ? PHOTO_H : bot.length ? botTop + ROW_H : photoTop + PHOTO_H;
      // No item numbers (removed by request) — each card's arrow alone ties it to the photo.
      // A top-row card without a photo is shorter, so it is pinned by its BOTTOM to keep sitting on its arrow.
      const cards = [
        ...top.map((it, i) => { const x = colX(i, top.length); return `<div class="zc${npCls(it)}" style="left:${x}px;${it.photo ? "top:0" : `bottom:${stageH - ROW_H}px`}">${card(it, pg.title)}</div>
          <div class="za down" style="left:${x + CARD_W / 2 - 1}px;top:${ROW_H}px;height:${ARROW}px"></div>`; }),
        ...bot.map((it, i) => { const x = colX(i, bot.length); return `<div class="zc${npCls(it)}" style="left:${x}px;top:${botTop}px">${card(it, pg.title)}</div>
          <div class="za up" style="left:${x + CARD_W / 2 - 1}px;top:${photoTop + PHOTO_H}px;height:${ARROW}px"></div>`; }),
      ].join("");
      return `<section data-block data-page class="zp"><div class="pc tl"></div><div class="pc tr"></div>
        ${cont ? `<div style="height:${CONT_GAP}px"></div>` : `<div class="zh">
          <div><div class="zk"><b>${t("Zone {n}", { n: String(zoneNo).padStart(2, "0") })}</b>${parts > 1 ? ` · ${t("Part {part} of {parts}", { part, parts })}` : ""}</div><h2>${esc(hn(pg.title))}</h2>
            <div class="orn l"><i></i><b></b><i></i></div>
            <div class="zm">${esc(pg.fnLabel || selDateStr || "")}</div></div>
          <div class="zt">${pg.zoneDims ? `<span><i class="zl">${esc(pg.dimsOf)}</i>${esc(pg.zoneDims)}</span>` : ""}${zoneCountText(pg) ? `<span>${zoneCountText(pg)}</span>` : ""}</div>
        </div>`}
        ${strip ? `<div class="zst">${pg.struct.map(c => `<span><i class="zl">${esc(c.k)}</i>${c.html != null ? c.html : esc(c.v)}</span>`).join("")}</div>` : ""}
        ${fabStrip ? `<div class="zst">${pg.fabric.map(c => `<span><i class="zl">${esc(c.k)}</i>${c.html}</span>`).join("")}</div>` : ""}
        ${noteBox}
        <div class="zs" style="height:${stageH}px">
          <div class="zphoto" style="top:${photoTop}px;height:${PHOTO_H}px;${bgCss(pg.photo)}" ${bgData(pg.photo)}>${pg.photo ? "" : `<span>${t("No zone photo")}</span>`}</div>
          ${cards}
        </div>
      </section>`;
    };
    const chunks = (arr, n) => { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; };
    // A plain grid page (no zone photo) for a list of items — used for production items and for
    // anything not placed in a zone.
    const listPages = (items, eyebrow, title, note) => items.length ? chunks(items, 9).map((c, i, all) => `<section data-block data-page class="zp"><div class="pc tl"></div><div class="pc tr"></div>
        <div class="zh"><div><div class="zk"><b>${esc(eyebrow)}</b>${all.length > 1 ? ` · ${t("Part {part} of {parts}", { part: i + 1, parts: all.length })}` : ""}</div><h2>${esc(title)}</h2>
          <div class="orn l"><i></i><b></b><i></i></div>
          <div class="zm">${esc(note)}</div></div>
</div>
        <div class="zg">${c.map(it => `<div class="zc st${npCls(it)}">${card(it, "")}</div>`).join("")}</div>
      </section>`) : [];
    /* ── WHAT IS INSIDE EVERY KIT ──
       A kit travels as ONE line everywhere else in this book: one card on its zone page, one row
       in the inventory table. That is right for costing and useless for loading — Floral is
       almost entirely kits (a console runs 4-7 parts), so on a typical event fifteen to twenty
       real props — the pots, candles, lamps and glass the crew actually carries — were named
       nowhere a crew member would look. This page names each one, with a box to tick, so a kit
       can be checked off part by part before it leaves the godown.
       Two sources: kits this department holds outright (their `components`), and kits owned by
       another department that this one holds parts of (`partsByKit`). */
    // ── WHERE EACH KIT STANDS ──
    // Built from every function's zone lists rather than from this department's own items: a kit
    // whose shell belongs to another department still has to be found and built, and its zone is
    // only ever named there. A kit used in two zones lists both.
    // How far in it goes is not recorded anywhere — the zone is as precise as the data gets, so
    // the page says the zone and leaves the spot to the reference photo on that zone's page.
    const zonesByName = new Map();
    // How many of each the zone lists call for — the only count there is for a kit another
    // department holds, since this department's sheet carries just its parts.
    const zoneQtyByName = new Map();
    (fns || []).forEach(fn => Object.entries(fn?.elements || {}).forEach(([zk, list]) => {
      if (fn.enabledEls && fn.enabledEls[zk] === false) return;
      (Array.isArray(list) ? list : []).forEach(el => {
        if (el?.foc) return; // left at the venue — nothing to find/build in any zone, no qty to carry
        const n = String(el?.name || "").trim().toLowerCase();
        if (!n) return;
        if (!zonesByName.has(n)) zonesByName.set(n, new Set());
        zonesByName.get(n).add(zoneName(zk, fn));
        zoneQtyByName.set(n, (zoneQtyByName.get(n) || 0) + (Number(el?.qty) || 1));
      });
    }));
    const zonesFor = (nm) => [...(zonesByName.get(String(nm || "").trim().toLowerCase()) || [])];
    const zoneQtyFor = (nm) => zoneQtyByName.get(String(nm || "").trim().toLowerCase()) || 0;

    const kitBlocks = [];
    kitSourceItems.forEach(it => {
      const hasRecipeParts = Array.isArray(it.recipeParts) && it.recipeParts.length > 0;
      if (it.isKit && ((Array.isArray(it.components) && it.components.length) || hasRecipeParts)) {
        const kInv = (it.invId && invById.get(String(it.invId))) || invByName.get(String(it.name || "").trim().toLowerCase()) || null;
        // The held quantity is the kit's own count; the parts under it are already totals for all of them.
        // Each part carries its own photo (its inventory item's, else the one Deal Check sent) so the
        // kit's parts list shows what each piece looks like, not just its name.
        kitBlocks.push({ name: it.name, ours: true, qty: Number(it.qty) || zoneQtyFor(it.name), photo: invPhoto(kInv, it), zones: zonesFor(it.name), parts: [...(Array.isArray(it.components) ? it.components : []).map(c => ({ name: c.name, qty: c.qty, photo: invPhoto(c.imsId ? invById.get(String(c.imsId)) : null, c) })),
          // The flower recipes inside the kit (not inventory, so not components): name and quantity, in the recipe's own unit.
          ...(hasRecipeParts ? it.recipeParts : []).map(r => ({ recipe: true, name: r.name, qty: r.qty, unit: r.uom || "", photo: r.photo || "" }))] });
      }
    });
    [...partsByKit.values()].forEach(parts => {
      const label = String(parts[0]?.fromKit || "").trim();
      if (!label || kitBlocks.some(k => String(k.name).trim().toLowerCase() === label.toLowerCase())) return;
      kitBlocks.push({ name: label, ours: false, qty: zoneQtyFor(label), photo: invPhoto(invByName.get(label.toLowerCase()) || null, null), zones: zonesFor(label), parts: parts.map(p => ({ name: p.name, qty: p.qty, photo: invPhoto(p.invId ? invById.get(String(p.invId)) : null, p) })) });
    });
    // kitBlocks (name → full parts list, "ours"/zones) now only feeds zoneDetailPages' lookup
    // below (kitBlocksByName) — it no longer builds a standalone "What is inside each kit" page of
    // its own; that content now prints on each kit's own zone's page instead.

    // ── RECIPE AND KIT DETAILS, ON THEIR OWN ZONE'S PAGES ──
    // Both used to live on one global reference page at the end of the book — easier to build, but
    // it separated a zone's own recipe/kit detail from the zone itself (owner ask: keep them
    // together, one details page right after that zone's own cards, not a single combined page for
    // the whole book). kitBlocksByName still needs the full parts list kitBlocks already computed
    // (by name — a zone-card item only ever carries a component COUNT, not the parts themselves).
    const kitBlocksByName = new Map(kitBlocks.map(k => [String(k.name || "").trim().toLowerCase(), k]));
    const detailCols = (parts) => (parts.length >= 4 ? 2 : 1);
    const detailLongNames = (parts, cols) => { const per = cols === 2 ? 44 : 100; return parts.filter(p => String(p.name || "").trim().length + (p.tag ? p.tag.length + 1 : 0) + (p.size ? p.size.length + 1 : 0) + (p.mix ? p.mix.length + 1 : 0) > per).length; };
    const detailH = (parts) => { const cols = detailCols(parts); return 68 + (Math.ceil(parts.length / cols) + Math.ceil(detailLongNames(parts, cols) / cols)) * 24 + 14; };
    // mix: a flower piece's real / artificial make-up (zone card's "Flowers" line) - in the header, and as a tag on every
    // flower line so whoever pulls a flower knows whether it is the real one or the artificial one (owner ask).
    // size: an arrangement's Small / Medium / Big (owner ask 2026-11-03) - the recipe under it is for that size, so it is said beside
    // the flowers and the qty instead of only on the zone page's card.
    const detailCard = (icon, name, qty, unit, parts, mix, size) => { const cols = detailCols(parts); return `<div class="kb">
      <div class="kb-h">
        <div class="kb-t"><div class="kb-nm">${icon} ${esc(hn(name))}</div></div>
        ${size ? `<div class="kb-z kb-q"><div class="kb-zk">${t("Size")}</div><div class="kb-zv">${esc(size)}</div></div>` : ""}
        ${mix ? `<div class="kb-z kb-q"><div class="kb-zk">${t("Flowers")}</div><div class="kb-zv">${esc(mix)}</div></div>` : ""}
        ${qty ? `<div class="kb-z kb-q"><div class="kb-zk">${t("Qty")}</div><div class="kb-zv">${esc(qty)}${unit ? " " + esc(hu(unit)) : ""}</div></div>` : ""}
      </div>
      <ul class="kb-l${cols === 1 ? " one" : ""}">${parts.map(p => `<li><i class="kb-x"></i>${p.photo ? `<i class="kb-p" style="${bgCss(p.photo, 40)}" ${bgData(p.photo, 40)}></i>` : ""}<span>${esc(hn(p.name))}${p.size ? ` <em class="kb-tg">${esc(p.size)}</em>` : ""}${p.mix ? ` <em class="kb-tg">${esc(p.mix)}</em>` : ""}${p.tag ? ` <em class="kb-tg">${esc(p.tag)}</em>` : ""}</span><i class="kb-d"></i><b>${esc(p.qty)}${p.unit ? ` ${esc(hu(p.unit))}` : ""}</b></li>`).join("")}</ul>
    </div>`; };
    // One page (or more, if a zone's own recipes+kits don't fit one sheet) per zone, built right
    // after that zone's card pages in the loop below — never bundled with any OTHER zone's.
    // Every zone card holding this kit, in book order, with its count.
    const kitHolders = (key) => zonePages.flatMap(zp => (zp.items || []).filter(x => x.kit > 0 && String(x.name || "").trim().toLowerCase() === key).map(x => ({ it: x, q: Number(x.qty) || 0 })));
    // Splits a whole-piece total across zones by their kit counts, in whole pieces that still add up to the total
    // (largest remainder): 2 cushion covers over 2 + 1 consoles → 1 and 1, not 1.33 and 0.67.
    const wholeShares = (total, qs) => {
      const sum = qs.reduce((s, q) => s + q, 0);
      const raw = qs.map(q => total * q / sum), out = raw.map(Math.floor);
      let left = total - out.reduce((s, v) => s + v, 0);
      raw.map((r, i) => [r - out[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { out[i]++; left--; } });
      return out;
    };
    const zoneDetailPages = (pg) => {
      const blocks = [];
      // Flower cards (recipe + artificial bunches) print in the Floral book AND in the combined "All departments" book - the
      // one sales downloads for a client (owner report 2026-11-14: its flower pieces showed only a stray "floral foam" card,
      // because the combined book skipped the recipe cards but still printed Deal Check's leftover real lines). Any other
      // single-department book has no flower cards at all.
      // Not in the combined book any more (owner ask 2026-11-18: "all dept wali pdf se flower receipe hata do") - the flower pieces
      // stay on their zone pages as items; their recipes (flowers, artificial bunches) print in the Floral book only. The stray
      // "floral foam" card that once followed came from the leftover pages, which the combined book does not print.
      const floralCards = !combined && inBook("Floral");
      // ── ARTIFICIAL BUNCHES UNDER THEIR OWN ARRANGEMENT ──
      // A zone's artificial flowers and greens used to print as a block of their own ("Ulta Pulta Pot — flowers 10.8
      // bunches"), apart from the arrangement they go into. They now sit in that arrangement's own block, in whole bunches
      // (owner ask 2026-10-31). Matched by name; an arrangement with no recipe of its own gets a block for them.
      // A recipe EXPANDED OUT of a kit (floralCost.js's _kitParent) is keyed here by the KIT's own
      // name, not its own decorated "Tree · recipe" display name — so it matches the kit's `it.name`
      // below and folds into the kit's own 📦 card, instead of never matching anything and falling
      // through to a confusing standalone "Tree · recipe" card of its own (owner report, 2026-11-12:
      // Tree is a kit, its recipe showed as a separate loose card instead of inside the kit's card).
      const zArt = floralCards && sel?.floralPlan?.artificial ? (sel?.floralDetail?.[pg.fnIdx]?.artZones || []).filter(a => a.zone === pg.zk) : [];
      const artKey = (n) => String(n || "").trim().toLowerCase();
      const artLeft = new Map();
      zArt.forEach(a => { const k = artKey(a.kitParent || a.el); artLeft.set(k, [...(artLeft.get(k) || []), a]); });
      const artLines = (list) => {
        const fl = list.reduce((t, a) => t + artBunches(a.flower), 0), gr = list.reduce((t, a) => t + artBunches(a.green), 0);
        return [...(fl > 0 ? [{ name: t("Artificial flowers"), qty: fl, unit: t("bunches") }] : []), ...(gr > 0 ? [{ name: t("Artificial greens"), qty: gr, unit: t("bunches") }] : [])];
      };
      const takeArt = (name) => { const k = artKey(name), list = artLeft.get(k) || []; artLeft.delete(k); return artLines(list); };
      // a piece by any of its names (its name now, then the names Deal Check may have recorded it under) - one block of bunches
      const namesOf = (it) => [...new Set([it.name, ...(it.altNames || [])].map(n => String(n || "").trim()).filter(Boolean))];
      const takeArtAny = (names) => { const list = []; names.forEach(n => { const k = artKey(n); if (artLeft.has(k)) { list.push(...artLeft.get(k)); artLeft.delete(k); } }); return artLines(list); };
      // ── A "MAPPING" FLOWER'S ARTIFICIAL PIECES, ONE LINE PER MAPPED ITEM ──
      // floralDetail[fn].mappedZones (snapshot v29): each element's mapped flowers already summed by mappedItemId
      // there (StudioApp.jsx calcFnFloralDetail) - two recipe slots standing in for the same physical artificial
      // item (e.g. a "3ft" and a "Ladi" form both substituted with the same product) print as ONE combined piece
      // count here, never two (owner report, 2026-11-22: "Rajnigandha 3ft - 720 piece" and "Rajnigandha 2ft Ladi -
      // 720 piece" read as two different things to go source, when both are the same box to pull from).
      const zMapped = floralCards ? (sel?.floralDetail?.[pg.fnIdx]?.mappedZones || []).filter(z => z.zone === pg.zk) : [];
      const mappedLeft = new Map();
      zMapped.forEach(z => { const k = artKey(z.kitParent || z.el); mappedLeft.set(k, [...(mappedLeft.get(k) || []), z]); });
      const mappedLines = (list) => {
        const byItem = new Map();
        list.forEach(z => (z.lines || []).forEach(l => {
          const key = l.mappedItemId || l.name;
          const prev = byItem.get(key);
          if (prev) prev.qty += Number(l.qty) || 0; else byItem.set(key, { ...l, qty: Number(l.qty) || 0 });
        }));
        return [...byItem.values()].filter(l => l.qty > 0).map(l => ({ name: l.name, qty: Math.round(l.qty * 100) / 100, unit: l.unit || "pc", photo: invPhoto(invById.get(String(l.mappedItemId)), null) || "" }));
      };
      const takeMappedAny = (names) => { const list = []; names.forEach(n => { const k = artKey(n); if (mappedLeft.has(k)) { list.push(...mappedLeft.get(k)); mappedLeft.delete(k); } }); return mappedLines(list); };
      // ── REAL FLOWERS AS DEAL CHECK HAS THEM ──
      // Deal Check's own real flower lines per element row (floralDetail[fn].realZones, snapshot v12): the real share, real-only
      // flowers at full, the reuse credit taken off, the recipe's inventory ingredients - so a line here is the number Deal Check
      // shows. This event's mandi swaps (made in IMS) are applied on top, as before. Matched by name, like the bunches above; an
      // element the snapshot does not know yet (added since Deal Check last ran) falls back to its recipe worked out here.
      const realTaker = realLineTaker(floralCards ? sel?.floralDetail?.[pg.fnIdx]?.realZones : [], pg.zk, eventSwapFor(pg.fnIdx));
      (pg.items || []).forEach(it => {
        const art = floralCards && it.mix ? takeArtAny(namesOf(it)) : [];
        const mappedParts = floralCards && it.mix ? takeMappedAny(namesOf(it)) : [];
        const realName = floralCards && it.mix ? namesOf(it).find(n => realTaker.has(n)) : null;
        const snapReal = realName ? realTaker.take(realName) : null;
        if (floralCards && ((Array.isArray(it.recipe) && it.recipe.length) || art.length || mappedParts.length || (snapReal && snapReal.length))) {
          // Each flower line is the whole recipe amount, its tag saying how much of it is real (the amount Deal Check and the mandi
          // list have) and how much artificial; real-only flowers and inventory ingredients at full, untagged. The artificial
          // bunches to pull follow; the header still says the mix.
          const tag = !it.mix ? "" : t("Real");
          const realShare = typeof it.realPct === "number" ? it.realPct / 100 : 1;
          // The FULL recipe, each flower with its real / artificial split (owner report 2026-11-13: a 100% artificial piece printed only
          // its Oasis - the real share alone, 0 there, hid every flower). The real figure stays Deal Check's (snapReal) when it has it.
          const realParts = (Array.isArray(it.recipe) && it.recipe.length)
            ? fullRecipeLines(it.recipe, Number(it.qty) || 0, realShare, snapReal, { real: t("Real"), art: t("Artificial") }, !!it.mix)
            : (snapReal || []).map(f => ({ ...f, tag }));
          const parts = [...realParts.filter(f => f.qty > 0), ...art, ...mappedParts];
          if (parts.length) blocks.push({ h: detailH(parts), html: detailCard("🌸", it.name, it.qty, it.unit, parts, it.mix, it.size) });
        }
        // A Floral kit (a console of pots, candles and books) prints its parts card in the combined "All departments" book too (owner report
        // 2026-11-19: the Console Kit added in Build was missing from the downloaded PDF - the 2026-11-14 rule that hid Floral kits here is
        // gone). What stays out of the combined book is the flower RECIPES (owner ask 2026-11-18): the kit's attached recipe's bunches /
        // real lines are only taken when floralCards is on, which it is not there.
        if (it.kit > 0) {
          const key = String(it.name || "").trim().toLowerCase();
          const kb = kitBlocksByName.get(key);
          // kb holds the whole EVENT's kits (its parts are totals for all of them) — the zone's page needs this zone's own
          // count and its share of the parts (Stage with 2 consoles printed "Qty 3" and 3 kits' parts when Mehendi had the 3rd).
          // Pieces split in whole numbers when the zones account for every kit; a part in a unit (flowers) splits exactly.
          const zq = Number(it.qty) || 0, tq = Number(kb?.qty) || 0;
          const holders = kitHolders(key), at = holders.findIndex(h => h.it === it);
          const whole = at >= 0 && holders.reduce((s, h) => s + h.q, 0) === tq;
          const share = (p) => {
            const t = Number(p.qty) || 0;
            if (whole && !p.unit && Number.isInteger(t)) return wholeShares(t, holders.map(h => h.q))[at];
            return Math.round(t * zq / tq * 100) / 100;
          };
          // An EDITED kit (Build's "Edited kit": parts removed, added or re-counted on this element) prints exactly the parts Build has now
          // (it.liveKit, this element's own list), each at its per-kit count x this zone's kits - not Deal Check's older snapshot of it, which
          // still had a removed part and the old counts (owner report 2026-11-19).
          const editedParts = it.kitEdited
            ? (it.liveKit || []).filter(p => (combined || inBook(p.dept)) && !(combined && p.recipe)).map(p => ({ ...(p.recipe ? { recipe: true } : null), name: p.name, qty: Math.round(p.per * (zq || 1) * 100) / 100, unit: p.unit, photo: p.photo || "", ...(p.size ? { size: p.size } : null), ...(p.mix ? { mix: p.mix } : null) }))
            : null;
          const parts = editedParts || (!kb ? [] : zq > 0 && tq > 0 && zq !== tq ? kb.parts.map(p => ({ ...p, qty: share(p) })).filter(p => p.qty > 0) : [...kb.parts]);
          // A part added to the kit in Build since Deal Check last ran (it.liveKit): listed too, at this zone's count. Only this
          // department's own parts in a single-department book, like the snapshot's; every part in the combined one.
          const partKey = (n) => String(n || "").trim().toLowerCase();
          const have = new Set(parts.map(p => partKey(p.name)));
          (it.liveKit || []).forEach(p => {
            if (have.has(partKey(p.name)) || (!combined && !inBook(p.dept)) || (combined && p.recipe)) return;
            have.add(partKey(p.name));
            parts.push({ name: p.name, qty: Math.round(p.per * (zq || 1) * 100) / 100, unit: p.unit, photo: p.photo || "" });
          });
          // the combined book carries no flower recipes (owner ask 2026-11-18), a kit's recipe parts included
          if (combined) for (let i = parts.length - 1; i >= 0; i--) if (parts[i].recipe) parts.splice(i, 1);
          // each flower part's S / M / B, from the kit as Build has it (Deal Check's snapshot lines carry no size)
          const sizeOf = new Map((it.liveKit || []).filter(p => p.size).map(p => [partKey(p.name), p.size]));
          // and each flower part's real / artificial split, the same way
          const mixOf = new Map((it.liveKit || []).filter(p => p.mix).map(p => [partKey(p.name), p.mix]));
          // (a copy - the snapshot's part objects are shared by every zone holding this kit)
          parts.forEach((p, i) => {
            const k = partKey(p.name);
            if ((!p.size && sizeOf.has(k)) || (!p.mix && mixOf.has(k))) parts[i] = { ...p, ...(!p.size && sizeOf.has(k) ? { size: sizeOf.get(k) } : null), ...(!p.mix && mixOf.has(k) ? { mix: mixOf.get(k) } : null) };
          });
          // This kit's own attached flower recipe (e.g. Tree's Chandelier Floral Recipe), keyed above
          // by the kit's own name — folds its bunch breakdown in as one more line on THIS card, right
          // alongside the kit's real inventory parts, instead of a separate standalone card. `artPlan`
          // being null (the combined book) already leaves `zArt`/`artLeft` empty, so this is a no-op
          // there, same as every other flower section in that book.
          parts.push(...takeArtAny(namesOf(it)));
          parts.push(...takeMappedAny(namesOf(it)));
          // Same for the recipe's REAL flowers (Morya Patti, banglore daisy, …) — realTaker is ALSO
          // keyed by the kit's own name for a kit-sourced row (realLineTaker, fixed alongside). Before
          // this, a kit's attached recipe never matched the `it.mix` branch above (a kit element is
          // never `it.mix`) and had no fallback either, so its real flowers never printed anywhere in
          // the book at all (owner report, 2026-11-13).
          if (floralCards) namesOf(it).filter(n => realTaker.has(n)).forEach(n => parts.push(...realTaker.take(n)));
          if (parts.length) blocks.push({ h: detailH(parts), html: detailCard("📦", it.name, zq > 0 && tq > 0 ? zq : (kb?.qty || zq), "", parts) });
        }
      });
      // An arrangement whose name matched no card on this page (renamed since, moved to another
      // department's sheet, or — a kit's attached recipe whose KIT belongs to a DIFFERENT
      // department entirely, so that kit's own card never appears on THIS page at all) still gets
      // its own card, under its own real name — real flowers AND artificial bunches TOGETHER, never
      // the artificial side alone (owner report, 2026-11-13: Chandelier Tree Floral Recipe's real
      // flowers — Morya Patti, banglore daisy, … — never printed anywhere at all, because there used
      // to be no leftover fallback for the real side the way the artificial side already had one).
      const realLeftover = new Map(realTaker.remaining().map(r => [r.key, r]));
      const leftoverKeys = new Set([...artLeft.keys(), ...mappedLeft.keys(), ...realLeftover.keys()]);
      leftoverKeys.forEach(k => {
        const artList = artLeft.get(k) || [];
        const mappedList = mappedLeft.get(k) || [];
        const realEntry = realLeftover.get(k);
        const parts = [...(realEntry?.lines || []), ...artLines(artList), ...mappedLines(mappedList)];
        if (!parts.length) return;
        const name = artList[0]?.el || mappedList[0]?.el || realEntry?.el || t("Arrangement");
        // its split as Deal Check worked it (realPct, snapshot v19) - "Artificial 100%" like every other flower card; an older
        // snapshot without it still says just "Artificial" until the deal re-syncs
        const rp = artList.find(a => typeof a.realPct === "number")?.realPct;
        const q = artList.reduce((t, a) => t + (Number(a.qty) || 0), 0) || mappedList.reduce((t, a) => t + (Number(a.qty) || 0), 0);
        blocks.push({ h: detailH(parts), html: detailCard("🌸", name, q || "", "", parts, typeof rp === "number" ? mixText(rp) : (realEntry ? undefined : t("Artificial"))) });
      });
      // The truss cut list (pillars / beams / batta) is on the Truss layouts page at the front, under
      // the plan of the truss it cuts (cutHtml) - not repeated here.
      if (!blocks.length) return [];
      const dChunks = [];
      blocks.forEach(b => {
        const last = dChunks[dChunks.length - 1];
        if (!last || last.h + b.h > PAGE_PX - CONT_HEAD_PX) dChunks.push({ h: b.h, list: [b] });
        else { last.h += b.h; last.list.push(b); }
      });
      // No header: these pages follow their own zone's page, which already names the zone, function and date —
      // like a zone's later pages, just clear space under the corner brackets (owner ask: nothing repeats).
      return dChunks.map(pgk => `<section data-block data-page class="zp"><div class="pc tl"></div><div class="pc tr"></div>
          <div style="height:${CONT_GAP}px"></div>
          ${pgk.list.map(b => b.html).join("")}
        </section>`);
    };

    // ── A BREAK PAGE BETWEEN FUNCTIONS ──
    // On a multi-function event this book used to run straight from one function's last zone into
    // the next function's first with nothing marking the seam — easy to miss where "Haldi" ends and
    // "Wedding" begins. One plain divider page per function, inserted the first time its zones
    // start, names which function the pages after it belong to.
    // Under the name, the function's own cover card (type, date, shift, fabric / flowers) and its genset card (owner ask 2026-11-11:
    // the page sat empty) - filled in once those are worked out further down (FN_CARDS placeholder, replaced in the html below).
    const FN_CARDS = (fi) => `\u0001FNCARDS:${fi}\u0001`;
    const fnDivider = (no, type, date) => `<section data-block data-page class="zp"><div class="pc tl"></div><div class="pc tr"></div>
        <div class="zh" style="text-align:center;padding:${Math.max(40, Math.round((PAGE_PX - 470) / 2))}px 14px 10px">
          <div class="zk">${t("Function {n}", { n: no })}</div>
          <h2 style="font-size:52px">${esc(hn(type) || t("Function {n}", { n: no }))}</h2>
          <div class="orn l" style="justify-content:center"><i></i><b></b><i></i></div>
          ${date ? `<div class="zm">${esc(date)}</div>` : ""}
        </div>
        ${FN_CARDS(no - 1)}
      </section>`;
    const multiFn = (fns || []).length > 1;
    const zonePageHtml = [];
    let lastFi = null;
    zonePages.forEach((pg, zi) => {
      if (multiFn && pg.fi !== lastFi) {
        lastFi = pg.fi;
        zonePageHtml.push(fnDivider(pg.fi + 1, pg.fnType, pg.fnDate));
      }
      const cs = pg.items.length ? chunks(pg.items, 6) : [[]];
      cs.forEach((c, i) => zonePageHtml.push(zoneSection(pg, c, i + 1, cs.length, zi + 1, i * 6)));
      // Right after THIS zone's own card page(s) — a zone's recipe/kit detail never shares a page
      // with another zone's, and never lands in a single combined reference page at the book's end.
      zonePageHtml.push(...zoneDetailPages(pg));
    });
    // ── WHAT IS ALREADY STANDING AT THE VENUE ── (owner ask 2026-11-02) right after the cover: the event venue's Fixed Venue stock
    // for this department (every department's in the combined book) - already there, not to be loaded. One page per Fixed Venue the
    // event's functions use; from Settings → Fixed Venues (fvSettings).
    // ── POWER / GENSET ── (owner ask 2026-11-03) the Lighting book opens with the gensets: every function's 125 kVA and
    // 62.5 kVA units and the total, right after the cover. Each function's own plan from Studio (functionsDetail[].gensets),
    // else its venue's standard count. Lighting's book and the all-departments book.
    // ── LAYOUT ── (owner ask 2026-11-17) the venue layout uploaded in Studio's Build beside the Flower Palette, on a page of its
    // own right after the cover - in every department's book, since every crew sets up by it. One page per function that has
    // one (functionsDetail[].layoutUrl), titled with the function on a multi-function event. contain: the whole plan shows,
    // never cropped.
    const layoutPages = (fns || []).map((fn, fi) => ({ fn, fi })).filter(r => r.fn && typeof r.fn.layoutUrl === "string" && r.fn.layoutUrl.trim())
      .map(({ fn, fi }) => `<section data-block data-page class="zp"><div class="pc tl"></div><div class="pc tr"></div>
        <div class="lay-h"><b>${t("Layout")}</b>${(fns || []).length > 1 ? `<span> · ${esc(hn(fn.type) || t("Function {n}", { n: fi + 1 }))}${fn.date ? ` · ${esc(fn.date)}` : ""}</span>` : ""}</div>
        <div class="lay" style="${bgCss(fn.layoutUrl.trim(), 1100)}" ${bgData(fn.layoutUrl.trim(), 1100)}></div>
      </section>`).join("");
    // ── TRUSS PLANS — EVERY ZONE'S FRAME, TOGETHER, AT THE FRONT ──
    // Owner ask (2026-11-19, third pass): the plans first went on each zone's own page above that
    // truss's pieces. They are read together, not a zone at a time — the crew stands the frames for
    // the whole event in one pass before any zone gets dressed — so they are one page of their own
    // up front and are off the zone pages entirely. It also gives each plan a full page's room
    // rather than competing with the zone photo, its cut list and its fabric strip for one sheet.
    //
    // Walks zonePages, not trussPlanOf, so the plans come out in the SAME order as the book's zones
    // and can carry the very "Zone 03 · Photo Op" heading the crew will turn to later. Every truss
    // of a zone is drawn, its own "+ Add Truss" extras included, each under its own Truss #n.
    const trussPlanPages = (() => {
      if (!showTrussTable) return "";
      // One block per ZONE, carrying that zone's own chips — what it is built of (truss type, floor,
      // platform, carpet) and what it is dressed in (drape, liza, curtains, masking) — above its
      // plan, so the page answers "what am I standing here" as well as "where do the pillars go"
      // (owner ask, 2026-11-19, fourth pass). They are the SAME strips the zone's own page prints,
      // read off zonePages rather than rebuilt, so the two can never drift apart.
      //
      // Each figure below is what the CSS below actually adds, and has to track it: get one too
      // small and a page takes a block too many, which deptBookPdf then shrinks the whole sheet to
      // fit. PLAN_BODY is the sheet (1020) less .zp's 14 + 6 padding and the page heading's 30.
      const PLAN_BODY = 950;
      const Z_HEAD = 31;                                   // .tp-t 30 + its bottom border
      const Z_FRAME = 18;                                  // .tp-c 2 border + 16 margin-bottom
      const S_PAD = 20, S_ROW = 30, S_GAP = 6;             // .tp-b padding, one chip row, the gap around rows
      const P_PAD = 12, P_LABEL = 18, P_CUT = 16;          // .tp-s padding, the Truss #n line, .tp-k padding
      const T_PAD = 4;                                      // .tp-bt's extra top padding (14 px against .tp-b's 10)
      // The zone's reference photo, thumbnail-size beside its plan (owner ask, 2026-11-19): the plan
      // says where the frame stands, the photo says what it is being built into.
      //
      // The drawing row is a FLEX row — label gutter, drawing, thumbnail — and the drawing is told
      // how much room is left. A first cut hung the label and the thumbnail over the drawing with
      // `position:absolute`, on the reasoning that a centred plan leaves air either side; a plan as
      // wide as the column leaves none, and they were painted straight over its figures (review,
      // 2026-11-19). Laid out in flow, that cannot happen whatever the plan's width.
      // The gutter is always reserved, so the label and the Qty always have a home and every row
      // lines up down the page whether or not this truss has either.
      const P_THUMB = 62, P_THUMB_W = 86, P_GUTTER = 58, P_GAP = 12;
      // .tp-c's own width: the 706 px card less its 2 px border and .tp-s's 28 px of side padding.
      const P_ROW_W = 676;
      const drawWidth = (hasThumb) => P_ROW_W - (P_GUTTER + P_GAP) - (hasThumb ? P_THUMB_W + P_GAP : 0);
      const PLAN_MAX_PX = 200;
      // A chip strip WRAPS (.zst is flex-wrap), and counting every strip as one row is what made
      // Photo Op's four fabric chips take two and push its block past the budget. The rows are
      // estimated from the chips' text: 12 px padding a side, a 9 px letter-spaced label, a 12 px
      // bold value, plus room for a colour swatch when the chip carries markup. Deliberately
      // generous — over-counting costs a little white space, under-counting overfills the sheet.
      const CHIP_PAD = 26, CHIP_CH = 7.2, CHIP_SWATCH = 18, STRIP_W = 678;
      const chipPx = (c) => {
        const val = c.html != null ? String(c.html).replace(/<[^>]*>/g, "") : String(c.v ?? "");
        return CHIP_PAD + 7 + (String(c.k ?? "").length + val.length) * CHIP_CH + (c.html ? CHIP_SWATCH : 0);
      };
      const stripRows = (s) => s.reduce((a, c) => {
        const px = chipPx(c);
        if (a.w && a.w + S_GAP + px > STRIP_W) return { rows: a.rows + 1, w: px };
        return { rows: a.rows, w: a.w ? a.w + S_GAP + px : px };
      }, { rows: 1, w: 0 }).rows;
      const stripsPx = (strips) => (strips.length
        ? S_PAD + strips.reduce((h, s) => { const r = stripRows(s); return h + r * S_ROW + (r - 1) * S_GAP; }, 0) + (strips.length - 1) * S_GAP
        : 0);
      // The drawing row is as tall as the tallest thing in it — the plan, the thumbnail, or the
      // label gutter — and is left out entirely when there is none of the three, so a truss with no
      // drawable plan costs nothing above its cut list. `min-height` on .tp-s is set to this same
      // figure, and .tp-s's 12 px of padding is P_PAD on top of it.
      const gutterPx = (p) => (p.label ? P_LABEL : 0) + (p.diag && p.diag.qty > 1 ? 15 : 0);
      const rowPx = (p) => Math.max(p.diag ? p.diag.heightPx : 0, p.thumb ? P_THUMB : 0, gutterPx(p));
      // a truss's own chip line (p.chips, zones with more than one truss) sits above its drawing
      const planPx = (p) => { const r = rowPx(p); return (p.chips && p.chips.length ? stripsPx([p.chips]) + T_PAD : 0) + (r ? P_PAD + r : 0) + P_CUT + cutPx(p.tt); };

      const blocks = [];
      zonePages.forEach((pg, zi) => {
        // EVERY truss of the zone, not only the ones a plan came out of: a truss whose plan could
        // not be drawn still has a cut list, and that list lives nowhere else now. The drawing is
        // sized to the room its own row leaves — only the zone's first truss carries the thumbnail.
        const multiTruss = (pg.trussTable || []).length > 1;
        const plans = (pg.trussTable || []).map((tt, i) => {
          const thumb = !!pg.photo && i === 0;
          return {
            tt, label: tt.label, thumb,
            // each truss's own type / size / drape / fabric when the zone has more than one (the zone's chips above sum them up)
            chips: multiTruss && Array.isArray(tt.chips) && tt.chips.length ? tt.chips : null,
            diag: tt.topo ? trussDiagramSvg(tt.topo, { maxHeightPx: PLAN_MAX_PX, maxWidthPx: drawWidth(thumb), resolveBay: editedBayResolver(tt.editedBeams, bayPiecesOf(tt.matInv)) }) : null,
          };
        });
        if (!plans.length) return;
        // A zone with several trusses: each truss prints its own truss / drape / fabric chips, so the zone's line keeps only what
        // belongs to the whole zone (carpet, platform, floor, an FOC note) — it repeated every truss's fabric as a total
        // (owner: "repeat hora hai", 2026-11-21).
        // A one-truss zone: its size (the zone page's "W 11.5 × H 12 ft", physical footprint) joins its Truss chip here too, beside
        // the drawing (owner ask 2026-11-21) — a multi-truss zone's sizes are on each truss's own line.
        const isTrussChip = (c) => c.k === t("Truss") && !String(c.v || "").includes(t("FOC — already at the venue"));
        // its own "Size" chip right after the Truss chip, not run into it (owner ask 2026-11-21: "alag krke dikhao")
        const withSize = (list) => {
          if (!pg.zoneDims) return list;
          const sizeChip = { k: t("Size"), v: pg.zoneDims };
          const at = list.findIndex(isTrussChip);
          if (at < 0) return [sizeChip, ...list];
          return [...list.slice(0, at + 1), sizeChip, ...list.slice(at + 1)];
        };
        const zoneStruct = multiTruss
          ? (pg.struct || []).filter((c) => !isTrussChip(c))
          : withSize(pg.struct || []);
        const strips = [zoneStruct, multiTruss ? [] : (pg.fabric || [])].filter((s) => s.length);
        // which function the zone is in, in brackets after its name (owner ask 2026-11-21) — two functions often share a zone name
        blocks.push({ no: zi + 1, title: pg.title, fnName: hn(pg.fnType || ""), strips, plans, photo: pg.photo || "" });
      });
      if (!blocks.length) return "";
      // Only the FIRST plan of a zone carries the thumbnail — the photo is the zone's, not any one
      // truss's, and repeating it down a three-truss block says nothing three times.
      const blockPx = (b) => Z_HEAD + stripsPx(b.strips) + b.plans.reduce((h, p) => h + planPx(p), 0) + Z_FRAME;

      // Greedy fill, and a zone too tall for one sheet is CONTINUED on the next rather than pushed
      // past the edge: a four-truss zone came to 1475 px against a 1020 px sheet, and deptBookPdf's
      // answer to that is to scale the whole sheet to 69% — shrinking the plans and their cut lists
      // alike (review, 2026-11-19). Its trusses are split instead, the heading repeated, the chips
      // printed once on the first part.
      const pages = [];
      let cur = [], used = 0;
      const flush = () => { if (cur.length) { pages.push(cur); cur = []; used = 0; } };
      blocks.forEach((b) => {
        let rest = b.plans, first = true;
        while (rest.length) {
          const head = Z_HEAD + (first ? stripsPx(b.strips) : 0) + Z_FRAME;
          const room = PLAN_BODY - used - head;
          let n = 0, h = 0;
          while (n < rest.length && h + planPx(rest[n]) <= room) { h += planPx(rest[n]); n++; }
          if (n === 0) {
            // Nothing fits in what is left. Try a fresh sheet; if it does not fit even an empty one,
            // take one truss anyway — one over-tall sheet the renderer scales beats never finishing.
            if (used > 0) { flush(); continue; }
            n = 1; h = planPx(rest[0]);
          }
          cur.push({ ...b, strips: first ? b.strips : [], cont: !first, plans: rest.slice(0, n) });
          used += head + h;
          rest = rest.slice(n);
          first = false;
          if (rest.length) flush();
        }
      });
      flush();
      const chip = (c) => `<span><i class="zl">${esc(c.k)}</i>${c.html != null ? c.html : esc(c.v)}</span>`;
      return pages.map((list, i) => `<section data-block data-page class="zp"><div class="pc tl"></div><div class="pc tr"></div>
        <div class="lay-h"><b>${t("Truss layouts")}</b>${pages.length > 1 ? `<span> · ${t("Part {part} of {parts}", { part: i + 1, parts: pages.length })}</span>` : ""}</div>
        ${list.map((b) => `<div class="tp-c">
          <div class="tp-t"><b>${t("Zone {n}", { n: String(b.no).padStart(2, "0") })}</b><span>${esc(hn(b.title))}${b.fnName ? ` <em class="tp-fn">(${esc(b.fnName)})</em>` : ""}</span>${b.cont ? `<i>${t("continued")}</i>` : ""}</div>
          ${b.strips.length ? `<div class="tp-b">${b.strips.map(s => `<div class="zst">${s.map(chip).join("")}</div>`).join("")}</div>` : ""}
          ${b.plans.map((p, pi) => {
            const r = rowPx(p);
            // no dashed rule above the first truss when nothing sits between it and the zone's heading (two lines in a row)
            return `${p.chips ? `<div class="tp-b tp-bt${pi === 0 && !b.strips.length ? " tp-bt0" : ""}"><div class="zst">${p.chips.map(chip).join("")}</div></div>` : ""}${r ? `<div class="tp-s" style="min-height:${r}px">
            <div class="tp-lab">${p.label ? `<i>${esc(p.label)}</i>` : ""}${p.diag && p.diag.qty > 1 ? `<em>× ${esc(p.diag.qty)}</em>` : ""}</div>
            <div class="tp-dr">${p.diag ? p.diag.svg : ""}</div>
            ${p.thumb ? `<div class="tp-ph" ${bg(b.photo, 260)}></div>` : ""}
          </div>` : ""}
          <div class="tp-k">${cutHtml(p.tt)}</div>`;
          }).join("")}
        </div>`).join("")}
      </section>`).join("");
    })();
    const gensetPage = (() => {
      if (!(combined || inBook("Lighting"))) return "";
      const list = (fns.length ? fns : [{ type: sel?.eventType || "", date: selDateStr, venue: sel?.venue }]).map((fn, fi) => ({ fn, fi, g: gensetsForFn(fn, trVenues) })).filter(r => r.g);
      if (!list.length) return "";
      const unit = (n, kva) => n > 0 ? `<div class="gs-u"><b>${esc(n)}</b><span>× ${kva} kVA</span></div>` : "";
      const cardOf = ({ fn, fi, g }) => {
        const name = [hn(fn?.type) || (list.length > 1 ? t("Function {n}", { n: fi + 1 }) : ""), fn?.date].filter(Boolean).join(" · ");
        const none = !(g.kva125 > 0) && !(g.kva62 > 0);
        return `<div class="gs-c">
          <div class="gs-h"><span>⚡ ${esc(name || t("The event"))}</span>${fn?.venue ? `<i>${esc(hn(fn.venue))}</i>` : ""}</div>
          ${none ? `<div class="gs-none">${t("No genset")}</div>` : `${unit(g.kva125, "125")}${unit(g.kva62, "62.5")}<div class="gs-t">${t("Total {n} kVA", { n: esc(totalKva(g)) })}</div>`}
        </div>`;
      };
      // Six cards a page (three rows of two) - a long multi-function booking continues on the next page.
      const pages = chunks(list, 6);
      return pages.map((c, i) => `<section data-block data-page class="zp"><div class="pc tl"></div><div class="pc tr"></div>
        <div class="zh"><div><div class="zk"><b>${t("Power")}</b>${pages.length > 1 ? ` · ${t("Part {part} of {parts}", { part: i + 1, parts: pages.length })}` : ""}</div><h2>${t("Genset")}</h2>
          <div class="orn l"><i></i><b></b><i></i></div>
          <div class="zm">${t("Gensets for this event")}</div></div></div>
        <div class="gs-g">${c.map(cardOf).join("")}</div>
      </section>`).join("");
    })();
    // Not in any book (owner ask 2026-11-11: taken out of the all-departments book, then out of each department's own too). The
    // builder stays, switched off, should it be wanted back. A zone card still tags an item standing at the venue (📌 Fixed).
    const SHOW_FIXED_VENUE_PAGES = false;
    const fixedVenuePages = !SHOW_FIXED_VENUE_PAGES || combined ? "" : (() => {
      const names = [...new Set((fns.length ? fns.map(f => f?.venue) : [sel?.venue]).filter(Boolean))];
      const seen = new Set();
      return names.flatMap(vn => {
        const fv = fixedVenueFor(fvSettings, vn);
        if (!fv || seen.has(fv.name)) return [];
        seen.add(fv.name);
        const items = (fv.items || []).map(it => {
          const inv = invById.get(String(it?.invId));
          const qty = (Number(it?.qty) || 0) + (Number(it?.fullQty) || 0);
          if (!inv || !(qty > 0)) return null;
          const d = catToDept(inv.category || inv.cat);
          if (!combined && !inBook(d)) return null;
          return { name: inv.name, qty, unit: String(inv.unit || "").trim(), photo: invPhoto(inv, null), dims: invDims(inv), deptTag: tagDepts ? d : "", kit: 0, recipe: [] };
        }).filter(Boolean).sort((a, b) => String(a.name).localeCompare(String(b.name)));
        return listPages(items, t("Fixed at venue"), hn(fv.name), t("Already standing here - not to be loaded"));
      }).join("");
    })();
    // ── FOC, DEPARTMENT BY DEPARTMENT ── (owner ask 2026-11-18) at the very end of the book: everything marked FOC in Studio -
    // an element (el.foc), a truss (isTrussFoc) and a platform with its carpet (isPlatformFoc) - already at the venue from an
    // earlier event, so free and not to be loaded. One run of pages per department, in the book's department order; a
    // department's own book shows only its own (the all-departments book shows every department).
    const focPages = (() => {
      const byDept = new Map();
      const push = (d, it) => { if (!d || !(combined || inBook(d))) return; (byDept.get(d) || byDept.set(d, []).get(d)).push(it); };
      const whereOf = (fn, fi, zk) => [hn(zoneName(zk, fn)), (fns || []).length > 1 ? (hn(fn?.type) || t("Function {n}", { n: fi + 1 })) : ""].filter(Boolean).join(" · ");
      (fns || []).forEach((fn, fi) => {
        if (!fn) return;
        const en = fn.enabledEls || {};
        Object.entries(fn.elements || {}).forEach(([zk, list]) => {
          if (en[zk] === false || !Array.isArray(list)) return;
          list.forEach((e) => {
            if (!e?.foc) return;
            const id = e.invId || e.imsId;
            // by id, else by name - the same lookup the zone pages use, so a FOC item named only by name is here too
            const inv = (id ? invById.get(String(id)) : null) || invByName.get(String(e.name || "").trim().toLowerCase()) || null;
            const d = inv ? (deptByInvId.get(String(inv.id)) || catToDept(inv.category || inv.cat)) : (e.patternId || e.mandiId ? "Floral" : "");
            push(d, { name: e.name || inv?.name || "", qty: Number(e.qty) || 1, unit: String(inv?.unit || e.unit || "").trim(), photo: invPhoto(inv, null), dims: inv ? invDims(inv) : "", deptTag: "", kit: 0, recipe: [], extra: [[t("Where"), whereOf(fn, fi, zk)]] });
          });
        });
        Object.entries(fn.zones || {}).forEach(([zk, z]) => {
          if (!z || en[zk] === false) return;
          [z, ...(Array.isArray(z.extraTrussRows) ? z.extraTrussRows : [])].forEach((row) => {
            if (!row || !isTrussFoc(row) || row.trussQty === 0 || !((trussBaseArea(row).area || 0) > 0)) return; // a sized truss only
            push("Tenting", { name: [t("Truss"), trussTypeLbl(row.trT)].filter(Boolean).join(" "), qty: Math.max(1, Number(row.trussQty) || 1), unit: "", photo: "", dims: ftArea(row.dims), deptTag: "", kit: 0, recipe: [], extra: [[t("Where"), whereOf(fn, fi, zk)]] });
          });
          [z, ...(Array.isArray(z.extraPlatformRows) ? z.extraPlatformRows : [])].forEach((row) => {
            if (!row || !isPlatformFoc(row) || !ftArea(row.floorDims)) return; // a floor with a size only
            const hasCarpet = row.cpT !== CARPET_OFF; // unset = the default carpet, which is billed and laid
            const what = row.plH ? (hasCarpet ? t("Platform + carpet") : t("Platform")) : (hasCarpet ? t("Carpet") : "");
            if (!what) return;
            push("Tenting", { name: [what, platLbl(row.plH, row.plHft)].filter(Boolean).join(" · "), qty: Math.max(1, Math.round(Number(row.plQty) || 1)), unit: "", photo: "", dims: ftArea(row.floorDims), deptTag: "", kit: 0, recipe: [], extra: [[t("Where"), whereOf(fn, fi, zk)]] });
          });
        });
      });
      const order = (d) => { const i = (bookDepts || []).indexOf(d); return i >= 0 ? i : 1000; };
      return [...byDept.keys()].sort((a, b) => order(a) - order(b) || String(a).localeCompare(String(b)))
        .flatMap((d) => listPages(byDept.get(d), t("FOC · {dept}", { dept: t(d) }), t("Free of cost"), t("Already at the venue from an earlier event - free, not to be loaded or picked up")));
    })();
    const zoneHtml = [
      ...zonePageHtml,
      ...(combined ? [] : [
      ...listPages(prodItems, t("Production"), t("From production"), t("Made by the production team for this event")),
      ...listPages(buyItems, t("Buying"), t("To buy"), t("Bought in for this event — not from our own stock")),
      ...listPages(looseItems, t("Not in a zone"), t("Also on site"), looseNote),
      ]),
      // Not gated on `combined` like the three sections above — see truckExtraItems' own comment:
      // its data source (sel.trucks) is never department-scoped, combined or not.
      ...listPages(truckExtraItems, t("On a truck"), t("Site arrivals"), t("Added straight to a truck for this event, not part of any zone")),
    ].join("");

    // The cover's backdrop: this event's Stage photo when it has one (the setup the book is
    // really about), otherwise the first zone that has a photo.
    const coverPhoto = (zonePages.find(p => /stage/i.test(p.zk) && p.photo) || zonePages.find(p => p.photo) || {}).photo || "";
    // The event's sessions (its functions) for the cover: what, when, and the details that shape
    // a setup — shift, headcount and, when it differs from the event's main venue, where.
    const niceDate = (ds) => {
      if (!ds) return t("Date to be set");
      const d = new Date(ds + "T00:00:00");
      return isNaN(d) ? String(ds) : pdfDate(lang, d, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    };
    // `skipped` on a function is the LIST of Deal Check lines skipped in it, not a flag — an empty
    // array is truthy, so filtering on it dropped every session and the cover showed none.
    const sessions = fns.filter(Boolean).map((f, i) => ({
      type: f.type || t("Session {n}", { n: i + 1 }),
      date: niceDate(f.date),
      // Short form for the card's DATE cell ("Sat, 29 Aug 2026") — the long one does not fit a column.
      dateShort: (() => { if (!f.date) return t("To be set"); const d = new Date(f.date + "T00:00:00"); return isNaN(d) ? String(f.date) : pdfDate(lang, d, { weekday: "short", day: "numeric", month: "short", year: "numeric" }); })(),
      shift: f.shift ? String(f.shift) : "",
      pax: Number(f.pax) > 0 ? String(f.pax) : "",
      place: f.venue && f.venue !== venue ? f.venue : "",
      // The function's palettes as Build set them (owner ask 2026-11-03: on the cover) - fabric colours and the flower mix.
      fabric: parseFabricPalette(f.fabricPalette).map(c => c.name),
      flowers: parseFlowerPalette(f.flowerPalette),
    }));
    const anyPalette = sessions.some(s => s.fabric.length || s.flowers.length);
    const palDot = (hex) => `<i style="background:${esc(hex)}"></i>`;
    const sessionPalettes = (s) => (s.fabric.length || s.flowers.length) ? `<div class="spal">
        ${s.fabric.length ? `<div class="sp"><span class="k">${t("Fabric")}</span>${s.fabric.map(c => `<b>${palDot(swatchHexFor(c, settings?.colourCatalogue))}${esc(hn(c))}</b>`).join("")}</div>` : ""}
        ${s.flowers.length ? `<div class="sp"><span class="k">${t("Flowers")}</span>${s.flowers.map(c => `<b>${palDot(flowerPaletteHexFor(c.name))}${esc(hn(c.name))} ${esc(c.pct)}%</b>`).join("")}</div>` : ""}
      </div>` : "";
    // One colour per kind of function, so a three-function book reads at a glance. Anything not
    // listed takes the next colour in the rotation.
    const SES_TONES = { wedding: "wine", reception: "navy", cocktail: "navy", sangeet: "plum", mehendi: "sage", mehndi: "sage", haldi: "amber", engagement: "rose", ring: "rose", birthday: "amber" };
    const TONE_ROT = ["wine", "sage", "navy", "amber", "plum", "rose"];
    const sesTone = (t, i) => SES_TONES[Object.keys(SES_TONES).find(k => String(t).toLowerCase().includes(k))] || TONE_ROT[i % TONE_ROT.length];
    // Gold line — diamond — gold line: the one ornament, reused on the cover and on every zone page.
    const ornament = `<div class="orn"><i></i><b></b><i></i></div>`;
    // The cover's session card for one function - on the cover, and on that function's divider page.
    const sesCard = (s, i) => `<div class="cv-ses t-${sesTone(s.type, i)}">
      <div class="sk">${t("Event type")}</div>
      <div class="st">${esc(hn(s.type))}</div>
      <div class="sl"></div>
      <div class="sg">
        <div class="sf"><div class="k">${t("Date")}</div><div class="v">${esc(s.dateShort)}</div></div>
        ${s.shift ? `<div class="sf"><div class="k">${t("Shift")}</div><div class="v">${esc(hn(s.shift))}</div></div>` : ""}
        ${s.pax ? `<div class="sf"><div class="k">${t("Guests")}</div><div class="v">${esc(s.pax)}</div></div>` : ""}
      </div>
      ${sessionPalettes(s)}
      ${s.place ? `<div class="sm">${esc(hn(s.place))}</div>` : ""}
    </div>`;
    // A function's divider page: its session card, and - in the books that carry gensets (all departments, Lighting) - its genset card.
    const fnCards = (fi) => {
      const s = sessions[fi], fn = fns[fi];
      if (!s) return "";
      const g = (combined || inBook("Lighting")) && fn ? gensetsForFn(fn, trVenues) : null;
      const unit = (n, kva) => n > 0 ? `<div class="gs-u"><b>${esc(n)}</b><span>× ${kva} kVA</span></div>` : "";
      const gCard = g ? `<div class="gs-c fd-gs">
          <div class="gs-h"><span>⚡ ${t("Genset")}</span>${fn?.venue ? `<i>${esc(hn(fn.venue))}</i>` : ""}</div>
          ${!(g.kva125 > 0) && !(g.kva62 > 0) ? `<div class="gs-none">${t("No genset")}</div>` : `${unit(g.kva125, "125")}${unit(g.kva62, "62.5")}<div class="gs-t">${t("Total {n} kVA", { n: esc(totalKva(g)) })}</div>`}
        </div>` : "";
      return `<div class="fd-cards"><div class="cv-sessions many">${sesCard(s, fi)}</div>${gCard}</div>`;
    };

    const html = `<!doctype html><html><head><meta charset="utf-8">
<title>${esc(bookTitle)} — ${esc(hn(sel?.clientName) || t("Event"))} — Ambria</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700;800&family=Inter:wght@400;500;600;700&display=swap">
<style>
  /* ── A PAGE, NOT A WEB PAGE ──
     The first version had no width at all, so the browser laid it out across the whole window:
     on a 1920px screen the Item column and the Qty column ended up a foot apart and the sheet
     read as a spreadsheet dump. Everything here is sized to ONE A4 sheet — 794px is A4's
     210mm at 96dpi — and centred, so what you see is what the PDF is. */
  *{box-sizing:border-box}
  html,body{margin:0;background:#EEF1F6}
  body{font-family:"Inter",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;color:#111827;font-size:11px;line-height:1.5;-webkit-font-smoothing:antialiased}
  .sheet{width:794px;margin:0 auto;background:#F4F1EA;padding:38px 44px 30px}

  /* Header: a rule of colour, the department as the headline, the event beneath it, and the
     facts that identify this sheet as labelled pairs — a report is found again by its
     identifiers, so they are the one thing that must never be a run-on sentence. */
  /* Generous line-heights and bottom padding throughout the header: html2canvas draws text a few
     px below where the browser lays it out, and with tight boxes the bottoms of the fact values
     ("2026-09-29", "Aura") were sliced off at the block's edge. */
  /* ── AMBRIA HOUSE STYLE ──
     The same palette as Studio: deep navy, warm ivory, and gold as the one accent. Titles in
     Playfair Display, bold and upright, the serif the app's own zone views use — everything else in
     Inter. Gold is kept to rules, labels and markers so it reads as a detail, not a colour. */
  /* The cover is one full page (1020px ≈ A4's usable height at this width): brand at the top,
     the title block in the upper-middle, the facts and the contents anchored to the foot. As a
     short band it left two thirds of page one empty. */
  /* ── THE COVER: FULL BLEED ──
     A whole A4 page (794 × 1123px) edge to edge — the exporter draws it with no margin. The
     event's own Stage photo (else its first zone photo) fills the page under a warm dark shade,
     and a cream card floats on it holding the title, the facts and the contents. So every
     event's book opens on its own decor rather than a generic panel. */
  .cover{position:relative;width:794px;height:1123px;margin:-38px -44px 0;background:#2A2419 center/cover no-repeat;line-height:1.6;overflow:hidden}
  .cv-shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(24,18,10,.45) 0%,rgba(24,18,10,.25) 45%,rgba(24,18,10,.6) 100%)}
  /* The card is laid out on one centre line: logo, kind, title, client, ornament, facts, the
     sessions, the contents. Gold corner brackets frame it like an invitation. */
  .cv-card{position:absolute;left:40px;right:40px;top:80px;bottom:92px;background:#F4F1EA;border-radius:30px;padding:44px 40px 34px;box-shadow:0 30px 60px -20px rgba(0,0,0,.55);display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
  .cv-corner{position:absolute;width:34px;height:34px;border-color:#B8935A;border-style:solid;border-width:0}
  .cv-corner.tl{top:18px;left:18px;border-top-width:1.5px;border-left-width:1.5px;border-top-left-radius:12px}
  .cv-corner.tr{top:18px;right:18px;border-top-width:1.5px;border-right-width:1.5px;border-top-right-radius:12px}
  .cv-corner.bl{bottom:18px;left:18px;border-bottom-width:1.5px;border-left-width:1.5px;border-bottom-left-radius:12px}
  .cv-corner.br{bottom:18px;right:18px;border-bottom-width:1.5px;border-right-width:1.5px;border-bottom-right-radius:12px}
  .cv-mark{font-size:14px;font-weight:700;letter-spacing:.3em;color:#A8844A}
  /* The official mark (cropped to its own ink, so its height IS the wordmark's height). Dark
     version on the cream card, the white original on the cover photo. */
  .cv-logo{display:block;height:50px;width:auto}
  .cv-logo-l{display:block;height:30px;width:auto}
  .ft-logo{display:block;height:26px;width:auto;margin:0 auto}
  .cv-kind{margin-top:22px;font-size:10.5px;line-height:1.7;font-weight:700;letter-spacing:.34em;text-transform:uppercase;color:#8A8272}
  .cv-title{font-family:"Playfair Display",Georgia,serif;font-weight:800;font-size:76px;line-height:1.15;letter-spacing:-.01em;color:#1A1A1A;margin-top:18px}
  /* ── THE COVER'S NAMES ARE SET IN THE SANS, DELIBERATELY ──
     html2canvas paints Playfair on this card with no advance on the space glyph, so "pratik
     test" came out "pratiktest". It is specific to the cover: the same face sets item names and
     kit names elsewhere in the book and those are fine. Ruled out as causes: windowWidth,
     centring, flex layout, the font weight, the Google Fonts weight set, non-breaking spaces,
     white-space:pre, per-word spans with margins, and flex gap — none restore the space. A
     word-spacing compensation fixed two-word names and still lost gaps in four-word ones.
     Inter renders correctly on this same card at every length, so the two lines that carry real
     multi-word names use it. The department title above stays in the serif: it is always a
     single word, so it cannot hit this. */
  /* A title longer than a department name ("All departments") is set smaller: at 76px it filled the card and its descenders
     ran into the client line below, which html2canvas draws a few px low anyway. */
  .cv-title.long{font-size:56px;line-height:1.2}
  .cv-title.long + .cv-for{margin-top:12px}
  .cv-for{font-family:"Inter",-apple-system,"Segoe UI",Arial,sans-serif;font-weight:600;font-size:27px;line-height:1.45;letter-spacing:-.01em;color:#8B6F42;margin-top:6px}
  /* The ornament: gold hairline, a small gold diamond, gold hairline. */
  .orn{display:flex;align-items:center;justify-content:center;gap:10px;margin:26px 0}
  .orn i{display:block;width:90px;height:1px;background:#C9A96E}
  .orn b{display:block;width:8px;height:8px;background:#C9A96E;transform:rotate(45deg)}
  .cv-facts{display:flex;justify-content:center;gap:0}
  .cv-card.has-sup{padding-bottom:96px}
  .cv-sup{position:absolute;right:46px;bottom:36px;text-align:right;line-height:1.35}
  .cv-sup .k{font-size:9.5px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:#8A8272;margin-bottom:3px}
  .cv-sup .v{font-size:13.5px;font-weight:700;color:#23345C}
  .cv-sup .v span{margin-left:8px;font-weight:600;color:#5A6076;font-variant-numeric:tabular-nums}
  .cv-facts > div{padding:0 34px;border-left:1px solid #DDD6C6}
  .cv-facts > div:first-child{border-left:0}
  .cv-facts .k{font-size:11px;line-height:1.7;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:#8A8272;margin-bottom:6px}
  .cv-facts .v{font-size:19px;line-height:1.5;font-weight:700;color:#1A1A1A}
  .cv-sec{font-size:11px;line-height:1.7;font-weight:700;letter-spacing:.3em;text-transform:uppercase;color:#A8844A;margin:34px 0 12px}
  /* One card per session, each in its own colour (wine, navy, sage, amber, plum, rose): a tinted
     face, a border and offset shadow in the deep shade, the type in the serif, the full date,
     then the shift and headcount as chips. */
  /* Larger and quieter: the type as the headline, a hairline in the card's own colour, then the
     facts as labelled columns (DATE | SHIFT | GUESTS) instead of a filled pill — which also cured
     the pill's clipped text. Every text box carries line-height 1.7+ and bottom padding, because
     html2canvas draws text a few px low and a tight box slices the letters. */
  .cv-sessions{display:flex;flex-wrap:wrap;justify-content:center;gap:22px;width:100%}
  .cv-ses{flex:0 1 400px;border-radius:24px;padding:26px 28px 24px;border:1.5px solid var(--d);box-shadow:5px 5px 0 var(--d);background:var(--l)}
  .cv-ses .sk{font-size:11px;line-height:1.8;font-weight:700;letter-spacing:.3em;text-transform:uppercase;color:var(--d);opacity:.8}
  .cv-ses .st{font-family:"Inter",-apple-system,"Segoe UI",Arial,sans-serif;font-weight:700;font-size:37px;line-height:1.3;letter-spacing:-.02em;color:var(--d);padding-bottom:2px}
  .cv-ses .sl{height:1px;background:var(--d);opacity:.28;margin:16px 6px 18px}
  .cv-ses .sg{display:flex;justify-content:center}
  .cv-ses .sf{padding:0 20px 2px;border-left:1px solid rgba(26,26,26,.14)}
  .cv-ses .sf:first-child{border-left:0}
  .cv-ses .sf .k{font-size:10.5px;line-height:1.8;font-weight:700;letter-spacing:.2em;text-transform:uppercase;color:#7A7468}
  .cv-ses .sf .v{font-size:19px;line-height:1.7;font-weight:700;color:#1A1A1A;white-space:nowrap;text-transform:capitalize;padding-bottom:2px}
  .cv-sessions.many .cv-ses{flex:0 1 300px;padding:18px 20px 16px;border-radius:20px}
  /* padding inside the 300px, so two sit side by side on the 634px card (with it outside, two came to ~708px and stacked) */
  .cv-sessions.many:not(.dense) .cv-ses{box-sizing:border-box}
  .cv-sessions.many .cv-ses .sk{font-size:9.5px}
  .cv-sessions.many .cv-ses .st{font-size:28px}
  .cv-sessions.many .cv-ses .sl{margin:11px 6px 12px}
  .cv-sessions.many .cv-ses .sf{padding:0 13px 2px}
  .cv-sessions.many .cv-ses .sf .k{font-size:9px}
  .cv-sessions.many .cv-ses .sf .v{font-size:15px;white-space:normal}
  /* The fields must be allowed to wrap here, or the card cannot shrink at all: a flex item
     never goes below its min-content width, and a nowrap Date+Shift+Guests row is ~406px of
     min-content. That pinned every card to one per row and the extra rows fell off the cover.
     Wrapping lets the card reach its 300px basis, so two fit on a row. */
  .cv-sessions.many .cv-ses .sg{flex-wrap:wrap;row-gap:6px}
  /* Five or more sessions need three to a row, not two, or the third row falls off the cover.
     A wedding week (haldi, mehendi, sangeet, wedding, reception) hits this exactly. */
  .cv-sessions.dense .cv-ses{flex:0 1 196px;padding:11px 14px 10px;border-radius:16px;box-shadow:3px 3px 0 var(--d)}
  .cv-sessions.dense .cv-ses .sk{font-size:8.5px;letter-spacing:.2em}
  .cv-sessions.dense .cv-ses .st{font-size:20px;line-height:1.2}
  .cv-sessions.dense .cv-ses .sl{margin:6px 4px 7px}
  .cv-sessions.dense .cv-ses .sf{padding:0 9px 2px}
  .cv-sessions.dense .cv-ses .sf .k{font-size:8px;letter-spacing:.14em}
  .cv-sessions.dense .cv-ses .sf .v{font-size:13px}
  .cv-sessions.dense{gap:14px}
  .cv-ses .sm{font-size:12.5px;line-height:1.8;color:#6F6A5E;margin-top:8px;padding-bottom:2px}
  .cv-ses .spal{margin-top:12px;display:flex;flex-direction:column;align-items:center;gap:5px}
  .cv-ses .sp{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:3px 10px;font-size:12.5px;line-height:1.5;color:#1A1A1A}
  .cv-ses .sp .k{font-size:9.5px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:#7A7468;margin-right:2px}
  .cv-ses .sp b{display:inline-flex;align-items:center;gap:4px;font-weight:600;white-space:nowrap}
  .cv-ses .sp i{display:inline-block;width:10px;height:10px;border-radius:50%;border:1px solid rgba(0,0,0,.18)}
  .cv-sessions.dense .cv-ses .spal{margin-top:7px;gap:3px}
  .cv-sessions.dense .cv-ses .sp{font-size:10.5px;gap:2px 7px}
  .cv-sessions.dense .cv-ses .sp .k{font-size:8px;letter-spacing:.12em}
  .cv-sessions.dense .cv-ses .sp i{width:8px;height:8px}
  .t-wine{--d:#7A2E3B;--l:#F6E3E5}
  .t-navy{--d:#23345C;--l:#E3E9F5}
  .t-sage{--d:#3F6150;--l:#E2EEE5}
  .t-amber{--d:#9A6412;--l:#FBEFD2}
  .t-plum{--d:#5B3470;--l:#EFE4F4}
  .t-rose{--d:#A2445E;--l:#F9E4EA}
  /* Colour on the card itself: a jewel-tone ribbon across the top, a warmer ivory face, and the
     client's name in wine. */
  .cv-card{overflow:hidden;background:linear-gradient(180deg,#FCF8F0 0%,#F3EADB 100%)}
  .cv-ribbon{position:absolute;left:0;right:0;top:0;height:9px;background:linear-gradient(90deg,#7A2E3B 0%,#B8935A 30%,#3F6150 55%,#23345C 80%,#5B3470 100%)}
  .cv-for{color:#7A2E3B}
  .cv-facts .v{color:#23345C}
  .cv-bottom{position:absolute;left:62px;right:62px;bottom:36px;display:flex;align-items:center;justify-content:space-between;font-size:10px;line-height:1.7;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:rgba(244,241,234,.8)}

  /* Section head: a number, the name, and a rule that runs out to the margin. The number is
     what lets someone on a phone call say "look at section 3" instead of "scroll down a bit". */
  section{margin-bottom:20px}
  .sh{display:flex;align-items:center;gap:9px;margin-bottom:9px}
  .sh .sn{font-size:9.5px;line-height:1.7;font-weight:600;color:#A8844A;border:1px solid rgba(201,169,110,.5);border-radius:3px;padding:1px 5px;letter-spacing:.06em}
  /* No nowrap: a heading longer than the rule was written for used to be cut off rather than
     wrap. Nothing that holds words clips — see the html2canvas note further down. */
  .sh h3{font-family:"Playfair Display",Georgia,serif;font-size:17.5px;line-height:1.4;font-weight:700;color:#15152B;margin:0}
  .sh i{flex:1;height:1px;background:rgba(201,169,110,.4)}

  table{width:100%;border-collapse:collapse;table-layout:fixed}
  th,td{padding:6px 9px;text-align:left;vertical-align:middle;word-wrap:break-word}
  th{font-size:9.5px;line-height:1.7;font-weight:600;text-transform:uppercase;letter-spacing:.18em;color:#A8844A;border-bottom:1px solid rgba(201,169,110,.45);padding-bottom:5px}
  /* top, not middle: a row whose name carries a sub-line ("part of Wooden Coffee Table") had its
     quantity floating half a line below the name it belongs to. */
  td{border-bottom:1px solid #F3EEE4;font-size:11.5px;line-height:1.75;vertical-align:top}
  tbody tr:last-child td{border-bottom:0}
  .n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
  .b{font-weight:700;color:#0F172A}
  .sub{color:#94A3B8;font-size:10.5px;margin-top:1.5px}
  .kit td{color:#475569;font-size:10.5px;background:#F8FAFF;border-bottom:1px solid #EEF2FF}
  .kit td:first-child{padding-left:26px;color:#64748B}
  .tot td{background:#F8FAFC;font-weight:700;border-top:1.5px solid #CBD5E1;border-bottom:0;color:#0F172A}
  .tag{display:inline-block;background:#DBEAFE;color:#1D4ED8;font-size:9px;font-weight:700;padding:1.5px 4px;border-radius:2.5px;vertical-align:middle;letter-spacing:.04em;margin-left:3px}
  /* The share bar gets its own narrow column so it stays a measure instead of becoming a rule
     across the sheet, which is what made it read as a divider on screen. */
  /* The cells are top-aligned so a figure sits level with a name that carries a sub-line
     (see td above). A 4px bar has no text to sit level with, though, and top alignment left it
     floating above the amount it measures — so this one column centres on its row instead. */
  .bar{padding-right:4px;vertical-align:middle}
  .bar i{display:block;height:4px;border-radius:2px;background:#2563EB;min-width:2px}
  td.bar{position:relative;background:linear-gradient(#EEF2F7,#EEF2F7) 9px center/calc(100% - 18px) 4px no-repeat}
  .pct{font-size:10px;color:#64748B;font-weight:600}

  /* Four cards across 706px is ~166px each — the figure drops to 17px so a seven-digit amount
     still fits on one line, since a wrapped "₹1,40,240" is worse than a smaller one. */
  .cards{display:flex;gap:8px;margin-bottom:13px}
  .card{flex:1;min-width:0;border:1px solid #E8ECF2;border-radius:9px;padding:10px 11px}
  .card.hi{background:#2563EB;border-color:#2563EB;color:#fff}
  .card.pos{background:#ECFDF5;border-color:#A7F3D0;color:#065F46}
  .card.neg{background:#FEF2F2;border-color:#FECACA;color:#991B1B}
  .card .k{font-size:9px;text-transform:uppercase;letter-spacing:.09em;font-weight:700;opacity:.72}
  .card .v{font-size:17px;font-weight:700;margin:5px 0 3px;letter-spacing:-.02em;font-variant-numeric:tabular-nums;white-space:nowrap}
  .card .v.muted{color:#CBD5E1}
  .card .s{font-size:9.5px;opacity:.72;line-height:1.5}
  .meta{color:#94A3B8;font-size:10.5px;margin:7px 0 0}
  .note{background:#FFFBEB;border-left:3px solid #F59E0B;color:#92400E;padding:7px 10px;border-radius:0 5px 5px 0;font-size:10px;margin:9px 0 0}
  .empty{color:#94A3B8;font-style:italic;font-size:10.5px;margin:2px 0 0}
  .ok{color:#059669;font-weight:600}
  .bad{color:#DC2626;font-weight:700}
  footer{margin-top:28px;padding-top:14px;padding-bottom:8px;line-height:1.8;border-top:1px solid rgba(201,169,110,.45);text-align:center}
  .ft-mark{font-size:11px;font-weight:600;letter-spacing:.38em;color:#A8844A}
  .ft-meta{font-size:10px;color:#A39A89;margin-top:2px}

  /* ── ZONE LAYOUT PAGES ──
     Absolutely positioned inside a fixed 706px stage, so the arrows land exactly on the card
     centres. Photos are background images with background-size, not <img object-fit>: html2canvas
     does not honour object-fit and would stretch them. */
  /* html2canvas draws text a few px lower than the browser lays it out, so anything with a
     tight line-height or overflow:hidden loses the bottom of its letters. Everything here gets a
     generous line-height and nothing that holds text clips. */
  /* Zone page head: a gold eyebrow with the zone number, the name in the house serif, the
     function and date under it; size and count as gold-outlined tags on the right. */
  .zh{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;padding-bottom:6px;margin-bottom:26px}
  .zk{font-size:10px;line-height:1.7;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#6B6B6B}
  .zk b{font-weight:700}
  .zh h2{font-family:"Playfair Display",Georgia,serif;font-size:38px;line-height:1.3;margin:0 0 2px;color:#1A1A1A;font-weight:700;letter-spacing:-.01em}
  .zm{font-size:12.5px;line-height:1.7;color:#6B6B6B}
  /* Pills centre their text by line-height against a fixed height — the pattern .zc-no above
     has always used — rather than by padding around a font-dependent line box. Padding alone
     centres on screen and then sits low in the export, because html2canvas draws text a few px
     lower than the browser lays it out (see the note above). align-items keeps two chips of
     different content on one centre line instead of stretching the shorter one. */
  /* The negative margin lines the chips' text up with the function/date line beside them: the
     head bottom-aligns its two sides, which put the 28px chips' centres ~4.5px above the 21px
     date line's. */
  .zt{display:flex;align-items:center;gap:6px;flex-shrink:0;margin-bottom:-4.5px}
  .zt span{box-sizing:border-box;height:28px;line-height:28px;padding:0 14px;font-size:11.5px;font-weight:700;color:#1A1A1A;background:#E6E1D5;border-radius:20px;white-space:nowrap}
  /* Says WHAT is being measured. On its own "L 52 × W 14 × H 12 ft" could be the zone, the
     structure or a single prop; it is the zone's own span. */
  .zst{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px}
  .znote{box-sizing:border-box;margin:0 0 12px;padding:8px 14px;border:1px solid #F1D99A;border-radius:10px;background:#FFF9E8;font-size:12.5px;line-height:18px;color:#5A3E0A;white-space:pre-wrap;overflow-wrap:anywhere}
  .znote b{display:inline;margin-right:8px;font-size:10px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#9A6B1F}
  /* ── TRUSS PLANS PAGE ── every zone's frame, together, at the front of the book.
     The px each rule adds is budgeted in trussPlanPages (Z_HEAD / S_* / P_*) — keep them in step. */
  .tp-c{box-sizing:border-box;margin:0 0 16px;border:1px solid #DDD4C2;border-radius:14px;background:#FBF8F1;overflow:hidden}
  .tp-t{display:flex;align-items:baseline;gap:9px;height:30px;padding:0 18px;background:#F3EEE3;border-bottom:1px solid #E7DFCF}
  .tp-t b{font-size:10px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#7A7263}
  .tp-t span{font-size:14px;font-weight:700;color:#1A1A1A}
  /* the zone's function, in brackets after its name */
  .tp-t .tp-fn{font-style:normal;font-weight:600;color:#7A7263}
  /* A zone whose trusses ran past one sheet and carry on here. */
  .tp-t i{font-style:normal;font-size:10px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#7A7263}
  /* What the zone is built of and dressed in — the same chips its own page carries. */
  .tp-b{padding:10px 14px}
  .tp-b .zst{margin:0 0 6px}
  .tp-b .zst:last-child{margin-bottom:0}
  /* One truss's own chips (a zone with more than one truss) — a hairline above, lighter chips, so they read as
     "this truss" under the zone's own. Same padding as .tp-b, which trussPlanPages counts (S_PAD). */
  .tp-bt{border-top:1px dashed #DDD4C2;padding-top:14px}
  .tp-bt .zst span{background:#F6F2E9}
  .tp-bt0{border-top:0}
  /* Label gutter, drawing, thumbnail — laid out in flow, never stacked, so a plan as wide as the
     column cannot be painted over. The widths here are what trussPlanPages subtracts (P_GUTTER /
     P_THUMB_W / P_GAP) to tell the drawing its room: keep them in step. */
  .tp-s{display:flex;align-items:center;gap:12px;padding:6px 14px}
  .tp-lab{flex:0 0 58px;display:flex;flex-direction:column;gap:3px}
  .tp-lab i{font-style:normal;font-size:10px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#7A7263}
  /* Truss Qty: how many of the drawn frame stand in the zone. */
  .tp-lab em{font-style:normal;font-size:12px;font-weight:700;color:#1A1A1A}
  .tp-dr{flex:1 1 auto;min-width:0;display:flex;justify-content:center;align-items:center}
  .tp-dr svg{display:block}
  /* The zone's reference photo, beside its plan rather than over it. */
  .tp-ph{flex:0 0 86px;height:62px;border-radius:8px;border:1px solid #DDD4C2;background:#EFE9DC center/cover no-repeat}
  /* That truss's cut list, directly under its own plan. */
  .tp-k{padding:0 14px 16px}
  .ztk{display:flex;box-sizing:border-box;border:1px solid #DDD4C2;border-radius:12px;background:#FBF8F1;overflow:hidden}
  .ztk-c{flex:1;min-width:0;box-sizing:border-box;padding:10px 16px;overflow:hidden}
  .ztk-c + .ztk-c{border-left:1px solid #E7DFCF}
  .ztk-h{display:flex;align-items:center;justify-content:space-between;height:22px;margin-bottom:6px;font-size:10px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#7A7263}
  .ztk-h b{font-size:12px;letter-spacing:0;color:#1A1A1A}
  .ztk-l{display:flex;align-items:baseline;gap:6px;height:19px;font-size:13px;color:#1A1A1A;white-space:nowrap}
  .ztk-l b{font-weight:700;min-width:18px}
  .ztk-l span{font-weight:500;color:#4A453C}
  .ztk-big{font-size:15px}
  .ztk-l.ztk-miss b,.ztk-l.ztk-miss span{color:#B42318}
  .ztk-s{font-size:10.5px;color:#7A7263;margin-top:2px}
  .zst span{box-sizing:border-box;height:30px;line-height:30px;padding:0 12px;font-size:12px;font-weight:700;color:#1A1A1A;background:#EFE9DC;border:1px solid #DDD4C2;border-radius:8px;white-space:nowrap}
  .zst .zl{font-style:normal;font-size:9px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#7A7263;margin-right:7px}
  /* Flower palette colours: a dot in the colour, then its name and share. */
  .zst .fpc{font-weight:700;margin-right:10px}
  .zst .fpc:last-child{margin-right:0}
  .zst .fpc i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:5px;vertical-align:-1px;border:1px solid rgba(0,0,0,.18)}
  .zst .fpc i.fph{width:20px;height:20px;border-radius:5px;border:1px solid rgba(0,0,0,.15);background-size:cover;background-position:center;vertical-align:-6px;margin-right:6px}
  .zt .zl{font-style:normal;font-size:9px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#7A7263;margin-right:7px}
  .zs{position:relative;width:706px}
  /* The zone photo is mounted like a print: a white mat and a gold hairline, lifted off the
     page by a soft shadow. */
  /* contain, not cover (owner ask): the whole zone photo is shown, scaled down to fit, never cropped — a
     landscape stage shot was losing its sides and a portrait one its top and bottom. */
  .lay-h{font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#6B6455;margin:2px 0 12px}
  .lay-h b{color:#1A1A1A;letter-spacing:.12em}
  .lay{width:100%;height:930px;border-radius:12px;background:#fff center/contain no-repeat;border:1px solid #E2DBCB}
  .zphoto{position:absolute;left:0;width:700px;border-radius:16px;background:#EDE8DC center/contain no-repeat;border:1.5px solid #1A1A1A;box-shadow:5px 6px 0 #1A1A1A;display:flex;align-items:center;justify-content:center}
  .zphoto span,.zc-ph span{font-size:13px;line-height:1.7;color:#A39A89;font-family:"Inter",Arial,sans-serif}
  .zc{position:absolute;width:224px;height:300px;border:1.5px solid #1A1A1A;border-radius:16px;background:#FFFDF8;box-shadow:4px 4px 0 #1A1A1A}
  .zc.st{position:relative;height:auto;min-height:300px}
  .zc.np{height:auto;min-height:0}
  .zc.nb{padding-top:34px}
  .zc-ph{height:168px;margin:7px 7px 0;border-radius:11px;background:#fff center/contain no-repeat;border:1px solid #E6E1D5;display:flex;align-items:center;justify-content:center}
  /* The item number: a gold disc on the card's photo corner, matched by the pin on the photo. */
  .zc-no{position:absolute;top:13px;left:13px;width:22px;height:22px;border-radius:50%;background:#1A1A1A;color:#F4F1EA;font-size:11px;font-weight:700;line-height:22px;text-align:center;box-shadow:0 0 0 2px #FFFDF8}
  .zc-b{padding:9px 11px 8px}
  .zc-n{font-family:"Playfair Display",Georgia,serif;font-size:13.5px;font-weight:700;color:#1A1A1A;line-height:1.4;min-height:36px;margin-bottom:5px}
  .zc-r{display:flex;justify-content:space-between;align-items:baseline;gap:8px;line-height:1.8;border-top:1px solid #EDE8DC}
  .zc-r span{color:#6B6B6B;text-transform:uppercase;letter-spacing:.1em;font-size:9.5px;font-weight:700;flex-shrink:0}
  .zc-r b{color:#1A1A1A;font-size:11px;font-weight:700;text-align:right}
  /* the paint-palette icon before "Paint" (PAINT_ICON) */
  .pi{display:inline-block;vertical-align:-2px;margin-right:4px}
  .zc-paint span{color:#C2410C}
  /* a small square of the paint colour before its name (paintHtml) */
  .psq{display:inline-block;width:9px;height:9px;border-radius:2px;border:1px solid rgba(0,0,0,.25);margin-right:4px;vertical-align:-1px}
  .pcol{white-space:nowrap;font-style:normal}
  /* Flower lines: names read as names, not as the uppercase field labels above them. */
  .zc-r.f span{text-transform:none;letter-spacing:0;font-size:10.5px;font-weight:600;flex-shrink:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  /* The arrow: a gold shaft with a drawn head at the photo end and a dot at the card end. */
  .za{position:absolute;width:1.5px;background:#1A1A1A}
  .za::after{content:"";position:absolute;left:-4px;border-left:4.75px solid transparent;border-right:4.75px solid transparent}
  .za.down::after{bottom:-1px;border-top:7px solid #1A1A1A}
  .za.up::after{top:-1px;border-bottom:7px solid #1A1A1A}
  .za::before{content:"";position:absolute;left:-2.5px;width:6.5px;height:6.5px;border-radius:50%;background:#1A1A1A}
  .za.down::before{top:-3px}
  .za.up::before{bottom:-3px}
  .zpin{position:absolute;width:22px;height:22px;border-radius:50%;background:#1A1A1A;color:#F4F1EA;font-size:11px;font-weight:700;line-height:22px;text-align:center;box-shadow:0 0 0 2px rgba(255,253,248,.9),0 3px 8px rgba(0,0,0,.35)}
  .zg{display:grid;grid-template-columns:repeat(3,224px);gap:17px;justify-content:center}
  .gs-g{display:grid;grid-template-columns:repeat(2,1fr);gap:16px}
  /* a function's divider page: its session card and genset card side by side under the name */
  .fd-cards{display:flex;justify-content:center;align-items:stretch;gap:22px;margin:34px 30px 0}
  .fd-cards .cv-sessions{width:auto;flex:0 1 330px}
  .fd-cards .cv-sessions .cv-ses{flex:1 1 auto}
  .fd-gs{flex:0 0 250px;display:flex;flex-direction:column;justify-content:center}
  .gs-c{box-sizing:border-box;padding:18px 20px;border:1px solid #DDD4C2;border-radius:14px;background:#FBF8F1}
  .gs-h{display:flex;flex-direction:column;gap:3px;margin-bottom:14px;font-size:14px;font-weight:700;color:#1A1A1A}
  .gs-h i{font-style:normal;font-size:11.5px;font-weight:600;color:#7A7263}
  .gs-u{display:flex;align-items:baseline;gap:8px;margin-bottom:6px}
  .gs-u b{font-size:30px;font-weight:800;color:#1A1A1A;line-height:1.1}
  .gs-u span{font-size:16px;font-weight:600;color:#4A453C}
  .gs-t{margin-top:10px;padding-top:10px;border-top:1px solid #E7DFCF;font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#7A7263}
  .gs-none{font-size:15px;font-weight:700;color:#7A7263}
  /* ── THE TWO CORNER BADGES MUST BE ONE BOX ──
     They sit at the same top on the same card, so any difference in their metrics reads as a
     misalignment. The size badge is outlined and the kit badge was not, which made it 3px taller
     (1.5px of border top and bottom) and dropped its text half a pixel lower. The kit badge now
     carries the same border in its own fill colour — invisible, but the same box.
     Both also declare a line-height: without one the glyph box came from the font's defaults, and
     since html2canvas draws text a few px lower than the browser (see the note above), the word
     sat on the bottom border in the export while looking fine on screen. */
  /* Centred as a flex box rather than by a line box: line-height centring depends on the
     font's own metrics, and html2canvas draws text a few px lower than it lays out, which
     pushed the word off centre in the export while looking right on screen. */
  .zc-kt,.zc-sz{position:absolute;top:13px;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;height:21px;line-height:1;padding:0 9px;border-radius:11px;font-size:9.5px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;border:1.5px solid transparent;box-shadow:0 0 0 2px #FFFDF8;font-family:"Inter",Arial,sans-serif;white-space:nowrap}
  .zc-kt{right:13px;background:#1A1A1A;color:#F4F1EA;border-color:#1A1A1A}
  .zc-sz{left:13px;background:#FFFDF8;color:#1A1A1A;border-color:#1A1A1A}
  /* A kit block reads as a small card with a titled band, the way the zone cards do: the kit's
     own photo, a serial, the name, and a count chip. The parts below use dotted leaders rather
     than a rule per row — a rule under a single-part kit read as an underline on the heading. */
  .kb{border:1.5px solid #1A1A1A;border-radius:14px;background:#FFFDF8;box-shadow:3px 3px 0 #1A1A1A;margin-top:14px;overflow:hidden}
  .kb-h{display:flex;align-items:center;gap:13px;padding:10px 13px;background:#F4F1EA;border-bottom:1.5px solid #1A1A1A;min-height:64px}
  .kb-ph{width:64px;height:64px;border-radius:10px;border:1px solid #D9D2C2;background:#fff center/cover no-repeat;flex-shrink:0}
  .kb-t{flex:1;min-width:0}
  .kb-no{font-family:"Inter",Arial,sans-serif;font-size:9px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#8A7F68;line-height:1.45}
  /* No ellipsis here, and a generous line-height — see the html2canvas note above. This name was
     briefly clipped to one nowrap line at line-height 1.25, which Chrome spilled harmlessly and
     the export cut in half along the band's border. A long kit name takes a second line instead
     and the band grows with it. */
  .kb-nm{font-family:"Playfair Display",Georgia,serif;font-size:14.5px;font-weight:700;color:#1A1A1A;line-height:1.5;margin-top:1px}
  .kb-z{flex-shrink:0;max-width:46%;text-align:right}
  .kb-zk{font-family:"Inter",Arial,sans-serif;font-size:8.5px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#9A8F76;line-height:1.5}
  .kb-zv{font-family:"Inter",Arial,sans-serif;font-size:12px;font-weight:700;color:#1A1A1A;line-height:1.4}
  .kb-zv.none{font-weight:600;color:#A39A89}
  /* The kit count sits beside the zone, split from it by a hairline, so "2" is not read as part of the zone name. */
  .kb-q{padding-right:13px;border-right:1px solid #D9D2C2}
  .kb-w{font-family:"Inter",Arial,sans-serif;font-size:10.5px;color:#8A7F68;padding:8px 13px 0}
  .kb-l{display:grid;grid-template-columns:1fr 1fr;gap:0 26px;list-style:none;margin:0;padding:8px 13px 11px}
  .kb-l.one{grid-template-columns:1fr}
  .kb-l li{display:flex;align-items:baseline;gap:8px;line-height:2;font-size:11.5px;color:#1A1A1A}
  .kb-l li span{flex-shrink:1;min-width:0}
  .kb-tg{font-style:normal;font-size:8.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#9A8F76;margin-left:3px}
  .kb-l li b{flex-shrink:0;font-size:11.5px;font-weight:700;font-variant-numeric:tabular-nums}
  .kb-d{flex:1 1 auto;min-width:12px;border-bottom:1px dotted #C7BFAC;transform:translateY(-3px)}
  .kb-x{width:11px;height:11px;border:1.5px solid #1A1A1A;border-radius:3px;flex-shrink:0;background:#fff;align-self:center}
  /* A kit part's photo — row-height, so a parts list with photos lays out exactly as one without. */
  .kb-p{width:22px;height:22px;border-radius:5px;flex-shrink:0;background:#fff center/cover no-repeat;border:1px solid #E6E1D5;align-self:center}
  /* ── THE PAGE PATTERN ──
     A faint gold dot grid behind each zone page, and gold corner brackets echoing the cover's.
     The dots are an SVG tile rather than a CSS radial-gradient: html2canvas draws gradients once,
     stretched, but repeats an image tile faithfully. Photos and cards sit over it opaque, so it
     only shows in the margins and gaps. */
  .zp{position:relative;padding:14px 0 6px;background-image:url("${dotTileUrl()}");background-size:18px 18px;background-repeat:repeat}
  .zp .pc{position:absolute;width:26px;height:26px;border-color:#B8935A;border-style:solid;border-width:0}
  .zp .pc.tl{top:0;left:0;border-top-width:1.5px;border-left-width:1.5px;border-top-left-radius:9px}
  .zp .pc.tr{top:0;right:0;border-top-width:1.5px;border-right-width:1.5px;border-top-right-radius:9px}
  .zh{position:relative;background:#F4F1EA;border-radius:14px;padding:6px 14px 10px}
  /* Clear space above the ornament: the 38px title's descenders and html2canvas's low text offset
     put the line through the bottom of the letters at a 6px gap. */
  .orn.l{justify-content:flex-start;margin:14px 0 8px}
  .orn.l i{width:46px}

  /* The button is screen furniture. It is hidden from print, and the exporter removes it from
     the DOM outright before rendering, so it can never appear in the file either way. */
  .noprint{position:fixed;top:16px;right:16px;background:#2563EB;color:#fff;border:0;border-radius:9px;padding:10px 18px;font:600 13px/1 inherit;cursor:pointer;box-shadow:0 4px 14px rgba(37,99,235,.35)}
  @media print{
    @page{size:A4;margin:0}
    html,body{background:#fff}
    .noprint{display:none!important}
    .sheet{width:auto;padding:14mm 14mm 10mm}
    section{break-inside:avoid}
    .zp{break-before:page}
    tr{break-inside:avoid}
  }
</style></head><body>
<button class="noprint" onclick="window.print()">${t("Save as PDF")}</button>
<div class="sheet" id="sheet">
<header class="cover" data-block data-cover style="${bgCss(coverPhoto)}" ${bgData(coverPhoto)}>
  <div class="cv-shade"></div>
  <div class="cv-card${siteSupervisors.length ? " has-sup" : ""}">
    <div class="cv-ribbon"></div>
    <div class="cv-corner tl"></div><div class="cv-corner tr"></div><div class="cv-corner bl"></div><div class="cv-corner br"></div>
    ${logos.dark ? `<img class="cv-logo" src="${logos.dark}" alt="Ambria — Design &amp; Decor">` : `<div class="cv-mark">AMBRIA</div>`}
    <div class="cv-kind">${t("Setup book")}</div>
    <div class="cv-title${String(bookTitle || "").length > 11 ? " long" : ""}">${esc(bookTitle)}</div>
    <div class="cv-for">${esc(hn(sel?.clientName) || t("Event"))}</div>
    ${ornament}
    <div class="cv-facts">
      <div><div class="k">${t("Venue")}</div><div class="v">${esc(hn(venue))}</div></div>
      ${/* always who sold the deal (owner ask 2026-11-11) - not the plan's last editor nor whoever downloads the book; those only
           when the order has no salesperson recorded */ ""}
      <div><div class="k">${t("Prepared by")}</div><div class="v">${esc(hn(String(sel?.salesperson || "").trim() || preparedBy || authUser?.name) || "—")}</div></div>
    </div>
    ${sessions.length ? `<div class="cv-sec">${sessions.length === 1 ? t("The event") : t("{n} sessions", { n: sessions.length })}</div>
    <div class="cv-sessions${sessions.length > 4 || (anyPalette && sessions.length > 2) ? " many dense" : (sessions.length > 2 || (anyPalette && sessions.length === 2)) ? " many" : ""}">${sessions.map((s, i) => sesCard(s, i)).join("")}</div>` : ""}
    ${/* the site supervisor(s) fixed at this venue, with their number - bottom right of the event card (owner ask 2026-11-18) */ ""}
    ${siteSupervisors.length ? `<div class="cv-sup"><div class="k">${t("Site supervisor")}</div>${siteSupervisors.slice(0, 3).map((s) => `<div class="v">${esc(hn(s.name))}${s.phone ? `<span>${esc(s.phone)}</span>` : ""}</div>`).join("")}</div>` : ""}
  </div>
  <div class="cv-bottom"><span>${esc(bookTitle)} / ${esc((selDateStr || "").slice(0, 4) || new Date().getFullYear())}</span>${logos.light ? `<img class="cv-logo-l" src="${logos.light}" alt="Ambria — Design &amp; Decor">` : `<span>Ambria · Design &amp; Decor</span>`}</div>
</header>
${/* Money, the priced inventory table, the crew plan and logged spend are left out: this sheet
     goes to the people setting up the event, who need what goes where, not what it costs. The
     zone layout pages below carry every item, with photo, qty and size. */ ""}
${layoutPages}
${trussPlanPages}
${gensetPage}
${fixedVenuePages}
${zoneHtml.replace(/\u0001FNCARDS:(\d+)\u0001/g, (_, fi) => fnCards(Number(fi)))}
${/* No transport in any book (owner ask 2026-11-11): the trucks table (vehicle / driver / phone) and the Transport section below are
     gone; what goes to site stays, as the loading list. */ ""}
${combined ? "" : loadRows.length ? sect(t("Loading list"),
  `<p class="meta">${t("Everything going to site — {items}, {pieces} in total.", { items: t("{n} item|{n} items", { n: blockedItems.length }), pieces: t("{n} piece|{n} pieces", { n: loadUnits }) })}</p>`
    + table([t("Item"), t("Qty")], loadRows, ["80%", "20%"])) : ""}
${platformPull ? sect(t("Platform pieces to pull"), `<p class="meta">${t("Real Platform Config pieces for each floor — one thickness per floor where stock allows.")}</p>` + platformPull) : ""}
${artRows.length ? sect(t("Artificial flowers & greens"), table([t("Item"), t("Bunches"), t("Bunches per kg"), t("Weight")], artRows, ["46%", "16%", "20%", "18%"])
  + (artColourRows.length ? `<p class="meta">${t("Pull these specific bunches")}</p>` + table([t("Colour"), t("Bunches")], artColourRows, ["80%", "20%"]) : "")) : ""}
${!combined && moveRows.length ? sect(t("Dismantle routing"), table([t("Item"), t("Goes to"), t("Qty"), t("Logged by")], moveRows, ["38%", "32%", "12%", "18%"])) : ""}
${!combined && fabRows.length ? sect(t("Fabric required vs available"), table([t("Fabric · colour"), t("Required"), t("Available"), t("Status")], fabRows, ["40%", "20%", "20%", "20%"])) : ""}
${focPages.join("")}
<footer data-block>
  ${logos.dark ? `<img class="ft-logo" src="${logos.dark}" alt="Ambria — Design &amp; Decor">` : `<div class="ft-mark">AMBRIA · DESIGN &amp; DECOR</div>`}
  <div class="ft-meta">${t("Generated {date} · {name}", { date: esc(pdfDateTime(lang, new Date())), name: esc(hn(authUser?.name) || "—") })}</div>
</footer>
</div>
</body></html>`;
    // The Hindi book: Devanagari fonts in every stack, lang="hi", no letter-spacing / uppercase (lib/ims/pdfI18n). English is returned as built.
    return lang === "hi" ? hindiReportHtml(html) : html;
}
