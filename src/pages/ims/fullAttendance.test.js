import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { PERM_GROUPS, PERM_LABELS, ATT_PAGES, ATT_PAGE_IDS, hasAttPage } from "../../lib/ims/constants";
import { labourManageDepts, labourPunchDepts, LABOUR_DEPTS } from "../../lib/ims/labourAttendance";

// Attendance's pages given one by one in Users & Roles' Edit Access (owner ask 2027-01-01: "Full Attendance access switch bana do, ek
// jahan user roles hai taaki mai assign kr saku access kisi ko bhi", then: like Planning's sub-tabs)
const src = (f) => readFileSync(resolve(__dirname, f), "utf8");
const ompal = { id: "U1", role: "Production", permissions: ["inv_view", "att_labour", "att_log"] };
const plain = { id: "U2", role: "Production", permissions: ["inv_view"] };

describe("Attendance pages in Users & Roles", () => {
  it("are four permissions, off unless given, not listed under Actions; Admin has them all", () => {
    expect(ATT_PAGE_IDS).toEqual(["att_labour", "att_manage", "att_log", "att_location"]);
    expect(ATT_PAGES.map((p) => p.label)).toEqual(["Labour Punch · all departments", "Manage People", "Attendance Log · all departments", "Manage Locations"]);
    expect(Object.values(PERM_GROUPS).flat().some((p) => ATT_PAGE_IDS.includes(p))).toBe(false);
    expect(ATT_PAGE_IDS.every((p) => PERM_LABELS[p])).toBe(true);
    expect(hasAttPage(ompal, "att_log")).toBe(true);
    expect(hasAttPage(ompal, "att_manage")).toBe(false);
    expect(hasAttPage(plain, "att_log")).toBe(false);
    expect(ATT_PAGE_IDS.every((p) => hasAttPage({ id: "A", role: "Admin", permissions: [] }, p))).toBe(true);
  });
  it("Labour Punch · all departments: every department, and granting it", () => {
    expect(labourManageDepts(ompal)).toEqual(LABOUR_DEPTS);
    expect(labourPunchDepts(ompal, [])).toEqual(LABOUR_DEPTS);
    expect(labourManageDepts(plain)).toEqual([]);
    expect(labourPunchDepts(plain, [{ user_id: "U2", department: "Floral" }])).toEqual(["Floral"]);
  });
  it("each page opens in the sidebar and on the page only when given", () => {
    const ims = src("IMS.jsx");
    expect(ims).toContain('(isAdmin || attPage("att_manage")) && { id: "manage", label: "Manage People" },');
    expect(ims).toContain('(canManageAtt || attPage("att_log")) && { id: "log", label: "Attendance Log" },');
    expect(ims).toContain('(isAdmin || attPage("att_location")) && { id: "location", label: "Manage Locations" },');
    const tab = src("AttendanceTab.jsx");
    expect(tab).toContain('const ATT_PAGE_OF = { manage: "att_manage", location: "att_location", log: "att_log" };');
    expect(tab).toContain(": adminOnlyView(normalisedView) ? (isAdmin || givenPage(normalisedView) ? normalisedView : null)");
    expect(tab).toContain(": (canManageAtt || givenPage(normalisedView) ? normalisedView : null);");
    expect(src("AttendanceAdminLog.jsx")).toContain('const isAdminUser = authUser?.role === "Admin" || authUser?.id === "u_admin" || hasAttPage(authUser, "att_log");');
  });
  it("Edit Access (a user's Change Perms and a role's) shows them as the Attendance row's sub-tabs", () => {
    const user = src("UserAccessModal.jsx");
    expect(user).toContain('{IMS_TABS.filter((t) => t.id !== "dashboard").map((t) => {');
    expect(user).toContain("subs={ATT_PAGES} rcSubs={granted.length === ATT_PAGES.length ? null : granted} allowEmptySubs");
    expect(user).toContain("onSetAll={() => setAttPages(ATT_PAGE_IDS)} onSetCustom={() => setAttPages([])} onToggleSub={togglePerm}");
    const role = src("RoleAccessModal.jsx");
    expect(role).toContain("subs={ATT_PAGES} rcSubs={granted.length === ATT_PAGES.length ? null : granted} allowEmptySubs");
    expect(role).toContain("!rolePermsNoAtt.length; // Attendance's own pages don't count");
  });
  it("Manage People: adding / deleting a staff login stays Admin-only (the user-admin edge function checks for Admin)", () => {
    const mp = src("AttendanceManagePanel.jsx");
    expect(mp).toContain('const canLogins = String(authUser?.role || "").toLowerCase() === "admin" || authUser?.id === "u_admin";');
    expect(mp).toContain('{canLogins && <button onClick={() => openAdd("staff")}');
    expect(mp).toContain('{!p.isAdmin && p.id !== authUser?.id && (p.kind === "labour" || canLogins) && (');
    expect(src("../../../supabase/functions/user-admin/index.ts")).toContain('!== "admin") return json({ error: "Admins only" }, 403);');
  });
});
