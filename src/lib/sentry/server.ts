import * as Sentry from "@sentry/nextjs";
import { getSharedSentryOptions } from "./options";

// Node.js のサーバーの Sentry（instrumentation.ts から読む）。
// serveTunnelIntegration：ブラウザからのイベントを同じオリジンのパスで受け、Sentry に転送する（Cookie などのヘッダーは転送しない）
Sentry.init({
  ...getSharedSentryOptions(),
  integrations: [Sentry.serveTunnelIntegration()],
});
