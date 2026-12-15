/**
 * How a payment reaches Looso (pricing section 7: Telebirr, CBE Birr, bank transfer and M-Pesa,
 * plus cash at the office). Shared by every "I have paid" form and the admin's "payment received" forms.
 */
export const PAYMENT_METHODS = ["telebirr_transfer", "cbe_birr", "bank_transfer", "mpesa", "cash_office"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  telebirr_transfer: "Telebirr",
  cbe_birr: "CBE Birr",
  bank_transfer: "Bank transfer / deposit",
  mpesa: "M-Pesa (where supported)",
  cash_office: "Cash (handed to a Looso admin)",
};

export const paymentMethodLabel = (m: string | null | undefined) => (m && m in PAYMENT_METHOD_LABELS ? PAYMENT_METHOD_LABELS[m as PaymentMethod] : m ?? "—");
