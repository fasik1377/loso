# Looso — Hawassa Jobs & Services Marketplace

**Every Skill Has Value.** Connecting people, skills, and opportunities across Hawassa.

Looso connects skilled workers and job seekers with customers and employers. Customers find trusted
local professionals and send service requests. Employers publish vacancies and manage applicants.
Workers register, pay a registration fee, get verified and then receive work.

## Stack

| Area | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router, Server Actions, `cacheComponents`), React 19, TypeScript strict |
| Styling | Tailwind CSS 4 with Looso brand tokens (`app/globals.css`), Lucide icons |
| Database | MongoDB + Prisma 6 (MongoDB connector; needs a replica set such as MongoDB Atlas) |
| Auth | Custom: scrypt password hashing, DB-backed sessions (hashed tokens, httpOnly SameSite cookies) |
| Validation | Zod 4 (shared client/server), React Hook Form for complex forms |
| Files | Storage driver abstraction: private local disk (dev), Cloudinary (private assets) or any S3-compatible bucket (prod) |
| Tests | Vitest — unit tests for business rules + database integration tests for workflows |

## Project layout

```
app/(site)/        public pages, auth pages, account status
app/dashboard/     worker & customer area (profile, applications, requests, messages, reviews…)
app/employer/      employer area (company, jobs, applicants, advertising)
app/admin/         administration (verifications, payments, users, moderation, settings, audit)
app/api/           file serving (authorized), chat polling, unread counts, ad click/impression
lib/domain/        pure business rules (state machines, permissions, account stages) — unit tested
lib/services/      database-backed business logic (one module per area)
lib/actions/       server actions: auth + validation + rate limit, then call services
lib/auth/          password hashing, sessions, guards (requireActivePage / assertPermission …)
lib/payments/      payment provider abstraction (manual review provider only)
lib/storage/       storage drivers
prisma/            schema, migrations, seed
scripts/           create-admin bootstrap
tests/             unit + integration tests
```

## Local development

Requirements: Node.js 20.9+ (22 recommended) and a MongoDB database **running as a replica set**
(Prisma uses transactions, which MongoDB only supports on replica sets).

```bash
npm install                   # also runs `prisma generate`
cp .env.example .env          # then set DATABASE_URL to your MongoDB connection string
npm run db:push               # create collections + indexes/unique constraints from the schema
npm run db:seed               # reference data: categories, skills, Hawassa locations
npm run dev
```

Easiest database: a free **MongoDB Atlas** cluster (Database → Connect → Drivers → copy the
`mongodb+srv://…` string, add the database name `/loso`, and allow your IP under Network Access).
A local `mongod` works too if started as a single-node replica set (`mongod --replSet rs0`, then
`rs.initiate()` once in `mongosh`) with `?replicaSet=rs0` in the URL.

MongoDB has no migrations: whenever `prisma/schema.prisma` changes, run `npm run db:push` again.

### Demo data (development only)

```bash
SEED_DEMO_DATA=true SEED_DEMO_PASSWORD='ChooseAPassw0rd' npm run db:seed
```

This creates **clearly labelled demo accounts** (`isDemo`, shown with a "Demo" badge, never shown as
verified, no fabricated reviews). They are all signed in with `SEED_DEMO_PASSWORD`:

| Phone | Role |
| --- | --- |
| 0900000001 | Super admin |
| 0900000002 | Moderator |
| 0900000010 | Customer |
| 0900000020 / 21 / 22 | Workers (electrician, plumber, cleaner) |
| 0900000030 | Employer with a demo company and two demo jobs |

The demo seed also sets a **development** registration fee (ETB 200) and payment instructions that
clearly say they are not real.

### Creating the first real Super Admin

There is no public admin registration route. On the server:

```bash
SUPER_ADMIN_NAME="Full Name" SUPER_ADMIN_PHONE="09…" SUPER_ADMIN_PASSWORD="a-long-unique-passphrase-123" \
SUPER_ADMIN_EMAIL="you@example.com" SUPER_ADMIN_USERNAME="your.name" npm run admin:create
```

Email and username are optional. Everyone signs in on the same `/login` page with their phone number,
email or username.

Then sign in, open **Admin → Platform settings**, and set the real registration fee and the official
payment instructions before accepting registrations. Super admins can grant ADMIN / MODERATOR roles
from the user detail page.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` / `build` / `start` | Next.js |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest (integration tests run when `DATABASE_URL` is set; use a dev/test database) |
| `npm run db:push` | `prisma db push` — sync collections and indexes to MongoDB |
| `npm run db:seed` | Seed reference (and optionally demo) data |
| `npm run admin:create` | Bootstrap a super admin |
| `npm run rank:recompute` | Recompute every worker's rating aggregates and ranking score |

## Key workflows and rules

**Worker registration** — account status, registration payment and identity verification are three
separate records (`User.status`, `RegistrationPayment`, `VerificationSubmission`). The user-facing
stage (Pending Payment → Payment Under Review → Pending Verification → Awaiting Approval → Active,
or Rejected / Suspended) is *derived* from them in `lib/domain/account.ts`.
Activation requires a verified (or waived) payment **and** approved documents; it records who
activated the account and when. Pending, rejected and suspended users can sign in, but they can
only reach `/account-status`. Every protected page and action checks the account status on the server.

**Payments** — the fee amount comes from admin settings and is copied onto the user's payment record
when they register. Users pay through an official channel published by the operator and submit the
transaction reference (plus optional proof). Staff confirm it against the real statement. A
reference can be claimed only once (unique index on `(provider, providerReference)`). Reviews use
conditional updates, so a payment cannot be processed twice. Verified payments get a receipt
number. No card data is ever handled. **Nothing is marked as paid automatically.**

**Workers and employers must register and are approved by an administrator.** Customers don't need an
account to browse or to call a worker ("Call for a job": the worker's number is shown if their privacy
setting allows, otherwise a call-back is requested and appears in the worker's **Call requests**).
Signing up is free and instant (no approval) and is required only to chat, follow a job and review;
earlier call requests made with the same phone are linked to the new account. Employers upload business documents, and the company must be verified before jobs can be published.

**Service requests**: Requested → Accepted → In Progress → Completed, plus Declined and Cancelled
(`lib/domain/service-request.ts`). Only the worker can accept or start. Only the customer can
confirm completion. The worker can only report the work as finished.

**Reviews** — only the customer of a *completed* request, one per request (enforced by a unique DB
constraint), rating 1–5 (validated on the server). Averages are recomputed on the server from
visible reviews. Moderators can hide reviews (audited), which recomputes the average.
Employers and candidates cannot review each other: v1 has no public employer/candidate feedback,
to avoid retaliation. Disputes go through reports.

**Messaging** — persisted 1:1 conversations, optionally linked to a service request or application,
with photos (private to the conversation), read receipts ("seen"), a typing indicator, quick replies
and emoji. Participant checks apply to every read and write. New messages arrive by **polling every
3 seconds**; there is no realtime provider. Moderators can see and hide only messages that were reported.

**Location ("near me")** — uses the browser's Geolocation API, always with the user's permission
(no address typing). Workers can share their live location; it refreshes while they use Looso (at
most every 5 minutes, or after moving ~150 m) and can be stopped any time, which erases it. Customers
tap "Show workers near me" once; later visits apply it automatically when location is already
allowed. Search can sort by distance and filter by radius; the homepage shows "Workers near you".
The public only sees a worker's approximate area (~1 km) and the distance; a customer's exact
location is shared only with the worker they contact, for Google Maps directions. Maps and
directions use Google Maps links/embeds (no API key needed). Websites can't track location while
closed; that would need a native app.

**Support chat** — every signed-in member (including accounts still waiting for approval) can chat
with the Looso team at `/support/chat`. Staff with the `support.chat` permission (admins and
moderators) answer from **Admin → Support chat**, mark chats resolved, and see a "Support chats
waiting" queue on the admin overview. Staff replies notify the member.

**Ranking ("best workers pop up")** — `lib/domain/ranking.ts` scores each worker 0–100 from a
Bayesian (shrunk) rating that weighs recent and commented reviews more, the number of reviews and
completed jobs (diminishing returns), the share of customers who would hire them again, and identity
verification. The score orders "Best match" search results, the homepage and the top-rated popup;
badges (Top rated, Rising star, Most hired, Highly recommended) need real evidence. Reviews include
optional quality / punctuality / communication / value ratings, "would hire again", and a public reply
from the worker. Recompute all scores with `npm run rank:recompute`.

**Contact & calls** — phone numbers are never public. Each user picks Hidden / Connections only /
Any signed-in user. Calls are plain `tel:` links shown only when allowed. In-app chat is always
available. There is no browser calling.

**Advertising** — promotional ads are plain text plus an uploaded raster image (no HTML/SVG). Every
ad is moderated. Scheduled/Active/Expired are derived from dates. Clicks pass through
`/api/ads/:id/click`, which only redirects to sanitized http(s) URLs. Impressions and clicks are
tracked. Advertising payments are separate from registration fees and are handled offline for now.

### Registration fee: cash or transfer, confirmed by an admin

- Workers pay in **cash** (handed to a Looso administrator) or by **bank / Telebirr transfer**. They can tap “I have paid”, but they don’t have to.
- Staff with **Review payments** confirm a payment from *Admin → Payments* (“Not paid yet” list, searchable by name or phone) or from the member’s page. The admin picks the method, can add a note, and can approve the account in the same step when the documents are already approved.
- Each confirmation creates a confirmed transaction with a receipt number, is recorded in the audit log, and notifies the worker. Two admins can’t confirm the same payment twice.

### Admin badges and alerts

- The admin menu shows live counts (refreshed every 30 s) for pending approvals, payments waiting, documents to review, support chats waiting, open reports and the admin’s own notifications. Each count only appears for staff who have the matching privilege.
- New worker or employer registrations, “I have paid” and submitted documents also send an in-app notification to the staff who handle them.

### Managing members (admin)

On *Admin → Users → (member)*:

- **Ban (suspend)** with a reason (signs them out everywhere), or **Lift ban**.
- **Change password**: sets a temporary password, shown once. They are signed out everywhere and must choose their own at next sign-in. The reset link is still available.
- **Sign out everywhere** and **Unlock sign-in** (after too many wrong passwords).
- **Edit name, phone or email**. Phone and email stay unique. A new phone number signs them out.
- **Delete account permanently** needs the **Delete users** privilege. It is not in any default role, so the super admin grants it explicitly. It requires a reason, typing DELETE and the admin’s password, and it cannot be undone. The audit log keeps who deleted the account and why.
- Password, details and delete changes all require the admin to re-enter their own password. Only the super admin can change other admin accounts, and the super admin account can’t be changed here.

### Company registration fee

- Companies / employers pay a one-time **registration fee (500 birr by default)** in addition to the business licence check; workers pay their own fee (200 birr). Both amounts are set in **Platform settings** and confirmed by an admin (cash or transfer) on **New members** or **Registration fees**.
- An employer account is approved only when the fee is confirmed (or waived) **and** the business licence is approved. Showing jobs to workers then also needs a job posting plan (below).

### Company job posting plans (paid)

- Verified companies can write and publish jobs, but workers only see them while the company has an active plan: **200 birr / month** or **1,000 birr / year** (prices in `lib/domain/job-plans.ts`).
- The employer opens **Job posting plan** (`/employer/plan`), chooses monthly or yearly, pays by cash or transfer and presses "I have paid". Admins with `payments.review` confirm or reject it under **Admin → Company job plans** (`/admin/job-plans`), or record cash handed over in person.
- Approval sets `Company.jobsVisibleUntil`; `publicJobWhere()` hides every job of a company without a current plan (search, home page, sitemap, job page and applying). Renewing early adds the time after the current end date. Demo companies are exempt.

### Website assistant ("Ask Looso")

- A small chat on the home page answers visitors' questions about Looso (sign-up, fees, job plans, finding work, hiring). It uses Claude (`claude-opus-5-5`, effort `low`) via `/api/assistant`, with Looso facts in `lib/assistant/knowledge.ts` plus the current fees and support contacts from Platform settings.
- Turn it on by setting `ANTHROPIC_API_KEY` (locally in `.env`, on Vercel under Environment Variables). Without it the widget says the assistant is not switched on yet.
- Visitors are limited to 30 questions per 10 minutes. Conversations are not stored or logged. It cannot see or change accounts.

## Security notes

- **Admins & privileges** — the super admin (created with `npm run admin:create`) manages every other
  admin in **Admin → Admins & access**: create admin/moderator accounts (one-time temporary password,
  changed at first sign-in), choose each privilege individually, reset passwords, suspend, or remove
  access. Every change needs the super admin's password (step-up authentication) and is audited.
  "Manage admins" can never be delegated, and nobody can change their own access.
- **Sessions** — random 256-bit tokens (only a SHA-256 hash is stored), httpOnly + SameSite=Lax
  cookies, `__Host-` prefixed and Secure in production. Admin sessions end after 2 h idle / 12 h total;
  member sessions after 30 days idle / 90 days total. Roles, status and privileges are re-read on every
  request. Members see their signed-in devices and can sign them out; a new password signs out all
  other devices; every new sign-in sends a notification.
- **Middleware (`proxy.ts`)** — bounces signed-out visitors from private areas and marks private pages
  `Cache-Control: no-store`. Security headers (HSTS in production, COOP/CORP, frame-ancestors none,
  nosniff, Permissions-Policy) are set in `next.config.ts`.
- **National ID** — required before a member can build a profile; workers without one are not listed.
  The number is AES-256-GCM encrypted (`DATA_ENCRYPTION_KEY`), only the last 4 characters are stored in
  clear, an HMAC fingerprint stops one ID being used on two accounts, and ID photos are private. Staff
  with "Verify identities" can view it, and every view is audited.

- Server-side authorization everywhere (`lib/auth/guards.ts`, `lib/domain/permissions.ts`). Roles:
  SUPER_ADMIN, ADMIN, MODERATOR (least-privilege), WORKER, CUSTOMER, EMPLOYER. Users cannot assign
  roles to themselves or change their own status. SUPER_ADMIN cannot be granted through the UI.
- Passwords: scrypt with per-password salt. Sessions: random 256-bit tokens; only the SHA-256 hash is stored.
  Login lockout after repeated failures. Reset tokens are single-use and expire after 1 hour, and a
  reset revokes all sessions.
- Rate limits (MongoDB-backed, atomic `findAndModify`) on registration, login, password reset, payments, messages,
  applications, service requests, reports and uploads.
- CSRF: Server Actions get Next.js's built-in Origin check. SameSite=Lax cookies. Mutating route
  handlers check the origin.
- Uploads: the type is checked from magic bytes (JPEG/PNG/WebP/PDF only), with per-purpose size limits.
  Files are stored outside `public/` and served through an authorized route with `nosniff` and a
  sandbox CSP. Private documents (IDs, payment proofs, CVs) are visible only to the owner and to
  authorized staff or parties.
- Audit log for administrative and financial actions. Passwords, tokens, message bodies and
  documents are never logged.
- Security headers (CSP frame-ancestors, nosniff, referrer policy, permissions policy) in `next.config.ts`.

## Search engine optimisation

- `lib/seo.tsx` holds the brand identity (with the spellings people search: Looso, Loso, Luso, Lo, Loo,
  ሎሶ), Hawassa location signals and schema.org structured data: Organization + WebSite (site search) on
  the homepage, **JobPosting** on every open vacancy (eligible for Google's job search), breadcrumbs.
- Every public page has its own title, description and canonical URL (jobs, categories, workers,
  companies). `/sitemap.xml` is built live from published jobs, listed workers, companies and categories;
  `/robots.txt` keeps private areas out of search; `/manifest.webmanifest` and a social preview image
  (`app/opengraph-image.png`) are included.
- After deploying: set `APP_URL` to the real domain, add the site to **Google Search Console** (put the
  code in `GOOGLE_SITE_VERIFICATION`), submit `https://<domain>/sitemap.xml`, and create a **Google
  Business Profile** for Looso in Hawassa linking to the site.

## Deployment

1. Provision MongoDB (Atlas or another replica set) and file storage. Set `DATABASE_URL`, `APP_URL` and
   `DATA_ENCRYPTION_KEY` (32 random bytes, base64 — keep it secret and never change it once ID data exists), then either
   `STORAGE_DRIVER=cloudinary` with `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
   (recommended on Vercel; files are stored as private Cloudinary assets) or `STORAGE_DRIVER=s3` with the `S3_*`
   variables. Local disk storage is refused in production. In MongoDB Atlas, allow network access from `0.0.0.0/0`
   for serverless hosts such as Vercel. After changing environment variables on Vercel, redeploy.
2. `npm ci && npm run db:push && npm run build && npm start` (or deploy to any Node host).
   `prisma generate` runs automatically on `postinstall`.
3. `npm run db:seed` once for reference data. Do **not** set `SEED_DEMO_DATA` in production.
4. Create the super admin with `npm run admin:create`, then configure the fee and payment
   instructions in Admin → Platform settings.
5. Put the app behind HTTPS. Sessions use `Secure` cookies in production.

## Not yet integrated (configuration points)

| Capability | Status | Where to add it |
| --- | --- | --- |
| Online payments (Chapa, Telebirr) | Not implemented — needs a merchant account and credentials | `lib/payments/providers.ts` (implement `PaymentProvider`, verify via server-side callback + verify API, use `PaymentTransaction.idempotencyKey` as tx_ref) |
| SMS / email notifications | Not implemented — in-app only | `lib/notifications.ts` (`NotificationChannel`) |
| Password reset delivery | Links are created but not delivered automatically. In development the link is printed to the server log. Staff can issue a link from Admin → Users. | `lib/actions/auth.ts` |
| Realtime chat | Polling only | `app/dashboard/messages/[id]/chat-window.tsx` |
| Maps | Not used; location search uses the admin-managed location list | — |
| Amharic / Sidamu Afo | Market settings are centralized in `lib/config.ts`; UI strings are still English | — |
# looso
