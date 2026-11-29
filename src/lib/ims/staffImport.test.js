import { describe, it, expect } from "vitest";
import { parseCsv, deptsForCategory, latinName, generatePassword, planStaffImport, staffRoleSettings, credentialsCsv, STAFF_ROLE, planLabourImport } from "./staffImport.js";

const SHEET = "﻿Category,Sub_Category,S_No,Name,Mobile,Email\r\n"
  + "Tailor,fabric,1,Kripashankar (कृपाशंकर),9005061885,k@gmail.com\r\n"
  + "Tent,tenting ,1,Basant Bengali (बंसन्त बंगाली),8810672257,\r\n"
  + "Florist,floral,1,Sunil (सुनील),7065441990,\r\n"
  + "Florist,Florist,2,sunil,,\r\n"
  + "ADD,ADD Senior,1,Mohit Senior (मोहित सीनियर),9000000001,\r\n"
  + "Carpenter,Welder (वेल्डर),1,Rahul Welder,9000000002,\r\n"
  + "Carpenter,Carpenter,2,Jitendra,9999760816,\r\n"
  + "Painter,Painter,1,\"Sharma, Manoj\",9000000003,\r\n"
  + "\"tenting , structure\",\"tenting , structure\",1,Akhilesh ,8882800214,\r\n"
  + "\"tenting , structure\",\"tenting , structure\",2,Shivam ,8882800214,\r\n"
  + "Light,Light,1,Kapil,9000000004,\r\n"
  + "transport,transport,1,Santosh,9389750485,\r\n"
  + "Tailor,fabric,2,Santosh,8976152651,\r\n"
  + "Misc,Cook,1,Ramu,9000000005,\r\n"
  + ",,,,,\r\n";

describe("parseCsv", () => {
  it("reads the sheet: BOM, CRLF, quoted commas, blank rows", () => {
    const rows = parseCsv(SHEET);
    expect(rows).toHaveLength(14);
    expect(rows[0].Name).toBe("Kripashankar (कृपाशंकर)");
    expect(rows[7].Name).toBe("Sharma, Manoj");
    expect(rows[8].Category).toBe("tenting , structure");
  });
  it("handles escaped quotes and an empty file", () => {
    expect(parseCsv('a,b\n"say ""hi""",2')).toEqual([{ a: 'say "hi"', b: "2" }]);
    expect(parseCsv("")).toEqual([]);
  });
});

describe("deptsForCategory (owner's mapping)", () => {
  it.each([
    ["fabric", "Tailor", ["Fabric"]], ["tenting ", "Tent", ["Tenting"]], ["floral", "Florist", ["Floral"]], ["Florist", "Florist", ["Floral"]],
    ["floral", "FNR", ["Floral"]], ["ADD", "ADD", ["ADD"]], ["ADD Senior", "ADD", ["ADD"]], ["Carpenter", "Carpenter", ["Furniture"]],
    ["Welder (वेल्डर)", "Carpenter", ["Structure"]], ["Painter", "Painter", ["Furniture"]], ["tenting , structure", "", ["Tenting", "Structure"]],
    ["Light", "Light", ["Lighting"]], ["transport", "transport", ["Transport"]],
  ])("%s / %s", (sub, cat, want) => expect(deptsForCategory(sub, cat)).toEqual(want));
  it("unknown is null; a word merely containing 'add' is not ADD", () => {
    expect(deptsForCategory("Cook", "Misc")).toBe(null);
    expect(deptsForCategory("ladder man", "")).toBe(null);
    expect(deptsForCategory("", "Light")).toEqual(["Lighting"]); // falls back to the category
  });
});

describe("planStaffImport", () => {
  const plan = planStaffImport(parseCsv(SHEET), [{ id: "u1", username: "kapil", name: "Kapil Old", phone: "+91 90000 00004" }]);
  const byName = (n) => plan.find((r) => r.name.startsWith(n));

  it("puts each person in their department with a unique username", () => {
    expect(byName("Kripashankar")).toMatchObject({ status: "new", username: "kripashankar", departments: ["Fabric"], phone: "9005061885" });
    expect(byName("Mohit Senior")).toMatchObject({ username: "mohit_senior", departments: ["ADD"] });
    expect(byName("Rahul Welder").departments).toEqual(["Structure"]);
    expect(byName("Akhilesh").departments).toEqual(["Tenting", "Structure"]);
    const santoshes = plan.filter((r) => r.name === "Santosh").map((r) => r.username);
    expect(santoshes).toEqual(["santosh", "santosh2"]);
    expect(byName("Sharma, Manoj").username).toBe("sharma_manoj");
  });
  it("skips the same person listed again without a phone, and a phone that is already a user", () => {
    expect(plan.find((r) => r.name === "sunil")).toMatchObject({ status: "skip" });
    expect(byName("Sunil (")).toMatchObject({ status: "new", username: "sunil" });
    expect(byName("Kapil")).toMatchObject({ status: "skip", reason: "Already a user (Kapil Old)" });
  });
  it("flags, but still imports, an unknown department and a shared phone", () => {
    expect(byName("Ramu")).toMatchObject({ status: "new", departments: [] });
    expect(byName("Ramu").warning).toMatch(/Department not recognised/);
    expect(byName("Shivam").warning).toMatch(/Same phone/);
    expect(byName("Akhilesh").warning).toMatch(/Same phone/);
  });
  it("never reuses an existing username", () => {
    const p = planStaffImport([{ Name: "Kapil", Sub_Category: "Light", Mobile: "9111111111" }], [{ username: "kapil", phone: "" }]);
    expect(p[0].username).toBe("kapil2");
  });
});

describe("helpers", () => {
  it("latinName keeps only the Latin part", () => {
    expect(latinName("Deena Nath (दीना नाथ)")).toBe("Deena Nath");
  });
  it("generatePassword is readable, from the Latin name", () => {
    expect(generatePassword("Kripashankar (कृपाशंकर)", () => 0)).toBe("Kripa-AAAA");
    expect(generatePassword("", () => 0)).toBe("User-AAAA");
  });
  it("staffRoleSettings adds the Labour role opening only Attendance, once", () => {
    const s = staffRoleSettings({ rolesList: ["Admin", "Sales"], roleTabs: { Sales: { tabs: [] } } }, []);
    expect(s.rolesList).toEqual(["Admin", "Sales", STAFF_ROLE]);
    expect(s.roleTabs[STAFF_ROLE]).toEqual({ tabs: ["dashboard"], subTabs: {} });
    expect(s.roleTabs.Sales).toEqual({ tabs: [] });
    expect(staffRoleSettings({ rolesList: ["Labour"], roleTabs: { Labour: { tabs: ["x"] } } }, [])).toBe(null);
    expect(staffRoleSettings({}, ["Admin"]).rolesList).toEqual(["Admin", STAFF_ROLE]);
  });
  it("credentialsCsv escapes and keeps Hindi (BOM)", () => {
    const csv = credentialsCsv([{ name: "Sharma, Manoj (मनोज)", username: "sharma_manoj", password: "Sharm-AB23", phone: "9", departments: ["Furniture"], result: "Created" }]);
    expect(csv.startsWith("﻿Name,Username,Password")).toBe(true);
    expect(csv).toContain('"Sharma, Manoj (मनोज)",sharma_manoj,Sharm-AB23,9,Furniture,Created');
  });
});

describe("planLabourImport (the labour roster - no logins)", () => {
  const existing = [{ name: "Kapil", phone: "9000000004", department: "Lighting", active: true }, { name: "Old Guy", phone: "9000000005", department: "Floral", active: false }];
  const plan = planLabourImport(parseCsv(SHEET), existing);
  const rowsOf = (n) => plan.filter((r) => r.name.startsWith(n));

  it("one row per department: a tenting + structure person is on both lists", () => {
    expect(rowsOf("Akhilesh").map((r) => [r.department, r.status])).toEqual([["Tenting", "new"], ["Structure", "new"]]);
    expect(rowsOf("Kripashankar")).toEqual([expect.objectContaining({ department: "Fabric", status: "new", phone: "9005061885" })]);
    expect(rowsOf("Mohit Senior")[0].department).toBe("ADD");
    expect(rowsOf("Rahul Welder")[0].department).toBe("Structure");
    expect(rowsOf("Jitendra")[0].department).toBe("Furniture");
  });
  it("skips: already on that department's list, listed again without a phone, unknown department", () => {
    expect(rowsOf("Kapil")[0]).toMatchObject({ status: "skip", reason: "Already on the Lighting list" });
    expect(plan.find((r) => r.name === "sunil")).toMatchObject({ status: "skip" });
    expect(rowsOf("Ramu")[0]).toMatchObject({ status: "skip" });
    expect(rowsOf("Ramu")[0].reason).toMatch(/Department not recognised/);
  });
  it("an inactive (removed) labour does not block adding them again", () => {
    const p = planLabourImport([{ Name: "Old Guy", Sub_Category: "floral", Mobile: "9000000005" }], existing);
    expect(p[0].status).toBe("new");
  });
  it("same name, no phone, already on the list: skipped; on another department's list: added", () => {
    const ex = [{ name: "Munna", phone: null, department: "Tenting", active: true }];
    const p = planLabourImport([{ Name: "Munna", Sub_Category: "tenting , structure", Mobile: "" }], ex);
    expect(p.map((r) => [r.department, r.status])).toEqual([["Tenting", "skip"], ["Structure", "new"]]);
  });
});

describe("first-name login style (drivers, owner ask 2026-11-29)", () => {
  it("username is the first name, password first name + 123", async () => {
    const { planStaffImport, simplePassword, firstName } = await import("./staffImport.js");
    const rows = [
      { Category: "transport", Sub_Category: "transport", Name: "rahman mansuri", Mobile: "9667654982" },
      { Category: "transport", Sub_Category: "transport", Name: "Santosh (संतोष)", Mobile: "9389750485" },
      { Category: "transport", Sub_Category: "transport", Name: "ram", Mobile: "9000000001" },
    ];
    const plan = planStaffImport(rows, [{ username: "ram", phone: "" }, { username: "rahman", phone: "" }], { usernameFrom: "first" });
    // a taken first name falls back to the full name; with no more name to use, a number
    expect(plan.map((r) => r.username)).toEqual(["rahman_mansuri", "santosh", "ram2"]);
    expect(simplePassword("rahman mansuri")).toBe("rahman123");
    expect(plan.every((r) => r.departments.includes("Transport"))).toBe(true);
    expect(firstName("rahman mansuri")).toBe("rahman");
    expect(simplePassword("ram")).toBe("ram123");
    expect(simplePassword("Santosh (संतोष)")).toBe("santosh123");
  });
});

describe("picked people get their username first", () => {
  it("the driver Santosh is 'santosh' when he is the one picked, though a florist Santosh is above him", () => {
    const rows = [
      { Category: "Florist", Sub_Category: "floral", Name: "Santosh", Mobile: "9000000002" },
      { Category: "transport", Sub_Category: "transport", Name: "Santosh (संतोष)", Mobile: "9389750485" },
    ];
    const plan = planStaffImport(rows, [], { usernameFrom: "first", first: new Set([3]) });
    expect(plan.map((r) => r.username)).toEqual(["santosh2", "santosh"]);
    expect(planStaffImport(rows, []).map((r) => r.username)).toEqual(["santosh", "santosh2"]);
  });
});
