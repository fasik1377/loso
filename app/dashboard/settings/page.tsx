import type { Metadata } from "next";
import { requireActivePage } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { formatPhone } from "@/lib/phone";
import { formatDate, timeAgo } from "@/lib/format";
import { listSessions } from "@/lib/auth/session";
import { describeDevice } from "@/lib/domain/device";
import { isStaff } from "@/lib/domain/permissions";
import { revokeOtherSessionsAction, revokeSessionAction } from "@/lib/actions/auth";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { Laptop, Smartphone } from "lucide-react";
import { Alert, Badge, Card, CardBody, PageHeader } from "@/components/ui/primitives";
import { DeletionForm, NotificationPrefsForm, PasswordForm } from "./forms";

export const metadata: Metadata = { title: "Settings" };

const TYPES = [
  ["APPLICATION", "Job applications"],
  ["SERVICE_REQUEST", "Service requests"],
  ["MESSAGE", "New messages"],
  ["REVIEW", "Reviews"],
  ["JOB", "Job posts & moderation"],
  ["ADVERTISEMENT", "Advertisements"],
  ["ANNOUNCEMENT", "Looso announcements"],
] as const;

export default async function SettingsPage() {
  const user = await requireActivePage();
  const [prefs, full, sessions] = await Promise.all([
    db.notificationPreference.findMany({ where: { userId: user.id } }),
    db.user.findUniqueOrThrow({ where: { id: user.id }, select: { deletionRequestedAt: true, createdAt: true } }),
    listSessions(user.id),
  ]);
  const inApp = Object.fromEntries(TYPES.map(([t]) => [t, prefs.find((p) => p.type === t)?.inApp ?? true]));

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Settings" description={`Signed in as ${formatPhone(user.phone)} · member since ${formatDate(full.createdAt)}`} />
      <Card>
        <CardBody>
          <h2 className="font-semibold text-ink">Notifications</h2>
          <p className="mb-4 text-sm text-muted">
            Choose which in-app notifications you receive. Account and payment decisions are always delivered. SMS and email delivery are not configured yet.
          </p>
          <NotificationPrefsForm types={TYPES.map(([value, label]) => ({ value, label, checked: inApp[value]! }))} />
        </CardBody>
      </Card>
      <Card>
        <CardBody>
          <h2 className="font-semibold text-ink">Privacy</h2>
          <p className="mt-1 text-sm text-muted">Phone number visibility is set on your <a href="/dashboard/profile" className="text-brand underline">profile page</a>.</p>
        </CardBody>
      </Card>
      <Card>
        <CardBody>
          <h2 className="mb-4 font-semibold text-ink">Change password</h2>
          <PasswordForm />
          <p className="mt-3 text-xs text-muted">Changing your password signs you out on every other device.</p>
        </CardBody>
      </Card>
      <Card id="devices" className="scroll-mt-24">
        <CardBody>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold text-ink">Signed-in devices</h2>
              <p className="text-sm text-muted">
                {isStaff(user.roles)
                  ? "Admin sessions end after 2 hours without activity and 12 hours after signing in."
                  : "You stay signed in for up to 30 days of inactivity (90 days at most)."}{" "}
                Don&apos;t recognise a device? Sign it out and change your password.
              </p>
            </div>
            {sessions.length > 1 && (
              <ActionForm action={revokeOtherSessionsAction} className="space-y-1">
                <SubmitButton variant="outline" size="sm" pendingText="Signing out…">Sign out all other devices</SubmitButton>
              </ActionForm>
            )}
          </div>
          <ul className="mt-4 divide-y divide-line">
            {sessions.map((s) => {
              const current = s.id === user.sessionId;
              const mobile = /Android|iPhone|iPad/.test(s.userAgent ?? "");
              const Icon = mobile ? Smartphone : Laptop;
              return (
                <li key={s.id} className="flex flex-wrap items-center gap-3 py-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand"><Icon className="h-5 w-5" aria-hidden="true" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-ink">
                      {describeDevice(s.userAgent)} {current && <Badge tone="teal">This device</Badge>}
                    </p>
                    <p className="text-xs text-muted">
                      Signed in {formatDate(s.createdAt)} · last active {timeAgo(s.lastSeenAt)}
                      {s.ipAddress ? ` · network ${s.ipAddress.replace(/(\d+\.\d+)\.\d+\.\d+/, "$1.x.x")}` : ""}
                    </p>
                  </div>
                  {!current && (
                    <ActionForm action={revokeSessionAction} className="space-y-1">
                      <input type="hidden" name="id" value={s.id} />
                      <SubmitButton variant="ghost" size="sm" pendingText="Signing out…">Sign out</SubmitButton>
                    </ActionForm>
                  )}
                </li>
              );
            })}
          </ul>
        </CardBody>
      </Card>
      <Card>
        <CardBody>
          <h2 className="font-semibold text-danger">Delete account</h2>
          {full.deletionRequestedAt ? (
            <Alert tone="warning">You requested deletion on {formatDate(full.deletionRequestedAt)}. Our team will process it and contact you.</Alert>
          ) : (
            <>
              <p className="mb-4 text-sm text-muted">
                We will remove your profile and personal data. Payment, audit and safety records may be kept where the law or fraud prevention requires it.
              </p>
              <DeletionForm />
            </>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
