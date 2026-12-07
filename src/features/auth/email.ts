/**
 * メールのドメインが許可したもの（ALLOWED_EMAIL_DOMAINS）と完全に一致するか。
 * サブドメインは別のドメインとして扱う（例：example.co.jp を許しても sub.example.co.jp は通さない）。
 * 許可するドメインが 1 つも無いときは誰も通さない（設定し忘れで社外に開かない）。
 */
export function isAllowedEmail(
  email: string | undefined,
  allowedDomains: readonly string[],
): boolean {
  if (!email) return false;
  const at = email.lastIndexOf("@");
  if (at <= 0) return false;
  const domain = email.slice(at + 1).toLowerCase();
  return allowedDomains.includes(domain);
}

/** Google の画面でドメインを絞る（hd）。1 つのときだけ付ける（複数は指定できない） */
export function toHostedDomainHint(
  allowedDomains: readonly string[],
): string | undefined {
  return allowedDomains.length === 1 ? allowedDomains[0] : undefined;
}
