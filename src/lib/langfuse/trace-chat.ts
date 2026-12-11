import {
  type LangfuseSpan,
  propagateAttributes,
  startActiveObservation,
} from "@langfuse/tracing";
import { flushLangfuse, isLangfuseEnabled } from "./server";

/** Langfuse でのトレースの名前（質問 1 回が 1 本） */
export const CHAT_TRACE_NAME = "chat";

type ChatTraceParams = {
  /** Supabase のユーザー id（メールアドレスは渡さない） */
  userId: string;
  /** 会話の id（Langfuse のセッションになる） */
  conversationId: string;
  /** ユーザーの質問の文面 */
  question: string;
};

/** 質問 1 回の記録。応答を返し終える所で finish を呼ぶ */
export type ChatTrace = {
  /** プロンプトに入れた社内資料の条の id を残す（資料なしで答えたときは空） */
  setRetrieved: (chunkIds: string[]) => void;
  /** AI の呼び出しが失敗したことを残す（Langfuse で失敗した質問を絞り込めるように） */
  markFailed: () => void;
  /** 回答（無ければ null）を残して記録を閉じ、Langfuse に送り切る。2 度目からは何もしない */
  finish: (answer: string | null) => Promise<void>;
};

const noopTrace: ChatTrace = {
  setRetrieved: () => {},
  markFailed: () => {},
  finish: async () => {},
};

function createChatTrace(span: LangfuseSpan): ChatTrace {
  let isFinished = false;
  return {
    setRetrieved: (chunkIds) => {
      span.update({ metadata: { retrieved: chunkIds } });
    },
    markFailed: () => {
      if (!isFinished) span.update({ level: "ERROR" });
    },
    finish: async (answer) => {
      if (isFinished) return;
      isFinished = true;
      if (answer !== null) span.update({ output: answer });
      span.end();
      await flushLangfuse();
    },
  };
}

/**
 * 質問 1 回（検索 → 回答）を Langfuse の 1 本のトレースにまとめる（ADR-0016）。
 * この中で呼んだ ai-sdk の呼び出し（embed・streamText）が子になる。
 * ストリーミングは fn が返った後も続くので、自動では閉じない。応答を返し終える所で `trace.finish` を呼ぶ。
 * fn が投げたときはここで閉じる。Langfuse を始めていなければ、何も記録せずに fn を実行する。
 */
export async function withChatTrace<T>(
  { userId, conversationId, question }: ChatTraceParams,
  fn: (trace: ChatTrace) => Promise<T>,
): Promise<T> {
  if (!isLangfuseEnabled()) return fn(noopTrace);
  return startActiveObservation(
    CHAT_TRACE_NAME,
    (span) =>
      // 観測を始めてから id を付ける。外側で付けると、その時点で動いている Sentry の span にも
      // 付いてしまう（Sentry に送る中身を変えない。ADR-0010）
      propagateAttributes(
        { traceName: CHAT_TRACE_NAME, userId, sessionId: conversationId },
        async () => {
          span.update({ input: question });
          const trace = createChatTrace(span);
          try {
            return await fn(trace);
          } catch (error) {
            trace.markFailed();
            await trace.finish(null);
            throw error;
          }
        },
      ),
    { endOnExit: false },
  );
}
