import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { Banknote, CheckCircle2, Circle, IdCard, PartyPopper, Phone, Search, UserCheck, UserX } from "lucide-react";
import { requirePermissionPage } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma";
import { userCan } from "@/lib/domain/permissions";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS, paymentMethodLabel } from "@/lib/domain/payment-methods";
import { fileUrl } from "@/lib/services/files";
import { formatMoney } from "@/lib/money";
import { formatPhone } from "@/lib/phone";
import { humanize, timeAgo } from "@/lib/format";
import { str } from "@/lib/search-params";
import { approveMemberAction, denyMemberAction } from "@/lib/actions/user-admin";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { Badge, Card, CardBody, EmptyState, cx } from "@/components/ui/primitives";
import { FileLink, adminInput } from "@/components/admin/action-forms";

export const metadata: Metadata = { title: "New members" };

type StepState = "done" | "todo" | "waiting";

/** One clear place to approve or deny new workers and employers. */
export default async function ApprovalsPage({ searchParams }: PageProps<"/admin/approvals">) {
  const viewer = await requirePermissionPage("verifications.review");
  await connection(); // live queue
  const sp = await searchParams;
  const q = str(sp, "q")?.trim();
  const digits = q?.replace(/\D/g, "").replace(/^(251|0)/, "");
  const canConfirmPay = userCan(viewer, "payments.review");
  const now = new Date();

  const where: Prisma.UserWhereInput = {
    status: "PENDING",
    ...(q ? { OR: [{ fullName: { contains: q, mode: "insensitive" } }, ...(digits ? [{ phone: { contains: digits } }] : [])] } : {}),
  };
  const [members, total, recent] = await Promise.all([
    db.user.findMany({
      where,
      select: {
        id: true,
        fullName: true,
        phone: true,
        createdAt: true,
        roles: { select: { role: true } },
        profile: { select: { nationalIdSubmittedAt: true } },
        ownedCompanies: { select: { name: true }, take: 1 },
        registrationPayments: {
          select: { status: true, amountMinor: true, currency: true, transactions: { where: { status: "SUBMITTED" }, orderBy: { createdAt: "desc" }, take: 1, select: { method: true, createdAt: true } } },
        },
        verifications: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { status: true, documents: { select: { id: true, kind: true, fileId: true } } },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 60,
    }),
    db.user.count({ where }),
    db.user.findMany({
      where: { activatedAt: { not: null }, activatedById: { not: null }, roles: { some: { role: { in: ["WORKER", "EMPLOYER"] } } } },
      select: { id: true, fullName: true, activatedAt: true, roles: { select: { role: true } } },
      orderBy: { activatedAt: "desc" },
      take: 6,
    }),
  ]);

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-brand-deep px-6 py-6 text-white sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold sm:text-3xl">
              <UserCheck className="h-7 w-7 text-gold" aria-hidden="true" /> New members
            </h1>
            <p className="mt-1 max-w-xl text-sm text-white/80">
              Workers and employers waiting for you. Confirm their fee (cash or transfer), check their ID, then <strong className="text-gold">Approve</strong> or <strong>Deny</strong>.
            </p>
          </div>
          <p className="text-right">
            <span className="block text-4xl font-bold text-gold">{total}</span>
            <span className="text-xs text-white/70">waiting</span>
          </p>
        </div>
        <form method="get" className="mt-5 flex max-w-md gap-2" role="search">
          <label htmlFor="member-search" className="sr-only">Search by name or phone</label>
          <input id="member-search" name="q" defaultValue={q ?? ""} placeholder="Search name or phone, e.g. 0963…" className="w-full rounded-xl border-0 bg-white/95 px-3 py-2 text-sm text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-gold" />
          <button className="inline-flex items-center gap-1 rounded-xl bg-gold px-4 py-2 text-sm font-semibold text-on-gold">
            <Search className="h-4 w-4" aria-hidden="true" /> Find
          </button>
        </form>
        {q && (
          <Link href="/admin/approvals" className="mt-2 inline-block text-xs text-white/80 underline">
            Clear search
          </Link>
        )}
      </section>

      {members.length === 0 ? (
        <EmptyState
          icon={<PartyPopper className="h-8 w-8" />}
          title={q ? "Nobody waiting matches that search" : "All caught up!"}
          description={q ? "Check the spelling or the phone number." : "No one is waiting for approval. New sign-ups appear here right away."}
        />
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {members.map((m, i) => {
            const roles = m.roles.map((r) => r.role);
            const isWorker = roles.includes("WORKER");
            const pay = m.registrationPayments[0] ?? null;
            const reported = pay?.transactions[0] ?? null;
            const feePaid = !isWorker || !pay || pay.status === "VERIFIED" || pay.status === "WAIVED";
            const v = m.verifications[0] ?? null;
            const idApproved = v?.status === "APPROVED";
            const docsWaiting = v?.status === "SUBMITTED";
            const self = m.id === viewer.id;
            const fee: StepState = feePaid ? "done" : reported ? "waiting" : "todo";
            const id: StepState = idApproved ? "done" : docsWaiting ? "waiting" : "todo";
            return (
              <Card key={m.id} style={{ animationDelay: `${Math.min(i, 8) * 50}ms` }} className="animate-fade-up overflow-hidden">
                <CardBody className="space-y-4">
                  {/* Who */}
                  <div className="flex items-start gap-3">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-base font-bold text-brand" aria-hidden="true">
                      {m.fullName.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <Link href={`/admin/users/${m.id}`} className="block truncate text-lg font-semibold text-ink hover:text-brand">{m.fullName}</Link>
                      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
                        <a href={`tel:${m.phone}`} className="inline-flex items-center gap-1 font-medium text-brand hover:underline">
                          <Phone className="h-3.5 w-3.5" aria-hidden="true" /> {formatPhone(m.phone)}
                        </a>
                        <span>joined {timeAgo(m.createdAt, now)}</span>
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {roles.map((r) => <Badge key={r} tone="brand">{humanize(r)}</Badge>)}
                        {m.ownedCompanies[0] && <Badge>{m.ownedCompanies[0].name}</Badge>}
                      </div>
                    </div>
                  </div>

                  {/* Progress */}
                  <ol className="grid grid-cols-3 gap-2 text-xs">
                    <Step state={isWorker ? fee : "done"} icon={<Banknote className="h-4 w-4" />} title="Fee">
                      {!isWorker || !pay ? "No fee" : feePaid ? `${formatMoney(pay.amountMinor, pay.currency)} paid` : reported ? `Says paid: ${paymentMethodLabel(reported.method)}` : `${formatMoney(pay.amountMinor, pay.currency)} not confirmed`}
                    </Step>
                    <Step state={id} icon={<IdCard className="h-4 w-4" />} title="ID check">
                      {idApproved ? "Approved" : docsWaiting ? `${v!.documents.length} document(s) to look at` : m.profile?.nationalIdSubmittedAt ? "ID number saved, no photos" : "Nothing uploaded"}
                    </Step>
                    <Step state="todo" icon={<UserCheck className="h-4 w-4" />} title="Approve">Your decision</Step>
                  </ol>

                  {docsWaiting && v && (
                    <div className="flex flex-wrap gap-3 rounded-xl bg-canvas px-3 py-2 text-sm">
                      <span className="text-muted">Their documents:</span>
                      {v.documents.map((d) => <FileLink key={d.id} href={fileUrl(d.fileId)}>{humanize(d.kind)}</FileLink>)}
                    </div>
                  )}

                  {self ? (
                    <p className="text-sm text-muted">This is your own account.</p>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                      {/* Approve */}
                      <ActionForm action={approveMemberAction} className="space-y-3 rounded-2xl border border-teal/40 bg-teal-50/40 p-4">
                        <input type="hidden" name="id" value={m.id} />
                        {!feePaid && pay && (
                          canConfirmPay ? (
                            <label className="block text-sm">
                              <span className="mb-1 block font-medium text-ink">
                                They paid {formatMoney(pay.amountMinor, pay.currency)} by…
                              </span>
                              <select name="method" required defaultValue={PAYMENT_METHODS.find((x) => x === reported?.method) ?? ""} className={adminInput}>
                                <option value="" disabled>Choose…</option>
                                {PAYMENT_METHODS.map((x) => <option key={x} value={x}>{PAYMENT_METHOD_LABELS[x]}</option>)}
                              </select>
                            </label>
                          ) : (
                            <p className="text-sm text-muted">The fee must be confirmed by an admin who handles payments.</p>
                          )
                        )}
                        {!idApproved && (
                          <label className="flex items-start gap-2 text-sm text-ink">
                            <input type="checkbox" name="idInPerson" value="1" required={!docsWaiting} className="mt-0.5 h-4 w-4 accent-brand" />
                            <span>
                              I saw their National ID (or passport) in person
                              {docsWaiting && <span className="block text-xs text-muted">Not needed if their uploaded documents look right; approving also approves them.</span>}
                            </span>
                          </label>
                        )}
                        <input name="note" maxLength={500} placeholder="Note (optional)" className={adminInput} aria-label="Note (optional)" />
                        <SubmitButton variant="primary" pendingText="Approving…" className="w-full">
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Approve {m.fullName.split(" ")[0]}
                        </SubmitButton>
                      </ActionForm>

                      {/* Deny */}
                      <details className="group self-start rounded-2xl border border-line p-3 sm:w-44">
                        <summary className="flex cursor-pointer list-none items-center justify-center gap-1.5 text-sm font-semibold text-danger [&::-webkit-details-marker]:hidden">
                          <UserX className="h-4 w-4" aria-hidden="true" /> Deny…
                        </summary>
                        <ActionForm action={denyMemberAction} className="mt-3 space-y-2">
                          <input type="hidden" name="id" value={m.id} />
                          <textarea name="note" required minLength={3} maxLength={1000} rows={3} placeholder="Reason (they will see it)" className={adminInput} aria-label="Reason for denying" />
                          <SubmitButton variant="danger" size="sm" pendingText="Saving…" className="w-full">Deny</SubmitButton>
                        </ActionForm>
                      </details>
                    </div>
                  )}
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
      {total > members.length && <p className="text-sm text-muted">Showing the newest {members.length} of {total}. Search to find someone specific.</p>}

      {recent.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Recently approved</h2>
          <ul className="flex flex-wrap gap-2">
            {recent.map((r) => (
              <li key={r.id}>
                <Link href={`/admin/users/${r.id}`} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3 py-1 text-sm hover:border-brand">
                  <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-hidden="true" /> {r.fullName}
                  <span className="text-xs text-muted">· {timeAgo(r.activatedAt!, now)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Step({ state, icon, title, children }: { state: StepState; icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <li
      className={cx(
        "rounded-xl border p-2.5",
        state === "done" ? "border-success/40 bg-success/5" : state === "waiting" ? "border-gold/60 bg-gold-50" : "border-line bg-card",
      )}
    >
      <p className={cx("flex items-center gap-1 font-semibold", state === "done" ? "text-success" : state === "waiting" ? "text-gold-600" : "text-ink")}>
        {state === "done" ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : state === "waiting" ? <span aria-hidden="true">{icon}</span> : <Circle className="h-4 w-4 text-muted" aria-hidden="true" />}
        {title}
      </p>
      <p className="mt-0.5 leading-snug text-muted">{children}</p>
    </li>
  );
}
