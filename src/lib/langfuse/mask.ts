import type { Attributes, AttributeValue } from "@opentelemetry/api";

/** Langfuse に送る本文から消すもの（ADR-0016）。Sentry の scrub.ts と同じ形のメールアドレス */
const EMAIL_PATTERN = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

/** メールアドレスを置き換えた後の文字 */
export const MASKED_EMAIL = "[email]";

/** 文字の中のメールアドレスを消す */
export function maskEmails(text: string): string {
  return text.replace(EMAIL_PATTERN, MASKED_EMAIL);
}

function maskAttributeValue(
  value: AttributeValue | undefined,
): AttributeValue | undefined {
  if (typeof value === "string") return maskEmails(value);
  if (Array.isArray(value)) {
    return value.map((item) =>
      typeof item === "string" ? maskEmails(item) : item,
    ) as AttributeValue;
  }
  return value;
}

/**
 * span の属性（質問・プロンプト・回答・メタデータ）のメールアドレスを、その場で消す。
 * Langfuse の `mask` は自分の属性（`langfuse.*`）にしか効かず、ai-sdk が付ける入出力
 * （`gen_ai.input.messages` など）を素通しするので、文字の属性をすべて見る。
 */
export function maskAttributes(attributes: Attributes): void {
  for (const [key, value] of Object.entries(attributes)) {
    attributes[key] = maskAttributeValue(value);
  }
}
