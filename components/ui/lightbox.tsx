"use client";

import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, FileText, X } from "lucide-react";
import { cx } from "@/components/ui/primitives";

export interface LightboxItem {
  id: string;
  label: string;
  /** Small heading above the label, e.g. "Identity" or "Work photos". */
  group?: string;
  href: string;
  isPdf?: boolean;
}

/**
 * Full-screen viewer to go through photos and documents one by one (← / → keys, the arrow
 * buttons or the thumbnails at the bottom; Esc closes). PDFs cannot be embedded (the site forbids
 * framing), so they get a clear "Open PDF" button instead.
 */
export function Lightbox({ items, index, onIndex, onClose }: { items: LightboxItem[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const count = items.length;
  const current = items[index];

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") onIndex((index + 1) % count);
      else if (e.key === "ArrowLeft") onIndex((index - 1 + count) % count);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [index, count, onIndex, onClose]);

  if (!current) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label={`${current.label}, ${index + 1} of ${count}`} className="fixed inset-0 z-[60] flex flex-col bg-black/90 text-white">
      <div className="flex items-center gap-3 px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs uppercase tracking-wide text-white/60">
            {current.group ? `${current.group} · ` : ""}
            {index + 1} of {count}
          </p>
          <p className="truncate font-semibold">{current.label}</p>
        </div>
        <a href={current.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm text-white/85 hover:bg-white/10">
          <ExternalLink className="h-4 w-4" aria-hidden="true" /> <span className="hidden sm:inline">Open in new tab</span>
        </a>
        <button ref={closeRef} type="button" onClick={onClose} aria-label="Close viewer" className="rounded-lg p-2 hover:bg-white/10">
          <X className="h-6 w-6" aria-hidden="true" />
        </button>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center px-14 pb-4" onClick={(e) => e.target === e.currentTarget && onClose()}>
        {current.isPdf ? (
          <div className="flex flex-col items-center gap-4 rounded-2xl bg-white/10 p-10 text-center">
            <FileText className="h-16 w-16 text-white/80" aria-hidden="true" />
            <p>This document is a PDF.</p>
            <a href={current.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-gold px-5 py-2.5 font-semibold text-on-gold">
              <ExternalLink className="h-4 w-4" aria-hidden="true" /> Open PDF
            </a>
          </div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- authorized file route
          <img key={current.id} src={current.href} alt={current.label} className="max-h-full max-w-full animate-fade-up rounded-lg object-contain shadow-2xl" />
        )}
        {count > 1 && (
          <>
            <button type="button" onClick={() => onIndex((index - 1 + count) % count)} aria-label="Previous" className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-3 hover:bg-white/20">
              <ChevronLeft className="h-6 w-6" aria-hidden="true" />
            </button>
            <button type="button" onClick={() => onIndex((index + 1) % count)} aria-label="Next" className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-3 hover:bg-white/20">
              <ChevronRight className="h-6 w-6" aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      {count > 1 && (
        <div className="flex justify-center gap-2 overflow-x-auto px-4 pb-4">
          {items.map((it, i) => (
            <button
              key={it.id}
              type="button"
              onClick={() => onIndex(i)}
              aria-label={`Show ${it.label}`}
              aria-current={i === index}
              className={cx("h-12 w-12 shrink-0 overflow-hidden rounded-md border-2 bg-white/10", i === index ? "border-gold" : "border-transparent opacity-60 hover:opacity-100")}
            >
              {it.isPdf ? (
                <FileText className="mx-auto h-5 w-5" aria-hidden="true" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- authorized file route
                <img src={it.href} alt="" className="h-full w-full object-cover" />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
