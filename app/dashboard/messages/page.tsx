import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Headphones, ImageIcon, MessageSquare, Search } from "lucide-react";
import { requireActivePage } from "@/lib/auth/guards";
import { listConversations } from "@/lib/services/messaging";
import { fileUrl } from "@/lib/services/files";
import { str } from "@/lib/search-params";
import { timeAgo } from "@/lib/format";
import { Avatar, Card, EmptyState, PageHeader, cx } from "@/components/ui/primitives";
import { inputClass } from "@/components/ui/form";

export const metadata: Metadata = { title: "Messages" };

export default async function MessagesPage({ searchParams }: PageProps<"/dashboard/messages">) {
  const user = await requireActivePage();
  const sp = await searchParams;
  const q = str(sp, "q", 60);
  const unreadOnly = str(sp, "filter") === "unread";
  const all = await listConversations(user.id, q);
  const conversations = unreadOnly ? all.filter((c) => c.unread > 0) : all;
  const unreadTotal = all.filter((c) => c.unread > 0).length;

  return (
    <div className="max-w-3xl">
      <PageHeader title="Messages" description="Chat with customers, workers and employers. Send photos, see when your message was read, and get a notification for new messages." />

      {/* Always-available help from the Looso team */}
      <Link href="/support/chat" className="group mb-5 flex items-center gap-4 rounded-2xl bg-brand-deep p-4 text-white shadow-lg shadow-brand/10 transition-transform hover:-translate-y-0.5">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gold text-on-gold">
          <Headphones className="h-5 w-5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Chat with Looso Support</span>
          <span className="block truncate text-sm text-white/70">Questions about your account, payments, a job or a worker? Ask our team.</span>
        </span>
        <ChevronRight className="h-5 w-5 text-gold transition-transform group-hover:translate-x-1" aria-hidden="true" />
      </Link>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <form method="get" className="relative min-w-[14rem] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <label className="sr-only" htmlFor="q">Search conversations</label>
          <input id="q" name="q" defaultValue={q} placeholder="Search by name" className={`${inputClass} pl-9`} />
          {unreadOnly && <input type="hidden" name="filter" value="unread" />}
        </form>
        <nav aria-label="Filter conversations" className="inline-flex rounded-xl bg-canvas p-1 ring-1 ring-line">
          <Link href={q ? `/dashboard/messages?q=${encodeURIComponent(q)}` : "/dashboard/messages"} aria-current={!unreadOnly ? "page" : undefined} className={cx("rounded-lg px-3 py-1.5 text-sm font-medium", !unreadOnly ? "bg-card text-ink shadow-sm" : "text-muted hover:text-ink")}>
            All
          </Link>
          <Link href={`/dashboard/messages?filter=unread${q ? `&q=${encodeURIComponent(q)}` : ""}`} aria-current={unreadOnly ? "page" : undefined} className={cx("rounded-lg px-3 py-1.5 text-sm font-medium", unreadOnly ? "bg-card text-ink shadow-sm" : "text-muted hover:text-ink")}>
            Unread{unreadTotal > 0 && ` (${unreadTotal})`}
          </Link>
        </nav>
      </div>

      {conversations.length === 0 ? (
        <EmptyState
          icon={<MessageSquare className="h-8 w-8" />}
          title={q || unreadOnly ? "No conversations match" : "No conversations yet"}
          description="Start a chat from a worker profile, a service request or a job application."
        />
      ) : (
        <Card className="divide-y divide-line">
          {conversations.map((c) => (
            <Link key={c.id} href={`/dashboard/messages/${c.id}`} className={cx("flex items-center gap-3 p-4 transition-colors hover:bg-canvas", c.unread > 0 && "bg-gold-50/50")}>
              <Avatar name={c.other?.fullName ?? "?"} src={fileUrl(c.other?.avatarFileId)} size={46} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className={cx("truncate text-ink", c.unread ? "font-semibold" : "font-medium")}>{c.other?.fullName ?? "Deleted user"}</p>
                  {c.last && <span className="shrink-0 text-xs text-muted">{timeAgo(c.last.createdAt)}</span>}
                </div>
                {c.context && <p className="truncate text-xs text-teal-700">{c.context}</p>}
                <p className={cx("truncate text-sm", c.unread ? "text-ink" : "text-muted")}>
                  {c.typing ? (
                    <span className="font-medium text-teal-700">typing…</span>
                  ) : c.last ? (
                    c.last.hiddenAt ? (
                      "Message removed"
                    ) : (
                      <>
                        {c.last.senderId === user.id ? "You: " : ""}
                        {c.last.attachmentFileId && <ImageIcon className="mr-1 inline h-3.5 w-3.5" aria-label="Photo" />}
                        {c.last.body || (c.last.attachmentFileId ? "Photo" : "")}
                      </>
                    )
                  ) : (
                    "No messages yet"
                  )}
                </p>
              </div>
              {c.unread > 0 && <span className="rounded-full bg-gold px-2 py-0.5 text-xs font-bold text-on-gold">{c.unread}</span>}
            </Link>
          ))}
        </Card>
      )}
    </div>
  );
}
