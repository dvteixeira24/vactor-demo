import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  typedRoutes: false,
  output: "standalone",
  // No next/image usage; keeping sharp out of the bundle.
  images: { unoptimized: true },
};

export default nextConfig;
