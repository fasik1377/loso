import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { SOCIAL_NETWORKS, getSettings } from "@/lib/settings";
import { formatMoney } from "@/lib/money";
import { formatDateTime } from "@/lib/format";
import { announcementAction, saveSettingsAction, toggleAnnouncementAction } from "@/lib/actions/admin";
import { Alert, Badge, Card, CardBody, PageHeader } from "@/components/ui/primitives";
import { ActionForm, Checkbox, Field, Input, SubmitButton, Textarea } from "@/components/ui/form";
import { ActionButton, SectionTitle } from "@/components/admin/action-forms";
import { connection } from "next/server";
import { CheckCircle2, AlertTriangle, XCircle } from "lucide-react";
import { systemStatus } from "@/lib/services/system-status";

export const metadata: Metadata = { title: "Platform settings" };

export default async function AdminSettingsPage() {
  await requirePermissionPage("settings.manage");
  await connection(); // live checks of this server
  const [settings, announcements] = await Promise.all([
    getSettings(),
    db.announcement.findMany({ orderBy: { createdAt: "desc" }, take: 30 }),
  ]);
  const checks = await systemStatus(settings);

  return (
    <div>
      <PageHeader title="Platform settings" description="Every change is recorded in the audit log." />

      <Card className="mb-6">
        <CardBody>
          <h2 className="font-semibold text-ink">System status (this server)</h2>
          <p className="mb-3 text-sm text-muted">Checked live on the server you are using now. The live website (Vercel) has its own settings, separate from the .env file on a computer.</p>
          <ul className="divide-y divide-line">
            {checks.map((c) => (
              <li key={c.name} className="flex gap-3 py-3">
                {c.state === "ok" ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-label="OK" />
                ) : c.state === "warn" ? (
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-gold-600" aria-label="Needs attention" />
                ) : (
                  <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" aria-label="Not working" />
                )}
                <div className="min-w-0 text-sm">
                  <p className="font-medium text-ink">{c.name}</p>
                  <p className="text-muted">{c.detail}</p>
                  {c.fix && <p className="mt-1 text-ink"><strong>How to fix:</strong> {c.fix}</p>}
                </div>
              </li>
            ))}
          </ul>
        </CardBody>
      </Card>

      <Card>
        <CardBody>
          <ActionForm action={saveSettingsAction}>
            <h2 className="font-semibold text-ink">Registration fee</h2>
            <Alert>
              Worker lifetime membership: <strong>{settings.registrationFeeMinor === 0 ? "waived" : formatMoney(settings.registrationFeeMinor, settings.registrationFeeCurrency)}</strong> (one time). Company verification (300 / 500 ETB by size) and all other prices are on the <a href="/pricing" className="underline">Pricing page</a>.
              A fee of <strong>0</strong> waives the fee for new registrations. Changes apply only to registrations created after saving — existing
              payment records keep the amount they were created with.
            </Alert>
            <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
              <Field label="Worker lifetime membership (ETB, one time)" name="registrationFee" hint="Enter 0 to waive the fee." required>
                <Input name="registrationFee" type="number" min={0} step="0.01" inputMode="decimal" defaultValue={settings.registrationFeeMinor / 100} required />
              </Field>
              <Field label="Currency" name="registrationFeeCurrency" required>
                <Input name="registrationFeeCurrency" maxLength={3} defaultValue={settings.registrationFeeCurrency} required />
              </Field>
            </div>
            <Field
              label="Manual payment instructions"
              name="manualPaymentInstructions"
              hint="Shown to workers on the account status page: official account numbers, accepted methods and what reference to submit."
            >
              <Textarea name="manualPaymentInstructions" rows={6} maxLength={2000} defaultValue={settings.manualPaymentInstructions} />
            </Field>

            <h2 className="pt-4 font-semibold text-ink">Employers & jobs</h2>
            <Checkbox
              name="requireCompanyApprovalToPublish"
              label="Companies must be approved before their jobs are published"
              defaultChecked={settings.requireCompanyApprovalToPublish}
            />
            <Checkbox
              name="requireJobReview"
              label="Every new job post is reviewed by staff before publishing"
              defaultChecked={settings.requireJobReview}
            />

            <h2 className="pt-4 font-semibold text-ink">Services</h2>
            <Field label="Max active service requests per customer" name="maxActiveServiceRequestsPerCustomer" required>
              <Input name="maxActiveServiceRequestsPerCustomer" type="number" min={1} max={100} defaultValue={settings.maxActiveServiceRequestsPerCustomer} className="max-w-[10rem]" required />
            </Field>

            <h2 className="pt-4 font-semibold text-ink">Advertisement launch offer</h2>
            <Field label="Launch prices end on" name="adLaunchOfferEndsOn" hint="Ad packages cost half the official price (Silver 1,250 ETB … Diamond 10,000 ETB) until the end of this day: the first six months of the launch campaign. Leave empty for official prices.">
              <Input name="adLaunchOfferEndsOn" type="date" defaultValue={settings.adLaunchOfferEndsOn} className="max-w-[12rem]" />
            </Field>

            <h2 className="pt-4 font-semibold text-ink">Official social media</h2>
            <p className="-mt-2 text-sm text-muted">Links to Looso&apos;s own pages. They appear in the website footer and tell Google these profiles belong to Looso, which helps people find looso.et when they search “Looso”.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              {SOCIAL_NETWORKS.map((n) => (
                <Field key={n.key} label={n.label} name={`social_${n.key}`}>
                  <Input name={`social_${n.key}`} type="url" maxLength={300} placeholder="https://" defaultValue={settings.socialLinks?.[n.key] ?? ""} />
                </Field>
              ))}
            </div>

            <h2 className="pt-4 font-semibold text-ink">Google Business Profile &amp; reviews</h2>
            <p className="-mt-2 text-sm text-muted">From business.google.com: the profile link (Share → copy link) tells Google the listing belongs to looso.et; the review link (Ask for reviews → copy link) adds a “Rate Looso on Google” button to the footer and Support page.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Google Business Profile link" name="googleBusinessUrl">
                <Input name="googleBusinessUrl" type="url" maxLength={300} placeholder="https://maps.app.goo.gl/…" defaultValue={settings.googleBusinessUrl} />
              </Field>
              <Field label="Google review link" name="googleReviewUrl">
                <Input name="googleReviewUrl" type="url" maxLength={300} placeholder="https://g.page/r/…/review" defaultValue={settings.googleReviewUrl} />
              </Field>
            </div>

            <h2 className="pt-4 font-semibold text-ink">Support contact</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Support phone" name="supportPhone">
                <Input name="supportPhone" type="tel" maxLength={30} defaultValue={settings.supportPhone} />
              </Field>
              <Field label="Support email" name="supportEmail">
                <Input name="supportEmail" type="email" maxLength={120} defaultValue={settings.supportEmail} />
              </Field>
            </div>

            <div className="pt-2">
              <SubmitButton pendingText="Saving…">Save settings</SubmitButton>
            </div>
          </ActionForm>
        </CardBody>
      </Card>

      <SectionTitle title="Announcements" description="Shown to users on the platform while active." />
      <Card>
        <CardBody>
          <ActionForm action={announcementAction} resetOnSuccess>
            <Field label="Title" name="title" required>
              <Input name="title" maxLength={120} required />
            </Field>
            <Field label="Message" name="body" required>
              <Textarea name="body" rows={3} maxLength={1000} required />
            </Field>
            <Checkbox name="notifyAll" label="Also send as a notification to all active users" />
            <SubmitButton pendingText="Publishing…">Publish announcement</SubmitButton>
          </ActionForm>
        </CardBody>
      </Card>

      {announcements.length > 0 && (
        <ul className="mt-4 space-y-3">
          {announcements.map((a) => (
            <li key={a.id}>
              <Card>
                <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="text-sm">
                    <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                      {a.title}
                      {a.active ? <Badge tone="success">Active</Badge> : <Badge>Inactive</Badge>}
                    </p>
                    <p className="mt-1 whitespace-pre-line text-ink">{a.body}</p>
                    <p className="mt-1 text-xs text-muted">
                      Created {formatDateTime(a.createdAt)}
                      {a.endsAt && <> · ends {formatDateTime(a.endsAt)}</>}
                    </p>
                  </div>
                  <ActionButton
                    action={toggleAnnouncementAction}
                    fields={{ id: a.id, active: a.active ? "0" : "1" }}
                    label={a.active ? "Deactivate" : "Activate"}
                    variant={a.active ? "outline" : "primary"}
                  />
                </CardBody>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
