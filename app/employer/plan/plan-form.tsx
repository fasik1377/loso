"use client";

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { requestJobPlanAction } from "@/lib/actions/job-plans";
import { JOB_PLANS, JOB_PLAN_PERIODS, type JobPlanPeriodKey } from "@/lib/domain/job-plans";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from "@/lib/domain/payment-methods";
import { ActionForm, Field, Input, SubmitButton, inputClass } from "@/components/ui/form";
import { cx } from "@/components/ui/primitives";

const birr = (minor: number) => `${(minor / 100).toLocaleString("en-US")} birr`;

/** Choose monthly or yearly, say how you paid, and send it for admin confirmation. */
export function JobPlanForm({ renewing }: { renewing: boolean }) {
  const [chosen, setChosen] = useState<JobPlanPeriodKey>("YEARLY");
  return (
    <ActionForm action={requestJobPlanAction} className="space-y-5">
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-ink">{renewing ? "Choose how long to extend" : "Choose a plan"}</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {JOB_PLAN_PERIODS.map((p) => {
            const plan = JOB_PLANS[p];
            const active = chosen === p;
            return (
              <label
                key={p}
                className={cx(
                  "relative flex cursor-pointer flex-col rounded-2xl border p-4 transition-all hover:border-brand/50",
                  active ? "border-brand bg-brand-50/60 ring-2 ring-brand/30" : "border-line bg-card",
                )}
              >
                <input type="radio" name="period" value={p} checked={active} onChange={() => setChosen(p)} className="sr-only" />
                {p === "YEARLY" && (
                  <span className="absolute -top-2.5 right-3 rounded-full bg-gold px-2 py-0.5 text-[11px] font-bold uppercase text-on-gold">Best value</span>
                )}
                <span className="flex items-center justify-between font-semibold text-ink">
                  {plan.label}
                  {active && <CheckCircle2 className="h-5 w-5 text-brand" aria-hidden="true" />}
                </span>
                <span className="mt-1 text-2xl font-bold text-brand">{birr(plan.amountMinor)}</span>
                <span className="text-xs text-muted">{plan.blurb}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <Field label="How did you pay?" name="method" required>
        <select name="method" required defaultValue="" className={inputClass}>
          <option value="" disabled>Choose…</option>
          {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>)}
        </select>
      </Field>
      <Field label="Transaction or receipt number (optional)" name="reference" hint="From your bank or Telebirr message. Leave empty if you paid cash.">
        <Input name="reference" maxLength={100} />
      </Field>
      <Field label="Note (optional)" name="note">
        <Input name="note" maxLength={500} placeholder="e.g. Paid at the Looso office on Monday" />
      </Field>
      <SubmitButton variant="gold" pendingText="Sending…">I have paid {birr(JOB_PLANS[chosen].amountMinor)}</SubmitButton>
      <p className="text-xs text-muted">Only press this after paying. A Looso admin checks the payment before your jobs are shown.</p>
    </ActionForm>
  );
}
