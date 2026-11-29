// Auto-translates a quiz-authoring string (a question, an option, an accepted answer) into
// natural spoken Hindi (Devanagari script). Punch-in briefings are read by crew who may be far
// more comfortable in Hindi than English, so QuizSetupPanel calls this as an admin types; the
// punch-time quiz then shows both.
//
// Gemini first (supabase/functions/gemini — key held as a Supabase secret, never in the bundle),
// Claude as the fallback (lib/ai.js → supabase/functions/anthropic) so translation keeps working
// if the Gemini secret isn't set yet or Gemini has a bad moment.
import { callClaudeStreaming } from "../ai";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

// Remember the exact Gemini model this project's API key resolved to on first success — the
// edge-function tries 8 fallback names in order, which is ~3-5s on a cold call. Passing the
// known-good model back means the server short-circuits to it on request 2 and after.
const MODEL_STORAGE_KEY = "ambria.geminiModel";
function getCachedModel() {
  try { return sessionStorage.getItem(MODEL_STORAGE_KEY) || null; } catch { return null; }
}
function setCachedModel(model) {
  try { if (model) sessionStorage.setItem(MODEL_STORAGE_KEY, model); } catch { /* private mode */ }
}

async function viaGemini(text, system) {
  const model = getCachedModel();
  const resp = await fetch(`${SUPABASE_URL}/functions/v1/gemini`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${ANON_KEY}`, apikey: ANON_KEY },
    body: JSON.stringify({ text, system, maxTokens: 300, ...(model ? { model } : {}) }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || data.error) throw new Error(data.error || `HTTP ${resp.status}`);
  if (data.model) setCachedModel(data.model);
  return (data.text || "").trim();
}

/**
 * @param {string} text the admin's own typed source text
 * @param {"hinglish"|"english"} mode what script/language `text` is in — Hinglish (Hindi words
 *   spelled in Roman letters, e.g. "sabse pehle mask pehno") needs transliteration AND translation
 *   together, plain English just needs translation.
 * @returns {Promise<string|null>} the Hindi translation, or null if both providers fail — the
 *   caller leaves the Hindi field exactly as it was rather than blocking or clearing it over a
 *   translation hiccup. Empty input translates to "" with no call.
 */
// Translations already done this session, so retyping, backspacing to an earlier text or reopening a
// question shows its Hindi instantly instead of another round-trip.
const cache = new Map();
const CACHE_MAX = 500;

export async function translateToHindi(text, mode = "hinglish") {
  const trimmed = String(text || "").trim();
  if (!trimmed) return "";
  const key = mode + "|" + trimmed;
  if (cache.has(key)) return cache.get(key);
  const out = await translateUncached(trimmed, mode);
  if (out) {
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
    cache.set(key, out);
  }
  return out;
}

async function translateUncached(trimmed, mode) {
  const system = mode === "hinglish"
    ? "You translate Hinglish (Hindi words spelled out in Roman/English letters, sometimes mixed with English words) into natural, simple spoken Hindi written in Devanagari script. Reply with ONLY the Hindi translation — no quotes, no romanization, no explanation."
    : "You translate English into natural, simple spoken Hindi written in Devanagari script, suitable for instructions read aloud to event-crew staff. Reply with ONLY the Hindi translation — no quotes, no explanation.";
  // Gemini is PRIMARY now. The ANTHROPIC_API_KEY on this project is out of credits (2026-11-29),
  // so every Claude request fast-fails with "credit balance is too low" — calling Claude first
  // only adds ~500ms per translation for nothing. Gemini succeeds on this project's key and the
  // model id is cached in sessionStorage so request 2 and after short-circuit the edge function's
  // own model-discovery loop. Claude stays as a last-resort fallback for a Gemini outage, in case
  // credits are topped up later.
  try {
    const out = await viaGemini(trimmed, system);
    if (out) return out;
    console.warn("[translateToHindi] Gemini returned empty, falling back to Claude");
  } catch (e) {
    console.warn("[translateToHindi] Gemini failed, falling back to Claude:", e?.message || e);
  }
  try {
    const out = await callClaudeStreaming({ contentBlocks: [{ type: "text", text: trimmed }], system, maxTokens: 300, model: "claude-3-5-haiku-20241022" });
    const trimmedOut = (out || "").trim();
    return trimmedOut || null;
  } catch (e) {
    console.warn("[translateToHindi] Claude fallback also failed:", e?.message || e);
    return null;
  }
}
