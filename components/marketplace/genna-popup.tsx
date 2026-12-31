"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import gennaArt from "@/public/images/looso_gena.jpg";

/**
 * Ethiopian Christmas (Genna) greeting, shown once per visitor while the season lasts.
 * Change SEASON_END / STORAGE_KEY for the next holiday campaign.
 */
const SEASON_END = new Date("2027-01-15T00:00:00+03:00");
const STORAGE_KEY = "looso-genna-2019";
const SHOW_DELAY_MS = 1500;

/** Uses the Ethiopic web font only here, so it downloads only when the greeting actually opens. */
const ETHIOPIC = { fontFamily: 'var(--font-ethiopic), "Kefa", "Nyala", "Ebrima", sans-serif' };

// Fixed positions (no Math.random) so the sparkle field is the same on every render.
const SPARKLES = [
  { l: 6, d: 0, s: 5, t: 7 }, { l: 14, d: 2.4, s: 3, t: 9 }, { l: 23, d: 1.1, s: 4, t: 8 },
  { l: 31, d: 3.6, s: 6, t: 10 }, { l: 40, d: 0.6, s: 3, t: 7.5 }, { l: 48, d: 2.9, s: 5, t: 9.5 },
  { l: 57, d: 1.7, s: 4, t: 8.5 }, { l: 65, d: 4.2, s: 3, t: 7 }, { l: 73, d: 0.3, s: 6, t: 10 },
  { l: 81, d: 2.1, s: 4, t: 8 }, { l: 89, d: 3.3, s: 5, t: 9 }, { l: 95, d: 1.4, s: 3, t: 7.5 },
];
const STARS = [
  { x: 12, y: 14, s: 2, d: 0 }, { x: 22, y: 30, s: 1.5, d: 1.2 }, { x: 34, y: 10, s: 2.5, d: 0.6 },
  { x: 66, y: 12, s: 2, d: 1.8 }, { x: 78, y: 26, s: 1.5, d: 0.3 }, { x: 88, y: 9, s: 2.5, d: 2.2 },
  { x: 44, y: 24, s: 1.5, d: 2.6 }, { x: 58, y: 28, s: 1.5, d: 1 },
];

/** A strip of Ethiopian tibeb-style woven ornament (diamonds between gold bands). */
function Tibeb({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={className}>
      <div className="h-[2px] bg-gold" />
      <div
        className="h-2"
        style={{
          backgroundColor: "#0e9f8a",
          backgroundImage:
            "linear-gradient(135deg, #ffb547 25%, transparent 25%), linear-gradient(225deg, #ffb547 25%, transparent 25%), linear-gradient(315deg, #dc4444 25%, transparent 25%), linear-gradient(45deg, #dc4444 25%, transparent 25%)",
          backgroundSize: "8px 8px",
          backgroundPosition: "0 0, 0 0, 4px -4px, 4px -4px",
        }}
      />
      <div className="h-[2px] bg-gold" />
    </div>
  );
}

export function GennaPopup() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);

  // Decide on the client only, after the page has loaded, so the greeting never slows the first paint.
  useEffect(() => {
    if (Date.now() >= SEASON_END.getTime()) return;
    try {
      if (localStorage.getItem(STORAGE_KEY)) return;
    } catch {
      return; // storage blocked: don't risk showing it on every page
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      timer = setTimeout(() => setOpen(true), SHOW_DELAY_MS);
    };
    if (document.readyState === "complete") arm();
    else window.addEventListener("load", arm, { once: true });
    return () => {
      window.removeEventListener("load", arm);
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (open && ref.current && !ref.current.open) ref.current.showModal();
  }, [open]);

  function close() {
    try {
      localStorage.setItem(STORAGE_KEY, "1");
    } catch {}
    ref.current?.close();
    setOpen(false);
  }

  if (!open) return null;

  return (
    <dialog
      ref={ref}
      aria-labelledby="genna-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close(); // click on the backdrop
      }}
      className="fixed inset-0 m-auto h-fit max-h-[calc(100dvh-2rem)] w-[calc(100%-2.5rem)] max-w-[21rem] overflow-visible [@media(max-height:520px)]:max-w-[34rem] bg-transparent p-0 backdrop:bg-brand-deep/75 backdrop:backdrop-blur-sm"
    >
      <div className="genna-card relative max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-[22px] bg-brand-deep p-[3px] shadow-[0_24px_60px_-12px_rgb(0_0_0/0.6),0_0_44px_-12px_rgb(255_181_71/0.5)]">
        {/* Rotating gold light around the frame. */}
        <div aria-hidden="true" className="genna-ring pointer-events-none absolute inset-0 rounded-[22px]" />

        <div className="relative flex flex-col overflow-hidden rounded-[19px] bg-brand-deep text-white [@media(max-height:520px)]:flex-row">
          {/* ---- The painting, turned into a night-of-Genna scene ---- */}
          <div className="relative aspect-[2/1] shrink-0 overflow-hidden [@media(max-height:520px)]:aspect-auto [@media(max-height:520px)]:w-[44%]">
            <Image
              src={gennaArt}
              alt="ልጆች በገና ጨዋታ ላይ — የኢትዮጵያ ባህላዊ ሥዕል"
              fill
              placeholder="blur"
              sizes="(max-height: 520px) 240px, 336px"
              className="object-cover object-bottom"
              style={{ filter: "saturate(1.25) contrast(1.08)", animation: "ken-burns 14s ease-out both" }}
            />
            {/* Dusk sky: the pale paper sky becomes deep navy-to-amber. */}
            <div aria-hidden="true" className="absolute inset-0 mix-blend-multiply" style={{ background: "linear-gradient(180deg, #142b4a 0%, #31507a 22%, #f5a52e88 48%, transparent 66%)" }} />
            {/* Star of Bethlehem. */}
            <div aria-hidden="true" className="absolute left-1/2 top-[15%] -translate-x-1/2 -translate-y-1/2">
              <span className="genna-halo absolute left-1/2 top-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full" />
              <svg viewBox="0 0 40 40" className="genna-star relative h-6 w-6 drop-shadow-[0_0_8px_#ffb547]">
                <path d="M20 0 L23 17 L40 20 L23 23 L20 40 L17 23 L0 20 L17 17 Z" fill="#fff5e5" />
                <path d="M20 8 L21.5 18.5 L32 20 L21.5 21.5 L20 32 L18.5 21.5 L8 20 L18.5 18.5 Z" fill="#ffb547" />
              </svg>
            </div>
            {STARS.map((s, i) => (
              <span
                key={i}
                aria-hidden="true"
                className="genna-twinkle absolute rounded-full bg-white"
                style={{ left: `${s.x}%`, top: `${s.y}%`, width: s.s * 1.5, height: s.s * 1.5, animationDelay: `${s.d}s` }}
              />
            ))}
            {/* Soft vignette and fade into the card. */}
            <div aria-hidden="true" className="absolute inset-0 shadow-[inset_0_0_40px_rgb(20_43_74/0.7)]" />
            <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-brand-deep to-transparent [@media(max-height:520px)]:inset-y-0 [@media(max-height:520px)]:left-auto [@media(max-height:520px)]:h-auto [@media(max-height:520px)]:w-1/3 [@media(max-height:520px)]:bg-gradient-to-l" />

            <button
              type="button"
              onClick={close}
              aria-label="ዝጋ"
              className="absolute right-2.5 top-2.5 z-10 grid h-7 w-7 cursor-pointer place-items-center rounded-full bg-brand-deep/60 text-white ring-1 ring-white/30 backdrop-blur transition hover:bg-gold hover:text-on-gold"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <Tibeb className="[@media(max-height:520px)]:hidden" />

          {/* ---- Greeting ---- */}
          <div className="relative flex flex-1 flex-col items-center justify-center px-5 pb-4 pt-3 text-center sm:px-6" style={ETHIOPIC}>
            {/* Falling gold sparkles. */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
              {SPARKLES.map((p, i) => (
                <span
                  key={i}
                  className="genna-fall absolute -top-3 rotate-45 bg-gold/80"
                  style={{ left: `${p.l}%`, width: p.s * 0.8, height: p.s * 0.8, animationDuration: `${p.t}s`, animationDelay: `${p.d}s` }}
                />
              ))}
            </div>

            <p className="relative text-[10px] font-semibold tracking-[0.18em] text-gold/90">መልካም የገና በዓል · ፳፻፲፱ ዓ.ም.</p>

            <h2
              id="genna-title"
              className="genna-shine relative mt-2 bg-clip-text text-[0.98rem] font-bold leading-snug text-transparent min-[380px]:text-[1.05rem]"
              style={{ backgroundImage: "linear-gradient(100deg, #ffb547 0%, #fff5e5 45%, #ffb547 55%, #f5a52e 100%)", backgroundSize: "250% 100%" }}
            >
              እንኳን ለጌታችንና ለመድኃኒታችን ለኢየሱስ ክርስቶስ የልደት በዓል በሰላም አደረሳችሁ
            </h2>

            {/* Ornament divider. */}
            <div aria-hidden="true" className="relative mx-auto mt-2.5 flex items-center justify-center gap-1.5">
              <span className="h-px w-10 bg-gradient-to-r from-transparent to-gold" />
              <span className="h-2 w-2 rotate-45 bg-gold" />
              <span className="h-2.5 w-2.5 rotate-45 border border-gold" />
              <span className="h-2 w-2 rotate-45 bg-gold" />
              <span className="h-px w-10 bg-gradient-to-l from-transparent to-gold" />
            </div>

            <p className="relative mt-2.5 text-sm font-semibold text-white/95">« እያንዳንዱ ሙያ ዋጋ አለው »</p>

            <Link
              href="/register"
              onClick={close}
              className="group relative mt-3.5 inline-flex w-full items-center justify-center gap-1.5 overflow-hidden rounded-full bg-gold px-4 py-2.5 text-[0.8rem] font-bold leading-tight text-on-gold shadow-[0_6px_18px_-6px_rgb(255_181_71/0.7)] transition hover:bg-gold-400"
            >
              <span aria-hidden="true" className="genna-sweep absolute inset-y-0 -left-1/3 w-1/3 skew-x-[-20deg] bg-white/40" />
              <span className="relative">የስኬት እርምጃዎን ከሎሶ ጋር አሁኑኑ ይጀምሩ</span>
              <ArrowRight className="relative h-3.5 w-3.5 shrink-0 transition group-hover:translate-x-0.5" />
            </Link>

            <button type="button" onClick={close} className="relative mt-2 cursor-pointer text-xs text-white/60 underline-offset-4 transition hover:text-white hover:underline">
              ዝጋ
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
