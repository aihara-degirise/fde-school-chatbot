import { describe, expect, it } from "vitest";
import { isAllowedEmail, toHostedDomainHint } from "./email";

describe("isAllowedEmail", () => {
  const domains = ["example.co.jp"];

  it("許可したドメインのメールは通す（大文字・小文字は区別しない）", () => {
    expect(isAllowedEmail("taro@example.co.jp", domains)).toBe(true);
    expect(isAllowedEmail("Taro@Example.CO.JP", domains)).toBe(true);
  });

  it("ほかのドメイン・サブドメイン・似た名前は通さない", () => {
    expect(isAllowedEmail("taro@gmail.com", domains)).toBe(false);
    expect(isAllowedEmail("taro@sub.example.co.jp", domains)).toBe(false);
    expect(isAllowedEmail("taro@evil-example.co.jp", domains)).toBe(false);
    expect(isAllowedEmail("taro@example.co.jp.evil.com", domains)).toBe(false);
  });

  it("@ が複数あっても、最後の @ の後ろで判定する", () => {
    expect(isAllowedEmail("a@example.co.jp@gmail.com", domains)).toBe(false);
  });

  it("メールが無い・形がおかしいときは通さない", () => {
    expect(isAllowedEmail(undefined, domains)).toBe(false);
    expect(isAllowedEmail("", domains)).toBe(false);
    expect(isAllowedEmail("example.co.jp", domains)).toBe(false);
    expect(isAllowedEmail("@example.co.jp", domains)).toBe(false);
  });

  it("許可するドメインが無ければ誰も通さない（設定し忘れで社外に開かない）", () => {
    expect(isAllowedEmail("taro@example.co.jp", [])).toBe(false);
  });

  it("複数のドメインを許可できる", () => {
    expect(
      isAllowedEmail("hanako@example.com", ["example.co.jp", "example.com"]),
    ).toBe(true);
  });
});

describe("toHostedDomainHint", () => {
  it("ドメインが 1 つのときだけ Google の画面に伝える", () => {
    expect(toHostedDomainHint(["example.co.jp"])).toBe("example.co.jp");
    expect(
      toHostedDomainHint(["example.co.jp", "example.com"]),
    ).toBeUndefined();
    expect(toHostedDomainHint([])).toBeUndefined();
  });
});
