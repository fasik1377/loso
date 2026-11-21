import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { userCan } from "@/lib/domain/permissions";
import { supportWaitingCount, unreadMessageCount } from "@/lib/services/messaging";
import { countNewLeads } from "@/lib/services/leads";

const zero = Promise.resolve(0);

/** Badge counts for the dashboard shell (polled). Staff also get their work queues, by privilege. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.status !== "ACTIVE") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const can = (p: Parameters<typeof userCan>[1]) => userCan(user, p);
  const [notifications, messages, leads, pendingUsers, payments, verifications, support, reports, jobPlans] = await Promise.all([
    db.notification.count({ where: { userId: user.id, readAt: null } }),
    unreadMessageCount(user.id),
    user.roles.includes("WORKER") ? countNewLeads(user.id) : zero,
    can("verifications.review") ? db.user.count({ where: { status: "PENDING" } }) : zero,
    can("payments.review") ? db.registrationPayment.count({ where: { status: "UNDER_REVIEW" } }) : zero,
    can("verifications.review") ? db.verificationSubmission.count({ where: { status: "SUBMITTED" } }) : zero,
    can("support.chat") ? supportWaitingCount() : zero,
    can("reports.handle") ? db.report.count({ where: { status: "OPEN" } }) : zero,
    can("payments.review") ? db.jobPostingPlan.count({ where: { status: "UNDER_REVIEW" } }) : zero,
  ]);
  return NextResponse.json(
    { notifications, messages, leads, pendingUsers, payments, verifications, support, reports, jobPlans },
    { headers: { "Cache-Control": "no-store" } },
  );
}
