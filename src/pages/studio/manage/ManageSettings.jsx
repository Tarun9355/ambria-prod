import { useState, useEffect, useMemo } from "react";
import { TAX_LABELS, DEFAULT_TAX_KEYS, ZONE_META } from "../../../lib/studio/taxonomy";
import { DEFAULT_FILTER_PRIORITY } from "../../../lib/studio/keys";
import { supabase } from "../../../lib/supabase";
import { findZoneForArea } from "../../../lib/studio/pricing";
import { makeDeleteClient, makeDeleteClients } from "../../../lib/studio/clientDelete";
import { clientLastTouch, clientHasBuild } from "../../../lib/studio/sessionData";
import { SkRows } from "../../../components/studio/Skeleton.jsx";
import { useConfirm } from "../../../components/ui";

// getTaxLabel — module-scope helper in the reference (App_latest.jsx:1267). Local here.
const getTaxLabel = (k) => TAX_LABELS[k] || k.replace(/_/g, " ").replace(/([A-Z])/g, " $1").replace(/\s+/g, " ").replace(/^./, s => s.toUpperCase()).trim();

// Studio → Manage → Settings — faithful rebuild of AmbriStudioInner.ManageSettings
// (App_latest.jsx:12539–12878), incl. AdminVenues (7990–8251), the §26 Calendar
// demand/supply overlay (12712–12856), the Client tracker (12652–12710), and the
// Tag/taxonomy editor (AdminTags, 11598–11681). settingsView routes the sub-views.
export default function ManageSettings({ ctx }) {
  const [confirm, confirmDialog] = useConfirm(); // the app's own dialog, not the browser's (owner ask 2026-12-09)
  const {
    // theme / chrome
    S, isDark, accent, border, textS, textP, accentText, cardBg, fmt,
    // taxonomy
    taxonomy, saveTax, taxEditCat, setTaxEditCat, taxNewTag, setTaxNewTag, taxNewCat, setTaxNewCat,
    addTagWithAreaZoneSync, showMsg, askConfirm, askChoiceAsync,
    // settings routing
    settingsView, setSettingsView,
    // auth
    authUser, isAdmin, hasPerm, studioSettingsAllowed,
    // clients
    clientLedger, saveClientLedger, activeClientId, setActiveClientId, startNewDeal, eventOrders, ledgerReady,
    ctFilterSp, setCtFilterSp, ctFilterStatus, setCtFilterStatus,
    ctFilterFrom, setCtFilterFrom, ctFilterTo, setCtFilterTo, ctExpandedId, setCtExpandedId,
    clientSearch, setClientSearch,
    // calendar
    // palettes
    imsColourCatalogue, setImsColourCatalogue, imsPaletteCatalogue, setImsPaletteCatalogue, savePaletteData,
    // department income mapping
    // zones
    zoneDefs, setZoneDefs, saveZD, zoneLabelsD, addZoneWithAreaSync,
    // photo priority — saveFilterPriority is the reference handler; fall back to
    // setFilterPriority (the name present in StudioApp's ctx literal) if absent.
    filterPriority, setFilterPriority, saveFilterPriority: ctxSaveFilterPriority,
    // batch AI tagging — shared app-wide state + controls (same ctx values ManageLibrary uses)
    bulkTag, runBulkTag, stopBulkTag,
    // sub-views rendered as functions on the parent (AdminUsers not in ctx — guarded)
    AdminUsers,
  } = ctx;

  const saveFilterPriority = ctxSaveFilterPriority || setFilterPriority;



  const movePriority = (idx, dir) => {
    const np = [...filterPriority];
    const swap = idx + dir;
    if(swap < 0 || swap >= np.length) return;
    [np[idx], np[swap]] = [np[swap], np[idx]];
    saveFilterPriority(np);
  };

  // Reorder a zone — rebuilds zoneDefs.meta in the new key order. Build reads Object.keys(zoneMeta),
  // so this directly sets the zone display sequence on the Build page. Persists to Redis.
  const moveZone = (idx, dir) => {
    const keys = Object.keys(zoneDefs.meta || {});
    const swap = idx + dir;
    if (swap < 0 || swap >= keys.length) return;
    [keys[idx], keys[swap]] = [keys[swap], keys[idx]];
    const newMeta = {};
    keys.forEach((k) => { newMeta[k] = zoneDefs.meta[k]; });
    saveZD({ ...zoneDefs, meta: newMeta });
  };

  // Drag-and-drop zone reordering — same target shape as moveZone (rebuild zoneDefs.meta in the
  // new key order) but moves a zone directly from fromIdx to toIdx instead of swapping neighbours.
  // Client Tracker multi-select. Ids, not rows — a row object is re-created on every ledger save
  // and a selection holding stale objects would quietly stop matching.
  const [ctSel, setCtSel] = useState([]);
  const [dragZoneIdx, setDragZoneIdx] = useState(null);
  const [dragOverZoneIdx, setDragOverZoneIdx] = useState(null);
  const reorderZone = (fromIdx, toIdx) => {
    const keys = Object.keys(zoneDefs.meta || {});
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= keys.length || toIdx >= keys.length) return;
    const [moved] = keys.splice(fromIdx, 1);
    keys.splice(toIdx, 0, moved);
    const newMeta = {};
    keys.forEach((k) => { newMeta[k] = zoneDefs.meta[k]; });
    saveZD({ ...zoneDefs, meta: newMeta });
  };

  // ═══ ADMIN VENUES — REMOVED (VENUE_MIGRATION_PLAN.md) ═══
  // The entire venue catalogue (in-house properties + sub-venues + outdoor venues) is now owned
  // and edited in IMS → Admin → Settings → 🗂️ Master Data → 🌆 Venues (VenuesEditor.jsx), including the rename
  // cascade into video tags / transport tier / library photo tags this screen used to do
  // (renameVenueEverywhere) — ported there directly against Supabase, since none of those three
  // actually needed Studio's runtime. Studio is a pure reader of the venue list now, same as it
  // already was for Rate Card once that migration finished (RATE_CARD_MIGRATION_PLAN.md).

  // ═══ TAG RENAME (the "U" in CRUD) ═══
  // A tag is stored as a bare string inside every library row's tags JSONB, so renaming it in the
  // taxonomy alone would strand every photo carrying the old value — "Wedding" by itself sits on
  // 1,000+ rows. Rename therefore migrates the library too, and states the row count up front.
  const [taxRen, setTaxRen] = useState(null);   // { cat, from, value } | null
  const [taxBusy, setTaxBusy] = useState(false);

  const tagFilter = (cat, val) => [`tags->${cat}`, "cs", JSON.stringify([val])];

  // Rewrite the value in place, a page at a time. Each pass removes its own rows from the match
  // set, so the loop drains; the iteration cap is a backstop against a silently failing update.
  const migrateLibraryTag = async (cat, from, to) => {
    const PAGE = 500; let done = 0;
    for (let guard = 0; guard < 200; guard++) {
      const { data, error } = await supabase.from("library").select("id,tags").filter(...tagFilter(cat, from)).limit(PAGE);
      if (error) throw new Error(error.message);
      if (!data?.length) return done;
      const results = await Promise.all(data.map((r) => {
        const arr = Array.isArray(r.tags?.[cat]) ? r.tags[cat] : [];
        // Swap then dedupe — a row already carrying both names must not end up with the new one twice.
        const next = [...new Set(arr.map((x) => (x === from ? to : x)))];
        return supabase.from("library").update({ tags: { ...r.tags, [cat]: next } }).eq("id", r.id);
      }));
      const failed = results.find((r) => r.error);
      if (failed) throw new Error(failed.error.message);
      done += data.length;
      if (data.length < PAGE) return done;
    }
    throw new Error("migration did not converge");
  };

  const commitTagRename = async () => {
    if (!taxRen || taxBusy) return;
    const { cat, from } = taxRen;
    const to = (taxRen.value || "").trim();
    if (!to || to === from) { setTaxRen(null); return; }
    if ((taxonomy[cat] || []).some((x) => x !== from && x.toLowerCase() === to.toLowerCase())) {
      showMsg("That tag already exists in this category", "red"); return;
    }
    const { count, error } = await supabase.from("library").select("id", { count: "exact", head: true }).filter(...tagFilter(cat, from));
    if (error) { showMsg("Could not count tagged photos: " + error.message, "red"); return; }
    const n = count || 0;
    askConfirm(
      `Rename "${from}" → "${to}"?`,
      async () => {
        // Edit Access/per-user override, Admin → Users & Roles → Studio Settings tab —
        // migrateLibraryTag writes to the `library` table directly, bypassing every gated ctx
        // function below it, so it needs its own check rather than relying on saveTax's.
        if (!ctx.canEditSettings) { showMsg("View only — your access to Settings doesn't include editing", "red"); return; }
        setTaxBusy(true);
        try {
          if (n) await migrateLibraryTag(cat, from, to);
          await saveTax({ ...taxonomy, [cat]: (taxonomy[cat] || []).map((x) => (x === from ? to : x)) });
          // An area tag is bound to its zone by name (findZoneForArea matches on id or label), so a
          // rename that skipped the zone would quietly break that link. Relabel, keep the id — deals
          // reference the id.
          if (cat === "areasElements") {
            const zid = findZoneForArea(from, zoneDefs?.meta);
            if (zid) await saveZD({ ...zoneDefs, meta: { ...zoneDefs.meta, [zid]: { ...zoneDefs.meta[zid], label: to } } });
          }
          setTaxRen(null);
          showMsg(n ? `Renamed — ${n} photo${n === 1 ? "" : "s"} updated` : "Renamed", "green");
        } catch (e) {
          showMsg("Rename failed: " + e.message, "red");
        } finally { setTaxBusy(false); }
      },
      {
        yesLabel: "Rename",
        note: n
          ? `${n} photo${n === 1 ? "" : "s"} carrying this tag will be re-tagged. Renaming back reverses it.`
          : "No photos currently use this tag, so only the tag list changes.",
      },
    );
  };

  // ═══ ADMIN TAGS (settingsView "tags") — App_latest.jsx:11598 ═══
  const AdminTags = () => (
    <div style={{ maxWidth: 600 }}>
      <div style={{ fontSize: 14, fontWeight: 600, color: textP, marginBottom: 4 }}>Tag taxonomy manager</div>
      <div style={{ fontSize: 12, color: textS, marginBottom: 16 }}>Add, rename, or remove tag options. Renaming re-tags every photo that already uses the tag.</div>

      {/* ═══ TAG CATEGORIES (existing taxonomy) ═══ */}
      {Object.keys(taxonomy).filter(k => k !== "categoryTier" && Array.isArray(taxonomy[k])).map(k => (
        <div key={k} style={{ background: cardBg, borderRadius: 12, border: `1px solid ${border}`, padding: "12px 16px", marginBottom: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: textP }}>{getTaxLabel(k)}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div style={{ fontSize: 11, color: textS }}>{taxonomy[k].length} tags</div>
              {!DEFAULT_TAX_KEYS.has(k) && <span onClick={() => {
                askConfirm(`Delete category "${getTaxLabel(k)}" and all ${taxonomy[k].length} of its tags?`, () => {
                    const next = { ...taxonomy };
                    delete next[k];
                    saveTax(next);
                  }, { yesLabel: "Delete" });
              }} style={{ cursor: "pointer", color: "#E11D48", fontSize: 10, fontWeight: 700, padding: "2px 6px", borderRadius: 4, border: "1px solid rgba(225,29,72,0.3)" }}>{"🗑"} Delete</span>}
            </div>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 8 }}>
            {taxonomy[k].map(v => (
              taxRen && taxRen.cat === k && taxRen.from === v ? (
                <span key={v} style={{ display: "flex", gap: 3, alignItems: "center" }}>
                  <input value={taxRen.value} disabled={taxBusy} autoFocus
                    onChange={e => setTaxRen({ ...taxRen, value: e.target.value })}
                    onKeyDown={e => { if (e.key === "Enter") commitTagRename(); if (e.key === "Escape") setTaxRen(null); }}
                    style={{ ...S.input, fontSize: 10, padding: "3px 6px", width: 110, marginBottom: 0 }} />
                  <span onClick={commitTagRename} style={{ cursor: taxBusy ? "wait" : "pointer", fontSize: 12, color: accent }}>{taxBusy ? "…" : "✓"}</span>
                  <span onClick={() => !taxBusy && setTaxRen(null)} style={{ cursor: "pointer", fontSize: 12, color: textS }}>{"×"}</span>
                </span>
              ) : (
                <span key={v} style={{ padding: "3px 8px", fontSize: 10, borderRadius: 8, border: `1px solid ${border}`, color: textS, display: "flex", alignItems: "center", gap: 4 }}>
                  <span onClick={() => setTaxRen({ cat: k, from: v, value: v })} title="Click to rename" style={{ cursor: "text" }}>{v}</span>
                  <span onClick={() => {
                    askConfirm(`Remove "${v}" from ${getTaxLabel(k)}?`, () => {
                      saveTax({ ...taxonomy, [k]: taxonomy[k].filter(x => x !== v) });
                    }, { yesLabel: "Remove", note: "It stops being offered as an option. Photos already tagged with it keep the tag — rename instead if you want those updated." });
                  }} style={{ cursor: "pointer", color: "#E11D48", fontSize: 10, fontWeight: 700 }}>{"×"}</span>
                </span>
              )
            ))}
            {taxEditCat === k ? (
              <span style={{ display: "flex", gap: 3, alignItems: "center" }}>
                <input value={taxNewTag} onChange={e => setTaxNewTag(e.target.value)} placeholder="New tag..." style={{ ...S.input, fontSize: 10, padding: "3px 6px", width: 100 }} autoFocus onKeyDown={e => {
                  if (e.key === "Enter" && taxNewTag.trim()) {
                    addTagWithAreaZoneSync(k, taxNewTag.trim());
                    setTaxNewTag(""); setTaxEditCat(null);
                  }
                  if (e.key === "Escape") { setTaxNewTag(""); setTaxEditCat(null); }
                }} />
                <span onClick={() => {
                  if (taxNewTag.trim()) {
                    addTagWithAreaZoneSync(k, taxNewTag.trim());
                  }
                  setTaxNewTag(""); setTaxEditCat(null);
                }} style={{ cursor: "pointer", fontSize: 12, color: accent }}>✓</span>
              </span>
            ) : (
              <span onClick={() => { setTaxEditCat(k); setTaxNewTag(""); }} style={{ padding: "3px 8px", fontSize: 10, borderRadius: 8, border: `1px dashed ${border}`, color: textS, cursor: "pointer" }}>+ add</span>
            )}
          </div>
        </div>
      ))}
      {/* ═══ ADD NEW CATEGORY ═══ */}
      <div style={{ background: cardBg, borderRadius: 12, border: `2px dashed ${border}`, padding: "14px 16px", marginBottom: 8 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: textP, marginBottom: 8 }}>{"➕"} Add new category</div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input value={taxNewCat} onChange={e => setTaxNewCat(e.target.value)} placeholder="e.g. Fabric Type, Flower Variety..." style={{ ...S.input, flex: 1, fontSize: 12, marginBottom: 0 }} onKeyDown={e => {
            if (e.key === "Enter" && taxNewCat.trim()) {
              const key = taxNewCat.trim().replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_]/g, '');
              if (!key) { showMsg("Invalid category name", "red"); return; }
              if (taxonomy[key]) { showMsg("Category already exists", "red"); return; }
              saveTax({ ...taxonomy, [key]: [] });
              TAX_LABELS[key] = taxNewCat.trim();
              setTaxNewCat("");
              showMsg("✓ Category added — now add tags inside it", "green");
            }
          }} />
          <button onClick={() => {
            if (!taxNewCat.trim()) return;
            const key = taxNewCat.trim().replace(/\s+/g, '_').replace(/[^a-zA-Z0-9_]/g, '');
            if (!key) { showMsg("Invalid category name", "red"); return; }
            if (taxonomy[key]) { showMsg("Category already exists", "red"); return; }
            saveTax({ ...taxonomy, [key]: [] });
            TAX_LABELS[key] = taxNewCat.trim();
            setTaxNewCat("");
            showMsg("✓ Category added — now add tags inside it", "green");
          }} style={{ ...S.btn(true), padding: "8px 18px", fontSize: 12, whiteSpace: "nowrap" }}>Add Category</button>
        </div>
        <div style={{ fontSize: 10, color: textS, marginTop: 6 }}>Custom categories can be deleted. Default categories (Event type, Venue type, etc.) cannot.</div>
      </div>
      <div style={{ marginTop: 16, fontSize: 11, color: textS }}>💡 Tip: Removing a tag here won't automatically remove it from already-tagged images. Use the Library browser to update individual images.</div>
    </div>
  );

  // If the active settings view isn't permitted for this role, jump to the first allowed one.
  useEffect(() => {
    if (!studioSettingsAllowed) return;
    if (studioSettingsAllowed(settingsView)) return;
    const first = ["clients", "zones", "tags", "priority"].find((v) => studioSettingsAllowed(v));
    if (first && first !== settingsView) setSettingsView(first);
  }, [settingsView, studioSettingsAllowed, setSettingsView]);

  return (
    <div>
      {confirmDialog}
      <div style={{ display: "flex", gap: 4, marginBottom: 14, flexWrap: "wrap" }}>
        {(() => {
          const allow = (v) => (studioSettingsAllowed ? studioSettingsAllowed(v) : true);
          const VIEWS = [["clients", "📋 Clients"], ["zones", "📐 Zones"], ["tags", "🏷️ Tags"], ["priority", "📊 Photo Priority"]];
          return VIEWS.filter(([v]) => allow(v)).map(([v, label]) => (
            <button key={v} onClick={() => setSettingsView(v)} style={{ ...S.btn(settingsView === v), fontSize: 11 }}>{label}</button>
          ));
        })()}
      </div>
      {/* AI batch-tagging start/stop control (restored to admin Settings — replaces the old nightly
          toggle; drives the SAME app-wide runBulkTag as the Library button, so it uses the current
          two-pass tagger, not a separate/drifting job). */}
      {isAdmin && (runBulkTag || bulkTag?.running) && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14, padding: "10px 14px", borderRadius: 8, border: `1px solid ${border}`, background: "rgba(124,58,237,0.06)" }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: accent, whiteSpace: "nowrap" }}>🤖 AI Batch Tagging</span>
          {bulkTag?.running ? (<>
            <span style={{ fontSize: 11, color: textS, whiteSpace: "nowrap" }}>Tagging {bulkTag.done}/{bulkTag.total} · {bulkTag.ok}✓ {bulkTag.fail}✕</span>
            <div style={{ flex: 1, height: 4, background: border, borderRadius: 2 }}><div style={{ height: 4, width: `${bulkTag.total ? (bulkTag.done / bulkTag.total) * 100 : 0}%`, background: "#7C3AED", borderRadius: 2, transition: "width 0.3s" }} /></div>
            <button onClick={() => stopBulkTag?.()} style={{ ...S.btn(false), fontSize: 11, padding: "6px 14px", color: "#E11D48", whiteSpace: "nowrap" }}>■ Stop</button>
          </>) : (<>
            <span style={{ fontSize: 11, color: textS, flex: 1 }}>Tags every untagged Library photo in the background (two-pass self-verify on). Resumes where it left off; a person still reviews after.</span>
            <button onClick={async () => { if (await confirm({ title: "Start AI batch tagging of ALL untagged Library photos?", body: "Runs in the background — keep working in the app. Two Opus passes per photo (slower, higher accuracy). Stop anytime; it resumes on the next run.", confirmLabel: "Start", danger: false, zIndex: 2147483100 })) runBulkTag?.(); }} style={{ ...S.btn(true), fontSize: 11, padding: "6px 14px", background: "#7C3AED", whiteSpace: "nowrap" }}>▶ Start batch tagging</button>
          </>)}
        </div>
      )}
      {settingsView === "zones" && <div style={{maxWidth:800}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:16}}>
          <div><div style={{fontSize:16,fontWeight:700,color:accent}}>📐 Zone Types</div><div style={{fontSize:11,color:textS,marginTop:2}}>Define zone types used across Build, Templates, and Library. Drag ⠿ (or use the ↑ ↓ arrows) to set the order zones appear on the Build page. Changes sync to all devices via Redis.</div></div>
          <div style={{display:"flex",gap:6}}>
            <button onClick={()=>{const label=prompt("Enter zone name (e.g. 'Stage', 'Photobooth'):");if(label&&label.trim())addZoneWithAreaSync(label);}} style={{...S.btn(true),fontSize:11,padding:"8px 14px"}}>+ Add Zone</button>
            <button onClick={async()=>{if(!(await confirm({ title: "Reset all zones to factory defaults?", confirmLabel: "Reset", zIndex: 2147483100 })))return;const nd={elements:{},meta:JSON.parse(JSON.stringify(ZONE_META))};saveZD(nd);}} style={{...S.btn(false),fontSize:11,padding:"8px 14px"}}>↻ Reset</button>
          </div>
        </div>
        {Object.entries(zoneDefs.meta).map(([zk,zm],zIdx)=>{const lbl=zoneLabelsD[zk];const zTotal=Object.keys(zoneDefs.meta).length;const dragOver=dragOverZoneIdx===zIdx&&dragZoneIdx!==null&&dragZoneIdx!==zIdx;return(
          <div key={zk}
            onDragOver={e=>{if(dragZoneIdx===null)return;e.preventDefault();e.dataTransfer.dropEffect="move";if(dragOverZoneIdx!==zIdx)setDragOverZoneIdx(zIdx);}}
            onDragLeave={()=>{setDragOverZoneIdx(o=>o===zIdx?null:o);}}
            onDrop={e=>{e.preventDefault();reorderZone(dragZoneIdx,zIdx);setDragZoneIdx(null);setDragOverZoneIdx(null);}}
            style={{...S.card,padding:"16px 18px",marginBottom:10,transition:"opacity 0.15s, outline 0.1s",outline:dragOver?`2px dashed ${accent}`:"2px dashed transparent",outlineOffset:-2,opacity:dragZoneIdx===zIdx?0.4:1}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:12}}>
              <div style={{display:"flex",alignItems:"center",gap:8}}>
                <div
                  draggable
                  onDragStart={e=>{setDragZoneIdx(zIdx);e.dataTransfer.effectAllowed="move";try{e.dataTransfer.setData("text/plain",zk);}catch{/* some browsers require data to be set for DnD to engage */}}}
                  onDragEnd={()=>{setDragZoneIdx(null);setDragOverZoneIdx(null);}}
                  title="Drag to reorder"
                  style={{cursor:"grab",fontSize:16,color:textS,padding:"2px 2px",lineHeight:1,userSelect:"none"}}
                >⠿</div>
                <div style={{display:"flex",flexDirection:"column",gap:2,alignItems:"center"}}>
                  <button onClick={()=>moveZone(zIdx,-1)} disabled={zIdx===0} style={{width:24,height:20,borderRadius:5,border:`1px solid ${border}`,background:"transparent",cursor:zIdx===0?"default":"pointer",opacity:zIdx===0?0.3:1,fontSize:11,color:textP,lineHeight:1,padding:0}}>↑</button>
                  <span style={{fontSize:10,fontWeight:700,color:accent}}>{zIdx+1}</span>
                  <button onClick={()=>moveZone(zIdx,1)} disabled={zIdx===zTotal-1} style={{width:24,height:20,borderRadius:5,border:`1px solid ${border}`,background:"transparent",cursor:zIdx===zTotal-1?"default":"pointer",opacity:zIdx===zTotal-1?0.3:1,fontSize:11,color:textP,lineHeight:1,padding:0}}>↓</button>
                </div>
                <input defaultValue={zm.icon||lbl?.icon||"📦"} onBlur={e=>{const nd={...zoneDefs,meta:{...zoneDefs.meta,[zk]:{...zm,icon:e.target.value}}};setZoneDefs(nd);}} key={zk+"-icon"} style={{width:34,padding:"4px 2px",borderRadius:6,border:`1px solid ${border}`,background:"transparent",color:textP,fontSize:18,textAlign:"center",outline:"none",fontFamily:"inherit"}} maxLength={2}/>
                <div>
                  <input defaultValue={zm.label} onBlur={e=>{const nd={...zoneDefs,meta:{...zoneDefs.meta,[zk]:{...zm,label:e.target.value}}};setZoneDefs(nd);}} key={zk+"-label"} style={{fontSize:14,fontWeight:700,color:textP,background:"transparent",border:"none",borderBottom:`1px solid ${border}`,outline:"none",fontFamily:"inherit",padding:"2px 0",width:200}}/>
                  <div style={{fontSize:9,color:textS,marginTop:2}}>ID: {zk}</div>
                </div>
              </div>
              <button onClick={async()=>{if(!(await confirm({ title: "Delete zone '"+zm.label+"'?", body: "Items assigned to this zone will lose their assignment.", zIndex: 2147483100 })))return;const nm={...zoneDefs.meta};delete nm[zk];const nd={...zoneDefs,meta:nm};saveZD(nd);}} style={{padding:"4px 8px",borderRadius:6,border:"none",background:"rgba(248,113,113,0.1)",color:"#F87171",fontSize:10,cursor:"pointer"}}>🗑️ Delete</button>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:12}}>
              <div>
                <div style={{fontSize:10,fontWeight:700,color:textS,marginBottom:4}}>Default Truss</div>
                <select value={zm.defaultTruss||""} onChange={e=>{const nd={...zoneDefs,meta:{...zoneDefs.meta,[zk]:{...zm,defaultTruss:e.target.value||null}}};setZoneDefs(nd);}} style={S.select}>
                  <option value="">None</option>
                  <option value="box">Box Truss</option>
                  <option value="singleU">Single U Truss</option>
                </select>
              </div>
              <div>
                <div style={{fontSize:10,fontWeight:700,color:textS,marginBottom:4}}>Dimensions</div>
                <div style={{display:"flex",gap:4,flexWrap:"wrap"}}>{(zm.dimFields||[]).map((d,i)=><span key={i} style={{padding:"3px 8px",borderRadius:4,background:accent+"15",color:accent,fontSize:11,fontWeight:600}}>{d}</span>)}<select onChange={e=>{if(!e.target.value)return;const v=e.target.value;if(!(zm.dimFields||[]).includes(v)){const nd={...zoneDefs,meta:{...zoneDefs.meta,[zk]:{...zm,dimFields:[...(zm.dimFields||[]),v]}}};setZoneDefs(nd);}e.target.value="";}} style={{...S.select,width:50,padding:"2px 4px",fontSize:10}}><option value="">+</option>{["L","W","H","S"].filter(d=>!(zm.dimFields||[]).includes(d)).map(d=><option key={d} value={d}>{d}</option>)}</select></div>
                {(zm.dimFields||[]).length>0&&<div style={{display:"flex",gap:2,marginTop:4}}>{(zm.dimFields||[]).map((d,i)=><button key={i} onClick={()=>{const nd={...zoneDefs,meta:{...zoneDefs.meta,[zk]:{...zm,dimFields:(zm.dimFields||[]).filter((_,j)=>j!==i)}}};setZoneDefs(nd);}} style={{padding:"1px 5px",borderRadius:3,border:"none",background:"rgba(248,113,113,0.1)",color:"#F87171",fontSize:9,cursor:"pointer"}}>✕{d}</button>)}</div>}
              </div>
              <div>
                <div style={{fontSize:10,fontWeight:700,color:textS,marginBottom:4}}>Features</div>
                {[["hasPlatform","Platform"],["hasCarpet","Carpet"],["hasMasking","Masking"]].map(([f,l])=><div key={f} style={{display:"flex",alignItems:"center",gap:6,marginBottom:4}}>
                  <div onClick={()=>{const nd={...zoneDefs,meta:{...zoneDefs.meta,[zk]:{...zm,[f]:!zm[f]}}};setZoneDefs(nd);}} style={{width:32,height:18,borderRadius:9,background:zm[f]?"#059669":"#374151",position:"relative",cursor:"pointer"}}><div style={{width:14,height:14,borderRadius:7,background:"#fff",position:"absolute",top:2,left:zm[f]?16:2,transition:"left 0.2s"}}/></div>
                  <span style={{fontSize:11,color:zm[f]?textP:textS}}>{l}</span>
                </div>)}
              </div>
            </div>
          </div>
        );})}
        <button onClick={()=>saveZD(zoneDefs)} style={{...S.btn(true),padding:"10px 24px",fontSize:12,marginTop:8}}>💾 Save Zones to Redis</button>
      </div>}
      {/* ═══ CLIENT TRACKER ═══ */}
      {/* A dead lead is not a lost row — it keeps its history and can be reopened. Marking dead drops it
          out of the "ongoing" demand count for its date (StudioBuild counts status === "ongoing"
          explicitly), which is the point: chasing a dead lead should not make a date look busy. */}
      {settingsView === "clients" && (() => {
        // Admin only — everyone else gets Ongoing/Dead, which is reversible. Shared with the
        // Summary footer so the two entry points cannot drift apart.
        const deleteClient = makeDeleteClient({
          clientLedger, saveClientLedger, eventOrders, activeClientId, setActiveClientId, askConfirm, askChoiceAsync, showMsg,
          // Deleting the deal that is currently open from HERE has to close it too — without this
          // the auto-save re-created the client a few seconds later. See clientDelete.js.
          startNewDeal,
        });
        const deleteClients = makeDeleteClients({
          clientLedger, saveClientLedger, eventOrders, activeClientId, setActiveClientId, askConfirm, askChoiceAsync, showMsg,
          startNewDeal,
          onDeleted: () => setCtSel([]),
        });
        const setClientStatus = (c, next) => {
          if (!c || c.status === next) return;
          const dead = next === "dead";
          askConfirm(
            `Mark "${c.name}" as ${dead ? "Dead" : "Ongoing"}?`,
            () => {
              const patch = dead
                ? { status: "dead", deadAt: Date.now(), deadBy: authUser?.name || "—" }
                : { status: "ongoing", deadAt: null, deadBy: null };
              saveClientLedger(clientLedger.map(x => (x.id === c.id ? { ...x, ...patch } : x)));
              showMsg(`${c.name} marked ${dead ? "dead" : "ongoing"}`, "green");
            },
            {
              yesLabel: dead ? "Mark dead" : "Reopen",
              note: dead
                ? "Its sessions and history are kept, and it stops counting towards demand for that date. You can reopen it later."
                : "It counts towards demand for that date again.",
            },
          );
        };
        // Same name + same number is the same guest — the key the Event Info suggestion list
        // already dedupes on. Built from the whole ledger, not the filtered view, so a guest's
        // records rank together even when a filter is hiding one of them.
        const guestKey = (c) => `${String(c?.name || "").trim().toLowerCase()}|${String(c?.phone || "").replace(/\D/g, "").slice(-10)}`;
        const guestTouchMap = new Map();
        for (const c of clientLedger) {
          const k = guestKey(c); const t = clientLastTouch(c);
          if (t > (guestTouchMap.get(k) || 0)) guestTouchMap.set(k, t);
        }
        const guestTouch = (c) => guestTouchMap.get(guestKey(c)) || 0;
        // One entry per person whatever the case it was saved in (review 2026-12-15: Ashi / ashi listed twice). Shown in
        // the most common spelling; the filter below matches case-blind.
        const spKey = (s) => String(s || "—").trim().toLowerCase();
        const spSeen = new Map();
        clientLedger.forEach(c => { const n = (c.createdBy || "—").trim() || "—"; const k = spKey(n); const m = spSeen.get(k) || new Map(); m.set(n, (m.get(n) || 0) + 1); spSeen.set(k, m); });
        const allSalespeople = [...spSeen.values()].map(m => [...m.entries()].sort((a, b) => b[1] - a[1])[0][0]);
        const canSeeAll = isAdmin || hasPerm("canManageTeam");
        const searchLc = clientSearch.toLowerCase().trim();
        const filtered = clientLedger.filter(c => {
          if (!canSeeAll && c.createdBy !== authUser?.name) return false;
          if (ctFilterSp && spKey(c.createdBy) !== spKey(ctFilterSp)) return false;
          if (ctFilterStatus !== "all" && c.status !== ctFilterStatus) return false;
          if (ctFilterFrom && c.eventDate && c.eventDate < ctFilterFrom) return false;
          if (ctFilterTo && c.eventDate && c.eventDate > ctFilterTo) return false;
          if (searchLc && !(c.name||"").toLowerCase().includes(searchLc) && !(c.phone||"").includes(searchLc)) return false;
          return true;
        // ── LAST WORKED, NOT CREATED ──
        // Sorting by createdAt put the newest RECORD on top, which for a duplicated guest is the
        // empty one: the copy someone made by mistake yesterday outranks the copy holding a month
        // of work. That is what people opened first, saw no sessions in, and read as "my build is
        // gone" — and then deleted rows by hand to get rid of. Ordering by actual work puts the
        // record with the history on top and the empty twin below it, where it is harmless.
        // Sorted in three keys, because a flat "most recent first" gets the duplicate case wrong.
        // The empty Pushpanjali copy was CREATED at 11:10, twenty minutes after its twin was last
        // SAVED at 10:49 — so on recency alone the empty one legitimately wins and lands on top,
        // which is the whole complaint. "Holds work" cannot be the primary key either: that would
        // sort every session-less record to the bottom and bury a lead somebody just created.
        //   1. the guest's OWN most recent work — keeps a guest's records adjacent and puts the
        //      guest where their latest activity says they belong
        //   2. holds work — so within one guest's records, the one with the build is on top
        //   3. that record's own last-touch
        // A guest with a single record is a group of one, so this is identical to sorting by
        // recency for the 96 clients that are not duplicated. Three keys, all comparing numbers,
        // so it stays a valid total order — a per-pair rule would not be.
        }).sort((a, b) => (guestTouch(b) - guestTouch(a))
                       || ((clientHasBuild(b) ? 1 : 0) - (clientHasBuild(a) ? 1 : 0))
                       || (clientLastTouch(b) - clientLastTouch(a)));
        return <div style={{maxWidth:1100}}>
          <div style={{fontSize:16,fontWeight:700,color:accent,marginBottom:4}}>📋 Client Tracker</div>
          {/* clientLedger's own fetch is a normal async round-trip on a fresh page load — reading
              it here with no awareness of that showed "0 total" indistinguishable from a genuinely
              empty ledger, for however long the fetch took. Same class of gap already fixed in
              Event Info's own client search (ledgerReady existed and was tracked, just never
              checked here) — a client typed into a search or opened here in that window looked
              like it didn't exist yet, easy to mistake for real data loss. */}
          {!ledgerReady && clientLedger.length === 0
            ? <div style={{marginBottom:14}}><SkRows n={6} thumb={false} label="Loading clients" /></div>
            : <div style={{fontSize:11,color:textS,marginBottom:14}}>All clients from guest details form. {clientLedger.length} total{filtered.length!==clientLedger.length?` · ${filtered.length} shown`:""}</div>}
          <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:14,alignItems:"center"}}>
            <input value={clientSearch} onChange={e=>setClientSearch(e.target.value)} placeholder="🔍 Search name or phone" style={{...S.select,fontSize:11,padding:"6px 10px",width:180}}/>
            {canSeeAll&&<select value={ctFilterSp} onChange={e=>{setCtFilterSp(e.target.value);}} style={{...S.select,fontSize:11,padding:"6px 10px"}}><option value="">All salespeople</option>{allSalespeople.map(s=><option key={s} value={s}>{s}</option>)}</select>}
            <select value={ctFilterStatus} onChange={e=>{setCtFilterStatus(e.target.value);}} style={{...S.select,fontSize:11,padding:"6px 10px"}}><option value="all">All status</option><option value="ongoing">🟡 Ongoing</option><option value="booked">🟢 Booked</option><option value="dead">🔴 Dead</option></select>
            <input type="date" value={ctFilterFrom} onChange={e=>{setCtFilterFrom(e.target.value);}} style={{...S.select,fontSize:11,padding:"6px 10px"}} placeholder="From"/>
            <input type="date" value={ctFilterTo} onChange={e=>{setCtFilterTo(e.target.value);}} style={{...S.select,fontSize:11,padding:"6px 10px"}} placeholder="To"/>
            {(ctFilterSp||ctFilterStatus!=="all"||ctFilterFrom||ctFilterTo||clientSearch)&&<button onClick={()=>{setCtFilterSp("");setCtFilterStatus("all");setCtFilterFrom("");setCtFilterTo("");setClientSearch("");}} style={{fontSize:10,color:accent,background:"none",border:"none",cursor:"pointer",textDecoration:"underline"}}>Clear</button>}
          </div>
          {/* ═══ BULK SELECT (admin) ═══
              Selection is held as ids and is scoped to what is CURRENTLY FILTERED: any id that
              scrolls out of the filter is dropped from it. Selecting ten rows, changing the filter
              and then pressing Delete must not remove rows you can no longer see. */}
          {(() => {
            if (!isAdmin) return null;
            const visibleIds = filtered.map(c=>c.id);
            const sel = ctSel.filter(id=>visibleIds.includes(id));
            if (sel.length !== ctSel.length) { /* pruned below on the next toggle; render off `sel` */ }
            if (!sel.length) return null;
            return <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap",marginBottom:10,padding:"9px 13px",borderRadius:10,background:"rgba(225,29,72,0.08)",border:"1px solid rgba(225,29,72,0.28)"}}>
              <span style={{fontSize:12,fontWeight:700,color:"#E11D48"}}>{sel.length} selected</span>
              <button onClick={()=>deleteClients(filtered.filter(c=>sel.includes(c.id)))}
                style={{fontSize:11,fontWeight:700,padding:"5px 12px",borderRadius:7,border:"none",background:"#E11D48",color:"#fff",cursor:"pointer"}}>{"🗑"} Delete selected</button>
              <button onClick={()=>setCtSel([])}
                style={{fontSize:11,fontWeight:600,padding:"5px 10px",borderRadius:7,border:`1px solid ${border}`,background:"transparent",color:textS,cursor:"pointer"}}>Clear</button>
            </div>;
          })()}
          {filtered.length===0?<div style={{padding:24,textAlign:"center",color:textS,fontSize:13}}>No clients found</div>
          :<div style={{borderRadius:12,overflowX:"auto",overflowY:"hidden",WebkitOverflowScrolling:"touch",border:`1px solid ${border}`}}>{/* scrolls sideways on a tablet instead of crushing ten columns into each other (QA 2026-12-15) */}
            <div style={{display:"grid",gridTemplateColumns:`${isAdmin?"34px ":""}1.7fr 1fr 0.8fr 1fr 0.85fr 0.6fr 1fr 0.75fr 0.75fr 1fr`,minWidth:980,gap:0,padding:"10px 14px",background:isDark?"rgba(201,169,110,0.08)":"#FAF9F6",fontSize:10,fontWeight:600,color:textS,textTransform:"uppercase",letterSpacing:0.5}}>
              {isAdmin&&(()=>{
                const visibleIds = filtered.map(c=>c.id);
                const selCount = ctSel.filter(id=>visibleIds.includes(id)).length;
                const all = selCount>0 && selCount===visibleIds.length;
                return <div><input type="checkbox" checked={all}
                  // Indeterminate is a DOM property, not an attribute — React won't set it from JSX,
                  // so it goes on via the ref. Without it a partial selection looks like none.
                  ref={el=>{ if(el) el.indeterminate = selCount>0 && !all; }}
                  onChange={()=>setCtSel(all?[]:visibleIds)}
                  title={all?"Clear selection":"Select all shown"} style={{cursor:"pointer"}}/></div>;
              })()}
              <div>Client</div><div>Phone</div><div>Date</div><div>Venue</div><div>Function</div><div>Shift</div><div>Salesperson</div><div>Status</div><div>Last worked</div><div>Actions</div>
            </div>
            {filtered.map(c=>{
              const ST = c.status==="booked" ? {bg:"rgba(16,185,129,0.15)",fg:"#10B981",t:"🟢 Booked"}
                       : c.status==="dead"   ? {bg:"rgba(239,68,68,0.14)", fg:"#EF4444",t:"🔴 Dead"}
                       :                       {bg:"rgba(245,158,11,0.15)",fg:"#F59E0B",t:"🟡 Ongoing"};
              // ── SAY WHICH ROW HOLDS THE WORK ──
              // Two rows for one guest looked identical here, so the only way to find out which
              // carried the build was to expand each in turn — or delete one and see. The count and
              // the latest figure go on the row itself, and a record with nothing in it is greyed
              // rather than hidden: an empty duplicate you can SEE is empty needs no cleanup.
              // 10 is SESSION_KEEP, the read cap in rowsToSessions, so it means "10 or more".
              const sessCount = c.sessions?.length || 0;
              const sessTotal = c.sessions?.find(s => Number(s?.total) > 0)?.total || 0;
              const isEmpty = sessCount === 0;
              const touched = clientLastTouch(c);
              return <div key={c.id} style={{opacity:isEmpty?0.62:1}}>
              <div onClick={()=>{setCtExpandedId(ctExpandedId===c.id?null:c.id);}} style={{display:"grid",gridTemplateColumns:`${isAdmin?"34px ":""}1.7fr 1fr 0.8fr 1fr 0.85fr 0.6fr 1fr 0.75fr 0.75fr 1fr`,minWidth:980,gap:0,padding:"10px 14px",borderTop:`1px solid ${border}`,cursor:"pointer",background:ctSel.includes(c.id)?"rgba(225,29,72,0.07)":ctExpandedId===c.id?(isDark?"rgba(201,169,110,0.05)":"#FFFDF7"):"transparent",transition:"background 0.15s"}}>
                {/* stopPropagation, or ticking a row also expands it. */}
                {isAdmin&&<div onClick={e=>e.stopPropagation()}>
                  <input type="checkbox" checked={ctSel.includes(c.id)}
                    onChange={()=>setCtSel(s=>s.includes(c.id)?s.filter(x=>x!==c.id):[...s,c.id])}
                    title={`Select ${c.name}`} style={{cursor:"pointer"}}/>
                </div>}
                <div style={{fontSize:13,fontWeight:600,color:textP}}>
                  <span style={{display:"inline-flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
                    <span>{c.name}</span>
                    {isEmpty
                      ? <span title="No build saved on this record — if the guest has work, it is on another row" style={{fontSize:9,fontWeight:700,padding:"1px 6px",borderRadius:8,background:"rgba(107,114,128,0.14)",color:textS,whiteSpace:"nowrap"}}>no build</span>
                      : <span title={`${sessCount}${sessCount>=10?"+":""} saved session${sessCount===1?"":"s"}`} style={{fontSize:9,fontWeight:700,padding:"1px 6px",borderRadius:8,background:"rgba(16,185,129,0.14)",color:"#10B981",whiteSpace:"nowrap"}}>{sessCount}{sessCount>=10?"+":""} · {sessTotal?fmt(sessTotal):"₹0"}</span>}
                  </span>
                  {c.brideGroom&&<div style={{fontSize:10,color:textS}}>💑 {c.brideGroom}</div>}
                </div>
                <div style={{fontSize:12,color:textS}}>{c.phone||"—"}</div>
                <div style={{fontSize:11,color:textP}}>{c.eventDate?new Date(c.eventDate+"T00:00:00").toLocaleDateString("en-IN",{day:"2-digit",month:"short"}):"—"}</div>
                <div style={{fontSize:11,color:textP}}>{c.venue||"—"}</div>
                <div style={{fontSize:11,color:textP,display:"flex",alignItems:"center",gap:4,flexWrap:"wrap"}}>
                  <span>{c.fn||"—"}</span>
                  {/* A lead with more than one function used to look identical to a single-function
                      one here — the row only ever read the flat c.fn/c.shift (Fn1's own fields), with
                      no reference to c.functions (the full array) anywhere in this table, collapsed OR
                      expanded. This badge is the only signal on the collapsed row that there's more to
                      see; the expanded "Functions" block below (replacing the old flat Sessions-only
                      view) lists every one of them with its own total. */}
                  {(c.functions?.length||0)>1 && <span title={`${c.functions.length} functions: ${c.functions.map(f=>f?.type||"?").join(", ")}`} style={{fontSize:9,fontWeight:700,padding:"1px 6px",borderRadius:8,background:"rgba(124,58,237,0.14)",color:"#7C3AED",whiteSpace:"nowrap"}}>+{c.functions.length-1} more</span>}
                </div>
                <div style={{fontSize:11,color:textS}}>{c.shift||"—"}</div>
                <div style={{fontSize:11,color:textS}}>{c.createdBy||"—"}</div>
                <div><span style={{fontSize:10,padding:"2px 8px",borderRadius:8,fontWeight:600,background:ST.bg,color:ST.fg,whiteSpace:"nowrap"}}>{ST.t}</span></div>
                <div style={{fontSize:10,color:textS}} title={touched?`Last worked ${new Date(touched).toLocaleString("en-IN")}`:undefined}>{touched?new Date(touched).toLocaleDateString("en-IN",{day:"2-digit",month:"short"}):"—"}</div>
                <div onClick={e=>e.stopPropagation()} style={{display:"flex",gap:4,alignItems:"center"}}>
                  {c.status==="booked"
                    ? <span title="Booked deals are changed from the deal itself, not here." style={{fontSize:10,color:textS}}>—</span>
                    : ["ongoing","dead"].map(st=>{
                        const on = c.status===st;
                        return <button key={st} onClick={()=>setClientStatus(c,st)} disabled={on}
                          title={on?`Already ${st}`:`Mark as ${st}`}
                          style={{fontSize:9,fontWeight:700,padding:"3px 7px",borderRadius:6,cursor:on?"default":"pointer",whiteSpace:"nowrap",
                            border:`1px solid ${on?"transparent":border}`,
                            background:on?(st==="dead"?"rgba(239,68,68,0.14)":"rgba(245,158,11,0.15)"):"transparent",
                            color:on?(st==="dead"?"#EF4444":"#F59E0B"):textS,
                            opacity:on?1:0.85}}>{st==="dead"?"Dead":"Ongoing"}</button>;
                      })}
                  {/* Admin only. Everyone else marks a lead Dead, which is reversible; this is not. */}
                  {isAdmin && <span onClick={()=>deleteClient(c)} title={`Delete ${c.name} permanently`}
                    style={{cursor:"pointer",color:"#E11D48",fontSize:11,padding:"2px 4px",lineHeight:1}}>{"🗑"}</span>}
                </div>
              </div>
              {ctExpandedId===c.id&&<div style={{padding:"8px 14px 14px",borderTop:`1px dashed ${border}`,background:isDark?"rgba(0,0,0,0.2)":"#FAFAF7"}}>
                <div style={{display:"flex",gap:16,flexWrap:"wrap",fontSize:11,color:textS,marginBottom:8}}>
                  <span>Created: {new Date(c.createdAt).toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"})}</span>
                  {c.deadAt&&<span style={{color:"#EF4444"}}>Marked dead: {new Date(c.deadAt).toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"})}{c.deadBy?` by ${c.deadBy}`:""}</span>}
                  {c.bookedAt&&<span style={{color:"#10B981"}}>Booked: {new Date(c.bookedAt).toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"})} by {c.bookedBy}</span>}
                  {c.pax&&<span>👥 {c.pax} pax</span>}
                </div>
                {/* Per-function breakdown — each function's own latest total/tier, from
                    sessions[0].fnTotals[idx] (carried forward across saves whenever that function
                    isn't the one actively being priced — see saveSession's fnTotals comment). Without
                    this, a 4-function deal's real money was scattered across the raw session-save
                    history below with no way to tell which function a given save even belonged to. */}
                {c.functions?.length>0&&<div style={{marginBottom:10}}>
                  <div style={{fontSize:10,fontWeight:600,color:textS,marginBottom:4}}>Functions ({c.functions.length})</div>
                  {c.functions.map((f,fi)=>{
                    const ft = c.sessions?.[0]?.fnTotals?.[fi] ?? c.sessions?.[0]?.fnTotals?.[String(fi)] ?? null;
                    const dateLabel = f?.date ? new Date(f.date+"T00:00:00").toLocaleDateString("en-IN",{day:"2-digit",month:"short"}) : "";
                    return <div key={fi} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"4px 8px",marginBottom:2,borderRadius:6,background:isDark?"rgba(255,255,255,0.03)":"#fff",fontSize:11}}>
                      <span style={{color:textP}}>
                        <span style={{fontWeight:600}}>Fn{fi+1}</span>
                        {f?.type?` · ${f.type}`:""}
                        {dateLabel?` · ${dateLabel}`:""}
                        {f?.shift?` · ${f.shift}`:""}
                        {f?.venue&&f.venue!==c.venue?` · ${f.venue}`:""}
                      </span>
                      <span style={{fontWeight:600,color:accentText}}>{ft?.total?fmt(ft.total):"—"} <span style={{fontWeight:400,color:textS,fontSize:10}}>{ft?.tier||""}</span></span>
                    </div>;
                  })}
                </div>}
                {c.sessions?.length>0&&(()=>{
                  // One row per CALENDAR DAY, not per save — a deal worked on 5× in one afternoon
                  // used to print 5 near-identical rows (same day, same figure give or take a last
                  // tweak) and buried which OTHER days it was touched on behind the old slice(0,5).
                  // c.sessions is already newest-first (saveSession prepends), so the first save
                  // grouped under a given day is that day's LATEST — the figure actually carried
                  // into the next day — and insertion order of the day keys below is itself already
                  // most-recent-day-first, with nothing further to sort.
                  const byDay = {};
                  const dayOrder = [];
                  (c.sessions||[]).forEach(s=>{
                    const dayKey = new Date(s.savedAt).toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"});
                    if (!byDay[dayKey]) { byDay[dayKey] = []; dayOrder.push(dayKey); }
                    byDay[dayKey].push(s);
                  });
                  const fmtTime = (t)=>new Date(t).toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"});
                  return <div>
                    <div style={{fontSize:10,fontWeight:600,color:textS,marginBottom:4}}>Sessions ({c.sessions.length}) · {dayOrder.length} day{dayOrder.length===1?"":"s"} touched</div>
                    {dayOrder.map(day=>{
                      const group = byDay[day];
                      const last = group[0], first = group[group.length-1];
                      const people = [...new Set(group.map(s=>s.savedBy||"—"))];
                      return <div key={day} style={{display:"flex",justifyContent:"space-between",padding:"4px 8px",marginBottom:2,borderRadius:6,background:isDark?"rgba(255,255,255,0.03)":"#fff",fontSize:11}}>
                        <span style={{color:textS}}>
                          {day} · {group.length>1?`${fmtTime(first.savedAt)}–${fmtTime(last.savedAt)}`:fmtTime(last.savedAt)} — {people.join(", ")}
                          {group.length>1&&<span style={{opacity:0.6}}> ({group.length} saves)</span>}
                        </span>
                        <span style={{fontWeight:600,color:accentText}}>{last.total?fmt(last.total):"—"} <span style={{fontWeight:400,color:textS,fontSize:10}}>{last.tier||""}</span></span>
                      </div>;
                    })}
                  </div>;
                })()}
              </div>}
            </div>;
            })}
          </div>}
        </div>;
      })()}
      {settingsView === "tags" && AdminTags()}
      {settingsView === "priority" && <div style={{maxWidth:500}}>
        <div style={{fontSize:14,fontWeight:600,color:textP,marginBottom:4}}>Photo filter priority</div>
        <div style={{fontSize:12,color:textS,marginBottom:16}}>Drag to reorder. When showing photos on Build page, photos matching the top priority will rank highest. Applied for all salespersons.</div>
        <div style={{borderRadius:10,border:`1px solid ${border}`,overflow:"hidden"}}>
          {filterPriority.map((p,idx)=><div key={p.id} style={{display:"flex",alignItems:"center",gap:10,padding:"12px 14px",borderBottom:idx<filterPriority.length-1?`1px solid ${border}`:"none",background:cardBg}}>
            <div style={{fontSize:16,fontWeight:700,color:accent,width:24,textAlign:"center"}}>{idx+1}</div>
            <span style={{fontSize:14}}>{p.icon}</span>
            <div style={{flex:1,fontSize:13,fontWeight:600,color:textP}}>{p.label}</div>
            <div style={{display:"flex",gap:2}}>
              <button onClick={()=>movePriority(idx,-1)} disabled={idx===0} style={{width:28,height:28,borderRadius:6,border:`1px solid ${border}`,background:"transparent",cursor:idx===0?"default":"pointer",opacity:idx===0?0.3:1,fontSize:14,display:"flex",alignItems:"center",justifyContent:"center",color:textP}}>↑</button>
              <button onClick={()=>movePriority(idx,1)} disabled={idx===filterPriority.length-1} style={{width:28,height:28,borderRadius:6,border:`1px solid ${border}`,background:"transparent",cursor:idx===filterPriority.length-1?"default":"pointer",opacity:idx===filterPriority.length-1?0.3:1,fontSize:14,display:"flex",alignItems:"center",justifyContent:"center",color:textP}}>↓</button>
            </div>
          </div>)}
        </div>
        <button onClick={()=>saveFilterPriority(DEFAULT_FILTER_PRIORITY)} style={{...S.btn(false),fontSize:11,marginTop:12}}>Reset to default</button>
      </div>}
    </div>
  );
}
