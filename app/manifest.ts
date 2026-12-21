import type { MetadataRoute } from "next";
import { SITE_DESCRIPTION } from "@/lib/seo";

/** Web app manifest: lets phones "install" Looso to the home screen with its own icon. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Looso — Jobs & Skilled Workers in Hawassa",
    short_name: "Looso",
    description: SITE_DESCRIPTION,
    start_url: "/",
    display: "standalone",
    background_color: "#142B4A",
    theme_color: "#142B4A",
    lang: "en",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
