import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

const nextConfig: NextConfig = {
  typedRoutes: false,
  // No next/image usage; keeping sharp out of the Worker bundle.
  images: { unoptimized: true },
};

export default nextConfig;

// Makes Cloudflare bindings (D1, R2, KV) available during `next dev`.
initOpenNextCloudflareForDev();
