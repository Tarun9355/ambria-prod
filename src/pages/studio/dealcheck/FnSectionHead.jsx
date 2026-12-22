// One function's heading in a Deal Check tab's "🗂️ All functions" view: the function's name in the display serif, its
// date · shift · venue as a caption, and (when given) the tab's figure for that function on the right.
export default function FnSectionHead({ fn, fi, amount = null, first = false }) {
  return (
    <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap", paddingBottom: 8, marginTop: first ? 6 : 0, marginBottom: 10, borderBottom: "1px solid rgba(26,26,46,0.12)" }}>
      <span className="dc-title" style={{ fontSize: 22, color: "#1A1A2E", lineHeight: 1.1 }}>{fn?.fnType || `Function ${fi + 1}`}</span>
      <span className="dc-cap" style={{ fontSize: 10, color: "#1A1A2E", opacity: 0.55, letterSpacing: 1.3 }}>{[fn?.fnDate, fn?.fnShift, fn?.fnVenue].filter(Boolean).join(" · ")}</span>
      {amount != null && <span className="dc-money" style={{ marginLeft: "auto", fontSize: 14, fontWeight: 700, color: "#1A1A2E" }}>₹{Math.round(amount || 0).toLocaleString("en-IN")}</span>}
    </div>
  );
}
