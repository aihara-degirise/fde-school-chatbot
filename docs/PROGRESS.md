# 作業ログ・引き継ぎ

> セッションをまたいでも文脈が切れないよう、**作業の終わりに毎回更新する**。
> 「現在の状況」は常に最新に書き換える。ログは新しいものを上に足し、200行を超えたら古いログを要約して短くする。

## 現在の状況（常に最新に保つ）

- 今やっていること：なし（Lv.2 で OpenRouter の AI につないだ）
- 次にやること：ユーザーがキーを `.env.local` に入れ、実際の返事を確認する。その後は docs/TASKS.md の「未着手」の先頭（E2E）
- 詰まっていること：実キーが無いため、成功時のストリーミングは単体テスト（fetch のモック）でだけ確認済み

## 既知の問題・注意点

- Vitest の fake timers 中に user-event がハングしないよう、vitest.setup.ts で `jest.advanceTimersByTime` の口を用意している。消さない。
- `pnpm typecheck` は `next typegen` で `LayoutProps` などの型を生成してから `tsc` を実行する。
- 既定モデル `openrouter/free` は無料モデルを自動で選ぶ。混むと 429（上限の案内）が出やすく、回答の質もモデルによって変わる。固定したいときは `OPENROUTER_MODEL` を設定する。
- `.gitignore` は `.env*` を除外し、`.env.example` だけ例外にしている。
- public/ に create-next-app の未使用 SVG が残っている（Biome の対象外にしている）。不要なら削除してよい。

---

## ログ

### 2026-12-03（運用）

- 決めたこと：main にマージする直前に、変更の種類に応じて `/code-review` を行う（docs/WORKFLOW.md の「コードレビュー」）。
- 残課題：Lv.2（AI 接続）はレビューせずに main に入り push 済み。後から `/code-review` をかけて、指摘は修正用ブランチで直す。

### 2026-12-03（Lv.2）

- やったこと：ai-sdk（`ai`・`@ai-sdk/react`）と `@openrouter/ai-sdk-provider` で /api/chat を作り、返事をストリーミングで表示するようにした。返事の途中は送信できない。401・429・通信エラーは日本語の案内を出し、エラーの中身は出さない。システムプロンプトは src/features/chat/prompt.ts（当初は lib フォルダに置いたが、チャット専用なので機能フォルダへ移した）、環境変数は src/env.ts。
- 決めたこと：Mastra は入れず ai-sdk だけで作る。RAG・ツール・ワークフロー・記憶が必要になったら検討する（[ADR-0002](decisions/0002-ai-sdk-openrouter.md)）。
- 確認：ダミーのキーで OpenRouter の実際の 401 が日本語の案内になり、レスポンスにエラーの中身が出ないことを画面で確認した（モバイル幅）。

### 2026-12-03

- やったこと：create-next-app の雛形を pnpm に移し、ESLint を Biome に置き換え、`src/` 構成にした。Vitest + Testing Library、lefthook（Biome・型・secretlint・関連テスト・check-perf・check-docs・commitlint）を導入。Lv.1 のチャット画面（src/features/chat/）とテストを作成。
- 決めたこと：Lv.1 はフロントだけで、DB・認証・Sentry などのバックエンド系は入れない（[ADR-0001](decisions/0001-frontend-only-lv1.md)）。
- 残課題：E2E（Playwright）は未導入。
