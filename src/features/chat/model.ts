import { getServerEnv } from "@/env";
import { createGeminiProvider } from "@/lib/gemini";

/**
 * チャットの回答に使うモデル（Gemini。社内のキー中継経由。ADR-0006）。サーバー専用。
 * 考える量（thinkingLevel）は low：社内手続きの質問は資料を読めば答えられ、待ち時間を短くしたい。
 * route.ts と評価スクリプト（scripts/rag-eval.mts）が同じ設定で呼ぶ。
 */
export function getChatModel(modelId?: string) {
  const env = getServerEnv();
  return {
    model: createGeminiProvider()(modelId ?? env.GEMINI_CHAT_MODEL),
    providerOptions: {
      google: { thinkingConfig: { thinkingLevel: "low" as const } },
    },
  };
}
