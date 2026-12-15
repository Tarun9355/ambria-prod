// Supabase Edge Function — Ambria Ops expenses proxy.
//
// Fetches real on-site/field expenses logged in the separate "Ambria Ops" app
// (different Supabase project), for one booked deal, so IMS Dept Ops' Actuals panel can show
// them instead of a salesperson/dept head re-typing what the team already logged there.
//
// The two apps share a join key for free: both independently store the same raw LMS entry
// number — Ambria IMS as client_ledger.lmsLeadId, Ambria Ops as events.contract_no — so no new
// column or form field was needed on either side.
//
// contract_no is NOT globally unique on Ops' side either: each LMS department (Venue/Catering/
// Decor/Entertainment) numbers its own contracts independently, so the SAME bare number can mean
// two unrelated real-world deals depending which sequence it came from. Ops' own endpoint needs
// `lms_department` to disambiguate the events lookup, and we now pass through whatever the caller
// gives us (one of Ops' own 4 names), defaulting to "Decor" only when the caller doesn't know —
// this used to be hardcoded to "Decor" always, which silently queried a VENUE-dept lmsLeadId as if
// it were a decor contract number of the same digits, matching an unrelated guest's decor contract
// when one happened to collide, and never finding the real venue-event expenses it was meant to
// surface (regression review, 2026-12-15 — see lib/studio/lmsRelink.js's opsContractNosFor).
//
// Deploy:
//   supabase functions deploy ops-expenses
//   supabase secrets set OPS_EXPENSES_URL=<ambria-ops-project>/functions/v1/ambria-ims-expenses
//   supabase secrets set OPS_EXPENSES_KEY=<shared secret Ops hands over>

import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  const baseUrl = Deno.env.get("OPS_EXPENSES_URL");
  const key = Deno.env.get("OPS_EXPENSES_KEY");
  if (!baseUrl || !key) return json({ error: "OPS_EXPENSES_URL / OPS_EXPENSES_KEY not configured" }, 500);

  const reqUrl = new URL(req.url);
  const contractNo = reqUrl.searchParams.get("contract_no");
  const lmsDepartmentRaw = reqUrl.searchParams.get("lms_department"); // which LMS numbering sequence this contract_no came from
  // Ops' own vocabulary is Venue/Catering/Decor/Entertainment, but Ambria IMS only ever links a deal
  // via a venue or a decor contract (see lib/studio/lmsRelink.js) — whitelisted rather than passed
  // through raw: the anon key this function's caller runs under is public in the SPA bundle, so an
  // unexpected value here would otherwise let anyone holding it probe Catering/Entertainment events
  // too, not just the two this join actually needs (regression review, 2026-12-15).
  const lmsDepartment = lmsDepartmentRaw === "Venue" || lmsDepartmentRaw === "Decor" ? lmsDepartmentRaw : "Decor";
  const department = reqUrl.searchParams.get("department"); // one of Ambria's 7 dept names, optional
  if (!contractNo) return json({ error: "contract_no is required" }, 400);

  const upstream = new URL(baseUrl);
  upstream.searchParams.set("contract_no", contractNo);
  upstream.searchParams.set("lms_department", lmsDepartment);
  if (department) upstream.searchParams.set("department", department);

  try {
    const r = await fetch(upstream.toString(), { headers: { Authorization: `Bearer ${key}` } });
    if (!r.ok) return json({ error: "Ops expenses API " + r.status }, 502);
    const data = await r.json();
    return json(data, 200);
  } catch (e) {
    return json({ error: "Ops expenses API unreachable: " + String(e?.message || e) }, 502);
  }
});

function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...CORS, "content-type": "application/json", "Cache-Control": "no-store" },
  });
}
