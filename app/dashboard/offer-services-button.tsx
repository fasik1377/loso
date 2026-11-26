"use client";

import { Store } from "lucide-react";
import { offerServicesAction } from "@/lib/actions/member";
import { ActionForm, SubmitButton } from "@/components/ui/form";

/** One click: switch on "I offer services to customers" so the worker appears in the lists. */
export function OfferServicesButton() {
  return (
    <ActionForm action={offerServicesAction} className="inline-block space-y-2">
      <SubmitButton size="sm" variant="gold" pendingText="Saving…">
        <Store className="h-4 w-4" aria-hidden="true" /> Show me to customers
      </SubmitButton>
    </ActionForm>
  );
}
