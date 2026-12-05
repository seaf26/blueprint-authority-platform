/** @type {import('next').NextConfig} */
const nextConfig = {
  // The production container (deploy/web/Dockerfile) sets NEXT_OUTPUT_STANDALONE=1 to get a
  // self-contained server.js. Local `next dev` / `next start` are unchanged.
  ...(process.env.NEXT_OUTPUT_STANDALONE === "1" ? { output: "standalone" } : {}),
  reactCompiler: true,
  compiler: {
    removeConsole: process.env.NODE_ENV === "production",
  },
  async redirects() {
    return [
      {
        source: "/dashboard",
        destination: "/dashboard/default",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
