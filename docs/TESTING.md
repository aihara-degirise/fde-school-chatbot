# テスト方針

## 実行方法

```bash
pnpm test                                  # 単体テスト（Vitest）全件
pnpm test -- src/features/chat             # 一部だけ
pnpm exec vitest related --run <ファイル>   # 変更に関係するテストだけ
```

E2E（Playwright）は未導入（docs/TASKS.md）。

## 種類と配置

| 種類         | ツール                            | 置き場所                        | 何をテストするか                                                        |
| ------------ | --------------------------------- | ------------------------------- | ----------------------------------------------------------------------- |
| 単体         | Vitest + Testing Library（jsdom） | 対象ファイルの隣 `*.test.ts(x)` | 純粋関数、Client Component の振る舞い                                   |
| データの整合 | Vitest（node）                    | `eval/**/*.test.ts`             | 評価用の質問集の形式と、根拠が knowledge/ に実在するか（AI は呼ばない） |

## 方針

- 新機能・バグ修正には必ずテストを足す。バグ修正は「再現するテストを先に書く → 直す」の順で行う
- Client Component は Testing Library でユーザーの操作として書く（`getByRole` を優先し、実装の詳細をテストしない）
- 時間で動く処理は `vi.useFakeTimers()` と `vi.advanceTimersByTime()` で確かめる。実時間で待たない
- 外部サービスは使わない。画面のテストは `vi.stubGlobal("fetch", ...)` で /api/chat の UI メッセージストリーム（SSE）を少しずつ流して確かめる（chat.test.tsx の `createChatStream`）。Route Handler のテストは `// @vitest-environment node` で書き、Gemini を呼ばない（`@ai-sdk/google-vertex` の `createVertex` をモックし、`ai/test` の `MockLanguageModelV4` で返事を流す）。Supabase には接続せず、`@/features/chat/chat-store` の `loadMessages` / `saveMessage` を `vi.mock` で差し替える。社内資料の検索（Gemini・pgvector）は `@/features/knowledge/retrieve` の `retrieveKnowledge` を差し替える。質問回数は `@/features/billing/billing-store` の `consumeQuestion` を差し替える。Stripe の API は呼ばない（Webhook のテストは `generateTestHeaderStringAsync` で署名を作り、署名の確認だけ本物を使う。契約の読み直しは `syncCustomerSubscription` を差し替える）。Sentry には送らない（テストでは DSN が無いので送られない。送ったかを確かめるときは `@sentry/nextjs` を `vi.mock` で差し替える。report-error.test.ts）。Langfuse には送らない（テストではキーが無いので送られない。送る中身を確かめるときは `startLangfuse({ exporter })` に `InMemorySpanExporter` を渡す。trace-chat.test.ts。Route Handler のテストは `@/lib/langfuse/trace-chat` の `withChatTrace` を差し替える）。ログインした人は `@/features/auth/session` の `getCurrentUser` を差し替え、Supabase Auth を使う処理（callback・proxy）は `@/lib/supabase` の `createSupabaseAuthClient` を差し替える（`next/headers` の `cookies` もモックする）
- RAG の回答の良し悪しは単体テストでは測らない。`pnpm eval:rag` で実際の埋め込み・DB・モデルを使って測る（eval/README.md）
- 不安定なテストを見つけたら、skip せずに PROGRESS.md の「既知の問題」に書いて原因を直す

## 完了の定義

AGENTS.md の「完了の定義」に従う。commit 時には lefthook が関連テストを、push 時には全件を実行する。
