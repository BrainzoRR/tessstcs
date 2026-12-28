import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  distDir: process.env.CS2_BUILD_DIR || ".next",
  // Vercel previews can inherit the production DATABASE_URL. Keep previews offline.
  env: {
    NEXT_PUBLIC_CS2_LOCAL_ONLY: process.env.VERCEL_ENV === "preview"
      ? "1" : process.env.NEXT_PUBLIC_CS2_LOCAL_ONLY || "0",
  },
  reactStrictMode: false,
};

export default nextConfig;
