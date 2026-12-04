import { useState } from "react";
import { thumbUrl } from "../../lib/studio/thumb.js";
import { kitFabricPartsOfElement, kitFabricColourOf, kitFabricKindMeta } from "../../lib/studio/kitFabric.js";

// The cloth a kit takes from Fabric Stock (lib/studio/kitFabric.js), on its Build element card: "this kit uses 1.25 kg
// masking cloth - pick the colour". The colour comes from IMS's Fabric Stock (the kit's default until one is picked).
// No price here: the cloth is in the kit's own rate; picking a colour only tells Fabric Stock / planning which one.
// Studio Build styles inline, so this does too.
export default function KitFabricPicker({ el, inventory, fabricInv, onPick, border, textP, textS, accent, isDark }) {
  const [openIdx, setOpenIdx] = useState(null);
  const byId = new Map((inventory || []).map((i) => [i?.id, i]));
  const parts = kitFabricPartsOfElement(el, byId);
  if (!parts.length) return null;
  const n = Number(el?.qty) || 0;
  const coloursOf = (stockKey, qtyField) => {
    const seen = new Map();
    (fabricInv?.[stockKey] || []).forEach((r) => {
      const c = String(r?.colour || "").trim();
      if (!c || r?.hideInBuild) return;
      const have = (Number(r?.[qtyField]) || 0) + (Number(r?.[`${qtyField}New`]) || 0);
      const cur = seen.get(c.toLowerCase());
      if (cur) { cur.have += have; if (!cur.photo && r.photo) cur.photo = r.photo; }
      else seen.set(c.toLowerCase(), { name: c, photo: r.photo || "", have });
    });
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  };
  const fmtQ = (q) => String(Math.round(q * 100) / 100);
  return (
    <div style={{ marginTop: 6, padding: "8px 10px", borderRadius: 8, border: `1px dashed ${border}`, background: isDark ? "rgba(255,255,255,0.03)" : "#FAFAFC" }}>
      {parts.map((part, i) => {
        const meta = kitFabricKindMeta(part.kind);
        const qtyField = meta.unit === "kg" ? "stockKg" : "stockPieces";
        const opts = coloursOf(meta.stockKey, qtyField);
        const colour = kitFabricColourOf(el, part, i);
        const picked = !!String(el?.kitFabricColour?.[i] || "").trim();
        const sel = opts.find((o) => o.name.toLowerCase() === colour.toLowerCase());
        const total = part.qty * n;
        const open = openIdx === i;
        return (
          <div key={i} style={{ marginTop: i ? 8 : 0 }}>
            <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6, fontSize: 12.5, color: textP }}>
              <span aria-hidden="true">🧵</span>
              <span><b>{meta.label} cloth</b> {fmtQ(total)} {meta.unit}{n > 1 ? <span style={{ color: textS }}> ({fmtQ(part.qty)} × {n})</span> : null}
                <span style={{ color: textS }}> · from Fabric Stock, in the kit's rate{part.kitName && part.kitName !== byId.get(el?.invId)?.name ? ` · ${part.kitName}` : ""}</span></span>
              <button type="button" aria-expanded={open} onClick={() => setOpenIdx(open ? null : i)}
                style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6, minHeight: 30, padding: "0 10px", borderRadius: 999, cursor: "pointer", fontSize: 12.5, fontWeight: 600, fontFamily: "inherit",
                  border: `1px solid ${colour ? accent : "#F59E0B"}`, background: "transparent", color: colour ? accent : "#B45309" }}>
                {sel?.photo ? <img src={thumbUrl(sel.photo, 16)} alt="" loading="lazy" decoding="async" style={{ width: 16, height: 16, borderRadius: 3, objectFit: "cover" }} /> : null}
                {colour ? `${colour}${picked ? "" : " (default)"}` : "Pick the colour"} <span aria-hidden="true" style={{ fontSize: 9, opacity: 0.6 }}>▾</span>
              </button>
            </div>
            {colour && sel && sel.have < total ? <div style={{ fontSize: 11.5, color: "#B45309", marginTop: 4 }}>Fabric Stock has {fmtQ(sel.have)} {meta.unit} of {colour}; planning will raise the rest to buy.</div> : null}
            {colour && !sel && opts.length ? <div style={{ fontSize: 11.5, color: "#B45309", marginTop: 4 }}>{colour} is not in Fabric Stock for {meta.label}; pick one that is.</div> : null}
            {open && (
              <div role="radiogroup" aria-label={`${meta.label} cloth colour`} style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                {opts.length ? opts.map((o) => {
                  const on = o.name.toLowerCase() === colour.toLowerCase();
                  return (
                    <button key={o.name} type="button" role="radio" aria-checked={on} onClick={() => { onPick(i, o.name); setOpenIdx(null); }}
                      style={{ display: "inline-flex", alignItems: "center", gap: 6, minHeight: 30, padding: "0 10px", borderRadius: 999, cursor: "pointer", fontSize: 12.5, fontWeight: on ? 700 : 500, fontFamily: "inherit",
                        border: `1px solid ${on ? accent : border}`, background: on ? `${accent}1F` : "transparent", color: on ? accent : textP }}>
                      {o.photo ? <img src={thumbUrl(o.photo, 16)} alt="" loading="lazy" decoding="async" style={{ width: 16, height: 16, borderRadius: 3, objectFit: "cover" }} /> : null}
                      {o.name}<span style={{ color: textS, fontWeight: 500 }}>{fmtQ(o.have)} {meta.unit}</span>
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
