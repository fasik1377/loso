import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requirePermissionPage } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { fileUrl } from "@/lib/services/files";
import { publicJobWhere } from "@/lib/services/jobs";
import { formatMoney } from "@/lib/money";
import { Card, CardBody, PageHeader } from "@/components/ui/primitives";
import { DeleteAdButton, StaffAdForm } from "../../staff-ad-form";

export const metadata: Metadata = { title: "Edit advertisement" };

/** Dates are stored as local start/end of day (see the ad schema), so format them in the same local time. */
const ymd = (d: Date) => d.toLocaleDateString("en-CA");

export default async function EditAdvertisementPage({ params }: PageProps<"/admin/advertisements/[id]/edit">) {
  await requirePermissionPage("ads.manage");
  const { id } = await params;
  const ad = await db.advertisement.findUnique({ where: { id }, include: { placements: true, job: { select: { id: true, title: true, company: { select: { name: true } } } } } });
  if (!ad) notFound();

  const live = await db.job.findMany({ where: publicJobWhere(new Date()), select: { id: true, title: true, company: { select: { name: true } } }, orderBy: { publishedAt: "desc" }, take: 200 });
  // Keep the currently sponsored job selectable even if it is no longer published.
  const jobs = ad.job && !live.some((j) => j.id === ad.job!.id) ? [ad.job, ...live] : live;

  return (
    <div>
      <Link href="/admin/advertisements" className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All advertisements
      </Link>
      <PageHeader title="Edit advertisement" description={`“${ad.title}” · ${ad.businessName}`} actions={<DeleteAdButton id={ad.id} title={ad.title} size="md" />} />
      <Card>
        <CardBody>
          <StaffAdForm
            jobs={jobs.map((j) => ({ value: j.id, label: `${j.title} — ${j.company.name}` }))}
            ad={{
              id: ad.id,
              jobId: ad.jobId,
              businessName: ad.businessName,
              contactPhone: ad.contactPhone,
              contactEmail: ad.contactEmail,
              title: ad.title,
              body: ad.body,
              destinationUrl: ad.destinationUrl,
              startsAt: ymd(ad.startsAt),
              endsAt: ymd(ad.endsAt),
              slots: ad.placements.map((p) => p.slot),
              bannerUrl: fileUrl(ad.imageFileId),
              feeLabel: ad.chargeMinor ? formatMoney(ad.chargeMinor, ad.currency) : null,
            }}
          />
        </CardBody>
      </Card>
    </div>
  );
}
