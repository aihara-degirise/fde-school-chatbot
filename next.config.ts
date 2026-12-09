import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // コンテナで動かすため、必要なファイルだけを .next/standalone に集める（Dockerfile・ADR-0011）
  output: "standalone",
  reactCompiler: true,
  images: {
    formats: ["image/avif", "image/webp"],
  },
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

// Sentry（ADR-0010）。ソースマップは SENTRY_AUTH_TOKEN・SENTRY_ORG・SENTRY_PROJECT が
// あるときだけ本番ビルドで送る（プラグインが環境変数を読む）。送った後は公開しないよう消す
export default withSentryConfig(nextConfig, {
  silent: !process.env.CI,
  // ビルドの情報を Sentry に送らない（外部への通信を増やさない）
  telemetry: false,
  widenClientFileUpload: true,
  sourcemaps: { delete: true },
});
