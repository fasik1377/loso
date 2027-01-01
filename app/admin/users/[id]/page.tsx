import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermissionPage } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { MANAGED_STAFF_ROLES, STAFF_ROLES, userCan, type Permission } from "@/lib/domain/permissions";
import { STAGE_INFO, canActivate, deriveAccountStage, type AccountSnapshot } from "@/lib/domain/account";
import { fileUrl } from "@/lib/services/files";
import { nationalIdForStaff } from "@/lib/services/identity";
import { NATIONAL_ID_LABELS } from "@/lib/domain/national-id";
import { formatMoney, formatRange } from "@/lib/money";
import { paymentMethodLabel } from "@/lib/domain/payment-methods";
import { formatDate, formatDateTime, humanize } from "@/lib/format";
import {
  accountStatusAction,
  activateUserAction,
  issueResetLinkAction,
  staffRoleAction,
} from "@/lib/actions/admin";
import { Alert, Badge, Card, CardBody, PageHeader, Table } from "@/components/ui/primitives";
import { StatusBadge, Stars } from "@/components/ui/status";
import { ActionButton, FileLink, ReasonForm, SectionTitle, adminInput } from "@/components/admin/action-forms";
import { RecordPaymentForm } from "@/components/admin/user-admin-forms";
import { StaffActionForm } from "@/components/admin/staff-forms";
import { adminResetPasswordAction, adminUpdateDetailsAction, deleteUserAction, setOffersServicesAction, signOutEverywhereAction, unlockUserAction } from "@/lib/actions/user-admin";
import { VISIBILITY_GAP_TEXT, workerVisibility } from "@/lib/domain/worker-visibility";

export const metadata: Metadata = { title: "User details" };

const STAGE_TONE = { neutral: "neutral", warning: "warning", success: "success", danger: "danger" } as const;

export default async function AdminUserDetailPage({ params }: PageProps<"/admin/users/[id]">) {
  const viewer = await requirePermissionPage("users.view");
  const can = (p: Permission) => userCan(viewer, p);
  const { id } = await params;

  const user = await db.user.findUnique({
    where: { id },
    include: {
      roles: true,
      activatedBy: { select: { id: true, fullName: true } },
      registeredBy: { select: { id: true, fullName: true } },
      profile: { include: { location: true } },
      registrationPayments: {
        include: { reviewedBy: { select: { fullName: true } }, transactions: { orderBy: { createdAt: "desc" } } },
      },
      verifications: {
        orderBy: { createdAt: "desc" },
        include: {
          company: { select: { id: true, name: true } },
          reviewedBy: { select: { fullName: true } },
          documents: { include: { file: { select: { originalName: true } } } },
        },
      },
      workerProfile: {
        include: {
          services: { include: { category: { select: { name: true } } }, orderBy: { createdAt: "asc" } },
          skills: { include: { skill: { select: { name: true } } } },
        },
      },
      employerProfile: true,
      ownedCompanies: { select: { id: true, name: true, status: true, statusReason: true, createdAt: true, _count: { select: { jobs: true } } } },
    },
  });
  if (!user) notFound();

  const roles = user.roles.map((r) => r.role);
  const payment = user.registrationPayments[0] ?? null;
  const personalVerification = user.verifications.find((v) => v.companyId === null) ?? null;
  const snapshot: AccountSnapshot = {
    status: user.status,
    roles,
    payment: payment ? { status: payment.status } : null,
    verification: personalVerification ? { status: personalVerification.status } : null,
  };
  const stage = STAGE_INFO[deriveAccountStage(snapshot)];
  const activation = canActivate(snapshot);
  const isSelf = user.id === viewer.id;
  const targetIsStaff = roles.some((r) => STAFF_ROLES.includes(r));
  const viewerIsSuper = viewer.roles.includes("SUPER_ADMIN");
  const canManageTarget = !isSelf && !roles.includes("SUPER_ADMIN") && (!targetIsStaff || viewerIsSuper);

  // Names of the staff who reviewed individual transactions (no relation on the model).
  const verifierIds = [...new Set((payment?.transactions ?? []).map((t) => t.verifiedById).filter((x): x is string => !!x))];
  const showAudit = can("audit.view");
  // National ID and private documents: only for staff who verify identities (each view is audited).
  const canVerify = can("verifications.review");
  const [nationalId, documents] = canVerify
    ? await Promise.all([nationalIdForStaff(viewer, user.id), db.profileDocument.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" } })])
    : [null, []];
  const [verifiers, auditEntries] = await Promise.all([
    verifierIds.length ? db.user.findMany({ where: { id: { in: verifierIds } }, select: { id: true, fullName: true } }) : Promise.resolve([]),
    showAudit
      ? db.auditLog.findMany({
          where: {
            OR: [
              { entityType: "User", entityId: user.id },
              { entityType: "RegistrationPayment", entityId: { in: user.registrationPayments.map((p) => p.id) } },
              { entityType: "VerificationSubmission", entityId: { in: user.verifications.map((v) => v.id) } },
            ],
          },
          include: { actor: { select: { fullName: true } } },
          orderBy: { createdAt: "desc" },
          take: 20,
        })
      : Promise.resolve([]),
  ]);
  const verifierName = new Map(verifiers.map((v) => [v.id, v.fullName]));
  const wp = user.workerProfile;

  return (
    <div>
      <PageHeader
        title={user.fullName}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span>{user.phone}</span>
            {user.email && <span>· {user.email}</span>}
            {user.isDemo && <Badge tone="warning">Demo</Badge>}
          </span>
        }
        actions={<Link href="/admin/users" className="text-sm text-brand hover:underline">← All users</Link>}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardBody>
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <Item label="Account status">
                <StatusBadge status={user.status} />
                {user.statusReason && <p className="mt-1 text-xs text-muted">Reason: {user.statusReason}</p>}
              </Item>
              <Item label="Derived stage">
                <Badge tone={STAGE_TONE[stage.tone]}>{stage.label}</Badge>
              </Item>
              <Item label="Roles">
                <div className="flex flex-wrap gap-1">{roles.map((r) => <Badge key={r} tone="brand">{humanize(r)}</Badge>)}</div>
              </Item>
              <Item label="Registered">
                {formatDateTime(user.createdAt)}
                {user.registeredBy ? (
                  <span className="text-muted">
                    {" "}by <Link href={`/admin/users?by=${user.registeredBy.id}`} className="text-brand hover:underline">{user.registeredBy.fullName}</Link>
                  </span>
                ) : (
                  <span className="text-muted"> (signed up themselves)</span>
                )}
              </Item>
              <Item label="Activated">
                {user.activatedAt ? (
                  <>
                    {formatDateTime(user.activatedAt)}
                    {user.activatedBy && <span className="text-muted"> by {user.activatedBy.fullName}</span>}
                  </>
                ) : "—"}
              </Item>
              <Item label="Last sign-in">{formatDateTime(user.lastLoginAt)}</Item>
              <Item label="Location">{user.profile?.location?.name ?? "—"}</Item>
              <Item label="Deletion requested">{user.deletionRequestedAt ? formatDateTime(user.deletionRequestedAt) : "No"}</Item>
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-4">
            <h2 className="font-semibold text-ink">Actions</h2>
            {isSelf && <p className="text-sm text-muted">You cannot change your own account here.</p>}

            {!isSelf && user.status === "PENDING" && can("verifications.review") && (
              <div className="space-y-2">
                {activation.ok ? (
                  <ActionButton action={activateUserAction} fields={{ id: user.id }} label="Activate account" variant="primary" />
                ) : (
                  <p className="text-xs text-muted">Cannot activate yet: {activation.reason}</p>
                )}
                <div>
                  <ReasonForm action={accountStatusAction} fields={{ id: user.id, action: "reject" }} label="Reject registration" />
                </div>
              </div>
            )}

            {canManageTarget && can("users.manage") && (
              <div className="flex flex-wrap gap-2">
                {(user.status === "ACTIVE" || user.status === "PENDING") && (
                  <ReasonForm action={accountStatusAction} fields={{ id: user.id, action: "suspend" }} label="Ban (suspend)" />
                )}
                {user.status === "SUSPENDED" && (
                  <ActionButton action={accountStatusAction} fields={{ id: user.id, action: "reactivate" }} label="Lift ban (reactivate)" variant="primary" />
                )}
              </div>
            )}

            {canManageTarget && can("users.manage") && (
              <div className="space-y-3 border-t border-line pt-4">
                <p className="text-sm font-medium text-ink">Sign-in &amp; password</p>
                <div className="flex flex-wrap gap-2">
                  <ActionButton action={signOutEverywhereAction} fields={{ id: user.id }} label="Sign out everywhere" />
                  {(user.failedLogins > 0 || user.lockedUntil) && <ActionButton action={unlockUserAction} fields={{ id: user.id }} label="Unlock sign-in" />}
                </div>
                <details className="rounded-lg border border-line p-3">
                  <summary className="cursor-pointer text-sm font-semibold text-brand">Change password…</summary>
                  <div className="mt-3">
                    <p className="mb-3 text-xs text-muted">Creates a temporary password shown once. They are signed out everywhere and must choose a new password when they sign in.</p>
                    <StaffActionForm action={adminResetPasswordAction} submitLabel="Set temporary password" hidden={{ id: user.id, name: user.fullName, phone: user.phone }} />
                  </div>
                </details>
                <div>
                  <ActionButton action={issueResetLinkAction} fields={{ id: user.id }} label="Issue password reset link" />
                  <p className="mt-1 text-xs text-muted">Only share passwords or links after confirming the person&apos;s identity.</p>
                </div>
                <details className="rounded-lg border border-line p-3">
                  <summary className="cursor-pointer text-sm font-semibold text-brand">Edit name, phone or email…</summary>
                  <div className="mt-3">
                    <StaffActionForm action={adminUpdateDetailsAction} submitLabel="Save details" hidden={{ id: user.id }}>
                      <label className="block text-sm"><span className="mb-1 block font-medium text-ink">Full name</span><input name="fullName" defaultValue={user.fullName} required minLength={2} maxLength={100} className={adminInput} /></label>
                      <label className="block text-sm"><span className="mb-1 block font-medium text-ink">Phone</span><input name="phone" defaultValue={user.phone} required className={adminInput} /></label>
                      <label className="block text-sm"><span className="mb-1 block font-medium text-ink">Email (optional)</span><input name="email" type="email" defaultValue={user.email ?? ""} className={adminInput} /></label>
                    </StaffActionForm>
                  </div>
                </details>
              </div>
            )}

            {canManageTarget && can("users.delete") && (
              <details className="rounded-lg border border-danger/40 p-3">
                <summary className="cursor-pointer text-sm font-semibold text-danger">Delete account permanently…</summary>
                <div className="mt-3">
                  <p className="mb-3 text-xs text-muted">Removes the account and all of its data: profile, services, requests, reviews, messages and payment records. This cannot be undone. To keep the records, ban the account instead.</p>
                  <StaffActionForm action={deleteUserAction} submitLabel="Delete permanently" variant="danger" hidden={{ id: user.id }} confirmText={`Permanently delete ${user.fullName}? This cannot be undone.`}>
                    <label className="block text-sm"><span className="mb-1 block font-medium text-ink">Reason (kept in the audit log)</span><input name="reason" required minLength={5} maxLength={500} className={adminInput} /></label>
                    <label className="block text-sm"><span className="mb-1 block font-medium text-ink">Type DELETE to confirm</span><input name="typed" required autoComplete="off" className={adminInput} /></label>
                  </StaffActionForm>
                </div>
              </details>
            )}

            {!isSelf && can("roles.manage") && !roles.includes("SUPER_ADMIN") && (
              <div className="border-t border-line pt-4">
                <p className="mb-2 text-sm font-medium text-ink">Staff roles</p>
                <div className="flex flex-wrap gap-2">
                  {MANAGED_STAFF_ROLES.map((role) =>
                    roles.includes(role) ? (
                      <ActionButton key={role} action={staffRoleAction} fields={{ id: user.id, role, grant: "0" }} label={`Revoke ${humanize(role)}`} />
                    ) : (
                      <ActionButton key={role} action={staffRoleAction} fields={{ id: user.id, role, grant: "1" }} label={`Grant ${humanize(role)}`} />
                    ),
                  )}
                </div>
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      <SectionTitle title="Registration payment" description="Payment confirmation is a separate check from identity verification." />
      {!payment ? (
        <p className="text-sm text-muted">No registration fee applies to this account.</p>
      ) : (
        <Card>
          <CardBody className="space-y-4">
            <dl className="grid gap-4 text-sm sm:grid-cols-4">
              <Item label="Amount">{formatMoney(payment.amountMinor, payment.currency)}</Item>
              <Item label="Status"><StatusBadge status={payment.status} /></Item>
              <Item label="Receipt no.">{payment.receiptNumber ? <span className="font-mono">{payment.receiptNumber}</span> : "—"}</Item>
              <Item label="Reviewed">
                {payment.reviewedAt ? `${formatDateTime(payment.reviewedAt)}${payment.reviewedBy ? ` by ${payment.reviewedBy.fullName}` : ""}` : "—"}
              </Item>
            </dl>
            {payment.reviewNote && <Alert tone={payment.status === "VERIFIED" ? "neutral" : "warning"} title="Review note">{payment.reviewNote}</Alert>}
            {can("payments.review") && !isSelf && payment.status !== "VERIFIED" && payment.status !== "WAIVED" && (
              <div className="max-w-md rounded-xl border border-teal/40 bg-teal-50/40 p-4">
                <RecordPaymentForm
                  userId={user.id}
                  amount={formatMoney(payment.amountMinor, payment.currency)}
                  canActivate={can("verifications.review") && user.status === "PENDING"}
                  defaultMethod={payment.transactions.find((t) => t.status === "SUBMITTED")?.method}
                />
              </div>
            )}
            {payment.transactions.length > 0 && (
              <Table>
                <thead>
                  <tr>
                    <th>Submitted</th>
                    <th>Method</th>
                    <th>Reference</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Proof</th>
                    <th>Reviewed by</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {payment.transactions.map((t) => (
                    <tr key={t.id}>
                      <td className="whitespace-nowrap">{formatDateTime(t.createdAt)}</td>
                      <td>{paymentMethodLabel(t.method ?? t.provider)}</td>
                      <td className="font-mono text-xs">{t.providerReference ?? "—"}</td>
                      <td className="whitespace-nowrap">{formatMoney(t.amountMinor, t.currency)}</td>
                      <td>
                        <StatusBadge status={t.status} />
                        {t.failureReason && <p className="mt-1 text-xs text-muted">{t.failureReason}</p>}
                      </td>
                      <td><FileLink href={fileUrl(t.proofFileId)}>View proof</FileLink></td>
                      <td>{t.verifiedById ? (verifierName.get(t.verifiedById) ?? "Staff") : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </CardBody>
        </Card>
      )}

      {canVerify && (
        <>
          <SectionTitle title="National ID & documents" description="Private. Your viewing is recorded in the audit log." />
          <Card>
            <CardBody className="space-y-3 text-sm">
              {nationalId ? (
                <dl className="grid gap-2 sm:grid-cols-[10rem_1fr]">
                  <dt className="text-muted">ID type</dt>
                  <dd className="font-medium text-ink">{NATIONAL_ID_LABELS[nationalId.type]}</dd>
                  <dt className="text-muted">ID number</dt>
                  <dd className="font-mono font-semibold tracking-wider text-ink">{nationalId.number}</dd>
                  <dt className="text-muted">Saved</dt>
                  <dd className="text-ink">{formatDateTime(nationalId.submittedAt)}</dd>
                  <dt className="text-muted">Photos</dt>
                  <dd className="flex flex-wrap gap-3">
                    <FileLink href={fileUrl(nationalId.frontFileId)}>Front / photo page</FileLink>
                    {nationalId.backFileId && <FileLink href={fileUrl(nationalId.backFileId)}>Back</FileLink>}
                  </dd>
                </dl>
              ) : (
                <p className="text-muted">No National ID saved yet. This member can&apos;t build a profile until they add one.</p>
              )}
              {documents.length > 0 && (
                <div className="border-t border-line pt-3">
                  <p className="mb-2 font-medium text-ink">Profile documents</p>
                  <ul className="space-y-1">
                    {documents.map((d) => (
                      <li key={d.id}>
                        <FileLink href={fileUrl(d.fileId)}>{d.title}</FileLink> <span className="text-xs text-muted">· {humanize(d.kind)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </CardBody>
          </Card>
        </>
      )}

      <SectionTitle title="Verification submissions" />
      {user.verifications.length === 0 ? (
        <p className="text-sm text-muted">No verification submissions.</p>
      ) : (
        <div className="space-y-3">
          {user.verifications.map((v) => (
            <Card key={v.id}>
              <CardBody className="space-y-2 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={v.status} />
                  <span className="font-medium text-ink">{v.company ? `Company: ${v.company.name}` : "Personal identity"}</span>
                  <span className="text-muted">· submitted {formatDateTime(v.createdAt)}</span>
                  {v.reviewedAt && <span className="text-muted">· reviewed {formatDateTime(v.reviewedAt)}{v.reviewedBy ? ` by ${v.reviewedBy.fullName}` : ""}</span>}
                </div>
                {v.applicantNote && <p className="text-muted">Applicant note: {v.applicantNote}</p>}
                {v.reviewerNote && <p className="text-muted">Reviewer note: {v.reviewerNote}</p>}
                {can("verifications.review") ? (
                  <ul className="flex flex-wrap gap-3">
                    {v.documents.map((d) => (
                      <li key={d.id}>
                        <FileLink href={fileUrl(d.fileId)}>{humanize(d.kind)} · {d.file.originalName}</FileLink>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-muted">{v.documents.length} document(s) — visible to verification reviewers.</p>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      {wp && (
        <>
          <SectionTitle title="Worker profile" actions={<Link href={`/workers/${user.id}`} className="text-sm text-brand hover:underline">Public profile →</Link>} />
          <Card>
            <CardBody className="space-y-3 text-sm">
              {(() => {
                const listing = workerVisibility({ status: user.status, offersServices: wp.offersServices, nationalIdSubmittedAt: user.profile?.nationalIdSubmittedAt });
                return listing.visible ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-success/40 bg-success/5 px-3 py-2">
                    <p className="font-medium text-success">Visible to customers: shown in the worker lists and search.</p>
                    {canManageTarget && userCan(viewer, "users.manage") && (
                      <ActionButton action={setOffersServicesAction} fields={{ id: user.id, on: "0" }} label="Remove from customer listings" />
                    )}
                  </div>
                ) : (
                  <div className="space-y-2 rounded-xl border border-gold/60 bg-gold-50 px-3 py-2">
                    <p className="font-medium text-ink">Not visible to customers, because {listing.gaps.map((g) => VISIBILITY_GAP_TEXT[g].admin).join(" and ")}.</p>
                    {listing.gaps.includes("not_offering_services") && canManageTarget && userCan(viewer, "users.manage") && (
                      <ActionButton action={setOffersServicesAction} fields={{ id: user.id, on: "1" }} label="List for customers (turn on “Offers services”)" variant="primary" />
                    )}
                  </div>
                );
              })()}
              {wp.headline && <p className="font-medium text-ink">{wp.headline}</p>}
              <dl className="grid gap-4 sm:grid-cols-4">
                <Item label="Availability"><StatusBadge status={wp.availability} /></Item>
                <Item label="Experience">{wp.yearsExperience != null ? `${wp.yearsExperience} years` : "—"}</Item>
                <Item label="Rating">
                  {wp.ratingCount > 0 && wp.ratingAverage != null ? (
                    <span className="inline-flex items-center gap-1">
                      <Stars value={Math.round(Number(wp.ratingAverage))} /> {Number(wp.ratingAverage).toFixed(1)} ({wp.ratingCount})
                    </span>
                  ) : "No reviews"}
                </Item>
                <Item label="Completed services">{wp.completedCount}</Item>
                <Item label="Seeks jobs">{wp.seeksJobs ? "Yes" : "No"}</Item>
                <Item label="Offers services">{wp.offersServices ? "Yes" : "No"}</Item>
                <Item label="Pricing">{formatRange(wp.priceMinMinor, wp.priceMaxMinor, wp.currency) ?? humanize(wp.pricingMethod)}</Item>
              </dl>
              {wp.services.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-muted">Services</p>
                  <ul className="mt-1 flex flex-wrap gap-1">
                    {wp.services.map((s) => (
                      <li key={s.id}><Badge tone={s.active ? "brand" : "neutral"}>{s.category.name}: {s.title}</Badge></li>
                    ))}
                  </ul>
                </div>
              )}
              {wp.skills.length > 0 && (
                <p className="text-xs text-muted">Skills: {wp.skills.map((s) => s.skill.name).join(", ")}</p>
              )}
            </CardBody>
          </Card>
        </>
      )}

      {(user.employerProfile || user.ownedCompanies.length > 0) && (
        <>
          <SectionTitle title="Employer" description={user.employerProfile ? `${humanize(user.employerProfile.employerType)} employer${user.employerProfile.positionTitle ? ` · ${user.employerProfile.positionTitle}` : ""}` : undefined} />
          {user.ownedCompanies.length === 0 ? (
            <p className="text-sm text-muted">No company created yet.</p>
          ) : (
            <Table>
              <thead>
                <tr><th>Company</th><th>Status</th><th>Jobs</th><th>Created</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {user.ownedCompanies.map((c) => (
                  <tr key={c.id}>
                    <td><Link href={`/companies/${c.id}`} className="font-medium text-brand hover:underline">{c.name}</Link></td>
                    <td>
                      <StatusBadge status={c.status} />
                      {c.statusReason && <p className="mt-1 text-xs text-muted">{c.statusReason}</p>}
                    </td>
                    <td>{c._count.jobs}</td>
                    <td className="whitespace-nowrap">{formatDate(c.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </>
      )}

      {showAudit && (
        <>
          <SectionTitle
            title="Recent activity"
            actions={<Link href={`/admin/audit-logs?entityId=${user.id}`} className="text-sm text-brand hover:underline">Full audit log →</Link>}
          />
          {auditEntries.length === 0 ? (
            <p className="text-sm text-muted">No audit entries yet.</p>
          ) : (
            <Table>
              <thead>
                <tr><th>When</th><th>Actor</th><th>Action</th><th>Entity</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {auditEntries.map((a) => (
                  <tr key={a.id}>
                    <td className="whitespace-nowrap">{formatDateTime(a.createdAt)}</td>
                    <td>{a.actor?.fullName ?? "System"}</td>
                    <td className="font-mono text-xs">{a.action}</td>
                    <td className="text-xs text-muted">{a.entityType}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </>
      )}
    </div>
  );
}

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium text-muted">{label}</dt>
      <dd className="mt-1 text-ink">{children}</dd>
    </div>
  );
}
