import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { effectiveRolePerms } from "../../lib/ims/constants";

// A staff login made from Attendance → Manage People → Add staff, or from Users & Roles → Import, starts with its role's default
// permissions, as Users & Roles → Add user fills them (owner ask 2027-01-02). They used to start with none.
const manage = readFileSync(new URL("./AttendanceManagePanel.jsx", import.meta.url), "utf8");
const imp = readFileSync(new URL("./StaffImportModal.jsx", import.meta.url), "utf8");

describe("new staff logins take their role's default permissions", () => {
  it("Manage People → Add staff", () => {
    expect(manage).toContain("role: form.role, permissions: [...effectiveRolePerms(form.role, settings)],");
    expect(manage).not.toMatch(/createUser[^\n]*permissions: \[\]/);
  });
  it("Users & Roles → Import", () => {
    expect(imp).toContain("const rolePermsNow = [...effectiveRolePerms(role, settings)];");
    expect(imp).toContain("role, permissions: [...rolePermsNow],");
  });
  it("the role's saved Edit Access wins over the built-in defaults", () => {
    expect(effectiveRolePerms("Site Supervisor", { rolePerms: { "Site Supervisor": ["att_log"] } })).toEqual(["att_log"]);
    expect(effectiveRolePerms("Site Supervisor", { rolePerms: { "Site Supervisor": [] } })).toEqual([]);
  });
});
