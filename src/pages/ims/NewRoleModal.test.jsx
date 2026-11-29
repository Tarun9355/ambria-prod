import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import NewRoleModal from "./NewRoleModal.jsx";

describe("NewRoleModal", () => {
  it("is the app's own dialog with a name field and Create", () => {
    const html = renderToStaticMarkup(<NewRoleModal open onClose={() => {}} existingRoles={["Sales"]} onCreate={() => {}} />);
    expect(html).toContain("Create role");
    expect(html).toContain('id="new-role-name"');
    expect(html).toContain("Manage Access");
  });
  it("renders nothing when closed", () => {
    expect(renderToStaticMarkup(<NewRoleModal open={false} onClose={() => {}} onCreate={() => {}} />)).toBe("");
  });
});
