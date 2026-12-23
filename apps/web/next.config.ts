import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const serverUrl = process.env.SERVER_URL ?? "http://localhost:8080";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  cacheComponents: true,
  transpilePackages: ["@prod-chess/contracts"],
  partialPrefetching: true,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          // nobody may put the board in a frame and trick a player into clicking "resign"
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
        ],
      },
    ];
  },
  // Same origin for the browser: REST and WebSocket are proxied to the Go server,
  // so session cookies work without CORS.
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${serverUrl}/api/:path*` },
      { source: "/ws", destination: `${serverUrl}/ws` },
    ];
  },
};

export default createNextIntlPlugin("./src/i18n/request.ts")(nextConfig);
