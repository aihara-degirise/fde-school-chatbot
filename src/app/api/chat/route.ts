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
import { getCurrentUser } from "@/features/auth/session";
import { consumeQuestion } from "@/features/billing/billing-store";
import {
  ConversationNotOwnedError,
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
import { getChatModel } from "@/features/chat/model";
import { buildSystemPrompt } from "@/features/chat/prompt";
import { formatKnowledgeContext } from "@/features/knowledge/format";
import {
  RETRIEVAL_TIMEOUT_MS,
  retrieveWithOntology,
} from "@/features/knowledge/retrieve";
import { withChatTrace } from "@/lib/langfuse/trace-chat";
import { reportError } from "@/lib/report-error";

/** 本文はエラーコードだけにする（useChat は本文を error.message にする） */
const errorResponse = (code: ChatErrorCode, status: number) =>
  new Response(code, { status });

/** 中身はサーバーのログと Sentry にだけ残す。画面には出さない */
const logError = (error: unknown) => {
  reportError("api/chat", error);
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
  // proxy.ts でも断っているが、会話を読み書きする前にここでも確かめる
  const user = await getCurrentUser();
  if (!user) return errorResponse("unauthenticated", 401);

  let chat: ReturnType<typeof getChatModel>;
  try {
    chat = getChatModel();
  } catch (error) {
    // Vertex AI のプロジェクトが設定されていない
    logError(error);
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
  // 履歴は DB に残るので、大きすぎる発言も受け付けない
  if (!isAcceptableUserMessage(message)) {
    logError(new Error(`受け付けない発言（role: ${message.role}）`));
    return errorResponse("unknown", 400);
  }
  const userMessage = { ...message, role: "user" as const };

  let history: UIMessage[];
  try {
    // AI に渡す分（直近）だけを読む。保存より先に読み、送り直しで同じ発言を二重にしない
    // 別の人の会話なら ConversationNotOwnedError（読みも書きもしない）
    const previous = await loadMessages(conversationId, user.id, {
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
    // 受け付けた時点で 1 回と数える（AI がエラーでも数える。ADR-0009）。
    // 上限なら発言を保存せず、AI も呼ばない。保存済みの発言の送り直しは数え直さない
    if (!sameId) {
      const quota = await consumeQuestion(user.id);
      if (!quota.allowed) return errorResponse("quota_exceeded", 429);
    }
    await saveMessage(conversationId, user.id, userMessage);
  } catch (error) {
    logError(error);
    if (error instanceof ConversationNotOwnedError) {
      return errorResponse("unknown", 404);
    }
    return errorResponse("storage", 500);
  }

  // ここから先（検索 → 回答）を Langfuse の 1 本のトレースにする（ADR-0016。キーが無ければ何も送らない）
  return withChatTrace(
    {
      userId: user.id,
      conversationId,
      question: getMessageText(userMessage),
    },
    async (trace) => {
      // 最新の発言で社内資料を検索し、オントロジーで広げる（旧版を今の版に差し替え、条と事実を足す。ADR-0007）。
      // 失敗しても資料なしで答える（画面のエラーにはしない）
      let knowledge: string | null;
      try {
        const context = await retrieveWithOntology(
          getMessageText(userMessage),
          {
            // 埋め込みが遅い・止まっているときに返事を待たせない（時間切れは失敗として資料なしで答える）
            abortSignal: AbortSignal.any([
              req.signal,
              AbortSignal.timeout(RETRIEVAL_TIMEOUT_MS),
            ]),
          },
        );
        knowledge = formatKnowledgeContext(context.chunks, context.facts);
        trace.setRetrieved(context.chunks.map((chunk) => chunk.id));
      } catch (error) {
        logError(error);
        knowledge = null;
      }

      const result = streamText({
        model: chat.model,
        providerOptions: chat.providerOptions,
        instructions: buildSystemPrompt(knowledge),
        // 長い会話は直近だけを渡す（費用と待ち時間を抑える）
        messages: await convertToModelMessages(
          history.slice(-MAX_HISTORY_MESSAGES),
        ),
        abortSignal: req.signal,
        // 既定ではここでも console.error されるので、ログはここ 1 か所にまとめる
        onError: ({ error }) => {
          logError(error);
          trace.markFailed();
        },
      });

      return createUIMessageStreamResponse({
        stream: toUIMessageStream({
          stream: result.stream,
          originalMessages: history,
          generateMessageId,
          onError: toChatErrorCode,
          onEnd: async ({ responseMessage }) => {
            const answer = getMessageText(responseMessage);
            // エラーや中断で本文が無い返事は保存しない（次の質問で空の発言を AI に渡さない）
            if (answer.trim() !== "") {
              try {
                await saveMessage(conversationId, user.id, {
                  ...responseMessage,
                  role: "assistant",
                });
              } catch (error) {
                // 返事はもう画面に届いているので、保存の失敗はログにだけ残す
                logError(error);
              }
            }
            // 応答を閉じる前に送り切る（Cloud Run は応答の後に CPU を止める。ADR-0016）
            await trace.finish(answer.trim() === "" ? null : answer);
          },
        }),
      });
    },
  );
}
