import { describe, expect, it } from "vitest";
import { MASKED_EMAIL, maskAttributes, maskEmails } from "./mask";

describe("maskEmails", () => {
  it("文字の中のメールアドレスをすべて消す", () => {
    expect(
      maskEmails("taro.yamada+a@example.co.jp と b@example.com に転送する"),
    ).toBe(`${MASKED_EMAIL} と ${MASKED_EMAIL} に転送する`);
  });

  it("メールアドレスが無ければ変えない", () => {
    expect(maskEmails("第6条 @ 有給休暇")).toBe("第6条 @ 有給休暇");
  });
});

describe("maskAttributes", () => {
  it("ai-sdk の入出力（JSON の文字列）と Langfuse の属性の両方から消す", () => {
    const attributes = {
      "gen_ai.input.messages": JSON.stringify([
        { role: "user", parts: [{ type: "text", content: "a@example.com" }] },
      ]),
      "langfuse.observation.input": "連絡先は b@example.com です",
    };
    maskAttributes(attributes);
    expect(JSON.stringify(attributes)).not.toContain("example.com");
    expect(
      JSON.parse(attributes["gen_ai.input.messages"])[0].parts[0].content,
    ).toBe(MASKED_EMAIL);
    expect(attributes["langfuse.observation.input"]).toBe(
      `連絡先は ${MASKED_EMAIL} です`,
    );
  });

  it("改行やタブの直後のメールアドレスを消しても、JSON を壊さない", () => {
    const text = '連絡先：\ntaro@example.co.jp\tb@example.com\n"以上"';
    const attributes = {
      "gen_ai.input.messages": JSON.stringify([
        { role: "user", parts: [{ type: "text", content: text }] },
      ]),
      "langfuse.observation.input": JSON.stringify(text),
    };
    maskAttributes(attributes);
    const expected = `連絡先：\n${MASKED_EMAIL}\t${MASKED_EMAIL}\n"以上"`;
    expect(
      JSON.parse(attributes["gen_ai.input.messages"])[0].parts[0].content,
    ).toBe(expected);
    expect(JSON.parse(attributes["langfuse.observation.input"])).toBe(expected);
  });

  it("JSON ではない文（括弧で始まるだけ）は、そのまま置き換える", () => {
    const attributes = { note: "[至急] a@example.com に連絡" };
    maskAttributes(attributes);
    expect(attributes.note).toBe(`[至急] ${MASKED_EMAIL} に連絡`);
  });

  it("文字の配列の中も消し、文字でない値とキーは変えない", () => {
    const attributes = {
      "langfuse.trace.tags": ["chat", "c@example.com"],
      "gen_ai.usage.input_tokens": 12,
      "gen_ai.response.finish_reasons": ["stop"],
      "user.id": "2f1c8f0e-6d0b-4f6e-9a55-0d7f3f1f0a11",
    };
    maskAttributes(attributes);
    expect(attributes).toEqual({
      "langfuse.trace.tags": ["chat", MASKED_EMAIL],
      "gen_ai.usage.input_tokens": 12,
      "gen_ai.response.finish_reasons": ["stop"],
      "user.id": "2f1c8f0e-6d0b-4f6e-9a55-0d7f3f1f0a11",
    });
  });
});
