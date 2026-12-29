# Getting Looso found on Google: setup checklist

The website side of SEO is built in: page titles and descriptions, a sitemap, structured data for
jobs, workers, companies and reviews, local Hawassa pages, and fast mobile loading. The steps below
connect looso.et to Google and Bing. They need a person signed in to the **Looso SEO Gmail
account**; they can't be done from the code.

Do them in this order. Each one takes about 5 to 15 minutes, apart from waiting for Google.

---

## 1. Google Search Console (most important)

This tells Google that looso.et is yours, sends it the list of pages, and shows how people find
the site.

1. Signed in to the Looso SEO Gmail, open <https://search.google.com/search-console>.
2. Choose **Domain** (not URL prefix) and enter `looso.et`.
3. Google shows a **TXT record**, like `google-site-verification=abc123…`. Copy it.
4. Open the DNS settings at the company where looso.et is registered (or in Vercel →
   **Domains**, if Vercel manages the DNS). Add a record:
   - Type: `TXT`
   - Name/Host: `@` (or leave it empty)
   - Value: the text you copied
5. Back in Search Console, click **Verify**. If it fails, wait 10–30 minutes and try again.
6. Go to **Sitemaps**, enter `https://www.looso.et/sitemap.xml` and click **Submit**.
7. Go to **URL inspection**, enter `https://www.looso.et`, then click **Request indexing**. Do the
   same for `/jobs`, `/services`, `/hawassa` and `/pricing`.

> Alternative to DNS: Search Console → **URL prefix** → **HTML tag**. Copy only the code inside
> `content="…"`, add it in Vercel as the environment variable `GOOGLE_SITE_VERIFICATION`, and
> redeploy.

## 2. Google Business Profile (stars and Looso on Google Maps)

This puts **Looso** on Google Maps and in the box on the right of Google results, with **star
ratings from reviews**.

1. Open <https://business.google.com> with the Looso SEO Gmail and click **Add your business**.
2. Name: `Looso` · Category: **Employment agency** (you can add **Job training service** or
   **Business to business service** as extra categories).
3. Location: if you have an office customers can visit, enter its address in Hawassa. If not,
   choose **I deliver goods and services to my customers**, hide the address, and set the service
   area to **Hawassa** and **Sidama**.
4. Phone: `+251 979 508 156` · Website: `https://www.looso.et`
5. Verify the business. Google may ask for a video of the office/signage, a phone call or a
   postcard. Follow its instructions.
6. When verified:
   - Add the logo, a cover photo and a few real photos (team, office, workers at work).
   - Write the description. Copy it from the About page.
   - Set opening hours.
   - Add the social media links.
7. Copy two links and paste them in **Looso Admin → Platform settings → Google Business Profile
   & reviews**:
   - **Profile link**: on the profile click **Share** and copy the link. This tells Google the
     listing and looso.et belong together.
   - **Review link**: click **Ask for reviews** and copy the link. This turns on the gold **Rate
     Looso on Google** button in the footer and on the Support page. It also invites customers to
     review Looso right after they review a worker.

### Getting reviews (the honest way)

- **Do:** ask every real user: workers you verified, employers who hired, customers after a job.
  Share the review link on Telegram, TikTok and Instagram. Put a QR code of the link at the office.
- **Don't:** pay for reviews, give rewards for reviews, write reviews yourself or for staff, or ask
  only happy customers. Google removes such reviews and can suspend the profile.
- Reply to every review, good or bad, politely and within a few days.

## 3. Bing Webmaster Tools (Bing, Yahoo, DuckDuckGo, ChatGPT search)

1. Open <https://www.bing.com/webmasters> and sign in with the Looso SEO Gmail.
2. Choose **Import from Google Search Console**. It copies the site and sitemap in one click.

## 4. Instant indexing of new jobs (optional, recommended)

Looso can tell Google and Bing about a job **the moment it is published, renewed, edited or
closed**. Without this, a new job can take days to appear in Google. Both parts are off until
these environment variables are added in **Vercel → Project → Settings → Environment Variables**
(Production), followed by a redeploy.

**Bing, Yandex and others (IndexNow)**: one value:

| Name | Value |
|---|---|
| `INDEXNOW_KEY` | the key you were given (letters and digits). Once deployed, `https://www.looso.et/indexnow-key.txt` shows it. |

**Google Indexing API (jobs in Google search and Google for Jobs):**

1. Open <https://console.cloud.google.com> with the Looso SEO Gmail and create a project called
   `looso`.
2. **APIs & Services → Library**: enable **Web Search Indexing API** (also listed as "Indexing API").
3. **IAM & Admin → Service Accounts → Create service account**, called `looso-indexing`. It
   needs no roles.
4. Open it → **Keys → Add key → Create new key → JSON**. A file downloads. Keep it private: never
   commit it or share it in chat.
5. In **Search Console → Settings → Users and permissions → Add user**: paste the service
   account's email (`looso-indexing@….iam.gserviceaccount.com`) and give it the **Owner**
   permission.
6. In Vercel, add these two variables, copying the values from the JSON file:

| Name | Value |
|---|---|
| `GOOGLE_INDEXING_CLIENT_EMAIL` | the `client_email` value |
| `GOOGLE_INDEXING_PRIVATE_KEY` | the whole `private_key` value, from `-----BEGIN PRIVATE KEY-----` to `-----END PRIVATE KEY-----` |

7. Redeploy. From now on Google is notified about every published or closed job (up to 200 per
   day, Google's default limit).

## 5. Keep it growing

- **Profiles that link back:** every social profile, Telegram channel and Google Business Profile
  should link to `https://www.looso.et`.
- **Local links:** ask partners (Hawassa University, the city administration, TVET colleges,
  local media, banks, NGOs) to link to looso.et from their websites or posts.
- **Real content:** published jobs and verified worker profiles with reviews are what Google ranks
  for searches like "electrician in Hawassa" or "jobs in Hawassa". The more real listings, the
  better.
- **Check monthly:** in Search Console, look at **Performance** (searches and clicks) and
  **Pages** (anything "not indexed" with an error).
- **Contact email:** when `info@looso.et` is ready, enter it in **Admin → Platform settings →
  Support email**. It then appears on the Contact and Support pages and in the details Google
  reads about Looso.

## When to expect results

- **Searches for "looso.et":** usually within a few days of steps 1 and 2.
- **Searches for "Looso":** typically 2–8 weeks, faster with Google Business Profile, social
  profiles and links from other sites.
- **"Jobs in Hawassa", "electrician Hawassa" and similar:** months of steady listings and reviews.
  Nobody can guarantee a top position.
