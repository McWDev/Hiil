import type { NextConfig } from "next";
import { securityHeaders } from "./src/shared/http/security-headers";

const isDev = process.env.NODE_ENV === "development";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false, // do not advertise the framework
  experimental: {
    authInterrupts: true, // enables forbidden() → app/forbidden.tsx (403)
  },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders(isDev) }];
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
