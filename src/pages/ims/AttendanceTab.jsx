import AttendanceManagePanel from "./AttendanceManagePanel.jsx";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { uploadToStorage, compressPunchPhoto, STORAGE_FOLDERS } from "../../lib/storage";
import { checkFaceInPhoto, watchFaceInVideo } from "../../lib/faceCheck";
import {
  todayStr, newPunchId, fetchDayPunches, insertPunch, currentState, gradeQuiz, attendanceQuizDept,
  fetchMonthPunches, groupPunchesByDate, dayHours, dayStatus, punchLabel, punchLocationLabel,
  getCurrentCoords, resolvePunchLocation, reverseGeocode, geolocationPermissionState, getCoordsError,
} from "../../lib/ims/attendance";
import AttendanceVideoPlayer, { extractYouTubeId } from "./AttendanceVideoPlayer.jsx";
import AttendanceAdminLog from "./AttendanceAdminLog.jsx";
import QuizSetupPanel from "./QuizSetupPanel.jsx";
import AttendanceLocationsPanel from "./AttendanceLocationsPanel.jsx";
import LabourPunchPanel from "./LabourPunchPanel.jsx";
import LabourAdminLog from "./LabourAdminLog.jsx";
import { labourPunchDepts, labourGrantDepts } from "../../lib/ims/labourAttendance";
import { isAttendanceManager, userDepartments } from "../../lib/ims/deptClassify";
import { hasAttPage } from "../../lib/ims/constants";
import {
  IconHourglass, IconPlay, IconStop, IconClipboard, IconPin,
  IconCamera, IconClipboardCheck, IconX, IconArrowRight, IconChevron, IconClock, IconCheck, IconGear,
} from "../../components/icons.jsx";

// ═══════════════════════════════════════════════════════════════════════════
// ATTENDANCE — punch IN: watch a training video first (no skipping ahead, see
// AttendanceVideoPlayer.jsx), then a short quiz on it if one's set, and only THEN
// does the photo step appear — the photo is what actually punches you in, gated
// on the on-device face check. Punch OUT skips straight to that same photo step;
// the briefing belongs to arriving, not leaving.
//
// The video + quiz shown are the puncher's own BUILD DEPARTMENT's, set by an admin
// in the Quiz Setup tab (QuizSetupTab.jsx) — see attendanceQuizDept in lib/ims/
// attendance.js for exactly which users get one (and which don't).
//
// See src/lib/faceCheck.js for exactly what "verified" does and doesn't catch, and
// supabase/migrations/030_attendance.sql for why this is an append-only event log
// rather than one mutable row per user per day.
//
// ── LAYOUT (owner-requested, matching a reference dashboard mockup) ──
// A wide two-column page on desktop — today's punch timeline on the left, this
// month's stat cards + calendar on the right — stacking to one column on narrow
// screens. The reference's own "Present / Incomplete / Hours" cards are captioned
// as a live company-wide "today" dashboard (a bigger, separate feature this app
// doesn't have); the numbers here are the real thing this page already computes —
// this account's own punches for the month — so the subtitles say that honestly
// instead of copying captions that would describe data this doesn't have.
// ═══════════════════════════════════════════════════════════════════════════

const fmtTime = (iso) => { try { return new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }); } catch { return "—"; } };
// Hours as "7h 05m" ("45m" under an hour).
const fmtDur = (h) => {
  const m = Math.max(0, Math.round((Number(h) || 0) * 60));
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
};

export default function AttendanceTab({ authUser, settings, setSettings, users, setUsers, view, setView, myLabourAccess = [], reloadLabourAccess }) {
  const isAdmin = (authUser?.role || "").toLowerCase() === "admin" || authUser?.id === "u_admin";
  // null when this user has no single matching build department — same as no video configured
  // (see attendanceQuizDept's own comment for exactly who that covers).
  const myQuizDept = attendanceQuizDept(authUser);
  const myTraining = (myQuizDept && settings?.attendanceTrainingByDept?.[myQuizDept]) || { videoUrl: "", questions: [] };
  const [dayPunches, setDayPunches] = useState([]);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [flow, setFlow] = useState(null);
  // null | "labour" | "quiz" | "log" | "labourlog" | "location" — which sub-view has taken over the
  // page. Owned by IMS.jsx, because the sub-views are picked from the sidebar (Attendance's
  // sub-items) rather than a link row on this page. "labour" needs labour-punch access; the rest
  // are Admin-only — anything this user may not open falls back to the punch screen.
  const canLabourPunch = labourPunchDepts(authUser, myLabourAccess).length > 0 || labourGrantDepts(authUser).length > 0; // or just "Who can punch labours"
  // Non-Admin dept heads / supervisors see Quiz Setup / Attendance Log scoped to their own dept
  // (owner ask 2026-11-28). Manage People + Manage Locations stay Admin-only here. "labourlog" is
  // a legacy id from when Staff Log and Labour Log were two sidebar items — normalise it onto "log"
  // (the merged shell) and preselect its Labour tab via sessionStorage so an old deep link lands on
  // the right pane instead of a blank page.
  const canManageAtt = isAttendanceManager(authUser);
  // each page can also be given on its own in Users & Roles' Edit Access (owner ask 2027-01-01)
  const ATT_PAGE_OF = { manage: "att_manage", location: "att_location", log: "att_log" };
  const givenPage = (v) => !!ATT_PAGE_OF[v] && hasAttPage(authUser, ATT_PAGE_OF[v]);
  const adminOnlyView = (v) => v === "manage" || v === "location";
  let normalisedView = view;
  if (view === "labourlog") {
    try { sessionStorage.setItem("attendanceLogKind", "labour"); } catch { /* ignore */ }
    normalisedView = "log";
  }
  const adminView = !normalisedView ? null
    : normalisedView === "labour" ? (canLabourPunch ? normalisedView : null)
    : adminOnlyView(normalisedView) ? (isAdmin || givenPage(normalisedView) ? normalisedView : null)
    : (canManageAtt || givenPage(normalisedView) ? normalisedView : null);
  const setAdminView = (v) => setView?.(v);
  // Mobile only — collapsed by default so the phone view opens on the stat cards + calendar, not
  // a long scrolling list of today's punches; desktop always shows it expanded regardless (see the
  // "hidden lg:block" pairing below, the standard Tailwind way to make a collapse mobile-only).
  const [todayOpen, setTodayOpen] = useState(false);
  // "My details" drawer — gear icon on the greeting card opens the month calendar + personal
  // attendance details on demand (owner ask 2026-11-28). Calendar still stays out of the home
  // layout until the day's first punch; this gives the user a way to pull it up any time.
  const [detailsOpen, setDetailsOpen] = useState(false);
  useEffect(() => {
    if (!detailsOpen) return;
    const onKey = (e) => { if (e.key === "Escape") setDetailsOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detailsOpen]);
  const savingRef = useRef(false);
  // The clock the page reads (greeting, "worked today", the open session's length) - a minute is its finest step.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  // Prewarm the browser's geolocation once when My Attendance opens, so a fast punch-out doesn't
  // have to wait on a cold GPS wake-up inside the saving step (LabourPunchPanel already does this
  // for its own flow, line 110 there). Also tracks WHY the position failed when it does — a phone
  // user reporting "Location unavailable aayi" was almost always a denied permission, not a GPS
  // outage, and the UI should tell them exactly that instead of a generic "unavailable".
  const [geoBlocked, setGeoBlocked] = useState(false);   // permission is denied (confirmed, not a prompt)
  const [geoReason, setGeoReason] = useState("");        // "denied" | "unavailable" | "timeout" | "unsupported"
  useEffect(() => {
    let active = true;
    // Any surprise here — a browser without navigator.permissions, a mobile webview that throws on
    // query, an await rejection — MUST NOT bring the My-Attendance screen down. Owner saw a white
    // screen on a phone after the permission-detection landed; the earlier try/catch inside
    // geolocationPermissionState() did not guard the whole chain. This outer try/catch is the
    // backstop: geolocation UX is fail-open the whole way through this flow.
    (async () => {
      try {
        const state = await geolocationPermissionState();
        if (!active) return;
        if (state === "denied" || state === "unsupported") {
          setGeoBlocked(true);
          setGeoReason(state);
          return;
        }
        await getCurrentCoords();
        if (!active) return;
        const err = getCoordsError();
        if (err === "denied" || err === "unsupported") { setGeoBlocked(true); setGeoReason(err); }
        else if (err) setGeoReason(err);
      } catch {
        // swallowed intentionally — see comment above
      }
    })();
    return () => { active = false; };
  }, []);

  // ── Live camera (photo step) ──
  // `<input capture>` only launches a camera on mobile — desktop Chrome/Edge on Windows just
  // opens a plain file picker, which is what sent the owner to File Explorer instead of a photo.
  // getUserMedia is the one API that actually opens a live camera on desktop too, so this is a
  // real in-page camera with a "Take Photo" button, not a file-picker trigger. The file input
  // stays as a fallback for when the camera API is missing or permission is denied.
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [cameraError, setCameraError] = useState("");
  const [videoReady, setVideoReady] = useState(false);
  const showLiveCamera = flow?.step === "photo" && !flow.photoDataUrl && !flow.checking && !cameraError;

  useEffect(() => {
    if (!showLiveCamera) return;
    let cancelled = false;
    setVideoReady(false);
    if (!navigator.mediaDevices?.getUserMedia) { setCameraError("unsupported"); return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false })
      .then((stream) => {
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
      })
      .catch((err) => { if (!cancelled) setCameraError(err?.name === "NotAllowedError" ? "denied" : "unsupported"); });
    // Runs on every step change too (not just open/close) — that's what makes "retake" restart
    // the camera: failing the face check clears photoDataUrl, showLiveCamera goes true again.
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [showLiveCamera]);

  // Live face presence, polled off the video feed — purely to colour the oval and gate the Take
  // Photo button. The real gate (checkFaceInPhoto) still runs once on the actual captured frame;
  // this loop just stops someone tapping the shutter at a phone pointed at the ceiling.
  const [faceInOval, setFaceInOval] = useState(false);
  useEffect(() => {
    if (!showLiveCamera || !videoReady) { setFaceInOval(false); return; }
    const stop = watchFaceInVideo(videoRef.current, setFaceInOval);
    return () => { stop(); setFaceInOval(false); };
  }, [showLiveCamera, videoReady]);

  function capturePhoto() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !faceInOval) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d").drawImage(video, 0, 0);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    canvas.toBlob((blob) => {
      if (!blob) return;
      runCapturedPhoto(new File([blob], "punch.jpg", { type: "image/jpeg" }), canvas.toDataURL("image/jpeg", 0.9));
    }, "image/jpeg", 0.9);
  }

  useEffect(() => {
    if (!authUser?.id) { setLoadingStatus(false); return; }
    let active = true;
    setLoadingStatus(true);
    fetchDayPunches(authUser.id, todayStr())
      .then((rows) => { if (active) { setDayPunches(rows); setLoadError(""); } })
      .catch((e) => { if (active) setLoadError(e.message || "Couldn't load today's attendance"); })
      .finally(() => { if (active) setLoadingStatus(false); });
    return () => { active = false; };
  }, [authUser?.id]);

  // Esc + backdrop-scroll-lock while the flow is open. Bound once per open/close, not per state
  // tick inside it (flow is a new object on every step change) — a ref carries the live step so
  // the listener still knows not to let Esc cancel a save in flight.
  const flowRef = useRef(flow);
  flowRef.current = flow;
  useEffect(() => {
    if (!flow) return;
    const onKey = (e) => { if (e.key === "Escape" && flowRef.current?.step !== "saving") setFlow(null); };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prevOverflow; window.removeEventListener("keydown", onKey); };
    // eslint-disable-next-line -- react-hooks/exhaustive-deps is stubbed repo-wide (see CLAUDE.md); intentionally keyed on open/close only
  }, [Boolean(flow)]);

  function startPunch(type) {
    const gated = type === "in"; // the briefing runs on every punch-in, not just the day's first
    const questions = gated ? (myTraining.questions || []) : [];
    // no briefing video set for the department: no Briefing step at all - straight to the quiz if one is set, else the camera
    // (owner ask 2026-11-29: "video nahi hai toh user ko direct camera open kro")
    const withVideo = gated && !!extractYouTubeId(myTraining.videoUrl);
    setFlow({
      type,
      // Punch-in watches the briefing FIRST, then takes the photo — the photo is what actually
      // punches you in, and it only appears once the video (and quiz, if any) are done. Punch-out
      // never has a briefing, so it goes straight to the photo, same as before.
      step: withVideo ? "video" : gated && questions.length ? "quiz" : "photo",
      photoFile: null,
      photoDataUrl: null,
      checking: false,
      failMsg: "",
      needsTraining: gated && (withVideo || questions.length > 0),
      withVideo,
      videoDone: false,
      videoBroken: false,
      videoRetryNote: false,
      questions,
      answers: {},
      quizWrong: null,
      quizAttempts: 0,
      // Trivially "passed" when the gate applies but nothing was configured to answer — the
      // video-watch requirement still applies on its own either way.
      quizPassed: gated && questions.length === 0 ? true : null,
      saveError: "",
      // Filled in below, whenever the browser resolves it — captured in parallel with whatever
      // step is showing (video/quiz/photo) rather than making the punch wait on it, and never
      // blocking anything if it's denied or unavailable (same fail-open principle as the camera).
      lat: null,
      lng: null,
    });
    getCurrentCoords().then((coords) => {
      setFlow((f) => f && ({ ...f, lat: coords?.lat ?? null, lng: coords?.lng ?? null }));
    });
  }

  // Shared by both capture paths: the live camera's captured frame and the fallback file input.
  // The photo is always the LAST step now (the briefing, if any, already ran before this), so a
  // pass here always moves straight to saving.
  async function runCapturedPhoto(file, dataUrl) {
    setFlow((f) => f && ({ ...f, photoFile: file, photoDataUrl: dataUrl, checking: true, failMsg: "" }));
    const res = await checkFaceInPhoto(dataUrl);
    setFlow((f) => {
      if (!f) return f; // flow was cancelled while the check was running
      if (!res.ok) return { ...f, checking: false, failMsg: res.reason, photoDataUrl: null, photoFile: null };
      return { ...f, checking: false, step: "saving" };
    });
  }

  function handleFile(e) {
    const file = e.target.files?.[0];
    e.target.value = ""; // so picking the same photo again after a retake still fires onChange
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => runCapturedPhoto(file, ev.target.result);
    reader.readAsDataURL(file);
  }

  function submitQuiz() {
    setFlow((f) => {
      if (!f) return f;
      const { passed, wrongIds } = gradeQuiz(f.questions, f.answers);
      if (passed) return { ...f, step: "photo", quizWrong: null, quizPassed: true };
      const attempts = (f.quizAttempts || 0) + 1;
      // Two wrong tries and it's back to the video, not a third shot at the same questions —
      // a wrong answer twice in a row means the briefing didn't land, not a typo.
      if (attempts >= 2 && f.withVideo) {
        return { ...f, step: "video", videoDone: false, videoRetryNote: true, answers: {}, quizWrong: null, quizAttempts: 0 };
      }
      return { ...f, quizWrong: wrongIds, quizAttempts: attempts };
    });
  }

  // The actual save: one shot, guarded so a re-render of the "saving" step (or React 19 running
  // an effect twice) can't fire it a second time and insert two rows for one punch.
  useEffect(() => {
    if (!flow || flow.step !== "saving" || savingRef.current) return;
    savingRef.current = true;
    (async () => {
      try {
        // A fast punch-out (no video/quiz to sit through) can reach "saving" before the browser's
        // geolocation call resolves — give it up to 10s of grace rather than saving with no
        // position just because this particular punch happened to be quick. 3s used to be the
        // cap here but cold-GPS wake-ups on phones routinely resolve in 5-8s; the lower cap made
        // roughly every fast punch-out save with "Location unavailable" (owner ask 2026-11-28).
        // Still never blocks indefinitely: past 10s it saves with whatever's there, same fail-open
        // rule as everywhere else in this flow, matched to the browser's own 10s timeout upstream.
        for (let waited = 0; flowRef.current?.lat == null && waited < 10000; waited += 150) {
          await new Promise((r) => setTimeout(r, 150));
        }
        const liveFlow = flowRef.current || flow;
        const resolvedLoc = resolvePunchLocation(settings?.attendanceLocations, liveFlow.lat, liveFlow.lng);
        // Outside every named location's 300m radius (but a real position WAS captured) — look up
        // an actual place name instead of leaving this punch as a bare "Unknown location".
        let locationName = resolvedLoc?.name || null;
        if (!locationName && liveFlow.lat != null && liveFlow.lng != null) {
          locationName = await reverseGeocode(liveFlow.lat, liveFlow.lng);
        }

        const compressed = await compressPunchPhoto(flow.photoFile);
        const photo = await uploadToStorage(compressed, STORAGE_FOLDERS.ATTENDANCE);
        const saved = await insertPunch({
          id: newPunchId(),
          user_id: authUser.id,
          user_name: authUser.name || authUser.username || "",
          type: flow.type,
          at: new Date().toISOString(),
          date: todayStr(),
          photo,
          verified: true, // "saving" is only reached after the face check passed (or failed open — see faceCheck.js)
          quiz_passed: flow.quizPassed,
          quiz_answers: flow.needsTraining && flow.questions.length ? flow.answers : null,
          lat: liveFlow.lat,
          lng: liveFlow.lng,
          location_name: locationName,
        });
        setDayPunches((prev) => [...prev, saved]);
        setFlow(null);
      } catch (err) {
        setFlow((f) => f && ({ ...f, step: "error", saveError: err.message || "Couldn't save the punch" }));
      } finally {
        savingRef.current = false;
      }
    })();
    // eslint-disable-next-line -- see the note above the Esc effect
  }, [flow?.step]);

  if (!authUser) return <div className="text-center text-gray-500 py-20">Sign in to use Attendance.</div>;

  const state = currentState(dayPunches);
  const lastPunch = dayPunches[dayPunches.length - 1];
  const hasVideo = !!extractYouTubeId(myTraining.videoUrl);
  // Worked today, ticking while punched in: the closed sessions plus the open one so far.
  const openSince = state === "in" && lastPunch ? new Date(lastPunch.at).getTime() : null;
  const workedToday = dayHours(dayPunches) + (openSince ? Math.max(0, now - openSince) / 3600000 : 0);
  const firstIn = dayPunches.find((p) => p.type === "in");
  const lastOut = state === "out" ? [...dayPunches].reverse().find((p) => p.type === "out") : null;
  const hour = new Date(now).getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const firstName = String(authUser.name || authUser.username || "").trim().split(/\s+/)[0];
  // What the button will ask for, said before it is pressed: punch-in runs the briefing first.
  const inSteps = [hasVideo && "watch the briefing", myTraining.questions?.length > 0 && "answer a short quiz", "take a selfie"].filter(Boolean);
  const nextHint = state === "in" ? "A selfie punches you out."
    : `You'll ${inSteps.length > 1 ? inSteps.slice(0, -1).join(", ") + " and " + inSteps[inSteps.length - 1] : inSteps[0]}.`;

  return (
    // On an admin sub-view the outer wrapper drops its mx-auto so the view can hug the left of
    // the viewport instead of centring inside a 6xl shell — Labour Punch (Admin) wants two
    // columns at max-w-7xl and the centred cap used to clip the roster on the left half of a
    // wide screen (owner ask 2026-11-28: "left mai shift kro thoda"). The My Attendance screen
    // keeps its centred shell.
    <div className={"space-y-5 " + (adminView ? "" : "max-w-7xl mx-auto px-4 sm:px-6 lg:px-8")}>
      {/* The sub-views (Labour Punch, Quiz Setup, Staff Log, Labour Log, Manage Locations) are picked
          from the sidebar — Attendance's sub-items (IMS.jsx). Each is a full takeover of this page;
          the Back button returns to the punch screen. */}
      {!adminView && (
        <>
          {/* ── TODAY ──
              Left: where the day stands - greeting, status, the day drawn to scale and its three times.
              Right: the one action (Fitts: big, fixed place, full width on a phone) with the current time and
              what pressing it will ask for, step by step (no surprise on the way in). Only the button is loud. */}
          <section aria-label="Today" className="rounded-2xl bg-white ring-1 ring-gray-200/70 shadow-sm overflow-hidden">
            <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_320px]">
              <div className="relative p-5 sm:p-7 min-w-0">
                {/* Gear in the top-right corner opens the user's full attendance details (month
                    calendar, hours, incomplete days) in a dedicated drawer — the home layout
                    stays uncluttered, the details are one tap away when the user wants them. */}
                <button
                  type="button"
                  onClick={() => setDetailsOpen(true)}
                  aria-label="Open my attendance details"
                  title="My attendance details"
                  className="absolute top-3 right-3 sm:top-4 sm:right-4 w-9 h-9 rounded-xl text-gray-500 bg-white/0 hover:bg-gray-100 hover:text-gray-900 flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
                  <IconGear size={16} />
                </button>
                <p className="text-sm text-gray-500 pr-10">{new Date(now).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
                <h2 className="mt-1 text-2xl sm:text-[28px] leading-tight font-semibold tracking-tight text-gray-900 truncate">{greeting}{firstName ? `, ${firstName}` : ""}</h2>
                <div className="mt-3 min-h-7" aria-live="polite">
                  {loadingStatus ? (
                    <span className="inline-flex items-center gap-2 text-sm text-gray-500">
                      <span className="w-3.5 h-3.5 rounded-full border-2 border-gray-300 border-t-blue-600 animate-spin" aria-hidden="true" />
                      Checking today's status…
                    </span>
                  ) : loadError ? (
                    <span className="inline-flex items-center gap-2 rounded-full bg-red-50 ring-1 ring-red-200 px-3 py-1 text-sm font-medium text-red-700">{loadError}</span>
                  ) : state === "in" ? (
                    <span className="inline-flex items-center gap-2 rounded-full bg-green-50 ring-1 ring-green-200 px-3 py-1 text-sm font-medium text-green-800">
                      <span className="relative flex w-2 h-2" aria-hidden="true">
                        <span className="absolute inline-flex h-full w-full rounded-full bg-green-500 opacity-60 motion-safe:animate-ping" />
                        <span className="relative inline-flex w-2 h-2 rounded-full bg-green-600" />
                      </span>
                      On duty since {fmtTime(lastPunch.at)}
                    </span>
                  ) : lastPunch ? (
                    <span className="inline-flex items-center gap-2 rounded-full bg-gray-100 ring-1 ring-gray-200 px-3 py-1 text-sm font-medium text-gray-700">
                      <span className="w-2 h-2 rounded-full bg-gray-400" aria-hidden="true" />
                      {lastPunch.auto_closed ? "Auto punched out" : "Punched out"} at {fmtTime(lastPunch.at)}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-2 rounded-full bg-amber-50 ring-1 ring-amber-200 px-3 py-1 text-sm font-medium text-amber-800">
                      <span className="w-2 h-2 rounded-full bg-amber-500" aria-hidden="true" />
                      Not punched in yet
                    </span>
                  )}
                </div>

                <DayStrip punches={dayPunches} now={now} />

                <dl className="mt-6 grid grid-cols-3 gap-2 sm:gap-3">
                  {[
                    { label: "First in",   value: firstIn ? fmtTime(firstIn.at) : "—", dot: firstIn ? "bg-emerald-500" : "bg-gray-300" },
                    { label: state === "in" ? "Status" : "Last out",
                      value: state === "in" ? "Working" : lastOut ? fmtTime(lastOut.at) : "—",
                      dot: state === "in" ? "bg-emerald-500 motion-safe:animate-pulse" : lastOut ? "bg-amber-500" : "bg-gray-300" },
                    { label: "Worked today", value: dayPunches.length ? fmtDur(workedToday) : "—", dot: dayPunches.length ? "bg-blue-500" : "bg-gray-300" },
                  ].map((s) => (
                    <div key={s.label} className="min-w-0 rounded-xl bg-gray-50/80 ring-1 ring-gray-100 px-3 py-2.5">
                      <dt className="flex items-center gap-1.5 text-[11px] font-medium text-gray-500 uppercase tracking-wider truncate">
                        <span className={"w-1.5 h-1.5 rounded-full " + s.dot} aria-hidden="true" />{s.label}
                      </dt>
                      <dd className="mt-1 text-lg sm:text-xl font-semibold text-gray-900 tabular-nums tracking-tight truncate">{s.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              <aside aria-label="Punch" className={"relative border-t md:border-t-0 md:border-l border-gray-100 p-5 sm:p-7 flex flex-col justify-center gap-5 overflow-hidden "
                + (state === "in"
                    ? "bg-gradient-to-br from-emerald-50 via-gray-50/70 to-gray-50/70"
                    : "bg-gradient-to-br from-blue-50/60 via-gray-50/70 to-gray-50/70")}>
                {/* Decorative colored halo in the corner reinforces the current state — green while
                    on duty, blue at rest. Hidden from AT (aria-hidden). The gradient already
                    carries most of the state cue; this adds a touch of depth without reading as
                    noise. */}
                <span aria-hidden="true" className={"pointer-events-none absolute -top-10 -right-10 w-40 h-40 rounded-full blur-2xl opacity-60 "
                  + (state === "in" ? "bg-emerald-200/60" : "bg-blue-200/50")} />
                <div className="relative">
                  <div className="text-[11px] font-medium text-gray-500 uppercase tracking-wider">Time now</div>
                  <div className="mt-1 text-4xl font-bold tracking-tight text-gray-900 tabular-nums leading-none">{new Date(now).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</div>
                </div>
                <button
                  disabled={loadingStatus}
                  onClick={() => startPunch(state === "in" ? "out" : "in")}
                  className={"w-full inline-flex items-center justify-center gap-2.5 min-h-14 px-6 rounded-xl text-base font-semibold text-white shadow-[0_1px_2px_rgba(15,23,42,0.12),0_6px_16px_-6px_rgba(15,23,42,0.35)] transition-[background-color,transform] duration-150 ease-out active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed "
                    + (state === "in" ? "bg-red-600 hover:bg-red-700 focus-visible:ring-red-600" : "bg-green-600 hover:bg-green-700 focus-visible:ring-green-600")}>
                  {state === "in" ? <IconStop size={16} /> : <IconPlay size={16} />}
                  {state === "in" ? "Punch Out" : "Punch In"}
                </button>
                {/* Location permission state is checked on mount: if the browser refused — most
                    often a phone where the user tapped "Block" the first time — surface a short
                    actionable note here instead of letting the punch quietly save with no place
                    attached ("Location unavailable" was the only signal before, which read as a
                    GPS problem). Phrased in whose-hands-is-this terms: it's the browser setting
                    the user has to fix, not something the admin can turn on from the dashboard. */}
                {geoBlocked && (
                  <div role="alert" className="text-xs text-amber-800 bg-amber-50 ring-1 ring-amber-200 rounded-lg px-3 py-2 leading-snug">
                    {geoReason === "unsupported"
                      ? "This browser can't use location. Punches still save but without a place."
                      : "Location is blocked for this site. In Chrome: tap the padlock → Permissions → Location → Allow, then reload."}
                  </div>
                )}
                {!loadingStatus && !loadError && (
                  state === "in" ? (
                    <p className="text-xs text-gray-500">{nextHint}</p>
                  ) : (
                    <ol aria-label="What punching in asks for" className="space-y-2">
                      {inSteps.map((stp, i) => (
                        <li key={stp} className="flex items-center gap-2.5 text-xs text-gray-600">
                          <span aria-hidden="true" className="w-5 h-5 shrink-0 rounded-full bg-white ring-1 ring-gray-200 flex items-center justify-center text-[10px] font-semibold text-gray-500 tabular-nums">{i + 1}</span>
                          <span className="block first-letter:uppercase">{stp}</span>
                        </li>
                      ))}
                    </ol>
                  )
                )}
              </aside>
            </div>
          </section>

          {/* ── TODAY'S PUNCHES ── a timeline, with the time spent between each in and out.
              Takes the full row — calendar lives in its own drawer behind the gear in the greeting
              card (owner ask 2026-11-28 "yahan se hata do"), so the home layout is one card wide
              under the greeting instead of a half-empty two-column grid. */}
          <div>
            <section aria-label="Today's punches" className="h-full flex flex-col rounded-2xl bg-white ring-1 ring-gray-200/70 shadow-sm">
              <button onClick={() => setTodayOpen((o) => !o)} aria-expanded={todayOpen}
                className="w-full flex items-center justify-between gap-3 px-5 sm:px-6 py-4 text-left lg:cursor-default lg:pointer-events-none">
                <span className="min-w-0">
                  <span className="flex items-center gap-2 text-[15px] font-semibold text-gray-900">
                    Today's punches
                    {dayPunches.length > 0 && <span className="rounded-md bg-gray-100 px-1.5 py-0.5 text-xs font-semibold text-gray-600 tabular-nums">{dayPunches.length}</span>}
                  </span>
                  <span className="block mt-0.5 text-xs text-gray-500">Each punch with its place, and the time worked in between</span>
                </span>
                <span className={"lg:hidden text-gray-400 transition-transform duration-200 " + (todayOpen ? "rotate-180" : "")} aria-hidden="true"><IconChevron size={16} /></span>
              </button>
              <div className={(todayOpen ? "flex" : "hidden") + " lg:flex flex-1 min-h-0 flex-col border-t border-gray-100 px-5 sm:px-6 py-5"}>
                {!dayPunches.length ? (
                  <div className="flex-1 min-h-[12rem] flex flex-col items-center justify-center text-center gap-4">
                    <div className="w-16 h-16 shrink-0 rounded-full bg-gray-100 text-gray-400 flex items-center justify-center"><IconClock size={28} /></div>
                    <div>
                      <p className="text-2xl font-semibold text-gray-800">No punches yet today</p>
                      <p className="mt-1 text-base text-gray-500">Punch in and your day starts here.</p>
                    </div>
                  </div>
                ) : (
                  <ol>
                    {dayPunches.map((p, i) => {
                      const next = dayPunches[i + 1];
                      const isIn = p.type === "in";
                      const endMs = next?.type === "out" ? new Date(next.at).getTime() : (isIn && !next ? now : null);
                      const span = isIn && endMs != null ? endMs - new Date(p.at).getTime() : null;
                      // The connector line below this punch is coloured by what runs through it:
                      // an "in" → an eventual "out" means the user was on duty on that segment
                      // (emerald); anything else — the gap between an out and the next in, or a
                      // trailing standalone — stays neutral. Signals the shape of the day at a
                      // glance without a legend.
                      const connectorTone = isIn && (next?.type === "out" || !next)
                        ? "bg-gradient-to-b from-emerald-300 to-emerald-100"
                        : "bg-gradient-to-b from-gray-200 to-gray-100";
                      return (
                        <li key={p.id} className="group relative flex gap-4 pb-6 last:pb-0">
                          {i < dayPunches.length - 1 && <span aria-hidden="true" className={"absolute left-[19px] top-10 bottom-1 w-[3px] rounded-full " + connectorTone} />}
                          {/* Photo takes the place of the type icon — a user recognises their own
                              selfie instantly; the status pill + the colour ring still say in / out
                              / auto for a glance. Fallback to the play/stop glyph on a missing
                              photo (older rows + auto-closed outs don't carry one). Owner ask
                              2026-11-28: "yahan pe photo dikha do instead of icons". */}
                          <span aria-hidden="true" className={"relative z-10 w-10 h-10 shrink-0 rounded-full overflow-hidden ring-4 ring-white flex items-center justify-center shadow-[0_2px_8px_-2px_rgba(15,23,42,0.18)] "
                            + "ring-offset-2 ring-offset-white "
                            + (isIn
                                ? "outline outline-2 outline-emerald-400/70"
                                : p.auto_closed
                                  ? "outline outline-2 outline-amber-400/70"
                                  : "outline outline-2 outline-gray-300")
                            + (p.photo ? " bg-gray-100" : isIn
                                ? " bg-gradient-to-br from-emerald-100 to-emerald-50 text-emerald-700"
                                : p.auto_closed
                                  ? " bg-gradient-to-br from-amber-100 to-amber-50 text-amber-700"
                                  : " bg-gradient-to-br from-gray-200 to-gray-100 text-gray-600")}>
                            {p.photo
                              ? <img src={p.photo} alt="" loading="lazy" className="w-full h-full object-cover" />
                              : (isIn ? <IconPlay size={15} /> : <IconStop size={15} />)}
                          </span>
                          <div className="min-w-0 flex-1 pt-1.5">
                            <div className="flex items-baseline justify-between gap-3">
                              <span className={"text-sm font-semibold tracking-tight " + (isIn ? "text-emerald-800" : p.auto_closed ? "text-amber-800" : "text-gray-900")}>{punchLabel(p)}</span>
                              <time className="shrink-0 text-base font-bold text-gray-900 tabular-nums tracking-tight" dateTime={p.at}>{fmtTime(p.at)}</time>
                            </div>
                            <div className="mt-1 flex items-center gap-1 text-xs text-gray-500 min-w-0"><IconPin size={11} /><span className="truncate">{punchLocationLabel(p)}</span></div>
                            {span != null && span > 0 && (
                              <div className={"mt-2.5 inline-flex items-center gap-1.5 rounded-full ring-1 px-2.5 py-0.5 text-xs font-semibold tabular-nums "
                                + (next ? "bg-emerald-50 ring-emerald-200 text-emerald-800" : "bg-blue-50 ring-blue-200 text-blue-800 motion-safe:animate-pulse")}>
                                <IconHourglass size={11} /> {fmtDur(span / 3600000)}{next ? "" : " so far"}
                              </div>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>
            </section>

            {/* Calendar removed from the home layout — owner ask 2026-11-28: "yahan se hata do".
                The gear icon in the greeting card header now opens the full month calendar and
                personal attendance details in a dedicated drawer, so the home stays focused on
                "today" (greeting, status, the one action) without any second-screen content. */}
          </div>
        </>
      )}

      {adminView && (
        <div className={adminView === "labour" ? (isAdmin || hasAttPage(authUser, "att_labour") ? "max-w-7xl" : "max-w-3xl") : adminView === "manage" || adminView === "quiz" || adminView === "location" ? "max-w-6xl" : adminView === "log" ? "max-w-6xl" : "max-w-2xl"}>
          <button onClick={() => setAdminView(null)}
            className="group inline-flex items-center gap-1.5 text-sm font-semibold text-gray-700 bg-white ring-1 ring-gray-200 shadow-sm rounded-xl pl-2 pr-3 py-1.5 mb-3
              transition-[background-color,color,box-shadow,transform] duration-200 ease-out
              hover:bg-gray-900 hover:text-white hover:ring-gray-900 hover:shadow-[0_8px_18px_-6px_rgba(17,24,39,0.35)]
              focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 active:translate-y-[1px]">
            <span aria-hidden="true" className="rotate-90 transition-transform duration-200 ease-out group-hover:-translate-x-0.5"><IconChevron size={15} /></span>
            <span>Back to Attendance</span>
          </button>
          {adminView === "manage" && <AttendanceManagePanel authUser={authUser} users={users} setUsers={setUsers} settings={settings} />}
          {/* Quiz Setup hidden on owner ask 2026-11-30 — see IMS.jsx sidebar comment. */}
          {/* {adminView === "quiz" && <QuizSetupPanel settings={settings} authUser={authUser} />} */}
          {adminView === "log" && <AttendanceLogView users={users} authUser={authUser} />}
          {adminView === "location" && <AttendanceLocationsPanel settings={settings} />}
          {adminView === "labour" && (
            <LabourPunchPanel authUser={authUser} users={users} settings={settings} myAccess={myLabourAccess} onAccessChanged={reloadLabourAccess} />
          )}
        </div>
      )}

      {detailsOpen && createPortal(
        // My Attendance details drawer: the full month calendar in a focused overlay so the user
        // can review their own log without the day's punch controls competing. Sized against dvh
        // (dynamic viewport height) so the mobile browser's URL bar collapse/expand does not keep
        // resizing the drawer under the user. Internal scroll on the body only — the backdrop
        // itself never scrolls (that used to let the whole dialog drift past the top on a tablet,
        // owner report 2026-11-28 "ratio theek kro").
        <div role="dialog" aria-modal="true" aria-label="My attendance details" className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm p-3 sm:p-6 flex items-center justify-center"
          onClick={(e) => { if (e.target === e.currentTarget) setDetailsOpen(false); }}>
          <div className="w-full max-w-2xl max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-3rem)] flex flex-col bg-white rounded-2xl shadow-[0_24px_60px_-12px_rgba(17,24,39,0.35)] ring-1 ring-gray-200/70 overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-gray-100 shrink-0">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-gray-900">My attendance</h3>
                <p className="mt-0.5 text-xs text-gray-500 truncate">Your month at a glance — tap a worked day to see its punches.</p>
              </div>
              <button type="button" onClick={() => setDetailsOpen(false)} aria-label="Close"
                className="shrink-0 w-10 h-10 rounded-xl text-gray-500 hover:text-gray-900 hover:bg-gray-100 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors">
                <IconX size={16} />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4">
              <MyAttendanceCalendar authUser={authUser} />
            </div>
          </div>
        </div>,
        document.body
      )}

      {flow && createPortal(
        // The photo step fills the phone's whole screen (no dialog chrome, no backdrop gap) — a
        // camera view boxed into a small modal card reads like a broken widget on a phone, not a
        // camera. Desktop keeps the normal centered dialog either way; only the sizing here is
        // responsive, so this stays the one <video> element the capture/face-check logic binds to
        // — a second one for a "mobile version" would silently steal videoRef's stream from it.
        <div className={"fixed inset-0 z-[9000] bg-black/70 backdrop-blur-sm flex items-center justify-center "
          + (flow.step === "photo" ? "p-0 sm:p-4" : "p-4")}>
          <div role="dialog" aria-modal="true" aria-label={flow.type === "in" ? "Punch in" : "Punch out"}
            className={"bg-white shadow-2xl w-full overflow-y-auto relative "
            + (flow.step === "photo"
              ? "h-full sm:h-auto flex flex-col sm:block sm:max-h-[90vh] sm:max-w-md rounded-none sm:rounded-2xl p-5 sm:p-6"
              : "max-h-[90vh] rounded-2xl p-6 " + ((flow.step === "video" || flow.step === "quiz") ? "max-w-2xl" : "max-w-md"))}>
            {flow.step !== "saving" && (
              <button onClick={() => setFlow(null)}
                aria-label="Cancel (Esc)" className="absolute top-4 right-4 w-9 h-9 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-500 hover:text-gray-800 flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 z-10" title="Cancel (Esc)">
                <IconX size={16} />
              </button>
            )}

            {(flow.step === "photo" || flow.step === "video" || flow.step === "quiz") ? (
              <div className="flex items-start gap-3 pr-10">
                <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                  {flow.step === "photo" && <IconCamera size={22} />}
                  {flow.step === "video" && <IconPlay size={22} />}
                  {flow.step === "quiz" && <IconClipboardCheck size={22} />}
                </div>
                <div className="min-w-0 pt-1">
                  <h3 className="text-xl font-bold text-gray-900">{flow.type === "in" ? "Punch In" : "Punch Out"}</h3>
                  <p className="text-sm text-gray-500 mt-0.5">
                    {flow.step === "photo" && `Take a photo of yourself to ${flow.type === "in" ? "punch in" : "punch out"}.`}
                    {flow.step === "video" && (flow.questions.length ? "Watch this, then answer a couple of questions." : "Watch this before you're punched in.")}
                    {flow.step === "quiz" && "Quick check before you're punched in."}
                  </p>
                </div>
              </div>
            ) : (
              <h3 className="text-lg font-bold text-gray-900 pr-6">
                {flow.type === "in" ? "Punch In" : "Punch Out"}
              </h3>
            )}

            {/* Where you are in a punch-in: briefing, quiz (when one is set), selfie. Punch-out is one step. */}
            {flow.needsTraining && (() => {
              const steps = [...(flow.withVideo ? [["video", "Briefing"]] : []), ...(flow.questions.length ? [["quiz", "Quiz"]] : []), ["photo", "Selfie"]];
              const idx = steps.findIndex(([k]) => k === flow.step);
              const at = idx >= 0 ? idx : steps.length - 1;
              const done = (i) => i < at || flow.step === "saving";
              return (
                <ol className="mt-5 flex items-center gap-2" aria-label="Punch-in steps">
                  {steps.map(([k, label], i) => (
                    <li key={k} className="flex items-center gap-2 min-w-0 flex-1 last:flex-none" aria-current={i === at ? "step" : undefined}>
                      <span className={"shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold transition-colors "
                        + (done(i) ? "bg-green-600 text-white" : i === at ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-500")}>
                        {done(i) ? <IconCheck size={12} /> : i + 1}
                      </span>
                      <span className={"text-xs font-medium truncate " + (i === at ? "text-gray-900" : "text-gray-500")}>{label}</span>
                      {i < steps.length - 1 && <span aria-hidden="true" className={"h-px flex-1 min-w-3 " + (done(i) ? "bg-green-300" : "bg-gray-200")} />}
                    </li>
                  ))}
                </ol>
              );
            })()}

            {flow.step === "photo" && (
              <div className="mt-4 flex-1 flex flex-col min-h-0 sm:flex-none sm:block">
                {flow.photoDataUrl ? (
                  <div className="relative rounded-xl overflow-hidden bg-black flex-1 sm:flex-none sm:aspect-square sm:max-w-[260px] sm:mx-auto">
                    <img src={flow.photoDataUrl} alt="" className="w-full h-full object-cover opacity-70" />
                    <div className="absolute inset-0 flex items-center justify-center text-white text-sm font-medium">Checking photo…</div>
                  </div>
                ) : cameraError ? (
                  <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-gray-200 rounded-xl py-10 flex-1 sm:flex-none cursor-pointer hover:border-blue-300 hover:bg-blue-50/40 transition">
                    <IconCamera size={28} />
                    <span className="text-sm font-semibold text-gray-600">Open Camera</span>
                    {cameraError === "denied" && (
                      <span className="text-xs text-amber-600 px-6 text-center">Camera access was blocked — allow it for this site, or pick a photo instead.</span>
                    )}
                    <input type="file" accept="image/*" capture="user" className="hidden" onChange={handleFile} />
                  </label>
                ) : (
                  <div className="relative rounded-xl overflow-hidden bg-black flex-1 sm:flex-none sm:aspect-square sm:max-w-[260px] sm:mx-auto">
                    {/* Mirrored for a natural "looking in a mirror" preview — the frame captured onto
                        the canvas below is drawn from the raw (unmirrored) video, so the saved photo
                        reads correctly to anyone who looks at it later. */}
                    <video ref={videoRef} autoPlay playsInline muted onLoadedMetadata={() => setVideoReady(true)}
                      className="w-full h-full object-cover -scale-x-100" />
                    {/* Green only once a face is actually found inside it (watchFaceInVideo) — tells
                        you when you're framed, not just where to aim. The real gate is still the
                        one-shot check on the captured frame; this is live guidance, not that gate. */}
                    {videoReady && (
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <div className={"w-[70%] h-[70%] sm:w-[60%] sm:h-[80%] rounded-[50%] border-[3px] transition-colors duration-200 "
                          + (faceInOval ? "border-green-400" : "border-white/50")}
                          style={{ boxShadow: "0 0 0 1000px rgba(0,0,0,0.35)" }} />
                      </div>
                    )}
                  </div>
                )}
                {!flow.photoDataUrl && !cameraError && (
                  <button onClick={capturePhoto} disabled={!videoReady || !faceInOval}
                    className="mt-4 w-full flex items-center justify-center gap-2 py-2.5 rounded-xl font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition flex-shrink-0">
                    <IconCamera size={16} /> Take Photo
                  </button>
                )}
                {videoReady && !faceInOval && (
                  <p className="text-xs text-gray-500 mt-2 text-center">Line your face up inside the oval</p>
                )}
                {flow.failMsg && <p className="text-sm text-red-600 mt-3 text-center">{flow.failMsg}</p>}
              </div>
            )}

            {flow.step === "video" && (
              <div className="mt-4">
                {flow.videoRetryNote && (
                  <p className="text-sm text-amber-600 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-3">
                    Two wrong answers — watch it again before the next try.
                  </p>
                )}
                <AttendanceVideoPlayer videoUrl={myTraining.videoUrl}
                  onEnded={() => setFlow((f) => f && ({ ...f, videoDone: true }))}
                  onError={() => setFlow((f) => f && ({ ...f, videoBroken: true }))} />
                <button
                  disabled={hasVideo && !flow.videoDone && !flow.videoBroken}
                  onClick={() => setFlow((f) => f && ({ ...f, step: f.questions.length ? "quiz" : "photo", videoRetryNote: false }))}
                  className="mt-4 w-full py-2.5 rounded-xl font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition">
                  Continue
                </button>
              </div>
            )}

            {flow.step === "quiz" && (
              <div className="mt-5">
                <div className="space-y-4">
                  {flow.questions.map((q, qi) => {
                    const type = q.type || "single";
                    const wrong = flow.quizWrong?.includes(q.id);
                    const setAnswer = (val) => setFlow((f) => f && ({ ...f, answers: { ...f.answers, [q.id]: val } }));
                    return (
                      <div key={q.id}
                        className={"rounded-2xl p-5 transition " + (wrong ? "bg-red-50 ring-1 ring-red-200" : "bg-gray-50")}>
                        <div className="flex items-start gap-3 mb-3">
                          <span className={"shrink-0 w-8 h-8 rounded-xl flex items-center justify-center text-sm font-bold "
                            + (wrong ? "bg-red-100 text-red-600" : "bg-blue-100 text-blue-600")}>
                            {qi + 1}
                          </span>
                          <div className="min-w-0 pt-0.5">
                            <p className={"text-base font-bold " + (wrong ? "text-red-700" : "text-gray-900")}>
                              {q.textHi || q.text}
                            </p>
                            {/* The English/Hinglish source stays visible too — a bilingual pair, not a
                                replacement, since a mistranslation should never be the only text shown. */}
                            {q.textHi && <p className="text-sm text-gray-500 mt-0.5">{q.text}</p>}
                          </div>
                        </div>
                        {type === "multi" && <p className="text-sm text-gray-500 mb-2 ml-11">Select all that apply.</p>}
                        {(type === "single" || type === "multi") && (
                          <div className="space-y-2">
                            {q.options.map((opt, oi) => {
                              const optHi = (q.optionsHi || [])[oi];
                              const cur = type === "multi" ? (Array.isArray(flow.answers[q.id]) ? flow.answers[q.id] : []) : null;
                              const checked = type === "multi" ? cur.includes(oi) : flow.answers[q.id] === oi;
                              const pick = () => setAnswer(type === "multi" ? (checked ? cur.filter((i) => i !== oi) : [...cur, oi]) : oi);
                              return (
                                <label key={oi} onClick={pick}
                                  className={"flex items-center gap-3 rounded-xl px-4 py-3 bg-white ring-1 cursor-pointer transition "
                                    + (checked ? "ring-blue-400 shadow-sm" : "ring-gray-200 hover:ring-gray-300")}>
                                  <span className={"shrink-0 w-5 h-5 border-2 flex items-center justify-center transition "
                                    + (type === "multi" ? "rounded-md" : "rounded-full")
                                    + " " + (checked ? "border-blue-600 bg-blue-600" : "border-gray-300")}>
                                    {checked && <span className={"bg-white " + (type === "multi" ? "w-2.5 h-2.5 rounded-sm" : "w-2 h-2 rounded-full")} />}
                                  </span>
                                  <span className="text-sm text-gray-800">
                                    <span className="font-semibold">{optHi || opt}</span>
                                    {optHi && <span className="text-gray-500"> · {opt}</span>}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                        {type === "fill_blank" && (
                          <input value={flow.answers[q.id] || ""} onChange={(e) => setAnswer(e.target.value)}
                            placeholder="Type your answer" className="ml-11 w-[calc(100%-2.75rem)] border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-300" />
                        )}
                        {type === "short_answer" && (
                          <textarea value={flow.answers[q.id] || ""} onChange={(e) => setAnswer(e.target.value)}
                            placeholder="Write your answer" rows={2} className="ml-11 w-[calc(100%-2.75rem)] border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-300" />
                        )}
                      </div>
                    );
                  })}
                </div>
                {flow.quizWrong?.length > 0 && (
                  <p className="text-sm text-red-600 mt-3">
                    Some answers aren't right — check the highlighted ones and try again.
                    {flow.quizAttempts >= 1 && " One more miss and you'll need to rewatch the video."}
                  </p>
                )}
                <button onClick={submitQuiz}
                  className="mt-5 w-full flex items-center justify-center gap-2 py-3 rounded-xl font-semibold text-white bg-blue-600 hover:bg-blue-700 shadow-sm transition">
                  Submit answers <IconArrowRight size={16} />
                </button>
              </div>
            )}

            {flow.step === "saving" && (
              <div className="mt-6 text-center text-gray-500 py-6">
                <svg className="animate-spin mx-auto mb-2 text-blue-500" width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.5" strokeOpacity="0.2" />
                  <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                </svg>
                Saving your punch…
              </div>
            )}

            {flow.step === "error" && (
              <div className="mt-4 text-center">
                <p className="text-sm text-red-600 mb-4">{flow.saveError}</p>
                <div className="flex gap-2 justify-center">
                  <button onClick={() => setFlow(null)} className="px-4 py-2 rounded-lg text-sm font-medium bg-gray-100 hover:bg-gray-200 text-gray-700">Start over</button>
                  <button onClick={() => setFlow((f) => f && ({ ...f, step: "saving", saveError: "" }))} className="px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 hover:bg-blue-700 text-white">Retry</button>
                </div>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

// ─── Attendance Log — one shell for Staff and Labour ──────────────────────────
// Sidebar had two items ("Staff Log" / "Labour Log"); one is enough with a Staff/Labour pill in
// the header and the chosen panel under it (owner ask 2026-11-28). The choice lives in local state
// — sessionStorage keeps the pick across a back-to-attendance round trip within the same tab.
function AttendanceLogView({ users, authUser }) {
  const [kind, setKind] = useState(() => {
    try { return sessionStorage.getItem("attendanceLogKind") || "staff"; } catch { return "staff"; }
  });
  useEffect(() => { try { sessionStorage.setItem("attendanceLogKind", kind); } catch { /* private-mode / disabled storage */ } }, [kind]);
  // Matches the Daily / Monthly segmented control inside each log: one bg-gray-100 track with the
  // picked tab lifted on bg-white + shadow. Keeps the two "which view" switches on this screen
  // visually consistent, instead of one pill-outline and one lifted-tile reading as two systems.
  const pill = (on) => "h-9 px-4 rounded-lg text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 "
    + (on ? "bg-white text-gray-900 shadow-sm ring-1 ring-gray-200/70" : "text-gray-600 hover:text-gray-900");
  return (
    <div className="space-y-4">
      <div className="inline-flex rounded-xl bg-gray-100 p-1" role="tablist" aria-label="Attendance log kind">
        <button role="tab" aria-selected={kind === "staff"} onClick={() => setKind("staff")} className={pill(kind === "staff")}>Staff</button>
        <button role="tab" aria-selected={kind === "labour"} onClick={() => setKind("labour")} className={pill(kind === "labour")}>Labour</button>
      </div>
      {kind === "staff"
        ? <AttendanceAdminLog users={users} authUser={authUser} />
        : <LabourAdminLog authUser={authUser} />}
    </div>
  );
}

// ─── Today as a line ──────────────────────────────────────────────────────────
// The working day drawn to scale: each in -> out stretch is a bar (an open one runs to now), with a
// marker at the current time. Spans 8 AM-8 PM, widened to fit an earlier first punch or a later
// one / the time now. Purely a picture of the punches listed below - the numbers stay in the row under it.
function DayStrip({ punches, now }) {
  const day = new Date(now); day.setHours(0, 0, 0, 0);
  const hourOf = (t) => (new Date(t).getTime() - day.getTime()) / 3600000;
  const nowH = hourOf(now);
  const list = Array.isArray(punches) ? punches : [];
  const spans = [];
  list.forEach((p, i) => {
    if (p.type !== "in") return;
    const next = list[i + 1];
    const end = next?.type === "out" ? hourOf(next.at) : (!next ? nowH : null);
    if (end != null) spans.push({ from: hourOf(p.at), to: end, open: !next, auto: !!next?.auto_closed });
  });
  const hrs = [...spans.flatMap((x) => [x.from, x.to]), nowH];
  const start = Math.max(0, Math.min(8, Math.floor(Math.min(...hrs))));
  const end = Math.min(24, Math.max(20, Math.ceil(Math.max(...hrs))));
  const pct = (h) => `${((Math.min(end, Math.max(start, h)) - start) / (end - start)) * 100}%`;
  const ticks = []; for (let h = start; h <= end; h += 2) ticks.push(h);
  const tickLbl = (h) => (h % 12 === 0 ? 12 : h % 12) + (h < 12 || h === 24 ? " am" : " pm");
  return (
    <div aria-hidden="true" className="mt-6">
      <div className="relative h-3 rounded-full bg-gray-100">
        {spans.map((x, i) => (
          <span key={i} className={"absolute inset-y-0 rounded-full " + (x.auto ? "bg-amber-400" : x.open ? "bg-green-500" : "bg-green-600")}
            style={{ left: pct(x.from), width: `max(6px, calc(${pct(x.to)} - ${pct(x.from)}))` }} />
        ))}
        {nowH >= start && nowH <= end && (
          <span className="absolute -top-1 -bottom-1 w-0.5 -ml-px rounded-full bg-gray-900" style={{ left: pct(nowH) }}>
            <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-gray-900 ring-2 ring-white" />
          </span>
        )}
      </div>
      <div className="relative mt-1.5 h-3 text-[10px] text-gray-400 tabular-nums">
        {ticks.map((h) => (
          <span key={h} className={"absolute " + (h === start ? "" : h === end ? "-translate-x-full" : "-translate-x-1/2")} style={{ left: pct(h) }}>{tickLbl(h)}</span>
        ))}
      </div>
    </div>
  );
}

// ─── Everyone: this month's stat cards + calendar ──────────────────────────────
// 'Absent' here is deliberately narrow — a PAST day with zero punches, nothing more. There's still
// no "Half Day" (no shift-length anywhere to define it against) and no weekly-off/holiday calendar,
// so a Sunday or a company holiday with no punch reads the same as a genuine no-show. See dayStatus
// in lib/ims/attendance.js. Owns its month's data once and renders both the stat cards row and the
// calendar grid from it, rather than fetching the same month twice.
const DAY_STATUS = {
  closed: { dot: "bg-green-500", label: "Closed", cell: "bg-green-50 text-green-900 ring-1 ring-inset ring-green-200 hover:bg-green-100" },
  open: { dot: "bg-amber-500", label: "Never punched out", cell: "bg-amber-50 text-amber-900 ring-1 ring-inset ring-amber-200 hover:bg-amber-100" },
  "in-progress": { dot: "bg-blue-500", label: "Still in", cell: "bg-blue-50 text-blue-900 ring-1 ring-inset ring-blue-200 hover:bg-blue-100" },
  absent: { dot: "bg-red-300", label: "Absent", cell: "text-gray-400" },
};

function MyAttendanceCalendar({ authUser }) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1); // 1-12
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [openDay, setOpenDay] = useState(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!authUser?.id) return;
    let active = true;
    setLoading(true);
    fetchMonthPunches(authUser.id, year, month)
      .then((data) => { if (active) { setRows(data); setError(""); } })
      .catch((e) => { if (active) setError(e.message || "Couldn't load attendance"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [authUser?.id, year, month, reload]);

  function shiftMonth(delta) {
    let m = month + delta, y = year;
    if (m < 1) { m = 12; y -= 1; } else if (m > 12) { m = 1; y += 1; }
    setMonth(m); setYear(y); setOpenDay(null);
  }
  const isThisMonth = year === now.getFullYear() && month === now.getMonth() + 1;

  const byDate = groupPunchesByDate(rows);
  const today = todayStr();
  const daysInMonth = new Date(year, month, 0).getDate();
  const firstWeekday = new Date(year, month - 1, 1).getDay(); // 0 = Sunday
  const monthLabel = new Date(year, month - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

  let presentDays = 0, incompleteDays = 0, totalHours = 0;
  Object.entries(byDate).forEach(([d, dayRows]) => {
    presentDays++;
    if (dayStatus(dayRows, d, today) === "open") incompleteDays++;
    totalHours += dayHours(dayRows);
  });

  const cells = [...Array(firstWeekday).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  const navBtn = "w-8 h-8 rounded-lg flex items-center justify-center text-gray-500 hover:text-gray-900 hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors";

  // "This week" (Mon–Sun in local TZ) summary — a strip of the seven days with their worked
  // hours, plus days-worked and total-hours totals. Payroll runs weekly so this is the number the
  // user actually checks on Monday morning. Only shown when the viewed month contains today's week.
  const weekInfo = (() => {
    const t = new Date(now);
    const dow = t.getDay(); // 0=Sun..6=Sat
    const mondayOffset = (dow + 6) % 7;
    const mon = new Date(t); mon.setHours(0, 0, 0, 0); mon.setDate(mon.getDate() - mondayOffset);
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(mon); d.setDate(mon.getDate() + i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const dayRows = byDate[key];
      return { key, dow: d.getDay(), hours: dayRows ? dayHours(dayRows) : 0, present: !!dayRows };
    });
    const monthHit = days.some((d) => d.key.startsWith(`${year}-${String(month).padStart(2, "0")}`));
    return { days, monthHit, totalHours: days.reduce((s, d) => s + d.hours, 0), presentDays: days.filter((d) => d.present).length };
  })();

  return (
    <section aria-label="This month" className="h-full rounded-2xl bg-white ring-1 ring-gray-200/70 shadow-sm">
      <div className="flex items-center justify-between gap-2 px-5 pt-4 pb-1">
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold text-gray-900" aria-live="polite">{monthLabel}</h3>
          <p className="mt-0.5 text-xs text-gray-500">Tap a worked day to see its punches</p>
        </div>
        <div className="flex items-center gap-1">
          {!isThisMonth && (
            <button onClick={() => { setYear(now.getFullYear()); setMonth(now.getMonth() + 1); setOpenDay(null); }}
              className="h-8 px-2.5 rounded-lg text-xs font-semibold text-blue-700 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors">Today</button>
          )}
          <button onClick={() => shiftMonth(-1)} aria-label="Previous month" className={navBtn}><span className="rotate-90"><IconChevron size={16} /></span></button>
          <button onClick={() => shiftMonth(1)} aria-label="Next month" className={navBtn}><span className="-rotate-90"><IconChevron size={16} /></span></button>
        </div>
      </div>

      <dl className="mx-5 mt-3 grid grid-cols-3 gap-2">
        {[["Present", presentDays, "days", "text-gray-900"], ["Incomplete", incompleteDays, "no punch-out", incompleteDays ? "text-amber-700" : "text-gray-900"], ["Hours", totalHours.toFixed(1), "worked", "text-gray-900"]].map(([k, v, sub, tone]) => (
          <div key={k} className="rounded-xl bg-gray-50 ring-1 ring-gray-100 px-3 py-2.5 min-w-0">
            <dt className="text-[11px] text-gray-500 truncate">{k}</dt>
            <dd className={"mt-0.5 text-xl font-semibold tabular-nums leading-tight " + tone}>{loading ? <span className="inline-block w-6 h-4 rounded bg-gray-200 motion-safe:animate-pulse align-middle" /> : v}</dd>
            <dd className="text-[11px] text-gray-500 truncate">{sub}</dd>
          </div>
        ))}
      </dl>

      {weekInfo.monthHit && (
        <div className="mx-5 mt-3 rounded-xl bg-blue-50/60 ring-1 ring-blue-100 px-3 py-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-semibold text-gray-800">This week</span>
            <span className="text-[11px] text-gray-600 tabular-nums">{weekInfo.presentDays} days · <span className="font-semibold text-gray-900">{weekInfo.totalHours.toFixed(1)}h</span></span>
          </div>
          <div className="mt-2 grid grid-cols-7 gap-1" aria-hidden="true">
            {weekInfo.days.map((d) => (
              <div key={d.key} className={"h-7 rounded-md flex items-center justify-center text-[10px] tabular-nums "
                + (d.present ? "bg-blue-600 text-white font-semibold" : "bg-white/70 ring-1 ring-gray-200 text-gray-400")}>
                {d.present ? `${d.hours.toFixed(1)}` : "—"}
              </div>
            ))}
          </div>
          <div className="mt-1 grid grid-cols-7 gap-1 text-center text-[9px] font-medium text-gray-500">
            {["M", "T", "W", "T", "F", "S", "S"].map((l, i) => <div key={i}>{l}</div>)}
          </div>
        </div>
      )}

      <div className="px-5 pb-5 pt-4">
        {error ? (
          <div className="py-6 text-center">
            <p className="text-sm text-red-600">{error}</p>
            <button onClick={() => setReload((n) => n + 1)} className="mt-2 text-xs font-semibold text-blue-700 hover:underline">Try again</button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-gray-500 mb-1" aria-hidden="true">
              {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => <div key={d}>{d}</div>)}
            </div>
            <div className={"grid grid-cols-7 gap-1 transition-opacity " + (loading ? "opacity-50" : "")}>
              {cells.map((d, i) => {
                if (!d) return <div key={"blank" + i} />;
                const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
                const dayRows = byDate[dateStr];
                const status = dayStatus(dayRows, dateStr, today);
                const st = DAY_STATUS[status];
                const isToday = dateStr === today;
                const isOpen = openDay === dateStr;
                return (
                  <button key={d} disabled={!dayRows} onClick={() => setOpenDay(isOpen ? null : dateStr)}
                    aria-label={`${d} ${monthLabel}${st ? ": " + st.label : ""}`} aria-pressed={dayRows ? isOpen : undefined}
                    className={"relative aspect-square rounded-lg flex flex-col items-center justify-center gap-0.5 text-xs tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 "
                      + (isOpen ? "bg-blue-600 text-white font-semibold "
                        : dayRows ? (st?.cell || "text-gray-800 hover:bg-gray-100") + " font-semibold cursor-pointer "
                        : "text-gray-400 cursor-default ")
                      + (isToday && !isOpen ? "outline outline-2 outline-offset-1 outline-blue-500 " : "")}>
                    <span>{d}</span>
                    {/* a worked day shows its hours; an absent one a small dot */}
                    {dayRows && dayHours(dayRows) > 0
                      ? <span className={"text-[9px] font-medium leading-none " + (isOpen ? "text-white/85" : "opacity-70")}>{dayHours(dayRows).toFixed(1)}h</span>
                      : st && <span aria-hidden="true" className={"w-1 h-1 rounded-full " + (isOpen ? "bg-white" : st.dot)} />}
                  </button>
                );
              })}
            </div>

            <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-4 pt-3 border-t border-gray-100 text-[11px] text-gray-500">
              {Object.values(DAY_STATUS).map((s) => (
                <li key={s.label} className="flex items-center gap-1.5"><span aria-hidden="true" className={"w-2 h-2 rounded-full " + s.dot} />{s.label}</li>
              ))}
            </ul>
          </>
        )}

        {openDay && byDate[openDay] && (
          <div className="mt-4 rounded-xl bg-gray-50 ring-1 ring-gray-100 p-3.5">
            <div className="flex items-baseline justify-between gap-3 mb-2">
              <span className="text-xs font-semibold text-gray-900">{new Date(openDay + "T00:00:00").toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}</span>
              {dayHours(byDate[openDay]) > 0 && <span className="shrink-0 text-xs text-gray-500 tabular-nums">{fmtDur(dayHours(byDate[openDay]))}</span>}
            </div>
            <ul className="divide-y divide-gray-100">
              {byDate[openDay].map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-1.5">
                  <div className="min-w-0">
                    <div className={"text-sm font-medium " + (p.type === "in" ? "text-green-700" : p.auto_closed ? "text-amber-700" : "text-gray-700")}>{punchLabel(p)}</div>
                    <div className="text-xs text-gray-500 flex items-center gap-1 min-w-0"><IconPin size={11} /><span className="truncate">{punchLocationLabel(p)}</span></div>
                  </div>
                  <time className="shrink-0 text-sm text-gray-600 tabular-nums" dateTime={p.at}>{fmtTime(p.at)}</time>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
