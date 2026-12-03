import "server-only";
import { db } from "@/lib/db";
import { storage } from "@/lib/storage";
import type { PlatformSettings } from "@/lib/settings";

export type CheckState = "ok" | "warn" | "fail";
export interface SystemCheck {
  name: string;
  state: CheckState;
  detail: string;
  /** What to do, in plain words (only when not ok). */
  fix?: string;
}

/**
 * Live checks of what this server is configured with (Vercel settings are separate from .env on
 * a computer). Never shows secret values, only whether each one is set and whether it works.
 */
export async function systemStatus(settings: PlatformSettings): Promise<SystemCheck[]> {
  const checks: SystemCheck[] = [];
  const env = (k: string) => !!process.env[k]?.trim();
  const driver = process.env.STORAGE_DRIVER ?? "local";
  const prod = process.env.NODE_ENV === "production";

  // 1. File storage: configured, and can it really read the newest public picture?
  const missing =
    driver === "cloudinary"
      ? ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"].filter((k) => !env(k))
      : driver === "s3"
        ? ["S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"].filter((k) => !env(k))
        : [];
  const storageFix =
    "In Vercel → your project → Settings → Environment Variables, add STORAGE_DRIVER=cloudinary, CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET and CLOUDINARY_FOLDER (the same values as in your .env), then redeploy.";
  if (driver === "local" && prod) {
    checks.push({ name: "File storage (pictures, documents)", state: "fail", detail: "No cloud storage is set on this server, so pictures and documents cannot load.", fix: storageFix });
  } else if (missing.length) {
    checks.push({ name: "File storage (pictures, documents)", state: "fail", detail: `Storage is “${driver}” but these settings are missing: ${missing.join(", ")}.`, fix: storageFix });
  } else {
    const sample = await db.storedFile.findFirst({ where: { visibility: "PUBLIC" }, orderBy: { createdAt: "desc" }, select: { storageKey: true } }).catch(() => null);
    if (!sample) {
      checks.push({ name: "File storage (pictures, documents)", state: "ok", detail: `Using ${driver}. No pictures uploaded yet to test with.` });
    } else {
      try {
        const bytes = await storage().get(sample.storageKey);
        checks.push({ name: "File storage (pictures, documents)", state: "ok", detail: `Using ${driver}. The newest picture loads (${Math.round(bytes.length / 1024)} KB).` });
      } catch (e) {
        checks.push({
          name: "File storage (pictures, documents)",
          state: "fail",
          detail: `Using ${driver}, but the newest picture could not be read (${e instanceof Error ? e.message.slice(0, 120) : "error"}).`,
          fix: "Check that CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET and CLOUDINARY_FOLDER on this server match the values in your .env exactly, then redeploy.",
        });
      }
    }
  }

  // 2. Website assistant.
  checks.push(
    env("ANTHROPIC_API_KEY")
      ? { name: "Website assistant", state: "ok", detail: "AI answers (Claude) are on." }
      : {
          name: "Website assistant",
          state: "warn",
          detail: "Answering with Looso's built-in questions and answers (no AI key set).",
          fix: "For full AI answers, create a key at platform.claude.com and add ANTHROPIC_API_KEY to Vercel's Environment Variables (and your .env), then redeploy.",
        },
  );

  // 3. Payment instructions shown to people who pay.
  const noInstructions = settings.manualPaymentInstructions.startsWith("Payment instructions have not been configured");
  checks.push(
    noInstructions
      ? { name: "Payment instructions", state: "warn", detail: "Members are told payment details are not set yet.", fix: "Add your bank account and Telebirr details in “Manual payment instructions” below." }
      : { name: "Payment instructions", state: "ok", detail: "Shown to members on their payment pages." },
  );

  // 4. Site address used in links and search results.
  const appUrl = process.env.APP_URL ?? "";
  checks.push(
    prod && (!appUrl || appUrl.includes("localhost"))
      ? { name: "Site address (APP_URL)", state: "warn", detail: appUrl ? `Set to ${appUrl}, a local address.` : "Not set.", fix: "Set APP_URL in Vercel to your live address (for example https://looso.et), then redeploy." }
      : { name: "Site address (APP_URL)", state: "ok", detail: appUrl || "Not set (fine on a local computer)." },
  );
  return checks;
}
