"use client";

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { requestPaidServiceAction } from "@/lib/actions/job-plans";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from "@/lib/domain/payment-methods";
import { ActionForm, Field, Input, SubmitButton, inputClass } from "@/components/ui/form";
import { cx } from "@/components/ui/primitives";

const etb = (minor: number) => `${(minor / 100).toLocaleString("en-US")} ETB`;

export interface PaidOption {
  value: string;
  label: string;
  amountMinor: number;
  note?: string;
  badge?: string;
}

/**
 * One purchase: pick an option (and a job, when it is for a job), say how you paid, then
 * "I have paid". A Looso admin confirms it and the service starts.
 */
export function PaidServiceForm({
  kind,
  optionName,
  options,
  jobs,
  defaultOption,
}: {
  kind: "JOB_PLAN" | "SINGLE_JOB_POST" | "JOB_PROMOTION" | "PREMIUM_PROFILE" | "FEATURED_LISTING" | "FEATURED_PROVIDER";
  /** Form field for the chosen option ("period" or "packageKey"); omit when there is one fixed price. */
  optionName?: "period" | "packageKey";
  options: PaidOption[];
  jobs?: { id: string; title: string }[];
  defaultOption?: string;
}) {
  const [chosen, setChosen] = useState(defaultOption ?? options[0]?.value ?? "");
  const price = options.find((o) => o.value === chosen)?.amountMinor ?? options[0]?.amountMinor ?? 0;
  if (jobs && jobs.length === 0) return <p className="text-sm text-muted">Create a job first (it can stay a draft), then come back here.</p>;
  return (
    <ActionForm action={requestPaidServiceAction} className="space-y-4">
      <input type="hidden" name="kind" value={kind} />
      {options.length > 1 && optionName && (
        <fieldset>
          <legend className="sr-only">Choose an option</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {options.map((o) => {
              const active = chosen === o.value;
              return (
                <label
                  key={o.value}
                  className={cx("relative flex cursor-pointer flex-col rounded-xl border p-3 transition-colors", active ? "border-brand bg-brand-50/60 ring-2 ring-brand/30" : "border-line bg-card hover:border-brand/50")}
                >
                  <input type="radio" name={optionName} value={o.value} checked={active} onChange={() => setChosen(o.value)} className="sr-only" />
                  {o.badge && <span className="absolute -top-2.5 right-3 rounded-full bg-gold px-2 py-0.5 text-[10px] font-bold uppercase text-on-gold">{o.badge}</span>}
                  <span className="flex items-center justify-between text-sm font-semibold text-ink">
                    {o.label}
                    {active && <CheckCircle2 className="h-4 w-4 text-brand" aria-hidden="true" />}
                  </span>
                  <span className="mt-0.5 text-lg font-bold text-brand">{etb(o.amountMinor)}</span>
                  {o.note && <span className="text-xs text-muted">{o.note}</span>}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
      {options.length === 1 && optionName && <input type="hidden" name={optionName} value={options[0]!.value} />}
      <div className="grid gap-3 sm:grid-cols-2">
        {jobs && (
          <Field label="Which job?" name="jobId" required>
            <select name="jobId" required defaultValue="" className={inputClass}>
              <option value="" disabled>Choose a job…</option>
              {jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
            </select>
          </Field>
        )}
        <Field label="How did you pay?" name="method" required>
          <select name="method" required defaultValue="" className={inputClass}>
            <option value="" disabled>Choose…</option>
            {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>)}
          </select>
        </Field>
        <Field label="Transaction or receipt number (optional)" name="reference">
          <Input name="reference" maxLength={100} />
        </Field>
      </div>
      <SubmitButton variant="gold" size="sm" pendingText="Sending…">I have paid {etb(price)}</SubmitButton>
    </ActionForm>
  );
}
