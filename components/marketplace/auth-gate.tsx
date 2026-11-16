"use client";

import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Check, LogIn, Share2, Sparkles, UserPlus, X } from "lucide-react";
import { cx } from "@/components/ui/primitives";

/**
 * For visitors: a button that explains why an account is needed (chat, rate, feedback) and offers
 * a quick, free sign-up that brings them straight back to this page.
 */
export function AuthGate({ children, reason, returnTo, className }: { children: ReactNode; reason: string; returnTo: string; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const next = encodeURIComponent(returnTo);
  return (
    <>
      <button type="button" onClick={() => ref.current?.showModal()} className={className}>
        {children}
      </button>
      <dialog
        ref={ref}
        aria-labelledby="auth-gate-title"
        className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-3xl bg-card p-0 text-ink shadow-2xl backdrop:bg-brand-deep/60 backdrop:backdrop-blur-sm open:animate-pop-in"
        onClick={(e) => e.target === ref.current && ref.current?.close()}
      >
        <div className="relative p-6 text-center">
          <button type="button" onClick={() => ref.current?.close()} className="absolute right-3 top-3 rounded-full p-1.5 text-muted hover:bg-canvas" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gold text-on-gold">
            <Sparkles className="h-7 w-7" aria-hidden="true" />
          </span>
          <h2 id="auth-gate-title" className="mt-4 font-display text-xl font-bold">Create a free account</h2>
          <p className="mt-1 text-sm text-muted">{reason}</p>
          <ul className="mx-auto mt-4 max-w-xs space-y-1.5 text-left text-sm">
            {["Takes a minute — just your phone number", "No fee and no waiting for approval", "Chat, track jobs and rate workers"].map((t) => (
              <li key={t} className="flex items-center gap-2">
                <Check className="h-4 w-4 shrink-0 text-teal" aria-hidden="true" /> {t}
              </li>
            ))}
          </ul>
          <div className="mt-5 grid gap-2">
            <Link href={`/register?type=customer&next=${next}`} className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand py-3 text-sm font-semibold text-on-brand">
              <UserPlus className="h-4 w-4" aria-hidden="true" /> Sign up free
            </Link>
            <Link href={`/login?next=${next}`} className="inline-flex items-center justify-center gap-2 rounded-xl border border-line py-3 text-sm font-semibold hover:bg-canvas">
              <LogIn className="h-4 w-4" aria-hidden="true" /> I already have an account
            </Link>
          </div>
          <p className="mt-3 text-xs text-muted">You can call workers without an account.</p>
        </div>
      </dialog>
    </>
  );
}

/** Share a profile with the phone's share sheet, or copy the link. */
export function ShareButton({ title, path, className }: { title: string; path: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = `${window.location.origin}${path}`;
    if (navigator.share) {
      await navigator.share({ title, url }).catch(() => undefined);
      return;
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button type="button" onClick={() => void share()} className={cx("inline-flex items-center justify-center gap-2 rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-ink transition-colors hover:bg-canvas", className)}>
      {copied ? <Check className="h-4 w-4 text-teal" aria-hidden="true" /> : <Share2 className="h-4 w-4" aria-hidden="true" />} {copied ? "Link copied" : "Share"}
    </button>
  );
}
