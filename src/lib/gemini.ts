import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { getServerEnv } from "@/env";

export class GeminiNotConfiguredError extends Error {
  constructor() {
    super("GOOGLE_GEMINI_BASE_URL または GEMINI_API_KEY が設定されていない");
    this.name = "GeminiNotConfiguredError";
  }
}

/**
 * サーバー専用の Gemini のプロバイダ（社内のキー中継を通す。ADR-0006）。
 * チャットの回答（features/chat/model.ts）と社内資料の埋め込み（features/knowledge/embedding.ts）が使う。
 */
export function createGeminiProvider() {
  const env = getServerEnv();
  if (!env.GOOGLE_GEMINI_BASE_URL || !env.GEMINI_API_KEY) {
    throw new GeminiNotConfiguredError();
  }
  return createGoogleGenerativeAI({
    baseURL: `${env.GOOGLE_GEMINI_BASE_URL.replace(/\/+$/, "")}/v1beta`,
    apiKey: env.GEMINI_API_KEY,
  });
}
