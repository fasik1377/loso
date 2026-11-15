import "server-only";
import { db } from "@/lib/db";
import { AppError, conflict, forbidden, notFound } from "@/lib/errors";
import { notify } from "@/lib/notifications";
import { audit } from "@/lib/audit";
import { hasPermission } from "@/lib/domain/permissions";
import type { SessionUser } from "@/lib/auth/session";

/** How long a keystroke keeps the "typing…" indicator on. */
const TYPING_WINDOW_MS = 6_000;
const SUPPORT_LINK = "/support/chat";

const messageSelect = { id: true, senderId: true, body: true, attachmentFileId: true, hiddenAt: true, createdAt: true } as const;

/**
 * Conversations are created only through a legitimate relationship (service request or job
 * application) or by an active user contacting a public worker/employer profile.
 */
export async function ensureConversation(
  userIds: [string, string],
  link: { serviceRequestId?: string; jobApplicationId?: string } = {},
): Promise<string> {
  if (userIds[0] === userIds[1]) throw forbidden("You cannot message yourself.");
  if (link.serviceRequestId || link.jobApplicationId) {
    const existing = await db.conversation.findFirst({
      where: link.serviceRequestId ? { serviceRequestId: link.serviceRequestId } : { jobApplicationId: link.jobApplicationId },
    });
    if (existing) return existing.id;
  } else {
    const existing = await db.conversation.findFirst({
      where: {
        kind: "DIRECT",
        serviceRequestId: null,
        jobApplicationId: null,
        AND: userIds.map((userId) => ({ participants: { some: { userId } } })),
      },
    });
    if (existing) return existing.id;
  }
  const convo = await db.conversation.create({
    data: { ...link, kind: "DIRECT", participants: { create: userIds.map((userId) => ({ userId })) } },
  });
  return convo.id;
}

/** Direct contact from a profile page: only to active workers/employers. */
export async function startDirectConversation(user: SessionUser, otherUserId: string) {
  const other = await db.user.findUnique({ where: { id: otherUserId }, include: { roles: true } });
  if (!other || other.status !== "ACTIVE") throw notFound("This user is not available.");
  if (!other.roles.some((r) => r.role === "WORKER" || r.role === "EMPLOYER")) throw forbidden();
  return ensureConversation([user.id, other.id]);
}

// ─── Access ──────────────────────────────────────────────────────────────────

export interface ChatAccess {
  conversationId: string;
  kind: "DIRECT" | "SUPPORT";
  /** true when a staff member is answering a support chat they are not the owner of */
  asStaff: boolean;
  ownerId: string | null;
}

/**
 * Who may read/write a conversation:
 *  - participants of a direct chat, if their account is active;
 *  - the owner of a support chat, whatever their account status (pending members need help too);
 *  - staff with the support.chat permission, for any support chat.
 * Anyone else gets "not found" (no information leak).
 */
export async function chatAccess(user: SessionUser, conversationId: string): Promise<ChatAccess> {
  const convo = await db.conversation.findUnique({ where: { id: conversationId }, select: { id: true, kind: true, ownerId: true, participants: { select: { userId: true } } } });
  if (!convo) throw notFound("Conversation not found.");
  const kind = convo.kind === "SUPPORT" ? "SUPPORT" : "DIRECT";
  const participant = convo.participants.some((p) => p.userId === user.id);
  if (kind === "SUPPORT") {
    if (convo.ownerId === user.id) return { conversationId, kind, asStaff: false, ownerId: convo.ownerId };
    if (hasPermission(user.roles, "support.chat")) return { conversationId, kind, asStaff: true, ownerId: convo.ownerId };
    throw notFound("Conversation not found.");
  }
  if (!participant || user.status !== "ACTIVE") throw notFound("Conversation not found.");
  return { conversationId, kind, asStaff: false, ownerId: null };
}

// ─── Reading ─────────────────────────────────────────────────────────────────

export async function listConversations(userId: string, q?: string) {
  const convos = await db.conversation.findMany({
    where: {
      kind: "DIRECT",
      participants: { some: { userId } },
      ...(q ? { participants: { some: { user: { fullName: { contains: q, mode: "insensitive" } }, userId: { not: userId } } } } : {}),
    },
    include: {
      participants: { include: { user: { select: { id: true, fullName: true, profile: { select: { avatarFileId: true } }, roles: { select: { role: true } } } } } },
      messages: { orderBy: { createdAt: "desc" }, take: 1, select: messageSelect },
      serviceRequest: { select: { id: true, title: true } },
      jobApplication: { select: { id: true, job: { select: { title: true } } } },
    },
    orderBy: [{ lastMessageAt: "desc" }, { createdAt: "desc" }],
    take: 50,
  });
  return Promise.all(
    convos.map(async (c) => {
      const me = c.participants.find((p) => p.userId === userId)!;
      const other = c.participants.find((p) => p.userId !== userId);
      const unread = await db.message.count({
        where: { conversationId: c.id, senderId: { not: userId }, ...(me.lastReadAt ? { createdAt: { gt: me.lastReadAt } } : {}) },
      });
      return {
        id: c.id,
        other: other ? { id: other.user.id, fullName: other.user.fullName, avatarFileId: other.user.profile?.avatarFileId ?? null, isWorker: other.user.roles.some((r) => r.role === "WORKER") } : null,
        last: c.messages[0] ?? null,
        context: c.serviceRequest ? `Service: ${c.serviceRequest.title}` : c.jobApplication ? `Job: ${c.jobApplication.job.title}` : null,
        unread,
        typing: !!other?.typingAt && Date.now() - other.typingAt.getTime() < TYPING_WINDOW_MS,
      };
    }),
  );
}

/** Messages (optionally only newer than `after`) and marks them read for the viewer. */
export async function getMessages(user: SessionUser, conversationId: string, after?: Date) {
  const access = await chatAccess(user, conversationId);
  const messages = await db.message.findMany({
    where: { conversationId, ...(after ? { createdAt: { gt: after } } : {}) },
    orderBy: { createdAt: "asc" },
    take: 300,
    select: messageSelect,
  });
  const now = new Date();
  if (access.asStaff) await db.conversation.update({ where: { id: conversationId }, data: { staffLastReadAt: now } });
  else await db.conversationParticipant.updateMany({ where: { conversationId, userId: user.id }, data: { lastReadAt: now } });
  return messages.map((m) => ({ ...m, body: m.hiddenAt ? "This message was removed by a moderator." : m.body, attachmentFileId: m.hiddenAt ? null : m.attachmentFileId }));
}

/**
 * Live state for the chat window: when the other side last read the conversation (for "seen"
 * ticks) and whether they are typing. In support chats "the other side" is the staff team.
 */
export async function chatState(user: SessionUser, conversationId: string) {
  const access = await chatAccess(user, conversationId);
  const convo = await db.conversation.findUniqueOrThrow({ where: { id: conversationId }, select: { staffLastReadAt: true, ownerId: true, participants: { select: { userId: true, lastReadAt: true, typingAt: true } } } });
  const now = Date.now();
  const typingFresh = (d: Date | null) => !!d && now - d.getTime() < TYPING_WINDOW_MS;
  if (access.kind === "SUPPORT") {
    const owner = convo.participants.find((p) => p.userId === convo.ownerId);
    const staff = convo.participants.filter((p) => p.userId !== convo.ownerId);
    return access.asStaff
      ? { otherReadAt: owner?.lastReadAt ?? null, typing: typingFresh(owner?.typingAt ?? null) }
      : { otherReadAt: convo.staffLastReadAt, typing: staff.some((p) => typingFresh(p.typingAt)) };
  }
  const other = convo.participants.find((p) => p.userId !== user.id);
  return { otherReadAt: other?.lastReadAt ?? null, typing: typingFresh(other?.typingAt ?? null) };
}

/** Records a keystroke for the "typing…" indicator. */
export async function setTyping(user: SessionUser, conversationId: string) {
  const access = await chatAccess(user, conversationId);
  if (access.asStaff) await ensureStaffParticipant(conversationId, user.id);
  await db.conversationParticipant.updateMany({ where: { conversationId, userId: user.id }, data: { typingAt: new Date() } });
}

// ─── Sending ─────────────────────────────────────────────────────────────────

async function ensureStaffParticipant(conversationId: string, userId: string) {
  await db.conversationParticipant.upsert({
    where: { conversationId_userId: { conversationId, userId } },
    create: { conversationId, userId, lastReadAt: new Date() },
    update: {},
  });
}

/** Sends a text and/or photo. Works for direct chats, members writing to support, and staff replies. */
export async function sendMessage(user: SessionUser, conversationId: string, body: string, attachmentFileId: string | null = null) {
  if (!body.trim() && !attachmentFileId) throw new AppError("Write a message or attach a photo.");
  const access = await chatAccess(user, conversationId);
  if (access.asStaff) await ensureStaffParticipant(conversationId, user.id);
  const others = await db.conversationParticipant.findMany({ where: { conversationId, userId: { not: user.id } }, include: { user: { select: { status: true, roles: { select: { role: true } } } } } });
  if (access.kind === "DIRECT" && others.some((o) => o.user.status === "SUSPENDED")) throw forbidden("This user can no longer receive messages.");

  const now = new Date();
  const msg = await db.$transaction(async (tx) => {
    const m = await tx.message.create({ data: { conversationId, senderId: user.id, body: body.trim(), attachmentFileId }, select: messageSelect });
    await tx.conversation.update({
      where: { id: conversationId },
      data: {
        lastMessageAt: now,
        // A new message from the member reopens a resolved support chat; staff replies mark it read.
        ...(access.kind === "SUPPORT" ? (access.asStaff ? { staffLastReadAt: now } : { supportStatus: "OPEN" as const }) : {}),
      },
    });
    await tx.conversationParticipant.updateMany({ where: { conversationId, userId: user.id }, data: { lastReadAt: now, typingAt: null } });
    return m;
  });

  if (access.kind === "SUPPORT") {
    // Staff replies notify the member; member messages show up in the staff support inbox instead.
    if (access.asStaff && access.ownerId) await notifyOnce(access.ownerId, SUPPORT_LINK, "Looso Support replied to you");
  } else {
    for (const o of others) await notifyOnce(o.userId, `/dashboard/messages/${conversationId}`, `New message from ${user.fullName}`);
  }
  return msg;
}

/** One notification per unread burst: only notify if the recipient has read everything before this. */
async function notifyOnce(userId: string, link: string, title: string) {
  const pending = await db.notification.count({ where: { userId, type: "MESSAGE", readAt: null, link } });
  if (!pending) await notify({ userId, type: "MESSAGE", title, link });
}

export async function unreadMessageCount(userId: string): Promise<number> {
  const parts = await db.conversationParticipant.findMany({ where: { userId }, select: { conversationId: true, lastReadAt: true } });
  if (parts.length === 0) return 0;
  return db.message.count({
    where: {
      senderId: { not: userId },
      OR: parts.map((p) => ({ conversationId: p.conversationId, ...(p.lastReadAt ? { createdAt: { gt: p.lastReadAt } } : {}) })),
    },
  });
}

// ─── Support chat (members ↔ Looso staff) ────────────────────────────────────

/** The member's support conversation (one per member, reopened when they write again). */
export async function getOrCreateSupportConversation(user: SessionUser): Promise<string> {
  const existing = await db.conversation.findFirst({ where: { kind: "SUPPORT", ownerId: user.id }, orderBy: { createdAt: "desc" }, select: { id: true } });
  if (existing) return existing.id;
  const convo = await db.conversation.create({
    data: { kind: "SUPPORT", ownerId: user.id, supportStatus: "OPEN", participants: { create: [{ userId: user.id }] } },
  });
  return convo.id;
}

/** Support inbox for staff: newest activity first, with unread counts from the member's side. */
export async function listSupportConversations(status?: "OPEN" | "RESOLVED") {
  const convos = await db.conversation.findMany({
    where: { kind: "SUPPORT", ...(status ? { supportStatus: status } : {}), lastMessageAt: { not: null } },
    select: { id: true, ownerId: true, supportStatus: true, staffLastReadAt: true, lastMessageAt: true, messages: { orderBy: { createdAt: "desc" }, take: 1, select: messageSelect } },
    orderBy: { lastMessageAt: "desc" },
    take: 100,
  });
  const owners = await db.user.findMany({
    where: { id: { in: convos.map((c) => c.ownerId).filter((x): x is string => !!x) } },
    select: { id: true, fullName: true, phone: true, status: true, roles: { select: { role: true } }, profile: { select: { avatarFileId: true } } },
  });
  return Promise.all(
    convos.map(async (c) => ({
      ...c,
      owner: owners.find((o) => o.id === c.ownerId) ?? null,
      unread: c.ownerId
        ? await db.message.count({ where: { conversationId: c.id, senderId: c.ownerId, ...(c.staffLastReadAt ? { createdAt: { gt: c.staffLastReadAt } } : {}) } })
        : 0,
    })),
  );
}

/** Number of open support chats with unread member messages (admin dashboard queue). */
export async function supportWaitingCount(): Promise<number> {
  const open = await listSupportConversations("OPEN");
  return open.filter((c) => c.unread > 0).length;
}

export async function setSupportStatus(actor: SessionUser, conversationId: string, status: "OPEN" | "RESOLVED") {
  const access = await chatAccess(actor, conversationId);
  if (access.kind !== "SUPPORT" || !access.asStaff) throw forbidden();
  const convo = await db.conversation.findUniqueOrThrow({ where: { id: conversationId }, select: { supportStatus: true } });
  if (convo.supportStatus === status) throw conflict(`This chat is already ${status === "OPEN" ? "open" : "resolved"}.`);
  await db.conversation.update({ where: { id: conversationId }, data: { supportStatus: status, staffLastReadAt: new Date() } });
  await audit({ actorId: actor.id, action: status === "RESOLVED" ? "support.resolve" : "support.reopen", entityType: "Conversation", entityId: conversationId });
}
