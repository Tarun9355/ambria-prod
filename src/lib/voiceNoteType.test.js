import { describe, it, expect, vi, afterEach } from "vitest";
import { uploadAudioToStorage } from "./storage.js";

// Owner report 2026-12-06: every voice note said "Upload failed" - Chrome records "audio/webm;codecs=opus" and the upload
// Edge Function accepts only the bare "audio/webm". The upload now sends the bare type.
afterEach(() => vi.unstubAllGlobals());
describe("voice note upload type", () => {
  it("a codec suffix is dropped before the upload", async () => {
    let sent = null;
    vi.stubGlobal("fetch", vi.fn(async (_u, opts) => { sent = opts.body.get("file"); return { ok: true, status: 200, json: async () => ({ url: "https://x/v.webm" }) }; }));
    const url = await uploadAudioToStorage(new Blob(["abc"], { type: "audio/webm;codecs=opus" }));
    expect(url).toBe("https://x/v.webm");
    expect(sent.type).toBe("audio/webm");
  });
});
