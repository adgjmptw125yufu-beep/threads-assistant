import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // E2E 用ビルドを開発用と分ける
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
};

export default nextConfig;
