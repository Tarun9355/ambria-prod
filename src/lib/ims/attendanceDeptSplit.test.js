import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { deptStaffSplit, donutArcs } from "./attendanceDeptSplit";

const depts = ["Furniture", "Floral", "Structure"];
const P = (user_id, type, at) => ({ user_id, type, at: `2027-01-01T${at}:00.000Z` });

describe("deptStaffSplit", () => {
  it("counts each person once under their primary department, Admin first, else Unassigned", () => {
    const rows = [
      P("a", "in", "09:00"), P("a", "out", "18:00"), // Floral, punched out
      P("b", "in", "09:10"),                          // Floral, still in
      P("c", "in", "09:20"),                          // two depts -> first known (Structure)
      P("d", "in", "09:30"),                          // admin, though they have a dept
      P("e", "in", "09:40"),                          // not on the roster
    ];
    const split = deptStaffSplit({
      rows, depts,
      deptByUserId: { a: ["Floral"], b: ["Floral"], c: ["Sales", "Structure"], d: ["Floral"] },
      isAdminByUserId: { d: true },
    });
    expect(split).toEqual([
      { dept: "Floral", staff: 2, inNow: 1 },
      { dept: "Structure", staff: 1, inNow: 1 },
      { dept: "Admin", staff: 1, inNow: 1 },
      { dept: "Unassigned", staff: 1, inNow: 1 },
    ]);
  });

  it("reads 'in now' off the person's latest punch, whatever the row order", () => {
    const rows = [P("a", "out", "18:00"), P("a", "in", "09:00")];
    expect(deptStaffSplit({ rows, depts, deptByUserId: { a: ["Furniture"] } })).toEqual([{ dept: "Furniture", staff: 1, inNow: 0 }]);
  });

  it("is empty with no rows", () => {
    expect(deptStaffSplit({ rows: [], depts })).toEqual([]);
    expect(deptStaffSplit({ rows: null, depts })).toEqual([]);
  });
});

describe("donutArcs", () => {
  it("shares add up to the whole, clockwise from 12 o'clock", () => {
    const arcs = donutArcs([3, 1], { cx: 50, cy: 50, r: 40, r0: 24 });
    expect(arcs.map((a) => a.share)).toEqual([0.75, 0.25]);
    expect(arcs[0].d.startsWith("M50 10A40 40 0 1 1")).toBe(true); // 270° -> large arc
    expect(arcs[1].d).toContain("A40 40 0 0 1 50 10");              // ends back at the top
  });

  it("draws a single value as a whole ring and skips zeros", () => {
    const [a, b] = donutArcs([5, 0], { cx: 0, cy: 0, r: 10, r0: 6 });
    expect(a.share).toBe(1);
    expect(a.d.match(/M/g)).toHaveLength(2);
    expect(b).toBeNull();
    expect(donutArcs([0, 0])).toEqual([null, null]);
  });
});

describe("Attendance Log wires the donut", () => {
  const src = readFileSync(new URL("../../pages/ims/AttendanceAdminLog.jsx", import.meta.url), "utf8");
  it("renders it in the Daily view off the search-narrowed rows, clicking sets the Department filter", () => {
    expect(src).toContain('import AttendanceDeptDonut from "./AttendanceDeptDonut.jsx"');
    expect(src).toMatch(/<AttendanceDeptDonut rows=\{searched\}/);
    expect(src).toMatch(/selected=\{dept\} onSelect=\{setDept\}/);
  });
  it("every department colour has a slice fill", () => {
    const block = src.slice(src.indexOf("const DEPT_SWATCH"), src.indexOf("const deptSwatch"));
    const lines = block.split("\n").filter((l) => l.includes("dot:"));
    expect(lines.length).toBeGreaterThanOrEqual(11);
    lines.forEach((l) => expect(l).toMatch(/fill: "fill-[a-z]+-\d+"/));
  });
});
