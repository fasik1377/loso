import type { Metadata } from "next";
import Link from "next/link";
import { requireRolePage } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { getEmployerCompany } from "@/lib/services/jobs";
import { deadlinePassed, employerCanSetJobStatus } from "@/lib/domain/application";
import { formatDate } from "@/lib/format";
import { Alert, ButtonLink, EmptyState, PageHeader, Table } from "@/components/ui/primitives";
import { jobVisible, jobsVisible, postingEndsAt, postingLive, vacancyLimit } from "@/lib/domain/job-plans";
import { promotionLabel } from "@/lib/domain/pricing";
import { StatusBadge } from "@/components/ui/status";
import { JobStatusControls } from "./status-controls";

export const metadata: Metadata = { title: "Job posts" };

export default async function EmployerJobsPage() {
  const user = await requireRolePage("EMPLOYER");
  const company = await getEmployerCompany(user.id);
  const jobs = company
    ? await db.job.findMany({ where: { companyId: company.id }, include: { _count: { select: { applications: true } } }, orderBy: { updatedAt: "desc" } })
    : [];

  const visible = company ? jobsVisible(company) : false;
  const planWaiting = company && !visible ? await db.paidService.count({ where: { companyId: company.id, kind: "JOB_PLAN", status: "UNDER_REVIEW" } }) : 0;
  const now = new Date();
  const openCount = jobs.filter((j) => j.status === "PUBLISHED" && !(j.paidUntil && j.paidUntil > now) && postingLive(j, now)).length;
  const limit = company ? vacancyLimit(company.sizeBand) : 0;

  return (
    <div>
      {company && !visible && (
        <div className="mb-4">
          <Alert tone="warning" title={planWaiting ? "Your payment is waiting for admin confirmation" : "Your jobs are hidden from workers"}>
            {planWaiting
              ? "As soon as a Looso admin approves your payment, your published jobs become visible."
              : "Workers see your jobs while you have a job posting subscription (each posting runs 30 days and can be renewed), or for 30 days after paying for a single job post (100 ETB). "}
            {!planWaiting && <Link href="/employer/plan" className="font-semibold underline">See plans & promotions</Link>}
          </Alert>
        </div>
      )}
      <PageHeader title="Job posts" description={company ? `Create, publish, pause, close and renew your vacancies. Active vacancies: ${openCount} of ${limit} allowed by your plan (single paid posts don't count).` : "Create, publish, pause, close and renew your vacancies."} actions={<ButtonLink href="/employer/jobs/new" variant="gold">Post a job</ButtonLink>} />
      {jobs.length === 0 ? (
        <EmptyState title="No jobs yet" description="Post your first vacancy to start receiving applications." action={<ButtonLink href="/employer/jobs/new">Post a job</ButtonLink>} />
      ) : (
        <Table>
          <thead>
            <tr>
              <th>Job</th>
              <th>Status</th>
              <th>Applicants</th>
              <th>Views</th>
              <th>Deadline</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {jobs.map((j) => {
              const expired = deadlinePassed(j.deadline);
              return (
                <tr key={j.id}>
                  <td>
                    <Link href={`/jobs/${j.id}`} className="font-medium text-ink hover:text-brand">{j.title}</Link>
                    {j.moderationNote && <p className="text-xs text-danger">Moderator: {j.moderationNote}</p>}
                  </td>
                  <td>
                    <StatusBadge status={j.status} />
                    {expired && j.status === "PUBLISHED" && <p className="mt-1 text-xs text-muted">Deadline passed — hidden from search</p>}
                    {company && !jobVisible(j, company) && j.status === "PUBLISHED" && (
                      <p className="mt-1 text-xs text-gold-600">{visible && !postingLive(j, now) ? "Hidden: its 30 days have ended. Renew it." : "Hidden: no subscription or paid post"}</p>
                    )}
                    {company && visible && !company.isDemo && j.status === "PUBLISHED" && postingLive(j, now) && !(j.paidUntil && j.paidUntil > now) && (
                      <p className="mt-1 text-xs text-muted">Shown until {formatDate(postingEndsAt(j)!)}</p>
                    )}
                    {j.paidUntil && j.paidUntil > now && <p className="mt-1 text-xs text-success">Single post paid until {formatDate(j.paidUntil)}</p>}
                    {j.featuredUntil && j.featuredUntil > now && <p className="mt-1 text-xs text-gold-600">{promotionLabel(j.promotion)} until {formatDate(j.featuredUntil)}</p>}
                  </td>
                  <td><Link href={`/employer/applicants?job=${j.id}`} className="text-brand hover:underline">{j._count.applications}</Link></td>
                  <td>{j.viewCount}</td>
                  <td className="whitespace-nowrap">{j.deadline ? formatDate(j.deadline) : "—"}</td>
                  <td>
                    <div className="flex flex-wrap items-start gap-2">
                      {j.status !== "REMOVED" && <ButtonLink href={`/employer/jobs/${j.id}/edit`} variant="outline" size="sm">Edit</ButtonLink>}
                      <JobStatusControls
                        id={j.id}
                        options={(["PUBLISHED", "PAUSED", "CLOSED"] as const).filter((s) => employerCanSetJobStatus(j.status, s))}
                        needsDeadline={j.status === "CLOSED" || expired}
                        canRenew={visible && !company?.isDemo && j.status === "PUBLISHED" && !expired}
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </div>
  );
}
