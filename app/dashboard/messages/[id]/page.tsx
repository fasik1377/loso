import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Briefcase, ChevronLeft, Wrench } from "lucide-react";
import { requireActivePage } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { chatState, getMessages } from "@/lib/services/messaging";
import { fileUrl } from "@/lib/services/files";
import { Avatar, Card } from "@/components/ui/primitives";
import { ChatWindow } from "@/components/chat/chat-window";

export const metadata: Metadata = { title: "Conversation" };

const QUICK_REPLIES = ["Hello! 👋", "Are you available?", "What is your price?", "When can you start?", "I'm on my way", "Thank you!"];

export default async function ConversationPage({ params }: PageProps<"/dashboard/messages/[id]">) {
  const user = await requireActivePage();
  const { id } = await params;
  // Membership check: non-participants get a 404 (no information leak).
  const convo = await db.conversation.findFirst({
    where: { id, kind: "DIRECT", participants: { some: { userId: user.id } } },
    include: {
      participants: { include: { user: { select: { id: true, fullName: true, profile: { select: { avatarFileId: true } }, roles: { select: { role: true } } } } } },
      serviceRequest: { select: { id: true, title: true } },
      jobApplication: { select: { id: true, jobId: true, job: { select: { title: true } } } },
    },
  });
  if (!convo) notFound();
  const [messages, state] = await Promise.all([getMessages(user, id), chatState(user, id)]);
  const other = convo.participants.find((p) => p.userId !== user.id)?.user;
  const isWorker = other?.roles.some((r) => r.role === "WORKER");
  const people = Object.fromEntries(convo.participants.map((p) => [p.userId, { name: p.user.fullName }]));

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/dashboard/messages" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand">
        <ChevronLeft className="h-4 w-4" /> All messages
      </Link>
      <Card className="flex h-[calc(100vh-11rem)] min-h-[460px] flex-col overflow-hidden">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <Avatar name={other?.fullName ?? "?"} src={fileUrl(other?.profile?.avatarFileId)} size={42} />
          <div className="min-w-0">
            <p className="truncate font-semibold text-ink">
              {other ? (isWorker ? <Link href={`/workers/${other.id}`} className="hover:text-brand">{other.fullName}</Link> : other.fullName) : "Conversation"}
            </p>
            {convo.serviceRequest && (
              <Link href={`/dashboard/service-requests/${convo.serviceRequest.id}`} className="inline-flex items-center gap-1 text-xs text-teal-700 hover:underline">
                <Wrench className="h-3 w-3" aria-hidden="true" /> {convo.serviceRequest.title}
              </Link>
            )}
            {convo.jobApplication && (
              <Link href={`/jobs/${convo.jobApplication.jobId}`} className="inline-flex items-center gap-1 text-xs text-teal-700 hover:underline">
                <Briefcase className="h-3 w-3" aria-hidden="true" /> {convo.jobApplication.job.title}
              </Link>
            )}
          </div>
        </div>
        <ChatWindow
          conversationId={id}
          currentUserId={user.id}
          people={people}
          quickReplies={QUICK_REPLIES}
          initialState={{ otherReadAt: state.otherReadAt?.toISOString() ?? null, typing: state.typing }}
          initial={messages.map((m) => ({ id: m.id, senderId: m.senderId, body: m.body, attachmentFileId: m.attachmentFileId, createdAt: m.createdAt.toISOString(), hidden: !!m.hiddenAt }))}
        />
      </Card>
    </div>
  );
}
