"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import Link from "next/link";
import { Loader2, MessageCircleQuestion, Send, X } from "lucide-react";
import { cx } from "@/components/ui/primitives";

type Msg = { role: "user" | "assistant"; content: string };

const SUGGESTIONS = ["How do I register as a worker?", "How much are the fees?", "How do companies post jobs?", "How do I hire someone?"];

/** Small help chat for any visitor: answers questions about Looso (no account needed). */
export function AssistantChat() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages]);
  useEffect(() => {
    if (open) inputRef.current?.focus();
    const onKey = (e: globalThis.KeyboardEvent) => e.key === "Escape" && setOpen(false);
    if (open) window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  useEffect(() => () => abortRef.current?.abort(), []);

  async function ask(question: string) {
    const q = question.trim().slice(0, 1500);
    if (!q || busy) return;
    const history: Msg[] = [...messages, { role: "user", content: q }];
    setMessages([...history, { role: "assistant", content: "" }]);
    setInput("");
    setBusy(true);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const write = (fn: (prev: string) => string) =>
      setMessages((m) => m.map((x, i) => (i === m.length - 1 ? { ...x, content: fn(x.content) } : x)));
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history }),
        signal: ctrl.signal,
      });
      if (!res.body) throw new Error("no body");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        write((prev) => prev + chunk);
      }
    } catch {
      if (!ctrl.signal.aborted) write((prev) => prev || "Sorry, I couldn't reach the assistant. Please check your connection and try again.");
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void ask(input);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void ask(input);
    }
  };

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-4 right-4 z-40 inline-flex items-center gap-2 rounded-full bg-brand px-4 py-3 text-sm font-semibold text-on-brand shadow-lg hover:bg-brand/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold sm:bottom-6 sm:right-6"
          aria-label="Ask a question about Looso"
        >
          <MessageCircleQuestion className="h-5 w-5" aria-hidden="true" /> Ask Looso
        </button>
      )}

      {open && (
        <section
          role="dialog"
          aria-label="Looso Assistant"
          className="fixed inset-x-3 bottom-3 z-50 flex max-h-[min(36rem,calc(100dvh-1.5rem))] flex-col overflow-hidden rounded-2xl border border-line bg-card shadow-2xl sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-96"
        >
          <header className="flex items-center gap-3 border-b border-line px-4 py-3">
            <MessageCircleQuestion className="h-5 w-5 text-brand" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-ink">Looso Assistant</p>
              <p className="text-xs text-muted">Questions about using Looso, in English, አማርኛ or Sidaamu Afoo</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close the assistant" className="rounded-lg p-1.5 text-muted hover:bg-canvas hover:text-ink">
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </header>

          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4 text-sm" aria-live="polite">
            {messages.length === 0 && (
              <div className="space-y-3">
                <p className="text-ink">Hi! Ask me anything about Looso: signing up, fees, finding work, hiring a worker or posting jobs.</p>
                <ul className="flex flex-wrap gap-2">
                  {SUGGESTIONS.map((s) => (
                    <li key={s}>
                      <button type="button" onClick={() => void ask(s)} className="rounded-full border border-line px-3 py-1.5 text-left text-xs text-ink hover:border-brand hover:text-brand">
                        {s}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {messages.map((m, i) => (
              <div key={i} className={cx("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                <p
                  className={cx(
                    "max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 leading-relaxed",
                    m.role === "user" ? "bg-brand text-on-brand" : "bg-canvas text-ink",
                  )}
                >
                  {m.content || (busy && i === messages.length - 1 ? <Loader2 className="h-4 w-4 animate-spin text-muted" aria-label="Writing an answer" /> : "")}
                </p>
              </div>
            ))}
          </div>

          <form onSubmit={onSubmit} className="border-t border-line p-3">
            <div className="flex items-end gap-2">
              <label htmlFor="assistant-input" className="sr-only">Your question</label>
              <textarea
                id="assistant-input"
                ref={inputRef}
                rows={1}
                maxLength={1500}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder="Type your question…"
                className="max-h-28 min-h-10 flex-1 resize-none rounded-xl border border-line bg-card px-3 py-2 text-sm text-ink placeholder:text-muted/70 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
              />
              <button type="submit" disabled={busy || !input.trim()} aria-label="Send" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand text-on-brand disabled:opacity-40">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
            <p className="mt-2 text-[11px] leading-snug text-muted">
              Automated answers can be wrong. Never share your password here. For your own account or payments, use{" "}
              <Link href="/support/chat" className="underline">Support chat</Link>.
            </p>
          </form>
        </section>
      )}
    </>
  );
}
