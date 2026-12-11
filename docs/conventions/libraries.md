# 自作せずに使うライブラリ

下の用途のコードを書くときは、自作せずにこの表のライブラリを使う。境界ケース・アクセシビリティ・セキュリティで穴が生まれやすいところだから。

- 「状態」が **導入済み** のものはそのまま使う。**必要時** のものは、その機能を作るときに `pnpm add` で入れる。
- 表に無い用途で新しいライブラリが必要になったら、ユーザーに確認し、採用したらこの表に1行足して ADR を書く。
- 似た用途の別ライブラリは Biome の `noRestrictedImports` で禁止している（biome.json）。

| 用途                                       | パッケージ                                                                                                                                                                | 状態     |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| アイコン                                   | `lucide-react`                                                                                                                                                            | 導入済み |
| クラス名の結合                             | `clsx`                                                                                                                                                                    | 導入済み |
| React の自動メモ化                         | `babel-plugin-react-compiler`（next.config.ts の `reactCompiler`）                                                                                                        | 導入済み |
| 単体テスト                                 | `vitest`、`@testing-library/react`、`@testing-library/user-event`、`@testing-library/jest-dom`、`jsdom`                                                                   | 導入済み |
| Lint / Format                              | `@biomejs/biome`                                                                                                                                                          | 導入済み |
| Git hooks・コミット規約・秘密情報の検出    | `lefthook`、`@commitlint/cli`、`@commitlint/config-conventional`、`secretlint`                                                                                            | 導入済み |
| フォーム                                   | `react-hook-form`、`@hookform/resolvers`                                                                                                                                  | 必要時   |
| UI 部品                                    | shadcn/ui（`pnpm dlx shadcn@latest add <name>`）                                                                                                                          | 必要時   |
| アニメーション                             | `motion`（`motion/react`）                                                                                                                                                | 必要時   |
| トースト                                   | `sonner`                                                                                                                                                                  | 必要時   |
| クライアントの UI 状態（画面をまたぐもの） | `zustand`                                                                                                                                                                 | 必要時   |
| 日付                                       | `date-fns`                                                                                                                                                                | 必要時   |
| Markdown の表示（AI の回答など）           | `react-markdown`                                                                                                                                                          | 必要時   |
| ★HTML のサニタイズ                         | `isomorphic-dompurify`                                                                                                                                                    | 必要時   |
| AI の呼び出し・ストリーミング              | `ai`、`@ai-sdk/react`、`@ai-sdk/google-vertex`（Gemini を Vertex AI から。ADR-0002・ADR-0006・ADR-0013）。`@ai-sdk/google` は型（`GoogleLanguageModelOptions`）だけに使う | 導入済み |
| 入力・環境変数のバリデーション             | `zod`                                                                                                                                                                     | 導入済み |
| DB（会話の履歴）                           | `@supabase/supabase-js`（サーバーからだけ。ADR-0003）                                                                                                                     | 導入済み |
| 認証（Cookie のセッション）                | `@supabase/ssr`（Supabase Auth の Google ログイン。サーバーからだけ。ADR-0008）                                                                                           | 導入済み |
| DB のマイグレーション・型生成              | `supabase`（Supabase CLI。`pnpm supabase ...`）                                                                                                                           | 導入済み |
| AI エージェント・ツール・RAG・ワークフロー | `@mastra/core`（ai-sdk だけで足りない機能が必要になったら。ADR-0002）                                                                                                     | 必要時   |
| 決済（有料プランの申し込み・契約の管理）   | `stripe`（Stripe Checkout・Customer Portal・Webhook。サーバーからだけ。ADR-0009）                                                                                         | 導入済み |
| エラーの監視・トレース                     | `@sentry/nextjs`（サーバーとブラウザ。ブラウザからは tunnel 経由。ADR-0010）                                                                                              | 導入済み |
| E2E テスト                                 | `@playwright/test`                                                                                                                                                        | 必要時   |
| 埋め込み（RAG）                            | `@ai-sdk/google-vertex`（Gemini Embedding 2。ADR-0005・ADR-0013）                                                                                                         | 導入済み |
| TypeScript のスクリプトの実行              | `tsx`（`pnpm rag:ingest`・`pnpm eval:rag`。ADR-0005）                                                                                                                     | 導入済み |
