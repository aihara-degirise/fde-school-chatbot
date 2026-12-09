# ADR-0009: Stripe の有料プランと、1 日の質問回数の制限

- 日付：2026-12-08
- 状態：承認

## 背景

Lv.6 で、プランを 2 つ（無料・有料）に分け、1 日に質問できる回数を制限することになった（無料は 1 日 10 回、有料は 1 日 200 回）。有料プランの支払いには Stripe を使う。
これまでの外部サービスは Supabase と Gemini（社内のキー中継）だけだったので、Stripe は 3 つ目の外部サービスになる（PRD のスコープも Lv.6 として広げた）。
社員向けの社内ツールに個人の課金を入れるのは珍しいが、ユーザー（プロダクトの持ち主）と合意して決めた。

## 決定

- **支払いは Stripe Checkout（Stripe がホストする画面）**、契約の管理（解約・カードの変更）は **Stripe Customer Portal**。カードの情報はこのアプリを通らない。ライブラリは `stripe`（サーバーからだけ）。
- **有料プランは月額のサブスクリプション**。金額は Stripe のダッシュボードで作る Price（`STRIPE_PRICE_ID`）で決め、コードには書かない。
- **プランを切り替えるのは Webhook（`/api/stripe/webhook`）だけ**。署名（`STRIPE_WEBHOOK_SECRET`）を確かめ、イベントの中身は使わずに、そのたびに Stripe から顧客の契約を読み直して `subscriptions` に写す（イベントの順番は保証されないため）。決済後に戻ってくる URL（`/plan?checkout=success`）ではプランを変えない。
- **有料プランは契約の状態が `active` か `trialing` のとき**。支払いの遅れ（`past_due` など）・解約・行が無い人は無料プラン。
- **回数の区切りは日本時間の 0 時**（DB の `usage_today()`）。**受け付けた時点で 1 回と数える**（AI のエラーでも数える）。上限なら発言を保存せず、AI も呼ばずに `429 quota_exceeded`。
- **回数は Supabase（Postgres）の `daily_usage` で数え**、確認と加算は DB の関数 `consume_question` の 1 つの文で行う（同時に送られても上限を超えない）。
- Webhook は読み始めた時刻を `subscriptions.updated_at` と比べ、後から読んだ状態がすでに書かれていれば書かない（同時に届いた Webhook が古い状態で上書きしないため）。
- **Stripe に続いている契約（`canceled`・`incomplete_expired` 以外）があれば、新しく申し込ませずに Customer Portal に移す**。支払いの遅れ（`past_due` など）で無料プランに見えている人が二重に契約し、二重に請求されないため。プランの画面でも、その人には「契約の管理」とお支払いの確認の案内を出す。
- 保存済みの発言の送り直し（同じ発言の id）は数え直さない。
- Stripe の顧客はユーザーごとに 1 つ。最初に申し込むときに作り、`subscriptions` に結び付ける（二度押しは idempotency key と `user_id` の主キーで 1 つにそろえる）。結び付いていない顧客の Webhook は無視する。
- Webhook は Stripe（ログインしていない）から届くので、proxy.ts はこの URL だけセッションを見ずに通す。守りは署名の確認。

## 検討した選択肢

- 支払いの画面：案A Stripe Checkout（採用）／案B Stripe Elements で自前の画面に埋め込む（カードの入力がこのアプリのページに来る。画面の作り込みとテストが増える）
- プランの判定：案A Webhook で DB に写し、送信のたびに DB を読む（採用）／案B 送信のたびに Stripe の API を呼ぶ（遅くなり、Stripe が止まるとチャットも止まる）
- 回数の保存先：案A Supabase の表と関数（採用）／案B Redis（Upstash など）のレート制限（外部サービスがさらに増える。1 日の回数なら Postgres で足りる）
- 数える時点：案A 受け付けた時点（採用。悪用されにくく、実装が単純）／案B 返事が届いた時点（AI のエラーで回数が減らないが、返事を待つ間に同時に送られると上限を少し超えうる）
- 日の区切り：案A 日本時間の 0 時（採用。社員に説明しやすい）／案B 直近 24 時間（いつ戻るか分かりにくい）

## 理由・トレードオフ

- Checkout と Customer Portal を使えば、カードの情報・3D セキュア・領収書・解約の画面を自前で作らずに済み、PCI の範囲も小さい。
- Webhook だけでプランを変えるので、戻ってきた URL を偽っても有料にはならない。代わりに、支払った直後は Webhook が届くまで（通常は数秒）無料プランのままに見える。プランの画面で「反映まで少しかかる」と案内する。
- 回数の確認と加算を 1 つの文にしたので、同時に送っても上限を超えない。代わりに、回数を数えられない（DB が止まっている）ときは送信を断る（`storage`）。上限を守る方を優先した。
- 受け付けた時点で数えるので、AI のエラーや保存の失敗でも 1 回減る。気になるようなら、エラーのときに戻す関数を足す。
- 画面の「今日あと○回」は、ページを開いたときの値に送った回数を足したもの（別のタブで送った分は読み込み直すまで反映されない）。正しい数はサーバーが数える。

## 影響

- 外部サービスは Supabase・Gemini（社内のキー中継）・Stripe の 3 つ。Stripe は `src/lib/stripe.ts`（キーは `src/env.ts`）から作り、`src/features/billing/` と `src/app/api/stripe/webhook/route.ts` からだけ呼ぶ。キーに `NEXT_PUBLIC_` を付けない。
- Supabase の DB を呼ぶ所に `src/features/billing/billing-store.ts` が加わる（`subscriptions`・`daily_usage`）。
- 環境変数：`STRIPE_SECRET_KEY`・`STRIPE_WEBHOOK_SECRET`・`STRIPE_PRICE_ID`。無ければプランの画面は申し込みのボタンを出さず、Webhook は 500 を返す（回数の制限は Stripe が無くても動く）。
- 開発（テストモード）の設定は `pnpm stripe:setup -- --amount <円>` で行う（Stripe CLI。Price は lookup key `sample_shoji_pro_monthly` で見分け、何度実行しても増やさない。本番のキーでは動かない）。Webhook は `pnpm stripe:listen` でローカルに転送する。
- 本番では Stripe のダッシュボードで、Webhook の送り先（`https://<本番の URL>/api/stripe/webhook`）と受け取るイベント（`checkout.session.completed`・`customer.subscription.*`）、Customer Portal の設定を行う。ローカルでは Stripe CLI の `stripe listen --forward-to localhost:3000/api/stripe/webhook` を使う。
- 上限の回数を変えるときは `src/features/billing/constants.ts` の `DAILY_QUESTION_LIMITS` だけを直す。
