/** National ID rules (pure, unit-tested). */

export const NATIONAL_ID_TYPES = ["FAYDA", "KEBELE_ID", "PASSPORT", "DRIVING_LICENSE"] as const;
export type NationalIdKind = (typeof NATIONAL_ID_TYPES)[number];

export const NATIONAL_ID_LABELS: Record<NationalIdKind, string> = {
  FAYDA: "Fayda National ID",
  KEBELE_ID: "Kebele ID",
  PASSPORT: "Passport",
  DRIVING_LICENSE: "Driving licence",
};

/** ID cards have two sides; passports only need the photo page. */
export function needsBackSide(type: NationalIdKind): boolean {
  return type !== "PASSPORT";
}

/** Removes spaces, dashes and dots and upper-cases letters. */
export function normalizeIdNumber(raw: string): string {
  return raw.replace(/[\s.\-/]/g, "").toUpperCase();
}

/** Returns an error message, or null when the number looks valid for its type. */
export function idNumberProblem(type: NationalIdKind, normalized: string): string | null {
  switch (type) {
    case "FAYDA":
      // Fayda FIN (12 digits) or FAN (16 digits).
      return /^(\d{12}|\d{16})$/.test(normalized) ? null : "A Fayda number has 12 digits (FIN) or 16 digits (FAN).";
    case "PASSPORT":
      return /^[A-Z]{1,2}\d{6,9}$/.test(normalized) ? null : "Enter the passport number, e.g. EP1234567.";
    case "KEBELE_ID":
    case "DRIVING_LICENSE":
      return /^[A-Z0-9]{4,20}$/.test(normalized) ? null : "Use 4–20 letters and numbers.";
  }
}

/** "••••••••1234": shows only the last four characters. */
export function maskIdNumber(last4: string | null | undefined): string {
  return last4 ? `••••••••${last4}` : "—";
}
