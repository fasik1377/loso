import { Banknote } from "lucide-react";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from "@/lib/domain/payment-methods";
import { recordPaymentAction } from "@/lib/actions/user-admin";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { adminInput } from "./action-forms";

/**
 * "Payment received": an administrator confirms a registration fee paid in cash (handed over in
 * person) or by transfer, with or without the worker pressing "I have paid" first.
 */
export function RecordPaymentForm({ userId, amount, canActivate, defaultMethod }: { userId: string; amount: string; canActivate: boolean; defaultMethod?: string | null }) {
  const fid = `pay-${userId}`;
  return (
    <ActionForm action={recordPaymentAction} className="space-y-3">
      <input type="hidden" name="id" value={userId} />
      <p className="flex items-center gap-2 text-sm font-semibold text-ink">
        <Banknote className="h-4 w-4 text-teal" aria-hidden="true" /> Payment received: {amount}
      </p>
      <label htmlFor={`${fid}-method`} className="block text-xs font-medium text-muted">How was it paid?</label>
      <select id={`${fid}-method`} name="method" required defaultValue={PAYMENT_METHODS.find((m) => m === defaultMethod) ?? ""} className={adminInput}>
        <option value="" disabled>Choose…</option>
        {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>)}
      </select>
      <label htmlFor={`${fid}-note`} className="block text-xs font-medium text-muted">Note (optional, e.g. who received the cash)</label>
      <input id={`${fid}-note`} name="note" maxLength={500} className={adminInput} placeholder="Received at the office by …" />
      {canActivate && (
        <label className="flex items-start gap-2 text-sm text-ink">
          <input type="checkbox" name="activate" value="1" defaultChecked className="mt-0.5 h-4 w-4 accent-brand" />
          <span>Also approve the account if their documents are already approved</span>
        </label>
      )}
      <SubmitButton size="sm" pendingText="Confirming…">Confirm payment received</SubmitButton>
      <p className="text-xs text-muted">Only confirm money you actually received or found on the statement. This is recorded with your name.</p>
    </ActionForm>
  );
}
