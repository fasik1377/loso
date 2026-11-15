"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { ArrowRight, Briefcase, ChevronLeft, ChevronRight, MapPin, Megaphone, Pause, Play } from "lucide-react";
import { cx } from "@/components/ui/primitives";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { ImpressionBeacon } from "./impression-beacon";

export interface AdSlide {
  /** null for Looso's own "advertise with us" slide (no tracking). */
  id: string | null;
  kind: "job" | "general" | "house";
  title: string;
  body: string | null;
  business: string;
  image: string | null;
  href: string | null;
  external: boolean;
  job?: { title: string; type: string; location: string | null; salary: string | null };
}

const SLIDE_MS = 5500;

/**
 * Sliding advertisement banner: slides glide in every few seconds, with arrows, dots (each with a
 * progress bar), swipe and keyboard support. It pauses on hover/focus, while the tab is hidden,
 * or when the visitor presses pause. Impressions are recorded once per ad when its slide is shown.
 */
export function AdCarousel({ slides, slot, t, title }: { slides: AdSlide[]; slot: string; t: Dictionary["ads"]; title?: string }) {
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [seen, setSeen] = useState<Set<number>>(() => new Set([0]));
  const startX = useRef<number | null>(null);
  const count = slides.length;
  const multi = count > 1;
  const paused = hovered || userPaused;

  const go = useCallback(
    (i: number) => {
      const next = (i + count) % count;
      setIndex(next);
      setSeen((s) => (s.has(next) ? s : new Set(s).add(next)));
    },
    [count],
  );

  useEffect(() => {
    if (!multi || paused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setTimeout(() => {
      if (!document.hidden) go(index + 1);
    }, SLIDE_MS);
    return () => clearTimeout(timer);
  }, [index, paused, multi, go]);

  const onPointerDown = (e: PointerEvent) => {
    startX.current = e.clientX;
  };
  const onPointerUp = (e: PointerEvent) => {
    if (startX.current === null) return;
    const dx = e.clientX - startX.current;
    startX.current = null;
    if (Math.abs(dx) > 50) go(index + (dx < 0 ? 1 : -1));
  };

  return (
    <section aria-roledescription="carousel" aria-label={title ?? t.carouselLabel}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Megaphone className="h-4 w-4 text-gold-600" aria-hidden="true" />
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">{title ?? t.carouselLabel}</h2>
        </div>
        {multi && (
          <div className="flex items-center gap-1.5">
            <span className="mr-1 text-xs tabular-nums text-muted" aria-hidden="true">
              {index + 1} / {count}
            </span>
            <button type="button" onClick={() => setUserPaused((p) => !p)} aria-label={userPaused ? t.play : t.pause} className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-card text-ink transition-colors hover:bg-canvas">
              {userPaused ? <Play className="h-3.5 w-3.5" aria-hidden="true" /> : <Pause className="h-3.5 w-3.5" aria-hidden="true" />}
            </button>
            <button type="button" onClick={() => go(index - 1)} aria-label={t.previous} className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-card text-ink transition-colors hover:bg-canvas">
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button type="button" onClick={() => go(index + 1)} aria-label={t.next} className="flex h-8 w-8 items-center justify-center rounded-full border border-line bg-card text-ink transition-colors hover:bg-canvas">
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      <div
        className="relative h-64 touch-pan-y select-none overflow-hidden rounded-3xl bg-brand-deep shadow-xl shadow-brand/10 sm:h-72"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
        onPointerDown={multi ? onPointerDown : undefined}
        onPointerUp={multi ? onPointerUp : undefined}
        onKeyDown={(e) => {
          if (!multi) return;
          if (e.key === "ArrowRight") go(index + 1);
          if (e.key === "ArrowLeft") go(index - 1);
        }}
      >
        <div className="flex h-full transition-transform duration-700 ease-[cubic-bezier(0.65,0,0.35,1)]" style={{ transform: `translateX(-${index * 100}%)` }}>
          {slides.map((s, i) => (
            <Slide key={s.id ?? `house-${i}`} slide={s} active={i === index} label={`${i + 1} / ${count}`} t={t} />
          ))}
        </div>

        {multi && (
          <div className="absolute inset-x-0 bottom-3 z-20 flex justify-center gap-1.5">
            {slides.map((s, i) => (
              <button
                key={s.id ?? `dot-${i}`}
                type="button"
                onClick={() => go(i)}
                aria-label={`${t.goTo} ${i + 1}`}
                aria-current={i === index ? "true" : undefined}
                className={cx("relative h-1.5 overflow-hidden rounded-full bg-white/30 transition-all", i === index ? "w-10" : "w-4 hover:bg-white/50")}
              >
                {i === index && (
                  <span
                    key={`${index}-${paused}`}
                    className="absolute inset-0 origin-left rounded-full bg-gold"
                    style={{ animation: `progress-fill ${SLIDE_MS}ms linear both`, animationPlayState: paused ? "paused" : "running" }}
                  />
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* One impression per ad, only once its slide has actually been shown. */}
      {slides.map((s, i) => (s.id && seen.has(i) ? <ImpressionBeacon key={s.id} adId={s.id} slot={slot} /> : null))}
    </section>
  );
}

function Slide({ slide: s, active, label, t }: { slide: AdSlide; active: boolean; label: string; t: Dictionary["ads"] }) {
  const cta = s.kind === "job" ? t.viewJob : s.kind === "house" ? t.houseCta : t.learnMore;
  const rise = (delay: number) => (active ? { animation: `rise-in 0.7s cubic-bezier(0.2,0.8,0.2,1) ${delay}ms both` } : undefined);
  return (
    <div role="group" aria-roledescription="slide" aria-label={label} inert={!active} className="relative h-full w-full shrink-0 overflow-hidden">
      {/* Background */}
      {s.image ? (
        // eslint-disable-next-line @next/next/no-img-element -- ad banners come from the authorized file route
        <img src={s.image} alt="" draggable={false} className={cx("absolute inset-0 h-full w-full object-cover", active && "animate-ken-burns")} />
      ) : (
        <div aria-hidden="true" className={cx("absolute inset-0", s.kind === "general" ? "bg-gradient-to-br from-teal/80 via-brand-deep to-brand-deep" : "bg-gradient-to-br from-brand-deep via-brand-deep to-gold/30")}>
          <div className="absolute -right-10 -top-16 h-64 w-64 rounded-full bg-gold/20 blur-3xl" />
          <div className="absolute -bottom-20 left-1/3 h-56 w-56 rounded-full bg-teal/25 blur-3xl" />
        </div>
      )}
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-brand-deep/95 via-brand-deep/70 to-brand-deep/10" />

      {/* Content */}
      <div className="relative flex h-full max-w-2xl flex-col justify-center px-6 pb-8 text-white sm:px-10">
        <p className="overflow-hidden">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-gold px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-on-gold" style={rise(0)}>
            {s.kind === "house" ? "Looso" : t.sponsored}
          </span>
        </p>
        <h3 className="mt-3 overflow-hidden font-display text-2xl font-bold leading-tight sm:text-4xl">
          <span className="block" style={rise(100)}>{s.title}</span>
        </h3>
        {s.body && (
          <p className="mt-2 line-clamp-2 max-w-xl text-sm text-white/80 sm:text-base" style={rise(200)}>
            {s.body}
          </p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/70" style={rise(260)}>
          <span className="font-semibold text-white/90">{s.business}</span>
          {s.job && (
            <>
              <span className="inline-flex items-center gap-1"><Briefcase className="h-3.5 w-3.5" aria-hidden="true" /> {s.job.title} · {s.job.type}</span>
              {s.job.location && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" aria-hidden="true" /> {s.job.location}</span>}
              {s.job.salary && <span className="font-semibold text-gold">{s.job.salary}</span>}
            </>
          )}
        </div>
        {s.href && (
          <div className="mt-4" style={rise(320)}>
            {/* Stretched link: the whole slide is clickable. */}
            <a
              href={s.href}
              target={s.external ? "_blank" : undefined}
              rel={s.external ? "sponsored noopener" : undefined}
              className="group inline-flex items-center gap-2 rounded-lg bg-gold px-4 py-2 text-sm font-semibold text-on-gold transition-colors after:absolute after:inset-0 after:content-[''] hover:bg-gold-400"
            >
              {cta} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
