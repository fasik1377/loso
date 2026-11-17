/** How a registration fee reaches Looso. Shared by the worker's form and the admin's "payment received" form. */
export const PAYMENT_METHODS = ["cash_office", "bank_transfer", "telebirr_transfer"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash_office: "Cash (handed to a Looso admin)",
  bank_transfer: "Bank transfer / deposit",
  telebirr_transfer: "Telebirr transfer",
};

export const paymentMethodLabel = (m: string | null | undefined) => (m && m in PAYMENT_METHOD_LABELS ? PAYMENT_METHOD_LABELS[m as PaymentMethod] : m ?? "—");
