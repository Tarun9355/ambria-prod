// Receipt / bill files Ambria Ops sends with each expense row (Ops note "Receipt photos in the Ops expenses API", 2026-12-28):
// row.receiptFiles = [{ url, kind: "image" | "pdf" | "voice" }]. Each url is a signed link that works for 24 hours, so it is used
// straight from the API answer and never saved anywhere. Only https links are kept (a link is put in an <img>/<a> as-is).
const KINDS = new Set(["image", "pdf", "voice"]);

export function receiptFilesOf(e) {
  const list = Array.isArray(e?.receiptFiles) ? e.receiptFiles : [];
  const seen = new Set();
  const out = [];
  list.forEach((f) => {
    const url = typeof f?.url === "string" ? f.url.trim() : "";
    if (!/^https:\/\//i.test(url) || seen.has(url)) return;
    seen.add(url);
    out.push({ url, kind: KINDS.has(f.kind) ? f.kind : "file" });
  });
  return out;
}
