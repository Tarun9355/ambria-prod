import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import AttendanceSessionRow, { fmtTime } from "./AttendanceSessionRow.jsx";
import { pairPunches } from "../../lib/ims/punchSessions.js";

// Owner ask 2026-12-04: the Staff attendance log shows a person's In and Out on ONE row. Rendered for real (react-dom/server).
const P = (id, type, hhmm, extra = {}) => ({ id, user_id: "raja", user_name: "raja", type, at: `2026-12-04T${hhmm}:00+05:30`, ...extra });
const html = (x, isAdmin = true) => renderToStaticMarkup(<AttendanceSessionRow x={x} isAdmin={isAdmin} onView={() => {}} onEdit={() => {}} onDelete={() => {}} />);
const text = (h) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("Staff attendance log row", () => {
  it("raja In 09:37 + Out 09:38 → one row: Out status, both times, 1m worked, In photo", () => {
    const [x, ...rest] = pairPunches([P(1, "in", "09:37", { photo: "in.jpg" }), P(2, "out", "09:38", { photo: "out.jpg" })]);
    expect(rest).toHaveLength(0);
    const h = html(x), t = text(h);
    expect(t).toContain("raja Out");
    expect(t).toContain(`In ${fmtTime(x.in.at)} → Out ${fmtTime(x.out.at)}`);
    expect(t).toContain("1m worked");
    expect(h).toContain('src="in.jpg"');
    expect(h.match(/<li[\s>]/g)).toHaveLength(1);
    expect(h).toContain('aria-label="Edit this punch in"');
    expect(h).toContain('aria-label="Delete this punch out"');
  });
  it("still in: green In status, 'still in', no time worked", () => {
    const [x] = pairPunches([P(1, "in", "00:14")]);
    const t = text(html(x));
    expect(t).toContain("raja In");
    expect(t).toContain("still in");
    expect(t).not.toContain("worked");
  });
  it("auto punched out reads Auto out; an Out with no In shows a dash for In", () => {
    const [a] = pairPunches([P(1, "in", "09:00"), P(2, "out", "21:00", { auto_closed: true })]);
    expect(text(html(a))).toContain("Auto out");
    expect(text(html(a))).toContain("12h 00m worked");
    const [b] = pairPunches([P(3, "out", "08:00")]);
    expect(text(html(b))).toMatch(/In — → Out/);
  });
  it("not an admin: no edit / delete buttons", () => {
    const [x] = pairPunches([P(1, "in", "09:37"), P(2, "out", "09:38")]);
    expect(html(x, false)).not.toContain("Edit this punch");
  });
});
