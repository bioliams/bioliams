import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Keep pages people just saw in the browser for a moment, so Back and
    // hopping between recent pages draw at once instead of asking the server
    // again. Saving anything clears this, so your own changes always show;
    // other people's show within the minute.
    staleTimes: {
      dynamic: 30,
      // Pages fetched ahead of time (prefetch={true} sidebar links).
      static: 60,
    },
  },
  // Standalone output is for the Docker image only; Vercel builds its own bundle.
  ...(process.env.DOCKER_BUILD === "1" ? { output: "standalone" as const } : {}),
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        // A cached service worker outlives the bug you shipped in it.
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
    ];
  },
};

export default nextConfig;
