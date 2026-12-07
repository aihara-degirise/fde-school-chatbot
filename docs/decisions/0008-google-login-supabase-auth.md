# ADR-0008: Google ログインを Supabase Auth で入れ、会話をユーザーごとに分ける

- 日付：2026-12-07
- 状態：承認（ADR-0003 の「ログインなし・全員共通」を置き換える）

## 背景

ADR-0003 ではログインが無く、URL を知っている人や一覧を開いた人は誰でも全部の会話を読めた。ユーザーの指定は次のとおり。

- Google でログインできるようにする。Supabase Auth を使う
- 会話の履歴はユーザーごとに分ける（自分の会話だけを一覧・閲覧・送信できる）
- ログインできるのは指定したドメインの Google アカウントだけ
- ログインを入れる前の会話は残すが、誰にも見せない
- Cookie でセッションを扱う `@supabase/ssr` を追加してよい

## 決定

- **認証**：Supabase Auth の Google プロバイダ（OAuth、PKCE）。`@supabase/ssr` でセッションを Cookie に置く。
- **ログインの開始はサーバーで行う**：`/login` のボタンは Server Action（`signInWithGoogle`）で、`signInWithOAuth` が返す Google の URL に移る。ブラウザ用のクライアント（`createBrowserClient`）は使わない。Supabase の publishable key も `SUPABASE_PUBLISHABLE_KEY`（`NEXT_PUBLIC_` なし）としてサーバーにだけ置く。
- **戻り先**：`/auth/callback`（Route Handler）がコードをセッションに交換する。戻り先は `/` に固定する（`?next=` は受けない）。
- **ドメインの制限**：`ALLOWED_EMAIL_DOMAINS`（カンマ区切り）とメールのドメインが完全に一致する人だけを通す。空なら誰も通さない。判定は 3 か所：callback（違えばすぐにログアウト）、proxy（入口の振り分け）、`getCurrentUser`（データを読み書きする所）。Google の画面には `hd`（ドメインが 1 つのとき）と `prompt=select_account` を渡すが、これはヒントで、判定には使わない。
- **セッションの確認**：`getClaims()`（JWT の署名を確かめる）。Cookie の中身をそのまま信じない（`getSession()` は使わない）。
- **proxy.ts**：毎回のリクエストでセッションを確かめ、期限が近ければ Cookie を更新する（Server Component は Cookie を書けないため）。ログインしていなければ、画面は `/login` へ、API は 401（本文 `unauthenticated`）。
- **データの分離**：`conversations.user_id`（`auth.users` への外部キー、null 可）を足す。DB の読み書きは今までどおりサーバーから secret key で行い、`chat-store.ts` が `user_id` で絞り込む。`save_message` は持ち主が違う会話への書き込みを DB で断る（読んで確かめた後に作られた場合も書かせない）。別の人の会話を開くと 404。
- **既存の会話**：`user_id` が null のまま残す。誰の一覧にも出ず、誰も開けない。

## 検討した選択肢

- 案A：ログインの開始をサーバーで行い、DB はサーバーから secret key ＋ `user_id` の絞り込み（採用）
- 案B：ブラウザで `createBrowserClient` を使い、`NEXT_PUBLIC_SUPABASE_URL`・`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` を出す（Supabase の例の形）
- 案C：DB の読み書きもログインした人のクライアント（publishable key ＋ JWT）で行い、RLS ポリシー（`user_id = auth.uid()`）で守る
- 案D：Auth.js（NextAuth）などの別の認証ライブラリ

## 理由・トレードオフ

- 案A：「キーは `src/env.ts` でだけ読み、`NEXT_PUBLIC_` を付けない」「Supabase はサーバーからだけ呼ぶ」という今の決まりをそのまま守れる。publishable key は公開してよいキーだが、ブラウザから Supabase を直接触る理由が今は無い。DB へのアクセスの形（ADR-0003）も変えずに済み、変更が `chat-store.ts` の引数と `save_message` だけで済む。
- 案B：ブラウザで Google のポップアップやセッションの監視が要るときに再検討する。今はリダイレクトで足りる。
- 案C：多層防御としては強いが、`save_message` などの関数の権限・ポリシー・テストを作り直すことになる。今はサーバーだけが DB に触れ、`anon`・`authenticated` の権限は外してあるので、サーバーでの絞り込みで足りる。ブラウザから直接 DB を読む必要が出たら、ポリシーを足して移る。
- 案D：外部サービスを増やさず、DB と同じ Supabase の `auth.users` に持ち主を結び付けられるので、Supabase Auth にした（ユーザーの指定）。

既知のリスク：

- 許可していないドメインの人も Google でのログイン自体はでき、Supabase の `auth.users` に行が作られる（callback ですぐにログアウトさせ、何も読み書きできない）。気になる場合は Supabase の Auth Hook（before user created）でドメインを断る。
- ドメインの判定はメールの文字列で行う。Google Workspace の `hd` クレームは見ていない。

## 影響

- 外部サービスは増えない（Supabase と Gemini）。Supabase Auth を呼ぶのは `src/features/auth/` だけ（DB は今までどおり `chat-store.ts` と `knowledge-store.ts` だけ）。
- 環境変数 `SUPABASE_PUBLISHABLE_KEY`・`ALLOWED_EMAIL_DOMAINS` を足す。`NEXT_PUBLIC_` を付けない。
- Supabase のダッシュボードで Google プロバイダを有効にし、Redirect URLs に `<サイトの URL>/auth/callback` を登録する。Google Cloud の OAuth クライアントの承認済みリダイレクト URI は `https://<project>.supabase.co/auth/v1/callback`。
- `chat-store.ts` の関数は userId を受け取る。呼ぶ側は必ず `getCurrentUser()` の結果を渡す。
- セッションを読む部分（`getCurrentUser`）は `cookies()` を使うので `<Suspense>` の中に置く。`getCurrentUser` の `catch` では `unstable_rethrow` で Next.js 自身のエラーを投げ直す（握りつぶすと事前描画が壊れる）。
