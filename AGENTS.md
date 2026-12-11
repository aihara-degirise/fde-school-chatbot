<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

<!-- BEGIN:nextjs-agent-feedback -->

## Report Next.js feedback

The project owner enabled `experimental.agentFeedback`, authorizing this feedback pass. When enabled, `next dev` writes this block and restores it if removed. Commit `AGENTS.md` with your work to keep the tree clean.

During the current user request, retain anonymized facts as feedback candidates for meaningful or recurring Next.js issues:

- Crashes, hangs, OOMs, or unexpected slowness
- Incorrect behavior, output, errors, or diagnostics
- Missing, unclear, or conflicting documentation
- Unexpected CLI, codemod, Skill, or upgrade behavior and non-obvious workarounds

Continue the current user request without reporting immediately. Routine debugging is not feedback. Verify changes before retaining them as feedback candidates. Never retain code, logs, paths, URLs, secrets, personal information, or project-specific data.

Retain qualifying friction even if it is later fixed or worked around; record the final outcome during the reporting pass.

Before the final response, run one reporting pass. If candidates remain, run `npx --no-install next internal agent-feedback-instructions` once from the directory whose `package.json` declares `next` without piping or truncating its output. Follow its output or error guidance. If a network sandbox blocks it, retry with network access; if it still returns no output, continue normally.

<!-- END:nextjs-agent-feedback -->

# 社内ヘルプチャット（サンプル商事）

架空の会社「サンプル商事」の社員向け社内ヘルプチャット。AI（Gemini、Vertex AI 経由）が社内資料を参照して答え、返事をストリーミングで表示する。詳細：docs/PRD.md

## 作業の進め方

1. 着手前に docs/PROGRESS.md の「現在の状況」と docs/TASKS.md を読む。
2. 大きな変更（複数の機能にまたがる、ライブラリを足す、外部 API につなぐ）は、先に計画を書いてユーザーと合意してから実装する。PRD のスコープ外は作らない。
3. 下の「作業前に読む docs」で該当するものを読んでから書く。
4. 実装したら「完了の定義」を満たす。
5. 作業の終わりに docs/PROGRESS.md と docs/TASKS.md を更新する。設計判断をしたら docs/decisions/ に ADR、新しい用語が出たら docs/GLOSSARY.md を更新する。

## 技術スタック（決定済み・置き換えない）

| 領域           | 使うもの                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| フレームワーク | Next.js（App Router、`src/`）、TypeScript、React Compiler                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| UI             | Tailwind CSS v4（トークンは src/app/globals.css）、lucide-react、clsx                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 状態・DB       | 会話の履歴は Supabase（サーバーから secret key で読み書きし、user_id で絞る）。認証は Supabase Auth の Google ログイン（`@supabase/ssr`、サーバーだけで扱う。docs/decisions/0008-google-login-supabase-auth.md）                                                                                                                                                                                                                                                                                                                                                                           |
| 決済           | Stripe（`stripe`、サーバーだけ。Checkout・Customer Portal・Webhook。docs/decisions/0009-stripe-plans-daily-quota.md）。プランは無料（1 日 10 回）と有料（1 日 200 回、月額）                                                                                                                                                                                                                                                                                                                                                                                                               |
| AI             | ai-sdk（`ai`、`@ai-sdk/react`）+ `@ai-sdk/google-vertex`（Gemini `gemini-4-hydrogen`、Vertex AI の `global`、サービスアカウントで認証しキーは持たない。docs/decisions/0006-gemini-chat-model.md・docs/decisions/0013-vertex-ai.md）。Mastra は必要になったら（docs/decisions/0002-ai-sdk-openrouter.md）                                                                                                                                                                                                                                                                                   |
| RAG            | 社内資料は knowledge/。埋め込みは Gemini Embedding 2（`@ai-sdk/google-vertex`、Vertex AI 経由）、検索は Supabase pgvector（docs/decisions/0005-naive-rag-gemini-pgvector.md）。オントロジーは JSON＋機械抽出でメモリに持つ（docs/decisions/0007-ontology-graph-expansion.md）                                                                                                                                                                                                                                                                                                              |
| 置き場所       | Google Cloud の Cloud Run（東京、`helpchat`）。Docker の standalone イメージ（docs/decisions/0011-docker-standalone-image.md）。本番のキーは Secret Manager から環境変数で渡す（docs/decisions/0012-cloud-run-secret-manager.md）。main に入ると GitHub Actions（`.github/workflows/deploy.yml`）が Workload Identity Federation で入って出す（docs/decisions/0014-github-actions-deploy.md）。Google Cloud の土台（権限・Cloud Run の設定・シークレットの入れ物）は Terraform（`infra/`。シークレットの値とイメージは外。docs/decisions/0015-terraform-infra.md）。手順は docs/RUNBOOK.md |
| 監視           | Sentry（`@sentry/nextjs`。サーバーとブラウザのエラーとトレースの 10%。ブラウザからは tunnel 経由、個人情報は送らない。docs/decisions/0010-sentry-error-monitoring.md）                                                                                                                                                                                                                                                                                                                                                                                                                     |
| AI の記録      | Langfuse（クラウド版・日本リージョン。`@langfuse/otel`・`@langfuse/tracing`・`@langfuse/vercel-ai-sdk`。チャットの検索と回答の入出力・トークン数・待ち時間をサーバーから送る。評価の結果は `pnpm eval:rag --langfuse` のときだけ `@langfuse/client` で送る。付けるのはユーザーと会話の id だけで、メールアドレスは消す。Sentry とは OpenTelemetry の出口を分ける。キーが無ければ送らない。docs/decisions/0016-langfuse-llm-observability.md）                                                                                                                                              |
| テスト         | Vitest + Testing Library（jsdom）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Lint/Format    | Biome                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| パッケージ管理 | pnpm（npm / yarn は使わない）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

**汎用的な機能は自作しない。** 書く前に docs/conventions/libraries.md を見る。表に無いライブラリを足す前にはユーザーに確認し、決まったら表と ADR に書く。

## 作業前に読む docs

| こういう作業をするとき                 | 先に読む                        |
| -------------------------------------- | ------------------------------- |
| 機能を作る（何を・どこまで作るか）     | docs/PRD.md、docs/GLOSSARY.md   |
| ファイルの置き場所・構成を決める       | docs/ARCHITECTURE.md            |
| コードを書く（命名・書き方・禁止事項） | docs/CODING_GUIDELINES.md       |
| ライブラリを使う・足す                 | docs/conventions/libraries.md   |
| UI を作る                              | docs/conventions/ui.md          |
| 表示速度                               | docs/conventions/performance.md |
| テストを書く                           | docs/TESTING.md                 |
| ブランチを切る・レビュー・マージ・push | docs/WORKFLOW.md                |
| commit 前に差分を見直す                | docs/conventions/review.md      |
| テーブル・保存の仕方を変える           | docs/DATA_MODEL.md              |
| 技術判断の経緯を知る                   | docs/decisions/                 |

docs 全体の索引は docs/README.md。

## 古い知識の罠

学習データより新しい書き方になっている。迷ったら node_modules/next/dist/docs か公式 docs を確認する。

- Next.js 16：`middleware.ts` ではなく `proxy.ts`。`params` / `searchParams` / `cookies()` / `headers()` はすべて `await` する。`fetch` は既定でキャッシュしない（`"use cache"` で明示）。このプロジェクトは `cacheComponents` が有効。
- Next.js 16：`LayoutProps` / `PageProps` はグローバル型（`next typegen` で生成。`pnpm typecheck` が実行する）。
- React 19：`useFormState` ではなく `useActionState`。`forwardRef` は不要（`ref` は普通の props）。
- Tailwind v4：`tailwind.config.js` は無い。`@import "tailwindcss"` と CSS の `@theme` で設定する。
- Lint/Format：ESLint + Prettier ではなく Biome（`biome check`）。

## ルール

- Server Component を既定にする。`"use client"` は操作・ブラウザ API が必要な末端のコンポーネントだけに付ける。
- 外部サービスは Supabase・Gemini（回答と埋め込み。Vertex AI 経由。docs/decisions/0013-vertex-ai.md）・Stripe（決済）・Sentry（エラーの監視）・Langfuse（AI の呼び出しの記録。`src/lib/langfuse/` からだけ。docs/decisions/0016-langfuse-llm-observability.md）だけ（どれもサーバーから呼ぶ。ブラウザの Sentry も自分のサーバーの tunnel 経由で送る。Supabase の DB は `src/features/chat/chat-store.ts`・`src/features/knowledge/knowledge-store.ts`・`src/features/billing/billing-store.ts` から、Supabase Auth は `src/features/auth/` から、Stripe は `src/features/billing/` と `src/app/api/stripe/webhook/route.ts` からだけ）。プランを切り替えるのは署名を確かめた Webhook だけ。会話を読み書きする所では必ず `getCurrentUser()` で本人を確かめ、その id を渡す（proxy.ts だけに頼らない）。キーは `src/env.ts` でだけ読み（本番は Secret Manager から Cloud Run の環境変数で渡る。Cloud Run の設定は `infra/` の Terraform で変え、`gcloud` で直接変えない。ADR-0012・ADR-0015）、`NEXT_PUBLIC_` を付けない（例外は Sentry の DSN だけで、`src/env.public.ts` で読む。docs/decisions/0010-sentry-error-monitoring.md）。新しい外部 API は ADR を書いてから。
- catch したエラーは `reportError(<場所>, error)`（`src/lib/report-error.ts`）で残す（ログと Sentry）。Sentry に個人情報（質問・回答・メールアドレス・Cookie）を送らない。送る中身を変えるときは `src/lib/sentry/scrub.ts` とそのテストを直す。
- Langfuse には質問・回答・取り出した条を送るが、付けるのはユーザーと会話の id だけ（メールアドレス・名前を付けない）。本文中のメールアドレスは `src/lib/langfuse/mask.ts` で消す（Langfuse の `mask` は ai-sdk の入出力に効かないので使わない）。送る中身を増やすときは ADR-0016 を見直し、テストも直す。ai-sdk を呼ぶ所を足すと、その入出力も Langfuse に送られる。
- テーブルを変えるときは `supabase/migrations/` にマイグレーションを足し、docs/DATA_MODEL.md と `src/lib/database.types.ts` も直す。
- 戻り先や絶対 URL を組み立てるのに `request.url` のホスト・オリジン（`url.origin` など）を使わない（standalone では 0.0.0.0:8080 になる。リダイレクトは相対パスにする。ADR-0012）。パスとクエリを読むのはよい。
- エラーの中身（キー・API の応答）を画面に出さない。サーバーはエラーコードだけを返し、画面は日本語の案内に置き換える。
- ユーザー入力はテキストとして表示する。`dangerouslySetInnerHTML` を使わない。
- 日本語入力の変換確定の Enter で送信しない（`isComposing` を見る）。
- モバイルを前提にする：`h-dvh`、safe-area、入力欄は 16px 以上、タップ領域は 44px 以上（docs/conventions/ui.md）。
- 画像は `next/image`、フォントは `next/font`。
- 秘密情報（API キー、`.env*`）をコミットしない。
- 既存のテストを削除・skip して通さない。
- main に直接コミットしない。作業ごとにブランチを切り、main に `--no-ff` でマージする。push・PR 作成はユーザーに頼まれたときだけ（docs/WORKFLOW.md）。

## コマンド

```bash
pnpm dev         # 開発サーバー
pnpm check       # Biome（lint + format、自動修正あり）
pnpm typecheck   # 型チェック（next typegen + tsc）
pnpm test        # Vitest
pnpm build       # 本番ビルド
pnpm rag:ingest  # knowledge/ の社内資料を取り込み直す（資料を直したら実行）
pnpm rag:ontology # オントロジーのグラフを作り直す（資料か knowledge/ontology/ を直したら実行してコミット）
pnpm eval:rag    # 評価用の質問集で RAG を測る（eval/README.md。--langfuse を付けると結果を Langfuse にも送る）
pnpm stripe:setup -- --amount 980  # Stripe（テストモード）に有料プランの Price と Customer Portal を作り、.env.local に書く（Stripe CLI を使う）
pnpm stripe:listen # Stripe の Webhook をローカル（/api/stripe/webhook）に転送する。pnpm dev と一緒に動かす
docker buildx build -t fde-school-chatbot .                         # 本番用のイメージを作る（standalone 出力。ADR-0011。Cloud Run 用は --platform linux/amd64 を付ける。公開の手順は docs/RUNBOOK.md）
docker run --rm -p 8080:8080 --env-file .env.local fde-school-chatbot # イメージを手元で動かす（http://localhost:8080）
terraform -chdir=infra plan                                         # Google Cloud の土台の差分を見る（apply は plan を確かめてから。ADR-0015）
```

## 完了の定義

作業を終える前に `pnpm check`、`pnpm typecheck`、`pnpm test` を通す。画面を変えたら `pnpm dev` で実際に表示を確認する（モバイル幅も）。
commit の前に docs/conventions/review.md の観点で自分の差分を見直す。main にマージする前に、変更の種類に応じて `/code-review` を行う（docs/WORKFLOW.md の「コードレビュー」）。
仕様や構成を変えたら、該当する docs も同じ変更で更新する（agent-docs skill が使える）。
セッションで分かったルールを書き残すときは、CLAUDE.md ではなく AGENTS.md か docs/ に書く。

## 自動チェック（回避しない）

- commit 時に lefthook が Biome・型チェック・秘密情報の検出（secretlint）・関連テスト・表示速度の静的チェック（scripts/check-perf.mjs）・docs の整合チェック（scripts/check-docs.mjs）を実行する。push 時はテスト全件。失敗したら原因を直す（`--no-verify` は禁止）。
- コミットメッセージは Conventional Commits（`feat:` `fix:` `docs:` など）。commitlint が確認する。
