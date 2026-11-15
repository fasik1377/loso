import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ChevronLeft, ExternalLink, Phone } from "lucide-react";
import { requirePermissionPage } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { chatAccess, chatState, getMessages } from "@/lib/services/messaging";
import { fileUrl } from "@/lib/services/files";
import { formatDate, humanize } from "@/lib/format";
import { setSupportStatusAction } from "@/lib/actions/admin";
import { Avatar, Badge, Card, CardBody } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/ui/status";
import { ActionButton } from "@/components/admin/action-forms";
import { ChatWindow, type ChatPerson } from "@/components/chat/chat-window";

export const metadata: Metadata = { title: "Support conversation" };

const STAFF_QUICK_REPLIES = [
  "Hello! How can we help you today?",
  "Thanks, we are checking this now.",
  "Your account is being reviewed by our team.",
  "Please upload a clear photo of your ID on the account status page.",
  "Is there anything else we can help with?",
];

export default async function AdminSupportChat({ params }: PageProps<"/admin/support/[id]">) {
  const viewer = await requirePermissionPage("support.chat");
  await connection();
  const { id } = await params;
  const access = await chatAccess(viewer, id).catch(() => null);
  if (!access || access.kind !== "SUPPORT") notFound();

  const [convo, messages, state] = await Promise.all([
    db.conversation.findUniqueOrThrow({ where: { id }, select: { ownerId: true, supportStatus: true, createdAt: true, participants: { select: { userId: true, user: { select: { fullName: true } } } } } }),
    getMessages(viewer, id),
    chatState(viewer, id),
  ]);
  const owner = convo.ownerId
    ? await db.user.findUnique({ where: { id: convo.ownerId }, select: { id: true, fullName: true, phone: true, email: true, status: true, createdAt: true, roles: { select: { role: true } }, profile: { select: { avatarFileId: true } } } })
    : null;
  // Staff see each colleague's name; the member is shown by name.
  const people: Record<string, ChatPerson> = Object.fromEntries(
    convo.participants.map((p) => [p.userId, p.userId === convo.ownerId ? { name: p.user.fullName } : { name: p.user.fullName, label: `Looso Support · ${p.user.fullName.split(" ")[0]}` }]),
  );
  people[viewer.id] = { name: viewer.fullName };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
      <div className="min-w-0">
        <Link href="/admin/support" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand">
          <ChevronLeft className="h-4 w-4" /> Support inbox
        </Link>
        <Card className="flex h-[calc(100vh-11rem)] min-h-[480px] flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <Avatar name={owner?.fullName ?? "?"} src={fileUrl(owner?.profile?.avatarFileId)} size={42} />
              <div className="min-w-0">
                <p className="truncate font-semibold text-ink">{owner?.fullName ?? "Deleted member"}</p>
                <p className="text-xs text-muted">You are replying as Looso Support</p>
              </div>
            </div>
            {convo.supportStatus === "RESOLVED" ? (
              <ActionButton action={setSupportStatusAction} fields={{ id, status: "OPEN" }} label="Reopen" />
            ) : (
              <ActionButton action={setSupportStatusAction} fields={{ id, status: "RESOLVED" }} label="Mark resolved" variant="primary" />
            )}
          </div>
          <ChatWindow
            conversationId={id}
            currentUserId={viewer.id}
            people={people}
            canReport={false}
            quickReplies={STAFF_QUICK_REPLIES}
            placeholder="Reply to the member…"
            initialState={{ otherReadAt: state.otherReadAt?.toISOString() ?? null, typing: state.typing }}
            initial={messages.map((m) => ({ id: m.id, senderId: m.senderId, body: m.body, attachmentFileId: m.attachmentFileId, createdAt: m.createdAt.toISOString(), hidden: !!m.hiddenAt }))}
          />
        </Card>
      </div>

      {owner && (
        <aside className="space-y-4 lg:pt-8">
          <Card>
            <CardBody className="space-y-3 text-sm">
              <h2 className="font-semibold text-ink">Member</h2>
              <div className="flex flex-wrap gap-1.5">
                {owner.roles.map((r) => <Badge key={r.role}>{humanize(r.role)}</Badge>)}
                <StatusBadge status={owner.status} />
              </div>
              <p className="flex items-center gap-2 text-ink">
                <Phone className="h-4 w-4 text-muted" aria-hidden="true" /> <a href={`tel:${owner.phone}`} className="hover:text-brand">{owner.phone}</a>
              </p>
              {owner.email && <p className="break-all text-muted">{owner.email}</p>}
              <p className="text-muted">Joined {formatDate(owner.createdAt)}</p>
              <Link href={`/admin/users/${owner.id}`} className="inline-flex items-center gap-1 font-semibold text-brand hover:underline">
                Open account <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </CardBody>
          </Card>
          <p className="px-1 text-xs text-muted">Never ask members for their password. Account decisions (approval, payments) are made on their account page and are audited.</p>
        </aside>
      )}
    </div>
  );
}
