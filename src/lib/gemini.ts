import { createVertex } from "@ai-sdk/google-vertex";
import { getServerEnv } from "@/env";

export class GeminiNotConfiguredError extends Error {
  constructor() {
    super("GOOGLE_VERTEX_PROJECT が設定されていない");
    this.name = "GeminiNotConfiguredError";
  }
}

/** 作ったプロバイダ（同じプロジェクト・ロケーションなら使い回す） */
let cached: { key: string; provider: ReturnType<typeof createVertex> } | null =
  null;

/**
 * サーバー専用の Gemini のプロバイダ（Vertex AI。ADR-0013）。
 * チャットの回答（features/chat/model.ts）と社内資料の埋め込み（features/knowledge/embedding.ts）が使う。
 * キーは持たない。認証は Application Default Credentials（Cloud Run では実行するサービスアカウント、
 * 手元では `gcloud auth application-default login`）。
 */
export function createGeminiProvider() {
  const env = getServerEnv();
  if (!env.GOOGLE_VERTEX_PROJECT) {
    throw new GeminiNotConfiguredError();
  }
  // createVertex は作るたびに認証のクライアント（GoogleAuth）を新しくし、取ったトークンを捨てる。
  // リクエストごとにトークンを取り直さないよう、同じ設定なら使い回す
  const key = `${env.GOOGLE_VERTEX_PROJECT}/${env.GOOGLE_VERTEX_LOCATION}`;
  if (cached?.key !== key) {
    cached = {
      key,
      provider: createVertex({
        project: env.GOOGLE_VERTEX_PROJECT,
        location: env.GOOGLE_VERTEX_LOCATION,
      }),
    };
  }
  return cached.provider;
}
