"use client";

import { useState } from "react";
import { Star, ThumbsDown, ThumbsUp } from "lucide-react";
import { reviewAction, serviceRequestTransitionAction } from "@/lib/actions/member";
import type { ServiceRequestAction } from "@/lib/domain/service-request";
import { ActionForm, Field, SubmitButton, Textarea } from "@/components/ui/form";

const LABELS: Record<ServiceRequestAction, { label: string; variant: "primary" | "gold" | "outline" | "danger"; needsReason?: boolean; help?: string }> = {
  accept: { label: "Accept request", variant: "primary" },
  decline: { label: "Decline", variant: "outline", needsReason: true },
  start: { label: "Start work", variant: "primary" },
  markFinished: { label: "Report work finished", variant: "gold", help: "The customer will be asked to confirm." },
  confirmComplete: { label: "Confirm work is complete", variant: "gold", help: "Only confirm after the work was actually done." },
  cancel: { label: "Cancel request", variant: "danger", needsReason: true },
};

export function RequestActions({ id, actions }: { id: string; actions: ServiceRequestAction[] }) {
  const simple = actions.filter((a) => !LABELS[a].needsReason);
  const withReason = actions.filter((a) => LABELS[a].needsReason);
  return (
    <div className="space-y-4">
      {simple.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {simple.map((a) => (
            <ActionForm key={a} action={serviceRequestTransitionAction} className="space-y-1">
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="action" value={a} />
              <SubmitButton variant={LABELS[a].variant} pendingText="Updating…">{LABELS[a].label}</SubmitButton>
              {LABELS[a].help && <p className="text-xs text-muted">{LABELS[a].help}</p>}
            </ActionForm>
          ))}
        </div>
      )}
      {withReason.map((a) => (
        <details key={a} className="rounded-lg border border-line p-3">
          <summary className="cursor-pointer text-sm font-medium text-ink">{LABELS[a].label}…</summary>
          <ActionForm action={serviceRequestTransitionAction} className="mt-3">
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="action" value={a} />
            <Field label="Reason" name="reason" required>
              <Textarea name="reason" rows={2} maxLength={500} required />
            </Field>
            <SubmitButton variant={LABELS[a].variant} size="sm" pendingText="Updating…">{LABELS[a].label}</SubmitButton>
          </ActionForm>
        </details>
      ))}
    </div>
  );
}

/** Star picker (keyboard accessible radio group). */
function StarPicker({ name, label, value, onChange, size = "lg", required }: { name: string; label: string; value: number; onChange: (n: number) => void; size?: "lg" | "sm"; required?: boolean }) {
  const words = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium text-ink">
        {label} {required && <span className="text-danger">*</span>}
      </legend>
      <div className="flex items-center gap-2">
        <div className="flex gap-0.5" role="radiogroup" aria-label={label}>
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer">
              <input type="radio" name={name} value={n} className="peer sr-only" checked={value === n} onChange={() => onChange(n)} aria-label={`${n} star${n > 1 ? "s" : ""}`} />
              <Star className={`${size === "lg" ? "h-9 w-9" : "h-6 w-6"} rounded transition-transform hover:scale-110 peer-focus-visible:ring-2 peer-focus-visible:ring-gold-600 ${n <= value ? "fill-gold text-gold" : "text-muted/40"}`} aria-hidden="true" />
            </label>
          ))}
        </div>
        {value > 0 && <span className="text-sm font-medium text-ink">{words[value]}</span>}
      </div>
    </fieldset>
  );
}

const DETAILS = [
  ["qualityRating", "Quality of work"],
  ["punctualityRating", "Punctuality"],
  ["communicationRating", "Communication"],
  ["valueRating", "Value for money"],
] as const;

const TAGS = ["Arrived on time", "Excellent quality", "Fair price", "Friendly and polite", "Clean and tidy work", "Explained everything clearly"];

/** Rate the finished work and the worker: overall stars, detail ratings, would-hire-again and a comment. */
export function ReviewForm({ serviceRequestId, workerName }: { serviceRequestId: string; workerName?: string }) {
  const [rating, setRating] = useState(0);
  const [details, setDetails] = useState<Record<string, number>>({});
  const [recommend, setRecommend] = useState<"" | "yes" | "no">("");
  const [comment, setComment] = useState("");
  const addTag = (tag: string) => setComment((c) => (c.includes(tag) ? c : c ? `${c.trim()} ${tag}.` : `${tag}.`));
  return (
    <ActionForm action={reviewAction} className="space-y-5">
      <input type="hidden" name="serviceRequestId" value={serviceRequestId} />
      <input type="hidden" name="recommend" value={recommend} />
      <StarPicker name="rating" label="Overall rating" value={rating} onChange={setRating} required />

      <div className="grid gap-4 rounded-xl bg-canvas p-4 sm:grid-cols-2">
        {DETAILS.map(([key, label]) => (
          <StarPicker key={key} name={key} label={label} size="sm" value={details[key] ?? 0} onChange={(n) => setDetails((d) => ({ ...d, [key]: n }))} />
        ))}
      </div>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink">Would you hire {workerName ?? "this worker"} again?</legend>
        <div className="flex gap-2">
          {(["yes", "no"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={recommend === v}
              onClick={() => setRecommend((r) => (r === v ? "" : v))}
              className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-sm font-medium transition-colors ${
                recommend === v ? (v === "yes" ? "border-teal bg-teal text-white" : "border-danger bg-danger text-white") : "border-line text-ink hover:bg-canvas"
              }`}
            >
              {v === "yes" ? <ThumbsUp className="h-4 w-4" aria-hidden="true" /> : <ThumbsDown className="h-4 w-4" aria-hidden="true" />}
              {v === "yes" ? "Yes" : "No"}
            </button>
          ))}
        </div>
      </fieldset>

      <Field label="Your comment" name="comment" hint="Your words help other customers choose and help the worker improve.">
        <Textarea name="comment" rows={4} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="What went well? What could be better?" />
      </Field>
      <div className="-mt-3 flex flex-wrap gap-1.5">
        {TAGS.map((t) => (
          <button key={t} type="button" onClick={() => addTag(t)} className="rounded-full border border-line px-2.5 py-1 text-xs text-ink hover:border-gold hover:bg-gold-50">
            + {t}
          </button>
        ))}
      </div>

      <SubmitButton variant="gold" pendingText="Publishing…" disabled={rating === 0}>
        Publish review
      </SubmitButton>
    </ActionForm>
  );
}