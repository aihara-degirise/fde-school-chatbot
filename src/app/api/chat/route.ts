import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import {
  convertToModelMessages,
  createIdGenerator,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
  type UIMessage,
  validateUIMessages,
} from "ai";
import { z } from "zod";
import { getServerEnv } from "@/env";
import {
  getMessageText,
  loadMessages,
  saveMessage,
} from "@/features/chat/chat-store";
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

/** クライアントは会話の ID と新しい発言 1 件だけを送る（過去の発言は DB から読む） */
const requestSchema = z.object({
  id: z.uuid(),
  message: z.unknown(),
});

/** ボットの返事の ID はサーバーで採番する（保存した ID と画面の ID をそろえる） */
const generateMessageId = createIdGenerator({ prefix: "msg", size: 16 });

export async function POST(req: Request) {
  const env = getServerEnv();
  if (!env.OPENROUTER_API_KEY) {
    logError(new Error("OPENROUTER_API_KEY が設定されていない"));
    return errorResponse("unauthorized", 500);
  }

  let conversationId: string;
  let message: UIMessage;
  try {
    const body = requestSchema.parse(await req.json());
    conversationId = body.id;
    [message] = await validateUIMessages({ messages: [body.message] });
  } catch (error) {
    logError(error);
    return errorResponse("unknown", 400);
  }

  // クライアントから system やボットの発言を差し込めないよう、受け取るのはユーザーの発言だけ
  if (message.role !== "user" || getMessageText(message).trim() === "") {
    logError(new Error(`受け付けない発言（role: ${message.role}）`));
    return errorResponse("unknown", 400);
  }
  const userMessage = { ...message, role: "user" as const };

  let history: UIMessage[];
  try {
    const previous = await loadMessages(conversationId);
    // 保存より先に読む：送り直しで同じ発言が DB にあっても二重にしない
    const merged = [
      ...previous.filter((saved) => saved.id !== userMessage.id),
      userMessage,
    ];
    history = await validateUIMessages({ messages: merged });
    await saveMessage(conversationId, userMessage);
  } catch (error) {
    logError(error);
    return errorResponse("storage", 500);
  }

  const openrouter = createOpenRouter({ apiKey: env.OPENROUTER_API_KEY });

  const result = streamText({
    model: openrouter(env.OPENROUTER_MODEL),
    instructions: SYSTEM_PROMPT,
    // 長い会話は直近だけを渡す（費用と待ち時間を抑える）
    messages: await convertToModelMessages(
      history.slice(-MAX_HISTORY_MESSAGES),
    ),
    abortSignal: req.signal,
    // 既定ではここでも console.error されるので、ログはここ 1 か所にまとめる
    onError: ({ error }) => logError(error),
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      originalMessages: history,
      generateMessageId,
      onError: toChatErrorCode,
      onEnd: async ({ responseMessage }) => {
        // エラーや中断で本文が無い返事は保存しない（次の質問で空の発言を AI に渡さない）
        if (getMessageText(responseMessage).trim() === "") return;
        try {
          await saveMessage(conversationId, {
            ...responseMessage,
            role: "assistant",
          });
        } catch (error) {
          // 返事はもう画面に届いているので、保存の失敗はログにだけ残す
          logError(error);
        }
      },
    }),
  });
}
