# タスク一覧

> エージェントは「進行中」を優先し、次に「未着手」を上から順に着手する。着手・完了したら状態を更新する。
> 各タスクには完了条件を書く。大きいタスクは分割する。完了したものは月ごとに PROGRESS.md のログへ要約して消してよい。

## 進行中

- [ ] Langfuse を入れる（ADR-0016）
  - [ ] ② `pnpm eval:rag --langfuse` で評価の結果を Langfuse のデータセットの実行として送る — 完了条件：naive と ontology の実行を Langfuse の画面で問いごとに見比べられる。付けないときの動きと `eval/results/` の出力は変わらない

## 未着手（優先度順）

- [ ] E2E テスト（Playwright）を入れる — 完了条件：送信→AI の返事（/api/chat をモック）、FAQ ボタン、エラーの案内、会話の一覧・続きの表示、モバイル幅の表示を E2E で確認できる

## ユーザーの対応待ち

- [ ] 運用手順書（docs/RUNBOOK.md）の未決定を埋める：本番の置き場所（決めたら ADR）、担当・代理・通知先、費用の前提（社員数・有料プランの人数・月額）。その後 Sentry のアラートのルールと Uptime Monitor（`/login`、5 分おき）を作る

- [ ] Langfuse の設定（ADR-0016）：① https://jp.cloud.langfuse.com （日本リージョン）でアカウントとプロジェクトを作る ② Settings → API Keys のキーを `.env.local` の `LANGFUSE_PUBLIC_KEY`・`LANGFUSE_SECRET_KEY` に入れる ③ `pnpm dev` でログインして質問を 1 つ送り、Langfuse の Tracing に `chat` のトレース（埋め込み → 回答、ユーザーと会話の id 付き、メールアドレスなし）が届くことを確かめる ④ 本番は docs/RUNBOOK.md の「Langfuse を本番で有効にする」の順に進める

- [ ] Sentry の設定（ADR-0010）：① Sentry で Next.js のプロジェクトを作る ② Project Settings → Client Keys の DSN を `.env.local`（と本番の環境変数）の `NEXT_PUBLIC_SENTRY_DSN` に入れる ③ ソースマップを送るなら、本番のビルドの環境に `SENTRY_AUTH_TOKEN`（Organization Token）・`SENTRY_ORG`・`SENTRY_PROJECT` を置く（コミットしない） ④ `pnpm dev` で、ブラウザのエラーとサーバーのエラーが Sentry に届き、メールアドレス・質問の文面が入っていないことを確かめる

- [ ] Stripe の設定（ADR-0009）：① `stripe login`（ブラウザで承認。または .env.local に `STRIPE_SECRET_KEY`＝テストモードの `sk_test_...` を入れる） ② `pnpm stripe:setup -- --amount <月額の円>` を実行する（テストモードに Price と Customer Portal を作り、`STRIPE_PRICE_ID`・`STRIPE_WEBHOOK_SECRET` を .env.local に書く） ③ `STRIPE_SECRET_KEY` がまだなら、ダッシュボード（テストモード）の Developers → API keys の Secret key を入れる ④ `pnpm supabase db push --remote` でマイグレーション（20261208000000_add_plans_and_usage.sql）を適用する ⑤ `pnpm dev` と `pnpm stripe:listen` を動かし、無料プランで 11 回目が断られる → テストカード（4242 4242 4242 4242）で申し込み → 有料プランに変わる → 契約の管理から解約 → 無料プランに戻る、を確認する。本番は ADR-0009 の「影響」のとおりダッシュボードで Webhook を登録する

- [ ] Google ログインの設定（ADR-0008）：① Google Cloud で OAuth クライアント（ウェブ アプリケーション）を作り、承認済みのリダイレクト URI に `https://<project>.supabase.co/auth/v1/callback` を入れる ② Supabase のダッシュボードの Authentication → Sign In / Providers で Google を有効にし、Client ID と Secret を入れる ③ Authentication → URL Configuration の Redirect URLs に `http://localhost:3000/auth/callback`（本番の URL も）を足す ④ `.env.local` に `SUPABASE_PUBLISHABLE_KEY` と `ALLOWED_EMAIL_DOMAINS` を入れる ⑤ `pnpm supabase db push --remote` でマイグレーション（20261207000000_add_user_to_conversations.sql）を適用する。その後、ログイン → 送信 → 一覧 → ログアウト、許可していないドメインのアカウントで断られることを確認する

- [ ] Supabase のプロジェクトを作り、`SUPABASE_URL` と `SUPABASE_SECRET_KEY` を `.env.local` に入れ、`pnpm supabase link` → `pnpm supabase db push --remote` でテーブルを作る（docs/DATA_MODEL.md の「運用」）。その後、送信 → リロード → 履歴の一覧を実際の DB で確認する

## 完了

- [x] Langfuse ①：チャットの検索と回答を Langfuse に記録する（Sentry とは出口を分ける。キーが無ければ送らない。ADR-0016）（2026-12-11）
- [x] Google Cloud の土台を Terraform（`infra/`）で持つ。既存のものは import で取り込み、plan の差分 0 から始めた（ADR-0015）（2026-12-11）
- [x] Google Cloud への移行 ④：main への push で GitHub Actions がチェック → イメージの push → Cloud Run へのデプロイを行う（Workload Identity Federation、JSON のキーなし。ADR-0014）（2026-12-11）
- [x] Google Cloud への移行 ③：回答と埋め込みを Vertex AI（global）に移し、`GEMINI_API_KEY` を不要にした（ADR-0013）（2026-12-11）
- [x] Google Cloud への移行 ②：Cloud Run（東京）に公開し、キーは Secret Manager から渡す。Stripe（サンドボックス）の Webhook も Cloud Run に向けた（ADR-0012）（2026-12-09）
- [x] Google Cloud への移行 ①：本番用の Docker イメージ（standalone 出力。ADR-0011）（2026-12-09）
- [x] 運用手順書（docs/RUNBOOK.md）を作った（2026-12-09）
- [x] Sentry でサーバーとブラウザのエラー（とトレースの 10%）を監視する。ブラウザからは tunnel 経由、個人情報は送らない（2026-12-09）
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
