import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // E2E 用ビルドを開発用と分ける
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  // AIのプロンプト（prompts/*.md）を実行時に読むため、Vercel のデプロイに含める
  outputFileTracingIncludes: { "/**/*": ["./prompts/**/*"] },
};

export default nextConfig;
