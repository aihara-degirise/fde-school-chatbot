import type { ErrorEvent } from "@sentry/nextjs";
import { describe, expect, it } from "vitest";
import { scrubBreadcrumb, scrubEvent, scrubSpan, scrubText } from "./scrub";

describe("scrubText", () => {
  it("メールアドレスを消す", () => {
    expect(scrubText("taro.yamada+test@example.co.jp でログインに失敗")).toBe(
      "[email] でログインに失敗",
    );
  });

  it("AI SDK の検証エラーが入れる発言の値を消し、原因の文は残す", () => {
    const message =
      'Type validation failed: Value: {"role":"user","parts":[{"type":"text","text":"有給の残りは？"}]}.\nError message: Invalid input';
    expect(scrubText(message)).toBe(
      "Type validation failed: Value: [省略].\nError message: Invalid input",
    );
  });

  it("原因の文が無くても値を消す", () => {
    expect(
      scrubText('Type validation failed: Value: {"text":"秘密の相談"}'),
    ).toBe("Type validation failed: Value: [省略]");
  });

  it("検証エラー以外の Value: は消さない", () => {
    expect(scrubText("Invalid Value: 設定 X が無い")).toBe(
      "Invalid Value: 設定 X が無い",
    );
  });
});

describe("scrubEvent", () => {
  const event = (): ErrorEvent => ({
    type: undefined,
    message: "user@example.com のエラー",
    user: { id: "user-1", email: "user@example.com", ip_address: "1.2.3.4" },
    request: {
      method: "POST",
      url: "https://chat.example.com/api/chat?q=有給",
      headers: {
        Cookie: "sb-access-token=secret",
        Authorization: "Bearer secret",
        "User-Agent": "Mozilla/5.0",
      },
      cookies: { "sb-access-token": "secret" },
      data: '{"message":"有給の残りは？"}',
      query_string: "q=有給",
    },
    exception: {
      values: [{ type: "Error", value: "user@example.com が見つからない" }],
    },
    breadcrumbs: [
      { category: "console", message: "[api/chat] 有給の残りは？" },
      { category: "fetch", message: "POST to user@example.com" },
    ],
  });

  it("ユーザーは id だけを残す", () => {
    expect(scrubEvent(event()).user).toEqual({ id: "user-1" });
  });

  it("リクエストの Cookie・本文・クエリ・許可していないヘッダーを消す", () => {
    expect(scrubEvent(event()).request).toEqual({
      method: "POST",
      url: "https://chat.example.com/api/chat",
      headers: { "User-Agent": "Mozilla/5.0" },
    });
  });

  it("文中のメールアドレスを消し、console のパンくずを捨てる", () => {
    const scrubbed = scrubEvent(event());
    expect(scrubbed.message).toBe("[email] のエラー");
    expect(scrubbed.exception?.values?.[0]?.value).toBe(
      "[email] が見つからない",
    );
    expect(scrubbed.breadcrumbs).toEqual([
      { category: "fetch", message: "POST to [email]" },
    ]);
  });

  it("ユーザー・リクエストが無いイベントはそのまま通す", () => {
    const plain: ErrorEvent = { type: undefined, message: "失敗" };
    expect(scrubEvent(plain)).toEqual({ type: undefined, message: "失敗" });
  });
});

describe("scrubBreadcrumb", () => {
  it("console のパンくずは捨てる", () => {
    expect(scrubBreadcrumb({ category: "console", message: "x" })).toBeNull();
  });

  it("data の URL のメールアドレスも消す", () => {
    expect(
      scrubBreadcrumb({
        category: "fetch",
        data: { url: "/api/x?email=taro@example.com", status_code: 200 },
      }),
    ).toEqual({
      category: "fetch",
      data: { url: "/api/x?email=[email]", status_code: 200 },
    });
  });

  it("画面の移動のパンくずは残す", () => {
    expect(
      scrubBreadcrumb({ category: "navigation", data: { to: "/plan" } }),
    ).toEqual({ category: "navigation", data: { to: "/plan" } });
  });
});

describe("scrubSpan", () => {
  it("名前と文字列の属性からメールアドレスを消し、ほかの値は残す", () => {
    const span = {
      name: "GET /api/users/taro@example.com",
      attributes: {
        "url.path": "/api/users/taro@example.com",
        "http.request.header.user-agent": ["Mozilla/5.0", "taro@example.com"],
        "http.response.status_code": 200,
      },
    };
    expect(scrubSpan(span)).toEqual({
      name: "GET /api/users/[email]",
      attributes: {
        "url.path": "/api/users/[email]",
        "http.request.header.user-agent": ["Mozilla/5.0", "[email]"],
        "http.response.status_code": 200,
      },
    });
  });
});
