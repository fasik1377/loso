import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { CheckCircle2, PartyPopper, Phone, Search, UserCheck } from "lucide-react";
import { requirePermissionPage } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma";
import { userCan } from "@/lib/domain/permissions";
import { paymentMethodLabel } from "@/lib/domain/payment-methods";
import { fileUrl } from "@/lib/services/files";
import { formatMoney } from "@/lib/money";
import { formatPhone } from "@/lib/phone";
import { humanize, timeAgo } from "@/lib/format";
import { str } from "@/lib/search-params";
import { Badge, Card, CardBody, EmptyState } from "@/components/ui/primitives";
import { MemberSteps, type StepState } from "@/components/admin/member-steps";

export const metadata: Metadata = { title: "New members" };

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
        workerProfile: { select: { portfolio: { select: { id: true, title: true, fileId: true }, orderBy: { createdAt: "desc" }, take: 8 } } },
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

                  {(m.workerProfile?.portfolio.length ?? 0) > 0 && (
                    <div>
                      <p className="mb-1.5 text-xs font-medium text-muted">Photos of their work</p>
                      <ul className="flex gap-2 overflow-x-auto pb-1">
                        {m.workerProfile!.portfolio.map((p) => (
                          <li key={p.id} className="shrink-0">
                            <a href={fileUrl(p.fileId) ?? "#"} target="_blank" rel="noopener noreferrer" title={p.title}>
                              {/* eslint-disable-next-line @next/next/no-img-element -- authorized file route */}
                              <img src={fileUrl(p.fileId)!} alt={p.title} className="h-16 w-16 rounded-lg border border-line object-cover transition-transform hover:scale-105" loading="lazy" />
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {self ? (
                    <p className="text-sm text-muted">This is your own account.</p>
                  ) : (
                    <MemberSteps
                      userId={m.id}
                      firstName={m.fullName.split(" ")[0]}
                      fee={{
                        state: isWorker ? fee : "done",
                        summary: !isWorker || !pay ? "No fee" : feePaid ? `${formatMoney(pay.amountMinor, pay.currency)} paid` : reported ? `Says paid: ${paymentMethodLabel(reported.method)}` : `${formatMoney(pay.amountMinor, pay.currency)} not confirmed`,
                        due: isWorker && !!pay,
                        amount: pay ? formatMoney(pay.amountMinor, pay.currency) : null,
                        reportedMethod: reported?.method ?? null,
                        canConfirm: canConfirmPay,
                      }}
                      identity={{
                        state: id,
                        summary: idApproved ? "Approved" : docsWaiting ? `${v!.documents.length} document(s) to look at` : m.profile?.nationalIdSubmittedAt ? "ID number saved, no photos" : "Nothing uploaded",
                        docsWaiting,
                        docs: docsWaiting && v ? v.documents.map((d) => ({ id: d.id, label: humanize(d.kind), href: fileUrl(d.fileId) })) : [],
                      }}
                    />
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
