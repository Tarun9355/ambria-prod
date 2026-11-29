// Supabase Edge Function — Google Gemini proxy.
//
// Same reason as the `anthropic` function next to it: the browser must never hold the API key,
// so it lives as a Supabase secret and this function forwards the request.
//
// Deploy:
//   supabase functions deploy gemini
//   supabase secrets set GEMINI_API_KEY=...
//
// Client contract: POST { text, system?, model?, maxTokens? } → { text }.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// Successful model persists across warm invocations of the same edge-function instance so we
// don't pay the fallback / discovery cost every request.
let cachedModel: string | null = null;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return json({ error: "GEMINI_API_KEY not configured" }, 500);

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  // Hardcoding a model name was fragile — Google's catalogue drifts, and the same API key can see
  // different models depending on when it was issued (owner report 2026-11-29: both
  // gemini-2.0-flash and gemini-1.5-flash came back 404 for a fresh key). Instead, start with a
  // wide list of commonly-supported names, then — if those all 404 — ask ModelService.ListModels
  // for what this key actually sees and pick the first flash variant that supports generateContent.
  // Result is cached in module scope so a successful model lookup carries across requests.
  const { text, system, maxTokens = 300 } = body || {};
  const requestedModel: string | undefined = body?.model;
  if (typeof text !== "string" || !text.trim()) return json({ error: "text required" }, 400);

  // Gemini 2.5 Flash "thinks" before answering by default - several seconds of hidden reasoning for
  // a one-line translation (owner report 2026-11-29: "bahut time lera hai translate krne mai").
  // thinkingBudget 0 switches that off on the 2.5 flash family; older models don't know the field.
  const payload = (model: string): Record<string, unknown> => {
    const generationConfig: Record<string, unknown> = { maxOutputTokens: Math.max(Number(maxTokens) || 300, 1024), temperature: 0.2 };
    if (/2\.5-flash/i.test(model)) generationConfig.thinkingConfig = { thinkingBudget: 0 };
    const p: Record<string, unknown> = {
      contents: [{ role: "user", parts: [{ text }] }],
      generationConfig,
    };
    if (system) p.systemInstruction = { parts: [{ text: system }] };
    return p;
  };

  const callGenerate = async (model: string) => {
    const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": apiKey, "content-type": "application/json" },
      body: JSON.stringify(payload(model)),
    });
    const data = await resp.json();
    return { resp, data };
  };

  const tryModels: string[] = requestedModel
    ? [requestedModel]
    : (cachedModel ? [cachedModel] : []).concat([
        "gemini-2.5-flash",
        "gemini-2.0-flash",
        "gemini-2.0-flash-001",
        "gemini-2.0-flash-exp",
        "gemini-1.5-flash-latest",
        "gemini-1.5-flash-002",
        "gemini-1.5-flash-001",
        "gemini-1.5-flash",
      ]);

  let lastErr: { status: number; message: string } | null = null;
  for (const model of tryModels) {
    try {
      const { resp, data } = await callGenerate(model);
      if (!resp.ok) {
        const msg = data?.error?.message || `HTTP ${resp.status}`;
        lastErr = { status: resp.status, message: `${model}: ${msg}` };
        if (resp.status === 404 || /not found|not supported|model/i.test(String(msg))) continue;
        return json({ error: msg }, resp.status);
      }
      const out = (data?.candidates?.[0]?.content?.parts || []).filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text || "").join("").trim();
      cachedModel = model;
      return json({ text: out, model });
    } catch (e) {
      lastErr = { status: 502, message: `${model}: ${(e as Error)?.message || String(e)}` };
    }
  }

  // Everything on the hardcoded list is unknown for this key — ask the API what IT thinks is
  // available and try the first flash-family model that supports generateContent.
  try {
    const listResp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=100`, {
      method: "GET",
      headers: { "x-goog-api-key": apiKey },
    });
    const listData = await listResp.json();
    if (listResp.ok && Array.isArray(listData?.models)) {
      type GModel = { name?: string; supportedGenerationMethods?: string[] };
      const discovered: string[] = (listData.models as GModel[])
        .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods!.includes("generateContent"))
        .map((m) => (m.name || "").replace(/^models\//, ""))
        .filter((n) => /flash/i.test(n))
        .sort((a, b) => {
          const score = (s: string) => (/2\.5/.test(s) ? 5 : /2\.0/.test(s) ? 4 : /1\.5/.test(s) ? 3 : /flash-latest/.test(s) ? 2 : 1);
          return score(b) - score(a);
        });
      for (const model of discovered) {
        try {
          const { resp, data } = await callGenerate(model);
          if (!resp.ok) { lastErr = { status: resp.status, message: `${model}: ${data?.error?.message || `HTTP ${resp.status}`}` }; continue; }
          const out = (data?.candidates?.[0]?.content?.parts || []).filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text || "").join("").trim();
          cachedModel = model;
          return json({ text: out, model, via: "discovery" });
        } catch (e) { lastErr = { status: 502, message: `${model}: ${(e as Error)?.message || String(e)}` }; }
      }
      // Discovery ran but nothing usable — return the model list so the admin can see what the
      // API actually offers this key.
      if (!discovered.length) return json({ error: "No flash model available for this key. Available: " + (listData.models as GModel[]).map((m) => m.name).join(", ") }, 500);
    }
  } catch (e) {
    lastErr = lastErr || { status: 502, message: "Discovery failed: " + ((e as Error)?.message || String(e)) };
  }

  return json({ error: lastErr?.message || "All Gemini models failed" }, lastErr?.status || 502);
});

function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...CORS, "content-type": "application/json" },
  });
}
