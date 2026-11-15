"use client";

import { useState } from "react";
import { MessageSquareReply } from "lucide-react";
import { replyToReviewAction } from "@/lib/actions/member";
import { ActionForm, Field, SubmitButton, Textarea } from "@/components/ui/form";

/** The reviewed worker's public reply (can be updated later). */
export function ReviewReplyForm({ reviewId, existing }: { reviewId: string; existing?: string | null }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:underline">
        <MessageSquareReply className="h-4 w-4" aria-hidden="true" /> {existing ? "Edit your reply" : "Reply publicly"}
      </button>
    );
  }
  return (
    <ActionForm action={replyToReviewAction} className="space-y-3">
      <input type="hidden" name="reviewId" value={reviewId} />
      <Field label="Your public reply" name="reply" hint="Thank the customer or explain politely. Everyone can see your reply.">
        <Textarea name="reply" rows={3} maxLength={600} defaultValue={existing ?? ""} required />
      </Field>
      <div className="flex gap-2">
        <SubmitButton size="sm" pendingText="Publishing…">Publish reply</SubmitButton>
        <button type="button" onClick={() => setOpen(false)} className="text-sm text-muted hover:text-ink">Cancel</button>
      </div>
    </ActionForm>
  );
}
