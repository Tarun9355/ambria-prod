import { useState } from "react";

// The receipt / bill files of one Ambria Ops expense (lib/ims/receipts): a photo as a small thumbnail that opens full size, a
// voice note as a player, a PDF as a link. The links expire after 24 hours - a photo that no longer loads says to reload.
function ReceiptPhoto({ url }) {
  const [broken, setBroken] = useState(false);
  if (broken) {
    return <span className="inline-flex items-center h-10 px-2 rounded-md bg-gray-100 text-[11px] text-gray-500" title="The receipt link has expired">📷 Reload the page to see this receipt</span>;
  }
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" title="Open the receipt photo"
      className="block rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
      <img src={url} alt="Receipt photo" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)}
        className="w-10 h-10 object-cover rounded-md ring-1 ring-black/10 bg-gray-100 hover:ring-indigo-300 transition-shadow" />
    </a>
  );
}

export default function ReceiptFiles({ files, className = "" }) {
  if (!Array.isArray(files) || !files.length) return null;
  return (
    <span className={"flex flex-wrap items-center gap-1.5 " + className}>
      {files.map((f) => (f.kind === "image" ? <ReceiptPhoto key={f.url} url={f.url} />
        : f.kind === "voice" ? <audio key={f.url} src={f.url} controls preload="none" aria-label="Voice note for this expense" className="h-8 w-48 max-w-full" />
          : (
            <a key={f.url} href={f.url} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center h-7 px-2 rounded-md bg-white ring-1 ring-gray-200 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
              {f.kind === "pdf" ? "📄 View PDF" : "📎 Open file"}
            </a>
          )))}
    </span>
  );
}
