# データモデル（Supabase）

会話の履歴を Supabase（Postgres）に保存する。なぜ Supabase にしたか・アクセスの仕方は [ADR-0003](decisions/0003-supabase-conversation-history.md)。

- **正はマイグレーション**：`supabase/migrations/*.sql`。テーブルを変えるときは新しいマイグレーションを足し（`pnpm supabase migration new <名前>`）、この表と `src/lib/database.types.ts` を同じ変更で直す。
- 会話の保存と読み込みは `src/features/chat/chat-store.ts`、社内資料のチャンクは `src/features/knowledge/knowledge-store.ts`、プランと質問回数は `src/features/billing/billing-store.ts` にまとめる。ほかのファイルから Supabase を直接呼ばない。

## テーブル

```
conversations 1 ──── * messages
```

### conversations（会話）

| 列           | 型            | 制約・既定値                             | 意味                                                                              |
| ------------ | ------------- | ---------------------------------------- | --------------------------------------------------------------------------------- |
| `id`         | `uuid`        | PK                                       | URL `/c/[id]` の ID。`/` を開いたときにサーバーが採番する（DB の既定値は無い）    |
| `user_id`    | `uuid`        | FK → `auth.users.id`（cascade）、null 可 | 会話の持ち主（ログインした人）。null はログインを入れる前の会話で、誰にも見せない |
| `title`      | `text`        | not null、1〜100 文字                    | 一覧に出す名前。最初の質問の先頭 40 文字（`CONVERSATION_TITLE_MAX`）              |
| `created_at` | `timestamptz` | not null、`now()`                        | 作った時刻                                                                        |
| `updated_at` | `timestamptz` | not null、`now()`                        | 最後に発言が増えた時刻。`messages` のトリガーで進める。一覧の並び順に使う         |

インデックス：`(user_id, updated_at desc)`（自分の会話の一覧）。

### messages（発言）

| 列                | 型            | 制約・既定値                                     | 意味                                                                                         |
| ----------------- | ------------- | ------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| `conversation_id` | `uuid`        | PK の 1 つ目、FK → `conversations.id`（cascade） | どの会話の発言か。会話を消すと発言も消える                                                   |
| `id`              | `text`        | PK の 2 つ目                                     | ai-sdk の `UIMessage.id`。ユーザーの発言はクライアント、返事はサーバーが採番。会話の中で一意 |
| `role`            | `text`        | not null、`'user'` か `'assistant'`              | 誰の発言か。`system` は保存しない                                                            |
| `parts`           | `jsonb`       | not null                                         | `UIMessage.parts` をそのまま。いまは `text` パーツだけ                                       |
| `created_at`      | `timestamptz` | not null、`now()`                                | 保存した時刻。会話の中の並び順に使う（同じ時刻なら `id` 順）                                 |

主キーは `(conversation_id, id)`。インデックス：`(conversation_id, created_at)`（会話の読み込み）。

### 関数

| 関数                                                                         | 意味                                                                                                                                                                                                             |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `save_message(p_conversation_id, p_user_id, p_title, p_id, p_role, p_parts)` | 発言を 1 件保存する。会話が無ければ `p_user_id` の会話として `p_title` で作る。会話の持ち主が `p_user_id` でなければ例外（`42501`）で何も書かない。会話と発言を 1 トランザクションで書く。同じ発言は二重にしない |
| `touch_conversation()`（トリガー）                                           | `messages` に行が増えたら `conversations.updated_at` を進める                                                                                                                                                    |

### knowledge_chunks（社内資料のチャンク）

正は knowledge/ の Markdown。このテーブルは `pnpm rag:ingest` で丸ごと入れ替える写し（[ADR-0005](decisions/0005-naive-rag-gemini-pgvector.md)）。

| 列               | 型                        | 制約・既定値      | 意味                                                                          |
| ---------------- | ------------------------- | ----------------- | ----------------------------------------------------------------------------- |
| `id`             | `text`                    | PK                | `<文書ID>#<番号>`（例：`REG-FIN-001#5`）。評価用の質問集の `sources` と同じ形 |
| `doc_id`         | `text`                    | not null          | 文書ID（frontmatter の `id`）                                                 |
| `doc_title`      | `text`                    | not null          | 引用に使う短い文書名（例：経費規程）                                          |
| `anchor`         | `text`                    | not null          | 条番号・FAQ番号（`5`、`IT-01`）。それ以外の節は見出し                         |
| `heading`        | `text`                    | not null          | 見出し（例：第5条（締め日と申請期限））                                       |
| `content`        | `text`                    | not null          | 埋め込みに使った文（文書名・章・見出し + 本文）                               |
| `effective_date` | `date`                    |                   | 文書の施行日                                                                  |
| `embedding`      | `extensions.vector(1536)` | not null          | Gemini Embedding 2 のベクトル                                                 |
| `updated_at`     | `timestamptz`             | not null、`now()` | 取り込んだ時刻                                                                |

索引：ベクトルの索引は無い（約 60 件なので全件を比べる）。増えたら HNSW を足す。

| 関数                                                   | 何をするか                                                                  |
| ------------------------------------------------------ | --------------------------------------------------------------------------- |
| `match_knowledge_chunks(query_embedding, match_count)` | コサイン類似度の高い順に `match_count` 件（1〜20）返す。`similarity` も返す |
| `replace_knowledge_chunks(p_chunks)`                   | チャンクを丸ごと入れ替える（1 トランザクション）。入った件数を返す          |

### subscriptions（プランと Stripe の契約）

ユーザーと Stripe の顧客・契約の対応（[ADR-0009](decisions/0009-stripe-plans-daily-quota.md)）。行が無い人は無料プラン。契約の列は Stripe の Webhook でだけ書く。

| 列                       | 型            | 制約・既定値                        | 意味                                                                                                                                       |
| ------------------------ | ------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `user_id`                | `uuid`        | PK、FK → `auth.users.id`（cascade） | 持ち主                                                                                                                                     |
| `stripe_customer_id`     | `text`        | not null、unique                    | Stripe の顧客 ID（`cus_...`）。最初に申し込むときに作る                                                                                    |
| `stripe_subscription_id` | `text`        | unique、null 可                     | プランを決めている契約（`sub_...`）。有効な契約、無ければ一番新しい契約                                                                    |
| `status`                 | `text`        | null 可                             | Stripe の契約の状態。`active`・`trialing` なら有料プラン（`planFromStatus`）                                                               |
| `price_id`               | `text`        | null 可                             | 契約の Price（`price_...`）                                                                                                                |
| `current_period_end`     | `timestamptz` | null 可                             | 今の請求期間の終わり                                                                                                                       |
| `updated_at`             | `timestamptz` | not null、`now()`                   | Webhook で Stripe から契約を読み始めた時刻（まだなら 1970-01-01）。これより前に読んだ状態は書かない（同時に届いた Webhook の追い越し対策） |

### daily_usage（1 日の質問回数）

| 列               | 型        | 制約・既定値                                  | 意味                              |
| ---------------- | --------- | --------------------------------------------- | --------------------------------- |
| `user_id`        | `uuid`    | PK の 1 つ目、FK → `auth.users.id`（cascade） | 誰の回数か                        |
| `usage_date`     | `date`    | PK の 2 つ目                                  | 日本時間の日付（`usage_today()`） |
| `question_count` | `integer` | not null、既定 0、0 以上                      | その日に受け付けた質問の数        |

| 関数                                   | 意味                                                                                                                                        |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `usage_today()`                        | 今日（日本時間）の日付。回数の区切りを 1 か所で決める                                                                                       |
| `consume_question(p_user_id, p_limit)` | 1 回分を数える。上限に達していれば増やさずに `allowed = false`。確認と加算を 1 つの文（`insert ... on conflict do update ... where`）で行う |
| `get_question_usage(p_user_id)`        | 今日使った回数（無ければ 0）                                                                                                                |

古い日付の行は残る（1 人 1 日 1 行）。増えすぎたら古い行を消すジョブを足す。

## 設計の理由

- **UIMessage の形のまま保存する**：ai-sdk の推奨（画面用の形で保存し、AI に渡すときに `convertToModelMessages` で変える）。将来ツール呼び出しや Markdown のパーツが増えても列を変えずに済む。読み込んだ発言は AI に渡す前に 1 件ずつ検証し（`safeValidateUIMessages`）、形のおかしいものは飛ばす（1 件のせいで会話全体を使えなくしない）。
- **持ち主の確認は読むときと書くときの 2 回**：`loadMessages` は会話の `user_id` を先に読み、別の人（持ち主のいない会話を含む）なら `ConversationNotOwnedError`。`save_message` は DB の中でも持ち主を確かめる（読んだ後に同じ ID の会話が作られても書かせない）。
- **会話の行は最初の発言を保存するときに作る**（`save_message`）：`/` を開いただけの空の会話や、発言の保存に失敗した会話を一覧に残さない。
- **`id` は会話の中で一意**（主キーが `(conversation_id, id)`）：ユーザーの発言の id はクライアントが決めるので、別の会話の id とぶつかっても保存が飛ばされないようにする。同じ会話の同じ id は二重に保存しない（送り直し）。ボットの発言と同じ id の送信は route.ts で断る。
- **受け付けるのは文字だけのユーザーの発言で、`MAX_MESSAGE_LENGTH`（2000 文字）以内**：DB に残るので、ファイルや大きすぎる発言を保存しない。
- **AI に渡す分（直近 `MAX_HISTORY_MESSAGES` 件）だけを読む**：長い会話でも 1 回の送信で読む量を増やさない。画面（`/c/[id]`）は全件を読む。
- **返事は本文が届き終わってから保存する**（`toUIMessageStream` の `onEnd`）。エラーなどで本文が空の返事は保存しない。保存に失敗しても返事は画面に出ているので、ログにだけ残す。
- **ユーザーの発言は AI を呼ぶ前に保存する**：保存できなければ AI を呼ばずに `storage` エラーを返す。

## アクセス制御

- **本人の会話だけを読み書きできる**（ADR-0008）。ログインは Supabase Auth（Google）。サーバーが `getCurrentUser()` で本人を確かめ、`chat-store.ts` が `user_id` で絞り込む。
- ログインを入れる前の会話（`user_id` が null）は残してあるが、誰の一覧にも出ず、誰も開けない。消すときは `delete from conversations where user_id is null;`（発言も cascade で消える。元に戻せない）。
- RLS は有効にし、ポリシーは作らない。`anon` / `authenticated` からのテーブルの権限と関数（`save_message`・`match_knowledge_chunks`・`replace_knowledge_chunks`・`usage_today`・`consume_question`・`get_question_usage`）の実行権限は外している。読み書きできるのは secret key を持つサーバーだけ。
- RLS ポリシー（`user_id = auth.uid()`）は作っていない。DB に触るのは secret key を持つサーバーだけなので、サーバーでの絞り込みで守る。ブラウザから直接 DB を読むことになったら、ポリシーと `authenticated` の権限を足す（ADR-0008 の案C）。

## 運用（Supabase CLI）

CLI は devDependency（`supabase`）。`pnpm supabase <コマンド>` で使う。
**DB を触るコマンドは既定でローカル（Docker の `supabase start`）に向く**。本番（link したプロジェクト）に向けるときは `--remote` を付ける（付けないと `127.0.0.1:54322` に接続できずに失敗する）。

```bash
pnpm supabase login                         # 初回だけ。ブラウザでログイン
pnpm supabase link --project-ref <ref>      # 初回だけ。ref はダッシュボードの URL の英数字
pnpm supabase db push --remote              # まだ適用していないマイグレーションを本番（link したプロジェクト）に適用
pnpm supabase migration new <名前>          # 新しいマイグレーションを作る
pnpm supabase gen types --lang=typescript --remote > src/lib/database.types.ts   # 型を作り直す
```

**関数の引数を変えるマイグレーション（例：20261207000000 の `save_message`）は、コードと同時に出す**。古い関数を消すので、マイグレーションとデプロイの間は会話を保存できない（`storage` の案内になる）。

ローカルの Supabase（`pnpm supabase start`）は Docker が要る。いまはテストで Supabase をモックしているので必須ではない。
