"use client";

import { addWorkPhotosAction, removeWorkPhotoAction } from "@/lib/actions/account";
import { ActionForm, Field, Input, SubmitButton } from "@/components/ui/form";

/** Optional: photos of the worker's past jobs or skills, shown to the reviewer and later on their profile. */
export function WorkPhotosForm({ remaining }: { remaining: number }) {
  if (remaining <= 0) return <p className="text-xs text-muted">You have reached the limit of 12 work photos.</p>;
  return (
    <ActionForm action={addWorkPhotosAction} resetOnSuccess className="space-y-3 rounded-lg border border-dashed border-line p-4">
      <Field label="Photos of your work" name="photos" hint={`JPG, PNG, WebP or iPhone HEIC, max 4 MB each. Up to ${Math.min(4, remaining)} at a time.`}>
        <Input name="photos" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" multiple />
      </Field>
      <Field label="What do the photos show? (optional)" name="caption">
        <Input name="caption" maxLength={100} placeholder="e.g. Kitchen wiring I installed, a dress I sewed" />
      </Field>
      <SubmitButton variant="outline" pendingText="Uploading…">Add photos</SubmitButton>
    </ActionForm>
  );
}

export function RemoveWorkPhotoButton({ id, title }: { id: string; title: string }) {
  return (
    <ActionForm action={removeWorkPhotoAction} showSuccess={false} className="space-y-0">
      <input type="hidden" name="id" value={id} />
      <SubmitButton variant="ghost" size="sm" pendingText="…" aria-label={`Remove ${title}`}>Remove</SubmitButton>
    </ActionForm>
  );
}
