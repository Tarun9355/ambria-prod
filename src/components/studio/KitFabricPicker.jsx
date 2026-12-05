import { useState } from "react";
import { thumbUrl } from "../../lib/studio/thumb.js";
import { kitFabricPartsOfElement, kitFabricColourOf, kitFabricKindMeta, KIT_FABRIC_KIND, KIT_FABRIC_UNIT } from "../../lib/studio/kitFabric.js";

// The cloth a kit takes from Fabric Stock (lib/studio/kitFabric.js), on its Build element card: "this kit uses 1.25 kg
// of Liza - pick its colour". IMS sets only how much; the cloth is always Liza (owner ask 2026-12-04: no Masking / Velvet
// option), the salesperson picks only its colour here, from IMS's Fabric Stock. No price: the cloth is in the kit's own rate; the pick only tells
// Fabric Stock / planning which cloth and colour to send. Studio Build styles inline, so this does too.
// onPick(i, { kind?, colour? }): the element's pick for cloth part i.
// defaultColour: the function's Master (Fabric Palette) Liza colour (lib/studio/kitFabric.js kitDefaultColour) - used until a pick.
export default function KitFabricPicker({ el, inventory, fabricInv, defaultColour = "", onPick, border, textP, textS, accent, isDark }) {
  const [openIdx, setOpenIdx] = useState(null);
  const byId = new Map((inventory || []).map((i) => [i?.id, i]));
  const parts = kitFabricPartsOfElement(el, byId);
  if (!parts.length) return null;
  const n = Number(el?.qty) || 0;
  const coloursOf = (meta) => {
    const seen = new Map();
    (fabricInv?.[meta.stockKey] || []).forEach((r) => {
      const c = String(r?.colour || "").trim();
      if (!c || r?.hideInBuild) return;
      const have = (Number(r?.[meta.qtyField]) || 0) + (Number(r?.[`${meta.qtyField}New`]) || 0);
      const cur = seen.get(c.toLowerCase());
      if (cur) { cur.have += have; if (!cur.photo && r.photo) cur.photo = r.photo; }
      else seen.set(c.toLowerCase(), { name: c, photo: r.photo || "", have });
    });
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  };
  const fmtQ = (q) => String(Math.round(q * 100) / 100);
  // amber reads on both grounds: the light one keeps the darker shade, dark mode the lighter (contrast)
  const warn = isDark ? "#FBBF24" : "#B45309";
  const chip = (on) => ({ display: "inline-flex", alignItems: "center", gap: 6, minHeight: 32, padding: "0 10px", borderRadius: 999, cursor: "pointer", fontSize: 12.5, fontWeight: on ? 700 : 500, fontFamily: "inherit",
    border: `1px solid ${on ? accent : border}`, background: on ? `${accent}1F` : "transparent", color: on ? accent : textP });
  return (
    <div style={{ marginTop: 10, padding: "12px 14px", borderRadius: 12, border: `1.5px solid ${accent}`, borderLeft: `6px solid ${accent}`, background: `${accent}${isDark ? "2E" : "26"}`, boxShadow: `0 2px 8px ${accent}33` }}>
      {parts.map((part, i) => {
        const kind = KIT_FABRIC_KIND;
        const meta = kitFabricKindMeta(kind);
        const opts = coloursOf(meta);
        const colour = kitFabricColourOf(el, part, i, defaultColour);
        // a pick counts only under Liza: an old Masking / Curtain pick is ignored (kitFabricColourOf), so its colour shows as from Master
        const oldKind = el?.kitFabricKind?.[i];
        const picked = !(oldKind && oldKind !== KIT_FABRIC_KIND) && !!String(el?.kitFabricColour?.[i] || "").trim();
        const auto = !!colour && !picked && colour === defaultColour;
        const sel = opts.find((o) => o.name.toLowerCase() === colour.toLowerCase());
        const total = part.qty * n;
        const open = openIdx === i;
        return (
          <div key={i} style={{ marginTop: i ? 10 : 0 }}>
            <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6, fontSize: 13, color: textP }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "3px 10px", borderRadius: 999, background: accent, color: isDark ? "#1a1a2e" : "#FFFFFF", fontSize: 11.5, fontWeight: 800, letterSpacing: "0.04em", textTransform: "uppercase" }}>
                <span aria-hidden="true">🧵</span>Kit cloth
              </span>
              <span><b style={{ color: textP, fontSize: 14 }}>{meta.label} cloth</b> <b style={{ color: accent, fontSize: 14 }}>{fmtQ(total)} {KIT_FABRIC_UNIT}</b>{n > 1 ? <span style={{ color: textS }}> ({fmtQ(part.qty)} × {n})</span> : null}
                <span style={{ color: textS }}> · from Fabric Stock, in the kit's rate{part.kitName && part.kitName !== byId.get(el?.invId)?.name ? ` · ${part.kitName}` : ""}</span></span>
            </div>
            <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
              <button type="button" aria-expanded={open} onClick={() => setOpenIdx(open ? null : i)}
                style={{ ...chip(false), minHeight: 36, padding: "0 12px", fontSize: 13, fontWeight: 700, border: `1.5px solid ${colour ? accent : "#F59E0B"}`, color: colour ? accent : warn,
                  background: colour ? (isDark ? "rgba(0,0,0,0.25)" : "#FFFFFF") : (isDark ? "rgba(245,158,11,0.15)" : "#FFFBEB"), boxShadow: isDark ? "none" : "0 1px 2px rgba(0,0,0,0.06)" }}>
                {sel?.photo ? <img src={thumbUrl(sel.photo, 20)} alt="" loading="lazy" decoding="async" style={{ width: 20, height: 20, borderRadius: 4, objectFit: "cover" }} /> : null}
                {colour || "Pick the colour"}{auto ? <span style={{ fontSize: 11, fontWeight: 500, color: textS }}>· from Master</span> : null} <span aria-hidden="true" style={{ fontSize: 9, opacity: 0.6 }}>▾</span>
              </button>
            </div>
            {colour && !sel && opts.length ? <div style={{ fontSize: 11.5, color: warn, marginTop: 4 }}>{colour} is not in Fabric Stock for {meta.label}; pick one that is.</div> : null}
            {open && (
              <div role="radiogroup" aria-label={`${meta.label} colour`} style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                {opts.length ? opts.map((o) => {
                  const on = o.name.toLowerCase() === colour.toLowerCase();
                  return (
                    <button key={o.name} type="button" role="radio" aria-checked={on} title={`${fmtQ(o.have)} ${KIT_FABRIC_UNIT} in Fabric Stock`} onClick={() => { onPick(i, { kind, colour: o.name }); setOpenIdx(null); }} style={chip(on)}>
                      {o.photo ? <img src={thumbUrl(o.photo, 16)} alt="" loading="lazy" decoding="async" style={{ width: 16, height: 16, borderRadius: 3, objectFit: "cover" }} /> : null}
                      {o.name}
                    </button>
                  );
                }) : <span style={{ fontSize: 12, color: textS }}>No {meta.label} colours in Fabric Stock yet (IMS → Planning → Fabric Stock).</span>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
