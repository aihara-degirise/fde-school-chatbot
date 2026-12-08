# タスク一覧

> エージェントは「進行中」を優先し、次に「未着手」を上から順に着手する。着手・完了したら状態を更新する。
> 各タスクには完了条件を書く。大きいタスクは分割する。完了したものは月ごとに PROGRESS.md のログへ要約して消してよい。

## 進行中

- なし

## 未着手（優先度順）

- [ ] E2E テスト（Playwright）を入れる — 完了条件：送信→AI の返事（/api/chat をモック）、FAQ ボタン、エラーの案内、会話の一覧・続きの表示、モバイル幅の表示を E2E で確認できる

## ユーザーの対応待ち

- [ ] Stripe の設定（ADR-0009）：① Stripe のダッシュボードをテストモードにし、商品「有料プラン」に月額の Price を作る ② `.env.local` に `STRIPE_SECRET_KEY`（`sk_test_...`）と `STRIPE_PRICE_ID`（`price_...`）を入れる ③ Stripe CLI で `stripe listen --forward-to localhost:3000/api/stripe/webhook` を実行し、表示された `whsec_...` を `STRIPE_WEBHOOK_SECRET` に入れる（本番はダッシュボードの Webhook に `https://<本番の URL>/api/stripe/webhook` と `checkout.session.completed`・`customer.subscription.*` を登録） ④ Settings → Billing → Customer portal を有効にする ⑤ `pnpm supabase db push --remote` でマイグレーション（20261208000000_add_plans_and_usage.sql）を適用する。その後、無料プランで 11 回目が断られる → テストカード（4242 4242 4242 4242）で申し込み → 有料プランに変わる → 契約の管理から解約 → 無料プランに戻る、を確認する

- [ ] Google ログインの設定（ADR-0008）：① Google Cloud で OAuth クライアント（ウェブ アプリケーション）を作り、承認済みのリダイレクト URI に `https://<project>.supabase.co/auth/v1/callback` を入れる ② Supabase のダッシュボードの Authentication → Sign In / Providers で Google を有効にし、Client ID と Secret を入れる ③ Authentication → URL Configuration の Redirect URLs に `http://localhost:3000/auth/callback`（本番の URL も）を足す ④ `.env.local` に `SUPABASE_PUBLISHABLE_KEY` と `ALLOWED_EMAIL_DOMAINS` を入れる ⑤ `pnpm supabase db push --remote` でマイグレーション（20261207000000_add_user_to_conversations.sql）を適用する。その後、ログイン → 送信 → 一覧 → ログアウト、許可していないドメインのアカウントで断られることを確認する

- [ ] Supabase のプロジェクトを作り、`SUPABASE_URL` と `SUPABASE_SECRET_KEY` を `.env.local` に入れ、`pnpm supabase link` → `pnpm supabase db push --remote` でテーブルを作る（docs/DATA_MODEL.md の「運用」）。その後、送信 → リロード → 履歴の一覧を実際の DB で確認する

## 完了

- [x] Lv.6：プラン（無料 1 日 10 回・有料 1 日 200 回）と質問回数の制限、Stripe の有料プラン（Checkout・Customer Portal・Webhook）（2026-12-08）
- [x] Lv.5：Google ログイン（Supabase Auth）と、ユーザーごとの会話の履歴（許可するドメインだけ。既存の会話は残して非表示）（2026-12-07）
- [x] 開発環境の整備（pnpm・Biome・Vitest・lefthook・AGENTS.md / docs）（2026-12-03）
- [x] Lv.1 チャット画面（フロントのみ）（2026-12-03）
- [x] Lv.2：OpenRouter の AI につなぐ（ai-sdk、ストリーミング、エラーの案内）（2026-12-03）
- [x] Lv.3：会話の履歴を Supabase に保存する（複数の会話・一覧・全員共通）（2026-12-04）
- [x] RAG の準備：社内資料（就業規則・経費規程・社内FAQ）を knowledge/ に作成（2026-12-04）
- [x] RAG の準備：評価用の質問集（33問・10分類）と整合テストを eval/ に作成（2026-12-04）
- [x] Lv.4：素朴な RAG（Gemini Embedding 2 + pgvector）をチャットにつなぎ、ベースラインを測った（2026-12-04）
- [x] 回答のモデルを OpenRouter から Gemini（gemini-4-hydrogen）に替えた（2026-12-04）
- [x] オントロジーを設計し（ルール＋確認済み JSON、グラフで検索を広げる）、素朴な RAG と比べてチャットにつないだ：難しい問いの AI 採点の正解 18/26 → 26/26（上位 10 件の対照は 21/26）、全体 45/59 → 54/59（2026-12-04）
- [x] 評価を難しくした：規程を4本と旧版を1本足し、関係をたどる問い（Q034〜Q059）と AI 採点を加えて基準を測り直した（2026-12-04）
