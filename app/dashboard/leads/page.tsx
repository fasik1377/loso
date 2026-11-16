import type { Metadata } from "next";
import Link from "next/link";
import { Clock, MapPin, Navigation, PhoneCall, PhoneIncoming, Wrench } from "lucide-react";
import { distanceKm, formatDistance, googleDirectionsUrl, googleMapsUrl } from "@/lib/domain/geo";
import { requireRolePage } from "@/lib/auth/guards";
import { listLeads } from "@/lib/services/leads";
import { updateLeadAction } from "@/lib/actions/leads";
import { formatPhone } from "@/lib/phone";
import { timeAgo } from "@/lib/format";
import { db } from "@/lib/db";
import { connection } from "next/server";
import { Alert, Badge, Card, CardBody, EmptyState, PageHeader, cx } from "@/components/ui/primitives";
import { ActionForm, SubmitButton } from "@/components/ui/form";

export const metadata: Metadata = { title: "Call requests" };

const STATUS: Record<string, { label: string; tone: "warning" | "neutral" | "success" | "danger" }> = {
  NEW: { label: "New", tone: "warning" },
  CONTACTED: { label: "Contacted", tone: "neutral" },
  HIRED: { label: "Hired", tone: "success" },
  DECLINED: { label: "Not a fit", tone: "danger" },
};

/** Customers and visitors who used "Call for a job" on this worker's profile. */
export default async function LeadsPage() {
  const user = await requireRolePage("WORKER");
  await connection(); // live data: render per request
  const [leads, profile, me] = await Promise.all([
    listLeads(user.id),
    db.userProfile.findUnique({ where: { userId: user.id }, select: { phoneVisibility: true } }),
    db.workerProfile.findUnique({ where: { userId: user.id }, select: { latitude: true, longitude: true, shareLocation: true } }),
  ]);
  const myPoint = me?.shareLocation && me.latitude != null && me.longitude != null ? { lat: me.latitude, lng: me.longitude } : null;
  const fresh = leads.filter((l) => l.status === "NEW").length;

  return (
    <div className="max-w-3xl space-y-5">
      <PageHeader
        title="Call requests"
        description="People who want to hire you through “Call for a job”. Call them back, then mark what happened."
        actions={fresh > 0 ? <Badge tone="warning">{fresh} new</Badge> : undefined}
      />
      {profile?.phoneVisibility !== "PUBLIC" && (
        <Alert tone="warning" title="Customers can't call you directly yet">
          Your number is private, so customers can only ask for a call-back. To receive calls straight away, set phone visibility to
          “Anyone” on your <Link href="/dashboard/profile" className="font-semibold underline">profile</Link>.
        </Alert>
      )}
      {leads.length === 0 ? (
        <EmptyState icon={<PhoneIncoming className="h-8 w-8" />} title="No call requests yet" description="When someone taps “Call for a job” on your profile, they appear here." />
      ) : (
        <div className="space-y-3">
          {leads.map((l, i) => (
            <Card key={l.id} style={{ animationDelay: `${i * 50}ms` }} className={cx("animate-fade-up", l.status === "NEW" && "border-gold/60 ring-1 ring-gold/30")}>
              <CardBody className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="flex items-center gap-2 font-semibold text-ink">
                      {l.customerName} <Badge tone={STATUS[l.status]!.tone}>{STATUS[l.status]!.label}</Badge>
                      {l.customerId && <Badge tone="teal">Looso member</Badge>}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                      {l.categoryName && <span className="inline-flex items-center gap-1"><Wrench className="h-3.5 w-3.5" aria-hidden="true" /> {l.categoryName}</span>}
                      {l.preferredTime && <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" aria-hidden="true" /> {l.preferredTime}</span>}
                      <span>{timeAgo(l.createdAt)}</span>
                    </p>
                  </div>
                  <a href={`tel:${l.customerPhone}`} className="inline-flex items-center gap-2 rounded-xl bg-teal px-4 py-2 text-sm font-semibold text-white transition-transform hover:scale-105">
                    <PhoneCall className="h-4 w-4" aria-hidden="true" /> {formatPhone(l.customerPhone)}
                  </a>
                </div>
                <p className="whitespace-pre-line rounded-xl bg-canvas p-3 text-sm text-ink">{l.description}</p>
                {l.customerLat != null && l.customerLng != null && (
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="inline-flex items-center gap-1.5 font-medium text-teal-700">
                      <MapPin className="h-4 w-4" aria-hidden="true" /> Customer shared their location
                      {myPoint && ` · ${formatDistance(distanceKm(myPoint, { lat: l.customerLat, lng: l.customerLng }))} from you`}
                    </span>
                    <a href={googleDirectionsUrl({ lat: l.customerLat, lng: l.customerLng })} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-on-brand">
                      <Navigation className="h-3.5 w-3.5" aria-hidden="true" /> Directions
                    </a>
                    <a href={googleMapsUrl({ lat: l.customerLat, lng: l.customerLng })} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-brand hover:underline">
                      View on Google Maps
                    </a>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  {(["CONTACTED", "HIRED", "DECLINED"] as const)
                    .filter((s) => s !== l.status)
                    .map((s) => (
                      <ActionForm key={s} action={updateLeadAction} className="space-y-0" showSuccess={false}>
                        <input type="hidden" name="id" value={l.id} />
                        <input type="hidden" name="status" value={s} />
                        <SubmitButton size="sm" variant={s === "HIRED" ? "gold" : "outline"} pendingText="Saving…">
                          {s === "CONTACTED" ? "I called them" : s === "HIRED" ? "Hired for the job" : "Not a fit"}
                        </SubmitButton>
                      </ActionForm>
                    ))}
                  {l.serviceRequestId && (
                    <Link href={`/dashboard/service-requests/${l.serviceRequestId}`} className="ml-auto text-sm font-semibold text-brand hover:underline">
                      Open job &amp; chat →
                    </Link>
                  )}
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
