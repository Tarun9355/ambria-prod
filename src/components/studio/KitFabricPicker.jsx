import { useState } from "react";
import { thumbUrl } from "../../lib/studio/thumb.js";
import { kitFabricPartsOfElement, kitFabricColourOf, kitFabricKindOf, kitFabricKindMeta, KIT_FABRIC_KINDS, KIT_FABRIC_UNIT } from "../../lib/studio/kitFabric.js";

// The cloth a kit takes from Fabric Stock (lib/studio/kitFabric.js), on its Build element card: "this kit uses 1.25 kg
// of cloth - pick which cloth and its colour". IMS sets only how much; the salesperson picks Liza / Masking / Curtain
// and the colour here, from IMS's Fabric Stock. No price: the cloth is in the kit's own rate; the pick only tells
// Fabric Stock / planning which cloth and colour to send. Studio Build styles inline, so this does too.
// onPick(i, { kind?, colour? }): the element's pick for cloth part i.
export default function KitFabricPicker({ el, inventory, fabricInv, onPick, border, textP, textS, accent, isDark }) {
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
  const chip = (on) => ({ display: "inline-flex", alignItems: "center", gap: 6, minHeight: 30, padding: "0 10px", borderRadius: 999, cursor: "pointer", fontSize: 12.5, fontWeight: on ? 700 : 500, fontFamily: "inherit",
    border: `1px solid ${on ? accent : border}`, background: on ? `${accent}1F` : "transparent", color: on ? accent : textP });
  return (
    <div style={{ marginTop: 6, padding: "8px 10px", borderRadius: 8, border: `1px dashed ${border}`, background: isDark ? "rgba(255,255,255,0.03)" : "#FAFAFC" }}>
      {parts.map((part, i) => {
        const kind = kitFabricKindOf(el, part, i);
        const meta = kitFabricKindMeta(kind);
        const opts = coloursOf(meta);
        const colour = kitFabricColourOf(el, part, i);
        const sel = opts.find((o) => o.name.toLowerCase() === colour.toLowerCase());
        const total = part.qty * n;
        const open = openIdx === i;
        return (
          <div key={i} style={{ marginTop: i ? 10 : 0 }}>
            <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6, fontSize: 12.5, color: textP }}>
              <span aria-hidden="true">🧵</span>
              <span><b>Cloth</b> {fmtQ(total)} {KIT_FABRIC_UNIT}{n > 1 ? <span style={{ color: textS }}> ({fmtQ(part.qty)} × {n})</span> : null}
                <span style={{ color: textS }}> · from Fabric Stock, in the kit's rate{part.kitName && part.kitName !== byId.get(el?.invId)?.name ? ` · ${part.kitName}` : ""}</span></span>
            </div>
            <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
              <div role="radiogroup" aria-label="Which cloth" style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                {KIT_FABRIC_KINDS.map((k) => {
                  const on = k.key === kind;
                  return <button key={k.key} type="button" role="radio" aria-checked={on} onClick={() => { if (!on) { onPick(i, { kind: k.key, colour: "" }); setOpenIdx(i); } }} style={chip(on)}>{k.label}</button>;
                })}
              </div>
              <button type="button" aria-expanded={open} onClick={() => setOpenIdx(open ? null : i)}
                style={{ ...chip(false), marginLeft: "auto", fontWeight: 600, border: `1px solid ${colour ? accent : "#F59E0B"}`, color: colour ? accent : "#B45309" }}>
                {sel?.photo ? <img src={thumbUrl(sel.photo, 16)} alt="" loading="lazy" decoding="async" style={{ width: 16, height: 16, borderRadius: 3, objectFit: "cover" }} /> : null}
                {colour || "Pick the colour"} <span aria-hidden="true" style={{ fontSize: 9, opacity: 0.6 }}>▾</span>
              </button>
            </div>
            {colour && !sel && opts.length ? <div style={{ fontSize: 11.5, color: "#B45309", marginTop: 4 }}>{colour} is not in Fabric Stock for {meta.label}; pick one that is.</div> : null}
            {open && (
              <div role="radiogroup" aria-label={`${meta.label} colour`} style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                {opts.length ? opts.map((o) => {
                  const on = o.name.toLowerCase() === colour.toLowerCase();
                  return (
                    <button key={o.name} type="button" role="radio" aria-checked={on} onClick={() => { onPick(i, { kind, colour: o.name }); setOpenIdx(null); }} style={chip(on)}>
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
