import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const serverUrl = process.env.SERVER_URL ?? "http://localhost:8080";

const nextConfig: NextConfig = {
  cacheComponents: true,
  transpilePackages: ["@prod-chess/contracts"],
  partialPrefetching: true,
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
