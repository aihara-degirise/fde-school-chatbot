# 作業ログ・引き継ぎ

> セッションをまたいでも文脈が切れないよう、**作業の終わりに毎回更新する**。
> 「現在の状況」は常に最新に書き換える。ログは新しいものを上に足し、200行を超えたら古いログを要約して短くする。

## 現在の状況（常に最新に保つ）

- 今やっていること：なし（RAG の準備として社内資料と評価用の質問集を作った）
- 次にやること：RAG の計画（取り込み・検索方式・埋め込みの提供元・オントロジーの置き場所・Mastra の要否）をユーザーと決め、まず素朴な RAG を作って質問集で測る。並行して、ユーザーが Supabase のプロジェクトを作ってキーを入れ、マイグレーションを適用する（docs/TASKS.md の「ユーザーの対応待ち」）。その後は「未着手」の先頭（E2E）
- 詰まっていること：実際の Supabase にはまだつないでいない。画面の確認は PostgREST をまねた使い捨てのサーバーで行った

## 既知の問題・注意点

- Vitest の fake timers 中に user-event がハングしないよう、vitest.setup.ts で `jest.advanceTimersByTime` の口を用意している。消さない。
- `pnpm typecheck` は `next typegen` で `LayoutProps` などの型を生成してから `tsc` を実行する。
- 既定モデル `openrouter/free` は無料モデルを自動で選ぶ。混むと 429（上限の案内）が出やすく、回答の質もモデルによって変わる。固定したいときは `OPENROUTER_MODEL` を設定する。
- `.gitignore` は `.env*` を除外し、`.env.example` だけ例外にしている。
- 履歴は全員共通で、ログインが無い。URL を知っている人や一覧を開いた人は誰でも全部の会話を読める（ADR-0003。ユーザーごとの分離は将来対応）。
- Supabase CLI の DB を触るコマンド（`db push`・`gen types` など）は既定でローカルの Docker に向く。本番には `--remote` を付ける。
- `next dev` は Server Component の `console.error` をブラウザのコンソールにも転送する（開発時だけ）。本番では画面・コンソールに出ない。
- public/ に create-next-app の未使用 SVG が残っている（Biome の対象外にしている）。不要なら削除してよい。

---

## ログ

### 2026-12-04（RAG の評価用の質問集）

- やったこと：eval/rag/questions.json に評価用の質問を 33 問（10 分類：単純・条件・例外・文書またぎ・定義・古い前提・資料に無い・対象外の人・あいまい・関係ない）作った。各問に想定回答・採点用の語句・根拠の条・案内先を持たせた。eval/rag/questions.test.ts で形式と根拠の実在を確かめる（AI は呼ばない）。
- 決めたこと：評価用データはアプリと社内資料から分けて eval/ に置く（RAG の取り込み対象に入れない）。採点は RAG の実装と一緒に作る（eval/README.md）。

### 2026-12-04（RAG の準備）

- やったこと：RAG で参照する架空の社内資料を作った。knowledge/policies/就業規則.md（勤務時間・在宅勤務・休暇）、knowledge/policies/経費規程.md（締め日・上限額・領収書）、knowledge/faq/社内FAQ.md（パスワード・社内Wi-Fi・会議室）。書き方の決まりとオントロジーの叩き台は knowledge/README.md。
- 決めたこと：資料は docs/ ではなく knowledge/ に Markdown + frontmatter で置き、見出しの条番号・FAQ番号をチャンクと引用の単位にする（[ADR-0004](decisions/0004-knowledge-source-format.md)）。
- 注意：システムプロンプトはまだ「社内規程の実際の内容を知らない」前提のまま。RAG を入れるときに直す。

### 2026-12-04（Lv.3）

- やったこと：会話の履歴を Supabase に保存するようにした。`conversations` / `messages` テーブル（supabase/migrations、docs/DATA_MODEL.md）、サーバー専用のクライアント（src/lib/supabase.ts）と保存・読み込み（src/features/chat/chat-store.ts）。/ は会話 ID を採番して /c/[id] へ移り、/c/[id] は保存した会話を続きから表示し、/conversations は一覧を出す。クライアントは新しい発言 1 件だけを送り、サーバーが過去の発言を DB から読む。保存の失敗は `storage` の案内を出す。
- 決めたこと：Supabase にはサーバーから secret key でだけアクセスし、RLS は有効・ポリシーなし。ログインが無いので全員共通。Mastra は入れない（[ADR-0003](decisions/0003-supabase-conversation-history.md)）。
- レビュー（`/code-review medium`）の指摘を直した：題名の切り詰めで絵文字を壊さない、発言の主キーを `(conversation_id, id)` に、文字だけ・2000 文字以内の発言だけを受け付ける、保存済みの発言は 1 件ずつ検証、AI に渡す直近分だけを読む、会話と発言を `save_message` で 1 トランザクションに、一覧の先読みを止める、nav の名前の重複、store のテスト。
- 確認：単体テスト（route は MockLanguageModelV4 と store のモック、store は Supabase クライアントのモック）。画面は PostgREST をまねた使い捨てのサーバーと実際の OpenRouter で、送信 → リロードで復元 → 続きの質問で前の会話を踏まえる → 一覧 → 新しい会話（毎回別の ID）をモバイル幅で確認した。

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
