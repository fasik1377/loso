"use client";

import { Trash2 } from "lucide-react";
import { createStaffAdAction, deleteAdAction, updateStaffAdAction } from "@/lib/actions/admin";
import { ActionForm, Checkbox, Field, Input, Select, SubmitButton } from "@/components/ui/form";

const SLOTS = [
  { value: "HOME", label: "Homepage slider" },
  { value: "JOBS", label: "Job listings" },
  { value: "SERVICES", label: "Service listings" },
  { value: "WORKER_PROFILE", label: "Worker profiles" },
];

/** Existing ad values for edit mode (dates as YYYY-MM-DD). */
export interface EditableAd {
  id: string;
  jobId: string | null;
  businessName: string;
  contactPhone: string | null;
  contactEmail: string | null;
  title: string;
  body: string | null;
  destinationUrl: string | null;
  startsAt: string;
  endsAt: string;
  slots: string[];
  bannerUrl: string | null;
  feeLabel: string | null;
}

/** Post a new paid advertisement, or (with `ad`) edit an existing one. */
export function StaffAdForm({ jobs, ad }: { jobs: { value: string; label: string }[]; ad?: EditableAd }) {
  const editing = !!ad;
  return (
    <ActionForm action={editing ? updateStaffAdAction : createStaffAdAction}>
      {ad && <input type="hidden" name="id" value={ad.id} />}
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Sponsored job (optional)" name="jobId" hint="Promotes a published job; clicks open the job page.">
          <Select name="jobId" options={jobs} placeholder="— General business ad —" defaultValue={ad?.jobId ?? ""} />
        </Field>
        <Field label="Advertiser / business name" name="businessName" hint="Defaults to the job's company.">
          <Input name="businessName" maxLength={120} defaultValue={ad?.businessName} />
        </Field>
        <Field label="Headline" name="title" required>
          <Input name="title" maxLength={80} required placeholder="e.g. Hiring 5 sales agents — apply today" defaultValue={ad?.title} />
        </Field>
        <Field label="Short text" name="body">
          <Input name="body" maxLength={200} defaultValue={ad?.body ?? ""} />
        </Field>
        <Field label="External link (optional)" name="destinationUrl" hint="Only for general ads. https:// links only.">
          <Input name="destinationUrl" type="url" maxLength={300} placeholder="https://" defaultValue={ad?.destinationUrl ?? ""} />
        </Field>
        <div>
          <Field label={editing ? "Replace banner image (optional)" : "Banner image (optional)"} name="image" hint="JPG, PNG, WebP or iPhone HEIC, max 2 MB. Wide images (about 3:1) look best in the slider.">
            <Input name="image" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" />
          </Field>
          {ad?.bannerUrl && (
            <div className="mt-2 flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- served by the authorized file route */}
              <img src={ad.bannerUrl} alt="Current banner" className="h-14 w-28 rounded border border-line object-cover" />
              <Checkbox name="removeImage" value="1" label="Remove current banner" />
            </div>
          )}
        </div>
        <Field label="Advertiser phone (optional)" name="contactPhone">
          <Input name="contactPhone" type="tel" inputMode="tel" maxLength={30} defaultValue={ad?.contactPhone ?? ""} />
        </Field>
        <Field label="Advertiser email (optional)" name="contactEmail">
          <Input name="contactEmail" type="email" maxLength={120} defaultValue={ad?.contactEmail ?? ""} />
        </Field>
        <Field label="Start date" name="startsAt" required>
          <Input name="startsAt" type="date" required defaultValue={ad?.startsAt} />
        </Field>
        <Field label="End date" name="endsAt" required>
          <Input name="endsAt" type="date" required defaultValue={ad?.endsAt} />
        </Field>
        {editing ? (
          <div className="rounded-lg border border-line bg-canvas p-3 text-sm md:col-span-2">
            <p className="font-medium text-ink">Fee recorded: {ad.feeLabel ?? "None (free placement)"}</p>
            <p className="text-xs text-muted">Payments are financial records, so they can&apos;t be changed here.</p>
          </div>
        ) : (
          <>
            <Field label="Fee charged (ETB)" name="charge" required hint="Enter 0 for a free/promotional placement.">
              <Input name="charge" type="number" min={0} step="0.01" defaultValue={0} required />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Paid via" name="paymentMethod">
                <Select
                  name="paymentMethod"
                  options={[
                    { value: "bank_transfer", label: "Bank transfer" },
                    { value: "telebirr_transfer", label: "Telebirr" },
                    { value: "cash_office", label: "Cash (receipt)" },
                  ]}
                />
              </Field>
              <Field label="Payment reference" name="paymentReference" hint="Required when a fee is charged.">
                <Input name="paymentReference" maxLength={64} autoComplete="off" />
              </Field>
            </div>
          </>
        )}
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-ink">
          Where to show it <span className="text-danger">*</span>
        </legend>
        <div className="flex flex-wrap gap-4">
          {SLOTS.map((s) => (
            <Checkbox key={s.value} name="slots" value={s.value} label={s.label} defaultChecked={ad ? ad.slots.includes(s.value) : s.value !== "SERVICES"} />
          ))}
        </div>
      </fieldset>
      <SubmitButton variant="gold" pendingText={editing ? "Saving…" : "Publishing…"}>
        {editing ? "Save changes" : "Publish advertisement"}
      </SubmitButton>
    </ActionForm>
  );
}

/** Delete with a confirmation prompt (the deletion cannot be undone). */
export function DeleteAdButton({ id, title, size = "sm" }: { id: string; title: string; size?: "sm" | "md" }) {
  return (
    <ActionForm
      action={deleteAdAction}
      className="inline-block"
      onSubmit={(e) => {
        if (!window.confirm(`Delete the advertisement "${title}"? This cannot be undone. Any recorded payment is kept.`)) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      <SubmitButton variant="danger" size={size} pendingText="Deleting…">
        <Trash2 className="h-4 w-4" aria-hidden="true" /> Delete
      </SubmitButton>
    </ActionForm>
  );
}
