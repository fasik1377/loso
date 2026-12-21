import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Inter, Noto_Sans_Ethiopic } from "next/font/google";
import { THEME_STORAGE_KEY } from "@/lib/theme";
import { LOCALE_COOKIE } from "@/lib/i18n/config";
import { HAWASSA, SITE_DESCRIPTION, SITE_KEYWORDS, SITE_NAME, SITE_URL } from "@/lib/seo";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
// Display face for the homepage hero headline.
const display = Bricolage_Grotesque({ variable: "--font-bricolage", subsets: ["latin"], display: "swap" });
// Amharic (Ge'ez script) glyphs — used automatically wherever Ethiopic characters appear.
const ethiopic = Noto_Sans_Ethiopic({ variable: "--font-ethiopic", subsets: ["ethiopic"], display: "swap", preload: false });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Looso (ሎሶ) — Jobs & Skilled Workers in Hawassa | Every Skill Has Value",
    template: "%s | Looso Hawassa",
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: SITE_KEYWORDS,
  category: "jobs",
  creator: SITE_NAME,
  publisher: SITE_NAME,
  formatDetection: { telephone: false },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    locale: "en_US",
    alternateLocale: ["am_ET"],
    url: "/",
    title: "Looso — Jobs & Skilled Workers in Hawassa",
    description: SITE_DESCRIPTION,
  },
  twitter: { card: "summary_large_image", title: "Looso — Jobs & Skilled Workers in Hawassa", description: SITE_DESCRIPTION },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
  // Search Console / Bing Webmaster verification codes, set once the site is registered there.
  verification: {
    ...(process.env.GOOGLE_SITE_VERIFICATION ? { google: process.env.GOOGLE_SITE_VERIFICATION } : {}),
    ...(process.env.BING_SITE_VERIFICATION ? { other: { "msvalidate.01": process.env.BING_SITE_VERIFICATION } } : {}),
  },
  // Local search signals: Hawassa, Sidama region, Ethiopia.
  other: {
    "geo.region": "ET-SI",
    "geo.placename": "Hawassa",
    "geo.position": `${HAWASSA.lat};${HAWASSA.lng}`,
    ICBM: `${HAWASSA.lat}, ${HAWASSA.lng}`,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#142B4A" },
    { media: "(prefers-color-scheme: dark)", color: "#0D1D33" },
  ],
};

/**
 * Runs before first paint: applies the saved theme (or the OS preference) so dark-mode users
 * never see a white flash, marks JS as available for scroll-reveal animations, and sets
 * <html lang> from the language cookie (so Amharic pages get the Ethiopic font straight away).
 * Static string with no user input.
 */
const themeScript = `(function(){try{var d=document.documentElement;d.classList.add('js');var p=localStorage.getItem('${THEME_STORAGE_KEY}');var dark=p==='dark'||((!p||p==='system')&&window.matchMedia('(prefers-color-scheme: dark)').matches);d.dataset.theme=dark?'dark':'light';var l=document.cookie.match(/(?:^|; )${LOCALE_COOKIE}=(am|sid)(?:;|$)/);if(l)d.lang=l[1];}catch(e){document.documentElement.dataset.theme='light';}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning className={`${inter.variable} ${display.variable} ${ethiopic.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body id="top" className="flex min-h-full flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-card focus:px-3 focus:py-2">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
