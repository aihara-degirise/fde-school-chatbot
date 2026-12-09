import type { Breadcrumb, Event } from "@sentry/nextjs";

/** 残してよいリクエストのヘッダー（小文字）。Cookie・Authorization などは送らない */
const ALLOWED_HEADERS = new Set(["user-agent", "content-type"]);

const EMAIL_PATTERN = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
/** AI SDK の検証エラーは文中に発言の値を入れる（`Value: {...}.\nError message: ...`） */
const VALIDATION_VALUE_PATTERN =
  /(Type validation failed: )Value: [\s\S]*?(?=\.\nError message:|$)/g;

/** 文中のメールアドレスと、検証エラーが入れる発言の値を消す */
export function scrubText(text: string): string {
  return text
    .replace(VALIDATION_VALUE_PATTERN, "$1Value: [省略]")
    .replace(EMAIL_PATTERN, "[email]");
}

function scrubRequest(request: NonNullable<Event["request"]>) {
  const headers = Object.fromEntries(
    Object.entries(request.headers ?? {}).filter(([name]) =>
      ALLOWED_HEADERS.has(name.toLowerCase()),
    ),
  );
  return {
    method: request.method,
    // クエリには検索の文言などが入りうるので、パスまでにする
    url: request.url?.split("?")[0],
    headers,
  };
}

/**
 * Sentry に送る前に個人情報を消す（ADR-0010）。エラーにもトランザクションにも使う。
 * ユーザーは id だけ、リクエストは Cookie・本文・クエリを消し、文中のメールアドレスと発言の値を消す。
 */
export function scrubEvent<T extends Event>(event: T): T {
  if (event.user) event.user = event.user.id ? { id: event.user.id } : {};
  if (event.request) event.request = scrubRequest(event.request);
  if (event.message) event.message = scrubText(event.message);
  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = scrubText(exception.value);
  }
  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs.flatMap((breadcrumb) => {
      const kept = scrubBreadcrumb(breadcrumb);
      return kept ? [kept] : [];
    });
  }
  return event;
}

/**
 * パンくずから console のものを捨てる（エラーは reportError で別に送る。ログの引数に発言が入りうる）。
 * 残すものも文中（data の URL など）のメールアドレスを消す。
 */
export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  if (breadcrumb.category === "console") return null;
  if (breadcrumb.message) breadcrumb.message = scrubText(breadcrumb.message);
  if (breadcrumb.data) {
    breadcrumb.data = Object.fromEntries(
      Object.entries(breadcrumb.data).map(([key, value]) => [
        key,
        scrubAttributeValue(value),
      ]),
    );
  }
  return breadcrumb;
}

function scrubAttributeValue(value: unknown): unknown {
  if (typeof value === "string") return scrubText(value);
  if (Array.isArray(value)) return value.map(scrubAttributeValue);
  return value;
}

/**
 * トレースの span（Sentry v11 は span ごとに送る）の名前と属性から、メールアドレスと発言の値を消す。
 * ヘッダー・Cookie・クエリ・AI の入出力は dataCollection で集めていない。
 */
export function scrubSpan<
  T extends { name: string; attributes: Record<string, unknown> },
>(span: T): T {
  span.name = scrubText(span.name);
  for (const [key, value] of Object.entries(span.attributes)) {
    span.attributes[key] = scrubAttributeValue(value);
  }
  return span;
}
