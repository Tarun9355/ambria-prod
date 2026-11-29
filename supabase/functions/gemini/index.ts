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

  // The previous default "gemini-3.8-flash" was a typo — no such Google model exists, so every call
  // was returning 404 from the Gemini API and the client fell silently through to Claude (owner
  // report 2026-11-29: "nahi hora translate"). Use gemini-2.0-flash as the first attempt and fall
  // back to gemini-1.5-flash on an unknown-model error, so a model deprecation or a new API key
  // without 2.0 access still keeps translations working.
  const { text, system, maxTokens = 300 } = body || {};
  const requestedModel: string | undefined = body?.model;
  if (typeof text !== "string" || !text.trim()) return json({ error: "text required" }, 400);

  const tryModels: string[] = requestedModel ? [requestedModel] : ["gemini-2.0-flash", "gemini-1.5-flash"];

  const payload = (model: string): Record<string, unknown> => {
    const p: Record<string, unknown> = {
      contents: [{ role: "user", parts: [{ text }] }],
      generationConfig: { maxOutputTokens: Math.max(Number(maxTokens) || 300, 1024), temperature: 0.2 },
    };
    if (system) p.systemInstruction = { parts: [{ text: system }] };
    // 2.x+ Gemini models spend tokens thinking; keep that low so a translation line doesn't get
    // cut off at the token cap. 1.5 ignores the field so it is safe to always send.
    (p.generationConfig as Record<string, unknown>).thinkingConfig = { thinkingLevel: "low" };
    return p;
  };

  let lastErr: { status: number; message: string } | null = null;
  for (const model of tryModels) {
    try {
      const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "x-goog-api-key": apiKey, "content-type": "application/json" },
        body: JSON.stringify(payload(model)),
      });
      const data = await resp.json();
      if (!resp.ok) {
        const msg = data?.error?.message || `HTTP ${resp.status}`;
        lastErr = { status: resp.status, message: `${model}: ${msg}` };
        // 404 / 400 "model not found / not supported" → try the next fallback model. Any other
        // status (401 auth, 429 rate, 500 server) is terminal — don't burn through fallbacks.
        if (resp.status === 404 || /model/i.test(String(msg))) continue;
        return json({ error: msg }, resp.status);
      }
      const out = (data?.candidates?.[0]?.content?.parts || []).filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text || "").join("").trim();
      return json({ text: out, model });
    } catch (e) {
      lastErr = { status: 502, message: `${model}: ${(e as Error)?.message || String(e)}` };
    }
  }
  return json({ error: lastErr?.message || "All Gemini models failed" }, lastErr?.status || 502);
});

function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...CORS, "content-type": "application/json" },
  });
}
