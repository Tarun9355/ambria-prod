import { useEffect, useRef, useState } from "react";
import { uploadToStorage, STORAGE_FOLDERS } from "../../lib/storage";
import { fitUrl } from "../../lib/studio/thumb.js";
import LayoutViewer from "./LayoutViewer.jsx";
import { useConfirm } from "../ui";

// Build's "Layout" control, beside the Flower Palette (owner ask 2026-11-17): the venue layout / floor plan for THIS function,
// as an image. Empty: "+ Layout" opens the file picker. Set: a small thumbnail chip that opens the layout full screen, with
// Replace and Remove there. The URL is the function's own (clientLayoutUrl for function 1, extraFunctions[i].layoutUrl for the
// rest) and reaches Deal Check and IMS with the function - the Dept Book prints it on a full page right after the cover.
// ownerKey: which deal and function this control is for right now. An upload takes seconds; if the salesperson opens another
// deal or the function list shifts meanwhile, the finished upload is dropped rather than landing on whatever is open then.
export default function LayoutUpload({ value, onChange, ownerKey = "", accent, border, cardBg, textP, textS }) {
  const fileRef = useRef(null);
  const ownerRef = useRef(ownerKey);
  ownerRef.current = ownerKey;
  // gone from the screen (Build left mid-upload): nothing here knows any more which deal is open, so the upload is dropped
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  // the app's own dialog, not the browser's "localhost says" box (owner ask 2026-12-09) - above the full-screen layout viewer
  const [confirm, confirmDialog] = useConfirm();
  const ABOVE_VIEWER = 2147483100;
  const notice = (title, body) => confirm({ title, body, confirmLabel: "OK", cancelLabel: null, danger: false, zIndex: ABOVE_VIEWER });
  const pick = () => fileRef.current && fileRef.current.click();
  const upload = async (file) => {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type || "")) { notice("Layout must be an image", "JPG, PNG or WebP. A PDF layout: export or screenshot it as an image first."); return; }
    if (file.size > 15 * 1024 * 1024) { notice("Image too large", "That image is over 15 MB — export the layout smaller (or as JPG) and upload again."); return; }
    const owner = ownerRef.current;
    setBusy(true);
    try {
      const url = await uploadToStorage(file, STORAGE_FOLDERS.CLIENT);
      if (!alive.current || ownerRef.current !== owner) { notice("Layout not attached", "It finished uploading after you moved to another deal or function. Upload it again where you want it."); return; }
      onChange(url); setOpen(false);
    }
    catch (e) { notice("Layout upload failed", String(e?.message || e)); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ""; }
  };
  const chip = { display: "inline-flex", alignItems: "center", gap: 6, height: 26, padding: "0 10px", borderRadius: 8, border: `1px solid ${border}`, background: cardBg, fontSize: 11, fontWeight: 600, fontFamily: "inherit", cursor: busy ? "default" : "pointer", whiteSpace: "nowrap" };
  return (
    <>
      <span style={{ fontSize: 11.5, fontWeight: 600, color: textP, marginLeft: 10 }}>Layout</span>
      {!value
        ? <button type="button" onClick={pick} disabled={busy} title="Upload this function's venue layout (JPG / PNG) — shown in Deal Check and on its own page in the Dept PDF"
            style={{ ...chip, color: busy ? textS : accent, borderStyle: busy ? "solid" : "dashed" }}>{busy ? "Uploading…" : "+ Upload"}</button>
        : <button type="button" onClick={() => setOpen(true)} disabled={busy} title="View, replace or remove the layout"
            style={{ ...chip, color: textP, padding: "0 10px 0 3px" }}>
            <img src={fitUrl(value, 40)} alt="" style={{ width: 20, height: 20, borderRadius: 5, objectFit: "cover", background: "#eee" }} onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />
            {busy ? "Uploading…" : "View"}
          </button>}
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" style={{ display: "none" }} onChange={(e) => upload(e.target.files && e.target.files[0])} />
      {open && value && (
        <LayoutViewer layouts={[{ key: "this", label: "", url: value }]} onClose={() => setOpen(false)}
          actions={() => (<>
            <button type="button" onClick={pick} disabled={busy} style={{ ...chip, height: 32, color: "#1A1A2E", background: "#fff", border: "1px solid #fff" }}>{busy ? "Uploading…" : "Replace"}</button>
            <button type="button" onClick={async () => { if (await confirm({ title: "Remove this function's layout?", body: "It also leaves Deal Check and the Dept PDF. You can upload it again.", confirmLabel: "Remove", zIndex: ABOVE_VIEWER })) { onChange(""); setOpen(false); } }}
              style={{ ...chip, height: 32, color: "#fff", background: "#B91C1C", border: "1px solid #B91C1C" }}>Remove</button>
          </>)} />
      )}
      {confirmDialog}
    </>
  );
}
