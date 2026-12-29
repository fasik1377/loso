import "server-only";
import { createSign } from "node:crypto";
import { after } from "next/server";
import { SITE_URL, absoluteUrl } from "@/lib/seo";

/**
 * Tells search engines the moment a job goes live, changes or closes, instead of waiting days
 * for their crawlers:
 *  - Google Indexing API (officially supported for job posting pages): set
 *    GOOGLE_INDEXING_CLIENT_EMAIL and GOOGLE_INDEXING_PRIVATE_KEY from a Google Cloud service
 *    account that is an Owner of the site in Search Console.
 *  - IndexNow (Bing, Yandex, Seznam, Naver): set INDEXNOW_KEY (8–128 letters, digits or dashes);
 *    the key is served at /indexnow-key.txt to prove the site is ours.
 * Without these settings, or on a non-public address (localhost, previews), nothing is sent.
 * Failures are logged and never affect the employer's action.
 */

type Change = "updated" | "removed";

function env(name: string): string | undefined {
  const v = process.env[name]?.trim().replace(/^(["'])([^]*)\1$/, "$2").trim();
  return v || undefined;
}

export function indexNowKey(): string | undefined {
  const key = env("INDEXNOW_KEY");
  return key && /^[A-Za-z0-9-]{8,128}$/.test(key) ? key : undefined;
}

function googleCredentials(): { email: string; key: string } | undefined {
  const email = env("GOOGLE_INDEXING_CLIENT_EMAIL");
  // Hosts often store the PEM with literal "\n" sequences.
  const key = env("GOOGLE_INDEXING_PRIVATE_KEY")?.replace(/\\n/g, "\n");
  return email && key?.includes("PRIVATE KEY") ? { email, key } : undefined;
}

const isPublicSite = () => SITE_URL.startsWith("https://") && !/localhost|127\.0\.0\.1|vercel\.app/.test(SITE_URL);

/** Announce a job page after it was published/renewed/edited ("updated") or closed/removed ("removed"). */
export function announceJob(jobId: string, change: Change): void {
  announce([absoluteUrl(`/jobs/${jobId}`)], change);
}

function announce(urls: string[], change: Change): void {
  const google = googleCredentials();
  const key = indexNowKey();
  if ((!google && !key) || !isPublicSite()) return;
  const task = async () => {
    const results = await Promise.allSettled([
      ...(google ? urls.map((u) => publishToGoogle(google, u, change)) : []),
      ...(key ? [publishToIndexNow(key, urls)] : []),
    ]);
    for (const r of results) if (r.status === "rejected") console.error("[search-indexing]", String(r.reason).slice(0, 200));
  };
  // Run after the response is sent; outside a request (scripts, tests) just start it.
  try {
    after(task);
  } catch {
    void task();
  }
}

// ─── Google Indexing API ─────────────────────────────────────────────────────

let cachedToken: { value: string; expires: number } | null = null;

const b64url = (input: string | Buffer) => Buffer.from(input).toString("base64url");

async function googleToken(creds: { email: string; key: string }): Promise<string> {
  if (cachedToken && cachedToken.expires > Date.now() + 60_000) return cachedToken.value;
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({ iss: creds.email, scope: "https://www.googleapis.com/auth/indexing", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }),
  );
  const signature = createSign("RSA-SHA256").update(`${header}.${claims}`).sign(creds.key).toString("base64url");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${header}.${claims}.${signature}` }),
  });
  if (!res.ok) throw new Error(`Google token request failed (${res.status})`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { value: data.access_token, expires: Date.now() + data.expires_in * 1000 };
  return data.access_token;
}

async function publishToGoogle(creds: { email: string; key: string }, url: string, change: Change): Promise<void> {
  const token = await googleToken(creds);
  const res = await fetch("https://indexing.googleapis.com/v3/urlNotifications:publish", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ url, type: change === "updated" ? "URL_UPDATED" : "URL_DELETED" }),
  });
  if (!res.ok) throw new Error(`Google Indexing API ${res.status} for ${url}`);
}

// ─── IndexNow ────────────────────────────────────────────────────────────────

async function publishToIndexNow(key: string, urls: string[]): Promise<void> {
  const res = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host: new URL(SITE_URL).host, key, keyLocation: absoluteUrl("/indexnow-key.txt"), urlList: urls }),
  });
  // 200 = accepted, 202 = accepted (key check pending).
  if (res.status !== 200 && res.status !== 202) throw new Error(`IndexNow ${res.status}`);
}
