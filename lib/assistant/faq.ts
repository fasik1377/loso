import "server-only";
import type { PlatformSettings } from "@/lib/settings";
import { phoneDisplay } from "@/lib/phone";
import {
  AD_PACKAGES,
  AD_PACKAGE_KEYS,
  COMPANY_VERIFICATION,
  FEATURED_LISTING,
  FEATURED_PROVIDER,
  JOB_PROMOTIONS,
  JOB_PROMOTION_KEYS,
  PREMIUM_PROFILE,
  SINGLE_JOB_POST,
  STANDARD_POST_DAYS,
  SUBSCRIPTION,
  adPrice,
  birr,
  launchOfferActive,
} from "@/lib/domain/pricing";

const PAY_WAYS = "Telebirr, CBE Birr, bank transfer, M-Pesa (where supported) or cash at the Looso office";

/**
 * Built-in answers for the website assistant, used when no Claude API key is configured (and as a
 * fallback if the AI service is unreachable). Matches the question to a topic by keywords, in
 * English, Amharic and Sidaamu Afoo, and answers from the real price list and settings.
 */
type Topic = { keys: RegExp; answer: (s: PlatformSettings) => string };

const member = (s: PlatformSettings) => (s.registrationFeeMinor === 0 ? "free" : birr(s.registrationFeeMinor));
const contact = (s: PlatformSettings) =>
  [s.supportPhone && `call ${phoneDisplay(s.supportPhone)}`, s.supportEmail && `email ${s.supportEmail}`, "use Chat with Looso Support (/support/chat)", "or see /contact"].filter(Boolean).join(", ");

const TOPICS: Topic[] = [
  {
    keys: /\b(ad|ads|advert\w*|banner|bronze|silver|gold|platinum|diamond|sponsor\w*)\b|ማስታወቂያ|ባነር/i,
    answer: (s) =>
      `Website advertisement packages${launchOfferActive(s.adLaunchOfferEndsOn) ? ` (launch offer: half price until ${s.adLaunchOfferEndsOn})` : ""}:\n${AD_PACKAGE_KEYS.map((k) => `• ${AD_PACKAGES[k].label}: ${AD_PACKAGES[k].days} days, ${birr(adPrice(k, s.adLaunchOfferEndsOn))}${adPrice(k, s.adLaunchOfferEndsOn) < AD_PACKAGES[k].amount ? ` (official ${birr(AD_PACKAGES[k].amount)})` : ""}: ${AD_PACKAGES[k].features.join(", ")}`).join("\n")}\nCreate an ad under “Advertising” in your employer menu (/employer/advertisements). An admin checks it and your payment, then it goes live.`,
  },
  {
    keys: /\b(promot\w*|featured job|premium job|urgent|boost|highlight)\b|ተለይቶ|አስቸኳይ/i,
    answer: () =>
      `Featured job promotion (optional):\n${JOB_PROMOTION_KEYS.map((k) => `• ${JOB_PROMOTIONS[k].label}: ${JOB_PROMOTIONS[k].days} days, ${birr(JOB_PROMOTIONS[k].amount)}: ${JOB_PROMOTIONS[k].features.slice(0, 3).join(", ")}`).join("\n")}\nStandard job postings remain included in your subscription or the single post option. Buy it from “Plans & promotions” in your employer menu (/employer/plan).`,
  },
  {
    keys: /\b(subscri\w*|plan|plans|post(ing)? (a )?jobs?|vacanc\w*|monthly|yearly|annual|single (job )?post)\b|ምዝገባ ጥቅል|ፓኬጅ|በወር|በዓመት|ክፍት የስራ/i,
    answer: () =>
      `Job posting for companies:\n• 1–99 employees: ${birr(SUBSCRIPTION.SMALL.MONTHLY)} per month or ${birr(SUBSCRIPTION.SMALL.YEARLY)} per year, up to ${SUBSCRIPTION.SMALL.maxVacancies} active vacancies.\n• 100+ employees: ${birr(SUBSCRIPTION.LARGE.MONTHLY)} per month or ${birr(SUBSCRIPTION.LARGE.YEARLY)} per year, up to ${SUBSCRIPTION.LARGE.maxVacancies} active vacancies.\n• Subscriptions include company profile management, applicant management and recruitment statistics.\n• Each standard job posting runs ${STANDARD_POST_DAYS} days and can be renewed while the subscription is active.\n• No subscription (or it has ended)? A single job post is ${birr(SINGLE_JOB_POST.amount)} for ${SINGLE_JOB_POST.days} days.\nYour company must be verified first. Everything is under “Plans & promotions” (/employer/plan).`,
  },
  {
    keys: /\b(premium (business )?profile|featured (business )?listing|featured (service )?provider|get featured|recruit\w*|bulk hiring)\b/i,
    answer: () =>
      `Other paid services:\n• Premium business profile: ${birr(PREMIUM_PROFILE.MONTHLY)} per month or ${birr(PREMIUM_PROFILE.YEARLY)} per year (enhanced profile, branding, premium visibility).\n• Featured business listing: ${birr(FEATURED_LISTING.amount)} for ${FEATURED_LISTING.days} days.\n• Featured service provider (workers): ${birr(FEATURED_PROVIDER.amount)} for ${FEATURED_PROVIDER.days} days, from your dashboard.\n• Bulk hiring and recruitment assistance: a custom quotation from Looso; ask through Chat with Looso Support.\nCompanies buy these under “Plans & promotions” (/employer/plan).`,
  },
  {
    keys: /\b(compan\w*|employer\w*|business|licen[cs]e|verif\w*)\b|ድርጅት|ቀጣሪ|ፈቃድ|ማረጋገጫ|dirijjit/i,
    answer: () =>
      `For companies and employers:\n• Registering is free (/register?type=employer).\n• Company verification is a one-time ${birr(COMPANY_VERIFICATION.SMALL)} for 1–99 employees or ${birr(COMPANY_VERIFICATION.LARGE)} for 100+, plus uploading your business licence. An admin reviews both: payment alone does not guarantee the verified badge, and selected launch partners may be verified free.\n• To show jobs to workers, choose a job posting subscription (from ${birr(SUBSCRIPTION.SMALL.MONTHLY)} a month) or pay ${birr(SINGLE_JOB_POST.amount)} per job post. See /pricing.`,
  },
  {
    keys: /\b(price|prices|pricing|cost|costs|fee|fees|pay|payment|how much|birr|etb|free|charge)\b|ዋጋ|ክፍያ|ብር|ነጻ|ስንት|gatiw|kaffal|birri/i,
    answer: (s) =>
      `Looso prices (ETB):\n• Job seekers & workers: ${member(s)} once, a lifetime membership. No renewals; applying for jobs is always free.\n• Employers: registration is free; company verification is a one-time ${birr(COMPANY_VERIFICATION.SMALL)} (1–99 employees) or ${birr(COMPANY_VERIFICATION.LARGE)} (100+).\n• Job posting: from ${birr(SUBSCRIPTION.SMALL.MONTHLY)} a month, or ${birr(SINGLE_JOB_POST.amount)} per single post.\n• Ads from ${birr(adPrice("SILVER", s.adLaunchOfferEndsOn))}${launchOfferActive(s.adLaunchOfferEndsOn) ? " (launch offer)" : ""}, job promotions from ${birr(JOB_PROMOTIONS.FEATURED.amount)}, premium business profile from ${birr(PREMIUM_PROFILE.MONTHLY)} a month.\nYou pay by ${PAY_WAYS}, then press “I have paid” and an admin confirms it. Full list: /pricing.`,
  },
  {
    keys: /\b(hire|hiring|find (a )?(worker|someone|plumber|electrician|tailor|cleaner|mechanic)|service|services|customer)\b|ባለሙያ|አገልግሎት|መቅጠር/i,
    answer: () =>
      "To hire someone, open “Find services” (/services), choose a category and your area in Hawassa, compare ratings and prices, then call or message the worker. Customers sign up for free and are active right away. “Near me” shows workers close to you (with your permission).",
  },
  {
    keys: /\b(job|jobs|work|apply|application|vacancy|cv|resume|job seeker|jobseeker)\b|ስራ|ማመልከት|loos/i,
    answer: (s) =>
      `To find work: browse jobs at /jobs (search by title, category, area and job type) and apply inside Looso. Job seekers pay a one-time ${member(s)} lifetime membership; after that, CV upload, applying for jobs and listing your skills are free.`,
  },
  {
    keys: /\b(register|sign ?up|join|account|create|approv\w*|status|pending|id|national id|fayda)\b|መመዝገብ|ምዝገባ|መለያ|borreess/i,
    answer: (s) =>
      `To join, go to /register and choose your account type:\n• Customer: free, active right away.\n• Worker / job seeker: pay the one-time ${member(s)} membership and upload your National ID (Fayda), Kebele ID, passport or driving licence; an admin approves you.\n• Company: free to register; one-time verification fee plus your business licence.\nYour “Account status” page (/account-status) shows each step.`,
  },
  {
    keys: /\b(password|forgot|sign ?in|log ?in|login)\b|የይለፍ ቃል|መግቢያ/i,
    answer: () => "Sign in at /login with your phone number and password. Forgot it? Use “Forgot password?” on the sign-in page. Never share your password with anyone, including here.",
  },
  {
    keys: /\b(contact|support|help|phone|call|email|office|problem|complain\w*|report)\b|ድጋፍ|ስልክ|እርዳታ|ችግር/i,
    answer: (s) => `To reach Looso: ${contact(s)}. To report a problem with a person or a listing, use the “Report” button on it or /support.`,
  },
  {
    keys: /\b(what is looso|about|who are you|looso)\b|ሎሶ ምን/i,
    answer: () =>
      "Looso (ሎሶ) is a jobs and local services marketplace for Hawassa, Sidama: job seekers find vacancies, customers hire trusted local workers, and companies post jobs. Every account is approved by a Looso administrator. Motto: “Every Skill Has Value.”",
  },
];

const GREETING = /^(hi|hello|hey|selam|salam|ሰላም|ታዲያስ|good (morning|afternoon|evening))\b/i;

export function faqAnswer(question: string, settings: PlatformSettings): string {
  const q = question.trim();
  if (GREETING.test(q) && q.length < 25) {
    return "Hello! I can answer questions about Looso: prices, signing up, finding work, hiring a worker, posting jobs and advertising. What would you like to know?";
  }
  const hit = TOPICS.find((t) => t.keys.test(q));
  if (hit) return hit.answer(settings);
  return `I'm not sure about that one. I can help with prices (/pricing), signing up (/register), finding jobs (/jobs), hiring a worker (/services), posting jobs and advertising. For anything else, ${contact(settings)}.`;
}
