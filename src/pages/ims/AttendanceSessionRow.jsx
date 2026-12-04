import { punchLocationLabel } from "../../lib/ims/attendance";
import { sessionMinutes, fmtMinutes } from "../../lib/ims/punchSessions";
import { IconPin, IconCamera, IconX } from "../../components/icons.jsx";

export const fmtTime = (iso) => { try { return new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }); } catch { return "—"; } };

// ── One person's In and Out on one row ── (owner ask 2026-12-04: "in out ek hi sath dikhao double entry mt kro") Staff attendance log,
// Daily view. x = a session from lib/ims/punchSessions pairPunches: { key, in, out }. The In's photo (or the Out's, when there is no
// In) leads; each punch keeps its own time, place, photo, edit and delete. Status: still In, Out, or Auto out.
function PunchActions({ p, what, onEdit, onDelete }) {
  return (
    <span className="inline-flex items-center gap-0.5 opacity-60 hover:opacity-100 focus-within:opacity-100 transition-opacity lg:opacity-0 lg:group-hover:opacity-100">
      <button type="button" onClick={() => onEdit(p)} aria-label={`Edit this punch ${what}`} title={`Edit punch ${what}`}
        className="w-7 h-7 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
      </button>
      <button type="button" onClick={() => onDelete(p)} aria-label={`Delete this punch ${what}`} title={`Delete punch ${what}`}
        className="w-7 h-7 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M6 6l1 14a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-14" /></svg>
      </button>
    </span>
  );
}

export default function AttendanceSessionRow({ x, isAdmin = false, onView, onEdit, onDelete }) {
  const lead = x.in || x.out;
  const stillIn = !!x.in && !x.out;
  const autoOut = !!x.out?.auto_closed;
  const statusTone = stillIn ? "bg-emerald-50 ring-emerald-200 text-emerald-800" : autoOut ? "bg-amber-50 ring-amber-200 text-amber-800" : "bg-gray-50 ring-gray-200 text-gray-700";
  const statusDot = stillIn ? "bg-emerald-500" : autoOut ? "bg-amber-500" : "bg-gray-400";
  const statusLabel = stillIn ? "In" : autoOut ? "Auto out" : "Out";
  const photoP = x.in?.photo ? x.in : x.out?.photo ? x.out : null;
  const mins = sessionMinutes(x);
  const inPlace = x.in ? punchLocationLabel(x.in) : "", outPlace = x.out ? punchLocationLabel(x.out) : "";
  return (
    <li className="group relative flex items-center gap-3 px-5 py-3 hover:bg-gray-50/70 transition-colors">
      <span aria-hidden="true" className={"absolute left-0 top-2 bottom-2 w-0.5 rounded-r transition-opacity duration-150 opacity-0 group-hover:opacity-100 " + statusDot} />
      {photoP ? (
        <button type="button" onClick={() => onView(photoP)} aria-label={`View punch photo: ${lead.user_name || "unnamed"}`} title="View photo"
          className="relative w-11 h-11 shrink-0 rounded-xl overflow-hidden bg-gray-100 ring-1 ring-gray-200 group-hover:ring-2 group-hover:ring-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-shadow">
          <img src={photoP.photo} alt="" className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105" />
          <span aria-hidden="true" className={"absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full ring-2 ring-white " + statusDot} />
        </button>
      ) : (
        <div title="No photo" className="relative w-11 h-11 shrink-0 rounded-xl bg-gray-100 text-gray-400 flex items-center justify-center">
          <IconCamera size={16} /><span className="sr-only">No photo</span>
          <span aria-hidden="true" className={"absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full ring-2 ring-white " + statusDot} />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-sm font-semibold text-gray-900 truncate">{lead.user_name || "—"}</span>
          <span className={"inline-flex items-center gap-1.5 shrink-0 rounded-full ring-1 px-2 py-0.5 text-[11px] font-semibold " + statusTone}>
            <span className={"w-1.5 h-1.5 rounded-full " + statusDot} aria-hidden="true" />{statusLabel}
          </span>
          {x.in?.quiz_passed === false && (
            <span className="hidden sm:inline-flex shrink-0 items-center gap-1 rounded-full ring-1 px-2 py-0.5 text-[11px] font-semibold bg-red-50 ring-red-200 text-red-700">
              <IconX size={10} /> Quiz failed
            </span>
          )}
        </div>
        <div className="mt-0.5 flex items-center gap-1 text-xs text-gray-500 min-w-0">
          <IconPin size={11} />
          <span className="truncate">{inPlace && outPlace && inPlace !== outPlace ? `In: ${inPlace} · Out: ${outPlace}` : (inPlace || outPlace)}</span>
        </div>
        {x.in?.quiz_passed === false && (
          <span className="sm:hidden mt-1 inline-flex items-center rounded-full ring-1 px-2 py-0.5 text-[11px] font-semibold bg-red-50 ring-red-200 text-red-700">Quiz failed</span>
        )}
      </div>
      {/* In → Out, each time with its own edit / delete; the time worked under it */}
      <div className="shrink-0 flex flex-col items-end gap-0.5">
        <div className="flex flex-wrap justify-end items-center gap-x-1.5 gap-y-0.5 text-sm font-semibold text-gray-800 tabular-nums tracking-tight">
          <span className="inline-flex items-center gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">In</span>
            {x.in ? <time dateTime={x.in.at}>{fmtTime(x.in.at)}</time> : <span className="text-gray-400 font-medium">—</span>}
            {isAdmin && x.in && <PunchActions p={x.in} what="in" onEdit={onEdit} onDelete={onDelete} />}
          </span>
          <span aria-hidden="true" className="text-gray-300">→</span>
          <span className="inline-flex items-center gap-1">
            <span className={"text-[10px] font-semibold uppercase tracking-wider " + (autoOut ? "text-amber-700" : "text-gray-500")}>{autoOut ? "Auto out" : "Out"}</span>
            {x.out ? <time dateTime={x.out.at}>{fmtTime(x.out.at)}</time> : <span className="text-emerald-700 font-medium text-xs">still in</span>}
            {isAdmin && x.out && <PunchActions p={x.out} what="out" onEdit={onEdit} onDelete={onDelete} />}
          </span>
        </div>
        {mins != null && <span className="text-[11px] text-gray-500 tabular-nums">{fmtMinutes(mins)} worked</span>}
      </div>
    </li>
  );
}
