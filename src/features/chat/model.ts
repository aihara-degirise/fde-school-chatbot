import type { GoogleLanguageModelOptions } from "@ai-sdk/google";
import { getServerEnv } from "@/env";
import { createGeminiProvider } from "@/lib/gemini";

/** thinkingLevel を受け付けるのは Gemini 3 以降のモデル。それ以外に送ると断られることがある */
const supportsThinkingLevel = (modelId: string) =>
  /^gemini-(?:[3-9]|\d{2,})/.test(modelId);

/**
 * チャットの回答に使うモデル（Gemini。社内のキー中継経由。ADR-0006）。サーバー専用。
 * 考える量（thinkingLevel）は low：社内手続きの質問は資料を読めば答えられ、待ち時間を短くしたい。
 * route.ts と評価スクリプト（scripts/rag-eval.mts）が同じ設定で呼ぶ。
 */
export function getChatModel(modelId?: string) {
  const id = modelId ?? getServerEnv().GEMINI_CHAT_MODEL;
  const google: GoogleLanguageModelOptions = supportsThinkingLevel(id)
    ? { thinkingConfig: { thinkingLevel: "low" } }
    : {};
  return {
    model: createGeminiProvider()(id),
    providerOptions: { google },
  };
}
