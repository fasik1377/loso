import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Headphones, ImageIcon } from "lucide-react";
import { requirePermissionPage } from "@/lib/auth/guards";
import { listSupportConversations } from "@/lib/services/messaging";
import { fileUrl } from "@/lib/services/files";
import { str } from "@/lib/search-params";
import { humanize, timeAgo } from "@/lib/format";
import { Avatar, Badge, Card, EmptyState, PageHeader, cx } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Support chat" };

const TABS = [
  { key: "OPEN", label: "Open" },
  { key: "RESOLVED", label: "Resolved" },
  { key: "ALL", label: "All" },
] as const;

export default async function AdminSupportInbox({ searchParams }: PageProps<"/admin/support">) {
  await requirePermissionPage("support.chat");
  await connection();
  const sp = await searchParams;
  const tab = TABS.find((t) => t.key === str(sp, "status"))?.key ?? "OPEN";
  const chats = await listSupportConversations(tab === "ALL" ? undefined : tab);
  const waiting = chats.filter((c) => c.unread > 0).length;

  return (
    <div className="max-w-4xl">
      <PageHeader
        title="Support chat"
        description="Members (including accounts still waiting for approval) chat with the Looso team here. Replies notify the member."
        actions={waiting > 0 ? <Badge tone="warning">{waiting} waiting for a reply</Badge> : <Badge tone="success">All caught up</Badge>}
      />
      <nav aria-label="Filter chats" className="mb-4 inline-flex rounded-xl bg-canvas p-1 ring-1 ring-line">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={t.key === "OPEN" ? "/admin/support" : `/admin/support?status=${t.key}`}
            aria-current={tab === t.key ? "page" : undefined}
            className={cx("rounded-lg px-4 py-1.5 text-sm font-medium transition-colors", tab === t.key ? "bg-card text-ink shadow-sm" : "text-muted hover:text-ink")}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {chats.length === 0 ? (
        <EmptyState icon={<Headphones className="h-8 w-8" />} title="No support chats here" description="When a member writes to Looso Support, the conversation appears in this inbox." />
      ) : (
        <Card className="divide-y divide-line">
          {chats.map((c) => {
            const last = c.messages[0];
            const fromMember = last?.senderId === c.ownerId;
            return (
              <Link key={c.id} href={`/admin/support/${c.id}`} className={cx("flex items-center gap-3 p-4 transition-colors hover:bg-canvas", c.unread > 0 && "bg-gold-50/60")}>
                <Avatar name={c.owner?.fullName ?? "?"} src={fileUrl(c.owner?.profile?.avatarFileId)} size={44} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className={cx("truncate text-ink", c.unread ? "font-semibold" : "font-medium")}>{c.owner?.fullName ?? "Deleted member"}</p>
                    {c.lastMessageAt && <span className="shrink-0 text-xs text-muted">{timeAgo(c.lastMessageAt)}</span>}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    {c.owner?.roles.map((r) => <Badge key={r.role}>{humanize(r.role)}</Badge>)}
                    {c.owner && c.owner.status !== "ACTIVE" && <Badge tone="warning">{humanize(c.owner.status)}</Badge>}
                    {c.supportStatus === "RESOLVED" && <Badge tone="success">Resolved</Badge>}
                  </div>
                  <p className="mt-1 truncate text-sm text-muted">
                    {last ? (
                      <>
                        {fromMember ? "" : "Support: "}
                        {last.attachmentFileId && <ImageIcon className="mr-1 inline h-3.5 w-3.5" aria-label="Photo" />}
                        {last.body || (last.attachmentFileId ? "Photo" : "")}
                      </>
                    ) : (
                      "No messages yet"
                    )}
                  </p>
                </div>
                {c.unread > 0 && <span className="rounded-full bg-gold px-2 py-0.5 text-xs font-bold text-on-gold">{c.unread}</span>}
              </Link>
            );
          })}
        </Card>
      )}
    </div>
  );
}
