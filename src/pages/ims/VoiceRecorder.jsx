import { useEffect, useRef, useState } from "react";
import { uploadAudioToStorage } from "../../lib/storage";

// Small in-browser voice-note recorder → uploads to Cloudinary, hands the URL back via onSave.
// Used on-site so the ops manager can attach a spoken note to a transferred/repair item; the receiving
// site hears it before the item arrives (e.g. "front leg is loose — fix before use").
export default function VoiceRecorder({ value, onSave, compact = false, label = "voice note" }) {
  const [rec, setRec] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [errMsg, setErrMsg] = useState(""); // the upload's own reason, on hover
  const mrRef = useRef(null), chunksRef = useRef([]), streamRef = useRef(null);
  const start = async () => {
    setErr("");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") { setErr("no mic"); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = e => { if (e.data && e.data.size) chunksRef.current.push(e.data); };
      mr.onstop = async () => {
        (streamRef.current?.getTracks() || []).forEach(t => t.stop());
        const blob = new Blob(chunksRef.current, { type: String(mr.mimeType || "audio/webm").split(";")[0] || "audio/webm" }); // bare type: the upload accepts no ";codecs=..."
        setBusy(true);
        try { const url = await uploadAudioToStorage(blob); onSave(url); } catch (e) { console.error("[voice-note] upload:", e); setErr("upload failed"); setErrMsg(String(e?.message || "")); }
        setBusy(false);
      };
      mr.start(); mrRef.current = mr; setRec(true);
    } catch { setErr("mic blocked"); }
  };
  const stop = () => { try { mrRef.current?.stop(); } catch {} setRec(false); };
  // Elapsed time while recording, so the button says how long you have been talking rather than
  // just pulsing.
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    if (!rec) return undefined;
    setSecs(0);
    const t = setInterval(() => setSecs(s => s + 1), 1000);
    return () => clearInterval(t);
  }, [rec]);
  const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;

  // ── A LABELLED BUTTON, DRAWN ICONS ──
  // Was a 🎤 emoji in a blue-outlined pill with no text in compact mode: the emoji renders
  // differently on every platform and, unlabelled, nothing said what it did. Now one 28px button
  // with a stroked icon and a word, in the same neutral style as the other secondary buttons, with
  // a distinct look per state — idle, recording (red, with a timer), saving, saved.
  const base = "h-7 inline-flex items-center gap-1.5 px-2.5 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors";
  const Mic = (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect x="5.5" y="1.75" width="5" height="8" rx="2.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M3 7.5a5 5 0 0 0 10 0M8 12.5v1.75" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
  if (busy) return (
    <span className={base + " text-gray-500 bg-gray-50"}>
      <span aria-hidden="true" className="w-3 h-3 rounded-full border-2 border-gray-300 border-t-blue-600 animate-spin" />
      Saving…
    </span>
  );
  return (
    <span className="inline-flex items-center gap-1.5">
      {value && !rec && !compact && <audio src={value} controls className="h-7 max-w-[130px]" />}
      {rec ? (
        <button type="button" onClick={stop} className={base + " bg-red-50 text-red-700 ring-1 ring-red-200 hover:bg-red-100"} aria-label={`Stop recording ${label}`}>
          <span aria-hidden="true" className="w-2 h-2 rounded-full bg-red-600 animate-pulse" />
          <span className="tabular-nums">{clock}</span>
          <span className="text-red-400">·</span> Stop
        </button>
      ) : value ? (
        <button type="button" onClick={start} className={base + " bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100"} title={`Re-record ${label}`}>
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3 8.5l3.25 3.25L13 5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Note added
        </button>
      ) : (
        <button type="button" onClick={start} className={base + " bg-white text-gray-600 ring-1 ring-gray-200 hover:bg-gray-50 hover:text-gray-900"} title={`Record ${label}`}>
          {Mic}
          Voice note
        </button>
      )}
      {/* Said in words, with the fix on hover: "mic blocked" alone left people guessing. */}
      {err && (
        <span className="text-[10px] font-medium text-red-600"
          title={err === "mic blocked" ? "Allow microphone access for this site in the browser settings. Phones only allow it on https:// pages." : err === "upload failed" ? (errMsg || undefined) : undefined}>
          {err === "mic blocked" ? "Mic not allowed" : err === "no mic" ? "No mic on this device" : "Upload failed"}
        </span>
      )}
    </span>
  );
}
