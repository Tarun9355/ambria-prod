import { useState, useEffect } from "react";
import { Tabs } from "../../components/ui";
import PaintPlanningTab from "./PaintPlanningTab.jsx";
import AdminSettingsTab from "./AdminSettingsTab.jsx";
import StructurePlanningTab from "./StructurePlanningTab.jsx";
import ArtFlowerBlocksTab from "./ArtFlowerBlocksTab.jsx";
import CustomMaskingBlocksTab from "./CustomMaskingBlocksTab.jsx";
import DepartmentOpsTab from "./DepartmentOpsTab.jsx";
import ChallanHistoryTab from "./ChallanHistoryTab.jsx";
import { hasTabPerm, userSubTabs } from "../../lib/ims/tabAccess";

// Faithful to the reference PlanningTab wrapper (sub-tabs: Truss / Paint / Truss&Batta /
// Fabric Stock). Manpower and Boxes & Challans were decommissioned — no longer needed.
function Placeholder({ name, note }) {
  return (
    <div className="text-center text-gray-400 py-16">
      <p className="text-lg mb-1">{name}</p>
      <p className="text-sm">This section is being rebuilt in a later phase{note ? ` (${note})` : ""}.</p>
    </div>
  );
}

export default function PlanningTab({ prodRequests, projects, functions, setFunctions, inventory, setInventory, settings, setSettings, trussInv, setTrussInv, saveTrussRate, trussAlloc, setTrussAlloc, platformAlloc, setPlatformAlloc, battaAlloc, setBattaAlloc, eventOrders, setEventOrders, blocks, applyBlocksRpc, studio, authUser, amendRequests, focusEventId, focusSearch, focusLeadEntry, onFocusHandled, onGoToCalendar, autoPdfFor, onAutoPdfDone, rateCardCategories, rcItems, rcCats, supervisors, purchase }) {
  // KEEP IN SYNC: RoleAccessModal.jsx's IMS_SUBTABS.planning mirrors this list by hand (role-based
  // tab access has no shared source of truth with the real tab bars) — add/remove/rename a tab
  // here and update that list in the same change.
  const allTabs = [
    { id: "deptops", label: "🏦 Dept Ops" },
    { id: "structure", label: "🏗️ Truss/Platform/Batta" },
    { id: "paint", label: "🎨 Paint" },
    { id: "trussbatta", label: "🏗️ Truss & Batta Config" },
    { id: "platformconfig", label: "🛏️ Platform Config" },
    { id: "fabricstock", label: "🧵 Fabric Stock" },
    { id: "artflowerblocks", label: "🌸 Artificial Flowers" },
    { id: "custmaskblocks", label: "🎨 Custom Masking & Ceiling" },
    { id: "truck", label: "🚚 Truck" },
    { id: "challans", label: "📜 Challan History" },
  ];
  const isAdmin = authUser?.role === "Admin" || authUser?.id === "u_admin";
  // the user's own Tab Access override (Admin → Users → Edit) on top of the role - userSubTabs (lib/ims/tabAccess); it read the role only
  const subsOnRaw = userSubTabs(authUser, settings, "ims", "planning");
  // Owner ask 2026-12-01: a role restricted to OTHER Planning sub-tabs (Truss/Platform/Batta, Paint,
  // Fabric Stock, …) with neither "deptops" nor "deptops_onsite" assigned had no way to download the
  // department PDF at all — the only two places that button lives. Every such role now falls back to
  // the Site-Supervisor-only view (PDF download + Receiving + Dismantle&Routing + Inventory/Manpower
  // tiles, no income/financial data) rather than nothing — assigned or not, anyone reaching Planning
  // can at least get the PDF. A role that already has "deptops" (full) or "deptops_onsite" of its own
  // keeps exactly that, unchanged; an unrestricted role (subsOnRaw null) already sees every tab in
  // full, nothing to add here.
  // length > 0 guard: an EMPTY override list is its own pre-existing, documented fallback
  // ("falls back to every tab" — see `allowed.length > 0 ? allowed : allTabs` below) meaning
  // "nothing explicitly restricted" — injecting deptops_onsite into it would turn that into a
  // ONE-tab onsite-only list instead, a much narrower result than the empty list has always meant.
  const subsOn = (Array.isArray(subsOnRaw) && subsOnRaw.length > 0 && !subsOnRaw.includes("deptops") && !subsOnRaw.includes("deptops_onsite"))
    ? [...subsOnRaw, "deptops_onsite"]
    : subsOnRaw;
  // "deptops_onsite" (lib/ims/tabAccess): Dept Ops with only its Site Supervisor view. The full "deptops" wins when both are given, and the
  // hidden Deal Check PDF run (autoPdfFor) always gets the full one.
  const onsiteOnly = !isAdmin && !autoPdfFor && Array.isArray(subsOn) && subsOn.includes("deptops_onsite") && !subsOn.includes("deptops");
  const allowed = isAdmin || !subsOn ? allTabs : allTabs.filter((t) => subsOn.includes(t.id) || (onsiteOnly && t.id === "deptops"));
  const tabs0 = allowed.length > 0 ? allowed : allTabs;
  // Deal Check's hidden PDF run needs Dept Ops even if this role's Planning sub-tabs leave it out (everyone can download, 2026-11-17)
  const tabs = autoPdfFor && !tabs0.some((t) => t.id === "deptops") ? [...tabs0, allTabs.find((t) => t.id === "deptops")] : tabs0;
  const [sub, setSub] = useState(() => { if (autoPdfFor) return "deptops"; const saved = sessionStorage.getItem("ambria-ims-planning-sub"); return tabs.some((t) => t.id === saved) ? saved : (tabs[0]?.id || "deptops"); });
  useEffect(() => { sessionStorage.setItem("ambria-ims-planning-sub", sub); }, [sub]);
  // Challan History → "Open challan": Dept Ops opens on that event with the truck and trip open (one-shot, cleared once handled)
  const [challanFocus, setChallanFocus] = useState(null); // { eoId, truckId, tripId }
  const openChallan = (r) => { setChallanFocus({ eoId: r.eoId, truckId: r.truckId, tripId: r.tripId }); setSub("deptops"); };
  // ── ONE ROW FOR BOTH PICKERS ON A PHONE ──
  // Dept Ops portals its department dropdown into this slot, so the section picker and the
  // department picker are real siblings in one flex row and centre on the same line. They used
  // to be separate blocks, with the department one dragged up by a hand-tuned negative margin
  // that never quite matched and left it sitting a few pixels low.
  const [pickerSlot, setPickerSlot] = useState(null);
  // Edit Access/per-user override, Admin → Users & Roles — computed once here and passed down, so
  // every Planning sub-tab (including the Truss/Platform/Batta, Truss & Batta Config, Platform
  // Config, Fabric Stock and Truck screens, none of which had any edit gate before this) reads the
  // same answer. Dept Ops computes its own copy internally instead (it already has its own
  // authUser/settings and its own, more specific events_manpower gate to reconcile this against).
  const canEditPlanning = hasTabPerm(authUser, settings, "ims", "planning", "edit");
  return (
    // `relative isolate` so the glow layer's -z-10 stays inside this page's own stacking context:
    // it paints behind the Planning content only, never over the nav rail or the header.
    <div className="relative isolate space-y-4">
      {/* ── THE GROUND FOR THE GLASS ──
          Frosted cards need something behind them to frost. On flat slate a translucent card
          just looks faded, so this lays three large, heavily blurred colour fields behind the
          page. They are soft-edged circles, not a filled box, so the layer has no visible
          boundary; overflow-hidden keeps them from adding a sideways scroll. */}
      <div aria-hidden="true" className="pointer-events-none absolute -inset-4 sm:-inset-6 -z-10 overflow-hidden">
        {/* Kept to one hue at low strength — three saturated fields read as decoration and
            fought the blue accents on the cards. This is just enough for the glass to register. */}
        <div className="absolute -top-20 -left-24 w-80 h-80 rounded-full bg-blue-200/30 blur-3xl" />
        <div className="absolute top-72 -right-28 w-80 h-80 rounded-full bg-blue-100/40 blur-3xl" />
      </div>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1"><Tabs tabs={tabs} active={sub} onChange={setSub} /></div>
        <div ref={setPickerSlot} className="sm:hidden shrink-0 empty:hidden" />
      </div>
      {sub === "deptops" && <DepartmentOpsTab onsiteOnly={onsiteOnly} pickerSlot={pickerSlot} prodRequests={prodRequests} functions={functions} eventOrders={eventOrders} setEventOrders={setEventOrders} inventory={inventory} setInventory={setInventory} blocks={blocks} applyBlocksRpc={applyBlocksRpc} settings={settings} setSettings={setSettings} trussInv={trussInv} setTrussInv={setTrussInv} authUser={authUser} amendRequests={amendRequests} focusEventId={challanFocus?.eoId || focusEventId} focusTruck={challanFocus} onFocusTruckHandled={() => setChallanFocus(null)} focusSearch={focusSearch} focusLeadEntry={focusLeadEntry} onFocusHandled={onFocusHandled} onGoToCalendar={onGoToCalendar} autoPdfFor={autoPdfFor} onAutoPdfDone={onAutoPdfDone} supervisors={supervisors} rateCardCategories={rateCardCategories} rcItems={rcItems} purchase={purchase} />}
      {sub === "structure" && <StructurePlanningTab trussAlloc={trussAlloc} setTrussAlloc={setTrussAlloc} platformAlloc={platformAlloc} setPlatformAlloc={setPlatformAlloc} battaAlloc={battaAlloc} setBattaAlloc={setBattaAlloc} trussInv={trussInv} eventOrders={eventOrders} authUser={authUser} canEditPlanning={canEditPlanning} />}
      {sub === "paint" && <PaintPlanningTab projects={projects} functions={functions} inventory={inventory} settings={settings} />}
      {sub === "trussbatta" && <AdminSettingsTab mode="trussbatta" settings={settings} setSettings={setSettings} studio={studio} trussInv={trussInv} setTrussInv={setTrussInv} saveTrussRate={saveTrussRate} authUser={authUser} canEdit={canEditPlanning} />}
      {sub === "platformconfig" && <AdminSettingsTab mode="platformconfig" settings={settings} setSettings={setSettings} studio={studio} trussInv={trussInv} setTrussInv={setTrussInv} canEdit={canEditPlanning} />}
      {sub === "fabricstock" && <AdminSettingsTab mode="fabricstock" settings={settings} setSettings={setSettings} studio={studio} trussInv={trussInv} setTrussInv={setTrussInv} saveTrussRate={saveTrussRate} authUser={authUser} canEdit={canEditPlanning} />}
      {sub === "artflowerblocks" && <ArtFlowerBlocksTab eventOrders={eventOrders} inventory={inventory} purchase={purchase} />}
      {sub === "custmaskblocks" && <CustomMaskingBlocksTab eventOrders={eventOrders} inventory={inventory} blocks={blocks} />}
      {sub === "challans" && <ChallanHistoryTab eventOrders={eventOrders} onOpenChallan={openChallan} inventory={inventory} trussInv={trussInv} authUser={authUser} />}
      {sub === "truck" && <AdminSettingsTab mode="truck" settings={settings} setSettings={setSettings} studio={studio} trussInv={trussInv} setTrussInv={setTrussInv} rateCardCategories={rateCardCategories} rcItems={rcItems} rcCats={rcCats} inventory={inventory} canEdit={canEditPlanning} />}
    </div>
  );
}
