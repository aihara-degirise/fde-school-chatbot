# ADR-0010: エラーの監視に Sentry を使う

- 日付：2026-12-09
- 状態：承認

## 背景

エラーはサーバーのログ（`console.error`）にだけ出していて、本番で誰に何が起きたかを後から追えなかった。AI の中継・Supabase・Stripe と外につながる所が増え、ブラウザの側で起きるエラーも見えていない。PRD では Supabase・Gemini・Stripe 以外の外部サービスへの通信をスコープ外にしていたので、足すには判断が要る。

## 決定

- `@sentry/nextjs` を入れ、**サーバー（Node・Edge）とブラウザ**のエラーを Sentry に送る。
- 送るのは**エラーと、トレースの一部（10%）**。セッションリプレイは使わない。
- ブラウザからは**自分のサーバー経由（tunnel）**で送る。ブラウザの `tunnel: true` と、サーバーの `serveTunnelIntegration()`（DSN から決まる同じオリジンのパスで受けて Sentry に転送する）。広告ブロッカーに落とされず、ブラウザから Sentry へ直接は通信しない。
- ブラウザで初期化するために DSN を `NEXT_PUBLIC_SENTRY_DSN` で渡す。**`NEXT_PUBLIC_` を付ける唯一の例外**。DSN はイベントを送る宛先で、読み書きの権限は無い（秘密ではない）。サーバーも同じ値を使う。読むのは `src/env.public.ts` だけ。
- DSN が無ければ何も送らない（ローカル・テストは既定で送らない）。
- 個人情報を送らない：`dataCollection`（Sentry v11 の設定。`sendDefaultPii` の代わり）で集めないようにし（ユーザー情報・Cookie・本文・クエリ・ヘッダーは User-Agent と Content-Type だけ・DB の値・スタックの変数）、`src/lib/sentry/scrub.ts` で送る前にも消す。
  - ユーザーは id だけ（メールアドレスは付けない）
  - リクエストの Cookie・本文・クエリ・ヘッダー（User-Agent 以外）
  - エラーの文中のメールアドレス、AI SDK の検証エラーが文中に入れる発言の値（`Value: …`）
  - console のパンくず（エラーは `reportError` で別に送るので要らない）
  - AI の呼び出しの入力と出力（`dataCollection.genAI` の `inputs` / `outputs` を false）
- 手で拾っているエラー（catch して日本語の案内に置き換えている所）は `src/lib/report-error.ts` の `reportError` で、ログに出すのと同時に送る。拾っていないサーバーのエラーは `instrumentation.ts` の `onRequestError` で、画面の描画のエラーは `app/global-error.tsx` で送る。
- ソースマップは本番ビルドのときだけ `SENTRY_AUTH_TOKEN`・`SENTRY_ORG`・`SENTRY_PROJECT` があれば Sentry に送る（Sentry のビルドプラグインが読む。アプリのコードでは読まない）。

## 検討した選択肢

- 案A：サーバーだけを監視する。`NEXT_PUBLIC_` の例外が要らず設定も小さいが、ブラウザのエラーが見えない。
- 案B：サーバーとブラウザを監視し、ブラウザから Sentry に直接送る。広告ブロッカーで落ち、ブラウザが外部に通信する。
- 案C（採用）：サーバーとブラウザを監視し、ブラウザからは自分のサーバー経由で送る。
- ログの送り先（Vercel のログ・Logflare など）にエラーを集める：エラーのまとまり・通知・スタックトレースのソースマップ対応が無い。

## 理由・トレードオフ

- ユーザーの判断で、ブラウザのエラーとトレースも拾う（案C）。その代わり、`NEXT_PUBLIC_` の例外を DSN 1 つに限り、読む場所を `src/env.public.ts` に絞る。
- tunnel はサーバーの通信が増えるが、量はエラーとトレースの 10% だけで小さい。
- リプレイは画面（質問の文面・回答）が写るので使わない。トレースもリクエストの中身は送らない。
- 社内の質問の文面・回答は送らない。エラーの調査に要るのは、どこで・何回・誰（id）に起きたかで足りる。

## 影響

- PRD のスコープ外の「外部サービス」に Sentry を加えた（Supabase・Gemini・Stripe・Sentry 以外はスコープ外）。
- `console.error` でエラーを残していた所は `reportError(<場所>, error)` を使う。新しく catch してエラーを握りつぶすときも同じ。
- 個人情報を消す処理（`scrub.ts`）を変えるときは、テスト（`scrub.test.ts`）も直す。
- Sentry に送られる内容を増やす（リプレイ・`dataCollection`・AI の入出力の記録）ときは、この ADR を見直す。
- ソースマップのビルドプラグインの telemetry は切っている（`telemetry: false`。ビルドの情報を Sentry に送らない）。
