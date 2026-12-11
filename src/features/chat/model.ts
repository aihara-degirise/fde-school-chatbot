import type { GoogleLanguageModelOptions } from "@ai-sdk/google";
import { getServerEnv } from "@/env";
import { createGeminiProvider } from "@/lib/gemini";

type ThinkingLevel = NonNullable<
  NonNullable<GoogleLanguageModelOptions["thinkingConfig"]>["thinkingLevel"]
>;

/** thinkingLevel を受け付けるのは Gemini 3 以降のモデル。それ以外に送ると断られることがある */
const supportsThinkingLevel = (modelId: string) =>
  /^gemini-(?:[3-9]|\d{2,})/.test(modelId);

/**
 * チャットの回答に使うモデル（Gemini。Vertex AI 経由。ADR-0006・ADR-0013）。サーバー専用。
 * 考える量（thinkingLevel）は low：社内手続きの質問は資料を読めば答えられ、待ち時間を短くしたい。
 * route.ts と評価スクリプト（scripts/rag-eval.mts）が同じ設定で呼ぶ。
 * 評価の AI 採点だけは正確さを優先して thinkingLevel を上げる（チャットは既定の low のまま）。
 */
export function getChatModel(
  modelId?: string,
  { thinkingLevel = "low" }: { thinkingLevel?: ThinkingLevel } = {},
) {
  const id = modelId ?? getServerEnv().GEMINI_CHAT_MODEL;
  const vertex: GoogleLanguageModelOptions = supportsThinkingLevel(id)
    ? { thinkingConfig: { thinkingLevel } }
    : {};
  return {
    model: createGeminiProvider()(id),
    providerOptions: { vertex },
  };
}
