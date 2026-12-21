import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { KeyRound } from "lucide-react";
import { requireUserPage, homePathFor } from "@/lib/auth/guards";
import { Card, CardBody } from "@/components/ui/primitives";
import { SitePageSkeleton } from "@/components/layout/site-page-skeleton";
import { PasswordForm } from "@/app/dashboard/settings/forms";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false, follow: false } };

/** Accounts created with a temporary password (e.g. new admins) must choose their own first. */
async function ForcedPasswordContent() {
  await connection();
  const user = await requireUserPage();
  if (!user.mustChangePassword) redirect(homePathFor(user));
  return (
    <div className="mx-auto max-w-md px-4 py-14 sm:px-6">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gold text-on-gold">
        <KeyRound className="h-7 w-7" aria-hidden="true" />
      </span>
      <h1 className="mt-5 font-display text-3xl font-bold text-ink">Choose your own password</h1>
      <p className="mt-2 text-muted">
        Your account was created with a temporary password. For your security, replace it now. Enter the temporary password as your current password.
      </p>
      <Card className="mt-6">
        <CardBody>
          <PasswordForm />
        </CardBody>
      </Card>
      <p className="mt-3 text-xs text-muted">Use at least 8 characters with letters and numbers. Never share your password, not even with Looso staff.</p>
    </div>
  );
}

export default function ForcedPasswordPage() {
  return (
    <Suspense fallback={<SitePageSkeleton />}>
      <ForcedPasswordContent />
    </Suspense>
  );
}
