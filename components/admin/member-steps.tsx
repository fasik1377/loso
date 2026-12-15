"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Banknote, CheckCircle2, ChevronDown, Circle, ExternalLink, IdCard, UserCheck, UserX } from "lucide-react";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from "@/lib/domain/payment-methods";
import { approveMemberAction, confirmIdentityAction, denyMemberAction, recordPaymentAction, sponsorMembershipAction } from "@/lib/actions/user-admin";
import { ActionForm, SubmitButton, inputClass } from "@/components/ui/form";
import { cx } from "@/components/ui/primitives";

export type StepState = "done" | "todo" | "waiting";
type StepKey = "fee" | "id" | "approve";

export interface MemberStepsProps {
  userId: string;
  firstName: string;
  fee: { state: StepState; summary: string; due: boolean; amount: string | null; reportedMethod: string | null; canConfirm: boolean; canSponsor?: boolean; sponsorFor?: "WORKER" | "EMPLOYER" };
  identity: { state: StepState; summary: string; docsWaiting: boolean; docs: { id: string; label: string; href: string | null }[] };
}

/**
 * The three approval steps (Fee → ID check → Approve) as clickable tabs. Each step opens its own
 * small form, so an admin can do them one at a time; "Approve" can also finish everything at once.
 */
export function MemberSteps({ userId, firstName, fee, identity }: MemberStepsProps) {
  const firstOpen: StepKey = fee.state !== "done" ? "fee" : identity.state !== "done" ? "id" : "approve";
  const [open, setOpen] = useState<StepKey>(firstOpen);

  // When a step is completed (the page refreshes with new data), move on to the next one.
  const prev = useRef({ fee: fee.state, id: identity.state });
  useEffect(() => {
    const was = prev.current;
    if (was.fee !== "done" && fee.state === "done") setOpen(identity.state === "done" ? "approve" : "id");
    else if (was.id !== "done" && identity.state === "done") setOpen("approve");
    prev.current = { fee: fee.state, id: identity.state };
  }, [fee.state, identity.state]);

  const ready = fee.state === "done" && identity.state === "done";
  const panelId = `steps-${userId}`;

  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="Approval steps" className="grid grid-cols-3 gap-2 text-xs">
        <StepTab k="fee" open={open} onOpen={setOpen} panelId={panelId} state={fee.state} icon={<Banknote className="h-4 w-4" />} title="1. Fee">
          {fee.summary}
        </StepTab>
        <StepTab k="id" open={open} onOpen={setOpen} panelId={panelId} state={identity.state} icon={<IdCard className="h-4 w-4" />} title="2. ID check">
          {identity.summary}
        </StepTab>
        <StepTab k="approve" open={open} onOpen={setOpen} panelId={panelId} state={ready ? "waiting" : "todo"} icon={<UserCheck className="h-4 w-4" />} title="3. Approve">
          {ready ? "Ready to approve" : "Your decision"}
        </StepTab>
      </div>

      <div id={panelId} role="tabpanel" className="rounded-2xl border border-line bg-canvas/60 p-4">
        {open === "fee" && <FeePanel userId={userId} fee={fee} />}
        {open === "id" && <IdPanel userId={userId} identity={identity} />}
        {open === "approve" && <ApprovePanel userId={userId} firstName={firstName} fee={fee} identity={identity} />}
      </div>
    </div>
  );
}

function StepTab({ k, open, onOpen, panelId, state, icon, title, children }: { k: StepKey; open: StepKey; onOpen: (k: StepKey) => void; panelId: string; state: StepState; icon: ReactNode; title: string; children: ReactNode }) {
  const active = open === k;
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      aria-controls={panelId}
      onClick={() => onOpen(k)}
      className={cx(
        "rounded-xl border p-2.5 text-left transition-all hover:-translate-y-0.5 hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand",
        state === "done" ? "border-success/40 bg-success/5" : state === "waiting" ? "border-gold/60 bg-gold-50" : "border-line bg-card",
        active && "ring-2 ring-brand ring-offset-1",
      )}
    >
      <span className={cx("flex items-center gap-1 font-semibold", state === "done" ? "text-success" : state === "waiting" ? "text-gold-600" : "text-ink")}>
        {state === "done" ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : state === "waiting" ? <span aria-hidden="true">{icon}</span> : <Circle className="h-4 w-4 text-muted" aria-hidden="true" />}
        {title}
        <ChevronDown className={cx("ml-auto h-3.5 w-3.5 text-muted transition-transform", active && "rotate-180")} aria-hidden="true" />
      </span>
      <span className="mt-0.5 block leading-snug text-muted">{children}</span>
    </button>
  );
}

function FeePanel({ userId, fee }: { userId: string; fee: MemberStepsProps["fee"] }) {
  if (fee.state === "done") return <Done>{fee.due ? "Registration fee confirmed." : fee.summary}</Done>;
  if (!fee.canConfirm) return <p className="text-sm text-muted">The fee must be confirmed by an admin who handles payments.</p>;
  return (
    <div className="space-y-4">
    <ActionForm action={recordPaymentAction} className="space-y-3">
      <input type="hidden" name="id" value={userId} />
      <label className="block text-sm">
        <span className="mb-1 block font-medium text-ink">They paid {fee.amount} by…</span>
        <select name="method" required defaultValue={PAYMENT_METHODS.find((m) => m === fee.reportedMethod) ?? ""} className={inputClass}>
          <option value="" disabled>Choose…</option>
          {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>)}
        </select>
      </label>
      <input name="note" maxLength={500} placeholder="Note (optional), e.g. who received the cash" aria-label="Note (optional)" className={inputClass} />
      <SubmitButton size="sm" pendingText="Confirming…" className="w-full">
        <Banknote className="h-4 w-4" aria-hidden="true" /> Confirm {fee.amount} received
      </SubmitButton>
      <p className="text-xs text-muted">Only confirm money you actually received. A receipt is issued and recorded with your name.</p>
    </ActionForm>
    {fee.canSponsor && (
      <ActionForm action={sponsorMembershipAction} className="space-y-2 border-t border-line pt-3">
        <input type="hidden" name="id" value={userId} />
        <p className="text-xs text-muted">{fee.sponsorFor === "EMPLOYER" ? "Or, for a selected launch partner: free verification (you still check the business licence)." : "Or, for a selected job seeker: no payment, free for life."}</p>
        <SubmitButton size="sm" variant="outline" pendingText="Saving…">{fee.sponsorFor === "EMPLOYER" ? "Give free verification" : "Grant sponsored lifetime membership"}</SubmitButton>
      </ActionForm>
    )}
    </div>
  );
}

function IdPanel({ userId, identity }: { userId: string; identity: MemberStepsProps["identity"] }) {
  if (identity.state === "done") return <Done>Identity approved.</Done>;
  return (
    <ActionForm action={confirmIdentityAction} className="space-y-3">
      <input type="hidden" name="id" value={userId} />
      {identity.docsWaiting && (
        <div className="flex flex-wrap gap-3 text-sm">
          <span className="text-muted">Their documents:</span>
          {identity.docs.map((d) =>
            d.href ? (
              <a key={d.id} href={d.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-brand hover:underline">
                {d.label} <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            ) : (
              <span key={d.id} className="text-muted">{d.label}</span>
            ),
          )}
        </div>
      )}
      <fieldset className="space-y-2 text-sm text-ink">
        <legend className="mb-1 font-medium">How did you check their ID?</legend>
        {identity.docsWaiting && (
          <label className="flex items-start gap-2">
            <input type="radio" name="how" value="documents" defaultChecked className="mt-0.5 h-4 w-4 accent-brand" />
            <span>Their uploaded documents look right</span>
          </label>
        )}
        <label className="flex items-start gap-2">
          <input type="radio" name="how" value="in_person" defaultChecked={!identity.docsWaiting} className="mt-0.5 h-4 w-4 accent-brand" />
          <span>I checked their National ID (or passport): in person, or the ID photos shown above</span>
        </label>
      </fieldset>
      <input name="note" maxLength={500} placeholder="Note (optional)" aria-label="Note (optional)" className={inputClass} />
      <SubmitButton size="sm" pendingText="Saving…" className="w-full">
        <IdCard className="h-4 w-4" aria-hidden="true" /> Mark ID as checked
      </SubmitButton>
    </ActionForm>
  );
}

function ApprovePanel({ userId, firstName, fee, identity }: { userId: string; firstName: string; fee: MemberStepsProps["fee"]; identity: MemberStepsProps["identity"] }) {
  const feeLeft = fee.state !== "done";
  const idLeft = identity.state !== "done";
  return (
    <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
      <ActionForm action={approveMemberAction} className="space-y-3">
        <input type="hidden" name="id" value={userId} />
        {(feeLeft || idLeft) && <p className="text-sm text-muted">You can finish the remaining steps here and approve in one go:</p>}
        {feeLeft &&
          (fee.canConfirm ? (
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-ink">They paid {fee.amount} by…</span>
              <select name="method" required defaultValue={PAYMENT_METHODS.find((m) => m === fee.reportedMethod) ?? ""} className={inputClass}>
                <option value="" disabled>Choose…</option>
                {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>)}
              </select>
            </label>
          ) : (
            <p className="text-sm text-muted">The fee must be confirmed by an admin who handles payments.</p>
          ))}
        {idLeft && (
          <label className="flex items-start gap-2 text-sm text-ink">
            <input type="checkbox" name="idInPerson" value="1" className="mt-0.5 h-4 w-4 accent-brand" />
            <span>
              I checked their National ID (or passport): in person, or the ID photos shown above
              {identity.docsWaiting && <span className="block text-xs text-muted">Not needed if their uploaded documents look right; approving also approves them.</span>}
            </span>
          </label>
        )}
        {!feeLeft && !idLeft && <Done>Fee and ID are done. Approve to let them start using Looso.</Done>}
        <input name="note" maxLength={500} placeholder="Note (optional)" aria-label="Note (optional)" className={inputClass} />
        <SubmitButton variant="primary" pendingText="Approving… (a few seconds)" className="w-full">
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Approve {firstName}
        </SubmitButton>
      </ActionForm>

      <details className="self-start rounded-2xl border border-line bg-card p-3 sm:w-44">
        <summary className="flex cursor-pointer list-none items-center justify-center gap-1.5 text-sm font-semibold text-danger [&::-webkit-details-marker]:hidden">
          <UserX className="h-4 w-4" aria-hidden="true" /> Deny…
        </summary>
        <ActionForm action={denyMemberAction} className="mt-3 space-y-2">
          <input type="hidden" name="id" value={userId} />
          <textarea name="note" required minLength={3} maxLength={1000} rows={3} placeholder="Reason (they will see it)" aria-label="Reason for denying" className={inputClass} />
          <SubmitButton variant="danger" size="sm" pendingText="Saving…" className="w-full">Deny</SubmitButton>
        </ActionForm>
      </details>
    </div>
  );
}

function Done({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-sm font-medium text-success">
      <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> {children}
    </p>
  );
}
