"use client";

import { MapPin } from "lucide-react";
import { saveWorkDetailsAction } from "@/lib/actions/account";
import { ActionForm, Checkbox, Field, Input, Select, SubmitButton } from "@/components/ui/form";

const PRICING = [
  { value: "NEGOTIABLE", label: "Negotiable" },
  { value: "HOURLY", label: "Per hour" },
  { value: "DAILY", label: "Per day" },
  { value: "PER_JOB", label: "Per job" },
];

const AVAILABILITY = [
  { value: "AVAILABLE", label: "Available now" },
  { value: "BUSY", label: "Busy, but taking work" },
  { value: "UNAVAILABLE", label: "Not available yet" },
];

export interface WorkDetailsDefaults {
  headline: string;
  seeksJobs: boolean;
  offersServices: boolean;
  yearsExperience: string;
  availability: string;
  pricingMethod: string;
  priceMin: string;
  priceMax: string;
  areaIds: string[];
  categoryId: string;
  serviceTitle: string;
}

/** Step 3: what the worker does, their price and where they work (saved to their profile). */
export function WorkDetailsForm({
  defaults,
  areas,
  categories,
}: {
  defaults: WorkDetailsDefaults;
  areas: { id: string; label: string }[];
  categories: { value: string; label: string }[];
}) {
  return (
    <ActionForm action={saveWorkDetailsAction} className="space-y-4 rounded-lg border border-line p-4">
      <Field label="What do you do?" name="headline" hint="One line customers will see, e.g. “Electrician: home wiring and repairs”.">
        <Input name="headline" maxLength={120} defaultValue={defaults.headline} placeholder="e.g. Tailor: dresses and traditional clothes" />
      </Field>

      <div className="flex flex-wrap gap-6">
        <Checkbox name="offersServices" label="I offer services to customers" defaultChecked={defaults.offersServices} />
        <Checkbox name="seeksJobs" label="I'm looking for a job" defaultChecked={defaults.seeksJobs} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Main service (optional)" name="categoryId" hint="Customers find you under this category.">
          <Select name="categoryId" defaultValue={defaults.categoryId} options={categories} placeholder="Choose a category" />
        </Field>
        <Field label="Service title (optional)" name="serviceTitle">
          <Input name="serviceTitle" maxLength={100} defaultValue={defaults.serviceTitle} placeholder="e.g. House wiring and repairs" />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <Field label="How you charge" name="pricingMethod">
          <Select name="pricingMethod" defaultValue={defaults.pricingMethod || "NEGOTIABLE"} options={PRICING} />
        </Field>
        <Field label="Price from (birr)" name="priceMin">
          <Input name="priceMin" type="number" inputMode="numeric" min={0} step={10} defaultValue={defaults.priceMin} placeholder="e.g. 300" />
        </Field>
        <Field label="Price to (birr)" name="priceMax">
          <Input name="priceMax" type="number" inputMode="numeric" min={0} step={10} defaultValue={defaults.priceMax} placeholder="e.g. 800" />
        </Field>
        <Field label="Years of experience" name="yearsExperience">
          <Input name="yearsExperience" type="number" inputMode="numeric" min={0} max={60} defaultValue={defaults.yearsExperience} />
        </Field>
      </div>

      <Field label="Availability" name="availability">
        <Select name="availability" defaultValue={defaults.availability || "AVAILABLE"} options={AVAILABILITY} />
      </Field>

      {areas.length > 0 && (
        <fieldset>
          <legend className="mb-2 flex items-center gap-1.5 text-sm font-medium text-ink">
            <MapPin className="h-4 w-4 text-brand" aria-hidden="true" /> Areas you work in
          </legend>
          <div className="flex max-h-48 flex-wrap gap-2 overflow-y-auto">
            {areas.map((a) => (
              <label key={a.id} className="cursor-pointer">
                <input type="checkbox" name="areaIds" value={a.id} defaultChecked={defaults.areaIds.includes(a.id)} className="peer sr-only" />
                <span className="inline-block rounded-full border border-line bg-card px-3 py-1 text-sm text-ink transition-colors peer-checked:border-brand peer-checked:bg-brand peer-checked:text-on-brand peer-focus-visible:ring-2 peer-focus-visible:ring-brand">
                  {a.label}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <SubmitButton pendingText="Saving…">Save work details</SubmitButton>
    </ActionForm>
  );
}
