import { Suspense } from "react";
import { SitePageSkeleton } from "@/components/layout/site-page-skeleton";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getSettings } from "@/lib/settings";
import { Card, CardBody } from "@/components/ui/primitives";
import { ContactForm } from "./contact-form";
import { phoneDisplay, phoneHref } from "@/lib/phone";

export const metadata: Metadata = {
  title: "Contact Looso in Hawassa",
  description: "Contact the Looso team in Hawassa, Sidama, with questions about jobs, workers, payments and verification: send a message, call or email us.",
  alternates: { canonical: "/contact" },
};

async function ContactPageContent() {
  await connection();
  const settings = await getSettings();
  return (
    <div className="mx-auto grid max-w-5xl gap-6 px-4 py-10 sm:px-6 md:grid-cols-[1fr_300px]">
      <div>
        <h1 className="text-3xl font-bold text-ink">Contact Looso</h1>
        <p className="mt-2 text-muted">Questions, support requests, disputes or problems to report — send us a message.</p>
        <Card className="mt-6">
          <CardBody>
            <ContactForm />
          </CardBody>
        </Card>
      </div>
      <aside className="space-y-3 text-sm">
        <h2 className="font-semibold text-ink">Other ways to reach us</h2>
        {settings.supportPhone ? <p>Phone: <a className="text-brand underline" href={phoneHref(settings.supportPhone)}>{phoneDisplay(settings.supportPhone)}</a></p> : null}
        {settings.supportEmail ? <p>Email: <a className="text-brand underline" href={`mailto:${settings.supportEmail}`}>{settings.supportEmail}</a></p> : null}
        {!settings.supportPhone && !settings.supportEmail && <p className="text-muted">Support contact details will be published soon. Please use the form.</p>}
        <p className="text-muted">To report a specific profile, job or message, use the &ldquo;Report&rdquo; link on that item so moderators get the details.</p>
      </aside>
    </div>
  );
}

// Live data streams in behind Suspense so navigation shows the page shell instantly.
export default function ContactPage() {
  return (
    <Suspense fallback={<SitePageSkeleton />}>
      <ContactPageContent />
    </Suspense>
  );
}
