# ADR-0003: 会話の履歴を Supabase に保存し、サーバーからだけ secret key でアクセスする

- 日付：2026-12-04
- 状態：一部置き換え（ログインなし・全員共通の部分は ADR-0008 で置き換え。Supabase にサーバーから secret key でアクセスする形はそのまま）

## 背景

いまは会話がブラウザのメモリ（`useChat`）にしか無く、リロードで消える。ユーザーの指定は次のとおり。

- 会話の履歴を Supabase に保存し、リロードしても続きから話せるようにする
- 複数の会話を分けて保存し、一覧から開けるようにする
- いまはログインを作らず、全員が共通の履歴にアクセスできればよい（ユーザーごとの分離は今後）
- テーブルは Supabase CLI のマイグレーションで管理する

ADR-0001 で「DB は入れない」、ADR-0002 で「会話の永続化が必要になったら Mastra を検討する」としていたので、その判断を更新する。

## 決定

- 保存先：Supabase（Postgres）。テーブルは `conversations` と `messages`（docs/DATA_MODEL.md）。マイグレーションは `supabase/migrations/`、CLI は devDependency の `supabase`。
- アクセス：`@supabase/supabase-js` を **サーバー（Route Handler・Server Component）からだけ** 使い、secret key（`SUPABASE_SECRET_KEY`）で読み書きする（`src/lib/supabase.ts`）。ブラウザには Supabase のキーも URL も渡さない。
- RLS：有効にしてポリシーは作らない。`anon` / `authenticated` の権限も外す（ブラウザから直接読めない）。
- 保存の流れ：クライアントは会話 ID と新しい発言 1 件だけを送り、サーバーが過去の発言を DB から読む（`prepareSendMessagesRequest`）。ユーザーの発言は AI を呼ぶ前に、返事は `toUIMessageStream` の `onEnd` で保存する。返事の ID は `generateMessageId` でサーバーが採番する。会話の作成と発言の保存は DB の関数 `save_message` で 1 トランザクションにする。受け付けるのは文字だけ・2000 文字以内のユーザーの発言。
- 画面：`/` は会話 ID（UUID）を採番して `/c/[id]` に移る。`/c/[id]` は保存した会話を読んで続きを表示する。`/conversations` は会話の一覧（新しい順に 50 件）。
- エラー：保存・読み込みの失敗は `storage` コードにし、日本語の案内を出す。中身はサーバーのログにだけ出す。
- Mastra は入れない（ai-sdk の永続化の仕組みで足りる）。

## 検討した選択肢

- 案A：supabase-js をサーバーからだけ secret key で使う（採用）
- 案B：ブラウザから publishable key で直接読み書きし、RLS で守る
- 案C：Mastra の Memory（Postgres ストレージ）で会話を保存する
- 案D：Prisma / Drizzle などの ORM で Postgres に直接つなぐ

## 理由・トレードオフ

- 案A：ログインが無いいま、RLS で「誰の行か」を判定できない。ブラウザから直接触らせると、キーを使って何でも読み書きできてしまう。サーバーを通せば、受け付ける形（ユーザーの発言だけ、UUID の会話 ID）をサーバーで検証できる。ユーザーごとに分けるときも、サーバーで `user_id` を絞り込み、RLS ポリシーを足せば済む。
- 案B：上のとおり、ログインが無いと守れない。ログインを入れたあとでブラウザから読む必要が出たら再検討する。
- 案C：いまの要件は「発言を保存して読み戻す」だけで、ai-sdk の `useChat` + `onEnd` で実現できる。長期記憶（会話をまたいで事実を覚える）が必要になったら検討する。
- 案D：テーブルが 2 つでクエリも単純なので、ORM と接続文字列の管理を増やすほどではない。Supabase の型生成（`supabase gen types`）で型も付けられる。

既知のリスク：ログインが無いので、URL を知っている人や一覧を開いた人は誰でも全部の会話を読める。一覧の画面に「履歴は社員全員が見られる。個人情報やパスワードを入力しない」と注意書きを出す。

## 影響

- 外部サービスは OpenRouter と Supabase の 2 つになる。どちらもサーバーからだけ呼ぶ。
- `SUPABASE_URL` と `SUPABASE_SECRET_KEY` を `.env.local` に置く。`NEXT_PUBLIC_` を付けない。`src/lib/supabase.ts` と `src/features/chat/chat-store.ts` はサーバー専用で、クライアントから import しない。
- Supabase を呼ぶのは `chat-store.ts` だけにする。テストはこのモジュールをモックし、Supabase に接続しない。
- テーブルを変えるときは、マイグレーション・docs/DATA_MODEL.md・`src/lib/database.types.ts` を同じ変更で直す。
- ユーザーごとに分けるときは新しい ADR を書く（認証の方式、`user_id` 列、RLS ポリシー、既存の会話の扱い）。
