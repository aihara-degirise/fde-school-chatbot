import * as Sentry from "@sentry/nextjs";
import { getSharedSentryOptions } from "./options";

// Edge Runtime の Sentry（instrumentation.ts から読む。いまは Edge で動くルートは無いが、足したときに漏れないように）
Sentry.init(getSharedSentryOptions());
