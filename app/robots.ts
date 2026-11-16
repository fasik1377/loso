import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

/** /robots.txt — public pages are crawlable; signed-in areas and APIs are not. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/api/files/"], // public images (logos, banners) stay visible to search engines
        disallow: ["/admin", "/dashboard", "/employer", "/account", "/account-status", "/support/chat", "/api/", "/reset-password"],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
