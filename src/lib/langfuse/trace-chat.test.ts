// @vitest-environment node
import { context, trace as otelTrace } from "@opentelemetry/api";
import {
  InMemorySpanExporter,
  NodeTracerProvider,
  SimpleSpanProcessor,
} from "@opentelemetry/sdk-trace-node";
import { embed, simulateReadableStream, streamText } from "ai";
import { MockEmbeddingModelV4, MockLanguageModelV4 } from "ai/test";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MASKED_EMAIL } from "./mask";
import {
  flushLangfuse,
  isLangfuseEnabled,
  LANGFUSE_FLUSH_PAUSE_MS,
  startLangfuse,
} from "./server";
import { CHAT_TRACE_NAME, withChatTrace } from "./trace-chat";

// Langfuse には送らない。送り先をメモリに差し替え、送るはずの中身を確かめる
const exporter = new InMemorySpanExporter();

const USER_ID = "2f1c8f0e-6d0b-4f6e-9a55-0d7f3f1f0a11";
const CONVERSATION_ID = "7b0f4f65-0d0f-4b53-8a44-8f6d8e2f2c10";

const replyModel = (text: string) =>
  new MockLanguageModelV4({
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: "text-start", id: "t1" },
          { type: "text-delta", id: "t1", delta: text },
          { type: "text-end", id: "t1" },
          {
            type: "finish",
            finishReason: { unified: "stop", raw: undefined },
            usage: {
              inputTokens: {
                total: 1,
                noCache: 1,
                cacheRead: undefined,
                cacheWrite: undefined,
              },
              outputTokens: { total: 1, text: 1, reasoning: undefined },
            },
          },
        ],
      }),
    }),
  });

const embeddingModel = () =>
  new MockEmbeddingModelV4({
    doEmbed: async () => ({ embeddings: [[0.1, 0.2]], warnings: [] }),
  });

/** 検索（埋め込み）→ 回答（ストリーミング）を 1 回分流し、送るはずの span を返す */
async function runChat(question: string, answer: string) {
  await withChatTrace(
    { userId: USER_ID, conversationId: CONVERSATION_ID, question },
    async (trace) => {
      await embed({ model: embeddingModel(), value: question });
      trace.setRetrieved(["HR-001#6"]);
      const result = streamText({
        model: replyModel(answer),
        prompt: question,
      });
      // 本番と同じく、ストリームを読み終えてから閉じる
      const text = await result.text;
      await trace.finish(text);
    },
  );
  return exporter.getFinishedSpans();
}

const attributesText = (span: { attributes: object }) =>
  JSON.stringify(span.attributes);

describe("withChatTrace", () => {
  it("始めていなければ、何も記録せずに中身だけを実行する", async () => {
    expect(isLangfuseEnabled()).toBe(false);
    const result = await withChatTrace(
      { userId: USER_ID, conversationId: CONVERSATION_ID, question: "やあ" },
      async (trace) => {
        trace.setRetrieved([]);
        await trace.finish("こんにちは");
        return "done";
      },
    );
    expect(result).toBe("done");
    expect(exporter.getFinishedSpans()).toHaveLength(0);
  });

  describe("始めてあるとき", () => {
    beforeAll(() => {
      startLangfuse({ exporter });
    });
    afterEach(async () => {
      await flushLangfuse();
      exporter.reset();
    });

    it("質問 1 回を 1 本のトレースにまとめ、埋め込みと回答を子にする", async () => {
      const spans = await runChat("有給は何日ですか", "20 日です");

      const root = spans.find((span) => span.name === CHAT_TRACE_NAME);
      expect(root).toBeDefined();
      expect(root?.parentSpanContext).toBeUndefined();
      const children = spans.filter((span) => span !== root);
      // ai-sdk の埋め込みと回答の span が出ている
      expect(children.length).toBeGreaterThanOrEqual(2);
      for (const span of children) {
        expect(span.spanContext().traceId).toBe(root?.spanContext().traceId);
        expect(span.parentSpanContext).toBeDefined();
      }
    });

    it("質問・回答・取り出した条と、ユーザーと会話の id を残す", async () => {
      const spans = await runChat("有給は何日ですか", "20 日です");

      const root = spans.find((span) => span.name === CHAT_TRACE_NAME);
      const text = attributesText(root ?? { attributes: {} });
      expect(text).toContain("有給は何日ですか");
      expect(text).toContain("20 日です");
      expect(text).toContain("HR-001#6");
      // 子の span にも、誰の・どの会話かが付く
      for (const span of spans) {
        expect(attributesText(span)).toContain(USER_ID);
        expect(attributesText(span)).toContain(CONVERSATION_ID);
      }
    });

    it("質問と回答の中のメールアドレスは送らない", async () => {
      const spans = await runChat(
        "taro@example.co.jp に転送してよいですか",
        "hanako@example.co.jp に確認してください",
      );

      expect(spans.length).toBeGreaterThan(0);
      for (const span of spans) {
        expect(attributesText(span)).not.toContain("example.co.jp");
      }
      const root = spans.find((span) => span.name === CHAT_TRACE_NAME);
      expect(attributesText(root ?? { attributes: {} })).toContain(
        MASKED_EMAIL,
      );
    });

    it("中身が投げたら記録を閉じて、同じエラーを投げ直す", async () => {
      await expect(
        withChatTrace(
          {
            userId: USER_ID,
            conversationId: CONVERSATION_ID,
            question: "やあ",
          },
          async () => {
            throw new Error("失敗");
          },
        ),
      ).rejects.toThrow("失敗");

      const spans = exporter.getFinishedSpans();
      expect(spans.map((span) => span.name)).toEqual([CHAT_TRACE_NAME]);
    });

    it("finish は 2 度呼んでも 1 度しか閉じない", async () => {
      await withChatTrace(
        { userId: USER_ID, conversationId: CONVERSATION_ID, question: "やあ" },
        async (trace) => {
          await trace.finish("こんにちは");
          await trace.finish("もう一度");
        },
      );

      const spans = exporter.getFinishedSpans();
      expect(spans).toHaveLength(1);
      expect(attributesText(spans[0])).not.toContain("もう一度");
    });

    it("グローバルの TracerProvider（Sentry が使う）には登録しない", () => {
      const span = otelTrace.getTracer("other").startSpan("not-langfuse");
      span.end();
      expect(span.isRecording()).toBe(false);
      expect(
        exporter.getFinishedSpans().some((s) => s.name === "not-langfuse"),
      ).toBe(false);
    });

    it("外側で動いている別の出口の span（Sentry のトレース）には id を付けない", async () => {
      const otherExporter = new InMemorySpanExporter();
      const otherProvider = new NodeTracerProvider({
        spanProcessors: [new SimpleSpanProcessor(otherExporter)],
      });
      const outer = otherProvider
        .getTracer("other")
        .startSpan("POST /api/chat");

      await context.with(otelTrace.setSpan(context.active(), outer), () =>
        runChat("有給は何日ですか", "20 日です"),
      );
      outer.end();

      const [sent] = otherExporter.getFinishedSpans();
      expect(sent.name).toBe("POST /api/chat");
      expect(attributesText(sent)).not.toContain(USER_ID);
      expect(attributesText(sent)).not.toContain(CONVERSATION_ID);
      // Langfuse の側には、外側の span は出ない
      expect(
        exporter.getFinishedSpans().some((s) => s.name === "POST /api/chat"),
      ).toBe(false);
    });

    it("AI の呼び出しの失敗を、失敗の印として残す", async () => {
      await withChatTrace(
        { userId: USER_ID, conversationId: CONVERSATION_ID, question: "やあ" },
        async (trace) => {
          trace.markFailed();
          await trace.finish(null);
        },
      );

      const [root] = exporter.getFinishedSpans();
      expect(attributesText(root)).toContain("ERROR");
    });

    it("送り切れないときは投げずにエラーとして残し、しばらくは待たない・知らせない", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});
      const forceFlush = vi
        .spyOn(exporter, "forceFlush")
        .mockRejectedValue(new Error("Langfuse が落ちている"));

      await expect(flushLangfuse()).resolves.toBeUndefined();
      expect(consoleError).toHaveBeenCalledExactlyOnceWith(
        "[langfuse]",
        expect.any(Error),
      );

      // 止まっている間は、質問のたびに待ったり知らせたりしない
      await flushLangfuse();
      expect(forceFlush).toHaveBeenCalledTimes(1);
      expect(consoleError).toHaveBeenCalledTimes(1);

      // 時間が過ぎたら、また送り切るのを待つ
      vi.advanceTimersByTime(LANGFUSE_FLUSH_PAUSE_MS);
      forceFlush.mockResolvedValue();
      await flushLangfuse();
      expect(forceFlush).toHaveBeenCalledTimes(2);
      expect(consoleError).toHaveBeenCalledTimes(1);

      forceFlush.mockRestore();
      consoleError.mockRestore();
      vi.useRealTimers();
    });
  });
});
