/** @type {import('next').NextConfig} */
const nextConfig = {
  // The production container (deploy/web/Dockerfile) sets NEXT_OUTPUT_STANDALONE=1 to get a
  // self-contained server.js. Local `next dev` / `next start` are unchanged.
  ...(process.env.NEXT_OUTPUT_STANDALONE === "1" ? { output: "standalone" } : {}),
  reactCompiler: true,
  // Development only: the dev server log lists every server-side API call a page makes, with its time.
  logging: { fetches: { fullUrl: true } },
  compiler: {
    removeConsole: process.env.NODE_ENV === "production",
  },
  // Spec 349 phase 5: baseline browser protections on every page. A full Content-Security-Policy is a known open item
  // (see specs/349-two-step-sign-in-and-security-page/pen-test-readiness.md); frame-ancestors alone stops clickjacking now.
  async headers() {
    const common = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(), payment=()" },
    ];
    // Only meaningful (and only sent) when the site is served over HTTPS, which production must be.
    const strictTransport =
      process.env.NODE_ENV === "production"
        ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]
        : [];
    return [{ source: "/:path*", headers: [...common, ...strictTransport] }];
  },
};

export default nextConfig;
