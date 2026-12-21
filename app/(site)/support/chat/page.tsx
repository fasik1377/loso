import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { ChevronLeft, Headphones, ShieldCheck } from "lucide-react";
import { requireUserPage } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { chatState, getMessages, getOrCreateSupportConversation } from "@/lib/services/messaging";
import { Card } from "@/components/ui/primitives";
import { SitePageSkeleton } from "@/components/layout/site-page-skeleton";
import { ChatWindow, type ChatPerson } from "@/components/chat/chat-window";

export const metadata: Metadata = { title: "Chat with Looso Support", robots: { index: false, follow: false } };

const QUICK_REPLIES = ["My account approval", "Registration fee payment", "Problem with a worker", "Problem with a job", "How do I…?"];

async function SupportChatContent() {
  await connection();
  // Any signed-in member, whatever the account status: pending members often need help most.
  const user = await requireUserPage();
  const id = await getOrCreateSupportConversation(user);
  const [messages, state, participants] = await Promise.all([
    getMessages(user, id),
    chatState(user, id),
    db.conversationParticipant.findMany({ where: { conversationId: id }, select: { userId: true, user: { select: { fullName: true } } } }),
  ]);
  const people: Record<string, ChatPerson> = Object.fromEntries(
    participants.map((p) => [p.userId, p.userId === user.id ? { name: p.user.fullName } : { name: "Looso Support", label: `Looso Support · ${p.user.fullName.split(" ")[0]}` }]),
  );

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <Link href="/support" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-brand">
        <ChevronLeft className="h-4 w-4" /> Support center
      </Link>
      <Card className="flex h-[calc(100vh-12rem)] min-h-[480px] flex-col overflow-hidden">
        <div className="flex items-center gap-3 border-b border-line bg-brand-deep px-4 py-3 text-white">
          <span className="relative flex h-11 w-11 items-center justify-center rounded-full bg-gold text-on-gold">
            <Headphones className="h-5 w-5" aria-hidden="true" />
            <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-teal ring-2 ring-brand-deep" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h1 className="font-semibold">Looso Support</h1>
            <p className="flex items-center gap-1 text-xs text-white/70">
              <ShieldCheck className="h-3.5 w-3.5 text-teal" aria-hidden="true" /> Our team answers here. You&apos;ll get a notification when we reply.
            </p>
          </div>
        </div>
        <ChatWindow
          conversationId={id}
          currentUserId={user.id}
          people={people}
          canReport={false}
          quickReplies={QUICK_REPLIES}
          placeholder="Ask the Looso team anything…"
          initialState={{ otherReadAt: state.otherReadAt?.toISOString() ?? null, typing: state.typing }}
          initial={messages.map((m) => ({ id: m.id, senderId: m.senderId, body: m.body, attachmentFileId: m.attachmentFileId, createdAt: m.createdAt.toISOString(), hidden: !!m.hiddenAt }))}
        />
      </Card>
      <p className="mt-3 text-center text-xs text-muted">Never share your password. Looso staff will never ask for it.</p>
    </div>
  );
}

export default function SupportChatPage() {
  return (
    <Suspense fallback={<SitePageSkeleton />}>
      <SupportChatContent />
    </Suspense>
  );
}
