"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { ArrowDown, Check, CheckCheck, Flag, ImagePlus, Loader2, RotateCcw, Send, Smile, X } from "lucide-react";
import { reportAction, sendChatMessageAction, type ChatMessageDTO } from "@/lib/actions/member";
import { cx } from "@/components/ui/primitives";

export type { ChatMessageDTO };

interface ChatState {
  otherReadAt: string | null;
  typing: boolean;
}

interface LocalMessage extends ChatMessageDTO {
  /** client-only states for optimistic sending */
  pending?: boolean;
  failed?: boolean;
  localPhoto?: string;
  retry?: FormData;
}

export interface ChatPerson {
  name: string;
  /** e.g. "Looso Support" label shown above staff messages in support chats */
  label?: string;
}

const POLL_MS = 3000;
const URL_RE = /(https?:\/\/[^\s<]+)/g;
const EMOJI = ["😀", "😊", "😂", "👍", "🙏", "👏", "🎉", "❤️", "✅", "👋", "⏰", "📍", "💰", "🔧", "⚡", "🚗", "🏠", "📷"];
const MAX_PHOTO = 5 * 1024 * 1024;

/** Text with http(s) links made clickable; everything else stays plain escaped text. */
function Linkified({ text }: { text: string }) {
  return (
    <>
      {text.split(URL_RE).map((p, i) =>
        i % 2 === 1 ? (
          <a key={i} href={p} target="_blank" rel="noopener noreferrer nofollow ugc" className="underline">
            {p}
          </a>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86_400_000);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" });
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

/**
 * Chat window shared by member chats, a member's support chat and the staff support inbox.
 * New messages, read receipts and the typing indicator arrive by polling (no realtime provider).
 */
export function ChatWindow({
  conversationId,
  currentUserId,
  initial,
  initialState,
  people,
  canReport = true,
  quickReplies = [],
  placeholder = "Write a message…",
}: {
  conversationId: string;
  currentUserId: string;
  initial: ChatMessageDTO[];
  initialState: ChatState;
  people: Record<string, ChatPerson>;
  canReport?: boolean;
  quickReplies?: string[];
  placeholder?: string;
}) {
  const [messages, setMessages] = useState<LocalMessage[]>(initial);
  const [state, setState] = useState<ChatState>(initialState);
  const [draft, setDraft] = useState("");
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null);
  const [showEmoji, setShowEmoji] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [atBottom, setAtBottom] = useState(true);
  const [unseenBelow, setUnseenBelow] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const lastRef = useRef(initial.at(-1)?.createdAt);
  const typingSentRef = useRef(0);
  const atBottomRef = useRef(true);
  const tempSeq = useRef(0);

  const merge = useCallback((incoming: ChatMessageDTO[]) => {
    if (!incoming.length) return;
    setMessages((prev) => {
      const ids = new Set(prev.map((m) => m.id));
      const fresh = incoming.filter((m) => !ids.has(m.id));
      if (!fresh.length) return prev;
      const next = ([...prev, ...fresh] as LocalMessage[]).sort((a, b) => (a.pending ? 1 : 0) - (b.pending ? 1 : 0) || a.createdAt.localeCompare(b.createdAt));
      lastRef.current = next.filter((m) => !m.pending && !m.failed).at(-1)?.createdAt;
      return next;
    });
  }, []);

  // Poll for new messages, read receipts and typing.
  useEffect(() => {
    let alive = true;
    const poll = async () => {
      if (document.hidden) return;
      const q = lastRef.current ? `?after=${encodeURIComponent(lastRef.current)}` : "";
      const res = await fetch(`/api/conversations/${conversationId}/messages${q}`, { cache: "no-store" }).catch(() => null);
      if (!alive || !res?.ok) return;
      const data = (await res.json()) as { messages: { id: string; senderId: string; body: string; attachmentFileId: string | null; createdAt: string; hiddenAt: string | null }[]; state: ChatState };
      setState(data.state);
      const incoming = data.messages.map((m) => ({ id: m.id, senderId: m.senderId, body: m.body, attachmentFileId: m.attachmentFileId, createdAt: m.createdAt, hidden: !!m.hiddenAt }));
      const fromOthers = incoming.filter((m) => m.senderId !== currentUserId).length;
      if (fromOthers && !atBottomRef.current) setUnseenBelow((n) => n + fromOthers);
      merge(incoming);
    };
    const t = setInterval(poll, POLL_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [conversationId, currentUserId, merge]);

  // Keep the view pinned to the newest message unless the reader scrolled up.
  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    atBottomRef.current = bottom;
    setAtBottom(bottom);
    if (bottom) setUnseenBelow(0);
  };
  const scrollToBottom = (smooth = true) => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  useEffect(() => {
    if (atBottomRef.current) scrollToBottom(messages.length > initial.length);
  }, [messages.length, state.typing, initial.length]);

  const pingTyping = () => {
    const now = Date.now();
    if (now - typingSentRef.current < 3000) return;
    typingSentRef.current = now;
    void fetch(`/api/conversations/${conversationId}/typing`, { method: "POST" }).catch(() => undefined);
  };

  const deliver = async (fd: FormData, tempId: string) => {
    const res = await sendChatMessageAction(fd);
    if (res.ok) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId && m.id !== res.message.id).concat(res.message).sort((a, b) => (a.pending ? 1 : 0) - (b.pending ? 1 : 0) || a.createdAt.localeCompare(b.createdAt)));
      lastRef.current = res.message.createdAt;
    } else {
      setError(res.error);
      setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, pending: false, failed: true, retry: fd } : m)));
    }
  };

  const send = (text = draft) => {
    const body = text.trim();
    if (!body && !photo) return;
    setError(null);
    const fd = new FormData();
    fd.set("conversationId", conversationId);
    fd.set("body", body);
    if (photo) fd.set("photo", photo.file);
    const tempId = `tmp-${++tempSeq.current}`;
    setMessages((prev) => [...prev, { id: tempId, senderId: currentUserId, body, attachmentFileId: null, createdAt: new Date().toISOString(), hidden: false, pending: true, localPhoto: photo?.url }]);
    setDraft("");
    setPhoto(null);
    setShowEmoji(false);
    atBottomRef.current = true;
    void deliver(fd, tempId);
    inputRef.current?.focus();
  };

  const retry = (m: LocalMessage) => {
    if (!m.retry) return;
    setError(null);
    setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, failed: false, pending: true } : x)));
    void deliver(m.retry, m.id);
  };

  const pickPhoto = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    // iPhone HEIC files sometimes arrive with an empty type on Windows: fall back to the extension.
    if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type) && !/\.(heic|heif)$/i.test(file.name)) return setError("Photos must be JPG, PNG, WebP or iPhone HEIC.");
    if (file.size > MAX_PHOTO) return setError("Photos can be up to 5 MB.");
    setError(null);
    setPhoto({ file, url: URL.createObjectURL(file) });
  };

  const report = async (messageId: string) => {
    if (!confirm("Report this message to Looso moderators?")) return;
    const fd = new FormData();
    fd.set("targetType", "MESSAGE");
    fd.set("targetId", messageId);
    fd.set("reason", "ABUSE");
    const res = await reportAction(null, fd);
    alert(res.ok ? "Thanks. Moderators will review this message." : res.error);
  };

  const otherReadAt = state.otherReadAt ? new Date(state.otherReadAt).getTime() : 0;
  const lastMineId = [...messages].reverse().find((m) => m.senderId === currentUserId && !m.pending && !m.failed)?.id;

  return (
    <>
      <div ref={listRef} onScroll={onScroll} className="relative flex-1 overflow-y-auto bg-canvas/60 px-3 py-4 sm:px-5" aria-live="polite" aria-label="Messages">
        {messages.length === 0 && <p className="py-12 text-center text-sm text-muted">No messages yet. Say hello! 👋</p>}
        {messages.map((m, i) => {
          const mine = m.senderId === currentUserId;
          const prev = messages[i - 1];
          const newDay = !prev || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
          const grouped = !newDay && prev && prev.senderId === m.senderId && new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() < 5 * 60_000;
          const person = people[m.senderId];
          const seen = mine && !m.pending && new Date(m.createdAt).getTime() <= otherReadAt;
          const photoSrc = m.localPhoto ?? (m.attachmentFileId ? `/api/files/${m.attachmentFileId}` : null);
          return (
            <div key={m.id}>
              {newDay && (
                <div className="my-4 flex items-center gap-3 text-[11px] font-medium uppercase tracking-wide text-muted">
                  <span className="h-px flex-1 bg-line" />
                  <span suppressHydrationWarning>{dayLabel(m.createdAt)}</span>
                  <span className="h-px flex-1 bg-line" />
                </div>
              )}
              <div className={cx("group flex items-end gap-2", mine ? "justify-end" : "justify-start", grouped ? "mt-0.5" : "mt-3")}>
                {!mine && (
                  <span className={cx("flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-[11px] font-bold text-brand", grouped && "invisible")} aria-hidden="true">
                    {initials(person?.name ?? "?")}
                  </span>
                )}
                <div className={cx("flex max-w-[78%] flex-col", mine ? "items-end" : "items-start")}>
                  {!mine && !grouped && person?.label && <span className="mb-0.5 px-1 text-[11px] font-semibold text-teal-700">{person.label}</span>}
                  <div
                    className={cx(
                      "animate-pop-in overflow-hidden rounded-2xl text-sm shadow-sm",
                      mine ? "rounded-br-md bg-brand text-on-brand" : "rounded-bl-md bg-card text-ink ring-1 ring-line",
                      m.hidden && "italic opacity-70",
                      m.failed && "ring-2 ring-danger",
                    )}
                  >
                    {photoSrc && !m.hidden && (
                      <a href={m.localPhoto ? undefined : photoSrc} target="_blank" rel="noopener noreferrer" className="block">
                        {/* eslint-disable-next-line @next/next/no-img-element -- private file served by the authorized route */}
                        <img src={photoSrc} alt="Photo sent in chat" className={cx("max-h-72 w-full max-w-xs object-cover", m.pending && "opacity-60")} />
                      </a>
                    )}
                    {m.body && (
                      <p className="whitespace-pre-wrap break-words px-3.5 py-2">{m.hidden ? m.body : <Linkified text={m.body} />}</p>
                    )}
                  </div>
                  <div className={cx("mt-0.5 flex items-center gap-1 px-1 text-[10px] text-muted", grouped && !m.failed && "hidden group-hover:flex")}>
                    <span suppressHydrationWarning>{new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                    {mine && m.pending && <Loader2 className="h-3 w-3 animate-spin" aria-label="Sending" />}
                    {mine && !m.pending && !m.failed && (seen ? <CheckCheck className="h-3.5 w-3.5 text-teal" aria-label="Seen" /> : <Check className="h-3.5 w-3.5" aria-label="Sent" />)}
                    {mine && m.id === lastMineId && seen && <span className="text-teal-700">Seen</span>}
                    {m.failed && (
                      <button type="button" onClick={() => retry(m)} className="inline-flex items-center gap-1 font-semibold text-danger hover:underline">
                        <RotateCcw className="h-3 w-3" aria-hidden="true" /> Not sent — retry
                      </button>
                    )}
                  </div>
                </div>
                {!mine && !m.hidden && canReport && (
                  <button type="button" onClick={() => report(m.id)} className="mb-5 rounded p-1 text-muted opacity-0 hover:text-danger focus:opacity-100 group-hover:opacity-100" aria-label="Report message">
                    <Flag className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
        {state.typing && (
          <div className="mt-3 flex items-end gap-2" aria-label="Typing">
            <span className="h-8 w-8 shrink-0" />
            <div className="flex items-center gap-1 rounded-2xl rounded-bl-md bg-card px-4 py-3 ring-1 ring-line">
              {[0, 1, 2].map((d) => (
                <span key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted" style={{ animationDelay: `${d * 150}ms` }} />
              ))}
            </div>
          </div>
        )}
      </div>

      {!atBottom && (
        <div className="relative">
          <button type="button" onClick={() => scrollToBottom()} className="absolute -top-12 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 rounded-full bg-brand px-3 py-1.5 text-xs font-semibold text-on-brand shadow-lg">
            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" /> {unseenBelow > 0 ? `${unseenBelow} new message${unseenBelow > 1 ? "s" : ""}` : "Latest"}
          </button>
        </div>
      )}

      {/* Composer */}
      <div className="border-t border-line bg-card">
        {quickReplies.length > 0 && !draft && !photo && (
          <div className="flex gap-2 overflow-x-auto px-3 pt-3">
            {quickReplies.map((q) => (
              <button key={q} type="button" onClick={() => send(q)} className="shrink-0 rounded-full border border-line px-3 py-1 text-xs font-medium text-ink transition-colors hover:border-teal hover:bg-teal-50">
                {q}
              </button>
            ))}
          </div>
        )}
        {photo && (
          <div className="flex items-center gap-3 px-3 pt-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
            <img src={photo.url} alt="Photo to send" className="h-16 w-16 rounded-lg object-cover ring-1 ring-line" />
            <button type="button" onClick={() => setPhoto(null)} className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-danger">
              <X className="h-3.5 w-3.5" aria-hidden="true" /> Remove photo
            </button>
          </div>
        )}
        {showEmoji && (
          <div className="grid grid-cols-9 gap-1 px-3 pt-3 sm:grid-cols-[repeat(18,minmax(0,1fr))]">
            {EMOJI.map((e) => (
              <button key={e} type="button" onClick={() => setDraft((d) => d + e)} className="rounded-lg p-1 text-xl hover:bg-canvas" aria-label={`Insert ${e}`}>
                {e}
              </button>
            ))}
          </div>
        )}
        <form
          className="flex items-end gap-1.5 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <button type="button" onClick={() => setShowEmoji((v) => !v)} aria-label="Emoji" aria-pressed={showEmoji} className={cx("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-canvas hover:text-ink", showEmoji && "bg-canvas text-ink")}>
            <Smile className="h-5 w-5" aria-hidden="true" />
          </button>
          <button type="button" onClick={() => fileRef.current?.click()} aria-label="Attach a photo" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-canvas hover:text-ink">
            <ImagePlus className="h-5 w-5" aria-hidden="true" />
          </button>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" className="sr-only" tabIndex={-1} onChange={pickPhoto} />
          <label htmlFor={`chat-input-${conversationId}`} className="sr-only">Message</label>
          <textarea
            ref={inputRef}
            id={`chat-input-${conversationId}`}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = `${Math.min(e.target.scrollHeight, 128)}px`;
              if (e.target.value) pingTyping();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            rows={1}
            maxLength={2000}
            placeholder={placeholder}
            className="max-h-32 min-h-10 flex-1 resize-none rounded-xl border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:bg-card focus:outline-none focus:ring-2 focus:ring-brand/20"
          />
          <button type="submit" disabled={!draft.trim() && !photo} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand text-on-brand transition-transform hover:scale-105 disabled:opacity-40 disabled:hover:scale-100" aria-label="Send">
            <Send className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>
        {error && <p role="alert" className="px-3 pb-2 text-xs text-danger">{error}</p>}
      </div>
    </>
  );
}
