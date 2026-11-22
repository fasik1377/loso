import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Content-Security-Policy",
    value: `frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'${isProd ? "; upgrade-insecure-requests" : ""}`,
  },
  // Location: only Looso's own pages may ask, and only after the user allows it.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self), payment=()" },
  // Isolate our windows from cross-origin openers, and stop other sites embedding our resources.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  // HTTPS only (production): browsers refuse plain HTTP for a year, including subdomains.
  ...(isProd ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
];

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
    serverActions: {
      // Uploads: service requests allow up to 4 photos × 4 MB, plus multipart overhead.
      bodySizeLimit: "17mb",
    },
  },
  cacheComponents: true,
  partialPrefetching: true,
  // heic-convert decodes iPhone photos with WebAssembly: load it from node_modules, unbundled.
  serverExternalPackages: ["@aws-sdk/client-s3", "heic-convert", "heic-decode", "libheif-js"],
  // Prisma's runtime uses dynamic fs access, which makes the tracer include the whole project in
  // every server function. Keep static assets (served by the CDN), local uploads and dev caches out.
  outputFileTracingExcludes: {
    "/*": ["public/**/*", "storage/**/*", ".next/dev/**/*", ".git/**/*", "tests/**/*"],
  },
  images: {
    formats: ["image/avif", "image/webp"],
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
