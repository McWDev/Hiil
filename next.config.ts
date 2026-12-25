import type { NextConfig } from "next";
import { securityHeaders } from "./src/shared/http/security-headers";

const isDev = process.env.NODE_ENV === "development";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false, // do not advertise the framework
  experimental: {
    authInterrupts: true, // enables forbidden() → app/forbidden.tsx (403)
    // Student photos are up to 2 MB (checked again in the action); leave room for the other fields.
    serverActions: { bodySizeLimit: "3mb" },
  },
  async redirects() {
    // The Programs tab became Courses.
    return [{ source: "/academics/programs", destination: "/academics/courses", permanent: false }];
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
