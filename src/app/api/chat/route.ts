import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import {
  convertToModelMessages,
  createIdGenerator,
  createUIMessageStreamResponse,
  safeValidateUIMessages,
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
import {
  MAX_HISTORY_MESSAGES,
  MAX_MESSAGE_LENGTH,
} from "@/features/chat/constants";
import {
  type ChatErrorCode,
  toChatErrorCode,
} from "@/features/chat/error-code";
import { buildSystemPrompt } from "@/features/chat/prompt";
import { formatKnowledgeContext } from "@/features/knowledge/format";
import {
  RETRIEVAL_TIMEOUT_MS,
  retrieveKnowledge,
} from "@/features/knowledge/retrieve";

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

/**
 * 保存済みの発言を 1 件ずつ検証し、形のおかしいものは飛ばす
 * （1 件のせいで会話全体を使えなくしない）
 */
async function toValidMessages(messages: UIMessage[]): Promise<UIMessage[]> {
  const results = await Promise.all(
    messages.map(async (message) => {
      const result = await safeValidateUIMessages({ messages: [message] });
      if (result.success) return result.data[0];
      logError(result.error);
      return undefined;
    }),
  );
  return results.filter((message) => message !== undefined);
}

/** 受け付けるのは、文字だけで、空でなく、上限以内のユーザーの発言 */
const isAcceptableUserMessage = (message: UIMessage) => {
  const text = getMessageText(message);
  return (
    message.role === "user" &&
    message.parts.every((part) => part.type === "text") &&
    text.trim() !== "" &&
    text.length <= MAX_MESSAGE_LENGTH
  );
};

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

  // system・ボットの発言・ファイルなどを差し込めないよう、文字だけのユーザーの発言に限る。
  // 履歴は全員共通の DB に残るので、大きすぎる発言も受け付けない
  if (!isAcceptableUserMessage(message)) {
    logError(new Error(`受け付けない発言（role: ${message.role}）`));
    return errorResponse("unknown", 400);
  }
  const userMessage = { ...message, role: "user" as const };

  let history: UIMessage[];
  try {
    // AI に渡す分（直近）だけを読む。保存より先に読み、送り直しで同じ発言を二重にしない
    const previous = await loadMessages(conversationId, {
      limit: MAX_HISTORY_MESSAGES,
    });
    const sameId = previous.find((saved) => saved.id === userMessage.id);
    if (sameId && sameId.role !== "user") {
      logError(new Error("ボットの発言と同じ id の発言を受け付けない"));
      return errorResponse("unknown", 400);
    }
    history = [
      ...(await toValidMessages(
        previous.filter((saved) => saved.id !== userMessage.id),
      )),
      userMessage,
    ];
    await saveMessage(conversationId, userMessage);
  } catch (error) {
    logError(error);
    return errorResponse("storage", 500);
  }

  // 素朴な RAG：最新の発言だけで社内資料を検索する。失敗しても資料なしで答える（画面のエラーにはしない）
  let knowledge: string | null;
  try {
    knowledge = formatKnowledgeContext(
      await retrieveKnowledge(getMessageText(userMessage), {
        // 中継が遅い・止まっているときに返事を待たせない（時間切れは失敗として資料なしで答える）
        abortSignal: AbortSignal.any([
          req.signal,
          AbortSignal.timeout(RETRIEVAL_TIMEOUT_MS),
        ]),
      }),
    );
  } catch (error) {
    logError(error);
    knowledge = null;
  }

  const openrouter = createOpenRouter({ apiKey: env.OPENROUTER_API_KEY });

  const result = streamText({
    model: openrouter(env.OPENROUTER_MODEL),
    instructions: buildSystemPrompt(knowledge),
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
