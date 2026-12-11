import type { Attributes, AttributeValue } from "@opentelemetry/api";

/** Langfuse に送る本文から消すもの（ADR-0016）。Sentry の scrub.ts と同じ形のメールアドレス */
const EMAIL_PATTERN = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

/** メールアドレスを置き換えた後の文字 */
export const MASKED_EMAIL = "[email]";

/** 文字の中のメールアドレスを消す */
export function maskEmails(text: string): string {
  return text.replace(EMAIL_PATTERN, MASKED_EMAIL);
}

function maskJsonValue(value: unknown): unknown {
  if (typeof value === "string") return maskEmails(value);
  if (Array.isArray(value)) return value.map(maskJsonValue);
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, maskJsonValue(item)]),
    );
  }
  return value;
}

/**
 * 属性の文字からメールアドレスを消す。入出力（`gen_ai.input.messages` など）は JSON の文字列で、
 * そのまま置き換えると、改行（`\n`）の直後のアドレスでエスケープの文字まで巻き込み、JSON が壊れる。
 * JSON として読めるものは、中の文字だけを消して書き戻す。
 */
function maskText(text: string): string {
  if (!text.includes("@")) return text;
  if (/^\s*[[{"]/.test(text)) {
    try {
      return JSON.stringify(maskJsonValue(JSON.parse(text)));
    } catch {
      // JSON ではない（たまたま括弧や引用符で始まる文）。下でそのまま置き換える
    }
  }
  return maskEmails(text);
}

function maskAttributeValue(
  value: AttributeValue | undefined,
): AttributeValue | undefined {
  if (typeof value === "string") return maskText(value);
  if (Array.isArray(value)) {
    return value.map((item) =>
      typeof item === "string" ? maskText(item) : item,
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
