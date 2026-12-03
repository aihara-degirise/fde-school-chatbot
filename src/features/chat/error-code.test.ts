import { APICallError, RetryError } from "ai";
import { describe, expect, it } from "vitest";
import { toChatErrorCode } from "./error-code";

const apiError = (statusCode?: number) =>
  new APICallError({
    message: "OpenRouter error with sk-or-secret",
    url: "https://openrouter.ai/api/v1/chat/completions",
    requestBodyValues: {},
    statusCode,
  });

describe("toChatErrorCode", () => {
  it.each([
    [401, "unauthorized"],
    [403, "unauthorized"],
    [429, "rate_limit"],
    [500, "unknown"],
  ] as const)("ステータス %i は %s", (status, code) => {
    expect(toChatErrorCode(apiError(status))).toBe(code);
  });

  it("応答が無い API エラーは通信エラー", () => {
    expect(toChatErrorCode(apiError(undefined))).toBe("network");
  });

  it("fetch の失敗（TypeError）は通信エラー", () => {
    expect(toChatErrorCode(new TypeError("fetch failed"))).toBe("network");
  });

  it("再試行し尽くした RetryError は最後のエラーで判断する", () => {
    const error = new RetryError({
      message: "Failed after 3 attempts",
      reason: "maxRetriesExceeded",
      errors: [apiError(500), apiError(429)],
    });
    expect(toChatErrorCode(error)).toBe("rate_limit");
  });

  it("ストリームの途中のエラー（code に番号）も判断する", () => {
    expect(toChatErrorCode({ code: 429, message: "Rate limit" })).toBe(
      "rate_limit",
    );
  });

  it("知らないエラーは unknown", () => {
    expect(toChatErrorCode(new Error("boom"))).toBe("unknown");
  });
});
