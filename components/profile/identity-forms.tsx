"use client";

import { useState } from "react";
import { FileUp, IdCard, Lock } from "lucide-react";
import { addDocumentAction, saveNationalIdAction } from "@/lib/actions/member";
import { NATIONAL_ID_LABELS, NATIONAL_ID_TYPES, needsBackSide, type NationalIdKind } from "@/lib/domain/national-id";
import { ActionForm, Field, Input, Select, SubmitButton } from "@/components/ui/form";

/** National ID: type, number and photos of the card (front + back, or the passport photo page). */
export function NationalIdForm({ current }: { current?: { type: NationalIdKind; last4: string | null } }) {
  const [type, setType] = useState<NationalIdKind>(current?.type ?? "FAYDA");
  const keepPhotos = current?.type === type;
  return (
    <ActionForm action={saveNationalIdAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="ID type" name="idType" required>
          <Select
            name="idType"
            value={type}
            onChange={(e) => setType(e.target.value as NationalIdKind)}
            options={NATIONAL_ID_TYPES.map((t) => ({ value: t, label: NATIONAL_ID_LABELS[t] }))}
          />
        </Field>
        <Field
          label="ID number"
          name="idNumber"
          required
          hint={type === "FAYDA" ? "12-digit FIN or 16-digit FAN from your Fayda card." : type === "PASSPORT" ? "e.g. EP1234567" : "As printed on your card."}
        >
          <Input name="idNumber" required autoComplete="off" inputMode={type === "FAYDA" ? "numeric" : "text"} placeholder={current?.last4 ? `Current: ••••${current.last4}` : undefined} />
        </Field>
        <Field label={type === "PASSPORT" ? "Photo page" : "Front of the ID"} name="idFront" required={!keepPhotos} hint={keepPhotos ? "Leave empty to keep the current photo." : "JPG, PNG, iPhone HEIC or PDF, max 5 MB."}>
          <Input name="idFront" type="file" accept="image/jpeg,image/png,image/heic,image/heif,.heic,.heif,application/pdf" required={!keepPhotos} />
        </Field>
        {needsBackSide(type) && (
          <Field label="Back of the ID" name="idBack" required={!keepPhotos} hint={keepPhotos ? "Leave empty to keep the current photo." : "JPG, PNG, iPhone HEIC or PDF, max 5 MB."}>
            <Input name="idBack" type="file" accept="image/jpeg,image/png,image/heic,image/heif,.heic,.heif,application/pdf" required={!keepPhotos} />
          </Field>
        )}
      </div>
      <p className="flex items-start gap-2 rounded-lg bg-canvas p-3 text-xs text-muted">
        <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal" aria-hidden="true" />
        Your ID number is encrypted, and the photos are private: only you and Looso staff who verify identities can see them. They are never shown on your public profile.
      </p>
      <SubmitButton variant="gold" pendingText="Saving securely…">
        <IdCard className="h-4 w-4" aria-hidden="true" /> {current ? "Update National ID" : "Save National ID"}
      </SubmitButton>
    </ActionForm>
  );
}

/** Add a certificate, licence or letter (PDF or photo) to the profile. */
export function DocumentForm() {
  return (
    <ActionForm action={addDocumentAction} resetOnSuccess className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Type" name="kind">
          <Select
            name="kind"
            options={[
              { value: "CERTIFICATE", label: "Certificate / diploma" },
              { value: "LICENSE", label: "Licence / permit" },
              { value: "RECOMMENDATION", label: "Recommendation letter" },
              { value: "OTHER", label: "Other" },
            ]}
          />
        </Field>
        <Field label="Title" name="title" required>
          <Input name="title" required maxLength={100} placeholder="e.g. Electrical installation certificate" />
        </Field>
        <Field label="File" name="file" required hint="PDF, JPG, PNG or iPhone HEIC, max 5 MB">
          <Input name="file" type="file" accept="image/jpeg,image/png,image/heic,image/heif,.heic,.heif,application/pdf" required />
        </Field>
      </div>
      <SubmitButton variant="outline" pendingText="Uploading…">
        <FileUp className="h-4 w-4" aria-hidden="true" /> Add document
      </SubmitButton>
    </ActionForm>
  );
}
