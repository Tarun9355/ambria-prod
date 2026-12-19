// ─── LMS lead → contract auto-relink ──────────────────────────────────────────
// LMS runs two separate numbering sequences for the same guest's journey: a DECOR LEAD (pre-
// contract enquiry, its own entry-number sequence) and a DECOR CONTRACT (once/if that lead
// converts into a signed, booked job — a DIFFERENT entry number, assigned later). Studio's
// client_ledger.lmsLeadId is set once, whenever someone used Event Info's "Load from LMS" against
// whichever of the two existed at the time — and is never re-synced afterward. Ambria Ops' own
// expense system (src/lib/ims/opsExpenses.js, via the ops-expenses Edge Function) is keyed by the
// CONTRACT number, so a deal that was loaded as a lead and later converted keeps pointing at a
// number Ops has never heard of — confirmed live for a real booked deal ("Sangeeta": client_ledger
// held lead #01488, Ambria Ops only knows it as contract #00477) — and its real on-site expenses
// never surface in IMS Dept Ops' Actuals tab.
//
// This module is the pure matching/decision logic only — no Supabase calls, no writes. Its only
// caller is the `lms-relink` Edge Function (via src/lib/studio/lmsRelinkRun.js, imported directly
// by Deno — this file and eventOrderFor.js must stay plain JS with no non-relative, extensionless
// imports, since that's what the edge function bundles). It is
// deliberately NAME-BLIND: `crossReferenceContracts` (lib/ims/lms.js)'s name-based tiers ("exact"/
// "fuzzy") are for display only and are known to mismatch (the "Taj Test Client" case, see its own
// comment) — a silent, no-human-review write can't risk that. This matches on PHONE + FUNCTION DATE
// instead, the same two-factor test StudioEventInfo.jsx's lmsDealAlreadyInStudio already uses to
// decide whether an LMS lead is "the same job" as an existing Studio deal.
//
// A second, related gap lives here too: LMS ALSO runs a separate VENUE contract sequence (fisc_*
// fields) for Ambria's own in-house venues (Exotica/Pushpanjali/Restro/Emerald Green) — a different
// numbering sequence again, never comparable to a decor entry number. A deal linked via a venue
// contract (`lmsDept: "venue"`, set by the IMS Calendar's venue-booking deep link into Studio)
// normally also has its own separate decor-dept LMS contract for the same guest, and an in-house
// booking's decor-flavored on-site costs can land on EITHER contract's event in Ambria Ops — their
// join turned out NOT to be decor-only (confirmed by Ops reading their own DB directly, 2026-12-15:
// a real expense was attached directly to a venue contract's own event, while its resolved decor
// sibling had nothing on it at all) — so neither number alone is reliable; both must be queried
// (each tagged with ITS OWN LMS department, Venue or Decor — contract_no is not unique across Ops'
// own 4 LMS departments, so querying a number with no department tag or the wrong one risks a
// same-numbered but unrelated guest's contract on the other side) and merged (`opsContractNosFor`,
// consumed via `lib/ims/opsExpenses.js`'s `fetchOpsExpensesFor`). `planVenueOpsLinks`/
// `planEventOrderOpsLink` below resolve the sibling decor contract by phone+date matching, but
// never touch lmsLeadId/lmsDept — they write a purely additive side field instead (see
// `opsContractNoFor`/`opsContractNosFor`), since lmsLeadId also serves a re-identification role
// elsewhere (re-finding an already-loaded client when the same LMS record is reopened,
// StudioApp.jsx's loadLmsLead) that repointing it would break.

import { ownEventOrderIds } from "./eventOrderFor.js";

// Indian mobiles are 10 digits. Mirrors StudioEventInfo.jsx's own digits10 exactly (duplicated
// rather than imported — that one lives inside a component closure, not a shared module).
export function digits10(v) {
  const d = String(v ?? "").replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) return d.slice(2);
  if (d.length === 11 && d.startsWith("0")) return d.slice(1);
  return d;
}

// More corrections in one pass than this means the policy is misfiring (a bad sync, a bulk data
// change) — not a real backlog of individually-good matches. Trip the breaker and write nothing
// rather than silently relink a pile of deals unattended.
export const RELINK_CIRCUIT_BREAKER = 15;

// Separate breaker for planVenueOpsLinks below, tunable independently of the lead->contract one —
// a backlog of historical venue deals on the fix's first run is a different shape of problem than
// an ongoing lead->contract correction ever trips on.
export const OPS_LINK_CIRCUIT_BREAKER = 15;

// Indian mobiles only (10 digits) — module-level so planVenueOpsLinks below can reuse it; was a
// closure inside planLmsRelinks only, hoisted with no behaviour change.
const myPhonesOf = (c) => new Set([digits10(c.phone)].filter((d) => d.length === 10));

const dateSet = (items, field) => {
  const set = new Set();
  (Array.isArray(items) ? items : []).forEach((f) => {
    const d = String(f?.[field] || "").slice(0, 10);
    if (d) set.add(d);
  });
  return set;
};
// A client's own function dates — `functions[].date`, or the legacy single-function mirror
// (`eventDate`) for a client that predates the functions array. Same fallback
// lmsDealAlreadyInStudio already uses.
const clientDates = (c) => {
  const slots = (Array.isArray(c?.functions) && c.functions.length) ? c.functions : [{ date: c?.eventDate }];
  return dateSet(slots, "date");
};
const contractDates = (contract) => dateSet(contract?.functions, "functionDate");
const contractPhones = (contract) => new Set(
  [digits10(contract?.contactNo), digits10(contract?.secondaryContact)].filter((d) => d.length === 10)
);
const hasOverlap = (a, b) => { for (const x of a) if (b.has(x)) return true; return false; };

/**
 * Decides which client_ledger rows need their lmsLeadId corrected from a lead-stage entry number
 * to the matching decor contract's own entry number, and which already-corrected rows need the
 * SAME correction re-applied (e.g. a stale tab's unrelated save put the old lead number back).
 *
 * @param {object} args
 * @param {Array}  args.clients        client_ledger rows (plain objects: id, name, phone, status,
 *                                     lmsLeadId, lmsDept, lmsLeadEntryNo, lmsContractEntryNo,
 *                                     lmsContractVerifiedId, functions, eventDate)
 * @param {Array}  args.decorContracts lms_contracts.data rows, dept="decor" only
 * @param {Array}  args.decorLeads     lms_decor_leads.data rows. A converted lead is typically no
 *                                     longer present here, so this is used only as a tie-breaker
 *                                     (never required) when a lead number and a contract number
 *                                     collide in the same string space (a real, confirmed case).
 * @param {Array}  [args.knownMissingVerifiedIds] ids this function returned as `newlyMissingVerifiedIds`
 *                                     on a PRIOR call — ids already seen missing before don't count
 *                                     toward the sync-incomplete trip again (a genuinely cancelled/
 *                                     renumbered LMS contract shouldn't wedge every future run
 *                                     forever). Persisted in `lms_relink_runs` (server-side cron caller,
 *                                     src/lib/studio/lmsRelinkRun.js) across runs.
 * @returns {{relinks: Array<{clientId:string,from:string,to:string}>, reapply: Array<{clientId:string,from:string,to:string}>, verify: Array<{clientId:string,id:string}>, skipped: Array<{clientId?:string,reason:string}>, tripped?: boolean, withheld?: {relinks: Array, reapply: Array}, newlyMissingVerifiedIds: string[]}}
 */
// "ongoing" deals are in scope too, not only "booked" (2026-12-19): many deals whose function has already happened never had
// Confirm Booking clicked (or the stale-tab status bug reverted it), so they sat on the lead number and Ops actuals never
// reached them (Lakshya 01214 -> 00490, Mahavir Singh 01196 -> 00570). "dead" and any other status stay out. No status at
// all counts as "ongoing" (rowToClient's own default). The phone + date match and every guard below are unchanged.
const RELINK_STATUSES = new Set(["booked", "ongoing"]);
const inRelinkScope = (c) => RELINK_STATUSES.has(c?.status || "ongoing");

export function planLmsRelinks({ clients, decorContracts, decorLeads, knownMissingVerifiedIds, circuitBreaker = RELINK_CIRCUIT_BREAKER }) {
  const contracts = (Array.isArray(decorContracts) ? decorContracts : []).filter((c) => c && c.entryNo);
  const contractByEntryNo = new Map(contracts.map((c) => [String(c.entryNo), c]));
  const leads = (Array.isArray(decorLeads) ? decorLeads : []).filter((l) => l && l.entryNo);
  const leadByEntryNo = new Map(leads.map((l) => [String(l.entryNo), l]));
  const clientList = (Array.isArray(clients) ? clients : []).filter((c) => c && c.id);

  const phoneOk = (rec, myPhones) => hasOverlap(contractPhones(rec), myPhones);

  // What a client's CURRENT id (curId) actually is, using positive evidence from both this run's
  // contracts AND leads — never inferring "must be a lead" purely from "missing from today's
  // contracts" (a transient partial LMS sync can make a genuinely correct contract link look
  // exactly like that — C2), and never trusting a bare string match on its own when the same
  // number could legitimately be both someone's lead and a totally unrelated contract (C4).
  //   "verified"            — previously confirmed (lmsContractVerifiedId) as THIS client's own
  //                            contract id; trusted even if missing from today's fetch.
  //   "contract"             — curId is a real contract this run, but this client's own phone
  //                            doesn't match it — can't confirm, but also not provably wrong.
  //   "contract-verifiable"  — curId is a real contract this run AND this client's phone matches
  //                            it — safe to stamp as verified.
  //   "lead"                 — curId is a real contract this run but ALSO a real lead belonging to
  //                            THIS client (phone matches the lead, not the contract) — a number
  //                            collision; treat curId as the lead it actually is, never a claim.
  //   "unknown"               — curId matches neither this run (the common case for an old,
  //                            already-converted lead number — converted leads usually drop out of
  //                            lms_decor_leads entirely).
  const classify = (c, curId, myPhones) => {
    if (c.lmsContractVerifiedId && String(c.lmsContractVerifiedId) === curId) return "verified";
    const ct = contractByEntryNo.get(curId);
    const ld = leadByEntryNo.get(curId);
    if (ct) {
      if (ld && phoneOk(ld, myPhones) && !phoneOk(ct, myPhones)) return "lead";
      return phoneOk(ct, myPhones) ? "contract-verifiable" : "contract";
    }
    if (ld) return "lead";
    return "unknown";
  };

  // Claims — registered before the main loop so a contract already spoken for (a verified/
  // phone-matching direct link, OR a client waiting on reapply after a stale revert) can never be
  // handed to a second client by the fresh phone+date search below, however that search resolves.
  // Non-decor clients never claim (a venue or ongoing client whose id happens to collide with a
  // decor contract's number must never lock that contract away from its real decor client) — EXCEPT
  // a venue client's own resolved Ops link (planVenueOpsLinks below), which names a real decor
  // contract on purpose and must not be handed to an unrelated decor-lead client by this search.
  const claimedByOther = new Map();
  clientList.forEach((c) => {
    if (c.lmsDept === "venue") {
      if (opsLinkCurrent(c)) claimedByOther.set(String(c.lmsOpsContractEntryNo), c.id);
      return;
    }
    if ((c.lmsDept || "decor") !== "decor") return;
    const curId = c.lmsLeadId ? String(c.lmsLeadId) : "";
    if (curId) {
      const k = classify(c, curId, myPhonesOf(c));
      if (k === "verified" || k === "contract" || k === "contract-verifiable") claimedByOther.set(curId, c.id);
    }
    if (c.lmsContractEntryNo && curId && (curId === String(c.lmsLeadEntryNo || "") || curId === String(c.lmsContractEntryNo))) {
      claimedByOther.set(String(c.lmsContractEntryNo), c.id);
    }
  });

  // Canary: a previously-verified contract id absent from today's fetch means THIS RUN's sync is
  // suspect (the LMS edge function can silently drop a whole page of real rows on a transient
  // fetch failure and then prune "missing" rows right out of the table) — write nothing rather
  // than let that trigger a wave of fresh-search guesses against incomplete data. One genuinely
  // cancelled/renumbered contract shouldn't block everything, hence the >=2 floor.
  //
  // `knownMissingVerifiedIds` (optional, caller-persisted — e.g. across runs in localStorage): ids
  // already seen missing on a PRIOR run don't count toward the trip threshold again — otherwise a
  // contract genuinely cancelled/renumbered in LMS (a real, permanent, one-time event, not a sync
  // glitch) would keep counting on every single run forever, and two or three such deals over time
  // would eventually — and permanently — wedge the whole relink run in "sync-incomplete", with
  // nothing but a console.error to ever reveal why. `newlyMissingVerifiedIds` in the return value is
  // the FULL current missing set (known or not) — the caller overwrites its persisted copy with it
  // wholesale each run, so a ghost entry naturally drops off (and would count fresh if seen again)
  // the moment it stops going missing.
  const knownMissing = new Set((Array.isArray(knownMissingVerifiedIds) ? knownMissingVerifiedIds : []).map(String));
  let verifiedTotal = 0, verifiedMissing = 0;
  const newlyMissingVerifiedIds = [];
  clientList.forEach((c) => {
    if (!inRelinkScope(c) || (c.lmsDept || "decor") !== "decor") return;
    const curId = c.lmsLeadId ? String(c.lmsLeadId) : "";
    if (!curId) return;
    const isVerifiedId = (c.lmsContractVerifiedId && String(c.lmsContractVerifiedId) === curId)
      || (c.lmsContractEntryNo && curId === String(c.lmsContractEntryNo));
    if (!isVerifiedId) return;
    verifiedTotal++;
    if (!contractByEntryNo.has(curId)) {
      newlyMissingVerifiedIds.push(curId);
      if (!knownMissing.has(curId)) verifiedMissing++;
    }
  });
  if (verifiedMissing >= 2 && verifiedMissing > 0.05 * verifiedTotal) {
    return { relinks: [], reapply: [], verify: [], skipped: [{ reason: "sync-incomplete" }], tripped: true, newlyMissingVerifiedIds };
  }

  const relinks = [];
  const reapply = [];
  const verify = [];
  const skipped = [];

  clientList.forEach((c) => {
    if (!inRelinkScope(c)) return; // dead (or any other non-live status) — out of scope
    const curId = c.lmsLeadId ? String(c.lmsLeadId) : "";
    if (!curId) return; // never linked to LMS at all — a different, out-of-scope case
    if ((c.lmsDept || "decor") !== "decor") return; // venue-linked — see planVenueOpsLinks below instead

    const myPhones = myPhonesOf(c);
    const k = classify(c, curId, myPhones);

    let replacing = false;
    if (k === "verified") {
      // Previously confirmed as this client's own contract id — a no-op even if it's missing from
      // today's fetch (that's exactly the transient-sync case this status protects against).
      // Missing on a PRIOR run too (knownMissing) means it was cancelled / renumbered in LMS, not a
      // transient sync: look for its replacement with the same phone + date search a lead gets
      // (Karan Sachdeva 00393 -> 00589, Shubham Bedi 00528 -> 00625; 2026-12-19).
      if (contractByEntryNo.has(curId)) return;
      if (!knownMissing.has(curId)) { skipped.push({ clientId: c.id, reason: "verified-contract-missing" }); return; }
      replacing = true;
    }
    if (k === "contract-verifiable") {
      if (String(c.lmsContractVerifiedId || "") !== curId) verify.push({ clientId: c.id, id: curId });
      return;
    }
    if (k === "contract") return; // a real contract this run, but can't confirm by phone — leave exactly as is, don't guess

    if (c.lmsContractEntryNo && !replacing) {
      // Already auto-relinked once. Its id isn't a (verifiable) contract this run (checked above),
      // so either a stale tab's unrelated save reverted it to the original lead number (re-apply
      // the SAME recorded target), or a human pointed it somewhere else entirely since (hands off,
      // permanently — never re-decided from a fresh phone/date search).
      if (curId === String(c.lmsLeadEntryNo || "")) {
        const target = contractByEntryNo.get(String(c.lmsContractEntryNo));
        if (target) { reapply.push({ clientId: c.id, from: curId, to: String(c.lmsContractEntryNo) }); return; }
        skipped.push({ clientId: c.id, reason: "reapply-target-missing" });
        return;
      }
      skipped.push({ clientId: c.id, reason: "human-relinked" });
      return;
    }

    // Fresh correction (k is "lead" or "unknown") — find exactly one decor contract sharing this
    // client's own phone AND at least one function date. Name is never consulted.
    const skip = (reason) => skipped.push({ clientId: c.id, reason: replacing ? "verified-contract-missing:" + reason : reason });
    if (!myPhones.size) { skip("no-phone"); return; }
    const myDates = clientDates(c);
    if (!myDates.size) { skip("no-date"); return; }

    const candidates = contracts.filter((ct) => {
      if (String(ct.entryNo) === curId) return false;
      if (!hasOverlap(contractPhones(ct), myPhones)) return false;
      return hasOverlap(contractDates(ct), myDates);
    });

    if (candidates.length !== 1) {
      skip(candidates.length === 0 ? "no-match" : "ambiguous");
      return;
    }
    const to = String(candidates[0].entryNo);
    const claimedBy = claimedByOther.get(to);
    if (claimedBy && claimedBy !== c.id) { skip("contract-claimed"); return; }
    relinks.push({ clientId: c.id, from: curId, to });
  });

  // Two (or more) clients independently resolving to the SAME contract this run — two fresh
  // relinks, or a fresh relink against a client already waiting on reapply — means duplicate
  // booking records (seen before, the Sangeeta duplicate-booking incident) or something else
  // genuinely ambiguous: neither one is written.
  const combined = [...relinks, ...reapply];
  const byTarget = new Map();
  combined.forEach((r) => { (byTarget.get(r.to) || byTarget.set(r.to, []).get(r.to)).push(r); });
  const dupTargets = new Set([...byTarget.entries()].filter(([, list]) => list.length > 1).map(([to]) => to));
  const finalRelinks = relinks.filter((r) => !dupTargets.has(r.to));
  const finalReapply = reapply.filter((r) => !dupTargets.has(r.to));
  combined.forEach((r) => { if (dupTargets.has(r.to)) skipped.push({ clientId: r.clientId, reason: "duplicate-target:" + r.to }); });

  if (finalRelinks.length + finalReapply.length > circuitBreaker) {
    // The list is still handed back (never written) so a server-side caller with no console to watch
    // can see what was withheld instead of just knowing something was.
    return { relinks: [], reapply: [], verify: [], skipped: [{ reason: "circuit-breaker" }], tripped: true, newlyMissingVerifiedIds, withheld: { relinks: finalRelinks, reapply: finalReapply } };
  }
  return { relinks: finalRelinks, reapply: finalReapply, verify, skipped, newlyMissingVerifiedIds };
}

// True when a venue-linked record's lmsOpsContractEntryNo is still trustworthy: it was resolved FOR
// the record's current lmsLeadId (lmsOpsLinkedFrom === lmsLeadId), not left over from before a human
// re-linked the deal to a different LMS record. A stale anchor means "resolve fresh", never "use it
// anyway" — see opsContractNoFor and planVenueOpsLinks below.
const opsLinkCurrent = (rec) => {
  if (!rec || rec.lmsDept !== "venue" || !rec.lmsOpsContractEntryNo) return false;
  const cur = rec.lmsLeadId ? String(rec.lmsLeadId) : "";
  return !!cur && String(rec.lmsOpsLinkedFrom || "") === cur;
};

/**
 * The contract number Ambria Ops actually knows this deal by — the single place that decides
 * between a deal's own lmsLeadId and (for a venue-linked deal) its auto-resolved decor twin.
 * Works on a client_ledger client OR an event_orders row; both carry the same field names.
 * Ambria Ops' expense join is decor-only (confirmed on their side), so a venue-dept lmsLeadId can
 * never match there — but only while lmsOpsContractEntryNo is still anchored to THIS record's
 * current lmsLeadId; a human re-link invalidates it instead of silently reusing a stale decor number.
 * @param {object} rec client_ledger client or event_orders row
 * @returns {string|null}
 */
export function opsContractNoFor(rec) {
  const cur = rec?.lmsLeadId ? String(rec.lmsLeadId) : "";
  if (opsLinkCurrent(rec)) return String(rec.lmsOpsContractEntryNo);
  return cur || null;
}

/**
 * Every Ops contract (number + LMS department) worth querying for this deal's expenses — NOT just
 * the resolved decor sibling opsContractNoFor above prefers. Ambria Ops' expense join is NOT
 * decor-only after all (confirmed live, 2026-12-15: a venue-dept contract's own event can have real
 * expenses attached directly — HALDI/Ambria Exotica, contract_no 00897, dept Venue — found by
 * reading Ops' own data directly); the resolved decor sibling (00619, same guest/date) was a real,
 * separate LMS record but had nothing attached to it at all. Ops confirmed categorization
 * (expense_allocations.department, e.g. "Decor") and event-attachment are independent in their data
 * model, so a venue booking's decor-flavored costs can land on EITHER contract_no, with no
 * guarantee which — callers should fetch both and merge, not pick one.
 *
 * The LMS department tag MUST travel with each number: contract_no is not unique across Ops' own
 * 4 LMS departments (Venue/Catering/Decor/Entertainment), each numbered independently, so querying
 * a venue contract's digits with no department filter (or the wrong one) risks silently matching an
 * unrelated guest's decor contract of the same number (regression review, 2026-12-15 — the first
 * version of this function returned bare numbers and always queried them as Decor, which is exactly
 * this bug for every venue-linked deal). The deal's own lmsLeadId carries its own real department
 * (`rec.lmsDept === "venue"` -> "Venue", otherwise "Decor" — Studio's lmsDept vocabulary is
 * lowercase decor/venue, Ops' is capitalized); the resolved sibling is always "Decor" by definition
 * (planVenueOpsLinks only ever resolves against decor-dept LMS contracts).
 * @param {object} rec client_ledger client or event_orders row
 * @returns {{no:string, lmsDept:("Venue"|"Decor")}[]} contract targets to query, deduped on the
 *   (no, lmsDept) pair; [] for a deal with no LMS link at all
 */
export function opsContractNosFor(rec) {
  const cur = rec?.lmsLeadId ? String(rec.lmsLeadId) : "";
  const sibling = opsLinkCurrent(rec) ? String(rec.lmsOpsContractEntryNo) : "";
  const curDept = rec?.lmsDept === "venue" ? "Venue" : "Decor";
  const seen = new Set();
  const out = [];
  const push = (no, lmsDept) => {
    if (!no) return;
    const key = no + "|" + lmsDept;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ no, lmsDept });
  };
  push(cur, curDept);
  push(sibling, "Decor");
  return out;
}

/**
 * Resolves, for each booked VENUE-linked client, the separate DECOR contract LMS keeps for the same
 * job — an in-house venue booking normally also has its own decor-dept contract for the same guest
 * (confirmed with Ambria Ops), and its own decor-flavored on-site costs can land there instead of
 * (or alongside) the venue contract's own event, so both are worth querying (see opsContractNosFor
 * above — Ambria Ops' expense join is NOT decor-only, despite this module's name). Purely additive:
 * never touches lmsLeadId/lmsDept, only the lmsOpsContractEntryNo side field (consumed via
 * opsContractNoFor/opsContractNosFor above). Matched on phone + function date exactly like
 * planLmsRelinks' own fresh search; name is never consulted.
 *
 * @param {object} args
 * @param {Array}  args.clients        client_ledger rows (id, phone, status, lmsLeadId, lmsDept,
 *                                     lmsOpsContractEntryNo, lmsOpsLinkedFrom, functions, eventDate)
 * @param {Array}  args.decorContracts lms_contracts.data rows, dept="decor" only
 * @param {boolean} [args.syncSuspect] true when planLmsRelinks tripped "sync-incomplete" this same
 *                                     run — write nothing, since a fresh search against a partial
 *                                     sync can look uniquely matched when it isn't.
 * @param {number} [args.circuitBreaker=OPS_LINK_CIRCUIT_BREAKER]
 * @param {Array<string>} [args.extraClaimedTargets] decor contract entry numbers a SAME-run decor
 *                                     relink/reapply attempted but didn't actually land (withheld by
 *                                     its own circuit breaker, a lost CAS race, or a thrown write
 *                                     error) — caller-supplied (runLmsRelinkPass) so this run's fresh
 *                                     search can't hand a venue client a contract the decor pass is
 *                                     still trying for, which would otherwise let the venue client
 *                                     claim it permanently (planLmsRelinks' own claims loop treats a
 *                                     current Ops link as a real claim forever after) purely because
 *                                     of which pass happened to run first in an unlucky run —
 *                                     regression review, 2026-12-12. A target that only EVENTUALLY
 *                                     fails after this call returns isn't covered — this is a same-
 *                                     run-only guard, not a cross-run lock.
 * @returns {{links: Array<{clientId:string, anchor:string, to:string}>, skipped: Array<{clientId?:string, reason:string}>, tripped?: boolean, tripReason?: string, withheld?: Array}}
 */
export function planVenueOpsLinks({ clients, decorContracts, syncSuspect, circuitBreaker = OPS_LINK_CIRCUIT_BREAKER, extraClaimedTargets }) {
  if (syncSuspect) {
    return { links: [], skipped: [{ reason: "sync-incomplete" }], tripped: true, tripReason: "sync-incomplete" };
  }
  const contracts = (Array.isArray(decorContracts) ? decorContracts : []).filter((c) => c && c.entryNo);
  const clientList = (Array.isArray(clients) ? clients : []).filter((c) => c && c.id);

  // Claims — a decor contract already spoken for (by a decor-linked client's own direct id/contract
  // link, by another venue client's already-current Ops link, or by a same-run decor relink attempt
  // that hasn't actually landed yet) can never be handed to a second venue client by the fresh
  // search below, however that search resolves. Overclaiming only ever costs a skip, never a wrong
  // write. A sentinel owner (never a real client id) for extraClaimedTargets is enough — nothing
  // needs to KEEP that claim, only block a venue client from taking it this run.
  const claimedByOther = new Map();
  (Array.isArray(extraClaimedTargets) ? extraClaimedTargets : []).forEach((to) => {
    if (to) claimedByOther.set(String(to), "__pending_decor_relink__");
  });
  clientList.forEach((c) => {
    if (c.lmsDept === "venue") {
      if (opsLinkCurrent(c)) claimedByOther.set(String(c.lmsOpsContractEntryNo), c.id);
      return;
    }
    if ((c.lmsDept || "decor") !== "decor") return;
    const curId = c.lmsLeadId ? String(c.lmsLeadId) : "";
    if (curId) claimedByOther.set(curId, c.id);
    if (c.lmsContractEntryNo) claimedByOther.set(String(c.lmsContractEntryNo), c.id);
  });

  const links = [];
  const skipped = [];

  clientList.forEach((c) => {
    if (c.status !== "booked") return;
    if (c.lmsDept !== "venue") return; // strict — decor/unset deals are planLmsRelinks' own scope
    const curId = c.lmsLeadId ? String(c.lmsLeadId) : "";
    if (!curId) return;

    if (opsLinkCurrent(c)) {
      // Already resolved for this exact venue id — a no-op even if missing from today's fetch
      // (the transient-sync case `ops-contract-missing` exists to protect, same philosophy as
      // planLmsRelinks' own "verified"). Never re-searched, never blanked automatically.
      const contractExists = contracts.some((ct) => String(ct.entryNo) === String(c.lmsOpsContractEntryNo));
      if (!contractExists) skipped.push({ clientId: c.id, reason: "ops-contract-missing" });
      return;
    }

    // Fresh resolution (no link yet, or a stale one whose anchor no longer matches lmsLeadId) —
    // find exactly one decor contract sharing this client's own phone AND a function date. No
    // entryNo-collision exclusion needed here (unlike planLmsRelinks): venue and decor entry numbers
    // are different sequences, so a string match against this decor-only list is never this same
    // venue id read back.
    const myPhones = myPhonesOf(c);
    if (!myPhones.size) { skipped.push({ clientId: c.id, reason: "no-phone" }); return; }
    const myDates = clientDates(c);
    if (!myDates.size) { skipped.push({ clientId: c.id, reason: "no-date" }); return; }

    const candidates = contracts.filter((ct) => hasOverlap(contractPhones(ct), myPhones) && hasOverlap(contractDates(ct), myDates));
    if (candidates.length !== 1) {
      skipped.push({ clientId: c.id, reason: candidates.length === 0 ? "no-match" : "ambiguous" });
      return;
    }
    const to = String(candidates[0].entryNo);
    const claimedBy = claimedByOther.get(to);
    if (claimedBy && claimedBy !== c.id) { skipped.push({ clientId: c.id, reason: "contract-claimed" }); return; }
    links.push({ clientId: c.id, anchor: curId, to });
  });

  // Two (or more) venue clients independently resolving to the SAME decor contract this run is
  // exactly as ambiguous as planLmsRelinks' own duplicate-target case — neither is written.
  const byTarget = new Map();
  links.forEach((l) => { (byTarget.get(l.to) || byTarget.set(l.to, []).get(l.to)).push(l); });
  const dupTargets = new Set([...byTarget.entries()].filter(([, list]) => list.length > 1).map(([to]) => to));
  const finalLinks = links.filter((l) => !dupTargets.has(l.to));
  links.forEach((l) => { if (dupTargets.has(l.to)) skipped.push({ clientId: l.clientId, reason: "duplicate-target:" + l.to }); });

  if (finalLinks.length > circuitBreaker) {
    return { links: [], skipped: [{ reason: "circuit-breaker" }], tripped: true, tripReason: "circuit-breaker", withheld: finalLinks };
  }
  return { links: finalLinks, skipped };
}

/**
 * event_orders side of planVenueOpsLinks above: every live order of a client with a CURRENT Ops
 * link that doesn't yet carry it (or carries a stale one) — same re-derive-every-call shape as
 * planEventOrderLmsSync, for the same reason (C6: a previously-failed patch must resurface on its
 * own, with no separate failure-tracking). Never writes onto an order whose own lmsLeadId disagrees
 * with the anchor this link was resolved for — that order simply hasn't been re-pushed yet, and
 * opsContractNoFor's own anchor check would reject a mismatched value anyway.
 *
 * @param {object} args
 * @param {Array}  args.clients     client_ledger rows
 * @param {Array}  args.eventOrders event_orders rows ({id, clientId, clientName, lmsLeadId,
 *                                  lmsOpsContractEntryNo, lmsOpsLinkedFrom, status})
 * @returns {{patches: Array<{eoId:string, clientId:string, expect:string, to:string, anchor:string}>, skipped: Array<{eoId:string, reason:string}>}}
 */
export function planEventOrderOpsLink({ clients, eventOrders }) {
  const patches = [];
  const skipped = [];
  (Array.isArray(clients) ? clients : []).forEach((c) => {
    if (!c || c.status !== "booked" || !opsLinkCurrent(c)) return;
    const anchor = String(c.lmsLeadId);
    const to = String(c.lmsOpsContractEntryNo);
    const ids = ownEventOrderIds(eventOrders, c.id, c.name);
    ids.forEach((eoId) => {
      const eo = (Array.isArray(eventOrders) ? eventOrders : []).find((e) => e.id === eoId);
      if (!eo) return;
      const eoLeadId = eo.lmsLeadId == null ? "" : String(eo.lmsLeadId);
      if (eoLeadId !== anchor) { skipped.push({ eoId, reason: "eo-lmsLeadId-mismatch:" + (eo.lmsLeadId ?? "null") }); return; }
      if (String(eo.lmsOpsContractEntryNo || "") === to && String(eo.lmsOpsLinkedFrom || "") === anchor) return; // already correct
      patches.push({ eoId, clientId: c.id, expect: anchor, to, anchor });
    });
  });
  return { patches, skipped };
}

/**
 * The event_orders side of an already-decided relink. client_ledger is the source of truth (set by
 * planLmsRelinks above); this just finds every live event_orders row for an already-relinked client
 * that doesn't yet carry its corrected lmsLeadId, so the write side can retry it on every run
 * instead of trying once inline and, on failure, never seeing the drift again (client_ledger's own
 * "already pointing at a verified contract id" no-op would otherwise hide it forever — C6).
 * Derived fresh from current state every call, so a previously-failed patch simply reappears here
 * next run with no separate failure-tracking needed.
 *
 * @param {object} args
 * @param {Array}  args.clients     client_ledger rows
 * @param {Array}  args.eventOrders event_orders rows
 * @returns {{patches: Array<{eoId:string,clientId:string,expect:(string|null),to:string,from:string}>, skipped: Array<{eoId:string,reason:string}>}}
 */
export function planEventOrderLmsSync({ clients, eventOrders }) {
  const patches = [];
  const skipped = [];
  (Array.isArray(clients) ? clients : []).forEach((c) => {
    if (!c || c.status !== "booked") return;
    if ((c.lmsDept || "decor") !== "decor") return;
    if (!c.lmsContractEntryNo) return;
    const to = String(c.lmsContractEntryNo);
    if (String(c.lmsLeadId || "") !== to) return; // not (yet) auto-relinked to its current target
    const from = String(c.lmsLeadEntryNo || "");
    const ids = ownEventOrderIds(eventOrders, c.id, c.name);
    ids.forEach((eoId) => {
      const eo = (Array.isArray(eventOrders) ? eventOrders : []).find((e) => e.id === eoId);
      if (!eo) return;
      const cur = eo.lmsLeadId;
      const curStr = cur == null ? "" : String(cur);
      if (curStr === to) return; // already correct
      if (cur == null || cur === "" || curStr === from) {
        patches.push({ eoId, clientId: c.id, expect: cur == null ? null : String(cur), to, from });
      } else {
        skipped.push({ eoId, reason: "eo-unknown-id:" + curStr });
      }
    });
  });
  return { patches, skipped };
}
