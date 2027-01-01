"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Briefcase, Building2, ShieldCheck, ShoppingBag } from "lucide-react";
import { createMemberAction } from "@/lib/actions/user-admin";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from "@/lib/domain/payment-methods";
import { inputClass } from "@/components/ui/form";
import { cx } from "@/components/ui/primitives";
import { StaffActionForm } from "./staff-forms";

type MemberType = "WORKER" | "CUSTOMER" | "EMPLOYER";

const TYPES: { value: MemberType; label: string; text: string; icon: ReactNode }[] = [
  { value: "WORKER", label: "Worker", text: "Offers services or looks for a job", icon: <Briefcase className="h-5 w-5" /> },
  { value: "EMPLOYER", label: "Company / employer", text: "Posts jobs and hires", icon: <Building2 className="h-5 w-5" /> },
  { value: "CUSTOMER", label: "Customer", text: "Hires workers for services", icon: <ShoppingBag className="h-5 w-5" /> },
];

function FeeSelect({ label }: { label: string }) {
  return (
    <label className="block max-w-sm">
      <Label>{label}</Label>
      <select name="fee" defaultValue="cash_office" className={inputClass}>
        {PAYMENT_METHODS.map((m) => <option key={m} value={m}>Paid: {PAYMENT_METHOD_LABELS[m]}</option>)}
        <option value="waived">Waive the fee</option>
        <option value="later">They will pay later</option>
      </select>
    </label>
  );
}

const Label = ({ children, required }: { children: ReactNode; required?: boolean }) => (
  <span className="mb-1 block text-sm font-medium text-ink">
    {children} {required && <span className="text-danger">*</span>}
  </span>
);

/**
 * Register a worker, company or customer on their behalf (super admin, or an agent in the field).
 * Staff who may not confirm payments or identities (e.g. agents) don't see those options: the
 * account then waits under New members until an admin checks it.
 */
export function AddMemberForm({ feeText, canTakeFee = true, canVerify = true, showStaffLink = false }: { feeText: string; canTakeFee?: boolean; canVerify?: boolean; showStaffLink?: boolean }) {
  const [type, setType] = useState<MemberType>("WORKER");
  return (
    <StaffActionForm action={createMemberAction} submitLabel="Add member" variant="gold">
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-ink">What kind of member?</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {TYPES.map((t) => (
            <label key={t.value} className={cx("flex cursor-pointer items-start gap-3 rounded-2xl border p-3 transition-colors", type === t.value ? "border-brand bg-brand-50/60 ring-2 ring-brand/30" : "border-line bg-card hover:border-brand/40")}>
              <input type="radio" name="type" value={t.value} checked={type === t.value} onChange={() => setType(t.value)} className="sr-only" />
              <span className={cx("rounded-xl p-2", type === t.value ? "bg-brand text-on-brand" : "bg-brand-50 text-brand")} aria-hidden="true">{t.icon}</span>
              <span>
                <span className="block font-semibold text-ink">{t.label}</span>
                <span className="block text-xs text-muted">{t.text}</span>
              </span>
            </label>
          ))}
        </div>
        {showStaffLink && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-muted">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Adding an admin, moderator or agent? Use <Link href="/admin/staff" className="font-semibold text-brand underline">Admins, agents &amp; access</Link>.
          </p>
        )}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <Label required>{type === "EMPLOYER" ? "Contact person's full name" : "Full name"}</Label>
          <input name="fullName" required maxLength={100} className={inputClass} />
        </label>
        <label className="block">
          <Label required>Phone number</Label>
          <input name="phone" type="tel" inputMode="tel" required placeholder="09XX XXX XXX" className={inputClass} />
        </label>
        <label className="block">
          <Label>Email (optional)</Label>
          <input name="email" type="email" maxLength={120} className={inputClass} />
        </label>
        {type === "WORKER" && (
          <label className="block">
            <Label>What they do (optional)</Label>
            <input name="headline" maxLength={120} placeholder="e.g. Makeup artist, Electrician" className={inputClass} />
          </label>
        )}
        {type === "EMPLOYER" && (
          <>
            <label className="block">
              <Label required>Company or business name</Label>
              <input name="companyName" maxLength={120} className={inputClass} />
            </label>
            <label className="block">
              <Label>Company size</Label>
              <select name="companySize" defaultValue="SMALL" className={inputClass}>
                <option value="SMALL">1–99 employees</option>
                <option value="LARGE">100+ employees</option>
              </select>
            </label>
            <label className="block">
              <Label>Type</Label>
              <select name="employerType" defaultValue="COMPANY" className={inputClass}>
                <option value="COMPANY">Company / organisation</option>
                <option value="INDIVIDUAL">Individual employer</option>
              </select>
            </label>
          </>
        )}
      </div>

      {type === "WORKER" && (
        <div className="space-y-3 rounded-2xl border border-line bg-canvas/60 p-4">
          <div className="flex flex-wrap gap-5 text-sm text-ink">
            <label className="flex items-center gap-2"><input type="checkbox" name="offersServices" defaultChecked className="h-4 w-4 accent-brand" /> Offers services to customers</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="seeksJobs" defaultChecked className="h-4 w-4 accent-brand" /> Looking for a job</label>
          </div>
          {canTakeFee ? <FeeSelect label={`Registration fee (${feeText})`} /> : <input type="hidden" name="fee" value="later" />}
          {canVerify && (
            <label className="flex items-start gap-2 text-sm text-ink">
              <input type="checkbox" name="idChecked" className="mt-0.5 h-4 w-4 accent-brand" />
              <span>I checked their National ID (or passport) in person</span>
            </label>
          )}
          <p className="text-xs text-muted">
            {canTakeFee && canVerify
              ? "With the fee settled and the ID checked, the account is active right away. Otherwise it waits under New members."
              : `The worker pays the registration fee (${feeText}) and uploads their ID after signing in. An admin then checks both and approves the account.`}
          </p>
        </div>
      )}

      {type === "EMPLOYER" && (
        <div className="space-y-3 rounded-2xl border border-line bg-canvas/60 p-4">
          {canTakeFee ? <FeeSelect label="Company verification fee (300 ETB for 1–99 employees, 500 ETB for 100+)" /> : <input type="hidden" name="fee" value="later" />}
          {canVerify && (
            <label className="flex items-start gap-2 text-sm text-ink">
              <input type="checkbox" name="licenceChecked" className="mt-0.5 h-4 w-4 accent-brand" />
              <span>I checked their business licence / registration</span>
            </label>
          )}
          <p className="text-xs text-muted">
            {canTakeFee && canVerify
              ? "With the fee settled and the licence checked, the company is active right away. Otherwise it waits under New members."
              : "The company pays the verification fee (300 ETB for 1–99 employees, 500 ETB for 100+) and uploads its business licence after signing in. An admin then approves it."}{" "}
            To show jobs to workers they also need a job posting plan (200 birr/month or 1,000 birr/year).
          </p>
        </div>
      )}

      {type === "CUSTOMER" && <p className="text-sm text-muted">Customers are active right away.</p>}
    </StaffActionForm>
  );
}
