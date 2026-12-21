"use client";

import Image from "next/image";
import { useState } from "react";
import { Expand } from "lucide-react";
import { Lightbox, type LightboxItem } from "@/components/ui/lightbox";

/** Public photos of a worker's past work: a tidy grid; tap any photo to see them all full size. */
export function PhotoGallery({ photos }: { photos: LightboxItem[] }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {photos.map((p, i) => (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => setOpen(i)}
              aria-label={`View photo: ${p.label}`}
              className="group relative block w-full overflow-hidden rounded-xl border border-line text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              {/* Thumbnail sized for the grid; the lightbox opens the full photo. */}
              <Image src={p.href} alt={p.label} width={480} height={480} sizes="(min-width: 640px) 240px, 50vw" className="aspect-square w-full object-cover transition-transform duration-300 group-hover:scale-105" />
              <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/70 to-transparent px-2.5 pb-2 pt-8 text-xs font-medium text-white">
                <span className="truncate">{p.label}</span>
                <Expand className="h-4 w-4 shrink-0 opacity-80" aria-hidden="true" />
              </span>
            </button>
          </li>
        ))}
      </ul>
      {open !== null && <Lightbox items={photos} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}
    </>
  );
}
