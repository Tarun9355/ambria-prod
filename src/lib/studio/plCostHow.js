// Deal Check → P&L → Project cost breakdown: each cost line's Planned / Actual, and the "how" under it (owner 2026-12-22: "how
// button dedo isme taaki breakdown dikh jaye kese cost aayi kya add hua hai, kuch bhi confusing ni hona chaiye").
// Where each line's figures come from (owner 2026-12-28, P&L note):
//   Inventory rental                              planned = Build                actual = IMS Planning (rental with late changes)
//     = IMS's Inventory blocked figure: the department's truss, Liza / curtains, production and bought items fold into it (owner
//     2026-12-28: "jese ye aara hai na toh total dikhao na yaha pe and planned ke niche bhi total aayega aur iss line mai yahi rahega
//     breakdown"); once Ops Purchase bills are logged for a department they stand in for its bought items in the actual
//   Florals, Transport, Power / genset            planned = IMS Planning         actual = Ambria Ops bills (mandi, Conveyance &
//                                                                                          Cartage, Rental Genset)
//   Manpower                                      planned = Planning's crew, as In-house (own staff, Labour Rates' In-house rate)
//                                                 + Vendor (the rest, the picked vendor's Labour Rates rate)
//                                                 actual = in-house as planned + Casual Labour paid through Ops
//   On-site expenses                              planned = typed in IMS Dept Ops actual = those + the other Ops bills
//   Commission (the whole deal, not by department) planned = the deal's own     actual = Ops commission bills (owner 2026-12-28:
//                                                  commission (Commission pill)    "agar commission ops se nahi aaya abhi tak toh jo
//                                                                                  deal check pe hai vo dikhega and if ops se aara hai
//                                                                                  toh hmari app wala nhi dikhana sirf ops wala")
//   GYV (the whole deal)                           the GYV & Buffer tab's GYV fixed: 5% of that tab's base cost, no 3% buffer
//                                                  (owner 2026-12-28: "gyv hoga bina buffer amount ke bas 5% ke sath"; "han gyv
//                                                  tab wala hi dikhao")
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
];
export const GYV_PCT = 5; // the GYV & Buffer tab's GYV fixed is 5% of its base cost; its 3% buffer is left out of the P&L
// the Ops bill that is each line's actual, and the one department it lands on (where the plan carries it)
const OPS_LINE = { florals: ["mandi", "Floral"], transport: ["conveyance", "Transport"], power: ["genset", "Lighting"] };
// what IMS's Inventory blocked tile counts besides the rental (DepartmentOpsTab income.invInIncome) - folded into the rental line
const INV_HELD = [["truss", "truss steel"], ["fabric", "truss cloth (Liza / curtains)"], ["production", "production"], ["buying", "bought items"]];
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
    // planned is the inventory rental alone; truss steel / cloth, production, bought items, items added on trucks and custom panels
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
    const bought = num(a.buying);
    const paid = num(a.purchaseTotal);
    const actual = paid > 0 ? ims - bought + paid : ims; // Ops Purchase bills stand in for the bought items once logged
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
      paid > 0 ? `bought items actual = Ops Purchase bills ${fmt(paid)}` : "",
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
  if (key === "manpower") {
    // one line, its Planned in two parts (owner 2026-12-30: "inhouse and manpower vendor wala alag alag nahi banega, ek hi rakho ...
    // planned column ke andar 2 sub columns ... inhouse ka ek and bahar wale vendors ka alag"): our own staff (the split shifts'
    // in-house heads at Labour Rates' In-house rate) and the vendor crew (the rest of IMS Planning's crew - picked vendors at their
    // Labour Rates rate, an unsplit shift at the crew's own rate). Actual: in-house as planned (Ops has no bills for our staff) +
    // the Casual Labour paid through Ops; with no Casual Labour bill yet it stays blank and the total uses the planned figure.
    const crew = a ? num(a.crewManpower ?? a.manpower) : num(b.manpower);
    const inHouse = Math.min(crew, num(a?.crewInHouse));
    const vendor = Math.max(0, crew - inHouse);
    const planned = inHouse + vendor;
    // Actual is the vendor side only - the Casual Labour paid through Ops; our own staff are on salary, so Δ = Actual − Vendor
    // (owner 2026-12-30: "actual minus vendor hoga delta wale column mai usme inhouse include nai hoga kyunki vo toh salary basis pe
    // kaam krte hai"). The in-house cost still counts in the line's total, at its planned figure.
    const paid = num(a?.casualLabour);
    const actual = paid > 0 ? paid : null;
    const note = actual == null ? (vendor > 0 ? NO_BILL : inHouse > 0 ? "our own staff only - on salary, no Ops bills" : "") : "Casual Labour paid through Ops";
    return { planned, plannedInHouse: inHouse, plannedVendor: vendor, actual, forTotal: inHouse + (actual ?? vendor), note };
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
      planned += r.planned; forTotal += r.forTotal; inH += num(r.plannedInHouse); ven += num(r.plannedVendor);
      if (r.actual != null && r.actual > 0) logged = true;
    });
    // Manpower: actualVendor is the vendor side alone (Ops Casual Labour, a department with none at its planned vendor crew), what
    // the Actual cell shows, so Actual − Vendor reads as the Δ beside it; the in-house part is added under it (Simran 30 Dec showed
    // Actual ₹1,84,820 = ₹24,000 in-house + ₹1,60,820 vendor against Vendor ₹2,64,710 and Δ −1,03,890)
    const split = key === "manpower" ? { plannedInHouse: inH, plannedVendor: ven, actualVendor: logged ? forTotal - inH : null } : {};
    return { key, icon, label, planned, ...split, actual: logged ? forTotal : null, forTotal, delta: forTotal - planned };
  });
  return rows.filter((r) => r.planned > 0 || r.forTotal > 0);
}

export function plCostHow(key, ctx = {}) {
  const { depts = [], plActual = {}, opsRows = [], artificial = 0, fmt = (n) => String(n) } = ctx;
  const deptRows = depts.map((d) => {
    const r = plDeptLine(key, d, ctx);
    const split = r.plannedInHouse != null ? { plannedInHouse: r.plannedInHouse, plannedVendor: r.plannedVendor } : {};
    // Manpower: Δ against the vendor crew only (in-house are on salary)
    const against = r.plannedInHouse != null ? r.plannedVendor : r.planned;
    return { d, planned: r.planned, ...split, actual: r.actual, forTotal: r.forTotal, delta: r.actual == null ? 0 : r.actual - against, note: r.note };
  }).filter((r) => r.planned > 0 || (r.actual || 0) > 0);
  const splitPlanned = key === "manpower"; // Planned shown as In-house | Vendor
  // the table's Total row, as the P&L line counts it: planned is Build's / the plan's (no add-ons), actual is what each department
  // has with its add-ons, a department with nothing logged counting its planned (owner 2026-12-29: "addon ke sath add hoke pura amt
  // dikhega actuals mai and bina addons ke planned mai")
  const deptTotal = deptRows.length > 1 ? (() => {
    const planned = deptRows.reduce((s, r) => s + r.planned, 0);
    if (splitPlanned) {
      // Manpower: Actual is the vendor side (Ops Casual Labour, a department with none at its planned vendor crew), Δ = Actual − Vendor
      const plannedInHouse = deptRows.reduce((s, r) => s + num(r.plannedInHouse), 0);
      const plannedVendor = deptRows.reduce((s, r) => s + num(r.plannedVendor), 0);
      const actual = deptRows.reduce((s, r) => s + (r.actual ?? num(r.plannedVendor)), 0);
      return { planned, plannedInHouse, plannedVendor, actual, delta: actual - plannedVendor };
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
    const rows = depts.flatMap((d) => plActual[d]?.purchaseRows || []);
    const trucks = depts.flatMap((d) => plActual[d]?.truckExtraRows || []);
    const panels = depts.flatMap((d) => (plActual[d]?.panelRows || []).map((r) => ({ ...r, dept: d })));
    lines = [
      "Each department's figure is IMS's Inventory blocked: the inventory rental plus that department's truss, Liza / curtains, production and bought items. The note under it gives the parts.",
      "Planned: the inventory rental alone, as Build has it - no add-ons.",
      "Actual: the full Inventory blocked figure with the add-ons (truss steel / cloth, production, bought items and the rest in the note).",
      "It is as IMS Planning has it - plus items removed, cut or swapped out in the 48 hours before an event (from 28 Dec 2026), as that stock was already held for the deal. Once Ops Purchase bills are logged for a department they replace its bought items (not added on top).",
      ...(trucks.length ? ["Items ops added on trucks at dispatch are in the actual too, at their rent: they were not in Build, and the client is not billed for them."] : []),
      ...(depts.some((d) => num(plActual[d]?.trussPlanGap)) ? ["A Truss plan changed in IMS (pillars / beams) changes the actual by what IMS's list changed - planned stays Build's."] : []),
      ...(panels.length ? ["Custom ceiling / masking panels picked in Build are in the actual at their rent, as IMS's list has them: Build's cost split leaves them out, so planned does not have them."] : []),
      ...(artificial > 0 ? [`Includes the artificial flowers (${fmt(artificial)}) from our own stock, planned and actual - they are counted here, not under Florals.`] : []),
    ];
    items = [
      ...trucks.map((r) => ({ label: `${r.name} ×${r.qty}`, sub: ["added on trucks", r.dept, r.where].filter(Boolean).join(" · "), amount: num(r.total) })).filter((i) => i.amount > 0),
      ...panels.map((r) => ({ label: `${r.name} ×${r.qty}`, sub: [`custom ${r.kind} panel`, r.dept].join(" · "), amount: num(r.total) })).filter((i) => i.amount > 0),
      ...toItems(rows),
    ];
    itemsTitle = [trucks.length && "Added on trucks", panels.length && "Ceiling / masking panels", rows.length && "Purchase bills from Ops"].filter(Boolean).join(" + ");
    if (trucks.length && !panels.length && !rows.length) itemsTitle = "Added on trucks at dispatch";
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
      "Planned: the crew in IMS Planning → Dept Ops → Manpower plan (shift counts, days), in two parts. In-house: the heads each shift was split to our own staff, at the crew type's In-house rate in IMS Admin → Settings → Labour Rates. Vendor: the rest of the crew - a picked vendor at its Labour Rates rate, a shift nobody split at the crew's own rate.",
      "A rate missing from Labour Rates stays at the Dihari Timings rate.",
      rows.length ? "Actual: the Casual Labour paid through Ambria Ops, department by department - the vendor side only. Our own staff are on salary, so Δ is Actual − Vendor; their planned cost still counts in the line's total." : "No Casual Labour paid through Ambria Ops yet - Actual stays blank and the total uses the planned crew.",
    ];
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
      "Actual: those plus the other Ambria Ops bills (food, police, repairs, miscellaneous...) - mandi, vehicles, genset, Casual Labour and commission have their own lines, and Purchase bills are in Inventory rental (bought items).",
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
  return { lines, depts: deptRows, deptTotal, splitPlanned, items, itemsTitle, itemsTotal, compact };
}
