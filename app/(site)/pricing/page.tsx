import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import {
  ArrowRight,
  Banknote,
  Briefcase,
  Building2,
  Check,
  Crown,
  Handshake,
  Megaphone,
  MousePointerClick,
  ShieldCheck,
  Sparkles,
  Star,
  UserRound,
  Zap,
} from "lucide-react";
import { getSettings } from "@/lib/settings";
import {
  AD_PACKAGES,
  AD_PACKAGE_KEYS,
  BULK_HIRING_FEATURES,
  COMPANY_VERIFICATION,
  FEATURED_LISTING,
  FEATURED_LISTING_FEATURES,
  FEATURED_PROVIDER,
  FEATURED_PROVIDER_FEATURES,
  INTRODUCTORY_NOTE,
  JOB_POSTING_RULES,
  JOB_PROMOTIONS,
  JOB_PROMOTION_KEYS,
  LAUNCH_OFFER_MONTHS,
  PREMIUM_PROFILE,
  PREMIUM_PROFILE_FEATURES,
  SINGLE_JOB_POST,
  SUBSCRIPTION,
  SUBSCRIPTION_BENEFITS,
  VERIFICATION_RULES,
  WORKER_FREE,
  launchOfferActive,
  type AdPackageKey,
} from "@/lib/domain/pricing";
import { ButtonLink, cx } from "@/components/ui/primitives";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from "@/lib/domain/payment-methods";
import { SitePageSkeleton } from "@/components/layout/site-page-skeleton";

export const metadata: Metadata = {
  title: "Pricing: job posting, ads and membership in Hawassa",
  description: "Looso prices in Ethiopian Birr: 200 ETB lifetime membership for job seekers, free employer registration, company verification, job posting subscriptions, ads and promotions.",
  alternates: { canonical: "/pricing" },
};

/** "2,000" (number only; the ETB unit is shown separately and smaller). */
const n = (minor: number) => (minor / 100).toLocaleString("en-US");

type Kind = "lifetime" | "monthly" | "yearly" | "promotion" | "free";
const KIND: Record<Kind, { label: string; className: string }> = {
  lifetime: { label: "One-time · lifetime", className: "bg-success/10 text-success" },
  monthly: { label: "Monthly", className: "bg-brand-50 text-brand" },
  yearly: { label: "Yearly", className: "bg-brand-50 text-brand" },
  promotion: { label: "Optional promotion", className: "bg-gold-50 text-gold-600" },
  free: { label: "Free", className: "bg-success/10 text-success" },
};
function Tag({ kind }: { kind: Kind }) {
  return <span className={cx("inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold", KIND[kind].className)}>{KIND[kind].label}</span>;
}

function Price({ minor, per, size = "lg" }: { minor: number; per?: string; size?: "lg" | "md" }) {
  return (
    <p className="flex items-baseline gap-1.5">
      <span className={cx("font-display font-extrabold tracking-tight text-ink", size === "lg" ? "text-4xl" : "text-2xl")}>{n(minor)}</span>
      <span className="text-sm font-semibold text-muted">ETB{per ? ` / ${per}` : ""}</span>
    </p>
  );
}

function Checklist({ items }: { items: ReactNode[] }) {
  return (
    <ul className="space-y-2 text-sm text-ink">
      {items.map((it, i) => (
        <li key={i} className="flex gap-2">
          <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" /> <span>{it}</span>
        </li>
      ))}
    </ul>
  );
}

function SectionTitle({ id, eyebrow, title, text }: { id: string; eyebrow: string; title: string; text?: string }) {
  return (
    <div id={id} className="scroll-mt-24">
      <p className="text-sm font-semibold text-brand">{eyebrow}</p>
      <h2 className="mt-1 font-display text-2xl font-bold text-ink sm:text-3xl">{title}</h2>
      {text && <p className="mt-1 max-w-2xl text-muted">{text}</p>}
    </div>
  );
}

/** Ad tiers get their medal colour as a top stripe and icon tint. */
const TIER: Record<AdPackageKey, { stripe: string; tint: string }> = {
  SILVER: { stripe: "bg-[#8e9aa8]", tint: "text-[#6f7c8b]" },
  GOLD: { stripe: "bg-gold", tint: "text-gold-600" },
  PLATINUM: { stripe: "bg-[#5b6b82]", tint: "text-[#5b6b82]" },
  DIAMOND: { stripe: "bg-[#2a78d6]", tint: "text-[#2a78d6]" },
};

async function PricingContent() {
  await connection();
  const settings = await getSettings();
  const membership = settings.registrationFeeMinor;
  const S = SUBSCRIPTION.SMALL;
  const L = SUBSCRIPTION.LARGE;
  const launch = launchOfferActive(settings.adLaunchOfferEndsOn);
  const launchEnds = launch ? new Date(`${settings.adLaunchOfferEndsOn}T12:00:00+03:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : null;

  return (
    <div>
      {/* Hero */}
      <section className="bg-brand-deep text-white">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16">
          <p className="text-sm font-semibold text-gold">Pricing in Ethiopian Birr</p>
          <h1 className="mt-2 max-w-3xl font-display text-4xl font-extrabold tracking-tight sm:text-5xl">Pay once to work. Pay only for what you post.</h1>
          <p className="mt-4 max-w-2xl text-lg text-white/75">Clear prices, no surprises. Pay by Telebirr, CBE Birr, bank transfer, M-Pesa or cash at the Looso office, and an administrator confirms it.</p>

          <div className="mt-10 grid gap-4 sm:grid-cols-3">
            {[
              { icon: <UserRound className="h-5 w-5" />, big: membership === 0 ? "Free" : `${n(membership)} ETB`, small: "Job seekers & workers", note: "Once, for life. Applying is always free." },
              { icon: <Building2 className="h-5 w-5" />, big: "Free", small: "Employer registration", note: `Company verification from ${n(COMPANY_VERIFICATION.SMALL)} ETB, one time.` },
              { icon: <Briefcase className="h-5 w-5" />, big: `${n(S.MONTHLY)} ETB`, small: "Job posting, per month", note: `Or ${n(SINGLE_JOB_POST.amount)} ETB for a single 30-day post.` },
            ].map((c) => (
              <div key={c.small} className="rounded-2xl border border-white/15 bg-white/5 p-5">
                <span className="inline-flex rounded-xl bg-gold p-2 text-on-gold" aria-hidden="true">{c.icon}</span>
                <p className="mt-4 font-display text-4xl font-extrabold text-gold">{c.big}</p>
                <p className="mt-1 font-semibold">{c.small}</p>
                <p className="mt-1 text-sm text-white/65">{c.note}</p>
              </div>
            ))}
          </div>

          <nav aria-label="Jump to" className="mt-8 flex flex-wrap gap-2 text-sm">
            {[
              ["#job-seekers", "For job seekers"],
              ["#employers", "For employers"],
              ["#advertising", "Advertising"],
              ["#promotions", "Job promotions"],
              ["#other-services", "Other services"],
              ["#how-to-pay", "How to pay"],
            ].map(([href, label]) => (
              <a key={href} href={href} className="rounded-full bg-white/10 px-3.5 py-1.5 font-medium ring-1 ring-white/20 hover:bg-white/20">
                {label}
              </a>
            ))}
          </nav>
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-16 px-4 py-14 sm:px-6">
        {/* 1. Job seekers */}
        <section className="space-y-6">
          <SectionTitle id="job-seekers" eyebrow="1 · Job seekers & skilled workers" title="One payment. Lifetime access." />
          <div className="grid overflow-hidden rounded-3xl border border-line bg-card lg:grid-cols-[1fr_1.2fr]">
            <div className="flex flex-col justify-between gap-6 border-b border-line bg-success/5 p-8 lg:border-b-0 lg:border-r">
              <div>
                <Tag kind="lifetime" />
                <p className="mt-4 text-sm font-semibold text-muted">Registration & lifetime membership</p>
                <div className="mt-1">{membership === 0 ? <p className="font-display text-5xl font-extrabold text-ink">Free</p> : <Price minor={membership} />}</div>
                <p className="mt-2 text-sm text-ink">Pay once. No monthly or yearly renewal, ever.</p>
              </div>
              <ButtonLink href="/register" variant="gold" className="w-fit">
                Join as a worker <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </ButtonLink>
            </div>
            <div className="p-8">
              <p className="mb-4 font-semibold text-ink">Included free after membership</p>
              <Checklist items={[...WORKER_FREE]} />
              <p className="mt-6 flex items-start gap-2 rounded-xl bg-canvas p-3 text-sm text-muted">
                <Handshake className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                No fees for applying for jobs. Selected job seekers may receive a sponsored (free) lifetime membership.
              </p>
            </div>
          </div>
        </section>

        {/* 2 + 3. Employers */}
        <section className="space-y-6">
          <SectionTitle id="employers" eyebrow="2–3 · Employers & companies" title="Register free. Verify once. Post as you grow." text="Prices depend on your company size. A subscription lets you post unlimited standard jobs within your active-vacancy limit." />
          <div className="grid gap-6 md:grid-cols-2">
            {(
              [
                { key: "SMALL", name: "Small & medium business", size: "1–99 employees", p: S, verify: COMPANY_VERIFICATION.SMALL, icon: <Building2 className="h-5 w-5" /> },
                { key: "LARGE", name: "Large company", size: "100+ employees", p: L, verify: COMPANY_VERIFICATION.LARGE, icon: <Crown className="h-5 w-5" /> },
              ] as const
            ).map((plan) => (
              <article key={plan.key} className={cx("flex flex-col rounded-3xl border bg-card p-7", plan.key === "LARGE" ? "border-brand ring-1 ring-brand/30" : "border-line")}>
                <div className="flex items-center gap-3">
                  <span className="rounded-xl bg-brand-50 p-2.5 text-brand" aria-hidden="true">{plan.icon}</span>
                  <div>
                    <h3 className="text-lg font-bold text-ink">{plan.name}</h3>
                    <p className="text-sm text-muted">{plan.size}</p>
                  </div>
                </div>
                <div className="mt-6 grid grid-cols-2 gap-4 border-y border-line py-5">
                  <div>
                    <Tag kind="monthly" />
                    <div className="mt-2"><Price minor={plan.p.MONTHLY} per="month" size="md" /></div>
                  </div>
                  <div>
                    <Tag kind="yearly" />
                    <div className="mt-2"><Price minor={plan.p.YEARLY} per="year" size="md" /></div>
                    <p className="mt-1 text-xs font-semibold text-success">Save {n(plan.p.MONTHLY * 12 - plan.p.YEARLY)} ETB a year</p>
                  </div>
                </div>
                <div className="mt-5 flex-1">
                  <Checklist
                    items={[
                      <>Up to <strong>{plan.p.maxVacancies} active vacancies</strong> at a time</>,
                      ...SUBSCRIPTION_BENEFITS,
                      <>Basic employer registration: <strong>free</strong></>,
                      <>Company verification: <strong>{n(plan.verify)} ETB</strong>, one time</>,
                    ]}
                  />
                </div>
                <ButtonLink href="/register?type=employer" variant={plan.key === "LARGE" ? "primary" : "outline"} className="mt-6 w-full">
                  Register your company
                </ButtonLink>
              </article>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-dashed border-gold/60 bg-gold-50/50 p-5">
            <span className="rounded-xl bg-gold p-2.5 text-on-gold" aria-hidden="true"><Briefcase className="h-5 w-5" /></span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-ink">Just one vacancy? No subscription needed.</p>
              <p className="text-sm text-muted">Post a single job for {SINGLE_JOB_POST.days} days.</p>
            </div>
            <Price minor={SINGLE_JOB_POST.amount} per={`${SINGLE_JOB_POST.days} days`} size="md" />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-line bg-card p-5">
              <p className="mb-3 flex items-center gap-2 font-semibold text-ink"><ShieldCheck className="h-4 w-4 text-brand" aria-hidden="true" /> Company verification</p>
              <Checklist items={[...VERIFICATION_RULES]} />
            </div>
            <div className="rounded-2xl border border-line bg-card p-5">
              <p className="mb-3 flex items-center gap-2 font-semibold text-ink"><Briefcase className="h-4 w-4 text-brand" aria-hidden="true" /> Job posting rules</p>
              <Checklist items={[...JOB_POSTING_RULES]} />
            </div>
          </div>
        </section>

        {/* 4. Advertising */}
        <section className="space-y-6">
          <SectionTitle id="advertising" eyebrow="4 · Website advertisement packages" title="Put your business in front of Hawassa." text="For businesses and organizations advertising their products, services and brands on Looso." />
          {launch && (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-gold p-4 text-on-gold">
              <Sparkles className="h-5 w-5 shrink-0" aria-hidden="true" />
              <p className="font-semibold">Launch offer: every package at half price for the first {LAUNCH_OFFER_MONTHS} months of our launch campaign{launchEnds ? `, until ${launchEnds}` : ""}.</p>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {AD_PACKAGE_KEYS.map((k) => {
              const p = AD_PACKAGES[k];
              return (
                <article key={k} className="relative flex flex-col overflow-hidden rounded-2xl border border-line bg-card">
                  <span aria-hidden="true" className={cx("h-1.5", TIER[k].stripe)} />
                  <div className="flex flex-1 flex-col p-5">
                    <p className={cx("flex items-center gap-1.5 text-sm font-bold uppercase tracking-wide", TIER[k].tint)}>
                      <Megaphone className="h-4 w-4" aria-hidden="true" /> {p.label}
                    </p>
                    {launch ? (
                      <>
                        <div className="mt-3"><Price minor={p.launchAmount} size="md" /></div>
                        <p className="text-sm text-muted"><s>{n(p.amount)} ETB</s> official price</p>
                      </>
                    ) : (
                      <div className="mt-3"><Price minor={p.amount} size="md" /></div>
                    )}
                    <p className="text-sm font-medium text-ink">{p.days} days</p>
                    <ul className="mt-3 flex-1 space-y-1.5 text-sm text-muted">
                      {p.features.map((f) => (
                        <li key={f} className="flex gap-1.5"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" /> {f}</li>
                      ))}
                    </ul>
                    {k === "DIAMOND" && <span className="mt-3 w-fit rounded-full bg-brand px-2.5 py-0.5 text-[11px] font-bold text-on-brand">Biggest reach</span>}
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* 5. Featured job promotion */}
        <section className="space-y-6">
          <SectionTitle id="promotions" eyebrow="5 · Featured job promotion" title="Stand out when it matters." text="Optional. Boost one job from your Plans & promotions page whenever you need more applicants." />
          <div className="grid gap-4 md:grid-cols-2">
            {JOB_PROMOTION_KEYS.map((k) => {
              const p = JOB_PROMOTIONS[k];
              const urgent = k === "URGENT";
              return (
                <article key={k} className={cx("flex flex-col rounded-3xl border bg-card p-7", urgent ? "border-gold ring-1 ring-gold/40" : "border-line")}>
                  <div className="flex items-center justify-between">
                    <span className="rounded-xl bg-gold-50 p-2.5 text-gold-600" aria-hidden="true">{urgent ? <Zap className="h-5 w-5" /> : <Star className="h-5 w-5" />}</span>
                    <Tag kind="promotion" />
                  </div>
                  <h3 className="mt-4 text-lg font-bold text-ink">{p.label}</h3>
                  <div className="mt-2"><Price minor={p.amount} per={`${p.days} days`} size="md" /></div>
                  <div className="mt-4 flex-1"><Checklist items={[...p.features]} /></div>
                </article>
              );
            })}
          </div>
          <p className="flex items-start gap-2 rounded-xl bg-canvas p-4 text-sm text-muted">
            <Briefcase className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
            Standard job postings remain included in employer subscriptions or available through the individual posting option.
          </p>
        </section>

        {/* 6. Other paid services */}
        <section className="space-y-6">
          <SectionTitle id="other-services" eyebrow="6 · Other paid services" title="More ways to be seen." />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: <Crown className="h-5 w-5" />, title: "Premium business profile", price: <><Price minor={PREMIUM_PROFILE.MONTHLY} per="month" size="md" /><p className="text-sm text-muted">or {n(PREMIUM_PROFILE.YEARLY)} ETB / 12 months</p></>, items: PREMIUM_PROFILE_FEATURES },
              { icon: <Sparkles className="h-5 w-5" />, title: "Featured service provider", price: <Price minor={FEATURED_PROVIDER.amount} per={`${FEATURED_PROVIDER.days} days`} size="md" />, items: FEATURED_PROVIDER_FEATURES },
              { icon: <Building2 className="h-5 w-5" />, title: "Featured business listing", price: <Price minor={FEATURED_LISTING.amount} per={`${FEATURED_LISTING.days} days`} size="md" />, items: FEATURED_LISTING_FEATURES },
              { icon: <Handshake className="h-5 w-5" />, title: "Bulk hiring & recruitment assistance", price: <p className="font-display text-2xl font-extrabold text-ink">Custom quote</p>, items: BULK_HIRING_FEATURES },
            ].map((x) => (
              <article key={x.title} className="flex flex-col rounded-2xl border border-line bg-card p-5">
                <span className="w-fit rounded-xl bg-brand-50 p-2.5 text-brand" aria-hidden="true">{x.icon}</span>
                <h3 className="mt-4 font-bold text-ink">{x.title}</h3>
                <div className="mt-2">{x.price}</div>
                <div className="mt-3"><Checklist items={[...x.items]} /></div>
              </article>
            ))}
          </div>
        </section>

        {/* How to pay */}
        <section className="space-y-6">
          <SectionTitle id="how-to-pay" eyebrow="How paying works" title="Three simple steps." />
          <ol className="grid gap-4 md:grid-cols-3">
            {[
              { icon: <Banknote className="h-5 w-5" />, title: "Pay", text: `By ${PAYMENT_METHODS.filter((m) => m !== "cash_office").map((m) => PAYMENT_METHOD_LABELS[m]).join(", ")}, or in cash at the Looso office.` },
              { icon: <MousePointerClick className="h-5 w-5" />, title: "Press “I have paid”", text: "On your account status or Plans & promotions page, say how you paid." },
              { icon: <ShieldCheck className="h-5 w-5" />, title: "We confirm it", text: "A Looso administrator checks the payment and the service starts at once. You get a receipt." },
            ].map((s, i) => (
              <li key={s.title} className="rounded-2xl border border-line bg-card p-5">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand font-bold text-on-brand">{i + 1}</span>
                  <span className="text-brand" aria-hidden="true">{s.icon}</span>
                </div>
                <h3 className="mt-4 font-bold text-ink">{s.title}</h3>
                <p className="mt-1 text-sm text-muted">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Questions */}
        <section className="space-y-4">
          <SectionTitle id="questions" eyebrow="Questions" title="Good to know" />
          <div className="divide-y divide-line rounded-2xl border border-line bg-card">
            {[
              ["Do job seekers ever pay again?", "No. The 200 ETB membership is one time, for life. There are no renewals and no fees for applying for jobs."],
              ["Is it free to register as an employer?", "Yes. You only pay the one-time company verification fee (300 ETB for 1–99 employees, 500 ETB for 100+) before posting jobs. A Looso admin reviews your business licence too: payment alone does not guarantee the verified badge, and selected launch partners may be verified free."],
              ["How long does a job posting stay up?", "30 days from publishing. You can renew it from your jobs list while your subscription is active, or pay 100 ETB for a single 30-day post."],
              ["What happens when my subscription ends?", "Your jobs stay saved but are hidden from workers until you renew. Renewing early adds the time after your current end date, so you never lose days."],
              ["What counts as an active vacancy?", "A published job. Small and medium businesses can have up to 5 at a time, large companies up to 20. Single paid posts don't count toward the limit."],
              ["Will prices change?", INTRODUCTORY_NOTE],
            ].map(([q, a]) => (
              <details key={q} className="group px-5 py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-ink [&::-webkit-details-marker]:hidden">
                  {q}
                  <span className="text-xl text-muted transition-transform group-open:rotate-45" aria-hidden="true">+</span>
                </summary>
                <p className="mt-2 text-sm text-muted">{a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* Final call to action */}
        <section className="flex flex-col items-start gap-6 rounded-3xl bg-brand-deep p-8 text-white sm:flex-row sm:items-center sm:justify-between sm:p-10">
          <div>
            <h2 className="font-display text-2xl font-bold sm:text-3xl">Every skill has value.</h2>
            <p className="mt-1 text-white/75">Join Looso today: job seekers once for life, employers free to start.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/register" variant="gold">
              <UserRound className="h-4 w-4" aria-hidden="true" /> Join as a worker
            </ButtonLink>
            <ButtonLink href="/register?type=employer" className="bg-white/10 text-white ring-1 ring-white/25 hover:bg-white/20">
              <Building2 className="h-4 w-4" aria-hidden="true" /> Register a company
            </ButtonLink>
          </div>
        </section>
      </div>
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
