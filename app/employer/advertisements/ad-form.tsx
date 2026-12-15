"use client";

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { createAdAction } from "@/lib/actions/employer";
import { AD_PACKAGES, AD_PACKAGE_KEYS, birr, type AdPackageKey } from "@/lib/domain/pricing";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from "@/lib/domain/payment-methods";
import { ActionForm, Field, Input, SubmitButton, inputClass } from "@/components/ui/form";
import { cx } from "@/components/ui/primitives";

/**
 * Advertise on Looso: choose a package (Silver … Diamond); it sets the length, placements and price.
 * `launch` = the launch offer is on (half price); the server decides and charges the same.
 */
export function AdForm({ launch = false }: { launch?: boolean }) {
  const [pkg, setPkg] = useState<AdPackageKey>("GOLD");
  const price = (k: AdPackageKey) => (launch ? AD_PACKAGES[k].launchAmount : AD_PACKAGES[k].amount);
  return (
    <ActionForm action={createAdAction}>
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-ink">Choose a package <span className="text-danger">*</span></legend>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {AD_PACKAGE_KEYS.map((k) => {
            const p = AD_PACKAGES[k];
            const active = pkg === k;
            return (
              <label key={k} className={cx("flex cursor-pointer flex-col rounded-xl border p-3 transition-colors", active ? "border-brand bg-brand-50/60 ring-2 ring-brand/30" : "border-line bg-card hover:border-brand/50")}>
                <input type="radio" name="packageKey" value={k} checked={active} onChange={() => setPkg(k)} className="sr-only" />
                <span className="flex items-center justify-between text-sm font-semibold text-ink">
                  {p.label} {active && <CheckCircle2 className="h-4 w-4 text-brand" aria-hidden="true" />}
                </span>
                <span className="text-lg font-bold text-brand">{birr(price(k))}</span>
                {launch && <span className="text-xs text-muted"><s>{birr(p.amount)}</s> · launch offer</span>}
                <span className="text-xs font-medium text-ink">{p.days} days</span>
                <ul className="mt-1 space-y-0.5 text-xs text-muted">
                  {p.features.map((f) => <li key={f}>• {f}</li>)}
                </ul>
              </label>
            );
          })}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Business name" name="businessName" required>
          <Input name="businessName" required maxLength={120} />
        </Field>
        <Field label="Headline" name="title" required hint="Max 80 characters">
          <Input name="title" required maxLength={80} />
        </Field>
        <Field label="Short text" name="body" hint="Max 200 characters, plain text only">
          <Input name="body" maxLength={200} />
        </Field>
        <Field label="Destination link (optional)" name="destinationUrl" hint="Must start with https:// or http://">
          <Input name="destinationUrl" type="url" maxLength={300} placeholder="https://" />
        </Field>
        <Field label="Contact phone" name="contactPhone">
          <Input name="contactPhone" type="tel" maxLength={30} />
        </Field>
        <Field label="Contact email" name="contactEmail">
          <Input name="contactEmail" type="email" maxLength={120} />
        </Field>
        <Field label="Start date" name="startsAt" required>
          <Input name="startsAt" type="date" required />
        </Field>
        <Field label="How did you pay?" name="paymentMethod" required>
          <select name="paymentMethod" required defaultValue="" className={inputClass}>
            <option value="" disabled>Choose…</option>
            {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>)}
          </select>
        </Field>
        <Field label="Transaction or receipt number (optional)" name="payerReference">
          <Input name="payerReference" maxLength={100} />
        </Field>
      </div>
      <Field label="Banner image (optional)" name="image" hint="JPG, PNG, WebP or iPhone HEIC, max 2 MB. Recommended 600×400. No SVG/HTML.">
        <Input name="image" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" />
      </Field>
      <p className="text-xs text-muted">The ad runs for {AD_PACKAGES[pkg].days} days from the start date. A Looso admin checks the ad and your payment, then it goes live. Social media promotions are arranged by the Looso team.</p>
      <SubmitButton variant="gold" pendingText="Submitting…">I have paid {birr(price(pkg))}: submit my ad</SubmitButton>
    </ActionForm>
  );
}
