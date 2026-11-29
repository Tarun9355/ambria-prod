import { describe, it, expect, vi } from "vitest";

vi.mock("./supabase", () => ({ supabase: {} }));
const { usernameToEmail, deriveUsername } = await import("./auth.js");

describe("usernameToEmail", () => {
  it("a space typed at login is the underscore the account was made with", () => {
    expect(usernameToEmail("nem singh")).toBe("nem_singh@staff.ambria.app");
    expect(usernameToEmail("  Nem   Singh ")).toBe("nem_singh@staff.ambria.app");
    expect(usernameToEmail("nem_singh")).toBe("nem_singh@staff.ambria.app");
  });
  it("agrees with the username a new account is given from its name", () => {
    expect(usernameToEmail("Nem Singh")).toBe(usernameToEmail(deriveUsername("Nem Singh")));
  });
  it("other usernames are unchanged", () => {
    expect(usernameToEmail("Bhaskar")).toBe("bhaskar@staff.ambria.app");
  });
});
