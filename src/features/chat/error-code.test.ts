import { APICallError, RetryError } from "ai";
import { describe, expect, it } from "vitest";
import { toChatErrorCode } from "./error-code";

const apiError = (statusCode?: number) =>
  new APICallError({
    // Gemini（Vertex AI）が返すエラーの形。認証が誤っていると 401 UNAUTHENTICATED、権限が無いと 403
    message: "Request had invalid authentication credentials.",
    url: "https://aiplatform.googleapis.com/v1/projects/test-project/locations/global/publishers/google/models/gemini-4-hydrogen:streamGenerateContent",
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
