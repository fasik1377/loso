import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { BadgeCheck, Briefcase, Building2, CheckCircle2, Megaphone, Sparkles, Star, UserRound } from "lucide-react";
import { getSettings } from "@/lib/settings";
import {
  AD_PACKAGES,
  AD_PACKAGE_KEYS,
  COMPANY_SIZE_LABEL,
  COMPANY_VERIFICATION,
  FEATURED_LISTING,
  FEATURED_PROVIDER,
  INTRODUCTORY_NOTE,
  JOB_PROMOTIONS,
  JOB_PROMOTION_KEYS,
  PREMIUM_PROFILE,
  SINGLE_JOB_POST,
  SUBSCRIPTION,
  WORKER_FREE,
  birr,
} from "@/lib/domain/pricing";
import { ButtonLink, Card, CardBody, cx } from "@/components/ui/primitives";
import { SitePageSkeleton } from "@/components/layout/site-page-skeleton";

export const metadata: Metadata = {
  title: "Pricing",
  description: "Looso prices in Ethiopian Birr: 200 ETB lifetime membership for job seekers, free employer registration, company verification, job posting subscriptions, ads and promotions.",
  alternates: { canonical: "/pricing" },
};

type Kind = "lifetime" | "monthly" | "yearly" | "promotion" | "free" | "custom";
const KIND: Record<Kind, { label: string; className: string }> = {
  lifetime: { label: "One-time · lifetime", className: "bg-success/10 text-success" },
  monthly: { label: "Monthly", className: "bg-brand-50 text-brand" },
  yearly: { label: "Yearly", className: "bg-brand-50 text-brand" },
  promotion: { label: "Optional promotion", className: "bg-gold-50 text-gold-600" },
  free: { label: "Free", className: "bg-success/10 text-success" },
  custom: { label: "Custom pricing", className: "bg-canvas text-muted" },
};

function Tag({ kind }: { kind: Kind }) {
  return <span className={cx("inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold", KIND[kind].className)}>{KIND[kind].label}</span>;
}

function Row({ name, note, price, kind }: { name: ReactNode; note?: ReactNode; price: string; kind: Kind }) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
      <div className="min-w-0 flex-1">
        <p className="font-medium text-ink">{name}</p>
        {note && <p className="text-sm text-muted">{note}</p>}
      </div>
      <Tag kind={kind} />
      <p className="w-28 text-right font-bold text-ink">{price}</p>
    </li>
  );
}

function Section({ n, icon, title, intro, children }: { n: number; icon: ReactNode; title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <Card>
      <CardBody>
        <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand text-xs font-bold text-on-brand" aria-hidden="true">{n}</span>
          <span className="text-brand" aria-hidden="true">{icon}</span> {title}
        </h2>
        {intro && <p className="mt-1 text-sm text-muted">{intro}</p>}
        <ul className="mt-2 divide-y divide-line">{children}</ul>
      </CardBody>
    </Card>
  );
}

async function PricingContent() {
  await connection();
  const settings = await getSettings();
  const membership = settings.registrationFeeMinor;
  const S = SUBSCRIPTION.SMALL;
  const L = SUBSCRIPTION.LARGE;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold text-ink">Pricing</h1>
        <p className="max-w-3xl text-muted">
          Simple prices in Ethiopian Birr (ETB). Pay in cash at the Looso office or by bank / Telebirr transfer, then press “I have paid”; a Looso administrator confirms it. {INTRODUCTORY_NOTE}
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          {(["lifetime", "monthly", "yearly", "promotion"] as const).map((k) => <Tag key={k} kind={k} />)}
        </div>
      </header>

      <Section n={1} icon={<UserRound className="h-5 w-5" />} title="Job seekers & skilled workers" intro="One payment, for life. Applying for jobs never costs extra.">
        <Row name="Registration and lifetime membership" note="Pay once. No monthly or yearly renewal, ever." price={membership === 0 ? "Free" : birr(membership)} kind="lifetime" />
        {WORKER_FREE.map((f) => (
          <Row key={f} name={f} price="Free" kind="free" />
        ))}
        <li className="py-3 text-sm text-muted">Selected job seekers may receive a sponsored (free) lifetime membership.</li>
      </Section>

      <Section n={2} icon={<BadgeCheck className="h-5 w-5" />} title="Employers & companies" intro="Registering is free. Verifying your company is a one-time fee by company size.">
        <Row name="Basic employer registration" price="Free" kind="free" />
        <Row name={`Company verification (${COMPANY_SIZE_LABEL.SMALL})`} price={birr(COMPANY_VERIFICATION.SMALL)} kind="lifetime" />
        <Row name={`Company verification (${COMPANY_SIZE_LABEL.LARGE})`} price={birr(COMPANY_VERIFICATION.LARGE)} kind="lifetime" />
      </Section>

      <Card>
        <CardBody>
          <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand text-xs font-bold text-on-brand" aria-hidden="true">3</span>
            <Briefcase className="h-5 w-5 text-brand" aria-hidden="true" /> Job posting subscription
          </h2>
          <p className="mt-1 text-sm text-muted">Unlimited standard job posts within your active-vacancy limit.</p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[32rem] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-muted">
                  <th className="py-2 font-medium">Company size</th>
                  <th className="py-2 font-medium">Monthly</th>
                  <th className="py-2 font-medium">Yearly</th>
                  <th className="py-2 font-medium">Active vacancies</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {(
                  [
                    ["1–99 employees", S],
                    ["100+ employees", L],
                  ] as const
                ).map(([label, p]) => (
                  <tr key={label}>
                    <td className="py-3 font-medium text-ink">{label}</td>
                    <td className="py-3 font-bold text-ink">{birr(p.MONTHLY)}</td>
                    <td className="py-3 font-bold text-ink">
                      {birr(p.YEARLY)} <span className="text-xs font-normal text-success">save {birr(p.MONTHLY * 12 - p.YEARLY)}</span>
                    </td>
                    <td className="py-3 text-ink">Up to {p.maxVacancies}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="mt-2 divide-y divide-line border-t border-line">
            <Row name="Single job post without a subscription" note={`One job, shown to workers for ${SINGLE_JOB_POST.days} days.`} price={`${birr(SINGLE_JOB_POST.amount)}`} kind="promotion" />
          </ul>
        </CardBody>
      </Card>

      <Section n={4} icon={<Megaphone className="h-5 w-5" />} title="Website advertisement packages">
        {AD_PACKAGE_KEYS.map((k) => {
          const p = AD_PACKAGES[k];
          return <Row key={k} name={`${p.label} · ${p.days} days`} note={p.benefit} price={birr(p.amount)} kind="promotion" />;
        })}
      </Section>

      <Section n={5} icon={<Sparkles className="h-5 w-5" />} title="Featured job promotion" intro="Your job is shown first, with a badge.">
        {JOB_PROMOTION_KEYS.map((k) => {
          const p = JOB_PROMOTIONS[k];
          return <Row key={k} name={`${p.label} · ${p.days} days`} price={birr(p.amount)} kind="promotion" />;
        })}
      </Section>

      <Section n={6} icon={<Star className="h-5 w-5" />} title="Other paid services">
        <Row name="Premium business profile" note="Premium badge, listed first among companies hiring." price={`${birr(PREMIUM_PROFILE.MONTHLY)}`} kind="monthly" />
        <Row name="Premium business profile" price={`${birr(PREMIUM_PROFILE.YEARLY)}`} kind="yearly" />
        <Row name={`Featured service provider · ${FEATURED_PROVIDER.days} days`} note="Workers: shown first to customers." price={birr(FEATURED_PROVIDER.amount)} kind="promotion" />
        <Row name={`Featured business listing · ${FEATURED_LISTING.days} days`} price={birr(FEATURED_LISTING.amount)} kind="promotion" />
        <Row name="Recruitment assistance and bulk hiring" note={<Link href="/contact" className="text-brand underline">Contact us</Link>} price="On request" kind="custom" />
      </Section>

      <Card>
        <CardBody className="flex flex-wrap items-center gap-4">
          <CheckCircle2 className="h-6 w-6 text-success" aria-hidden="true" />
          <p className="min-w-0 flex-1 text-sm text-ink">
            Job seekers pay 200 ETB once and never again: no fees for applying, no renewals. Employers register for free.
          </p>
          <div className="flex flex-wrap gap-2">
            <ButtonLink href="/register" variant="gold">
              <UserRound className="h-4 w-4" aria-hidden="true" /> Join as a worker
            </ButtonLink>
            <ButtonLink href="/register?type=employer" variant="outline">
              <Building2 className="h-4 w-4" aria-hidden="true" /> Register a company
            </ButtonLink>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}

export default function PricingPage() {
  return (
    <Suspense fallback={<SitePageSkeleton />}>
      <PricingContent />
    </Suspense>
  );
}
