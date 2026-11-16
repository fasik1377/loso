"use client";

import { CheckCircle2 } from "lucide-react";
import { submitPaymentAction } from "@/lib/actions/account";
import { ActionForm, Field, Select, SubmitButton } from "@/components/ui/form";

const METHODS = [
  { value: "bank_transfer", label: "Bank transfer / deposit" },
  { value: "telebirr_transfer", label: "Telebirr transfer" },
  { value: "cash_office", label: "Cash at Looso office" },
];

/**
 * After paying, the worker only tells us how they paid. An administrator confirms the payment
 * against the real account statement; then the worker can continue to the next step.
 */
export function PaymentForm() {
  return (
    <ActionForm action={submitPaymentAction} className="space-y-4 rounded-lg border border-line p-4">
      <div>
        <p className="font-medium text-ink">I have paid the registration fee</p>
        <p className="mt-1 text-sm text-muted">Choose how you paid and tap the button. An administrator will confirm your payment, and then you can continue to the next step.</p>
      </div>
      <Field label="Payment method" name="method" required>
        <Select name="method" options={METHODS} placeholder="Choose how you paid" required />
      </Field>
      <SubmitButton pendingText="Sending…">
        <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> I have paid
      </SubmitButton>
    </ActionForm>
  );
}
