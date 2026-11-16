import type { Metadata } from "next";
import Link from "next/link";
import { requireActivePage } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { areaLocations, serviceCategories, skills } from "@/lib/services/taxonomy";
import { fileUrl } from "@/lib/services/files";
import { formatRange } from "@/lib/money";
import { humanize } from "@/lib/format";
import { Card, CardBody, PageHeader } from "@/components/ui/primitives";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { removeDocumentAction, removePortfolioAction, removeServiceAction } from "@/lib/actions/member";
import { DocumentForm, NationalIdForm } from "@/components/profile/identity-forms";
import { NATIONAL_ID_LABELS, maskIdNumber } from "@/lib/domain/national-id";
import { formatDate } from "@/lib/format";
import { CheckCircle2, FileText, IdCard, Lock, MapPin } from "lucide-react";
import { WorkerLocationCard } from "@/components/location/worker-location";
import { approximate, googleMapsEmbedUrl } from "@/lib/domain/geo";
import { timeAgo } from "@/lib/format";
import { Alert } from "@/components/ui/primitives";
import { BasicProfileForm, PortfolioForm, ServiceForm, WorkProfileForm } from "./forms";

export const metadata: Metadata = { title: "My profile" };

export default async function ProfilePage() {
  const user = await requireActivePage();
  const isWorker = user.roles.includes("WORKER");
  const [full, locations, allSkills, categories] = await Promise.all([
    db.user.findUniqueOrThrow({
      where: { id: user.id },
      include: {
        profile: true,
        documents: { orderBy: { createdAt: "desc" } },
        workerProfile: {
          include: {
            skills: true,
            areas: true,
            services: { include: { category: true }, orderBy: { createdAt: "asc" } },
            portfolio: { orderBy: { createdAt: "desc" } },
          },
        },
      },
    }),
    areaLocations(),
    isWorker ? skills() : [],
    isWorker ? serviceCategories() : [],
  ]);
  const wp = full.workerProfile;
  const idOnFile = !!full.profile?.nationalIdSubmittedAt;

  return (
    <div className="space-y-6">
      <PageHeader
        title="My profile"
        description={isWorker ? "This is what customers and employers see." : "Your account details."}
        actions={isWorker ? <Link href={`/workers/${user.id}`} className="text-sm font-semibold text-brand hover:underline">View public profile</Link> : undefined}
      />

      {/* National ID: required before anything else on the profile can be saved. */}
      <Card className={idOnFile ? undefined : "border-gold/70 ring-2 ring-gold/25"}>
        <CardBody>
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 font-semibold text-ink">
                <IdCard className="h-5 w-5 text-gold-600" aria-hidden="true" /> National ID <span className="text-sm font-normal text-danger">required</span>
              </h2>
              <p className="mt-1 text-sm text-muted">Needed to build your profile. It keeps Looso safe for everyone and is never shown publicly.</p>
            </div>
            {idOnFile && full.profile?.nationalIdType && (
              <p className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-700">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> {NATIONAL_ID_LABELS[full.profile.nationalIdType]} {maskIdNumber(full.profile.nationalIdLast4)} · saved {formatDate(full.profile.nationalIdSubmittedAt)}
              </p>
            )}
          </div>
          {idOnFile && full.profile?.nationalIdType ? (
            <details>
              <summary className="cursor-pointer text-sm font-semibold text-brand">Update my National ID</summary>
              <div className="mt-4">
                <NationalIdForm current={{ type: full.profile.nationalIdType, last4: full.profile.nationalIdLast4 }} />
              </div>
            </details>
          ) : (
            <NationalIdForm />
          )}
        </CardBody>
      </Card>

      {!idOnFile ? (
        <Alert tone="warning" title="Your profile is locked until you add your National ID">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="h-4 w-4" aria-hidden="true" /> After saving your ID above, you can add your details, services, work photos and documents.
          </span>
        </Alert>
      ) : (
      <>
      <Card>
        <CardBody>
          <h2 className="mb-4 font-semibold text-ink">Basic information</h2>
          <BasicProfileForm
            locations={locations.map((l) => ({ value: l.id, label: l.label }))}
            defaults={{
              fullName: full.fullName,
              email: full.email ?? "",
              bio: full.profile?.bio ?? "",
              locationId: full.profile?.locationId ?? "",
              languages: full.profile?.languages.join(", ") ?? "",
              phoneVisibility: full.profile?.phoneVisibility ?? "CONNECTIONS",
              avatarUrl: fileUrl(full.profile?.avatarFileId),
            }}
          />
        </CardBody>
      </Card>

      {isWorker && wp && (
        <>
          <Card>
            <CardBody>
              <h2 className="mb-1 flex items-center gap-2 font-semibold text-ink">
                <MapPin className="h-5 w-5 text-teal" aria-hidden="true" /> My location
              </h2>
              <p className="mb-4 text-sm text-muted">Customers searching “near me” see workers who share their location first.</p>
              <WorkerLocationCard
                sharing={!!wp.shareLocation && wp.latitude != null}
                updatedAtLabel={wp.locationUpdatedAt ? timeAgo(wp.locationUpdatedAt) : null}
                mapUrl={wp.shareLocation && wp.latitude != null && wp.longitude != null ? googleMapsEmbedUrl(approximate({ lat: wp.latitude, lng: wp.longitude })) : null}
              />
            </CardBody>
          </Card>

          <Card>
            <CardBody>
              <h2 className="mb-4 font-semibold text-ink">Work profile</h2>
              <WorkProfileForm
                skills={allSkills.map((s) => ({ value: s.id, label: s.name }))}
                areas={locations.map((l) => ({ value: l.id, label: l.label }))}
                defaults={{
                  headline: wp.headline ?? "",
                  seeksJobs: wp.seeksJobs,
                  offersServices: wp.offersServices,
                  yearsExperience: wp.yearsExperience?.toString() ?? "",
                  experienceSummary: wp.experienceSummary ?? "",
                  qualifications: wp.qualifications ?? "",
                  availability: wp.availability,
                  availabilityNote: wp.availabilityNote ?? "",
                  pricingMethod: wp.pricingMethod,
                  priceMin: wp.priceMinMinor != null ? String(wp.priceMinMinor / 100) : "",
                  priceMax: wp.priceMaxMinor != null ? String(wp.priceMaxMinor / 100) : "",
                  skillIds: wp.skills.map((s) => s.skillId),
                  areaIds: wp.areas.map((a) => a.locationId),
                }}
              />
            </CardBody>
          </Card>

          <Card>
            <CardBody>
              <h2 className="font-semibold text-ink">Services I offer</h2>
              <p className="mb-4 text-sm text-muted">One entry per category. Customers can request any active service.</p>
              {wp.services.length > 0 && (
                <ul className="mb-6 divide-y divide-line rounded-lg border border-line">
                  {wp.services.map((s) => (
                    <li key={s.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="font-medium text-ink">{s.title}</p>
                        <p className="text-xs text-muted">
                          {s.category.name} · {formatRange(s.priceMinMinor, s.priceMaxMinor, s.currency) ?? "Price on request"} · {humanize(s.pricingMethod)}
                        </p>
                      </div>
                      <ActionForm action={removeServiceAction} showSuccess={false} className="space-y-0">
                        <input type="hidden" name="id" value={s.id} />
                        <SubmitButton variant="outline" size="sm">Remove</SubmitButton>
                      </ActionForm>
                    </li>
                  ))}
                </ul>
              )}
              <ServiceForm categories={categories.map((c) => ({ value: c.id, label: c.name }))} />
            </CardBody>
          </Card>

          <Card>
            <CardBody>
              <h2 className="font-semibold text-ink">Work portfolio</h2>
              <p className="mb-4 text-sm text-muted">Photos of your previous work (public). Up to 12 items.</p>
              {wp.portfolio.length > 0 && (
                <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {wp.portfolio.map((p) => (
                    <figure key={p.id} className="space-y-1">
                      {/* eslint-disable-next-line @next/next/no-img-element -- authorized file route */}
                      <img src={fileUrl(p.fileId)!} alt={p.title} className="aspect-square w-full rounded-lg border border-line object-cover" loading="lazy" />
                      <figcaption className="flex items-center justify-between gap-1 text-xs text-muted">
                        <span className="truncate">{p.title}</span>
                        <ActionForm action={removePortfolioAction} showSuccess={false} className="space-y-0">
                          <input type="hidden" name="id" value={p.id} />
                          <SubmitButton variant="ghost" size="sm" aria-label={`Remove ${p.title}`}>Remove</SubmitButton>
                        </ActionForm>
                      </figcaption>
                    </figure>
                  ))}
                </div>
              )}
              <PortfolioForm />
            </CardBody>
          </Card>

          <Card>
            <CardBody>
              <h2 className="font-semibold text-ink">Documents</h2>
              <p className="mb-4 text-sm text-muted">
                Certificates, licences and recommendation letters (up to 10). They are private: only you and Looso staff who verify profiles can open them.
              </p>
              {full.documents.length > 0 && (
                <ul className="mb-6 divide-y divide-line rounded-lg border border-line">
                  {full.documents.map((d) => (
                    <li key={d.id} className="flex items-center gap-3 p-3">
                      <FileText className="h-5 w-5 shrink-0 text-brand" aria-hidden="true" />
                      <a href={fileUrl(d.fileId)!} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-ink hover:text-brand">{d.title}</span>
                        <span className="text-xs text-muted">{humanize(d.kind)} · added {formatDate(d.createdAt)}</span>
                      </a>
                      <ActionForm action={removeDocumentAction} showSuccess={false} className="space-y-0">
                        <input type="hidden" name="id" value={d.id} />
                        <SubmitButton variant="ghost" size="sm" aria-label={`Remove ${d.title}`}>Remove</SubmitButton>
                      </ActionForm>
                    </li>
                  ))}
                </ul>
              )}
              <DocumentForm />
            </CardBody>
          </Card>
        </>
      )}
      </>
      )}
    </div>
  );
}
