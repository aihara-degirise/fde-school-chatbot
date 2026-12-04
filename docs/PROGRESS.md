# 作業ログ・引き継ぎ

> セッションをまたいでも文脈が切れないよう、**作業の終わりに毎回更新する**。
> 「現在の状況」は常に最新に書き換える。ログは新しいものを上に足し、200行を超えたら古いログを要約して短くする。

## 現在の状況（常に最新に保つ）

- 今やっていること：なし（Lv.4 素朴な RAG を作り、質問集でベースラインを測った）
- 次にやること：オントロジーを設計し、素朴な RAG が落とした問い（定義を別の文書にたどる Q007・規程の対象外の人 Q030）が解けるかを `pnpm eval:rag --label ontology` で比べる。その後は「未着手」の E2E
- 詰まっていること：なし

## 既知の問題・注意点

- Vitest の fake timers 中に user-event がハングしないよう、vitest.setup.ts で `jest.advanceTimersByTime` の口を用意している。消さない。
- `pnpm typecheck` は `next typegen` で `LayoutProps` などの型を生成してから `tsc` を実行する。
- 回答のモデルは Gemini の `gemini-4-hydrogen`（thinkingLevel low。`GEMINI_CHAT_MODEL` で差し替え）。回答と埋め込みが同じ社内のキー中継に依存するので、中継が止まるとチャットは答えられない（`unauthorized`・通信エラーの案内になる）。
- `.gitignore` は `.env*` を除外し、`.env.example` だけ例外にしている。
- 履歴は全員共通で、ログインが無い。URL を知っている人や一覧を開いた人は誰でも全部の会話を読める（ADR-0003。ユーザーごとの分離は将来対応）。
- Supabase CLI の DB を触るコマンド（`db push`・`gen types` など）は既定でローカルの Docker に向く。本番には `--remote` を付ける。
- knowledge/ を直したら `pnpm rag:ingest` を実行する（DB の写しは自動では更新されない）。
- RAG の基準は eval/results/2026-12-04-naive-gemini.md（gemini-4-hydrogen）。比べるときは同じモデルで測る（OpenRouter の無料モデルで測った 2026-12-04-naive.md は参考）。
- `next dev` は Server Component の `console.error` をブラウザのコンソールにも転送する（開発時だけ）。本番では画面・コンソールに出ない。
- public/ に create-next-app の未使用 SVG が残っている（Biome の対象外にしている）。不要なら削除してよい。

---

## ログ

### 2026-12-04（回答を Gemini に）

- やったこと：回答のモデルを OpenRouter から Gemini（`gemini-4-hydrogen`、thinkingLevel low、埋め込みと同じ社内のキー中継）に替え、`@openrouter/ai-sdk-provider` と `OPENROUTER_*` を外した。プロバイダは src/lib/gemini.ts、回答のモデルと設定は src/features/chat/model.ts（チャットと評価で共用）。
- 決めたこと：[ADR-0006](decisions/0006-gemini-chat-model.md)。ADR-0002 の OpenRouter の部分を置き換えた。
- 結果（eval/results/2026-12-04-naive-gemini.md）：検索は前と同じ 29/31。回答の語句一致は 28/32（Nemotron では 25/32）。目で見ると誤りは検索で落ちた Q007・Q030 だけで、Q013・Q024・Q026 は言い換えによる ×（正しい）。
- 確認：画面（モバイル幅）で「経費の締め日」→ 第5条・第6条の根拠付きで回答。

### 2026-12-04（Lv.4 素朴な RAG）

- やったこと：knowledge/ を見出しごとに 63 チャンクに分け、Gemini Embedding 2（社内のキー中継経由、1536 次元）で埋め込んで Supabase pgvector（knowledge_chunks）に入れた（`pnpm rag:ingest`）。/api/chat は最新の発言で上位 5 件を検索し、引用名付きでプロンプトに入れる。検索の失敗・5 秒超えは資料なしで答える。評価スクリプト `pnpm eval:rag` を作った。マイグレーションは本番に適用済み。
- 決めたこと：[ADR-0005](decisions/0005-naive-rag-gemini-pgvector.md)。tsx と `@ai-sdk/google` を追加。
- 結果（eval/results/2026-12-04-naive.md）：検索は根拠をすべて取れたのが 29/31。落ちたのは定義を別の文書にたどる Q007 と、対象外の人の Q030 で、どちらも意味の近さだけでは届かない（オントロジーで試す対象）。回答の語句一致は 25/32。目で見ると Q008・Q026 は言い換えによる ×（正しい）で、実際の誤りは Q001（申請期限を書かない）・Q016（公衆Wi-Fi に触れない）・Q018（レシートの例外を書かない）・Q007・Q030。
- レビュー（`/code-review medium`）の指摘 6 件を直した：検索の時間切れ、評価の検索のやり直し、同じ日の結果の上書き、引用の判定に文書名を含める、CRLF、docs のずれ。
- 確認：画面（モバイル幅）で「3月の経費の締め切り」→ 第6条の特例と根拠付きで回答、「健康診断」→ 資料に無いことと問い合わせ先を案内。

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
