import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

// The receipt / bill files of one Ambria Ops expense (lib/ims/receipts): a photo as a thumbnail that opens full size (hover shows a
// big preview beside it), a voice note as a player, a PDF as a link. Ops' links expire after 24 hours - a photo that no longer
// loads says to reload.
const PREVIEW_W = 300;

// one photo: a thumbnail, a large preview while hovered or focused, the full photo in a new tab on click
export function ReceiptPhoto({ url, size = "md" }) {
  const [broken, setBroken] = useState(false);
  const [at, setAt] = useState(null); // the thumbnail's place on screen while hovered
  const box = size === "sm" ? "w-8 h-8" : "w-10 h-10";
  if (broken) {
    return (
      <span className={`${box} inline-flex items-center justify-center rounded-md bg-gray-100 text-[13px] text-gray-400`} title="The receipt link has expired - reload the page to see it">⟳</span>
    );
  }
  const show = (e) => setAt(e.currentTarget.getBoundingClientRect());
  const hide = () => setAt(null);
  let pos = null;
  if (at && typeof window !== "undefined") {
    const right = at.right + 10 + PREVIEW_W < window.innerWidth;
    const left = right ? at.right + 10 : Math.max(8, at.left - 10 - PREVIEW_W);
    const top = Math.min(Math.max(8, at.top - 120), Math.max(8, window.innerHeight - 380));
    pos = { left, top, width: PREVIEW_W };
  }
  return (
    <>
      <a href={url} target="_blank" rel="noopener noreferrer" title="Open the receipt photo"
        onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}
        className="block shrink-0 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
        <img src={url} alt="Receipt photo" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)}
          className={`${box} object-cover rounded-md ring-1 ring-black/10 bg-gray-100 transition duration-150 hover:ring-2 hover:ring-indigo-400 hover:scale-105 motion-reduce:transition-none motion-reduce:hover:scale-100`} />
      </a>
      {pos && createPortal(
        <div role="presentation" className="fixed z-[1000] pointer-events-none rounded-xl bg-white p-1.5 shadow-2xl ring-1 ring-black/10" style={pos}>
          <img src={url} alt="" referrerPolicy="no-referrer" className="block w-full max-h-[360px] object-contain rounded-lg bg-gray-50" />
        </div>,
        document.body,
      )}
    </>
  );
}

// a voice note (Ops lets a voice note stand in for a bill): one compact play / pause button instead of a full audio player
export function VoiceNote({ url, size = "md" }) {
  const ref = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => () => { if (ref.current) ref.current.pause(); }, []);
  const toggle = () => {
    if (!ref.current) {
      ref.current = new window.Audio(url);
      ref.current.onended = () => setPlaying(false);
      ref.current.onpause = () => setPlaying(false);
      ref.current.onplay = () => setPlaying(true);
      ref.current.onerror = () => { setFailed(true); setPlaying(false); };
    }
    if (ref.current.paused) ref.current.play().catch(() => { setFailed(true); setPlaying(false); });
    else ref.current.pause();
  };
  const box = size === "sm" ? "h-8 px-2 text-[11px]" : "w-10 h-10 justify-center text-[15px]";
  return (
    <button type="button" onClick={toggle} aria-label={playing ? "Pause the voice note" : "Play the voice note"} aria-pressed={playing}
      title={failed ? "The voice note link has expired - reload the page" : playing ? "Pause" : "Play the voice note"}
      className={`${box} shrink-0 inline-flex items-center gap-1 rounded-md ring-1 font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ` +
        (failed ? "bg-gray-100 ring-gray-200 text-gray-400" : playing ? "bg-indigo-600 ring-indigo-600 text-white" : "bg-indigo-50 ring-indigo-200 text-indigo-700 hover:bg-indigo-100")}>
      <span aria-hidden="true">{failed ? "⟳" : playing ? "❚❚" : "🎙"}</span>{size === "sm" && <span>{playing ? "Pause" : "Voice note"}</span>}
    </button>
  );
}

const FileLink = ({ f, tile }) => (
  <a href={f.url} target="_blank" rel="noopener noreferrer" title={f.kind === "pdf" ? "Open the PDF bill" : "Open the file"}
    className={(tile ? "w-10 h-10 justify-center text-[15px] " : "h-7 px-2 text-[11px] ") + "shrink-0 inline-flex items-center gap-1 rounded-md bg-white ring-1 ring-gray-200 font-semibold text-indigo-700 hover:bg-indigo-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"}>
    <span aria-hidden="true">{f.kind === "pdf" ? "📄" : "📎"}</span>{!tile && <span>{f.kind === "pdf" ? "View PDF" : "Open file"}</span>}
  </a>
);

// which file stands in the left column of a bill row: the first photo, else a voice note, else a PDF / file
const thumbIndex = (list) => {
  const by = (k) => list.findIndex((f) => f.kind === k);
  return [by("image"), by("voice"), list.length ? 0 : -1].find((i) => i >= 0) ?? -1;
};

// the left column of a bill row: its photo (or voice note / PDF when that is all Ops has), or a faint "No bill" box when Ops has
// no file at all for it
export function ReceiptThumb({ files, bill = true }) {
  const list = Array.isArray(files) ? files : [];
  const f = list[thumbIndex(list)];
  if (f) return f.kind === "image" ? <ReceiptPhoto url={f.url} /> : f.kind === "voice" ? <VoiceNote url={f.url} /> : <FileLink f={f} tile />;
  if (!bill) return <span className="w-10 h-10" aria-hidden="true" />;
  return (
    <span className="w-10 h-10 inline-flex items-center justify-center rounded-md border border-dashed border-gray-300 text-[9px] leading-tight text-center text-gray-400" title="No bill photo in Ambria Ops for this expense">No bill</span>
  );
}

// the files a row shows besides its thumbnail (more photos, voice notes, PDFs)
export const filesBesideThumb = (files) => {
  const list = Array.isArray(files) ? files : [];
  const t = thumbIndex(list);
  return t < 0 ? list : list.filter((_, i) => i !== t);
};

export default function ReceiptFiles({ files, className = "", size = "md" }) {
  if (!Array.isArray(files) || !files.length) return null;
  return (
    <span className={"flex flex-wrap items-center gap-1.5 " + className}>
      {files.map((f) => (f.kind === "image" ? <ReceiptPhoto key={f.url} url={f.url} size={size} />
        : f.kind === "voice" ? <VoiceNote key={f.url} url={f.url} size="sm" />
          : <FileLink key={f.url} f={f} />))}
    </span>
  );
}
