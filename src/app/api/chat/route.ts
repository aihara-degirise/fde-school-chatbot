import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
  type UIMessage,
  validateUIMessages,
} from "ai";
import { getServerEnv } from "@/env";
import { MAX_HISTORY_MESSAGES } from "@/features/chat/constants";
import {
  type ChatErrorCode,
  toChatErrorCode,
} from "@/features/chat/error-code";
import { SYSTEM_PROMPT } from "@/features/chat/prompt";

/** 本文はエラーコードだけにする（useChat は本文を error.message にする） */
const errorResponse = (code: ChatErrorCode, status: number) =>
  new Response(code, { status });

/** 中身はサーバーのログにだけ残す。画面には出さない */
const logError = (error: unknown) => {
  console.error("[api/chat]", error);
};

export async function POST(req: Request) {
  const env = getServerEnv();
  if (!env.OPENROUTER_API_KEY) {
    logError(new Error("OPENROUTER_API_KEY が設定されていない"));
    return errorResponse("unauthorized", 500);
  }

  let messages: UIMessage[];
  try {
    const body: unknown = await req.json();
    const raw =
      typeof body === "object" && body !== null && "messages" in body
        ? body.messages
        : undefined;
    messages = await validateUIMessages({ messages: raw });
  } catch (error) {
    logError(error);
    return errorResponse("unknown", 400);
  }

  // クライアントから system を差し込めないよう、ユーザーとボットの発言だけを渡す。長い会話は直近だけにする
  const history = messages
    .filter(
      (message) => message.role === "user" || message.role === "assistant",
    )
    .slice(-MAX_HISTORY_MESSAGES);

  const openrouter = createOpenRouter({ apiKey: env.OPENROUTER_API_KEY });

  const result = streamText({
    model: openrouter(env.OPENROUTER_MODEL),
    instructions: SYSTEM_PROMPT,
    messages: await convertToModelMessages(history),
    abortSignal: req.signal,
    // 既定ではここでも console.error されるので、ログはここ 1 か所にまとめる
    onError: ({ error }) => logError(error),
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      onError: toChatErrorCode,
    }),
  });
}
