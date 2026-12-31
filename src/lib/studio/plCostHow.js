// Deal Check → P&L → Project cost breakdown: each cost line's Planned / Actual, and the "how" under it (owner 2026-12-22: "how
// button dedo isme taaki breakdown dikh jaye kese cost aayi kya add hua hai, kuch bhi confusing ni hona chaiye").
// Where each line's figures come from (owner 2026-12-28, P&L note):
//   Inventory rental                              planned = Build                actual = IMS Planning (rental with late changes)
//     = IMS's Inventory blocked figure: the department's truss, Liza / curtains and production fold into it (owner 2026-12-28:
//     "jese ye aara hai na toh total dikhao na yaha pe and planned ke niche bhi total aayega aur iss line mai yahi rahega
//     breakdown"); bought items are on the Buying line (2026-12-31)
//   Florals, Transport, Power / genset            planned = IMS Planning         actual = Ambria Ops bills (mandi, Conveyance &
//                                                                                          Cartage, Rental Genset)
//   Manpower                                      planned = Build (the Manpower pill)
//                                                 actual = IMS Planning's crew, as In-house (the heads split to our own staff,
//                                                 Labour Rates' In-house rate) + Vendor (the rest: the picked vendor's Labour
//                                                 Rates rate) + Vendor: the Casual Labour paid through Ops, ₹0 until Ops has
//                                                 a bill - owner 2026-12-30
//   On-site expenses                              planned = typed in IMS Dept Ops actual = those + the other Ops bills
//   Commission (the whole deal, not by department) planned = the deal's own     actual = Ops commission bills (owner 2026-12-28:
//                                                  commission (Commission pill)    "agar commission ops se nahi aaya abhi tak toh jo
//                                                                                  deal check pe hai vo dikhega and if ops se aara hai
//                                                                                  toh hmari app wala nhi dikhana sirf ops wala")
//   GYV (the whole deal)                           the GYV & Buffer tab's GYV fixed: 5% of that tab's base cost, no 3% buffer
//                                                  (owner 2026-12-28: "gyv hoga bina buffer amount ke bas 5% ke sath"; "han gyv
//                                                  tab wala hi dikhao")
//   Buying                                         planned = the Buying tab      actual = Ops Purchase bills (owner 2026-12-31:
//                                                  (bought items + print jobs)     "do column aayenge actual and planned and actual
//                                                                                  mai aayega ops wala data")
// A line whose Ops bill is not logged yet reads "—" and the total uses its planned figure, so a missing bill never looks like a
// saving ("Actual blank, total uses planned").
// Pure: plCostLines(ctx) gives the breakdown's rows; plCostHow(key, ctx) the "how" for one of them, split by department with the
// SAME rule (plDeptLine), plus the Ops bills behind it.
import { isMandiExpense, isConveyanceExpense, isGensetExpense, isPurchaseExpense, isCommissionExpense } from "../ims/opsExpenses";
import { receiptFilesOf } from "../ims/receipts"; // each Ops bill's receipt photo / voice note (Ops note 2026-12-28)

export const PL_LINES = [
  ["rental", "📦", "Inventory rental"],
  ["florals", "🌸", "Florals (mandi)"], ["transport", "🚚", "Transport"], ["power", "⚡", "Power / genset"],
  ["manpower", "👷", "Manpower"], ["expenses", "🧾", "On-site expenses"],
  ["commission", "🤝", "Commission"],
  ["gyv", "🏢", "GYV"],
  ["buying", "🛒", "Buying"],
];
// Buying, under GYV (owner 2026-12-31: "gyv ke niche buying tab banao"; "do column aayenge actual and planned and actual mai aayega ops
// wala data and planned mai aayega [the Buying pill]"): a department's Planned = its bought items as the Buying tab has them (bought
// items + print jobs at the Print Materials rate), its Actual = the Ops Purchase bills logged for it, "—" until one is (the total uses
// the planned). Bought items left Inventory rental for it. ctx.print = { jobs: printBuyJobs(...) } - the print jobs at IMS's Printing
// Sales rate, shown in the line's "how" for reference only, not counted.
export const GYV_PCT = 5; // the GYV & Buffer tab's GYV fixed is 5% of its base cost; its 3% buffer is left out of the P&L
// the Ops bill that is each line's actual, and the one department it lands on (where the plan carries it)
const OPS_LINE = { florals: ["mandi", "Floral"], transport: ["conveyance", "Transport"], power: ["genset", "Lighting"] };
// what IMS's Inventory blocked tile counts besides the rental (DepartmentOpsTab income.invInIncome) - folded into the rental line
const INV_HELD = [["truss", "truss steel"], ["fabric", "truss cloth (Liza / curtains)"], ["production", "production"]]; // bought items: the Buying line
const NO_BILL = "no Ops bill yet - planned used in the total";

const num = (v) => Number(v) || 0;
const fmtDay = (v) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ""));
  if (!m) return "";
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

// What the bill was for: Ops' description unless it only repeats the category ("mandi", "auto"), else the category.
export const opsItemLabel = (e) => {
  const desc = String(e?.description || e?.label || "").trim().replace(/\s+/g, " ");
  const cat = String(e?.category || "").trim();
  if (desc && !/^(auto|mandi)$/i.test(desc) && !cat.toLowerCase().includes(desc.toLowerCase())) return cat ? `${desc} (${cat})` : desc;
  return cat || desc || "Expense";
};
const opsItemSub = (e, homeDept) => [
  e?.loggedDept && e.loggedDept !== homeDept ? `logged by ${e.loggedDept}` : (e?.department || ""),
  fmtDay(e?.date),
  e?.loggedBy || "",
].filter(Boolean).join(" · ");
// bill: an Ambria Ops bill (the panel shows its photo, or "No bill" when Ops has none); receipts: that bill's files - on every row
// of a bill split across departments, so no row looks as if its bill were missing
const opsBillFields = (e) => { const r = receiptFilesOf(e); return { bill: true, ...(r.length ? { receipts: r } : {}) }; };
const toItems = (rows, homeDept) => rows.map((e) => ({ label: opsItemLabel(e), sub: opsItemSub(e, homeDept ?? e?.department), amount: num(e?.amount), ...opsBillFields(e) }))
  .filter((i) => i.amount > 0);

// One line, one department: { planned, actual (null = no Ops bill yet), forTotal (what the total counts), note }.
// plDept = Build's split (artificial flowers already under rental); plActual = deptActual as IMS Planning has it;
// ops = the deal's Ops bill totals { mandi, conveyance, genset }.
export function plDeptLine(key, d, { plDept = {}, plActual = {}, ops = {}, fmt = (n) => String(n) } = {}) {
  const b = plDept[d] || {};
  const a = plActual[d];
  if (key === "rental") {
    const parts = (src) => INV_HELD.map(([h, label]) => [h, num(src?.[h]), label]);
    // planned is the inventory rental alone; truss steel / cloth, production, items added on trucks and custom panels
    // are add-ons, in the actual only (owner 2026-12-29: "62k add on mila ke toh ye ho gya actual aur jo bina add ke amount hai 57k
    // wala vo planned mai jayega"; truss parts too: "Planned = rental only")
    const planned = num(b.rental);
    if (!a) { const full = planned + parts(b).reduce((t, [, v]) => t + v, 0); return { planned, actual: full, forTotal: full, note: "" }; }
    const held = parts(a);
    const onTrucks = num(a.truckExtras); // items IMS ops added on trucks at dispatch - not in Build, so actual only
    // what IMS's list holds beyond the synced income (lib/ims/imsListGap): a Truss plan edit made in IMS, and Custom ceiling /
    // masking panels no income head carries
    const trussPlanGap = num(a.trussPlanGap);
    const panels = num(a.panels);
    const listGap = trussPlanGap + panels;
    const ims = num(a.rental) + held.reduce((t, [, v]) => t + v, 0) + onTrucks + listGap; // IMS's Inventory blocked tile
    const actual = ims;
    const late = num(a.lateChargesTotal);
    const shown = held.filter(([, v]) => v > 0);
    const terms = [
      ...shown.map(([, v, label]) => [v, label]),
      ...(onTrucks > 0 ? [[onTrucks, "added on trucks"]] : []),
      ...(trussPlanGap ? [[trussPlanGap, "Truss plan changed in IMS"]] : []),
      ...(panels ? [[panels, "custom ceiling / masking panels"]] : []),
    ];
    const signed = terms.map(([v, label]) => `${v < 0 ? "−" : "+"} ${fmt(Math.abs(v))} ${label}`).join(" ");
    const note = [
      terms.length ? `IMS Inventory blocked ${fmt(ims)}: ${fmt(num(a.rental) - late)} rental ${signed}` : "",
      late > 0 ? `+ ${fmt(late)} changed in the last 48 hours` : "",
    ].filter(Boolean).join(" · ") || (Math.round(actual) === Math.round(planned) && planned > 0 ? "IMS has the same as Build" : "");
    return { planned, actual, forTotal: actual, note };
  }
  if (OPS_LINE[key]) {
    const [opsKey, home] = OPS_LINE[key];
    const planned = num(b[key]);
    const bill = d === home ? num(ops[opsKey]) : 0;
    const actual = bill > 0 ? bill : null;
    return { planned, actual, forTotal: actual ?? planned, note: actual == null ? (planned > 0 ? NO_BILL : "") : "Ops bills" };
  }
  if (key === "buying") {
    // Planned = the department's bought items (Buying tab), Actual = its Ops Purchase bills - they replace the plan, not added on top
    const planned = num(b.buying);
    const bill = num(a?.purchaseTotal);
    const actual = bill > 0 ? bill : null;
    return { planned, actual, forTotal: actual ?? planned, note: actual == null ? (planned > 0 ? NO_BILL : "") : "Ops Purchase bills" };
  }
  if (key === "manpower") {
    // Planned = Build's manpower, the Manpower pill's figure; Actual = IMS Planning's crew in two parts (owner 2026-12-30: "PLANNED
    // wale column mai ye [the pill] aayega bas jo 2 columns hai vo actuals mai aaynge ... inhouse wale mai jo humne split maare hai
    // planning mai vo and vendor wale mai aayega jo bina split ke hai"): In-house = the heads split to our own staff, at Labour
    // Rates' In-house rate; Vendor = the rest of the crew (a picked vendor at its Labour Rates rate, an unsplit shift at the crew's
    // own rate). Vendor is the Casual Labour paid through Ops - the real pay (owner 2026-12-30: "jab ops se data aa jayega toh wahan
    // show hoga kyunki wahi real hai") - and ₹0 until Ops has a bill ("agar ops se nahi aaya bill toh zero hona chaiye vendor column
    // mai"); our own staff are on salary, so In-house stays Planning's. Δ = Actual − Planned.
    const planned = num(b.manpower);
    if (!a) return { planned, actual: null, forTotal: planned, note: planned > 0 ? "not in IMS Planning yet - planned used in the total" : "" };
    const crew = num(a.crewManpower ?? a.manpower);
    const inHouse = Math.min(crew, num(a.crewInHouse));
    const planVendor = Math.max(0, crew - inHouse);
    const paid = num(a.casualLabour);
    const vendor = paid;
    const actual = inHouse + vendor;
    const note = paid > 0 ? `Vendor paid via Ops · Planning ${planVendor > 0 ? fmt(planVendor) : "had none"}`
      : planVendor > 0 ? `No Ops bill yet · Planning ${fmt(planVendor)}`
      : crew === 0 && planned > 0 ? "no crew in IMS Planning" : "";
    return { planned, actual, actualInHouse: inHouse, actualVendor: vendor, vendorFromOps: paid > 0, forTotal: actual, note };
  }
  if (key === "expenses") {
    const typed = num(a?.typedExpenseTotal);
    const opsBills = Math.max(0, num(a?.expenseTotal) - typed - num(a?.purchaseTotal));
    const actual = typed + opsBills;
    return { planned: typed, actual, forTotal: actual, note: [typed > 0 ? `${fmt(typed)} typed in IMS` : "", opsBills > 0 ? `${fmt(opsBills)} Ops bills` : ""].filter(Boolean).join(" + ") };
  }
  return { planned: 0, actual: 0, forTotal: 0, note: "" };
}

// The breakdown's rows: [{ key, icon, label, planned, actual (null = nothing logged on any department), forTotal, delta }].
// delta = forTotal - planned, so a department with no bill yet adds nothing to it.
export function plCostLines(ctx = {}) {
  const depts = ctx.depts || [];
  const rows = PL_LINES.map(([key, icon, label]) => {
    if (key === "gyv") {
      // one figure: the GYV & Buffer tab's GYV fixed (ctx.gyv = { amount, base })
      const v = Math.round(num(ctx.gyv?.amount));
      return { key, icon, label, planned: v, actual: v, forTotal: v, delta: 0 };
    }
    if (key === "commission") {
      // the whole deal's: the deal's own commission until Ops logs a commission bill, then Ops' figure only (not added on top)
      const planned = num(ctx.commission?.planned);
      const bill = num(ctx.commission?.ops);
      const forTotal = bill > 0 ? bill : planned;
      return { key, icon, label, planned, actual: bill > 0 ? bill : null, forTotal, delta: forTotal - planned };
    }
    let planned = 0, forTotal = 0, logged = false, inH = 0, ven = 0;
    depts.forEach((d) => {
      const r = plDeptLine(key, d, ctx);
      planned += r.planned; forTotal += r.forTotal; inH += num(r.actualInHouse); ven += num(r.actualVendor);
      if (r.actual != null && r.actual > 0) logged = true;
    });
    // Manpower: the Actual cell's two parts - In-house (IMS Planning) and Vendor (Ops Casual Labour, else Planning's crew) - owner 2026-12-30
    const split = key === "manpower" ? { actualInHouse: inH, actualVendor: ven } : {};
    return { key, icon, label, planned, ...split, actual: logged ? forTotal : null, forTotal, delta: forTotal - planned };
  });
  return rows.filter((r) => r.planned > 0 || r.forTotal > 0);
}

// One department's Inventory rental "how" (owner 2026-12-31: "isme how button dedo jisme breakdown dikhega kahan se kya aara"): the
// items behind its Planned and Actual, in groups that add up to the figures in the row. Planned is the "Inventory rental" group; Actual
// is every group - the add-ons are actual only. Items come from the department's list Build sent IMS (deptInv - IMS's Inventory blocked
// list): a list's items can differ from its head's figure by a kit's parts filed under their own departments, a repeat discount or
// rounding, so each group's list is squared to the figure with an "adjustment" row - the group totals are the figures the row adds up.
// Returns [{ key, title, actualOnly, total, items: [{ label, sub, amount, adjust? }] }], or [] when there is nothing to show.
const BREAK_HEADS = [
  ["rental", "Inventory rental"], ["truss", "Truss steel"], ["fabric", "Truss cloth (Liza / curtains)"],
  ["production", "Production"],
]; // bought items are on the Buying line, not here (2026-12-31)
const isPanelRow = (it) => it?.customCeilingZone != null || it?.customMaskingZone != null;
export function invHeadOf(it, d) {
  if (it?.prodOrBuy === "buying") return "buying";
  if (it?.prodOrBuy === "production") return "production";
  if (String(it?.sub || "").trim().toLowerCase() === "truss structure") return "truss";
  // the truss cloth lines Deal Check writes for Fabric ("Liza (Old)", "Wall masking (New)") carry no stock id and a "kg · zone" sub
  if (d === "Fabric" && !it?.imsId && (/^liza\b/i.test(String(it?.name || "")) || String(it?.sub || "").includes("·"))) return "fabric";
  return "rental";
}
const qtyStr = (q) => { const n = Math.round((Number(q) || 0) * 100) / 100; return n ? `×${n.toLocaleString("en-IN")}` : ""; };
export function rentalDeptBreakdown(d, { plDept = {}, plActual = {}, deptInv = {}, artificial = 0, fmt = (n) => String(n) } = {}) {
  const b = plDept[d] || {};
  const a = plActual[d];
  const src = a || b; // the add-ons as IMS Planning has them, or Build's while the deal is not in IMS yet
  const listed = { rental: [], truss: [], fabric: [], production: [], buying: [] };
  (deptInv?.[d] || []).forEach((it) => {
    const amount = Math.round(num(it?.total));
    if (!amount || isPanelRow(it)) return; // FOC / ₹0 lines; custom panels are their own group below (Build's split leaves them out)
    const unitCls = it.qtyUnit ? ` ${it.qtyUnit}` : "";
    const q = qtyStr(it.rentalQty ?? it.qty);
    listed[invHeadOf(it, d)].push({
      label: `${it.name || "Item"}${q ? ` ${q}${unitCls}` : ""}`,
      sub: [it.fromKit ? `part of ${it.fromKit}` : "", it.sub && it.sub.toLowerCase() !== "truss structure" ? it.sub : "", num(it.unit) > 0 ? `${fmt(num(it.unit))} each` : ""].filter(Boolean).join(" · "),
      amount,
    });
  });
  if (d === "Floral" && num(artificial) > 0) listed.rental.push({ label: "Artificial flowers / greens", sub: "our own stock", amount: Math.round(num(artificial)) });
  const late = num(a?.lateChargesTotal);
  const groups = [];
  BREAK_HEADS.forEach(([h, title]) => {
    // the rental is Build's (planned); IMS's actual rental adds the 48-hour changes, listed as their own group
    let total = h === "rental" ? num(b.rental) : num(src[h]);
    let items = listed[h].sort((x, y) => y.amount - x.amount);
    if (!(Math.round(total) || items.length)) return;
    const gap = Math.round(total) - items.reduce((s, i) => s + i.amount, 0);
    if (gap) items = [...items, { label: gap < 0 ? "Less: kit parts under their own departments, repeat / venue discounts, rounding" : "Kit share, repeat / venue pricing, rounding", amount: gap, adjust: true }];
    groups.push({ key: h, title, actualOnly: h !== "rental", total: Math.round(total), items });
  });
  const extra = (key, title, rows) => { const items = rows.filter((i) => i.amount); if (items.length) groups.push({ key, title, actualOnly: true, total: items.reduce((s, i) => s + i.amount, 0), items }); };
  extra("trucks", "Added on trucks at dispatch", (a?.truckExtraRows || []).map((r) => ({ label: `${r.name} ${qtyStr(r.qty)}`.trim(), sub: [r.where, r.dept === d ? "" : r.dept].filter(Boolean).join(" · "), amount: Math.round(num(r.total)) })));
  extra("panels", "Custom ceiling / masking panels", (a?.panelRows || []).map((r) => ({ label: `${r.name} ${qtyStr(r.qty)}`.trim(), sub: `custom ${r.kind || "ceiling"} panel`, amount: Math.round(num(r.total)) })));
  if (Math.round(num(a?.trussPlanGap))) extra("trussplan", "Truss plan changed in IMS", [{ label: "IMS's Truss plan (pillars / beams) vs Build", sub: "what IMS's list changed by", amount: Math.round(num(a.trussPlanGap)) }]);
  if (late > 0) extra("late", "Changed in the 48 hours before the event", (a?.lateCharges || []).map((r) => ({ label: `${r.name || "Item"} ${qtyStr(r.qty)}`.trim(), sub: [r.kind === "removed" ? "removed" : r.kind === "swapped" ? `swapped${r.swappedFor ? ` for ${r.swappedFor}` : ""}` : r.kind === "cut" ? "qty cut" : "", r.fn || "", "stock was already held"].filter(Boolean).join(" · "), amount: Math.round(num(r.total)) })));
  return groups;
}

// One department's Buying "how" (owner 2026-12-31: "how button add kro"): its bought items and print jobs (the Planned - the Buying
// tab's figures), and the Ops Purchase bills logged for it (the Actual - they replace the plan). Each print job shows the Print Materials
// rate it is planned at and, for reference, what it comes to at the Printing Sales rate. Planned groups are squared to the department's
// Planned with an adjustment row (a Repeat zone's 25% off, rounding). Same shape as rentalDeptBreakdown's groups.
const isPrintRow = (it) => it?.prodOrBuy === "buying" && it?.sub === "print";
export function buyingDeptBreakdown(d, { plDept = {}, plActual = {}, deptInv = {}, print = null, fmt = (n) => String(n) } = {}) {
  const planned = Math.round(num(plDept[d]?.buying));
  const a = plActual[d];
  const rows = (deptInv?.[d] || []).filter((it) => it?.prodOrBuy === "buying" && Math.round(num(it?.total)));
  const groups = [];
  const square = (items, total, label) => {
    const gap = Math.round(total) - items.reduce((s, i) => s + i.amount, 0);
    return gap ? [...items, { label, amount: gap, adjust: true }] : items;
  };
  const bought = rows.filter((it) => !isPrintRow(it)).map((it) => {
    const q = qtyStr(it.qty);
    return { label: `${it.name || "Item"}${q ? ` ${q}` : ""}`, sub: [it.sub || "", num(it.unit) > 0 ? `${fmt(num(it.unit))} each` : ""].filter(Boolean).join(" · "), amount: Math.round(num(it.total)) };
  }).sort((x, y) => y.amount - x.amount);
  const boughtTotal = bought.reduce((s, i) => s + i.amount, 0);
  const hasPrints = rows.some(isPrintRow);
  if (bought.length) groups.push({ key: "bought", title: "Bought items", tag: "planned", total: hasPrints ? boughtTotal : planned, items: hasPrints ? bought : square(bought, planned, "Rounding") });
  if (hasPrints) {
    const total = planned - boughtTotal;
    const jobs = (print?.jobs || []).map((j) => ({
      label: `${j.material} · ${j.size}${j.qty > 1 ? ` ×${j.qty}` : ""}`,
      sub: [j.fnType, j.zk, `${Math.round(j.sqft * j.qty * 100) / 100} sqft × ${fmt(j.guestRate)}/sqft`, j.noRate ? "no Printing Sales rate" : `Printing Sales ${fmt(j.total)}`].filter(Boolean).join(" · "),
      amount: num(j.guestTotal),
    }));
    groups.push({ key: "prints", title: "Print jobs (Print Materials rate)", tag: "planned", total, items: square(jobs, total, "Less: Repeat / Fixed Venue discount, rounding") });
  }
  if (!groups.length && planned) groups.push({ key: "bought", title: "Bought items", tag: "planned", total: planned, items: [] });
  const bills = toItems(a?.purchaseRows || [], d);
  if (bills.length) groups.push({ key: "bills", title: "Ops Purchase bills", tag: "actual", note: "They replace the plan above - not added on top", total: bills.reduce((s, i) => s + i.amount, 0), items: bills });
  return groups;
}

// One department's items added on trucks at dispatch, for its "added on trucks" button beside its "how" on the Inventory rental line
// (owner 2026-12-31: "added on truck button on inventory, break down dikhane ki tarah", "how ke side mai add on truck krke dena tha"):
// [{ label, sub, amount }], [] when it has none (then no button). Their rent is in the department's Actual; the client is not billed for them.
export function truckItemsOf(d, { plActual = {}, fmt = (n) => String(n) } = {}) {
  return (plActual[d]?.truckExtraRows || []).map((r) => ({
    label: `${r.name || "Item"} ${qtyStr(r.qty)}`.trim(),
    sub: [num(r.rate) > 0 ? `${fmt(num(r.rate))} each` : "", r.where, r.status && r.status !== "loading" ? r.status : ""].filter(Boolean).join(" · "),
    amount: Math.round(num(r.total)),
  })).filter((i) => i.amount > 0);
}

export function plCostHow(key, ctx = {}) {
  const { depts = [], plActual = {}, opsRows = [], artificial = 0, fmt = (n) => String(n) } = ctx;
  const deptRows = depts.map((d) => {
    const r = plDeptLine(key, d, ctx);
    const split = r.actualInHouse != null ? { actualInHouse: r.actualInHouse, actualVendor: r.actualVendor, vendorFromOps: r.vendorFromOps } : {};
    // Inventory rental: the items behind the department's figures, opened from its own "how" (owner 2026-12-31)
    const breakdown = key === "rental" ? rentalDeptBreakdown(d, ctx) : key === "buying" ? buyingDeptBreakdown(d, ctx) : null;
    // the button only on a department that has items added on trucks (owner 2026-12-31: "ye tabhi aayega jab add on honge baaki time mat dikaho")
    const truckItems = key === "rental" ? truckItemsOf(d, ctx) : [];
    const trucks = truckItems.length ? { trucks: truckItems } : {};
    return { d, planned: r.planned, ...split, actual: r.actual, forTotal: r.forTotal, delta: r.actual == null ? 0 : r.actual - r.planned, note: r.note, ...(breakdown?.length ? { breakdown } : {}), ...trucks };
  }).filter((r) => r.planned > 0 || (r.actual || 0) > 0);
  const splitActual = key === "manpower"; // Actual shown as In-house | Vendor
  // the table's Total row, as the P&L line counts it: planned is Build's / the plan's (no add-ons), actual is what each department
  // has with its add-ons, a department with nothing logged counting its planned (owner 2026-12-29: "addon ke sath add hoke pura amt
  // dikhega actuals mai and bina addons ke planned mai")
  const deptTotal = deptRows.length > 1 ? (() => {
    const planned = deptRows.reduce((s, r) => s + r.planned, 0);
    if (splitActual) {
      // Manpower: Actual = IMS Planning's In-house + Vendor, Δ = Actual − Planned (Build)
      const actualInHouse = deptRows.reduce((s, r) => s + num(r.actualInHouse), 0);
      const actualVendor = deptRows.reduce((s, r) => s + num(r.actualVendor), 0);
      const actual = deptRows.reduce((s, r) => s + num(r.forTotal), 0);
      return { planned, actualInHouse, actualVendor, actual, delta: actual - planned };
    }
    const actual = deptRows.reduce((s, r) => s + num(r.forTotal), 0);
    return { planned, actual, delta: actual - planned };
  })() : null;

  let lines = [];
  let items = [];
  let itemsTitle = "";
  let compact = false; // one plain row per item (label · department, amount) - the On-site expenses list
  const billLines = (what, rows, label) => rows.length
    ? [`Actual: the ${what} bills logged in Ambria Ops (${rows.length} bill${rows.length === 1 ? "" : "s"}). They replace the plan; it is not added on top.`]
    : [`No ${label} bill in Ambria Ops yet - Actual stays blank and the total uses the planned figure.`];

  if (key === "rental") {
    const trucks = depts.flatMap((d) => plActual[d]?.truckExtraRows || []);
    const panels = depts.flatMap((d) => (plActual[d]?.panelRows || []).map((r) => ({ ...r, dept: d })));
    // short and plain (owner 2026-12-31: "isko aur easy and to the point likho")
    lines = [
      "Planned = rental from Build, no add-ons",
      "Actual = IMS Inventory blocked: rental + truss, cloth and production. Click \"how\" on a department to see its items",
      "Items removed, cut or swapped in the last 48 hours before the event still count - the stock was already held",
      "Bought items and print jobs are on the Buying line, not here",
      ...(trucks.length ? ["Items added on trucks at dispatch count in Actual only - the client is not billed for them. See \"added on trucks\" beside a department"] : []),
      ...(depts.some((d) => num(plActual[d]?.trussPlanGap)) ? ["Truss plan changed in IMS: counted in Actual only"] : []),
      ...(panels.length ? ["Custom ceiling / masking panels: counted in Actual only"] : []),
      ...(artificial > 0 ? [`Artificial flowers (${fmt(artificial)}) from our stock are counted here, not under Florals`] : []),
    ];
    // items added on trucks have their own "added on trucks" button beside each department (truckItemsOf, owner 2026-12-31) - not listed here too
    items = panels.map((r) => ({ label: `${r.name} ×${r.qty}`, sub: [`custom ${r.kind} panel`, r.dept].join(" · "), amount: num(r.total) })).filter((i) => i.amount > 0);
    itemsTitle = panels.length ? "Ceiling / masking panels" : "";
  } else if (key === "buying") {
    const rows = depts.flatMap((d) => plActual[d]?.purchaseRows || []);
    const jobs = ctx.print?.jobs || [];
    const sale = jobs.reduce((s, j) => s + num(j.total), 0);
    const noRate = jobs.filter((j) => j.noRate).length;
    lines = [
      "Planned = the Buying tab (bought items + prints)",
      rows.length ? `Actual = Ops Purchase bills (${rows.length})`
        : "No Ops bill yet - the total uses Planned",
      // the Printing Sales rate, for reference (owner 2026-12-31: "Planned = Buying tab" - Printing Sales shown in the how only)
      ...(jobs.length ? [`Same prints at Printing Sales rates: ${fmt(Math.round(sale))} (not counted)${noRate ? ` - ${noRate} with no rate` : ""}`] : []),
    ];
    items = toItems(rows); itemsTitle = "Purchase bills from Ops";
  } else if (key === "florals") {
    const rows = opsRows.filter(isMandiExpense);
    lines = ["Planned: the real flowers the deal carries in IMS Planning.", ...billLines("mandi", rows, "mandi"),
      ...(artificial > 0 ? [`Artificial flowers (${fmt(artificial)}) come from our own stock: they are under Inventory rental, not here.`] : [])];
    items = toItems(rows, "Floral"); itemsTitle = "Mandi bills from Ops";
  } else if (key === "transport") {
    const rows = opsRows.filter(isConveyanceExpense);
    lines = ["Planned: the trucks in IMS Planning (the trips sent, once they have left).", ...billLines("vehicle (Conveyance & Cartage, Rental Transport)", rows, "vehicle"),
      "Police expenses are not in this line - they are under On-site expenses."];
    items = toItems(rows, "Transport"); itemsTitle = "Vehicle bills from Ops";
  } else if (key === "power") {
    const rows = opsRows.filter(isGensetExpense);
    lines = ["Planned: the genset in IMS Planning.", ...billLines("Rental Genset", rows, "genset")];
    items = toItems(rows, "Lighting"); itemsTitle = "Genset bills from Ops";
  } else if (key === "manpower") {
    const rows = depts.flatMap((d) => (plActual[d]?.casualRows || []).map((e) => ({ ...e, department: e?.department || d })));
    lines = [
      "Planned: the manpower in Build, as the Manpower pill has it.",
      "Actual, in two parts. In-house: the heads each shift was split to our own staff in IMS Planning → Dept Ops → Manpower plan, at the crew type's In-house rate in IMS Admin → Settings → Labour Rates (they are on salary - Ops has no bills for them).",
      "Vendor: the Casual Labour paid through Ambria Ops for that department - the real pay. A department with no Ops bill yet reads ₹0; its note gives IMS Planning's vendor crew for reference.",
      "Δ = Actual − Planned.",
    ].filter(Boolean);
    items = toItems(rows); itemsTitle = "Casual Labour paid through Ops";
  } else if (key === "gyv") {
    lines = [`The GYV & Buffer tab's GYV fixed: ${GYV_PCT}% of that tab's base cost (${fmt(num(ctx.gyv?.base))}). The 3% buffer is not added here.`];
  } else if (key === "commission") {
    // where the one figure comes from (owner 2026-12-28: "how mai dikha de ops se aara hai ya deal check se commission")
    const rows = opsRows.filter(isCommissionExpense);
    const own = num(ctx.commission?.planned);
    lines = rows.length
      ? [`From Ambria Ops: the commission ${rows.length === 1 ? "bill" : `bills (${rows.length})`} logged there. Deal Check's own commission${own > 0 ? ` (${fmt(own)})` : ""} is not used.`]
      : [`From Deal Check: the deal's commission as the Commission tab has it (each venue's % from IMS, or the amount set there). No commission bill in Ambria Ops yet - once one is logged, it is used instead.`];
    items = toItems(rows); itemsTitle = "Commission bills from Ops";
  } else if (key === "expenses") {
    lines = [
      "Planned: the expenses typed in IMS Dept Ops.",
      "Actual: those plus the other Ambria Ops bills (food, police, repairs, miscellaneous...) - mandi, vehicles, genset, Casual Labour, commission and Purchase bills (Buying) have their own lines.",
    ];
    const all = depts.flatMap((d) => {
      const a = plActual[d];
      const purchases = new Set(a?.purchaseRows || []);
      return (a?.expenses || []).filter((e) => !purchases.has(e) && !isPurchaseExpense(e) && !isCommissionExpense(e)).map((e) => ({ ...e, department: e?.department || d }));
    });
    // one plain row per bill, as the old "On-site expenses logged" list had it (owner 2026-12-28: "jese ye ss mai dikhara hai na
    // cleaned ui ekdum samjh aara hai, aese dikha do"), grouped by the department that logged it ("dept wise dikha do logged under
    // furniture likhne ki need nai hogi fir") - a food bill Furniture logged sits under Furniture though the P&L counts it on Others
    const order = (g) => { const i = depts.indexOf(g); return i < 0 ? depts.length : i; };
    // Ops' own note beside it (owner 2026-12-28: "isme note bhi toh tha na vo bhi likho sabke aage jo bhi ops se aaya hai"), unless it
    // only repeats the category ("auto", "mandi", "Food")
    const noteOf = (e, label) => {
      const n = String(e.description || "").trim().replace(/\s+/g, " ");
      return !n || n === label || /^(auto|mandi)$/i.test(n) || String(e.category || "").toLowerCase().includes(n.toLowerCase()) ? "" : n;
    };
    // an Ops bill carries its photo; a row typed in IMS Dept Ops is not a bill (no photo box)
    const isOpsBill = (e) => e?.allocationId != null || e?.expenseId != null;
    items = all.map((e) => { const label = e.label || e.category || e.description || "Expense"; return { label, note: noteOf(e, label), group: e.loggedDept || e.department || "Others", amount: num(e.amount), ...(isOpsBill(e) ? opsBillFields(e) : {}) }; })
      .filter((i) => i.amount > 0)
      .map((it, i) => ({ it, i })).sort((a, b) => (order(a.it.group) - order(b.it.group)) || (a.i - b.i)).map(({ it }) => it);
    itemsTitle = "On-site expenses logged"; compact = true;
  }

  const itemsTotal = items.reduce((s, i) => s + i.amount, 0);
  // the department "how" modal's title and footer, per line
  const modal = key === "buying"
    ? { title: "Buying", planned: "bought items + print jobs", actual: "Ops Purchase bills" }
    : { title: "Inventory rental", planned: "Inventory rental", actual: "all the groups above" };
  return { lines, depts: deptRows, deptTotal, splitActual, items, itemsTitle, itemsTotal, compact, modal };
}
