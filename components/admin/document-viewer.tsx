"use client";

import { useState } from "react";
import { FileText, Images } from "lucide-react";
import { Lightbox, type LightboxItem } from "@/components/ui/lightbox";

export type ViewerItem = LightboxItem & { group: string; isPdf: boolean };

/** Thumbnails of a member's documents and photos, plus a full-screen viewer to go through them one by one. */
export function DocumentViewer({ items, title = "Documents & photos" }: { items: ViewerItem[]; title?: string }) {
  const [open, setOpen] = useState<number | null>(null);
  if (items.length === 0) return null;
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-muted">
          {title} ({items.length})
        </p>
        <button type="button" onClick={() => setOpen(0)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-brand hover:bg-brand-50">
          <Images className="h-3.5 w-3.5" aria-hidden="true" /> View one by one
        </button>
      </div>
      <ul className="flex gap-2 overflow-x-auto pb-1">
        {items.map((it, i) => (
          <li key={it.id} className="shrink-0">
            <button
              type="button"
              onClick={() => setOpen(i)}
              title={it.label}
              aria-label={`View ${it.label}`}
              className="group relative block h-16 w-16 overflow-hidden rounded-lg border border-line bg-canvas focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              {it.isPdf ? (
                <span className="flex h-full w-full flex-col items-center justify-center text-[10px] font-semibold text-muted">
                  <FileText className="h-6 w-6 text-danger" aria-hidden="true" /> PDF
                </span>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element -- authorized file route
                <img src={it.href} alt="" loading="lazy" className="h-full w-full object-cover transition-transform group-hover:scale-110" />
              )}
            </button>
          </li>
        ))}
      </ul>
      {open !== null && <Lightbox items={items} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}
    </div>
  );
}
