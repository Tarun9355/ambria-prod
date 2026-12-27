import { useState, useEffect, useLayoutEffect, useRef, useMemo, startTransition } from "react";
import { taxOr, mergeUniqueCI, FUNCTIONS, CLIENT_SHIFTS_DD, shiftForDropdown } from "../../../lib/studio/taxonomy";
import { LMS_FUNCTION_TYPE_NAMES } from "../../../lib/ims/lms";
// The SAME test the save path stamps `has_data` with. Asking the question a second way here is how
// the card and the row drift apart, and a disagreement about "does this have a build" is what let an
// empty auto-save erase a visible one once already.
import { findLatestBuild, fnSnapHasBuild, compareClientsByWork } from "../../../lib/studio/sessionData";
import { IconClipboard, IconSliders } from "../../../components/icons.jsx";
import { WASH_BANDS as BANDS } from "../../../lib/studio/pageWash";
import AppSwitcher from "../../../components/AppSwitcher.jsx";
import AgencyFeeControl from "../../../components/studio/AgencyFeeControl.jsx";
import { clampAgencyFeePct } from "../../../lib/studio/agencyFee";
import { SkRows } from "../../../components/studio/Skeleton.jsx";
import VenueSearchSelect from "../../../components/studio/VenueSearchSelect.jsx";
import ThemedSelect from "../../../components/studio/ThemedSelect.jsx";
import { SmoothInput } from "../../../components/ui/SmoothInput.jsx";
import useExitHold from "../../../components/ui/useExitHold.js";
import ExitHold from "../../../components/ui/ExitHold.jsx";
import { isPastFunction } from "../../../lib/studio/pastFunctionLock";
import FnDateInput from "../../../components/studio/FnDateInput.jsx";
import { sameVenueName } from "../../../lib/studio/venueSearch";

// The brand panel's right edge, in objectBoundingBox units (0–1 on both axes) so it stretches with
// the panel rather than being fixed to pixels. Full width at top and bottom, drawn in to a waist at
// x=0.80 mid-height — a lean rather than the deep scoop it started as. The two control points
// either side of the waist are near-vertical, which is what keeps the join smooth instead of
// showing a kink at the narrowest point.
const BRAND_CURVE = "M0,0 H1 C1,0.18 0.81,0.28 0.80,0.46 C0.79,0.66 1,0.82 1,1 H0 Z";
// The same edge turned on its side, for tablet portrait — there the panel is a band across the top
// rather than a column down the left, so the curve has to run along its BOTTOM. Same gesture, same
// proportions, rotated: full height at the left and right, drawn up to a waist at 80% down.
const BRAND_CURVE_H = "M0,0 H1 V1 C0.82,1 0.72,0.79 0.54,0.80 C0.34,0.81 0.18,1 0,1 Z";
// The yellow from the supplied logo artwork, kept separate from the app's #C9A96E accent. Only the
// two marks that are yellow in the logo use it — the dot over the I, and DESIGN & DECOR. The rim,
// rule, blobs and motes stay on the app accent so the panel still reads as one piece.
const LOGO_GOLD = "#F2B830";
// ═══ BACKGROUND RIPPLE ═══
// One long wave line: alternating half-period cubics, each one a smooth crest or trough, so the
// curve stays continuous rather than showing a corner at every join.
// ripplePath and the bands moved to lib/studio/pageWash.js — Browse draws the same ground, and
// two copies of it drift apart the moment one page is retuned.
// ═══ THE LOGO FILE ═══
// Drop the artwork at src/assets/ambria-logo.(svg|png|webp|jpg) and the panel renders it instead of
// the type-set fallback below. Adding it is a file, not a code change.
// import.meta.glob rather than a plain import — the same reason StudioSummary uses it for the deck
// backgrounds: a direct import of a file that isn't there fails the BUILD, so nobody could deploy
// until the asset existed. A glob resolves to {} and the fallback simply keeps rendering.
const LOGO_ASSET = Object.values(
  import.meta.glob("../../../assets/ambria-logo.{svg,png,webp,jpg,jpeg}", { eager: true, query: "?url", import: "default" })
)[0] || null;
// ═══ THE PANEL PHOTOGRAPH ═══
// Drop it at src/assets/ambria-panel.(jpg|jpeg|png|webp) and the panel is drawn on it instead of
// the flat gradient. Same glob-not-import reasoning as the logo above.
// The name deliberately avoids a "-bg" suffix: StudioSummary globs "*-bg.{png,jpg,jpeg,webp}" out
// of this SAME folder and reads the part before "-bg" as an EVENT TYPE, so a file called
// panel-bg.jpg would silently invent an event type named "panel" in the deck renderer.
const PANEL_BG = Object.values(
  import.meta.glob("../../../assets/ambria-panel.{jpg,jpeg,png,webp}", { eager: true, query: "?url", import: "default" })
)[0] || null;
// Motes drifting up the brand panel. Hand-placed, NOT randomised: this component re-renders on
// every keystroke in the form, and Math.random() here would re-roll each one mid-flight so the
// whole field would visibly jump while you typed a guest's name.
const MOTES = [
  { left:  8, size: 3,   dur: 15, delay:  0,   op: 0.5  },
  { left: 21, size: 2,   dur: 19, delay:  3.5, op: 0.38 },
  { left: 34, size: 4,   dur: 13, delay:  7,   op: 0.55 },
  { left: 47, size: 2.5, dur: 21, delay:  1.5, op: 0.32 },
  { left: 58, size: 3,   dur: 16, delay:  9,   op: 0.48 },
  { left: 69, size: 2,   dur: 24, delay:  5,   op: 0.3  },
  { left: 80, size: 3.5, dur: 14, delay: 11,   op: 0.52 },
  { left: 91, size: 2,   dur: 18, delay:  2,   op: 0.36 },
];

// ═══ REMOVE-FUNCTION CONFIRM ═══
// In-app dialog replacing the native confirm() alert. Backdrop click and Esc both cancel;
// Cancel holds initial focus, not Remove. Exported so it can be rendered/tested standalone.
export function RemoveFunctionDialog({ snap: snapIn, onCancel, onConfirm, S, sheet, hairline, textP, textM, isDark }) {
  // Held through its fade-out so closing is not a cut; inert while fading so a second tap cannot fire Remove twice.
  const { held: snap, closing } = useExitHold(snapIn, 240);
  if (!snap) return null;
  const hasDetail = snap.type || snap.date || snap.venue || snap.pax;
  return (
    <div className={closing ? "ui-overlay-out" : "ui-overlay-in"} inert={closing || undefined} style={S.overlay} onClick={onCancel}>
      <div
        role="dialog" aria-modal="true" aria-labelledby="ei-rm-title" aria-describedby="ei-rm-body"
        onClick={e => e.stopPropagation()}
        style={{...sheet,position:"fixed",top:"50%",left:"50%",transform:"translate(-50%,-50%)",
          zIndex:200,width:"min(430px, calc(100vw - 32px))"}}>
        <div style={{padding:"24px 26px 20px"}}>
          <div id="ei-rm-title" style={{fontSize:16,fontWeight:700,color:textP,letterSpacing:-0.3,lineHeight:1.25}}>Remove Function {snap.idx + 1}?</div>
          <div id="ei-rm-body" style={{fontSize:12.5,color:textM,marginTop:7,lineHeight:1.55}}>
            Its details will be cleared and can’t be recovered.
            {/* Removing Function 1 promotes the next one into its slot, so the numbering shifts.
                Say so — otherwise it looks like the wrong function was deleted. */}
            {snap.idx === 0 && " The next function becomes Function 1, and any build attached to it moves with it."}
          </div>
          {hasDetail && (
            <div style={{marginTop:15,padding:"11px 13px",borderRadius:11,border:`1px solid ${hairline}`,background:isDark?"rgba(255,255,255,0.025)":"#FAFAFB",fontSize:11,color:textM,display:"flex",gap:11,flexWrap:"wrap",alignItems:"center"}}>
              {snap.type && <span style={{color:textP,fontWeight:600}}>🎉 {snap.type}</span>}
              {snap.date && <span>📅 {snap.date}</span>}
              {snap.shift && <span>🕐 {snap.shift}</span>}
              {snap.venue && <span>📍 {snap.venue}</span>}
              {snap.pax && <span>👥 {snap.pax} pax</span>}
            </div>
          )}
          <div style={{display:"flex",justifyContent:"flex-end",gap:9,marginTop:20}}>
            <button className="ei-btn ei-ghost" autoFocus onClick={onCancel}
              style={{fontSize:12.5,fontWeight:600,padding:"9px 18px",borderRadius:10,border:`1px solid ${hairline}`,background:"transparent",color:textM,cursor:"pointer"}}>Cancel</button>
            <button className="ei-btn ei-solid" onClick={onConfirm}
              style={{fontSize:12.5,fontWeight:600,padding:"9px 20px",borderRadius:10,border:"none",background:"#DC2626",color:"#fff",cursor:"pointer"}}>Remove</button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function StudioEventInfo({ ctx }) {
  // How far down the page this view starts, fed to --ei-hdr on the root (see the return below).
  //
  // Measures the SPLIT'S OWN OFFSET rather than the height of the header above it. The first attempt
  // subtracted document.querySelector(".sa-header").height and still left a second scrollbar,
  // because that only works if you correctly enumerate everything stacked above — and the answer
  // changes (the function-pills row, a banner, whatever gets added next). The element's own distance
  // from the top of the document is that sum, whatever it happens to be made of, and it needs no
  // maintenance when the chrome above changes.
  // No feedback loop: this view's height does not affect where it starts, so the measurement is
  // stable the moment it is applied. The equality guard makes that explicit anyway.
  // And then enforce it, rather than relying on the arithmetic above landing exactly.
  // This view's whole design is "the page does not scroll — only the form column does" (see the
  // .ei-split comment in the stylesheet). The height maths gets the layout right, but the shell
  // around it carries minHeight:100vh (S.app), so any sub-pixel or late-loading overshoot shows up
  // as a second, full-height document scrollbar beside the column's own. Locking the body while
  // this view is mounted makes the stated intent true by construction instead of by luck.
  // Nothing can be stranded by it: the form column scrolls internally, and the header above is
  // pinned at the top anyway. Restored on unmount, so every other page scrolls normally.
  // The `overflow` shorthand, NOT overflowY — matching DealCheckOverlay, StudioSummary and LazyYT,
  // which all save/restore the shorthand. Mixing the two breaks nesting: if one of those opened over
  // this view it would read the shorthand (which returns "" when only overflowY is set), then
  // restore "" on close and silently clear this lock. Same property in, same property out.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);
  const eiSplitRef = useRef(null);
  const [eiHdrH, setEiHdrH] = useState(0);
  // ── MEASURED ONCE PER MOUNT, PLUS ON RESIZE. NOT PER RENDER. ──
  // An earlier version of this ran on every render (no dep array) to catch the app header mounting
  // and unmounting above this view. That shipped React error #185 — "maximum update depth exceeded",
  // a white screen on the live site. My reasoning for why it was safe was wrong: I argued the split's
  // height cannot affect its own top, so the equality guard would settle after one pass. But the
  // guard only holds if the measurement is STABLE, and a measurement taken from a layout that this
  // component's own output feeds can land in a two-value oscillation — and then every render
  // re-measures, re-sets and re-renders, forever.
  // The per-render measure is also no longer needed. It existed because the header used to appear
  // and disappear on this screen (bareEventInfo keyed off activeClientId); Event Info is now always
  // chrome-free at step 0, so the only thing above this view is its own AppSwitcher, whose height
  // does not change while mounted. Mount + resize is sufficient and cannot feed back.
  useLayoutEffect(() => {
    let raf = 0;
    const measure = () => {
      raf = 0;
      const el = eiSplitRef.current;
      if (!el) return;
      // + scrollY so this is the offset from the DOCUMENT top, correct even on the first pass while
      // the page is still (wrongly) scrolled.
      // CEIL, not round. The chrome's height is routinely fractional (95.4px), and rounding DOWN
      // leaves the split a fraction too tall — which is all Chrome needs to show a full document
      // scrollbar. Ceiling can only ever cost a sub-pixel of height, which is invisible; rounding
      // short costs you the entire bug back.
      const next = Math.max(0, Math.ceil(el.getBoundingClientRect().top + window.scrollY));
      // Tolerance as well as an equality check. Belt and braces after #185: a sub-pixel wobble in the
      // measurement can never turn into a state update, so it can never turn into a render.
      setEiHdrH((prev) => (Math.abs(prev - next) < 2 ? prev : next));
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(measure); };
    measure();
    window.addEventListener("resize", schedule);
    return () => { if (raf) cancelAnimationFrame(raf); window.removeEventListener("resize", schedule); };
  }, []);
  // Pending function-removal — holds a snapshot of what's being removed so the dialog can
  // show it. null = no dialog open. Replaces the native confirm() this used to fire.
  const [confirmRemove, setConfirmRemove] = useState(null);
  // the "trucks already sent - change the date?" question while it is open: { v } = the latest date asked for
  const dateAskRef = useRef(null);
  // A new venue being added on Function 2+ ("Others" in the venue picker): { idx, name, rate, gensets } until it is saved
  const [otherVenue, setOtherVenue] = useState(null);
  // Popped once, right after loadClientSession forces this screen open because the loaded client's
  // own saved venue never resolved to a priced entry (StudioApp.jsx's venueRedirectNotice) — landing
  // here silently, with only the small inline "Missing — …" status line near Continue, is easy to
  // not notice at all (owner ask, 2026-11-22: tell them explicitly what to fix, not just block them).
  // The effect itself lives BELOW the ctx destructuring further down (not here) — its dependency
  // array reads venueRedirectNotice/setVenueRedirectNotice, and a dep array is evaluated immediately
  // at render time, not deferred like the effect body; putting it here, before ctx is destructured,
  // read both names before their own `const` initialized — "Cannot access … before initialization"
  // on literally every render of this component (confirmed live, 2026-11-22, a full Studio crash).
  const [showMissingModal, setShowMissingModal] = useState(false);
  // false until the page has painted once, so function cards only animate in on later changes, not on load.
  const fnMotionRef = useRef(false);
  useEffect(() => { fnMotionRef.current = true; }, []);
  // LMS leads and Studio clients default to "mine only" (see the salesperson filter below) —
  // this is the escape hatch for sitting in on a colleague's meeting. Resets to false each time
  // the component mounts fresh (not persisted), so nobody is silently stuck in "all" mode later.
  const [showAllReps, setShowAllReps] = useState(false);

  const {
    S, isDark, accent, border, textP, fmt, showMsg,
    authUser,
    step, setStep,
    venue, setVenue, fn, setFn,
    clientName, setClientName, clientDate, setClientDate, clientPhone, setClientPhone,
    clientBrideGroom, setClientBrideGroom, clientShift, setClientShift, clientPax, setClientPax,
    clientVenueOther, setClientVenueOther, clientPalette, setClientPalette, clientFlowerPalette, setClientFlowerPalette, clientLayoutUrl, setClientLayoutUrl, fnBuilds, setFnBuilds, restoreBuildState,
    extraFunctions, setExtraFunctions, expandedFnIdx, setExpandedFnIdx,
    activeFnIdx, setActiveFnIdx, switchActiveFn, pendingFnTotalsRemapRef, reindexDealCheckStateForRemoval, reindexEventOrderForRemoval, recordRemovedLmsFunction,
    setLastFnRemoval, autoSaveBuild,
    clientLedger, saveClientLedger, activeClientId, setActiveClientId, setClientSearch, ledgerReady, ledgerLoadError, houseAgencyFeePct, clientsLite,
    activeClient, loadClientSession, loadClientSessionGuarded, resumeSavedSession, startNewDeal, askConfirm, askConfirmAsync, dealSentTrips,
    loadedClientIdentityRef, confirmClientRename, revertClientNameEdit,
    lmsLeads, lmsLoading, lmsError, lmsFilling, lmsCacheRef, setLmsRefreshCounter, loadLmsLead,
    refreshLmsSync, lmsSyncing,
    showLedgerRestoreWarning, retryLedgerLoad,
    taxonomy,
    customTripRate, setCustomTripRate, customGensets, setCustomGensets,
    setFilterFn, setBrowseVenues, setVenueGroup,
    allInhouseVenues, allOutdoorDB, allInhouseGroups, autoPersistCustomVenue, registerCustomVenue,
    trVenues, venueParents, resolveTrVenue, venueRedirectNotice, setVenueRedirectNotice,
    mode, setMode, canManageAny,
  } = ctx;
  // showMissingModal's own one-shot trigger — see its useState's comment above for why this effect
  // has to live down here, after venueRedirectNotice/setVenueRedirectNotice are actually in scope.
  useEffect(() => {
    if (!venueRedirectNotice) return;
    setShowMissingModal(true);
    setVenueRedirectNotice(false); // one-shot — consumed so it doesn't reappear on a later re-render of this same visit
  }, [venueRedirectNotice, setVenueRedirectNotice]);
  // Search runs on the clients alone while their saved builds still download (StudioApp's clientsLite); a Load only once
  // the builds are in (sessionsReady) - loading a deal from a session-less copy would open it empty.
  const sessionsReady = ledgerReady && !ledgerLoadError;
  const searchClients = sessionsReady ? clientLedger : ((Array.isArray(clientsLite) && clientsLite.length) ? clientsLite : clientLedger);

  // ═══ PHONE — 10 DIGITS ═══
  // Indian mobiles are 10 digits. Strips everything non-numeric and tolerates the two prefixes
  // that arrive from LMS leads / pasted numbers (+91… and a leading 0), so an existing client
  // stored as "+91 98765 43210" still reads as valid rather than blocking Continue.
  // Declared above doSaveClient because that closure persists `phoneDigits`.
  const digits10 = (v) => {
    const d = String(v ?? "").replace(/\D/g, "");
    if (d.length === 12 && d.startsWith("91")) return d.slice(2);
    if (d.length === 11 && d.startsWith("0")) return d.slice(1);
    return d;
  };
  const phoneDigits = digits10(clientPhone);
  const phoneOk = phoneDigits.length === 10;
  // Typed/pasted input is normalised then hard-capped at 10.
  const onPhoneChange = (e) => setClientPhone(digits10(e.target.value).slice(0, 10));

  // ── THE SAME DEAL IS NOT A SECOND DEAL ──
  // Six clients for one guest were created inside six minutes on 26 Aug 2026 (same number, same
  // venue, same 13 Nov date), each then carrying its own session history. The cause is right below:
  // Continue mints a fresh CLI_ whenever no existing client is loaded, and nothing compared what was
  // being typed against the ledger first. The suggestion block further down DOES find the match by
  // name/phone — but it only offers "Load →", so pressing Continue past it created the duplicate
  // anyway.
  // Phone AND venue AND date together is the test: any one alone is far too broad (a repeat guest,
  // a busy venue, a popular muhurat), while all three matching means this is the deal being
  // re-entered, not a new one.
  // Functions are searched, not just the top-level mirror — a wedding's Sangeet lives in
  // `functions`, so a client whose Fn2 is this venue on this date is still this client.
  // SAME NAME ON THE SAME DATE is the same deal too (Sahiba, 2026-11-06): after a reload the form came back filled with no deal
  // loaded, the phone did not match (or was blank), so Continue minted a second "sahiba" - empty - and the build on the real
  // one looked lost. Two different guests of the same name on the same function date is not a real case; the guard was.
  const findDuplicateClient = () => {
    const phone = digits10(phoneDigits);
    const dateKey  = String(clientDate || "").trim();
    const venueKey = String(venue || "").trim().toLowerCase();
    const nameKey  = String(clientName || "").trim().toLowerCase().replace(/s+/g, " ");
    if (!dateKey) return null;
    return clientLedger.find((c) => {
      if (!c || c.id === activeClientId) return false;   // the open deal is never its own duplicate
      // Legacy clients predate `functions`; their single function is the top-level mirror.
      const slots = (Array.isArray(c.functions) && c.functions.length)
        ? c.functions
        : [{ date: c.eventDate, venue: c.venue }];
      const sameDate = (f) => String(f?.date || "").trim() === dateKey;
      if (nameKey && String(c.name || "").trim().toLowerCase().replace(/s+/g, " ") === nameKey && slots.some(sameDate)) return true;
      // phone + venue + date - the original test
      if (phone.length !== 10 || !venueKey || digits10(c.phone) !== phone) return false;
      return slots.some((f) => sameDate(f) && String(f?.venue || "").trim().toLowerCase() === venueKey);
    }) || null;
  };

  // ── SAME PHONE, DIFFERENT DATE ──
  // findDuplicateClient above needs phone AND venue AND date together, which is the right test for
  // a hard block. It is also exactly how "Pushpanjali STD" came to exist twice: same guest, same
  // venue, same number, dates one day apart — 12 Nov and 13 Nov. All three did not match, so
  // nothing stopped the second record. It started empty, and being the newer one it sorted above
  // the copy carrying ten sessions and ₹5,62,529, so the next person to open that guest saw an
  // empty deal and concluded their build had been lost.
  // A repeat guest booking a genuinely different date is legitimate work, so this cannot block. It
  // asks once, shows what the existing record actually holds so the choice is informed, and
  // remembers the answer for that number.
  const nearDupeAckRef = useRef("");
  const findPhoneMatches = () => {
    const phone = digits10(phoneDigits);
    if (phone.length !== 10) return [];
    return clientLedger
      .filter((c) => c && c.id !== activeClientId && digits10(c.phone) === phone)
      .sort(compareClientsByWork);
  };

  // Returns whether the client was saved, so the caller can hold the user on this step instead of
  // advancing to Browse against a deal that was never written.
  // ── THIS DEAL'S AGENCY FEE ── (sidebar icon). On a deal that already exists it is written straight onto the client record, like
  // any other per-deal setting; on a brand-new one there is no record yet, so it waits here and goes in with the client when
  // Continue creates it. null = follow the house rate.
  const [feeDraft, setFeeDraft] = useState(null);
  const feeClient = clientLedger.find((c) => c && c.id === activeClientId) || null;
  const dealFeeValue = feeClient ? (clampAgencyFeePct(feeClient.agencyFeePct)) : feeDraft;
  const setDealFee = (pct) => {
    if (!feeClient) { setFeeDraft(pct); return; }
    saveClientLedger(clientLedger.map((c) => (c && c.id === feeClient.id ? { ...c, agencyFeePct: pct } : c)));
  };
  // Another deal opened: the waiting value belonged to the one just left.
  useEffect(() => { setFeeDraft(null); }, [activeClientId]);

  const doSaveClient = () => {
    if (!clientName.trim()) return false;
    // ── NO WRITING INTO STATE ──
    // This used to do `[...clientLedger]` — a SHALLOW copy — then assign onto the client it found,
    // which is the very object React is still holding in state. It worked only because
    // saveClientLedger replaces the whole array afterwards, so a re-render happened anyway. Anything
    // memoised on a client OBJECT rather than the array would never have seen the edit, and the
    // mutation also silently backdated the dirty-check baseline for every reader in between.
    // Rebuilt as a new object instead. The spread is what makes this safe to change: EVERY existing
    // field rides across untouched — sessions, lmsLeadId/lmsDept/lmsStatus, status, bookedAt/bookedBy,
    // finalSession, createdAt — and only the form's own fields below are overwritten. Nothing this
    // screen does not own can be dropped by it.
    const existing = clientLedger.find((c) => c && c.id === activeClientId) || null;
    let base = existing;
    if (!base) {
      // ── DON'T MINT AGAINST AN INCOMPLETE LEDGER ──
      // findDuplicateClient (and every other dupe-prevention check in this app — findPhoneMatches,
      // saveSession's own phone-match-before-mint fallback, loadLmsLead's phoneMatches) only ever
      // searches the client_ledger ALREADY IN MEMORY — all now gated on ledgerReady/ledgerLoadError
      // (this check, and its twins in saveSession and loadLmsLead itself), but originally weren't: a
      // network blip (or just a slow initial load) delaying that fetch left a real window where the
      // true existing client simply isn't in `clientLedger` yet — not because it doesn't exist, but
      // because it hasn't arrived. Continue during that window finds no duplicate (there's nothing to
      // compare against) and mints a fresh one, same guest/date/venue, zero history: the exact
      // "duplicate deal with an empty build" reported live. canContinue (the button's own disabled
      // state) only checks form completeness, so nothing upstream already stops this. Refusing here,
      // the same way an actual detected duplicate is refused below, closes the window instead of
      // trying to detect a collision that the data to detect it with hasn't loaded yet.
      // ledgerReady alone isn't enough: it's set true whether the fetch SUCCEEDED or FAILED ("we
      // asked", not "we found work" — see its own comment in StudioApp.jsx) — a fetch that failed
      // outright leaves clientLedger empty just as surely as one still in flight does, and would
      // otherwise sail straight past this check into the exact same duplicate-minting gap.
      if (!ledgerReady || ledgerLoadError) {
        showMsg("Still loading existing clients — wait a moment and try Continue again", "red");
        return false;
      }
      // Only on CREATE. Editing a loaded client into a collision is a judgement call a salesperson
      // is entitled to make; minting a second copy of a deal that already exists is not.
      const dupe = findDuplicateClient();
      if (dupe) {
        showMsg(`⚠ Duplicate — ${dupe.name || "this deal"} already has a deal on this date. Use Load → to open it`, "red");
        return false;
      }
      base = { id: "CLI_" + Date.now().toString(36), sessions: [], createdAt: Date.now(), status: "ongoing", bookedAt: null, bookedBy: null, finalSession: null };
    }
    // ── AN UNCONFIRMED RENAME IS NOT A RENAME ── (BUG-18)
    // saveSession already holds identity back for exactly this case (its
    // `pendingUnconfirmedIdentity`), but Continue came through here, which wrote name/phone
    // unconditionally — so the banner said "this edit won't be saved until you confirm" and then
    // Continue saved it anyway. Reproduced live: renamed a test client, never clicked Confirm,
    // clicked Continue, and the client came back under the new name.
    // Same test the banner itself renders on, so the two can never disagree about whether a rename
    // is pending. `existing` is the already-active-deal check — a brand-new client has no prior
    // identity to protect, and whatever is typed IS its deliberate name.
    // Only name and phone are held back; every other field on the form saves as normal.
    const identityUnconfirmed = !!existing && !!loadedClientIdentityRef?.current?.name
      && (clientName.trim() !== loadedClientIdentityRef.current.name
          || clientPhone.trim() !== loadedClientIdentityRef.current.phone);
    if (identityUnconfirmed) {
      // Say so, because Continue leaves this screen — the banner that explained it goes with it,
      // and silently discarding what someone just typed is its own kind of wrong.
      // "red", not "amber": showMsg only styles red/green and anything else falls through to grey,
      // and this is a refusal to save — same register as the duplicate refusal just above.
      showMsg(`Name/phone change not saved — use "✓ Confirm rename" on Event Info to apply it`, "red");
    }
    const client = {
      ...base,
      name: identityUnconfirmed ? base.name : clientName.trim(),
      phone: identityUnconfirmed ? base.phone : phoneDigits,
      eventDate: clientDate,
      venue,
      fn,
      shift: clientShift,
      brideGroom: clientBrideGroom.trim(),
      pax: clientPax,
      // Commit 2 — multi-function: persist full functions array on the client record.
      // Function 1 mirrors the legacy top-level fields above; Functions 2+ come from extraFunctions.
      // `palette` included deliberately. This whole array is REPLACED here, and saveSession writes the
      // same Function 1 shape WITH the palette on it — so leaving it out meant whichever of the two
      // wrote last decided whether the palette survived. Pressing Continue dropped it, loadClientSession
      // then read `f0?.palette || "Custom"` and Function 1 came back on Custom having been set to
      // something else. Functions 2+ never had the problem: their palette rides inside extraFunctions.
      functions: [
        // flowerPalette and layoutUrl too, for the reason above: left out, Continue dropped them from Function 1
        { type: fn, date: clientDate, venue: venue, shift: clientShift, pax: clientPax, palette: clientPalette || "Custom", flowerPalette: clientFlowerPalette || "", layoutUrl: clientLayoutUrl || "" },
        ...extraFunctions
      ],
      createdBy: base.createdBy || authUser?.name || "—",
      lastContactAt: Date.now(),
      // A fee picked before the deal existed goes in with it; an existing deal keeps what it has (the spread above).
      ...(!existing && feeDraft !== null ? { agencyFeePct: feeDraft } : {}),
    };
    // Replace in place for an existing client — map keeps every other client's identity, so React
    // re-renders only the one row that changed. Append for a new one, which is where it went before.
    const updated = existing
      ? clientLedger.map((c) => (c && c.id === client.id ? client : c))
      : [...clientLedger, client];
    if (!existing) setActiveClientId(client.id);
    saveClientLedger(updated.slice(0, 500));
    return true;
  };

  // ── A DEAL THAT ALREADY HAS A BUILD RESUMES INTO IT, INSTEAD OF STARTING AT BROWSE ──
  // Browse is where a build BEGINS — it is the step for choosing the reference video. A client who
  // already has a build has done that, so landing them there asks them to pick a video they picked
  // days ago, and puts the work they came back for two steps away.
  // Newest first, and the first session that actually CARRIES a build wins. Sessions are stored
  // newest-first, but the newest is frequently an empty auto-save — a tick fires on a timer whether
  // or not anything was built — and an empty draft is not what anyone means by "where I left off".
  // Returns null for a brand-new client (no sessions at all), so the Browse path below is untouched
  // for a first-time deal. An LMS lead needs no separate handling: its client either has a build,
  // and resuming into it is exactly the point, or it does not and Browse is still correct.
  const findResumableBuild = () => {
    // activeClient is ctx's own memo of exactly this lookup, so it is the same object Browse's
    // session card renders from — using it keeps the two reading one source rather than two.
    const c = activeClient || clientLedger.find((x) => x && x.id === activeClientId);
    // TEMPORARY DIAGNOSTIC — remove once the resume path is confirmed working. Flat string on
    // purpose: logged as an object, DevTools collapses it and truncates at "…", which is exactly the
    // per-session detail needed to tell an empty history from an unreadable one.
    const dbg = (c?.sessions || []).map((s, i) => {
      const rows = Array.isArray(s?._fnRows) ? s._fnRows : [];
      const snaps = (s?.fnSnapshots && typeof s.fnSnapshots === "object") ? s.fnSnapshots : {};
      const built = Object.keys(snaps).filter((k) => fnSnapHasBuild(snaps[k]));
      return `#${i}(${s?.id}) rows=${rows.length} hasData=${rows.filter((r) => r?.has_data).length}`
        + ` snaps=[${Object.keys(snaps).join(",")}] built=[${built.join(",")}] flat=${fnSnapHasBuild(s)}`
        + ` total=${s?.total ?? "-"}`;
    }).join("  ||  ");
    const hit = c ? findLatestBuild(c.sessions, activeFnIdx) : null;
    console.info(`[ambria] resume? client=${activeClientId} found=${!!c} fnIdx=${activeFnIdx}`
      + ` sessions=${c?.sessions?.length ?? "-"} result=${hit ? `${hit.session.id}@fn${hit.fnIdx}` : "NULL"}`
      + `\n${dbg}`);
    if (!c) return null;
    return findLatestBuild(c.sessions, activeFnIdx);
  };

  // ═══ TEXT COLOURS ═══ (declared first — the presentation tokens below consume them)
  // Stock `textS` (#8b8fa3) measures ~3.1:1 on the white card, and the #C9A96E accent ~2.1:1 —
  // both below WCAG AA, and it's exactly the 10–11px label/meta text that used them. These stay
  // in the same hue families, just darkened into AA range (light) / lightened (dark manage mode).
  const textM = isDark ? "#A6ADC0" : "#5A6076";  // secondary body + meta — replaces `textS`  (6.4:1)
  const textL = isDark ? "#E8EBF2" : "#14141F";  // 10px uppercase field labels — full ink       (15:1)
  const gold  = isDark ? "#D9BE86" : "#8A6A2F";  // the accent used as *text*                   (5.3:1)
  const C = {                                     // status text — decorative fills stay as-is
    green:     isDark ? "#4ADE80" : "#15803D",
    emerald:   isDark ? "#34D399" : "#047857",
    indigo:    isDark ? "#A5B4FC" : "#4338CA",
    blue:      isDark ? "#93C5FD" : "#1D4ED8",
    amber:     isDark ? "#FBBF24" : "#B45309",
    amberDeep: isDark ? "#FCD34D" : "#92400E",
    purple:    isDark ? "#D8B4FE" : "#7E22CE",
    red:       isDark ? "#FCA5A5" : "#DC2626",
  };
  // `S.label` verbatim except the colour, so input/label geometry is untouched. These sit at full
  // ink now rather than the grey they carried: at 10px uppercase they're the only thing naming
  // each field, so they earn the contrast even though micro-labels are conventionally muted.
  const label = { ...S.label, color: textL };

  // ═══ PRESENTATION TOKENS ═══
  // Same theme palette as `S` (accent #C9A96E, cardBg, textP) — these only add the
  // elevation + hierarchy the flat `S.card` lacks, so the form reads as a raised sheet
  // instead of dissolving into the #FAF9F6 page background. Inputs keep `S.input`/`S.select`.
  const hairline   = isDark ? "rgba(255,255,255,0.08)" : "rgba(26,26,46,0.07)";
  // Three-layer resting elevation: contact line + mid ambient + wide soft cast, so the sheet
  // has a believable shadow on the page rather than a single flat blur.
  const liftShadow = isDark
    ? "0 1px 2px rgba(0,0,0,0.5), 0 10px 24px -12px rgba(0,0,0,0.55), 0 30px 60px -30px rgba(0,0,0,0.7)"
    : "0 1px 2px rgba(26,26,46,0.05), 0 10px 24px -12px rgba(26,26,46,0.14), 0 28px 56px -28px rgba(26,26,46,0.22)";
  const sheet      = { ...S.card, borderRadius:18, border:`1px solid ${hairline}`, boxShadow:liftShadow };
  const eyebrow    = { fontSize:9.5, fontWeight:700, letterSpacing:1.6, textTransform:"uppercase" };
  const fnBadge    = { width:26, height:26, borderRadius:9, flexShrink:0, display:"flex", alignItems:"center", justifyContent:"center", fontSize:11, fontWeight:700, color:gold, background:isDark?"rgba(201,169,110,0.14)":"#FBF4E6", border:`1px solid ${accent}33` };
  const edgeBar    = { position:"absolute", left:0, top:0, bottom:0, width:3, background:`linear-gradient(180deg,${accent},${accent}44)` };
  // ═══ HEADING FILL ═══
  // Every heading on the page is a filled deep-ink bar with gold on it — the brand panel's own two
  // colours. Ties the form to the panel instead of leaving a cream card system sitting beside an
  // unrelated dark one. Deliberately only the HEADS: filling the card bodies too would turn a form
  // people type in all day into a dark UI, which is a different decision entirely.
  const headFill = isDark ? "linear-gradient(180deg,#17142B,#100E1F)" : "linear-gradient(180deg,#221C42 0%,#15122A 100%)";
  const headText = "#F5F1E7";                        // warm off-white, not #fff — #fff on this ink reads clinical
  const headMeta = "rgba(201,169,110,0.85)";         // the accent, held back so it doesn't fight the title
  // Card head — the gilt rule + dotted title row shared by every sheet on the page.
  const sheetHead  = { padding:"14px 24px 13px", borderBottom:`1px solid rgba(201,169,110,0.22)`, background:headFill, display:"flex", alignItems:"center", gap:9, position:"relative", overflow:"hidden" };
  const giltRule   = { height:3, background:`linear-gradient(90deg,${accent},${accent}66 42%,transparent)` };
  // Gold-on-ink counterpart to fnBadge, for the badges that now sit on a filled head.
  const fnBadgeDark = { ...fnBadge, color:accent, background:"rgba(201,169,110,0.16)", border:`1px solid ${accent}55` };
  // ═══ HEAD WAVE ═══
  // Three translucent colour waves drifting through the heading bar at different speeds — gold,
  // violet and a warm rose, the page's own palette. Filled bodies rather than drawn lines: on a
  // dark ground, overlapping translucent fills mix into each other and read as depth, where
  // strokes just read as stripes.
  // Each wave is one 400-unit cycle drawn TWICE (800 wide) and travelling exactly -400. Landing on
  // a whole period is what makes the loop seamless — anything else snaps back visibly every pass.
  // The three durations are deliberately not multiples of one another, so the layers drift in and
  // out of phase and the pattern never visibly repeats.
  const WAVE_BODY = "C66 23 134 23 200 34 C266 45 334 45 400 34 C466 23 534 23 600 34 C666 45 734 45 800 34";
  const HEAD_WAVE = (
    <svg className="ei-head-wave" viewBox="0 0 400 56" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path className="ei-wave ei-wave-1" fill={accent} fillOpacity=".18"
        d={`M0 34 ${WAVE_BODY} L800 56 L0 56 Z`}/>
      <path className="ei-wave ei-wave-2" fill="#7C5CD6" fillOpacity=".26"
        d="M0 44 C66 34 134 34 200 44 C266 54 334 54 400 44 C466 34 534 34 600 44 C666 54 734 54 800 44 L800 56 L0 56 Z"/>
      <path className="ei-wave ei-wave-3" fill="#D69E8C" fillOpacity=".16"
        d="M0 26 C66 13 134 13 200 26 C266 39 334 39 400 26 C466 13 534 13 600 26 C666 39 734 39 800 26 L800 56 L0 56 Z"/>
    </svg>
  );

  // ═══ FUNCTION REMOVAL ═══
  // Hoisted out of the render map so the confirm dialog can invoke it. Reindexing logic is
  // verbatim from the previous inline `doDelete`.
  const removeFunction = (idx) => {
    // Captured BEFORE any setter below runs — this function's real identity (type/date/venue) at
    // the moment of deletion, for reindexEventOrderForRemoval's own identity check (it refuses to
    // touch the server's functionsDetail unless the entry at removedIdx genuinely matches this,
    // the same "don't trust a bare index" reasoning as persistDeptSnapshot's Sangeeta-incident
    // guard). idx===0 removes the top-level client fields (promoted from extraFunctions[0] below,
    // not an array splice) — its OWN identity is whatever those fields hold right now.
    const removedIdentity = idx === 0 ? { type: fn, date: clientDate, venue } : (extraFunctions[idx - 1] || null);
    // Same moment, same "capture before any setter runs" reasoning, but shift/venueOther too — the
    // full identity mergeLmsFunctions' Pass 1T matches tombstones against (see recordRemovedLmsFunction,
    // StudioApp.jsx), not just the narrower {type,date,venue} reindexEventOrderForRemoval needs.
    const removedExtra = extraFunctions[idx - 1] || null;
    const removedTombstone = idx === 0
      ? { type: fn, date: clientDate, shift: clientShift, venue, venueOther: clientVenueOther }
      // An explicit minimal shape, not the whole extraFunctions[idx-1] object — that one also carries
      // pax/palette/flowerPalette/layoutUrl, none of which matchRemovedTombstones (sessionData.js)
      // reads, and storing them would just be unused weight in the tombstone (regression review,
      // minor finding m1).
      : removedExtra && { type: removedExtra.type, date: removedExtra.date, shift: removedExtra.shift, venue: removedExtra.venue, venueOther: removedExtra.venueOther };
    // Was the function being removed the one currently LIVE in Build (zoneConfig/zoneElements/etc,
    // as opposed to sitting frozen in fnBuilds)? If so, that live canvas is about to be relabelled
    // under whatever function ends up at the new activeFnIdx — a different function's real saved
    // build, or (idx===0) the promoted Fn1's — and left alone it would silently carry the JUST-
    // DELETED function's leftover data forward under that new label. The next fn-switch would then
    // snapshot that stale garbage and overwrite the real function's build with it. See the fix below.
    const wasActive = idx === activeFnIdx;
    if (idx === 0) {
      // Function 1 is not an array entry — it lives in the top-level client fields. Removing it
      // therefore means PROMOTING the next function into that slot, not splicing. Guarded by
      // canDelete so it can never run when there is nothing to promote: an event with zero
      // functions has no date, no venue and nothing to price.
      const next = extraFunctions[0];
      if (!next) return;
      setFn(next.type || "");
      setClientDate(next.date || "");
      setVenue(next.venue || "");
      setClientVenueOther(next.venueOther || "");
      setClientShift(next.shift || "");
      setClientPax(next.pax || "");
      setClientPalette(next.palette || "Custom");
      setClientFlowerPalette(next.flowerPalette || "");
      setClientLayoutUrl(next.layoutUrl || "");
      setExtraFunctions(prev => prev.slice(1));
    } else {
      setExtraFunctions(prev => prev.filter((_, i) => i !== idx - 1));
    }
    // fnBuilds is keyed by function INDEX, so every build above the removed one now belongs to the
    // wrong function. Drop the removed function's build and shift the rest down. Without this,
    // deleting function 2 silently moved function 3's zones onto function 2 — and deleting
    // function 1 would have shifted every build in the deal.
    // Computed plainly (not via setFnBuilds's updater) so `restoreBuildState` below can read the
    // reindexed map in the same tick — the updater form wouldn't have committed yet.
    const reindexedBuilds = {};
    Object.entries(fnBuilds || {}).forEach(([k, v]) => {
      const i = Number(k);
      if (i === idx) return;                 // the removed function's own build goes with it
      reindexedBuilds[i > idx ? i - 1 : i] = v;
    });
    setFnBuilds(reindexedBuilds);
    // Same reindexing problem, for the NEXT saveSession's price carry-forward — see
    // pendingFnTotalsRemapRef's own comment (StudioApp.jsx) for why that can't just read the
    // previous save's fnTotals by raw position once a removal has shifted everything down. Wraps
    // whatever resolver is already pending (identity if none) with one more shift — composes
    // correctly across any number of removals, and across a load's own resolver too (no more
    // needing to detect/discard a differently-shaped prior value).
    const prevResolve = pendingFnTotalsRemapRef.current || ((i) => i);
    pendingFnTotalsRemapRef.current = (i) => prevResolve(i < idx ? i : i + 1);
    // Deal Check's own per-function state (manual items, kit edits, card assignments, floral
    // allocations, collapsed-section UI) has the identical reindexing problem fnBuilds just got
    // fixed above, for the same reason — see reindexDealCheckStateForRemoval's own top comment.
    reindexDealCheckStateForRemoval(idx);
    // Same again for the server's own event_orders copy — functionsDetail itself (what every IMS
    // PDF/display reads) plus IMS Dept Ops' carpet/fabric choices — see
    // reindexEventOrderForRemoval's own top comment for why a plain patch-not-filter sync
    // (persistDeptSnapshot/persistBuildLayoutSnapshot) can never remove a deleted function on its
    // own, and why this has to be its own explicit, identity-checked write.
    reindexEventOrderForRemoval(idx, removedIdentity);
    // LMS's own contract record doesn't know this just happened — without this, the next "Load →"
    // of the same LMS lead silently re-adds the function just removed (owner report 2026-12-13,
    // client KAMAL/9811292273). See recordRemovedLmsFunction's own comment, StudioApp.jsx.
    recordRemovedLmsFunction(removedTombstone);
    // And once more for DealCheckOverlay's own local kitHandEditsRef, which lives in a different
    // component and isn't reachable from here directly — see lastFnRemoval's own comment.
    setLastFnRemoval({ idx });
    if (expandedFnIdx >= idx) setExpandedFnIdx(Math.max(0, expandedFnIdx - 1));
    const newActiveIdx = activeFnIdx >= idx ? Math.max(0, activeFnIdx - 1) : activeFnIdx;
    if (activeFnIdx >= idx) setActiveFnIdx(newActiveIdx); // Commit 3 — keep pill on same semantic function after reindex
    // The removed function WAS live — pull whatever function now sits at newActiveIdx's real saved
    // build back into live state (or blank it if that function has never been visited/built). Without
    // this the just-deleted function's leftover zoneConfig/zoneElements rides along mislabeled as the
    // new active function, and the next fn-switch snapshots that garbage over the real one's build.
    if (wasActive) restoreBuildState(reindexedBuilds[newActiveIdx] || null);
    // Force an IMMEDIATE real save (owner report, 2026-11-14: deleting a function, then reloading
    // the deal from Event Info shortly after, brought it right back) — removing a function only ever
    // scheduled the normal 1.5s debounced save (extraFunctions/fnBuilds are in that effect's own
    // deps), same gap this codebase already fixed once for dcCustomItems ("add one, refresh shortly
    // after, it's gone") — a deliberate, isolated action someone makes and then immediately
    // navigates away from, not something safe to trust a timer to catch. setTimeout(0), not a direct
    // call: the setters above are async, and autoSaveBuild reads the build via saveSessionRef's
    // closure, which only reflects this removal once those commits have actually landed.
    setTimeout(() => autoSaveBuild({ edited: true }), 0);
  };
  const cancelRemove = () => {
    setConfirmRemove(null);
    showMsg("Removal cancelled", "grey");
  };
  const commitRemove = () => {
    if (!confirmRemove) return;
    const { idx, type } = confirmRemove;
    removeFunction(idx);
    setConfirmRemove(null);
    showMsg(`🗑 Function ${idx + 1}${type ? ` — ${type}` : ""} removed`, "green");
  };

  // Esc closes the dialog, matching what the native confirm() used to do.
  useEffect(() => {
    if (!confirmRemove) return;
    const onKey = (e) => { if (e.key === "Escape") cancelRemove(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmRemove]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── "Others" (new/custom) venue — still mid-setup? ──
  // Shared with the per-function card's own new-venue panel below (same variables, same result) so
  // the two can never disagree about whether Function 1's venue still needs a trip rate/gensets.
  //
  // othersVenueName: the typed custom-venue text (clientVenueOther) — used ONLY to decide whether a
  // name has been typed yet ("New venue name" vs. moving on to trip rate/gensets). NOT what gets
  // resolved against trVenues below: an LMS lead can set `venue` straight to the literal sentinel
  // "Others" while `clientVenueOther` holds a DIFFERENT, already-priced property name (see the LMS
  // loader) — resolving on that instead of `venue` let the gate/panel both wave this through as
  // "already priced" while Build's own transportCalc, which resolves on `venue` verbatim, still saw
  // the unresolvable literal "Others" and priced transport at ₹0 anyway (regression review: the two
  // sides must check the exact same input or they can silently disagree). Resolving on `venue` alone
  // means this LMS case correctly stays gated until the salesperson either types a real answer into
  // the revealed field (which syncs straight into `venue`, see its own onChange) or picks the real
  // sub-venue from the dropdown.
  const othersVenueName = (clientVenueOther || "").trim();
  // needsCustomVenueSetup: picked "Others", or typed a custom name (which also writes itself into
  // `venue`, so this clause and the resolve below end up checking the same thing in that case), AND
  // not yet actually priced. Deliberately resolveTrVenue — the SAME lookup transport pricing itself
  // uses — never "is this name in the venues list": autoPersistCustomVenue (onBlur of the name
  // field) registers the TYPED NAME into the venues table the moment the field is left, before any
  // rate/gensets exist, so list-membership alone flips true long before the venue is actually
  // priced. A gate (or this panel's own visibility) built on list-membership would stop asking for a
  // trip rate the instant someone tabs out of the name field — "type a name, tab away, Continue"
  // would then still produce ₹0 transport (owner report, 2026-11-16, root cause confirmed by
  // regression review). The duplicate-name warning a little further down is a related but distinct
  // check — see its own comment for why it must NOT treat this deal's own just-auto-registered,
  // still-unpriced name as a duplicate (that dead-ends Continue with no field left to fix it).
  const needsCustomVenueSetup = (venue === "Others" || !!othersVenueName)
    && !resolveTrVenue(trVenues, venue, venueParents);

  // Continue gating — requires a complete 10-digit phone, not merely a non-empty one, and a date.
  // Scope is Function 1, matching where Event Type is already enforced. Functions 2+ are checked by
  // neither, so a half-filled extra function can't lock the deal shut — see the note by the Event
  // Date asterisk in the function card.
  const missing = [
    !clientName.trim() && "Guest name",
    // Say what is wrong with it: a number typed one digit short read as "Missing - Phone" although the field was filled in.
    !phoneOk && (phoneDigits.length ? `Phone (${phoneDigits.length} of 10 digits)` : "Phone"),
    !fn && "Event type",
    !clientDate && "Event date",
    // Venue and Shift join the gate. Both are load-bearing downstream, which is why asking for them
    // here is worth a blocked button: venue sets the trip rate and genset count that transport is
    // priced on, and shift feeds the manpower plan. Leaving either blank produced a deal that
    // costed as if the venue were "new" and the day had no shift.
    !venue && "Venue",
    // A brand-new venue passes the bare !venue check above on its own (non-empty either way)
    // without this — see needsCustomVenueSetup's own comment for why list-membership alone can't
    // be trusted to mean "actually priced".
    needsCustomVenueSetup && (!othersVenueName ? "New venue name" : !(customTripRate > 0) ? "Est. trip rate" : customGensets == null ? "Gensets needed" : false),
    !clientShift && "Shift",
  ].filter(Boolean);
  const canContinue = missing.length === 0;
  // Continue resumes into Build when the client already has a build (findResumableBuild below), so the label says so
  // (review 2026-12-15: it read "Continue to Browse" and then opened Build).
  const willResume = useMemo(() => {
    const c = activeClient || clientLedger.find((x) => x && x.id === activeClientId);
    return !!(c && findLatestBuild(c.sessions, activeFnIdx));
  }, [activeClient, clientLedger, activeClientId, activeFnIdx]);

  // ═══ INTERACTION LAYER ═══
  // The Studio tree is inline-styles (`S`), which can't express :hover/:focus-visible or media
  // queries — so motion, hover states AND the page's responsive skeleton live in one scoped sheet
  // keyed off `.ei-` classes. `!important` is required because inline styles otherwise win.
  const hoverCSS = `
.ei-root{position:relative}
.ei-root > *{position:relative;z-index:1}
.ei-root > .ei-glow{z-index:0}
/* Ambient gold wash where the header used to sit. Without it the page starts on bare cream and
   the whole screen reads as unfinished rather than deliberately bare. */
/* top:0, not the -140px this used to sit at: the brief now scrolls inside .ei-formside, and
   anything above that box's content edge is clipped by its own overflow. The gradient's focus is
   already at 50% 0%, so the brightest part lands on the top edge either way. */
.ei-glow{position:absolute;top:0;left:0;right:0;height:520px;pointer-events:none;
  background:radial-gradient(52% 58% at 50% 0%, ${isDark?"rgba(201,169,110,0.13)":"rgba(201,169,110,0.24)"} 0%, ${isDark?"rgba(201,169,110,0)":"rgba(201,169,110,0)"} 72%);
  filter:blur(8px);animation:eiBreathe 13s ease-in-out infinite}
@keyframes eiBreathe{0%,100%{opacity:.78;transform:scale(1)}50%{opacity:1;transform:scale(1.06)}}
/* ── PAGE SKELETON ──
   --ei-pw is the panel's width: the offset the brief is pushed by and the wash blobs are anchored
   from. It drops to 0 where the panel is hidden, so everything re-anchors off one number.
   The panel is FIXED and lives outside .ei-split, not sticky inside it. Sticky was the obvious
   choice and it worked until .ei-split needed overflow-x:clip — an ancestor with non-visible
   overflow becomes the sticky scroll container, and since .ei-split doesn't scroll, the panel
   quietly stopped sticking and scrolled away as a 100vh block in the flow. That also padded the
   document: a 100vh flex item floors the container's height even once the content is shorter.
   Fixed takes it out of flow entirely, so neither can happen again.
   overflow-x:clip and not hidden: hidden would make .ei-split a scroll container of its own. */
/* Panel width lives here and nowhere else — the panel, its cast shadow, the brief's left offset and
   the wash blobs' anchors all read it, so widening the panel is this one number. */
.ei-view{--ei-pw:560px;--ei-iw:360px}
/* THE PAGE DOES NOT SCROLL. Locked to exactly one viewport, so the panel, the wash and the whole
   frame hold still. The brief is the only thing that moves, and it moves inside its own column —
   which it has to, because a deal with four functions and a list of LMS matches is taller than any
   screen. Without this the entire page scrolled as one, dragging the panel and the background up
   with it. Nothing here may use min-height: the moment the content can push the frame taller than
   100vh, the document scrolls again and we're back to the same behaviour. */
/* Both heights subtract the app header (--ei-hdr, measured in JS — see the root element). This view
   sits BELOW that sticky header in normal flow, so a plain 100dvh made the document exactly
   header-height too tall and put a second scrollbar next to the form column's own. The fallback of
   0px is the bare Event Info case, which renders no header. */
.ei-split{position:relative;height:calc(100vh - var(--ei-hdr, 0px));height:calc(100dvh - var(--ei-hdr, 0px));overflow:hidden}
.ei-formside{margin-left:var(--ei-pw);min-width:0;position:relative;z-index:1;
  height:calc(100vh - var(--ei-hdr, 0px));height:calc(100dvh - var(--ei-hdr, 0px));overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain}
/* Bottom padding is breathing room at the end of the column's own scroll, not clearance for a
   page scrollbar any more — 110px of it just read as dead space. */
.ei-shell{max-width:720px;margin:0 auto;padding:22px 26px 44px;position:relative;z-index:1}
/* ── AMBIENT WASH ── the same idea as the panel's blobs. Three big colour fields drifting on long
   mismatched loops (37/47/41s) so they never line up into a pattern you'd notice.
   Offsets are in px from the top, NOT percentages: this column is as tall as the deal is long, so
   a blob at "top:34%" lands somewhere past the fold on a four-function wedding and is never seen.
   Each also pulses its own opacity — on a field this soft, a slow fade reads as movement far more
   than the drift does. They sit under the cards, which keep their own shadows and stay legible.
   Spans the WHOLE split, not just the form column: the panel's curve cuts into its own column, and
   whatever it gives back has to be washed cream like the rest. Scoped to the form column it left a
   hard vertical seam down the page at x=500 — washed on one side, bare root cream on the other.
   Smudged, not stacked: the layer carries the page colour itself and the fields sit on it in
   mix-blend-mode:multiply, so where two overlap they mix into a deeper pigment the way wet media
   would, instead of reading as two separate lights laid over each other. The blend needs a real
   backdrop to act on — hence the background here, and it has to be on THIS element because z-index
   isolates the children's blending to inside it. */
/* ── KEEP THIS LAYER ── A hidden tab has its compositing layers discarded, and coming back rebuilds
   them: here that means re-rasterising 80px-blurred blobs and a blend-mode stack, which shows as a
   flash on fast tab switching. translateZ(0) plus backface-visibility promotes the wash to a layer
   of its own and keeps it there; contain:paint stops its repaints escaping into the page. */
.ei-wash{position:absolute;inset:0;z-index:0;pointer-events:none;overflow:hidden;
    transform:translateZ(0);backface-visibility:hidden;contain:paint;
  background:${isDark?"#0F0F1A":"#FAF9F6"}}
/* Irregular radii instead of circles, and heavy blur. The shapes are static — only transform
   animates. Morphing border-radius would repaint an 80px-blurred 720px box every frame; rotating
   an already-lopsided shape reads as the same slow churn and stays on the compositor. */
/* ── NO BLEND MODE ON A MOVING ELEMENT, IN LIGHT MODE ──
   mix-blend-mode makes an element's paint depend on its BACKDROP, so anything that moves it
   invalidates the blend and the pair has to be re-composited — every frame, for the life of the page.
   Three 720px boxes under an 80px blur, each drifting on its own clock, is that work three times
   over, and on Mac it showed as the background flickering after a load.
   It costs nothing to drop here: multiply against a near-white ground returns the colour itself, and
   this ground is #FAF9F6. The alphas are unchanged and the blobs land the same — the only real
   difference is where two of them overlap, which multiply darkened slightly more.
   Dark mode keeps it. There the ground is near-black, where multiply is doing actual work (it is what
   holds the blobs down to a hint), and matching that by hand would be guesswork against a look
   nobody has reported a problem with. */
.ei-wash span{position:absolute;display:block;filter:blur(80px);
  mix-blend-mode:${isDark ? "multiply" : "normal"}}
.ei-wash-a{width:760px;height:700px;top:-190px;left:calc(var(--ei-pw) - 150px);
  border-radius:62% 38% 46% 54% / 54% 47% 53% 46%;
  background:radial-gradient(circle,rgba(201,169,110,0.38) 0%,rgba(201,169,110,0) 70%);
  animation:eiWashA 37s ease-in-out infinite}
.ei-wash-b{width:640px;height:700px;top:110px;right:-170px;
  border-radius:41% 59% 66% 34% / 38% 62% 38% 62%;
  background:radial-gradient(circle,rgba(214,158,140,0.32) 0%,rgba(214,158,140,0) 72%);
  animation:eiWashB 47s ease-in-out infinite}
.ei-wash-c{width:740px;height:660px;top:540px;left:calc(var(--ei-pw) + 12%);
  border-radius:55% 45% 33% 67% / 61% 39% 61% 39%;
  background:radial-gradient(circle,rgba(124,92,214,0.20) 0%,rgba(124,92,214,0) 74%);
  animation:eiWashC 41s ease-in-out infinite}
/* Wave bands. Blurred hard, which is what turns five stroked paths into folds of light rather than
   five fat curves — without it the round stroke ends and the constant width give the trick away.
   Static, so the blur is rasterised once and never recomputed.
   Sits under the grain, so the chalk falls over it and it reads as printed into the surface. */
.ei-ripple{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;filter:blur(24px)}
/* Each band swells on its own clock. The alternate direction is doing real work here: it plays the
   keyframes backwards on the return leg, so the motion reverses smoothly and never has to land
   back on its start. A seamless forward loop would mean translating by exactly one wave period,
   and every band has a different period — five bespoke keyframe sets to avoid a snap that
   alternate removes for free. The durations share no common factor, so the five never line up
   into a single pulse. */
.ei-band{transform-box:view-box;transform-origin:center;will-change:transform}
.ei-band-0{animation:eiBand0 34s ease-in-out infinite alternate}
.ei-band-1{animation:eiBand1 45s ease-in-out infinite alternate}
.ei-band-2{animation:eiBand2 38s ease-in-out infinite alternate}
.ei-band-3{animation:eiBand3 53s ease-in-out infinite alternate}
.ei-band-4{animation:eiBand4 41s ease-in-out infinite alternate}
@keyframes eiBand0{from{transform:translate(0,0) scaleY(1)}to{transform:translate(-72px,18px) scaleY(1.1)}}
@keyframes eiBand1{from{transform:translate(0,0) scaleY(1.06)}to{transform:translate(86px,-24px) scaleY(0.94)}}
@keyframes eiBand2{from{transform:translate(0,0) scaleY(0.96)}to{transform:translate(-94px,14px) scaleY(1.12)}}
@keyframes eiBand3{from{transform:translate(0,0) scaleY(1.08)}to{transform:translate(64px,-30px) scaleY(0.95)}}
@keyframes eiBand4{from{transform:translate(0,0) scaleY(1)}to{transform:translate(-78px,22px) scaleY(1.09)}}
/* ── HEAD WAVE ── An absolutely positioned child paints above in-flow siblings regardless of DOM
   order, so without lifting the row's own content the wave would sit ON TOP of the title. Hence
   z-index 1 on the children and 0 on the wave, with the wave's selector made more specific so it
   wins over the blanket child rule. The mask fades it out across the left 40%, where the titles
   are — a decoration behind a heading has to get out of the heading's way. */
.ei-headrow > *{position:relative;z-index:1}
.ei-headrow > .ei-head-wave{position:absolute;inset:0;width:100%;height:100%;z-index:0;pointer-events:none;
  -webkit-mask-image:linear-gradient(90deg,transparent 0%,transparent 28%,rgba(0,0,0,.55) 58%,#000 100%);
  mask-image:linear-gradient(90deg,transparent 0%,transparent 28%,rgba(0,0,0,.55) 58%,#000 100%)}
/* transform-box:view-box pins the transform to the viewBox's units, so translateX(-400px) means
   400 USER units — exactly one wave period — and not 400 screen pixels. Without it the distance
   would depend on how wide the bar happens to be and the loop would jump. */
.ei-wave{transform-box:view-box;transform-origin:0 0;will-change:transform}
.ei-wave-1{animation:eiWaveDrift 19s linear infinite}
.ei-wave-2{animation:eiWaveDrift 27s linear infinite}
.ei-wave-3{animation:eiWaveDrift 23s linear infinite reverse}
@keyframes eiWaveDrift{from{transform:translateX(0)}to{transform:translateX(-400px)}}
/* Grain, tiled from a 220px turbulence tile so it's one small paint rather than a full-page
   filter. This is what stops the blend reading as clean airbrush and pushes it toward chalk. */
.ei-grain{position:absolute;inset:0;pointer-events:none;opacity:.5;mix-blend-mode:multiply;
  background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='220' height='220' filter='url(%23n)' opacity='0.28'/%3E%3C/svg%3E");
  background-size:220px 220px}
@keyframes eiWashA{0%,100%{transform:translate(0,0) rotate(0deg) scale(1);opacity:.75}
  50%{transform:translate(130px,90px) rotate(26deg) scale(1.22);opacity:1}}
@keyframes eiWashB{0%,100%{transform:translate(0,0) rotate(0deg) scale(1.14);opacity:1}
  50%{transform:translate(-150px,120px) rotate(-32deg) scale(0.88);opacity:.6}}
@keyframes eiWashC{0%,100%{transform:translate(0,0) rotate(0deg) scale(0.95);opacity:.65}
  50%{transform:translate(110px,-95px) rotate(21deg) scale(1.2);opacity:1}}
/* One centred column, read top to bottom: who the deal is for, what they're holding, then the
   way forward. Side-by-side cards left too much dead air under whichever column ran short. */
.ei-stack{display:flex;flex-direction:column;gap:18px;min-width:0}
/* min-width:0 on the children matters: a 1fr track floors at the item's min-content width, and a
   select measures that against its LONGEST option — the venue list has some long ones, which was
   forcing the tracks (and the page) wider than the column. */
.ei-two{display:grid;grid-template-columns:1fr 1fr;gap:18px}
.ei-two > *{min-width:0}
.ei-two select,.ei-two input{max-width:100%}
/* ══ BRAND PANEL ══
   Every moving layer animates transform/opacity only, so none of it triggers layout while typing. */
/* The right edge is a curve, not a straight line — clip-path in objectBoundingBox units so the
   shape scales with the panel instead of being pinned to pixel coordinates. The panel is wider than
   it looks because the curve eats into it: at the waist (80% across) only four fifths of the width
   survives, and the mark has to sit inside THAT. Hence justify-content:flex-start with the inner
   block centred on the narrow band — centring on the full width would drift it into the curve.
   Sits outside .ei-split so no ancestor overflow rule can clip it or govern its positioning. */
/* The shadow the curved edge casts onto the page.
   Not box-shadow: that draws on the border box and the clip-path then cuts it away, so it would
   trace a rectangle rather than the curve. Not filter:drop-shadow on the panel either — that would
   re-rasterise a full-height column holding a photograph, three blurred layers and a moving sheen on
   every animation frame. This is the same path, filled once and blurred, parked behind the panel
   and in front of the page. Nothing in it animates, so it costs nothing after first paint.
   Sits at z-index 2 — above the form column (1) so the shadow actually falls on the page, below
   the panel (3) so the panel covers everything but the bleed past its edge. */
.ei-brand-shadow{position:fixed;top:0;left:0;width:var(--ei-pw);height:100vh;height:100dvh;z-index:2;pointer-events:none;
  filter:blur(20px);opacity:.45;transform:translateX(7px)}
.ei-brand-shadow svg{display:block;width:100%;height:100%}
.ei-brand{position:fixed;top:0;left:0;width:var(--ei-pw);height:100vh;height:100dvh;overflow:hidden;z-index:3;
  background:linear-gradient(150deg,#0F0F1A 0%,#191430 46%,#2d1b69 100%);
  display:flex;align-items:center;justify-content:flex-start;isolation:isolate;
  clip-path:url(#eiBrandCurve)}
.ei-brand-defs{position:absolute;width:0;height:0;pointer-events:none}
/* Gold rim tracing the curve. It's inside the clipped panel, so the outer half of the stroke is
   cut away — width 3 to leave ~1.5px showing. non-scaling-stroke keeps it even, since the
   viewBox is squashed from 1×1 to 500×viewport and would otherwise smear the line. */
.ei-brand-edge{position:absolute;inset:0;width:100%;height:100%;z-index:3;pointer-events:none}
.ei-brand-blob{position:absolute;border-radius:50%;pointer-events:none;filter:blur(46px)}
.ei-blob-a{width:430px;height:430px;top:-120px;left:-140px;
  background:radial-gradient(circle,rgba(201,169,110,0.42) 0%,rgba(201,169,110,0) 70%);
  animation:eiDriftA 21s ease-in-out infinite}
.ei-blob-b{width:380px;height:380px;bottom:-110px;right:-130px;
  background:radial-gradient(circle,rgba(139,115,85,0.5) 0%,rgba(45,27,105,0) 72%);
  animation:eiDriftB 27s ease-in-out infinite}
/* object-fit via background-size:cover — the panel is a tall, narrow column, so any photo
   has to be centre-cropped to it rather than letterboxed.
   Ken Burns: a 46s drift so slow you register it as depth rather than movement. It never scales
   below 1.06, because at 1.0 a fractional rounding on the transform can expose a hairline of panel
   down one edge. */
/* inset:-4%, not 0. The layer is deliberately larger than the panel so no rounding on the scale
   transform, and no sub-pixel edge, can leave a strip of the dark gradient showing down one side.
   The panel's overflow:hidden and clip-path trim the excess, so nothing escapes the curve. */
.ei-brand-img{position:absolute;inset:-4%;z-index:0;background-size:cover;background-position:center;
  animation:eiKen 46s ease-in-out infinite alternate}
@keyframes eiKen{0%{transform:scale(1.06)}100%{transform:scale(1.17) translateY(-2%)}}
/* Candlelight. Irregular keyframe spacing on purpose — evenly spaced stops read as a pulse, and a
   flame doesn't pulse. Parked low in the column where the candles in the photograph are. */
.ei-ember{position:absolute;left:50%;bottom:6%;width:360px;height:360px;border-radius:50%;
  pointer-events:none;z-index:1;filter:blur(44px);
  background:radial-gradient(circle,rgba(255,176,74,0.30) 0%,rgba(255,176,74,0) 70%);
  animation:eiFlicker 5.5s ease-in-out infinite}
@keyframes eiFlicker{
  0%,100%{opacity:.55;transform:translateX(-50%) scale(1)}
  22%{opacity:.88;transform:translateX(-50%) scale(1.06)}
  41%{opacity:.48;transform:translateX(-50%) scale(0.97)}
  67%{opacity:.92;transform:translateX(-50%) scale(1.08)}
  83%{opacity:.6;transform:translateX(-50%) scale(1.01)}}
/* Light sweeping the panel end to end. It used to be parented to the logo, which caused both of
   the things wrong with it: clipped to the logo's box it read as a moving RECTANGLE rather than a
   gleam, and it appeared to give up halfway because translateX percentages resolve against the
   ELEMENT's own width — 340% of a band 42% as wide as its parent is nowhere near a full crossing
   of the parent. Anchored to the panel and travelling -120% to 340% of its own width, it now runs
   from fully off the left edge to fully off the right.
   Blurred, and feathered to transparent at both ends, so it's a gleam and not a lit box. Extends
   past the top and bottom because the skew would otherwise leave triangular gaps at the corners.
   z-index 4 puts it over the logo (2) and the gold rim (3): light falls ON things.
   translateX rather than the left offset, so it stays on the compositor instead of laying the box
   out 60 times a second. */
.ei-sheen{position:absolute;top:-20%;bottom:-20%;left:0;width:42%;z-index:4;pointer-events:none;
  filter:blur(14px);
  background:linear-gradient(90deg,rgba(255,246,222,0) 0%,rgba(255,246,222,0.12) 38%,rgba(255,246,222,0.28) 50%,rgba(255,246,222,0.12) 62%,rgba(255,246,222,0) 100%);
  animation:eiSheen 9s ease-in-out infinite}
@keyframes eiSheen{0%{transform:translateX(-120%) skewX(-12deg)}
  55%,100%{transform:translateX(340%) skewX(-12deg)}}
/* One-shot on mount — the logo settles in rather than being there abruptly. fill-mode both holds
   the end state, and re-renders don't replay it: a CSS animation only restarts on remount. */
.ei-brand-inner{animation:eiEnter 1.1s cubic-bezier(.22,1,.36,1) both}
@keyframes eiEnter{0%{opacity:0;transform:translateY(16px)}100%{opacity:1;transform:none}}
/* Vignette + a fine grain, both static — they stop the gradient banding on wide screens. */
.ei-brand-veil{position:absolute;inset:0;pointer-events:none;z-index:1;
  background:radial-gradient(78% 62% at 50% 42%,rgba(0,0,0,0) 0%,rgba(0,0,0,0.42) 100%)}
/* Over a photograph the veil stops being a vignette and becomes a scrim: a candlelit table is busy
   and light in the middle, exactly where the logo sits, so this darkens the whole column rather
   than just its corners. Without it the wordmark lands on highlights and stops being readable. */
.ei-brand-photo .ei-brand-veil{
  background:linear-gradient(180deg,rgba(9,9,20,0.80) 0%,rgba(9,9,20,0.58) 40%,rgba(9,9,20,0.86) 100%)}
/* The drifting blobs read as atmosphere over a flat gradient and as smears over a photograph. */
.ei-brand-photo .ei-brand-blob{opacity:.3}
/* Centred in what survives at the waist, not in the full panel. BRAND_CURVE pulls the edge in to
   0.80 of the width there, so the usable band is 0.8 * --ei-pw and the block is centred in that.
   BOTH numbers are variables. The block width used to be hard-coded at 360 inside this formula as
   well as declared on the rule, so narrowing the panel for a tablet without also editing the
   formula computed a NEGATIVE offset and pushed the logo off the left edge of the screen. */
.ei-brand-inner{position:relative;z-index:2;text-align:center;width:var(--ei-iw);
  margin-left:calc((var(--ei-pw) * 0.8 - var(--ei-iw)) / 2)}
/* The artwork. The supplied PNG is a 4258x2838 canvas with the logo occupying only the middle
   ~60% wide by ~27% tall — the rest is transparent margin. Rendered plain it would sit tiny in a
   tall empty box, so the negative vertical margins pull the surrounding layout back in over that
   dead space (they don't crop — transparent pixels simply overlap nothing). Re-export the artwork
   tightly cropped and this can go back to margin:0. */
/* A PERCENTAGE margin, not px. Percentage margins resolve against the containing block's WIDTH, so
   this tracks the artwork's own transparent padding (~24% of the rendered width) at any size. It
   was -80px, tuned for the 360px desktop block — at the 220px block portrait uses, the image is
   only ~147px tall and -160px of margin collapsed it out of existence. */
.ei-logo-img{display:block;width:100%;height:auto;margin:-23% auto}
/* ── FALLBACK LOGO ── Heavy geometric caps, barely tracked, with a lowercase I carrying a round dot,
   over a gold DESIGN & DECOR set tight beneath it on wide tracking. Outfit at 800 is the nearest
   geometric the app already loads, so this costs no extra font request.
   TONE INVERTED: the artwork sets AMBRIA *darker* than its own background — a recessed, tonal
   treatment that leaves the gold tagline carrying all the emphasis. That only works on the mid
   slate it was drawn on; against this panel, which is far darker, a darker-still wordmark would
   disappear. So the wordmark takes the ivory sweep instead and the two marks that are actually
   yellow in the artwork — the dot and the tagline — keep the logo's own yellow. */
.ei-wordmark{font-family:'Outfit',system-ui,sans-serif !important;
  font-size:46px;font-weight:800;letter-spacing:1px;line-height:1;
  padding-left:1px; /* offsets the trailing letter-space so the word optically centres */
  background:linear-gradient(100deg,#8B7355 0%,#E8DCC2 26%,#FFFBF2 47%,#E8DCC2 68%,#8B7355 100%);
  background-size:220% 100%;-webkit-background-clip:text;background-clip:text;
  color:transparent;-webkit-text-fill-color:transparent;
  animation:eiShimmer 7.5s linear infinite}
/* The I is a bare stem; its dot is a child element, so it keeps the logo's yellow instead of being
   swallowed by the wordmark's clipped gradient (background-clip:text only clips the element's OWN
   background — a child's paints normally on top). */
.ei-logo-i{position:relative;display:inline-block}
.ei-logo-dot{position:absolute;top:-0.34em;left:50%;transform:translateX(-50%);
  width:0.19em;height:0.19em;border-radius:50%;background:${LOGO_GOLD};display:block}
/* Sits tight under the wordmark, the way the artwork tucks it in — not floated away from it. */
.ei-tagline{margin-top:9px;font-size:12.5px;font-weight:700;letter-spacing:5px;text-transform:uppercase;
  color:${LOGO_GOLD}}
.ei-brand-rule{width:74px;height:1px;margin:30px auto 0;transform-origin:center;
  background:linear-gradient(90deg,transparent,${accent},transparent);
  animation:eiRule 5s ease-in-out infinite}
/* Motes drifting up through the panel. Fixed offsets/delays rather than random ones — random would
   re-roll on every keystroke's re-render and make them jump. */
.ei-mote{position:absolute;bottom:-14px;border-radius:50%;background:${accent};pointer-events:none;
  animation:eiRise linear infinite}
@keyframes eiDriftA{0%,100%{transform:translate(0,0) scale(1)}50%{transform:translate(46px,58px) scale(1.16)}}
@keyframes eiDriftB{0%,100%{transform:translate(0,0) scale(1.06)}50%{transform:translate(-52px,-44px) scale(0.9)}}
@keyframes eiShimmer{0%{background-position:220% 0}100%{background-position:-220% 0}}
@keyframes eiRule{0%,100%{opacity:.4;transform:scaleX(.62)}50%{opacity:1;transform:scaleX(1)}}
@keyframes eiRise{0%{transform:translateY(0) scale(1);opacity:0}
  14%{opacity:.75}82%{opacity:.4}100%{transform:translateY(-78vh) scale(.45);opacity:0}}
/* ── DISPLAY TYPE ── Playfair for the page title and every card title; Cinzel for the wordmark.
   Both need !important: StudioApp sets font-family Outfit on the universal selector with
   !important, and an !important stylesheet declaration beats a plain inline style. A class
   (0,1,0) outranks the universal selector (0,0,0) when both are important, so these win
   without having to be inlined on each element.
   Deliberately display-only — the 10px uppercase field labels stay in Outfit, where a serif at
   that size stops being legible and starts being decoration. */
.ei-display{font-family:'Playfair Display',Georgia,'Times New Roman',serif !important}
/* The page title alone. Cormorant Garamond is an old-style face where Playfair is a didone — the
   italic is genuinely calligraphic rather than a steeply slanted roman, which is the difference
   you can see between the two. It sets SMALL for its point size (low x-height, narrow), so it
   needs roughly a fifth more size than Playfair to carry the same weight on the page. */
.ei-hero-face{font-family:'Cormorant Garamond','Playfair Display',Georgia,serif !important}
/* Title divider. Solid run, diamond, then a fade — the fade is what keeps it from reading as an
   underline that got cut off: a rule of fixed length under a heading always looks like it was
   meant to reach something and didn't.
   width:100% and no cap. The heading and this rule share a column inside the hero's flex row, and
   that column is sized by its widest child — the title. So full width here IS the title's width,
   and it re-measures itself if the type ever changes. It was capped in ch before, which was wrong:
   ch resolves against THIS element's 16px font, not the heading's 52px, so the two were unrelated.
   Set in the deeper gold rather than the decorative accent — at 1.5px on cream, #C9A96E is barely
   a tint. */
.ei-title-rule{display:flex;align-items:center;gap:8px;margin-top:16px;width:100%}
.ei-tr-seg{height:1.5px;width:64px;flex-shrink:0;background:${gold}}
.ei-tr-dia{width:6px;height:6px;flex-shrink:0;transform:rotate(45deg);background:${gold}}
.ei-tr-fade{height:1.5px;flex:1;background:linear-gradient(90deg,${gold},${gold}A6 58%,transparent)}
.ei-wordmark{font-family:'Cinzel',Georgia,serif !important}
.ei-sheet{transition:box-shadow .3s ease}
/* Hover lift, deepened. Still three layers, because a single big blur reads as fog rather than a
   raised edge: a tight contact shadow to seat the card, a mid ambient, and a wide soft cast. All
   three alphas moved together — deepening only the wide one makes the card look like it is
   floating away from the page instead of lifting off it. */
.ei-sheet:hover{box-shadow:${isDark
  ? "0 2px 4px rgba(0,0,0,0.72), 0 22px 42px -12px rgba(0,0,0,0.8), 0 52px 88px -30px rgba(0,0,0,0.92)"
  : "0 2px 4px rgba(26,26,46,0.14), 0 22px 42px -12px rgba(26,26,46,0.36), 0 50px 86px -28px rgba(26,26,46,0.5)"} !important}
.ei-btn{transition:background .16s ease, border-color .16s ease, color .16s ease, box-shadow .18s ease, transform .2s var(--ease-out, ease), filter .16s ease, scale .42s var(--ease-spring, ease)}
.ei-btn:hover:not(:disabled){transform:translateY(-2px)}
/* press: the lift settles and the button gives; scale is its own property so it springs back on release */
.ei-btn:active:not(:disabled){transform:translateY(0);scale:.97}
.ei-btn:disabled{opacity:.55;cursor:not-allowed !important}
.ei-btn:disabled:hover{transform:none}
.ei-btn:focus-visible{outline:2px solid ${accent};outline-offset:2px}
/* Gold outline buttons (Edit, session Load) — fill in properly rather than tinting a shade. */
.ei-gold:hover:not(:disabled){background:${isDark?"rgba(201,169,110,0.22)":"#F6E7C8"} !important;border-color:${accent} !important;color:${isDark?"#F0DCB0":"#6E5321"} !important;box-shadow:0 8px 18px -6px rgba(201,169,110,0.95) !important}
.ei-ghost:hover:not(:disabled){background:${isDark?"rgba(255,255,255,0.12)":"rgba(26,26,46,0.075)"} !important;border-color:${isDark?"rgba(255,255,255,0.28)":"rgba(26,26,46,0.22)"} !important;color:${textP} !important}
.ei-danger:hover:not(:disabled){background:rgba(220,38,38,0.14) !important;border-color:rgba(220,38,38,0.55) !important;color:${isDark?"#FCA5A5":"#B91C1C"} !important;box-shadow:0 8px 18px -8px rgba(220,38,38,0.75) !important}
.ei-solid:hover:not(:disabled){filter:brightness(1.12) saturate(1.05);box-shadow:0 10px 22px -8px rgba(26,26,46,0.55) !important}
/* Dashed → solid border is the clearest possible signal on the add-function button. */
.ei-add:hover:not(:disabled){background:${isDark?"rgba(201,169,110,0.14)":"#F8EDD6"} !important;border-style:solid !important;border-color:${accent} !important;box-shadow:0 10px 24px -8px rgba(201,169,110,0.85) !important}
/* Lightening the ink and warming the cast, so the button brightens toward the gold it carries
   rather than just glowing behind itself. */
.ei-cta:hover:not(:disabled){background:linear-gradient(180deg,#352C64 0%,#1E1940 100%) !important;
  border-color:${accent}99 !important;
  box-shadow:0 18px 36px -10px rgba(21,18,42,0.85), 0 0 26px -6px ${accent}80 !important}
.ei-tint:hover:not(:disabled){background:${isDark?"rgba(255,255,255,0.12)":"rgba(26,26,46,0.09)"} !important}
.ei-link:hover{text-decoration:underline;opacity:1;transform:none}
.ei-head{transition:background .18s ease, opacity .18s ease;border-radius:8px}
.ei-head:hover{background:${isDark?"rgba(201,169,110,0.1)":"rgba(201,169,110,0.14)"};opacity:1}
/* Rows: lift further, warm the fill, and thicken the gold edge — a shadow alone was invisible. */
/* ── THE LIFT CANNOT BE ALLOWED TO OUTRUN THE CURSOR ──
   The element that lifts is the same element that owns :hover. Near its lower edge, translateY(-2px)
   moves it out from under the pointer, :hover drops, it falls back, :hover returns — a feedback loop
   that shows up as flicker, and worst when the pointer is moving fast across the block.
   The ::after fills exactly the 2px the row vacates. A positioned pseudo-element still counts as
   part of its element for hit-testing, so the pointer never actually leaves and the loop cannot
   start. Nothing about the look changes — it has no paint of its own. */
.ei-row{position:relative;transition:box-shadow .2s ease, border-color .2s ease, transform .16s ease, background .2s ease}
.ei-row::after{content:"";position:absolute;left:0;right:0;top:100%;height:3px;pointer-events:auto}
.ei-row:hover{transform:translateY(-2px);border-color:${isDark?"rgba(201,169,110,0.6)":"rgba(201,169,110,0.65)"} !important;
  background:${isDark?"rgba(201,169,110,0.09)":"#FFFCF3"} !important;
  box-shadow:${isDark?"0 16px 30px -12px rgba(0,0,0,0.78)":"0 16px 30px -12px rgba(26,26,46,0.34)"} !important}
/* A collapsed function head is a filled dark bar, and .ei-row's hover would flip it to cream —
   it lifts toward a lighter ink instead. Same gesture, right direction for a dark surface. */
.ei-row-dark:hover{background:linear-gradient(180deg,#2A2350 0%,#1C1836 100%) !important;
  border-color:rgba(201,169,110,0.55) !important}
/* Function editor card — no lift (it holds inputs), just a clearly brighter frame. */
.ei-fncard{transition:border-color .2s ease, box-shadow .2s ease}
/* The function card keeps a gold cast rather than a grey one — it sits on cream inside another
   card, and a neutral shadow there just looks like dirt. An ink layer underneath gives it the
   depth the gold alone cannot carry. */
/* Two shadow layers, not three, and the widest blur is down from 62px to 40px. On a card this size
   a 62px blur at 90% opacity is a large, expensive repaint every time the pointer crosses the edge,
   and moving quickly across the block queues those repaints faster than they finish — which reads
   as the hover stuttering rather than easing. The look survives the trim; the third layer was mostly
   under the second. */
.ei-fncard:hover{border-color:${isDark?"rgba(201,169,110,0.6)":"rgba(201,169,110,0.7)"} !important;
  box-shadow:${isDark
    ? "0 2px 4px rgba(0,0,0,0.6), 0 16px 32px -14px rgba(0,0,0,0.8)"
    : "0 2px 5px rgba(26,26,46,0.14), 0 18px 40px -16px rgba(201,169,110,0.85)"} !important}
/* Footer status block — highlights the outstanding-fields readout on hover. */
.ei-status{transition:background .2s ease, box-shadow .2s ease}
.ei-status:hover{background:${isDark?"rgba(255,255,255,0.04)":"#FBFAF7"};
  box-shadow:inset 0 0 0 1px ${isDark?"rgba(255,255,255,0.08)":"rgba(26,26,46,0.08)"}}
.ei-status:hover .ei-status-detail{color:${isDark?"#FCA5A5":"#B91C1C"}}
.ei-status.ei-status-ok:hover .ei-status-detail{color:${isDark?"#4ADE80":"#15803D"}}
/* Fields react to the cursor too — border only, so the resting input design is untouched. */
.ei-root input:hover:not(:disabled), .ei-root select:hover:not(:disabled), .ei-root .ts-trigger:hover:not(:disabled){
  border-color:${isDark?"rgba(201,169,110,0.45)":"rgba(201,169,110,0.5)"} !important}
@supports (background: color-mix(in srgb, red 10%, transparent)){
  .ei-tint:hover:not(:disabled){background:color-mix(in srgb, currentColor 20%, transparent) !important}
}
/* ── RESPONSIVE ── the panel goes first: below this width it would eat the room the form needs,
   and it carries no information you can't do without. Then the paired fields unstack — the old
   column never had breakpoints at all, and a 1fr 1fr grid at 380px wide is unusable. */
/* ── TABLET LANDSCAPE ── The panel stays. It was hidden outright below 1200px, which threw the
   whole design away on every tablet — and a 1180px landscape iPad has plenty of room for it, just
   not for 560px of it. Narrowed to 340, and the mark re-centred on the narrower waist. */
@media (max-width: 1200px) and (min-width: 841px){
  .ei-view{--ei-pw:340px;--ei-iw:236px}
  .ei-shell{padding:20px 22px 40px}
}
/* ── TABLET PORTRAIT ── A column down the left cannot work at 820px: any width that fits the logo
   leaves the form unusable. So the panel becomes a BAND across the top — same photograph, same
   logo, same gold, with the curve turned to run along its bottom edge.
   It stays position:fixed and the split is padded down by its height, rather than putting it in
   flow: the form column scrolls inside itself, and a band in that flow would scroll away with it. */
@media (max-width: 840px){
  .ei-view{--ei-pw:0px;--ei-iw:220px}
  .ei-brand{width:100%;height:170px;justify-content:center;clip-path:url(#eiBrandCurveH)}
  .ei-brand-inner{margin-left:0}
  .ei-brand-shadow{display:none}
  /* Traces the vertical curve, so it would cut across the band diagonally. */
  .ei-brand-edge{display:none}
  .ei-split{padding-top:170px;box-sizing:border-box}
  .ei-formside{height:100%}
  /* Sized for a full-height column — in a 170px band they read as a wash rather than motion. */
  .ei-ember{display:none}
}
/* ── TABLET PORTRAIT (iPad 820, mini 744, older 768) ──
   The paired fields survive down to ~700px, so the work here is room, not reflow: the shell keeps
   a 720px cap it can no longer reach, and the hero is set for a desktop column. */
@media (max-width: 840px){
  .ei-shell{max-width:100%;padding:20px 20px 40px}
  .ei-hero-face{font-size:40px !important}
}
/* ── TOUCH ──
   Not a width query: a tablet with a keyboard and a trackpad still wants the compact desktop
   controls. pointer:coarse asks the real question — is this being driven by a finger — so it
   catches a phone and an iPad and leaves a touchscreen laptop alone.
   The controls on this page were sized for a mouse: Reset, Collapse, Remove and Edit are 9-10px
   type on ~5px padding, which is a comfortable click and an unreliable tap. 34px is short of the
   44px guideline but is what fits without redrawing the rows; the inputs go to 44. */
@media (pointer: coarse){
  .ei-root button{min-height:34px}
  .ei-root input,.ei-root select{min-height:44px;font-size:16px}
  .ei-root .ts-trigger{min-height:44px;font-size:16px}
  .ei-two{gap:16px}
}
@media (max-width: 640px){
  /* On a phone the Studio / IMS and Manage switches sit across the top of the 170px band, and the 220px logo centred
     in it touched them (review 2026-12-15). A smaller logo, set lower, clears them. */
  .ei-view{--ei-iw:170px}
  .ei-brand-inner{margin-top:44px}
  .ei-shell{padding:16px 15px 32px}
  .ei-two{grid-template-columns:1fr;gap:14px}
}
/* ── FIELDS ── they ease into hover / focus instead of snapping, and keyboard focus gets a gold ring
   (the inputs carry outline:none inline, so without this there was no focus mark at all). */
.ei-root input,.ei-root .ts-trigger{transition:border-color .22s ease, box-shadow .22s ease, background-color .22s ease}
.ei-root input:focus:not(:disabled){border-color:${accent} !important;box-shadow:0 0 0 3px ${accent}33}
.ei-root .ts-trigger:focus-visible{border-color:${accent} !important;box-shadow:0 0 0 3px ${accent}33}
/* ── LITE MODE / SMALL SCREENS ── Save-Data or a slow link (html[data-lite], see lib/liteMode.js) and phones / tablets
   driven by a finger: the page keeps its colours but every ambient loop stops - the blurred washes, bands, panel
   blobs, sheen, candle flicker and motes are pure decoration and are what a weak GPU spends its frame budget on. */
:root[data-lite] .ei-wash span,:root[data-lite] .ei-glow,:root[data-lite] .ei-band,:root[data-lite] .ei-wave,
:root[data-lite] .ei-blob-a,:root[data-lite] .ei-blob-b,:root[data-lite] .ei-ember,:root[data-lite] .ei-brand-img,
:root[data-lite] .ei-wordmark,:root[data-lite] .ei-brand-rule{animation:none}
:root[data-lite] .ei-sheen,:root[data-lite] .ei-mote{display:none}
@media (pointer: coarse){
  .ei-sheen,.ei-mote{display:none}
  .ei-band,.ei-wave{will-change:auto}
}
@media (prefers-reduced-motion: reduce){
  .ei-root input,.ei-root .ts-trigger{transition:none}
  .ei-btn:active{scale:1}
  .ei-btn,.ei-row,.ei-sheet,.ei-head,.ei-fncard,.ei-status{transition:none}
  .ei-btn:hover,.ei-row:hover,.ei-btn:active{transform:none}
  /* The panel holds still: the photo's drift, the candle flicker, the sheen, the blobs, the
     wordmark shimmer, the rule, the entrance, and every mote. */
  .ei-blob-a,.ei-blob-b,.ei-wordmark,.ei-brand-rule,
  .ei-brand-img,.ei-ember,.ei-brand-inner{animation:none}
  .ei-sheen{display:none}
  /* eiKen's resting frame, kept so cover still overshoots the box by a hair. */
  .ei-brand-img{transform:scale(1.06)}
  .ei-ember{transform:translateX(-50%);opacity:.6}
  .ei-wordmark{background-position:50% 0}
  .ei-mote{display:none}
  /* The page wash settles too — it keeps its colour, it just stops moving and stops fading. */
  .ei-wash-a,.ei-wash-b,.ei-wash-c,.ei-glow{animation:none;opacity:1}
  /* The heading waves and the background bands stay, they just stop drifting. */
  .ei-wave,.ei-band{animation:none}
}
`;

  // ═══ BRAND PANEL ═══
  // The identity the hidden navbar used to carry, given the whole left edge instead. There is no
  // logo file in the repo — the mark everywhere in this app (and on the cost-estimate PDF) is the
  // gold "A" tile with the AMBRIA wordmark and "Decorations & Events" under it, so that's what
  // this is, scaled up. Decorative layers are aria-hidden; the wordmark itself is not.
  // ═══ THE APP SWITCHER ═══
  // This step has no navbar — every visit to Event Info runs chrome-free, not just a brand-new
  // deal, since a step nav here has nothing to navigate yet regardless of whether a client is
  // loaded. That also took the Studio/IMS toggle with it,
  // which is the one control on the bar that has nothing to do with the flow: it answers "which app
  // am I in", and that question is just as live here as anywhere else.
  // Put back at the viewport's top-left, the same corner it occupies in the bar. FIXED and outside
  // .ei-split for the same reason the brand panel is — an ancestor with non-visible overflow would
  // otherwise govern it. tone="dark" because it lands on the panel's ink.
  // The component renders nothing at all for users granted only one app, so it costs those users
  // nothing.
  // The agency-fee icon sits under it, in the same sidebar corner (the portrait banner is 170px tall, so it fits there too).
  const APP_SWITCH = (
    <div style={{position:"fixed",top:16,left:22,zIndex:6}} className="flex flex-col items-start gap-2.5">
      <AppSwitcher current="studio" tone="dark" />
      <AgencyFeeControl value={dealFeeValue} housePct={houseAgencyFeePct} onChange={setDealFee} locked={!!feeClient?.bookedAt} />
    </div>
  );
  // ═══ MANAGE SHORTCUT ═══
  // Same reasoning as the app switcher above: this step's navbar is gone (now on every visit to
  // Event Info, not just a brand-new deal — see StudioApp.jsx's bareEventInfo), so Manage needs its
  // own way in here regardless of whether a client is loaded. Same dark pill/chip recipe the real
  // header's mode switch uses (NAV_GROUP/navChip in StudioApp.jsx — not exported, so mirrored here
  // rather than threading those constants through ctx for one button). Hidden entirely for a role
  // with no manage area, same as the header's own chip.
  const MANAGE_SWITCH = canManageAny ? (
    <div style={{position:"fixed",top:16,right:22,zIndex:6}}>
      {/* Same translucent wrap/chip recipe as AppSwitcher's dark tone (components/AppSwitcher.jsx)
          — this sits right next to that Studio/IMS pill, so it reads as one family of controls
          instead of a heavier, more opaque button pasted on beside them. */}
      <div className="flex gap-1 rounded-[10px] p-[3px] bg-white/[0.06]">
        <button onClick={()=>setMode("manage")} title="Manage — library & settings"
          className="inline-flex items-center gap-1.5 rounded-lg font-semibold transition-all px-3 py-[6px] text-xs text-gray-400 hover:text-white">
          <IconSliders size={14}/>Manage
        </button>
      </div>
    </div>
  ) : null;
  const BRAND_PANEL = (
    <aside className={`ei-brand${PANEL_BG ? " ei-brand-photo" : ""}`}>
      {/* The photograph, when there is one. Sits at the very back; the gradient stays underneath it
          as the ground so a slow-loading or short image never shows bare page through the curve. */}
      {PANEL_BG && <div className="ei-brand-img" style={{backgroundImage:`url(${PANEL_BG})`}} aria-hidden="true"/>}
      {/* The curve, defined once and used twice — as the panel's clip and as the rim drawn on top,
          so the two can never drift apart. Straight down the left, out to the full width top and
          bottom, and pulled in to a waist at 62% across the middle. */}
      <svg className="ei-brand-defs" aria-hidden="true" focusable="false">
        <defs>
          <clipPath id="eiBrandCurve" clipPathUnits="objectBoundingBox">
            <path d={BRAND_CURVE}/>
          </clipPath>
          {/* Portrait's clip. Defined always, used only by the ≤840 rules — a clipPath costs
              nothing until something references it. */}
          <clipPath id="eiBrandCurveH" clipPathUnits="objectBoundingBox">
            <path d={BRAND_CURVE_H}/>
          </clipPath>
          <linearGradient id="eiBrandEdge" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={accent} stopOpacity="0"/>
            <stop offset="0.46" stopColor={accent} stopOpacity="0.9"/>
            <stop offset="1" stopColor={accent} stopOpacity="0"/>
          </linearGradient>
        </defs>
      </svg>
      <svg className="ei-brand-edge" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <path d={BRAND_CURVE} fill="none" stroke="url(#eiBrandEdge)" strokeWidth="3" vectorEffect="non-scaling-stroke"/>
      </svg>
      <div className="ei-brand-blob ei-blob-a" aria-hidden="true"/>
      <div className="ei-brand-blob ei-blob-b" aria-hidden="true"/>
      {MOTES.map((m, i) => (
        <span key={i} className="ei-mote" aria-hidden="true"
          style={{left:`${m.left}%`,width:m.size,height:m.size,opacity:m.op,
            animationDuration:`${m.dur}s`,animationDelay:`${m.delay}s`}}/>
      ))}
      <div className="ei-brand-veil" aria-hidden="true"/>
      {/* Above the scrim, not under it — it's a light source, so it has to read through. */}
      <div className="ei-ember" aria-hidden="true"/>
      {/* Light sweeping the whole panel, above everything including the logo — light passes over
          what it falls on, it doesn't slide underneath it. */}
      <span className="ei-sheen" aria-hidden="true"/>
      <div className="ei-brand-inner">
        {LOGO_ASSET ? (
          <img className="ei-logo-img" src={LOGO_ASSET} alt="Ambria — Design &amp; Decor"/>
        ) : (
          /* Fallback until the artwork lands: the logo redrawn in type. Close, not exact. */
          <>
            <div className="ei-wordmark">
              AMBR<span className="ei-logo-i">I<i className="ei-logo-dot" aria-hidden="true"/></span>A
            </div>
            <div className="ei-tagline">Design &amp; Decor</div>
          </>
        )}
        <div className="ei-brand-rule" aria-hidden="true"/>
      </div>
    </aside>
  );

  // ═══ HERO ═══
  const HERO = (
    <div style={{display:"flex",alignItems:"center",gap:15,marginBottom:30}}>
      {/* SVG, not an emoji — `gold` gives the glyph real contrast on the cream tile where the
          accent itself would sit at ~2:1. */}
      <div style={{width:56,height:56,borderRadius:18,flexShrink:0,display:"flex",alignItems:"center",justifyContent:"center",color:gold,background:isDark?"rgba(201,169,110,0.12)":"linear-gradient(140deg,#FFF9EC,#F6EAD1)",border:`1px solid ${accent}38`,boxShadow:`0 8px 20px -10px ${accent}`}}><IconClipboard size={25}/></div>
      {/* Cormorant Garamond italic. Sized at 52 rather than the 41 Playfair carried — an old-style
          face has a much lower x-height, so matching point sizes would leave this visibly smaller
          on the page. Tracking goes POSITIVE here: old-style italics are drawn to sit open, and
          the negative tracking a didone wants would jam the letters into each other. */}
      <div style={{minWidth:0}}>
        <div className="ei-hero-face" style={{fontSize:52,fontStyle:"italic",fontWeight:600,color:textP,letterSpacing:0.4,lineHeight:1.02}}>Event Information</div>
        {/* Segment, diamond, fade — the same ◇ divider the Ambria poster artwork uses, turned to
            run left-aligned under a heading instead of centred under a wordmark. Decorative only,
            so it's aria-hidden: a screen reader announcing a rule between a heading and a form
            is noise. */}
        <div className="ei-title-rule" aria-hidden="true">
          <span className="ei-tr-seg"/>
          <span className="ei-tr-dia"/>
          <span className="ei-tr-fade"/>
        </div>
      </div>
    </div>
  );

  // ═══ GATE + CTA ═══
  // Closes the page: what's still outstanding on the left, the way forward on the right.
  const FOOTER_ACTIONS = (
    <div className="ei-sheet" style={{...sheet,padding:"15px 18px",display:"flex",alignItems:"center",gap:16,flexWrap:"wrap"}}>
      <div className={`ei-status${canContinue ? " ei-status-ok" : ""}`}
    title={canContinue ? "Everything required is filled in" : `Still needed — ${missing.join(", ")}`}
    style={{flex:1,minWidth:190,padding:"7px 10px",margin:"-7px -10px",borderRadius:10}}>
    <div style={{fontSize:11.5,fontWeight:600,color:canContinue?C.green:textP,display:"flex",alignItems:"center",gap:6}}>
      <span>{canContinue ? "✓" : "•"}</span>
      <span>{canContinue ? "All required details captured" : "A few details still needed"}</span>
    </div>
    <div id="ei-gate-reason" className="ei-status-detail" style={{fontSize:10.5,color:textM,marginTop:4,lineHeight:1.5,transition:"color 0.2s ease"}}>
      {canContinue ? "You can refine any of this later from this step." : `Missing — ${missing.join(" · ")}`}
    </div>
      </div>
      <button className={`ei-btn${canContinue ? " ei-cta" : ""}`}
    // Guest name / Phone / Event type are marked required with a red asterisk, and
    // doSaveClient() already bails without a name — but the button used to advance to
    // Browse anyway, silently skipping the client save. Now the gate is real.
    disabled={!canContinue}
    aria-describedby="ei-gate-reason"
    title={canContinue ? undefined : `Missing — ${missing.join(" · ")}`}
    onClick={()=>{
    if (!canContinue) return; // defensive — `disabled` already blocks this
    const go = () => {
    // Stay put when the save was refused as a duplicate. Advancing anyway would drop the user into
    // Browse with no client behind the build — the exact silent-skip this gate was added to stop.
    if (!doSaveClient()) return;
    // Straight back into the existing build when there is one. resumeSavedSession is the SAME call
    // Browse's own "Resume build →" makes, so this is a path already in daily use, not a new one —
    // and unlike loadClientSession it restores only the build, leaving the details just typed on this
    // screen exactly as they are. (loadClientSession re-applies the SESSION's own eventDate/venue/fn,
    // which here would silently undo the edit that was being saved a line above.)
    const resumable = findResumableBuild();
    // Seed the Browse filters on BOTH paths, before the branch. Resuming lands on Build, but Browse
    // is still one click away on the step nav, and leaving it unseeded there would show the whole
    // 208-video library unfiltered on a deal whose venue and function are both known.
    const startType = String(fn || "").trim();
    const startVenue = String(venue || "").trim();
    setFilterFn(startType ? [startType] : []);
    if (startVenue && startVenue !== "Others") {
      setBrowseVenues([startVenue]);
      if (allInhouseVenues.includes(startVenue)) setVenueGroup("inhouse");
      else if (allOutdoorDB.some(o => o.name === startVenue)) setVenueGroup("outside");
      else setVenueGroup("all");
    } else {
      setBrowseVenues([]);
    }
    // resumeSavedSession sets the active function itself (to the one holding the build) and steps to
    // Build, so the switchActiveFn(0) below must NOT run on this path — it would snapshot and flip
    // to Function 1 underneath the restore.
    if (resumable) { resumeSavedSession(resumable.session, resumable.fnIdx); return; }
    // Commit 3 hotfix — pre-seed Browse from Function 1 (the default active pill) only.
    // Previous Commit 2 polish pre-seeded ALL functions; that contradicts the new pill-is-write-target policy.
    // The sync useEffect handles subsequent pill switches.
    //
    // switchActiveFn(0), not a bare setActiveFnIdx(0): a user can switch pills while still on Event
    // Info (the header row is visible on every step but Build), so the live build state on screen
    // here might already belong to Function 2/3, not Function 1. A bare setActiveFnIdx relabels the
    // pill without touching that live state, so Browse/Build would show under "Function 1" whatever
    // function was last viewed — and the next real switch would overwrite Function 1's actual saved
    // build with it. switchActiveFn snapshots the current function's live state into fnBuilds first
    // and restores Function 1's own build before flipping the index, exactly like clicking its pill.
    if (activeFnIdx !== 0) switchActiveFn(0); else setActiveFnIdx(0);
    setStep(1);
    };
    // Ask before minting a SECOND deal for a number that already has one. Only on create —
    // editing a loaded deal is not making a copy — and only when the hard guard above would not
    // already refuse it, so the two never both fire on the same press.
    const isCreate = !clientLedger.some((c) => c && c.id === activeClientId);
    const phoneKey = digits10(phoneDigits);
    const near = (isCreate && nearDupeAckRef.current !== phoneKey && !findDuplicateClient())
      ? findPhoneMatches() : [];
    if (near.length > 0) {
      const best = near[0];
      const n = best.sessions?.length || 0;
      const tot = best.sessions?.find((s) => Number(s?.total) > 0)?.total || 0;
      askConfirm(
        `${phoneKey} already has a deal — start a second one?`,
        () => { nearDupeAckRef.current = phoneKey; go(); },
        {
          yesLabel: "Create anyway",
          note: `${best.name || "Existing deal"} · ${best.eventDate || "—"} · ${best.venue || "—"} · ${best.createdBy || "—"}`
            + (n ? ` — ${n}${n >= 10 ? "+" : ""} saved session${n === 1 ? "" : "s"}${tot ? `, ${fmt(tot)}` : ""}.` : " — no build saved yet.")
            + (near.length > 1 ? ` ${near.length - 1} more record${near.length === 2 ? "" : "s"} on this number.` : "")
            + " If this is the same event, cancel and load it from the matches above — starting again gives you a second empty copy.",
        },
      );
      return;
    }
    go();
  }} style={{fontSize:13.5,fontWeight:600,padding:"13px 30px",borderRadius:12,letterSpacing:0.2,whiteSpace:"nowrap",cursor:"pointer",
    // Ink fill with gold on it, the same pairing as the heading bars — S.btn's flat gold gradient
    // was the last thing on the page still using the old palette, and next to an ink heading it
    // read as mustard. Gold sits ~6.7:1 on this ink, so the label is comfortably legible.
    // The disabled branch stays legible on purpose: S.btn's grey plus .ei-btn:disabled's 0.55
    // opacity compounded into something you couldn't read, and this is the control that tells you
    // WHY you can't continue yet.
    ...(canContinue
      ? {background:"linear-gradient(180deg,#2A2350 0%,#171331 100%)",color:accent,
         border:`1px solid ${accent}59`,boxShadow:"0 12px 28px -10px rgba(21,18,42,0.75)"}
      : {background:isDark?"rgba(255,255,255,0.05)":"rgba(26,26,46,0.05)",color:textM,
         border:`1px solid ${hairline}`,opacity:0.85,cursor:"not-allowed",boxShadow:"none"})}}>{willResume ? "Continue to Build →" : "Continue to Browse →"}</button>
    </div>
  );

  return (
    // --ei-hdr is the app header's measured height. The layout below locks itself to exactly one
    // viewport so only the form column scrolls — but this view renders as a SIBLING BELOW the
    // sticky header, and a sticky element still occupies its space in normal flow. So the document
    // came out header-height taller than the viewport and grew a second scrollbar of its own,
    // beside the form column's. Subtracting the measured height is what removes it.
    // Measured rather than assumed: the header wraps to a second row on narrow widths and has its
    // own padding overrides on mobile, so any hardcoded number would be wrong on some screen.
    // 0 when there is no header at all — that is the bare Event Info state (step 0 with no client
    // loaded), where the full viewport height is already correct.
    <div className="ei-view" style={{ "--ei-hdr": `${eiHdrH}px` }}>
      <style>{hoverCSS}</style>
      <div className="ei-brand-shadow" aria-hidden="true">
        <svg viewBox="0 0 1 1" preserveAspectRatio="none" focusable="false">
          <path d={BRAND_CURVE} fill="#0B0B16"/>
        </svg>
      </div>
      {BRAND_PANEL}
      {/* After the panel, so it paints on top of the ink rather than under it. */}
      {APP_SWITCH}
      {MANAGE_SWITCH}
      <div className="ei-split" ref={eiSplitRef}>
        {/* Ambient wash — full width of the split, running UNDER the fixed panel as well as the
            brief, so the cream the curve gives back is washed like everything else. No clicks. */}
        <div className="ei-wash" aria-hidden="true">
          <span className="ei-wash-a"/>
          <span className="ei-wash-b"/>
          <span className="ei-wash-c"/>
          {/* Soft wave bands over the wash — the page-scale echo of the waves in the heading bars.
              Full-bleed rather than tiled: a tile repeats and at this size the eye finds it.
              NOTE the stroke width is left to scale with the viewBox here — the opposite of the
              heading waves. There, non-scaling-stroke keeps hairlines even; here the whole point is
              that the band stretches into a broad soft ribbon along with everything else. */}
          <svg className="ei-ripple" viewBox="0 0 1200 960" preserveAspectRatio="none" aria-hidden="true" focusable="false">
            {BANDS.map((b, i) => (
              <path key={i} className={`ei-band ei-band-${i}`} d={b.d} fill="none" stroke={b.c}
                strokeOpacity={b.o} strokeWidth={b.w} strokeLinecap="round"/>
            ))}
          </svg>
          <i className="ei-grain"/>
        </div>
        <div className="ei-formside">
      <div className="ei-root ei-shell">
        {/* Warm ambient cast where the header used to be — gives the bare page a top edge. */}
        <div className="ei-glow" aria-hidden="true"/>
        {HERO}

        <div className="ei-stack">

            {/* ── CLIENT DETAILS ── */}
            <div className="ei-sheet" style={sheet}>
              {/* Gilt hairline — reads as a letterpress edge and separates the sheet from the page. */}
              <div style={giltRule}/>
              <div className="ei-headrow" style={sheetHead}>
                {HEAD_WAVE}
                <span style={{width:5,height:5,borderRadius:"50%",background:accent,flexShrink:0}}/>
                <div className="ei-display" style={{fontSize:15.5,fontWeight:600,color:headText,letterSpacing:0.1}}>Client Details</div>
                <div style={{marginLeft:"auto",display:"flex",alignItems:"center",gap:11}}>
                  {(() => {
                    const hasContent = !!(clientName.trim() || clientPhone.trim() || clientBrideGroom.trim() || clientDate || venue || fn || clientShift || clientPax || extraFunctions.length > 0 || activeClientId);
                    const doReset = () => {
                      if (!hasContent) return;
                      askConfirm("Reset this form?", () => { startNewDeal(); showMsg("Form reset", "green"); }, {
                        yesLabel: "Reset",
                        note: activeClientId
                          ? "This closes the currently active deal on screen — its saved sessions stay in Client Tracker, nothing is deleted."
                          : "Clears everything typed on this screen so far.",
                      });
                    };
                    // Restyled for the ink head this now sits on — the original was grey-on-cream,
                    // which disappears here. Behaviour is untouched.
                    return <button type="button" onClick={doReset} disabled={!hasContent}
                      style={{padding:"3px 10px",borderRadius:6,fontSize:9,fontWeight:700,whiteSpace:"nowrap",
                        border:`1px solid ${hasContent ? `${accent}66` : "rgba(255,255,255,0.14)"}`,
                        background:hasContent ? "rgba(201,169,110,0.12)" : "transparent",
                        color:hasContent ? accent : "rgba(245,241,231,0.3)",
                        cursor:hasContent ? "pointer" : "default"}}>↺ Reset</button>;
                  })()}
                  <span style={{...eyebrow,fontSize:9,color:headMeta}}>Required</span>
                </div>
              </div>
              <div style={{padding:"22px 24px 26px"}}>
                {/* The client_ledger fetch actually failed (network blip), not merely still loading —
                    whether or not there was a deal open when this tab last closed/refreshed. The data
                    itself is safe server-side. Shown either way because every duplicate-client guard
                    (Continue's own check, the background autosave's phone-match-before-mint fallback,
                    loadLmsLead) now refuses to create or match a client while this is true — so a
                    brand-new session is just as stuck starting any deal as an unrestored one is at
                    continuing theirs, and both need the same way out. retryLedgerLoad is already
                    firing itself a few times in the background; this button is for after it gives up,
                    or for "now", not "in 2-6 seconds". */}
                {showLedgerRestoreWarning && (
                  <div style={{marginBottom:16,padding:"10px 14px",borderRadius:10,background:"rgba(239,68,68,0.06)",border:"1px solid rgba(239,68,68,0.25)",display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
                    <span style={{fontSize:12,color:"#B91C1C",flex:1,minWidth:200}}>⚠ Couldn't reach the server to load existing clients. Your data is safe — this is just a connection hiccup. Retrying automatically… (Continue is blocked until this clears, so a repeat guest can't accidentally get a duplicate deal.)</span>
                    <button type="button" onClick={retryLedgerLoad} style={{padding:"4px 12px",borderRadius:6,border:"1px solid rgba(239,68,68,0.4)",background:"rgba(239,68,68,0.1)",color:"#B91C1C",fontSize:11,fontWeight:700,cursor:"pointer",whiteSpace:"nowrap"}}>🔄 Retry now</button>
                  </div>
                )}
                <div className="ei-two" style={{marginBottom:18}}>
                  <div><div style={label}>Guest Name <span style={{color:C.red}}>*</span></div><SmoothInput value={clientName} onChange={e=>{setClientName(e.target.value);setClientSearch(e.target.value);}} placeholder="Full name" name="ambria-guest-name" autoComplete="off" data-lpignore="true" data-1p-ignore="true" style={S.input}/></div>
                  <div>
                    <div style={label}>Phone <span style={{color:C.red}}>*</span></div>
                    <input value={clientPhone} onChange={onPhoneChange} inputMode="numeric" autoComplete="tel"
                      maxLength={10} placeholder="10-digit mobile" name="ambria-guest-phone" autoComplete="off" data-lpignore="true" data-1p-ignore="true" style={S.input}/>
                  </div>
                </div>
                {/* Guards the ACTIVE deal's name/phone from a silent autosave overwrite — see
                    loadedClientIdentityRef / confirmClientRename in StudioApp.jsx. Editing either field
                    away from what this client loaded with does not save until explicitly confirmed here;
                    every other field on Event Info keeps autosaving normally the whole time. */}
                {activeClientId && loadedClientIdentityRef?.current?.name && (clientName.trim() !== loadedClientIdentityRef.current.name || clientPhone.trim() !== loadedClientIdentityRef.current.phone) && (
                  <div style={{marginBottom:18,padding:"10px 12px",borderRadius:10,background:isDark?"rgba(245,158,11,0.08)":"rgba(245,158,11,0.06)",border:`1px solid ${isDark?"rgba(245,158,11,0.3)":"rgba(245,158,11,0.25)"}`,display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
                    <span style={{fontSize:11,fontWeight:600,color:C.amberDeep,flex:1,minWidth:200}}>
                      ✏️ This is the ACTIVE deal (was "{loadedClientIdentityRef.current.name}"{loadedClientIdentityRef.current.phone?` · ${loadedClientIdentityRef.current.phone}`:""}) — this edit won't be saved until you confirm.
                    </span>
                    <button className="ei-btn ei-solid" onClick={confirmClientRename} style={{padding:"5px 12px",borderRadius:6,border:"none",background:C.amberDeep,color:"#fff",fontSize:10,fontWeight:600,cursor:"pointer",whiteSpace:"nowrap"}}>✓ Confirm rename</button>
                    <button className="ei-btn ei-tint" onClick={revertClientNameEdit} style={{padding:"5px 12px",borderRadius:6,border:`1px solid ${border}`,background:"transparent",color:textM,fontSize:10,fontWeight:600,cursor:"pointer",whiteSpace:"nowrap"}}>↺ Revert</button>
                  </div>
                )}
                {/* ═══ §25 TYPEAHEAD — STRICT LMS-FIRST (29 May 2026) ═══ */}
                {/* LMS Venue+Decor search is queried first (debounced 400ms, in-memory cache).             */}
                {/* Studio clientLedger fallback shows ONLY when LMS returns 0 results OR errors out.       */}
                {/* Hidden once a client is loaded (activeClientId set).                                    */}
                {(clientName.trim().length >= 2 || clientPhone.trim().length >= 4) && !activeClientId && (() => {
                  const qName = clientName.trim().toLowerCase();
                  const qPhone = clientPhone.trim();
                  // Each Studio client is tagged to whoever created it (createdBy); each LMS lead/contract
                  // is tagged to whoever entered it there (entryByName — dh_decor_entryby for decor leads,
                  // dhc_decor_entryby / fisc_entryby for contracts). Default to showing only the logged-in
                  // salesperson's own — showAllReps is the escape hatch for covering a colleague's meeting.
                  //
                  // An earlier version treated an UNTAGGED record (no createdBy, or an entry-by field
                  // reading blank) as always "mine", reasoning that hiding something nobody could tell was
                  // or wasn't theirs would look like data loss rather than filtering. That was covering for
                  // a real bug, not a real gap: the edge function's decor-lead normalizer just never read
                  // dh_decor_entryby (now fixed — see supabase/functions/lms/index.ts), so every decor
                  // lead — most of what this search surfaces — looked untagged and showed to everyone
                  // regardless of the toggle. Untagged now defaults to hidden like everything else; "Show
                  // all" is the one way to see it, same as anyone else's leads. Rows synced before that
                  // fix still lack an owner until the next LMS sync re-pulls them.
                  const mine = (name) => String(name || "").toLowerCase() === String(authUser?.name || "").toLowerCase();
                  // ── STUDIO ALREADY HAS THIS DEAL ──
                  // Same number AND same function date means the lead and the Studio client are the
                  // same job at two stages, not two options. Offering both asks the salesperson to
                  // choose between "the lead" and "the deal with the work in it" — and the lead is
                  // never the right pick there: it carries no sessions and no build.
                  // Phone AND date together, deliberately. Phone alone would hide a repeat guest's
                  // genuinely new enquiry just because they have an older Studio deal; date alone
                  // would hide every lead sharing a popular muhurat. Both matching is the same test
                  // the Continue duplicate guard uses, minus venue — LMS venue names don't line up
                  // with Studio's (that is BUG-1), so requiring venue would never match.
                  // Every function is checked on both sides: a wedding's Sangeet lives in
                  // `functions`, so a lead whose Fn2 date is already in Studio is still this deal.
                  // EXACTLY ONE of the pair is shown, never zero. The Studio block below hides any
                  // client carrying an lmsLeadId, so suppressing the lead as well would have made a
                  // linked deal vanish from both lists — unreachable. So that rule is now
                  // conditional: it hides the Studio card only while its lead is actually on screen.
                  const lmsDealAlreadyInStudio = (lead) => {
                    const ph = digits10(lead?.phone);
                    const leadDates = new Set(
                      (Array.isArray(lead?.functions) ? lead.functions : [])
                        .map(f => String(f?.fnDate || "").slice(0, 10)).filter(Boolean)
                    );
                    if (ph.length !== 10 || leadDates.size === 0) return false;  // nothing dependable to match on
                    return (searchClients || []).some(c => {
                      if (!c) return false;
                      if (digits10(c.phone) !== ph) return false;
                      // Phone AND date, and nothing else. An earlier version also treated "already
                      // linked by a previous Load" (c.lmsLeadId === lead.entryNo) as a match — which
                      // suppressed a linked lead whatever its dates were, and emptied the whole LMS
                      // block for a guest with any Studio history at all. A linked lead on a
                      // DIFFERENT date is a different job and still belongs on screen.
                      // Legacy clients predate `functions`; their single function is the top-level mirror.
                      const slots = (Array.isArray(c.functions) && c.functions.length)
                        ? c.functions : [{ date: c.eventDate }];
                      return slots.some(f => leadDates.has(String(f?.date || "").slice(0, 10)));
                    });
                  };
                  // ── SHOW WHAT HAS LANDED (owner report 2026-12-03: "bahut loading time leta hai") ──
                  // The list used to wait for BOTH the LMS search and the whole client list, so the slower one held up the other.
                  // Each side now shows as soon as it is in, with a "still searching" line for the other. "No match" is still only
                  // said once both are done, so a half-finished search never claims a client does not exist.
                  const lmsPending = !!lmsLoading;
                  const clientsPending = !(ledgerReady || (Array.isArray(clientsLite) && clientsLite.length)) || !!ledgerLoadError;
                  // while the LMS search is in flight lmsLeads still holds the PREVIOUS query: never show those
                  const liveLmsLeads = lmsPending ? [] : (lmsLeads || []);
                  const rawLmsLeads = liveLmsLeads.filter(l => !lmsDealAlreadyInStudio(l));
                  const dupLmsCount = liveLmsLeads.length - rawLmsLeads.length;
                  const visibleLmsLeads = showAllReps ? rawLmsLeads : rawLmsLeads.filter(l => mine(l.entryByName));
                  const hiddenLmsCount = rawLmsLeads.length - visibleLmsLeads.length;
                  const timeAgo = (ts) => {
                    const ms = Date.now() - ts;
                    const min = Math.floor(ms / 60000);
                    if (min < 1) return "just now";
                    if (min < 60) return `${min}m ago`;
                    const hr = Math.floor(min / 60);
                    if (hr < 24) return `${hr}h ago`;
                    const days = Math.floor(hr / 24);
                    if (days < 30) return `${days}d ago`;
                    return new Date(ts).toLocaleDateString("en-IN",{day:"2-digit",month:"short"});
                  };
                  // ── LOADING STATE — held as ONE combined gate, not two independent ones.
                  // LMS leads and Studio's own client_ledger are two separate fetches that finish at
                  // different times; showing whichever resolves first (as this used to) reads as a
                  // complete answer while the other is still in flight — exactly how "no existing
                  // client" gets acted on a few seconds before the real match would have shown up.
                  // Nothing renders below until BOTH are in. ledgerLoadError too — ledgerReady alone
                  // is set true even when the client_ledger fetch FAILED outright ("we asked", not "we
                  // found work"), and the results below (and their "Load →" buttons) are only as
                  // trustworthy as that fetch actually having landed — loadLmsLead itself now refuses
                  // to run while it hasn't, but showing a list whose every button just silently toasts
                  // "still loading" on click is worse than showing the same waiting state this already
                  // shows for the plain still-in-flight case.
                  // The clients alone (clientsLite) are enough to SEARCH - the saved builds (sessions) can still be downloading;
                  // each result's Load waits for them (sessionsReady below).
                  // The search line stays (it says what is being waited on); the result rows' shape fills in below it.
                  const searchingSkel = () => <div style={{marginBottom:16,padding:"10px 12px",borderRadius:10,background:isDark?"rgba(59,130,246,0.06)":"rgba(59,130,246,0.04)",border:`1px solid ${isDark?"rgba(59,130,246,0.2)":"rgba(59,130,246,0.15)"}`,display:"flex",flexDirection:"column",gap:10}}>
                      <div style={{display:"flex",alignItems:"center",gap:8}}>
                        <span style={{display:"inline-block",width:8,height:8,borderRadius:"50%",background:"#3B82F6",animation:"pulse 1.5s infinite"}}></span>
                        <span style={{fontSize:11,fontWeight:600,color:C.blue}}>🔍 Searching leads & existing clients…</span>
                      </div>
                      <SkRows n={3} thumb={false} label="Searching leads and clients" />
                    </div>;
                  if (lmsPending && clientsPending) return searchingSkel();
                  // one side still on its way: a small line under what is already shown
                  const stillSearching = (lmsPending || clientsPending) ? <div style={{marginBottom:12,marginTop:-8,display:"flex",alignItems:"center",gap:8,fontSize:11,fontWeight:600,color:C.blue}}>
                      <span style={{display:"inline-block",width:8,height:8,borderRadius:"50%",background:"#3B82F6",animation:"pulse 1.5s infinite"}}></span>
                      {lmsPending ? "Still searching LMS leads…" : "Still loading Studio clients…"}
                    </div> : null;
                  // ── LMS results block (shown ALONGSIDE matching Studio clients, not instead of them) ──
                  const lmsBlock = (visibleLmsLeads.length > 0) ? (<div style={{marginBottom:16,padding:"10px 12px",borderRadius:10,background:isDark?"rgba(34,197,94,0.06)":"rgba(34,197,94,0.04)",border:`1px solid ${isDark?"rgba(34,197,94,0.25)":"rgba(34,197,94,0.2)"}`}}>
                      <div style={{fontSize:11,fontWeight:600,color:C.green,marginBottom:8,display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
                        {/* dupLmsCount is said out loud rather than left as a silent filter — a lead
                            that vanishes with no explanation reads as LMS being down. */}
                        <span>📥</span><span>{visibleLmsLeads.length} LMS lead{visibleLmsLeads.length>1?"s":""} found{hiddenLmsCount>0?` (+${hiddenLmsCount} from others)`:""}{dupLmsCount>0?` · ${dupLmsCount} already open in Studio below`:""} — load to capture full lead context</span>
                        {lmsFilling && <span style={{fontSize:10,fontWeight:600,color:C.amber,display:"inline-flex",alignItems:"center",gap:4,marginLeft:"auto"}}>
                          <span style={{display:"inline-block",width:6,height:6,borderRadius:"50%",background:"#F59E0B",animation:"pulse 1.5s infinite"}}></span>
                          more loading…
                        </span>}
                        <button className="ei-btn ei-tint" onClick={refreshLmsSync} disabled={lmsSyncing} style={{marginLeft:"auto",padding:"2px 8px",borderRadius:4,border:"1px solid rgba(21,128,61,0.2)",background:"transparent",color:C.green,fontSize:9,fontWeight:600,cursor:"pointer",whiteSpace:"nowrap"}}>{lmsSyncing ? "⏳ Syncing…" : "🔄 Refresh"}</button>
                      </div>
                      {visibleLmsLeads.map(lead => {
                        // fnLabel/fnDate/venueLabel live on lead.functions[0], never on the lead
                        // itself (lmsContractToLead, lib/ims/lms.js) — f0 is the top-level mirror,
                        // same convention as the Studio client card below (c.fn/c.eventDate).
                        const fns = Array.isArray(lead.functions) && lead.functions.length > 0 ? lead.functions : null;
                        const f0 = fns ? fns[0] : null;
                        return <div key={lead.id || `${lead.source}-${lead.entryNo}`} className="ei-row" style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,padding:"8px 10px",marginBottom:4,borderRadius:8,background:isDark?"rgba(255,255,255,0.03)":"#fff",border:`1px solid ${border}`}}>
                          <div style={{flex:1,minWidth:0}}>
                            <div style={{fontSize:12,fontWeight:600,color:textP,display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
                              <span>{lead.guestName || "(no name)"}</span>
                              {lead.phone && <span style={{color:textM,fontWeight:400}}>· {lead.phone}</span>}
                              {lead.booked && <span title="Booked — this is a signed contract, not an open enquiry" style={{padding:"1px 6px",borderRadius:4,fontSize:9,fontWeight:700,background:"rgba(16,185,129,0.15)",color:C.emerald}}>BOOKED</span>}
                              {f0?.fnLabel && <span style={{padding:"1px 6px",borderRadius:4,fontSize:9,fontWeight:700,background:"rgba(168,85,247,0.15)",color:C.purple}}>{String(f0.fnLabel).toUpperCase()}</span>}
                              {f0?.fnDate && <span style={{padding:"1px 6px",borderRadius:4,fontSize:9,fontWeight:700,background:"rgba(99,102,241,0.15)",color:C.indigo,fontVariantNumeric:"tabular-nums"}}>
                                {(() => { try { return new Date(f0.fnDate + "T00:00:00").toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"}); } catch { return f0.fnDate; } })()}
                              </span>}
                              {fns && fns.length > 1 && (
                                <span title={`${fns.length} functions on this lead`} style={{padding:"1px 6px",borderRadius:4,fontSize:9,fontWeight:700,background:"rgba(168,85,247,0.15)",color:C.purple}}>+{fns.length - 1} FN</span>
                              )}
                            </div>
                            <div style={{fontSize:10,color:textM,marginTop:2}}>
                              {(() => {
                                // A multi-function lead still lists every function's own label+date
                                // here — the header badges above only mirror the first one.
                                if (fns && fns.length > 1) {
                                  return fns.map((f, i) =>
                                    <span key={i}>
                                      {i > 0 && " · "}
                                      {f.fnLabel}{f.fnDate ? ` ${f.fnDate}` : ""}
                                    </span>
                                  );
                                }
                                return <>
                                  {(f0?.venueLabel || f0?.locationLabel) && <>{f0.venueLabel || f0.locationLabel}</>}
                                  {lead.status && <> · {lead.status}</>}
                                </>;
                              })()}
                              {/* Amount inline on the meta line, same as the Studio client row
                                  ("10 sessions · Last: Tarun 28m ago · ₹7,00,344"). Contract total
                                  when LMS has one, else the decor lumpsum summed over the lead's
                                  functions — the two fields the IMS Calendar already shows as
                                  "Total" and "Decor".
                                  totalAmt is tried FIRST because plenty of decor contracts carry a
                                  total with every decorLumpsum still at 0 (#00127 Mohit Sharma,
                                  ₹2,00,000 / lumpsum 0) — reading the lumpsum first would hide the
                                  figure on exactly those.
                                  Hidden at zero rather than printed: an uncosted lead (#01290 Test
                                  amrit, no total and no functions) would otherwise show ₹0, which
                                  reads as "worth nothing" instead of "not costed yet". Payment
                                  status is deliberately absent — collection is LMS's business, not
                                  part of a quote. */}
                              {(() => {
                                const decorSum = (Array.isArray(lead.functions) ? lead.functions : [])
                                  .reduce((s, f) => s + (Number(f?.decorLumpsum) || 0), 0);
                                const amt = Number(lead.totalAmt) || decorSum;
                                if (!(amt > 0)) return null;
                                return <span title={[`LMS contract total ${fmt(Number(lead.totalAmt) || 0)}`,
                                                     decorSum > 0 ? `decor ${fmt(decorSum)}` : null].filter(Boolean).join(" · ")}> · {fmt(amt)}</span>;
                              })()}
                            </div>
                          </div>
                          <button className="ei-btn ei-solid" disabled={!sessionsReady} title={sessionsReady ? undefined : "Loading Studio's saved work — a moment"} onClick={() => { if (sessionsReady) loadLmsLead(lead); }} style={{opacity:sessionsReady?1:0.55,padding:"5px 12px",borderRadius:6,border:"none",background:"#15803D",color:"#fff",fontSize:10,fontWeight:600,cursor:"pointer",whiteSpace:"nowrap"}}>Load →</button>
                        </div>;
                      })}
                    </div>
                  ) : null;
                  // ── Studio clientLedger matches — shown ALONGSIDE LMS, not only when LMS is empty ──
                  // Word by word, spacing ignored - the same way "Copy a build" finds a client. A whole-phrase match missed
                  // a stored name with a double or odd space in it ("Pushpanjali  LUX" looks the same on screen), so typing
                  // the name exactly said "No matching … Studio client" while Copy a build listed it.
                  const nameWords = qName.split(/\s+/).filter(Boolean);
                  // ── A LEAD HIDDEN BECAUSE STUDIO HAS THE DEAL BRINGS THAT STUDIO CLIENT ──
                  // The LMS side drops a lead Studio already holds (lmsDealAlreadyInStudio); the Studio card was then found by NAME only,
                  // so a client renamed in Studio ("Glocal Holiday Pvt Ltd" -> "Gdhar", owner report 2026-11-13) matched neither list
                  // and the search said "No matching" for a deal with ten builds. Such a lead's Studio twin (its linked lead number, or
                  // same phone + a shared function date) now shows whatever its own name is.
                  const suppressedLeads = liveLmsLeads.filter(l => lmsDealAlreadyInStudio(l));
                  const twinOfSuppressed = (c) => suppressedLeads.some(l => {
                    if (c.lmsLeadId && String(c.lmsLeadId) === String(l?.entryNo)) return true;
                    const ph = digits10(l?.phone);
                    if (ph.length !== 10 || digits10(c.phone) !== ph) return false;
                    const leadDates = new Set((Array.isArray(l?.functions) ? l.functions : []).map(f => String(f?.fnDate || "").slice(0, 10)).filter(Boolean));
                    const slots = (Array.isArray(c.functions) && c.functions.length) ? c.functions : [{ date: c.eventDate }];
                    return slots.some(f => leadDates.has(String(f?.date || "").slice(0, 10)));
                  });
                  const matchesBeforeRepFilter = searchClients.filter(c => {
                    if (!c.name) return false;
                    const hay = c.name.toLowerCase().replace(/\s+/g, " ");
                    const nameMatch = qName.length >= 2 && nameWords.every(w => hay.includes(w));
                    const phoneMatch = qPhone.length >= 4 && (c.phone || "").includes(qPhone);
                    if (!(nameMatch || phoneMatch || twinOfSuppressed(c))) return false;
                    // ── ONE ROW PER DEAL, AND STUDIO IS THE ONE THAT WINS ──
                    // A linked client used to be suppressed here unconditionally, so the LMS card
                    // was the only way to reach the deal. That is now inverted: the LMS side hides
                    // any lead Studio already holds (lmsDealAlreadyInStudio, above), because the
                    // Studio record is the one carrying the sessions and the build — the lead has
                    // neither, and picking it is what starts a second history on a live deal.
                    // So this test asks whether the lead is STILL ON SCREEN, and only steps aside
                    // then. If the lead was suppressed — or was never in these results at all,
                    // which is permanently true of a Venue-linked client since Studio's search went
                    // decor-only — the Studio card shows instead of the deal disappearing from both
                    // lists. Exactly one of the pair renders, never zero.
                    if (c.lmsLeadId && rawLmsLeads.some(l => String(l?.entryNo) === String(c.lmsLeadId))) return false;
                    return true;
                  });
                  const matchesAfterRepFilter = showAllReps ? matchesBeforeRepFilter : matchesBeforeRepFilter.filter(c => mine(c.createdBy));
                  const hiddenClientCount = matchesBeforeRepFilter.length - matchesAfterRepFilter.length;
                  // ── ONE ROW PER CLIENT, THE ONE THAT WAS WORKED ON LAST ──
                  // The ledger can hold several records for the same guest — duplicates minted before
                  // the Continue guard existed, which is why "Test 2 · 8800485327" listed twice with
                  // ten sessions each. Listing them all asks the salesperson to guess which copy holds
                  // the real work, and picking the wrong one starts a second history on a deal that
                  // already has one. Same name and same number is the same person, so one row, and the
                  // row is whichever record was touched most recently.
                  // Display only. Nothing is deleted or merged here — every record is still in the
                  // ledger and still loadable; the other copies simply stop competing for the click.
                  // Newest by ACTUAL work, not by createdAt: a duplicate created later can easily be
                  // the abandoned one, while the record people kept using is older.
                  // Recency alone was not enough. The empty "Pushpanjali STD" copy was created the
                  // same morning its twin was last saved, so the two tied on last-touch and the
                  // winner came down to ledger order — the empty one won, and the salesperson who
                  // clicked it saw no sessions and thought a ₹5,62,529 build had vanished.
                  // compareClientsByWork asks "does it hold work" FIRST and only then "how recent",
                  // so a record with sessions can no longer lose to an empty one.
                  const clientKey = (c) => `${String(c?.name || "").trim().toLowerCase().replace(/\s+/g, " ")}|${digits10(c?.phone)}`;
                  const bestPerClient = new Map();
                  for (const c of matchesAfterRepFilter) {
                    const k = clientKey(c);
                    const held = bestPerClient.get(k);
                    if (!held || compareClientsByWork(c, held) < 0) bestPerClient.set(k, c);
                  }
                  // Map keeps insertion order and a replacement keeps the original slot, so the list
                  // stays in the order it was already in — only the extra copies drop out.
                  // Relevance BEFORE the slice(0, 5) cut, or a short/common query (a client literally
                  // named "NA", found by typing "na") loses its spot to five unrelated clients whose
                  // names merely CONTAIN "na" somewhere inside them (ABHINAV, Khanna, Nagpal, …) —
                  // clientLedger's own order is by id, not relevance, so those substring hits can
                  // easily sit earlier in the array and fill the cap before the real match is ever
                  // reached. A phone match is the most deliberate kind of search, then an exact name,
                  // then a name that STARTS with the query, then everything else (today's only tier).
                  const relevanceRank = (c) => {
                    if (qPhone.length >= 4 && (c.phone || "").includes(qPhone)) return 0;
                    const name = (c.name || "").trim().toLowerCase().replace(/\s+/g, " ");
                    const q = qName.replace(/\s+/g, " ");
                    if (q.length >= 2 && name === q) return 1;
                    if (q.length >= 2 && name.startsWith(q)) return 2;
                    return 3;
                  };
                  const matches = Array.from(bestPerClient.values())
                    .sort((a, b) => relevanceRank(a) - relevanceRank(b))
                    .slice(0, 5);
                  if (!lmsBlock && matches.length === 0) {
                    // nothing yet and the other side still searching: keep waiting rather than say "no match" too early
                    if (lmsPending || clientsPending) return searchingSkel();
                    // Everything found belongs to other salespeople — say so specifically (rather than
                    // "no matches", which would send someone covering a colleague's meeting hunting for a
                    // typo) and offer the toggle right here rather than making them find it elsewhere.
                    const onlyHiddenByRep = !showAllReps && (hiddenLmsCount > 0 || hiddenClientCount > 0);
                    if (onlyHiddenByRep) {
                      const n = hiddenLmsCount + hiddenClientCount;
                      return <div style={{marginBottom:16,padding:"8px 12px",borderRadius:8,background:isDark?"rgba(99,102,241,0.06)":"rgba(99,102,241,0.04)",border:`1px solid ${isDark?"rgba(99,102,241,0.2)":"rgba(99,102,241,0.15)"}`,fontSize:11,color:C.indigo,display:"flex",alignItems:"center",gap:8}}>
                        <span style={{flex:1}}>Found {n} match{n>1?"es":""}, but tagged to other salespeople</span>
                        <button className="ei-btn ei-solid" onClick={()=>setShowAllReps(true)} style={{padding:"3px 10px",borderRadius:6,border:"none",background:C.indigo,color:"#fff",fontSize:9,fontWeight:700,cursor:"pointer",whiteSpace:"nowrap"}}>👥 Show all</button>
                      </div>;
                    }
                    // Nothing from LMS or Studio — show only an explanatory note if a search was attempted.
                    // (a side still searching returned the skeleton just above, so by
                    // this point both searches have genuinely finished with nothing to show.)
                    const note = lmsError ? "⚠ LMS unavailable — showing Studio clients"
                      : lmsFilling ? "⏳ LMS cache loading… results will appear shortly"
                      : (clientName.trim().length >= 2 ? "No matching LMS lead or Studio client" : null);
                    if (!note) return null;
                    return <div style={{marginBottom:16,padding:"8px 12px",borderRadius:8,background:isDark?"rgba(245,158,11,0.06)":"rgba(245,158,11,0.05)",border:`1px solid ${isDark?"rgba(245,158,11,0.2)":"rgba(245,158,11,0.15)"}`,fontSize:11,color:C.amberDeep,display:"flex",alignItems:"center",gap:8}}>
                      <span style={{flex:1}}>{note}</span>
                      <button className="ei-btn ei-tint" onClick={refreshLmsSync} disabled={lmsSyncing} style={{padding:"2px 8px",borderRadius:4,border:"1px solid rgba(180,131,9,0.2)",background:"transparent",color:C.amberDeep,fontSize:9,fontWeight:600,cursor:"pointer",whiteSpace:"nowrap"}}>{lmsSyncing ? "⏳ Syncing…" : "🔄 Refresh"}</button>
                    </div>;
                  }
                  const studioBlock = matches.length > 0 ? (<div style={{marginBottom:16,padding:"10px 12px",borderRadius:10,background:isDark?"rgba(99,102,241,0.06)":"rgba(99,102,241,0.04)",border:`1px solid ${isDark?"rgba(99,102,241,0.2)":"rgba(99,102,241,0.15)"}`}}>
                    <div style={{fontSize:11,fontWeight:600,color:C.indigo,marginBottom:8,display:"flex",alignItems:"center",gap:6}}>
                      <span>💡</span>
                      <span style={{flex:1}}>
                        {`Found ${matches.length} existing Studio client${matches.length>1?"s":""}${hiddenClientCount>0?` (+${hiddenClientCount} from others)`:""} — load to continue previous work?`}
                      </span>
                      <button className="ei-btn ei-tint" onClick={refreshLmsSync} disabled={lmsSyncing} style={{padding:"2px 8px",borderRadius:4,border:"1px solid rgba(99,102,241,0.2)",background:"transparent",color:C.indigo,fontSize:9,fontWeight:600,cursor:"pointer",whiteSpace:"nowrap"}}>{lmsSyncing ? "⏳ Syncing…" : "🔄 Refresh"}</button>
                    </div>
                    {matches.map(c => {
                      const latest = c.sessions?.[0];
                      const sessionCount = c.sessions?.length || 0;
                      return <div key={c.id} className="ei-row" style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,padding:"8px 10px",marginBottom:4,borderRadius:8,background:isDark?"rgba(255,255,255,0.03)":"#fff",border:`1px solid ${border}`}}>
                        <div style={{flex:1,minWidth:0}}>
                          <div style={{fontSize:12,fontWeight:600,color:textP,display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
                            <span>{c.name}</span>
                            {c.phone && <span style={{color:textM,fontWeight:400}}>· {c.phone}</span>}
                            {/* ── WHICH EVENT THIS IS, NOT JUST WHOSE ──
                                Name and number alone don't separate two records for the same guest,
                                and they're exactly what a returning client shares across deals. The
                                LMS card beside this one already shows function, date and venue, so
                                a Studio match showed strictly less about the event than a lead did.
                                Colour-coded rather than run into one grey line: these are three
                                different facts and the eye should be able to pick out the one it
                                came for. Function 1 is the top-level mirror; a multi-function deal
                                gets a count chip, same as the LMS card's "N FUNCTIONS". */}
                            {c.fn && <span style={{padding:"1px 6px",borderRadius:4,fontSize:9,fontWeight:700,background:"rgba(168,85,247,0.15)",color:C.purple}}>{String(c.fn).toUpperCase()}</span>}
                            {c.eventDate && <span style={{padding:"1px 6px",borderRadius:4,fontSize:9,fontWeight:700,background:"rgba(99,102,241,0.15)",color:C.indigo,fontVariantNumeric:"tabular-nums"}}>
                              {(() => { try { return new Date(c.eventDate + "T00:00:00").toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"}); } catch { return c.eventDate; } })()}
                            </span>}
                            {c.venue && <span style={{padding:"1px 6px",borderRadius:4,fontSize:9,fontWeight:700,background:"rgba(29,78,216,0.13)",color:C.blue}}>📍 {c.venue}</span>}
                            {Array.isArray(c.functions) && c.functions.length > 1 && (
                              <span title={`${c.functions.length} functions on this deal`} style={{padding:"1px 6px",borderRadius:4,fontSize:9,fontWeight:700,background:"rgba(168,85,247,0.15)",color:C.purple}}>+{c.functions.length - 1} FN</span>
                            )}
                            {c.status === "booked" && <span style={{padding:"1px 6px",borderRadius:4,fontSize:9,fontWeight:700,background:"rgba(16,185,129,0.15)",color:C.emerald}}>BOOKED</span>}
                            {c.status === "dead" && <span style={{padding:"1px 6px",borderRadius:4,fontSize:9,fontWeight:700,background:"rgba(239,68,68,0.14)",color:"#EF4444"}}>DEAD</span>}
                            {c.lmsLeadId && <span style={{padding:"1px 6px",borderRadius:4,fontSize:9,fontWeight:700,background:"rgba(34,197,94,0.15)",color:C.green}}>📥 LMS #{c.lmsLeadId}</span>}
                          </div>
                          <div style={{fontSize:10,color:textM,marginTop:2}}>
                            {!sessionsReady ? <>Loading saved work…</> : sessionCount > 0
                              ? <>
                                  {sessionCount} session{sessionCount>1?"s":""}
                                  {latest && <> · Last: <strong style={{color:textP}}>{latest.savedBy || "—"}</strong> {timeAgo(latest.savedAt)}</>}
                                  {latest?.total && <> · {fmt(latest.total)}</>}
                                </>
                              : <>No sessions saved yet</>
                            }
                          </div>
                        </div>
                        {/* A build already saved (a session exists) skips straight to Build — no
                            reason to make someone re-click through Event Info/Browse to see work
                            they've already done. Nothing saved yet lands on Browse instead, where a
                            fresh deal actually starts. */}
                        <button className="ei-btn ei-solid" disabled={!sessionsReady} title={sessionsReady ? undefined : "Loading this client's saved work — a moment"} onClick={() => { if (sessionsReady) loadClientSessionGuarded(c, latest || null, latest ? 2 : 1); }} style={{opacity:sessionsReady?1:0.55,padding:"5px 12px",borderRadius:6,border:"none",background:accent,color:isDark?"#1a1a2e":"#fff",fontSize:10,fontWeight:600,cursor:"pointer",whiteSpace:"nowrap"}}>Load →</button>
                      </div>;
                    })}
                  </div>) : null;
                  // Persistent toggle whenever there's something to switch between — either results are
                  // already hidden (so there's something "all" would add), or "all" is already on (so
                  // there's a way back to "mine"). Covering a colleague's meeting means finding this
                  // BEFORE typing produces zero matches, not just as a fallback in the empty-state note.
                  const anyHiddenByRep = hiddenLmsCount > 0 || hiddenClientCount > 0;
                  const repToggle = (showAllReps || anyHiddenByRep) && (
                    <div style={{display:"flex",justifyContent:"flex-end",marginBottom:8}}>
                      <button className="ei-btn ei-tint" onClick={()=>setShowAllReps(v=>!v)}
                        title={showAllReps ? "Back to just your own leads/clients" : "See everyone's leads/clients — for covering a colleague's meeting"}
                        style={{padding:"3px 10px",borderRadius:6,border:`1px solid ${border}`,background:"transparent",color:textM,fontSize:9,fontWeight:700,cursor:"pointer",whiteSpace:"nowrap"}}>
                        {showAllReps ? "👤 Show mine only" : `👥 Show all${anyHiddenByRep?` (+${hiddenLmsCount+hiddenClientCount})`:""}`}
                      </button>
                    </div>
                  );
                  return <>{repToggle}{lmsBlock}{studioBlock}{stillSearching}</>;
                })()}
                <div><div style={label}>Bride &amp; Groom Name</div><SmoothInput value={clientBrideGroom} onChange={e=>setClientBrideGroom(e.target.value)} placeholder="e.g. Rahul & Priya" name="ambria-bride-groom" autoComplete="off" data-lpignore="true" data-1p-ignore="true" style={S.input}/></div>
              </div>
            </div>

            {/* ── FUNCTIONS ── Commit 2 multi-function. Function 1 is mirrored by legacy state.
                   Its own card, rather than buried at the bottom of Client Details the way it used
                   to be — a four-function wedding read as an afterthought to the guest's phone. ── */}
            <div className="ei-sheet" style={sheet}>
              <div style={giltRule}/>
              <div className="ei-headrow" style={sheetHead}>
                {HEAD_WAVE}
                <span style={{width:5,height:5,borderRadius:"50%",background:accent,flexShrink:0}}/>
                <div className="ei-display" style={{fontSize:15.5,fontWeight:600,color:headText,letterSpacing:0.1}}>Functions</div>
                <div style={{padding:"1px 7px",borderRadius:5,fontSize:9.5,fontWeight:700,color:accent,background:"rgba(201,169,110,0.16)",border:`1px solid ${accent}55`}}>{1 + extraFunctions.length}</div>
                {/* Was "Event type required", which is now only part of the truth — Venue and Shift
                    are gated too. Naming the scope (Function 1) instead of listing four fields: the
                    asterisks say which, and the Continue button already names what is still missing.
                    The list would only go stale again the next time the gate changes. */}
                {/* only while something in it is still missing (review 2026-12-15: it stayed up with every field filled in) */}
                {!canContinue && <div style={{marginLeft:"auto",...eyebrow,fontSize:9,color:headMeta}}>Function 1 required</div>}
              </div>
              <div style={{padding:"20px 24px 24px"}}>

          {[0, ...extraFunctions.map((_, i) => i + 1)].map(idx => {
            const f = idx === 0
              ? { type: fn, date: clientDate, venue: venue, shift: clientShift, pax: clientPax }
              : (extraFunctions[idx - 1] || {});
            const isExpanded = expandedFnIdx === idx;
            const isComplete = !!(f.type && f.date);
            // Cards ease in when they APPEAR (Edit / Collapse swap, Add Another Function) but not on the page's first paint.
            const reveal = fnMotionRef.current ? " ui-reveal-soft" : "";
            // Function 1 can go too, but only when there is another to promote into its slot.
            const canDelete = idx > 0 || extraFunctions.length > 0;
            const updateType = (v) => idx === 0 ? setFn(v) : setExtraFunctions(prev => { const n = [...prev]; n[idx-1] = {...n[idx-1], type: v}; return n; });
            const writeDate = (v) => idx === 0 ? setClientDate(v) : setExtraFunctions(prev => { const n = [...prev]; n[idx-1] = {...n[idx-1], date: v}; return n; });
            // Once trucks have gone out for this booking, moving a function's date moves those trucks and challans
            // with it (mehak 27 Dec carried the 5 Dec event's 9 trips, owner report 2026-12-27). Owner decision: ask,
            // never block. A second commit while the question is open (typing) only updates the date it will apply.
            const writeDateChecked = (v) => {
              const was = String(f.date || "").slice(0, 10);
              const sent = dealSentTrips?.sent > 0 ? dealSentTrips.sent : 0;
              if (!sent || !was || String(v || "").slice(0, 10) === was || !askConfirmAsync) { writeDate(v); return; }
              if (dateAskRef.current) { dateAskRef.current.v = v; return; }
              dateAskRef.current = { v };
              askConfirmAsync(`${sent} truck trip${sent === 1 ? " has" : "s have"} already gone out for this booking.`, {
                note: `Moving ${f.type || `Function ${idx + 1}`} from ${was} to ${v} moves those trucks and challans to the new date. For a different event, start a new deal for this client instead (↺ Reset, then load its LMS lead).`,
                yesLabel: "Change date anyway",
              }).then((ok) => { const latest = dateAskRef.current?.v; dateAskRef.current = null; if (ok && latest) writeDate(latest); });
            };
            // A booked deal's function that is already over keeps its date (Build is view-only for it - buildPastLock.js);
            // clearing or moving it would unlock that function again.
            const dateLocked = activeClient?.status === "booked" && isPastFunction(f.date);
            const updateVenue = (v) => idx === 0 ? setVenue(v) : setExtraFunctions(prev => { const n = [...prev]; n[idx-1] = {...n[idx-1], venue: v}; return n; });
            const updateShift = (v) => idx === 0 ? setClientShift(v) : setExtraFunctions(prev => { const n = [...prev]; n[idx-1] = {...n[idx-1], shift: v}; return n; });
            const updatePax = (v) => idx === 0 ? setClientPax(v) : setExtraFunctions(prev => { const n = [...prev]; n[idx-1] = {...n[idx-1], pax: v}; return n; });
            // Opens the in-app confirm dialog with a snapshot of this function, so the user can
            // see what they're about to lose instead of a bare browser alert.
            const doDelete = () => {
              if (!canDelete) return;
              setConfirmRemove({ idx, type: f.type || "", date: f.date || "", venue: f.venue || "", shift: f.shift || "", pax: f.pax || "" });
            };
            // Collapsed summary row (shown when complete and not currently expanded)
            if (!isExpanded && isComplete) {
              return (
                <div key={`fn-summary-${idx}`} className={"ei-row ei-row-dark" + reveal} style={{position:"relative",overflow:"hidden",padding:"12px 14px 12px 17px",borderRadius:12,border:`1px solid rgba(201,169,110,0.28)`,background:headFill,marginBottom:10,display:"flex",alignItems:"center",gap:12}}>
                  <div style={edgeBar}/>
                  <div style={fnBadgeDark}>{String(idx + 1).padStart(2, "0")}</div>
                  <div style={{flex:1,minWidth:0}}>
                    <div className="ei-display" style={{fontSize:14,fontWeight:600,color:headText,letterSpacing:0}}>{f.type}</div>
                    <div style={{fontSize:10.5,color:"rgba(245,241,231,0.6)",marginTop:3,display:"flex",gap:9,flexWrap:"wrap"}}>
                      {f.date && <span>📅 {f.date}</span>}
                      {f.shift && <span>🕐 {f.shift}</span>}
                      {f.venue && <span>📍 {f.venue}</span>}
                      {f.pax && <span>👥 {f.pax} pax</span>}
                    </div>
                  </div>
                  <button className="ei-btn ei-gold" onClick={() => startTransition(() => setExpandedFnIdx(idx))} style={{fontSize:10,fontWeight:600,padding:"5px 11px",borderRadius:8,border:`1px solid ${accent}55`,background:"rgba(201,169,110,0.12)",color:accent,cursor:"pointer",whiteSpace:"nowrap"}}>✏️ Edit</button>
                  {canDelete && <button className="ei-btn ei-danger" onClick={doDelete} title="Remove function" style={{fontSize:11,padding:"5px 8px",borderRadius:8,border:`1px solid rgba(255,255,255,0.18)`,background:"transparent",color:"#FCA5A5",cursor:"pointer"}}>✕</button>}
                </div>
              );
            }
            // Expanded form view
            const venueVal = [...allInhouseVenues, "Others", ...allOutdoorDB.map(v => v.name)].includes(f.venue) ? f.venue : (f.venue ? "Others" : "");
            return (
              <div key={`fn-form-${idx}`} className={"ei-fncard" + reveal} style={{position:"relative",overflow:"hidden",padding:"17px 19px 20px",borderRadius:14,border:`1px solid ${accent}2E`,background:isDark?"linear-gradient(180deg,rgba(201,169,110,0.055),rgba(201,169,110,0.02))":"linear-gradient(180deg,#FFFCF4,#fff 62%)",boxShadow:isDark?"none":`0 8px 24px -14px ${accent}99`,marginBottom:12}}>
                <div style={edgeBar}/>
                {/* Negative margins bleed the head to the card's edges — it's a filled bar spanning
                    the card, not a boxed row floating inside its padding. */}
                {/* No wave here — this is a sub-head under an already-waved card head, and running
                    it at both levels turns the hierarchy into noise. Plain fill. */}
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,
                  margin:"-17px -19px 18px",padding:"12px 19px",background:headFill,
                  borderBottom:`1px solid rgba(201,169,110,0.22)`}}>
                  <div style={{display:"flex",alignItems:"center",gap:10,minWidth:0}}>
                    <div style={fnBadgeDark}>{String(idx + 1).padStart(2, "0")}</div>
                    <div style={{minWidth:0}}>
                      <div className="ei-display" style={{fontSize:15,fontWeight:600,color:headText,letterSpacing:0}}>Function {idx + 1}</div>
                      <div style={{fontSize:10,color:"rgba(245,241,231,0.55)",marginTop:2}}>Type, date, venue &amp; guest count</div>
                    </div>
                  </div>
                  <div style={{display:"flex",gap:6,flexShrink:0}}>
                    {isComplete && <button className="ei-btn ei-ghost" onClick={() => startTransition(() => setExpandedFnIdx(null))} style={{fontSize:10,fontWeight:600,padding:"5px 10px",borderRadius:8,border:`1px solid rgba(255,255,255,0.2)`,background:"transparent",color:"rgba(245,241,231,0.75)",cursor:"pointer"}}>Collapse</button>}
                    {canDelete && <button className="ei-btn ei-danger" onClick={doDelete} style={{fontSize:10,fontWeight:600,padding:"5px 10px",borderRadius:8,border:`1px solid rgba(255,255,255,0.18)`,background:"transparent",color:"#FCA5A5",cursor:"pointer"}}>✕ Remove</button>}
                  </div>
                </div>
                <div className="ei-two" style={{gap:14,marginBottom:12}}>
                  <div><div style={label}>Event Type <span style={{color:C.red}}>*</span></div><ThemedSelect ariaLabel="Event type" value={f.type || ""} onChange={updateType} triggerStyle={S.select} accent={accent} isDark={isDark} textP={textP} textM={textM} placeholder="Select event type" options={mergeUniqueCI(taxOr(taxonomy.eventType, FUNCTIONS), LMS_FUNCTION_TYPE_NAMES, f.type ? [f.type] : [])} /></div>
                  {/* Asterisked on every function, but only Function 1's is gated — same as Event
                      Type above it. Blocking on Functions 2+ would trap anyone who adds the next
                      function before the client has settled its date, which is the normal order. */}
                  <div><div style={label}>Event Date <span style={{color:C.red}}>*</span></div><FnDateInput value={f.date || ""} locked={dateLocked} onCommit={writeDateChecked} onRefuse={(msg) => showMsg(msg, "red")} style={S.input}/></div>
                </div>
                <div className="ei-two" style={{gap:14,marginBottom:idx === 0 && needsCustomVenueSetup ? 0 : 12}}>
                  {/* Required now. Asterisked on every function but gated only on Function 1 — the
                      same rule Event Type and Event Date above already follow, for the same reason:
                      blocking on Functions 2+ would trap anyone who adds the next function before
                      its venue is settled. */}
                  <div><div style={label}>Venue <span style={{color:C.red}}>*</span></div>
                    {/* Type to find a venue (lib/studio/venueSearch.js); "Others" is on every function now - Function 1 keeps its
                        Venue Name / trip rate panel below, Function 2+ gets the same fields in a panel of their own. */}
                    {(() => {
                      const venueGroups = [
                        ...allInhouseGroups.map(g => ({ label: `Ambria ${g.parent}`, items: g.subVenues.map(sv => ({ value: sv, label: sv })) })),
                        { label: "Empanelled Outside Venues", items: allOutdoorDB.filter(v => v.empanelled).map(v => ({ value: v.name, label: v.name, badge: "★" })) },
                        { label: "Other Outside Venues", items: allOutdoorDB.filter(v => !v.empanelled).map(v => ({ value: v.name, label: v.name })) },
                      ].filter(g => g.items.length > 0);
                      const flatVenues = venueGroups.flatMap(g => g.items);
                      return (
                        <VenueSearchSelect
                          value={venueVal} valueLabel={venueVal === "Others" ? "Others (type custom)" : venueVal}
                          groups={venueGroups} inputStyle={S.input} accent={accent} isDark={isDark} textP={textP} textM={textM}
                          onPick={(v) => { updateVenue(v); if (idx === 0) setClientVenueOther(""); if (otherVenue?.idx === idx) setOtherVenue(null); }}
                          onOther={(typed) => {
                            const twin = sameVenueName(typed, flatVenues);
                            if (twin) { updateVenue(twin.value); if (idx === 0) setClientVenueOther(""); return; } // typed a venue that is already listed
                            if (idx === 0) { updateVenue(typed ? typed : "Others"); setClientVenueOther(typed || ""); }
                            else setOtherVenue({ idx, name: typed || "", rate: "", gensets: "" });
                          }}
                        />
                      );
                    })()}
                  </div>
                  <div><div style={label}>Shift <span style={{color:C.red}}>*</span></div>{/* a saved shift outside the four (an LMS / older deal's "Dinner", "Evening", "Brunch"...) is shown as the shift it means, else as itself - it read "Select shift" though the deal had one (owner report 2026-12-06) */}<ThemedSelect ariaLabel="Shift" value={shiftForDropdown(f.shift)} onChange={updateShift} triggerStyle={S.select} accent={accent} isDark={isDark} textP={textP} textM={textM} placeholder="Select shift" options={shiftForDropdown(f.shift) && !CLIENT_SHIFTS_DD.includes(shiftForDropdown(f.shift)) ? [...CLIENT_SHIFTS_DD, shiftForDropdown(f.shift)] : CLIENT_SHIFTS_DD} /></div>
                </div>
                {/* needsCustomVenueSetup (not venueVal === "Others") keeps this panel open through
                    autoPersistCustomVenue's own save — that write registers the typed NAME into the
                    venues table (which venueVal reads) the moment the field is blurred, well before
                    any trip rate/gensets exist, and closing the panel right then is what silently
                    let "type a name, tab away, Continue" through with ₹0 transport. See
                    needsCustomVenueSetup's own comment above for the full reasoning. */}
                {/* Function 2+: a venue that is not in the list. Saved like Function 1's (venue list + transport row), then picked. */}
                {idx > 0 && otherVenue?.idx === idx && (() => {
                  const typedName = otherVenue.name.trim();
                  const ready = typedName && Number(otherVenue.rate) > 0 && otherVenue.gensets !== "" && Number(otherVenue.gensets) >= 0;
                  const save = () => {
                    if (!ready) return;
                    if (registerCustomVenue(typedName, Number(otherVenue.rate), Number(otherVenue.gensets))) { updateVenue(typedName); setOtherVenue(null); }
                  };
                  return (
                    <div style={{marginTop:2,marginBottom:12,padding:"10px 12px",borderRadius:10,background:isDark?"rgba(245,158,11,0.06)":"#FFFBF0",border:`1px solid ${isDark?"rgba(245,158,11,0.2)":"#FDE68A"}`}}>
                      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,marginBottom:8}}>
                        <div style={{fontSize:11,fontWeight:600,color:C.amber}}>⚠️ New venue for Function {idx + 1}: name and transport estimate</div>
                        <button type="button" onClick={() => setOtherVenue(null)} style={{fontSize:11,padding:"6px 10px",minHeight:32,borderRadius:8,border:`1px solid ${hairline}`,background:"transparent",color:textM,cursor:"pointer"}}>Cancel</button>
                      </div>
                      <div style={{marginBottom:8}}>
                        <div style={{...label,fontSize:10}}>Venue Name</div>
                        <input value={otherVenue.name} onChange={e => setOtherVenue(o => ({...o, name: e.target.value}))} placeholder="Enter venue name" autoFocus style={S.input}/>
                      </div>
                      <div className="ei-two" style={{gap:10,marginBottom:4}}>
                        <div>
                          <div style={{...label,fontSize:10}}>Est. trip rate (₹ per truck)</div>
                          <input type="number" min="0" value={otherVenue.rate} onChange={e => setOtherVenue(o => ({...o, rate: e.target.value}))} placeholder="e.g. 5000" style={S.input}/>
                        </div>
                        <div>
                          <div style={{...label,fontSize:10}}>Gensets needed (125 KVA)</div>
                          <input type="number" min="0" step="1" value={otherVenue.gensets} onChange={e => setOtherVenue(o => ({...o, gensets: e.target.value}))} placeholder="1" style={S.input}/>
                        </div>
                      </div>
                      <div style={{display:"flex",alignItems:"center",gap:10,marginTop:8}}>
                        <button type="button" disabled={!ready} onClick={save} style={{fontSize:12,fontWeight:700,padding:"9px 16px",minHeight:40,borderRadius:8,border:"none",background:ready?accent:(isDark?"rgba(255,255,255,0.08)":"#E5E7EB"),color:ready?"#1A1A2E":textM,cursor:ready?"pointer":"not-allowed"}}>Save venue</button>
                        <span style={{fontSize:10,color:textM,lineHeight:1.5}}>Used for transport + genset on Build. Admin can refine it later in Pricing → Transport.</span>
                      </div>
                    </div>
                  );
                })()}
                {idx === 0 && needsCustomVenueSetup && (() => {
                  // Duplicate check: does the typed custom name match any ALREADY-COMPLETE venue
                  // (case-insensitive, trimmed)? Deliberately NOT allOutdoorDB here (regression
                  // review, 2026-11-16): autoPersistCustomVenue registers the typed name into that
                  // same outdoor-venues list the moment this field is blurred, well before any trip
                  // rate/gensets exist — so a plain allOutdoorDB check flagged THIS deal's own,
                  // still-unpriced venue as a "duplicate" within about a second of typing it,
                  // hiding the trip-rate/gensets panel (needsCustomVenueSetup still true) with no
                  // field left to finish it — a dead end. Inhouse (a protected, closed set, never
                  // self-registered here) and trVenues (only ever written once this venue is
                  // ACTUALLY priced) are both safe signals of a genuine, already-usable duplicate.
                  const typedLc = (clientVenueOther || "").trim().toLowerCase();
                  const matchName = !typedLc ? null : (
                    allInhouseVenues.find(v => v.toLowerCase() === typedLc) ||
                    (trVenues.find(v => (v.name || "").toLowerCase() === typedLc) || {}).name ||
                    null
                  );
                  return (
                  <>
                    <div style={{marginTop:10,marginBottom:matchName?6:12}}>
                      <div style={label}>Venue Name</div>
                      {/* Clearing the field back to "" must put `venue` back on the sentinel
                          "Others", not leave it sitting on the last non-empty partial text typed
                          (e.g. backspacing "Roseate" down to "" used to leave venue="R") — that
                          stale fragment reads as a real, if odd, venue name to needsCustomVenueSetup,
                          which quietly let Continue through with it still unpriced (regression
                          review, 2026-11-16). */}
                      <input value={clientVenueOther} onChange={e => { setClientVenueOther(e.target.value); setVenue(e.target.value.trim() ? e.target.value : "Others"); }} onBlur={matchName ? undefined : autoPersistCustomVenue} placeholder="Enter venue name" style={{...S.input, ...(matchName ? {borderColor:"#EF4444"} : {})}}/>
                    </div>
                    {matchName && <div style={{marginBottom:12,padding:"8px 12px",borderRadius:8,background:"rgba(239,68,68,0.08)",border:"1px solid rgba(239,68,68,0.25)",fontSize:11,color:C.red,display:"flex",gap:8,alignItems:"flex-start"}}>
                      <span style={{fontSize:13}}>⚠️</span>
                      <div>
                        <strong>"{matchName}"</strong> is already in your venue list — please select it from the dropdown above instead of typing.
                      </div>
                    </div>}
                    {/* Option C — Inline transport pricing. Hidden when typed name duplicates an existing venue (prevents ghost entries). */}
                    {!matchName && <div style={{marginTop:0,marginBottom:12,padding:"10px 12px",borderRadius:10,background:isDark?"rgba(245,158,11,0.06)":"#FFFBF0",border:`1px solid ${isDark?"rgba(245,158,11,0.2)":"#FDE68A"}`}}>
                      <div style={{fontSize:11,fontWeight:600,color:C.amber,marginBottom:6}}>⚠️ New venue — estimate transport cost</div>
                      <div className="ei-two" style={{gap:10,marginBottom:4}}>
                        <div>
                          <div style={{...label,fontSize:10}}>Est. trip rate (₹ per truck)</div>
                          <input type="number" min="0" value={customTripRate||""} onChange={e=>setCustomTripRate(Number(e.target.value)||0)} onBlur={autoPersistCustomVenue} placeholder="e.g. 5000" style={S.input}/>
                        </div>
                        <div>
                          <div style={{...label,fontSize:10}}>Gensets needed (125 KVA)</div>
                          <input type="number" min="0" step="1" value={customGensets!==null?customGensets:""} onChange={e=>{const v=e.target.value;setCustomGensets(v===""?null:Number(v)||0);}} onBlur={autoPersistCustomVenue} placeholder="1" style={S.input}/>
                        </div>
                      </div>
                      <div style={{fontSize:10,color:textM,marginTop:4,lineHeight:1.5}}>Used for transport + genset calculation on Build. Admin can refine these in Pricing → Transport later.</div>
                    </div>}
                  </>
                  );
                })()}
                <div style={{maxWidth:200}}><div style={label}>Pax (Guests)</div><SmoothInput type="number" value={f.pax || ""} onChange={e => updatePax(e.target.value)} placeholder="e.g. 500" style={S.input}/></div>
                {/* §23 Phase 2.9c — Palette is now auto-set from selected video's YT tag, no Event Info dropdown */}
              </div>
            );
          })}

          <button className="ei-btn ei-add" onClick={() => {
            // A new function starts EMPTY (owner report 2026-11-28). fnBuilds can still hold a build at this index from a
            // removed function - a leftover session row read back on load - and the new function used to open showing it,
            // as if the deleted function had come back.
            const newIdx = 1 + extraFunctions.length;
            setFnBuilds(prev => { if (!prev || !(newIdx in prev)) return prev; const next = { ...prev }; delete next[newIdx]; return next; });
            setExtraFunctions(prev => [...prev, { type: "", date: "", venue: venue || "", shift: "", pax: "" }]);
            setExpandedFnIdx(1 + extraFunctions.length);
          }} style={{width:"100%",padding:"12px 14px",borderRadius:12,border:`1px dashed ${accent}55`,background:isDark?"rgba(201,169,110,0.04)":"#FFFCF4",color:gold,cursor:"pointer",fontSize:12,fontWeight:600,marginTop:6,display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>
            <span style={{width:18,height:18,borderRadius:"50%",border:`1px solid ${accent}55`,display:"inline-flex",alignItems:"center",justifyContent:"center",fontSize:12,lineHeight:1}}>+</span>
            Add Another Function
          </button>
              </div>
            </div>

            {FOOTER_ACTIONS}
        </div>
      </div>
        </div>
      </div>

      <RemoveFunctionDialog
        snap={confirmRemove} onCancel={cancelRemove} onConfirm={commitRemove}
        S={S} sheet={sheet} hairline={hairline} textP={textP} textM={textM} isDark={isDark}
      />

      <ExitHold value={showMissingModal && missing.length > 0 ? missing : null} ms={240}>{(missingHeld, missingClosing) => missingHeld && (
        <div className={missingClosing ? "ui-overlay-out" : "ui-overlay-in"} inert={missingClosing || undefined} style={S.overlay} onClick={() => setShowMissingModal(false)}>
          <div
            role="dialog" aria-modal="true" aria-labelledby="ei-missing-title" aria-describedby="ei-missing-body"
            onClick={e => e.stopPropagation()}
            style={{...sheet,position:"fixed",top:"50%",left:"50%",transform:"translate(-50%,-50%)",
              zIndex:200,width:"min(430px, calc(100vw - 32px))"}}>
            <div style={{padding:"24px 26px 20px"}}>
              <div id="ei-missing-title" style={{fontSize:16,fontWeight:700,color:textP,letterSpacing:-0.3,lineHeight:1.25}}>This deal needs a few details before it can be opened</div>
              <div id="ei-missing-body" style={{fontSize:12.5,color:textM,marginTop:7,lineHeight:1.55}}>
                Something here was never fully set up, so Build can't price it correctly yet. Fill in what's listed below, then Continue.
              </div>
              <div style={{marginTop:15,padding:"11px 13px",borderRadius:11,border:`1px solid ${hairline}`,background:isDark?"rgba(255,255,255,0.025)":"#FAFAFB",display:"flex",flexDirection:"column",gap:7}}>
                {missingHeld.map((m, i) => (
                  <div key={i} style={{display:"flex",alignItems:"center",gap:8,fontSize:12.5,color:textP,fontWeight:600}}>
                    <span style={{color:C.red,fontSize:16,lineHeight:1}}>•</span>{m}
                  </div>
                ))}
              </div>
              <div style={{display:"flex",justifyContent:"flex-end",marginTop:20}}>
                <button className="ei-btn ei-solid" autoFocus onClick={() => setShowMissingModal(false)}
                  style={{fontSize:12.5,fontWeight:600,padding:"9px 20px",borderRadius:10,border:"none",background:accent,color:isDark?"#1a1a2e":"#fff",cursor:"pointer"}}>Got it</button>
              </div>
            </div>
          </div>
        </div>
      )}</ExitHold>
    </div>
  );
}
