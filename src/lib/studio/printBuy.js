// Deal Check → P&L → Buying (owner 2026-12-31: "gyv ke niche buying tab banao jisme yahan se data aayega" - "yahan" = IMS Admin →
// Settings → Master Data → Print Materials → 🧾 Printing Sales). Each print job in Build (zoneConfig[zk].prints: material, width ×
// height ft, qty) priced at the Printing Sales ₹/sqft rate - what the print costs us - instead of the Print Materials rate the
// client is billed at. Shown in the P&L Buying line's "how" for reference only, not counted (owner 2026-12-31: the Buying line's Planned
// is the Buying tab, its Actual the Ops Purchase bills).

// The Printing Sales list: the settings row printingSales once IMS has saved it, else Print Materials' own rows and rates - the
// same start IMS's Printing Sales list shows before its first edit.
export const printingSalesList = (stored, printMaterials) => (Array.isArray(stored) ? stored
  : (printMaterials || []).map((m) => ({ id: "PS-" + m.id, name: m.name || "", ratePerSqft: Number(m.ratePerSqft) || 0 })));

const norm = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");

// A print material's Printing Sales row: the row started from it (id "PS-<material id>"), else one with the same name.
export function printingSaleFor(materialId, printMaterials, salesList) {
  const list = salesList || [];
  const byId = list.find((s) => s?.id === "PS-" + materialId);
  if (byId) return byId;
  const m = (printMaterials || []).find((x) => x.id === materialId);
  const name = norm(m?.name);
  return name ? list.find((s) => norm(s?.name) === name) || null : null;
}

// Every print job across the deal's functions, at its Printing Sales rate: [{ fi, fnType, zk, material, size, sqft, qty, rate, total,
// noRate, guestRate, guestTotal }]. Same jobs as Deal Check's own print list (an enabled zone's prints with a size); noRate = no Printing Sales row matches.
export function printBuyJobs(fns, { printMaterials = [], printingSales = null } = {}) {
  const sales = printingSalesList(printingSales, printMaterials);
  const jobs = [];
  (fns || []).forEach((fn, fi) => {
    const zc = fn?.zoneConfig || {};
    const en = fn?.enabledEls || {};
    Object.keys(zc).forEach((zk) => {
      if (!en[zk] || !zc[zk]) return;
      (zc[zk].prints || []).forEach((p) => {
        const w = Number(p?.areaW) || 0, h = Number(p?.areaD) || 0;
        const sqft = w * h;
        if (sqft <= 0) return;
        const qty = Math.max(1, Math.round(Number(p?.qty) || 1));
        const m = (printMaterials || []).find((x) => x.id === p?.material);
        const row = printingSaleFor(p?.material, printMaterials, sales);
        const rate = Number(row?.ratePerSqft) || 0;
        // guestRate / guestTotal: the Print Materials rate the client is billed at (full rate - Deal Check's own print cost takes 25% off a Repeat zone)
        const guestRate = Number(m?.ratePerSqft) || 0;
        jobs.push({ fi: fn?.fnIdx ?? fi, fnType: fn?.fnType || "", zk, material: row?.name || m?.name || "Print material", size: `${w}×${h} ft`, sqft, qty, rate, total: Math.round(sqft * qty * rate), noRate: !row, guestRate, guestTotal: Math.round(sqft * qty * guestRate) });
      });
    });
  });
  return jobs;
}
