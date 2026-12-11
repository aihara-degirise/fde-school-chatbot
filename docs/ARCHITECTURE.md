# アーキテクチャ

## 構成

Next.js（App Router）。サーバー側の処理は、AI を呼ぶ Route Handler（`/api/chat`）と、会話を読む Server Component。会話の履歴は Supabase に保存し（[ADR-0002](decisions/0002-ai-sdk-openrouter.md)、[ADR-0003](decisions/0003-supabase-conversation-history.md)）、Supabase Auth の Google ログインで本人の会話だけを読み書きさせる（[ADR-0008](decisions/0008-google-login-supabase-auth.md)）。AI は Gemini を Vertex AI から呼ぶ（[ADR-0006](decisions/0006-gemini-chat-model.md)、[ADR-0013](decisions/0013-vertex-ai.md)）。質問は 1 日の回数（無料 10 回・有料 200 回）で制限し、有料プランは Stripe で支払う（[ADR-0009](decisions/0009-stripe-plans-daily-quota.md)）。質問ごとに社内資料（knowledge/）を pgvector で検索し（[ADR-0005](decisions/0005-naive-rag-gemini-pgvector.md)）、オントロジーで条と事実を足してプロンプトに入れる（[ADR-0007](decisions/0007-ontology-graph-expansion.md)）。サーバーとブラウザのエラーは Sentry に送る（ブラウザからは自分のサーバー経由。[ADR-0010](decisions/0010-sentry-error-monitoring.md)）。チャットの検索と回答の中身は Langfuse に記録する（[ADR-0016](decisions/0016-langfuse-llm-observability.md)）。テーブルは [DATA_MODEL.md](DATA_MODEL.md)。

```
knowledge/                    # RAG で参照する社内資料（Markdown + frontmatter。書き方は knowledge/README.md、ADR-0004）
├── policies/                 # 規程（就業規則・経費規程・組織規程・職務権限規程・給与規程・情報セキュリティ規程）
├── faq/                      # 社内FAQ
├── archive/                  # 廃止した旧版（OLD-）
└── ontology/                 # 手で書き起こしたオントロジー（組織・決裁権限・表記ゆれの JSON。ADR-0007）
eval/                         # 評価用データ（アプリからは読まない。eval/README.md）
├── rag/questions.json        # RAG の評価用の質問集（正しい答えと根拠の条）
└── results/                  # pnpm eval:rag の結果（日付-ラベル.md / .json）
scripts/
├── rag-ingest.mts            # pnpm rag:ingest：knowledge/ を分けて埋め込み、knowledge_chunks を入れ替える
├── rag-ontology.mts          # pnpm rag:ontology：knowledge/ と knowledge/ontology/ から graph.generated.json を作る
├── rag-eval.mts              # pnpm eval:rag：質問集で検索と回答を測る
└── stripe-setup.mts          # pnpm stripe:setup：Stripe CLI でテストモードに Price・Customer Portal を作り、.env.local に書く
Dockerfile                    # 本番用のイメージ（standalone 出力を node:26-slim で動かす。キーは入れず実行時に渡す。ADR-0011）
.dockerignore                 # イメージに入れないもの（.env*・.git・docs/ など）
supabase/
├── config.jsonc              # Supabase CLI の設定（supabase init が作成）
└── migrations/               # テーブルの定義（正）。pnpm supabase db push --remote で適用
src/
├── env.ts                    # サーバー専用の環境変数（zod）。process.env はここと env.public.ts でだけ読む
├── env.public.ts             # ブラウザにも出してよい値（NEXT_PUBLIC_SENTRY_DSN だけ。ADR-0010）
├── instrumentation.ts        # サーバー（Node・Edge）の Sentry の開始と、catch されなかったエラーの送信（onRequestError）。Node では Langfuse の記録も始める
├── instrumentation-client.ts # ブラウザの Sentry の開始（tunnel 経由で送る）
├── proxy.ts                  # 全リクエストの前でセッションを確かめ・更新し、未ログインを /login（API は 401）に振り分ける
├── lib/
│   ├── supabase.ts           # サーバー専用の Supabase クライアント（DB は secret key、ログインは publishable key ＋ Cookie）
│   ├── gemini.ts             # サーバー専用の Gemini のプロバイダ（Vertex AI）。回答と埋め込みで共用
│   ├── stripe.ts             # サーバー専用の Stripe のクライアント（getStripe・isStripeConfigured）
│   ├── database.types.ts     # テーブルの型（supabase gen types と同じ形）
│   ├── report-error.ts       # reportError：catch したエラーをログに残し Sentry にも送る（中断は送らない）
│   ├── langfuse/             # Langfuse への AI の呼び出しの記録（ADR-0016。サーバー専用）
│   │   ├── server.ts         # startLangfuse（Sentry とは別の TracerProvider・ai-sdk の telemetry の登録）と flushLangfuse
│   │   ├── trace-chat.ts     # withChatTrace：質問 1 回（検索 → 回答）を 1 本のトレースにまとめ、ユーザーと会話の id を付ける
│   │   ├── experiment.ts     # runLangfuseExperiment：評価の 1 回を、データセットの実行として送る（pnpm eval:rag --langfuse からだけ）
│   │   └── mask.ts           # 送る前に、span の文字の属性からメールアドレスを消す
│   └── sentry/               # Sentry の設定（ADR-0010）
│       ├── options.ts        # サーバー・Edge・ブラウザ共通の設定（DSN・トレースの割合・dataCollection）
│       ├── scrub.ts          # 送る前に個人情報を消す（ユーザーは id だけ、Cookie・本文・クエリ・メールアドレス・発言の値）
│       ├── server.ts         # Node.js の Sentry（serveTunnelIntegration でブラウザからのイベントを受けて転送）
│       └── edge.ts           # Edge Runtime の Sentry
├── app/
│   ├── layout.tsx            # <html lang="ja">、metadata、viewport（モバイル設定）
│   ├── page.tsx              # /：会話 ID を採番して /c/[id] へ移る
│   ├── c/[id]/page.tsx       # 会話：DB から発言を読み、<Chat> に渡す
│   ├── conversations/page.tsx # 自分の会話の一覧（新しい順）
│   ├── plan/page.tsx         # プラン：今のプランと今日の回数、申し込み（Checkout）・契約の管理（Portal）。?checkout= / ?error= の案内
│   ├── login/page.tsx        # ログイン画面（?error= の案内。ログイン済みなら proxy が / に移す）
│   ├── auth/callback/route.ts # Google から戻る所：コードをセッションに替え、ドメインを確かめる
│   ├── globals.css           # Tailwind v4 とデザイントークン（CSS 変数 → @theme）
│   ├── global-error.tsx      # どこでも拾えなかったエラーの画面（Client。ブラウザのエラーを Sentry に送る）
│   ├── api/chat/route.ts     # 回数を数え、発言を保存し、社内資料を検索し、Gemini を呼び、UI メッセージストリームで返す
│   └── api/stripe/webhook/route.ts # Stripe の Webhook：署名を確かめ、顧客の契約を読み直して subscriptions に写す
└── features/
    └── auth/                 # Google ログイン（Supabase Auth）。Supabase Auth を呼ぶのはここだけ。components 以外はサーバー専用
        ├── actions.ts        # Server Action：signInWithGoogle（Google の URL に移る）・signOut
        ├── callback.ts       # completeSignIn：コードの交換とドメインの確認（違えばすぐにログアウト）
        ├── session.ts        # getCurrentUser（getClaims で JWT を確かめ、ドメインも見る）・Cookie のクライアント
        ├── proxy-session.ts  # proxy.ts 用：セッションの確認と Cookie の更新
        ├── email.ts          # isAllowedEmail（許可するドメインか）
        ├── constants.ts      # ログイン画面の URL・エラーコードと案内文
        └── components/       # login-panel.tsx（Server）、pending-submit-button.tsx（Client：送信中は押せない）
    └── billing/              # プランと質問回数（ADR-0009）。components と constants.ts・plan.ts 以外はサーバー専用
        ├── constants.ts      # プラン・1 日の上限（DAILY_QUESTION_LIMITS）・画面の URL・案内文（Client からも読む）
        ├── plan.ts           # planFromStatus（Stripe の状態 → プラン）・残りの回数（純粋関数）
        ├── billing-store.ts  # subscriptions・daily_usage の読み書き（consumeQuestion・getQuestionUsage など。Supabase を呼ぶ）
        ├── actions.ts        # Server Action：startCheckout（Checkout へ）・openBillingPortal（Portal へ）
        ├── webhook.ts        # Webhook のイベント → 顧客の契約を Stripe から読み直して写す
        ├── stripe-setup.ts   # pnpm stripe:setup 用の純粋関数（テストモードのキーか・.env の書き換え）。アプリからは使わない
        └── components/       # plan-panel.tsx（Server）、quota-status.tsx（入力欄の下の「今日あと○回」）
    └── chat/                 # チャット機能。機能ごとにフォルダを分ける
        ├── chat-store.ts     # 会話の保存・読み込み（userId で絞る。Supabase を呼ぶのはここだけ。サーバー専用）
        ├── constants.ts      # エラーの案内文・会話の上限・よくある質問
        ├── error-code.ts     # エラー → 画面に出してよいコード（unauthenticated・unauthorized・storage など）
        ├── model.ts          # 回答のモデルと設定（getChatModel。route.ts と評価スクリプトで共用）
        ├── prompt.ts         # システムプロンプト（サーバー専用。route.ts と scripts/rag-eval.mts から import する）
        ├── types.ts
        ├── use-chat.ts       # @ai-sdk/react の useChat を包み、画面用の形にする
        └── components/       # app-shell.tsx（ヘッダー。ログアウトのボタンも）, chat.tsx（Client の境界）, chat-input.tsx,
                              # message-bubble.tsx, faq-buttons.tsx, conversation-list.tsx, storage-error-notice.tsx
    └── knowledge/            # 社内資料の検索（素朴な RAG）。すべてサーバー専用
        ├── chunk.ts          # Markdown → チャンク（見出し 1 つ）。引用名 toCitation
        ├── files.ts          # knowledge/ の資料の一覧
        ├── embedding.ts      # Gemini Embedding 2（Vertex AI）で埋め込む
        ├── knowledge-store.ts # knowledge_chunks の入れ替え・検索（Supabase を呼ぶのはここと chat-store.ts だけ）
        ├── retrieve.ts       # retrieveKnowledge：質問を埋め込み、近い順に 5 件（旧版 OLD- は除く）。
        │                     # retrieveWithOntology：それをオントロジーで広げる（条と事実を足す）
        └── format.ts         # 検索結果（と事実）をプロンプトに入れる形にする（引用名付き）
    └── ontology/             # 社内資料のオントロジー（ADR-0007）。すべてサーバー専用。ネットワークを使わない
        ├── schema.ts         # クラスと関係の形（zod）
        ├── extract.ts        # 資料から参照・定義・版・適用範囲を取り出し、JSON と合わせてグラフにする
        ├── sources.ts        # グラフの材料（資料と knowledge/ontology/*.json）を読む（スクリプトとテスト用）
        ├── graph.generated.json # pnpm rag:ontology の出力（コミットする。手で直さない）
        ├── graph.ts          # 生成済みのグラフを読み込む（ontology）
        ├── ontology.ts       # グラフの索引と、組織の決まり（所属長・兼務・承認者の段階・格上げ）
        └── expand.ts         # エンティティリンクと 1 ホップの展開（足す条と事実）
```

## データの流れ

```
proxy.ts ── updateSession（getClaims。期限が近ければ Cookie を更新）+ isAllowedEmail
         ── 未ログイン：画面は /login へ、/api/* は 401 unauthenticated。/login・/auth/callback は通す
/login ──「Google でログイン」── signInWithGoogle（Server Action）── signInWithOAuth（PKCE、hd・select_account）──▶ Google
Google ──▶ /auth/callback?code ── completeSignIn（exchangeCodeForSession → ドメインの確認。違えば signOut）──▶ / か /login?error=

/ ──connection() → crypto.randomUUID()──▶ redirect /c/[id]
/c/[id]（Server）── getCurrentUser() ── loadMessages(id, user.id)（別の人の会話は 404） ──▶ <Chat conversationId initialMessages>（空なら最初の画面）

入力欄 / FAQ ボタン ──send(text)──▶ useChat（返事の途中は受け付けない）
                                    └─ POST /api/chat { id, message }（新しい発言 1 件だけ）
route.ts ── getCurrentUser()（無ければ 401 unauthenticated）
         ── 検証（UUID・ユーザーの発言だけ）
         ── 文字だけ・2000 文字以内のユーザーの発言か（MAX_MESSAGE_LENGTH）
         ── loadMessages(id, user.id, 直近 20 件。別の人の会話なら 404) を 1 件ずつ検証（形のおかしいものは飛ばす）+ 新しい発言
         ── consumeQuestion(user.id)（プランの上限で rpc consume_question。上限なら 429 quota_exceeded で保存も AI もしない。失敗は storage）
         ── saveMessage(id, user.id, ユーザーの発言)（rpc save_message。会話が無ければ持ち主付きで作る。持ち主が違えば DB が断る）。失敗したら storage を返して AI は呼ばない
         ── retrieveWithOntology(最新の発言) → formatKnowledgeContext（Gemini で埋め込み → rpc match_knowledge_chunks の上位 5 件 →
            expandWithOntology で旧版を今の版に差し替え、条を最大 5 件と事実を最大 15 行足す → 足した条を getChunksByIds で読む）。
            失敗・5 秒を超えたらログだけ残し、資料なしで答えさせる
         ── streamText（getChatModel：Gemini gemini-4-hydrogen・thinkingLevel low、instructions = buildSystemPrompt(資料)、直近 20 件）
         ◀── UI メッセージストリーム（SSE）。返事の ID はサーバーが採番。エラーはコードだけ（toChatErrorCode）
         ── onEnd：本文があれば saveMessage(返事)。失敗はログだけ
useChat ── 届いた分から messages を更新 ──▶ <Chat> が吹き出しに足していき、一番下までスクロール
error.message（コード） ──▶ CHAT_ERROR_MESSAGES の日本語の案内（知らない文字列は通信エラー）

/conversations（Server）── getCurrentUser() ── listConversations(user.id) ──▶ <ConversationList>（/c/[id] へのリンク）

/plan（Server）── getCurrentUser() ── getQuestionUsage(user.id) ──▶ <PlanPanel>
  「有料プランに申し込む」── startCheckout（Server Action。顧客を作って結び付け、Checkout Session）──▶ Stripe Checkout ──▶ /plan?checkout=success
  「契約の管理」── openBillingPortal ──▶ Stripe Customer Portal ──▶ /plan
Stripe ── POST /api/stripe/webhook（proxy.ts は通す）── 署名の確認 ── syncCustomerSubscription（subscriptions.list で読み直し → subscriptions に写す）
```

## 設計上の制約

- `"use client"` は `features/chat/components/chat.tsx` 以下（と `use-chat.ts`）と `features/auth/components/pending-submit-button.tsx`、`app/global-error.tsx` だけ。ヘッダー（app-shell.tsx）・一覧・ページ・ログイン画面は Server Component のまま。
- 画面側のコンポーネントは `use-chat.ts` の戻り値（`messages` / `isReplying` / `isWaiting` / `errorMessage` / `send`）だけに依存させる。ai-sdk の型（`UIMessage`）は、ページから `<Chat>` に保存済みの発言を渡すところだけで使う。
- `src/env.ts`・`src/lib/supabase.ts`・`src/lib/stripe.ts`・`features/billing/`（components・constants.ts・plan.ts 以外）・`features/chat/chat-store.ts`・`features/chat/prompt.ts`・`features/knowledge/*`・`features/ontology/*`・`src/lib/langfuse/*`・`api/chat/route.ts` はサーバー専用。クライアントから import しない。Supabase の DB を呼ぶのは `chat-store.ts`・`knowledge-store.ts`・`billing-store.ts` だけ。Stripe を呼ぶのは `features/billing/` と `api/stripe/webhook/route.ts` だけ。Supabase Auth を呼ぶのは `features/auth/`（components 以外はサーバー専用）だけ。
- ログインの確認は 2 段：proxy.ts は入口の振り分け（Cookie の更新も）。守りはページ・API の `getCurrentUser()` と、`chat-store.ts` の `user_id` での絞り込み。会話を読み書きする関数は必ず userId を受け取る。
- ヘッダー（app-shell.tsx）はセッションを読まない（静的に配信する）。セッションを読む `getCurrentUser()` は `cookies()` を使うので `<Suspense>` の中で呼ぶ。`catch` では `unstable_rethrow` で Next.js 自身のエラーを投げ直す。
- proxy.ts は `/api/stripe/webhook` をセッションを見ずに通す（Stripe から届く）。守りは route.ts の署名の確認。
- プランを切り替えるのは Webhook だけ。Checkout から戻った URL（`?checkout=success`）は案内を出すだけ。
- proxy.ts は Server Action（`next-action` ヘッダー）を振り分けずに通す。Server Action を足すときは、中で `getCurrentUser()` を確かめる（ログインとログアウトは不要）。
- ログイン後の戻り先は `/` に固定する（`?next=` を受けない。外のサイトに飛ばされないように）。
- knowledge/ を直しても、`pnpm rag:ingest` を実行するまで検索には反映されない（DB の写しを丸ごと入れ替える）。オントロジーは `pnpm rag:ontology` で作り直す（古いままだと graph.test.ts が落ちる）。
- `cacheComponents` が有効なので、DB を読む部分・`params` を使う部分は `<Suspense>` の中に置く（外側のヘッダーは静的に配信される）。
- エラーの中身はサーバーのログと Sentry にだけ出す。catch したエラーは `reportError(<場所>, error)` で残す（`console.error` を直接書かない）。レスポンス・画面にはエラーコード・日本語の案内だけを出す。
- Sentry には個人情報を送らない（ADR-0010）：`dataCollection` で集めず、`scrub.ts` で送る前にも消す。ユーザーは `getCurrentUser()` が id だけを付ける。リプレイは使わない。
- Langfuse（ADR-0016）には `/api/chat` の検索と回答を送る：`withChatTrace` の中で呼んだ ai-sdk の呼び出し（`embed`・`streamText`）が 1 本のトレースになる。付けるのはユーザーと会話の id だけで、メールアドレスは `mask.ts` が消す。Sentry とは TracerProvider を分け、グローバルには登録しない（Sentry のサンプリングと送る中身を変えない）。応答を閉じる前に送り切る（`trace.finish`。上限 2 秒。失敗してもチャットは止めず、その後の 1 分間は待たない）。キーが無ければ何も送らない。
- ブラウザの Sentry は同じオリジンの tunnel（DSN から決まるパス）に送り、`serveTunnelIntegration` がアプリ（proxy.ts）より前で受けて Sentry に転送する。
- 「新しい会話」のリンクは `prefetch={false}`（開くたびに新しい ID を採番するため、先読みの結果を使い回さない）。一覧の会話へのリンクも `prefetch={false}`（全件の先読みで DB を読みに行かない。開くときに最新を読む）。
- モバイル：高さは `h-dvh`、viewport は `interactiveWidget: "resizes-content"`（キーボードで入力欄が隠れない）と `viewportFit: "cover"` + `env(safe-area-inset-*)`。入力欄の文字は 16px 以上（iOS の自動ズーム防止）。

## 環境変数

`.env.local` に置く（`.env.example` を写す）。`NEXT_PUBLIC_` は付けない（例外は Sentry の DSN だけ。ADR-0010）。

| 変数                       | 必須   | 意味                                                                                                                                                                       |
| -------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SUPABASE_URL`             | はい   | Supabase のプロジェクトの URL。無いと履歴の保存・読み込みで案内が出る                                                                                                      |
| `SUPABASE_SECRET_KEY`      | はい   | Supabase の secret key（`sb_secret_...`）。サーバー専用                                                                                                                    |
| `SUPABASE_PUBLISHABLE_KEY` | はい   | Supabase の publishable key（`sb_publishable_...`）。ログイン（Supabase Auth）に使う。サーバーからだけ使い、`NEXT_PUBLIC_` を付けない。無いと誰もログインできない          |
| `ALLOWED_EMAIL_DOMAINS`    | はい   | ログインを許可するメールのドメイン（カンマ区切り。例：`example.co.jp,example.com`）。空なら誰もログインできない                                                            |
| `GOOGLE_VERTEX_PROJECT`    | はい   | Vertex AI を使う Google Cloud のプロジェクト ID。回答と埋め込みに使う。無いと画面に「認証の設定が正しくありません」の案内が出る。認証は ADC（ADR-0013）                    |
| `GOOGLE_VERTEX_LOCATION`   | いいえ | Vertex AI のロケーション。既定は `global`（使うモデルが東京に無いため。ADR-0013）                                                                                          |
| `GEMINI_CHAT_MODEL`        | いいえ | 回答に使う Gemini のモデル。既定は `gemini-4-hydrogen`                                                                                                                     |
| `STRIPE_SECRET_KEY`        | いいえ | Stripe の secret key（開発中は `sk_test_...`）。サーバー専用。無ければプランの画面に申し込みのボタンを出さない（回数の制限は動く）                                         |
| `STRIPE_PRICE_ID`          | いいえ | 有料プラン（月額）の Price ID（`price_...`）。`STRIPE_SECRET_KEY` とそろって初めて申し込める                                                                               |
| `STRIPE_WEBHOOK_SECRET`    | いいえ | Webhook の署名の秘密（`whsec_...`）。無ければ Webhook は 500 を返し、プランが切り替わらない                                                                                |
| `NEXT_PUBLIC_SENTRY_DSN`   | いいえ | Sentry の DSN。ブラウザにも埋め込まれる（秘密ではない。`src/env.public.ts` で読む）。無ければ Sentry に何も送らない                                                        |
| `LANGFUSE_PUBLIC_KEY`      | いいえ | Langfuse の公開キー（Settings → API Keys の Public Key。プロジェクトの id の形）。`LANGFUSE_SECRET_KEY` とそろって初めて送る。無ければ Langfuse に何も送らない（ADR-0016） |
| `LANGFUSE_SECRET_KEY`      | いいえ | Langfuse の秘密キー（`sk-lf-...`）。サーバー専用                                                                                                                           |
| `LANGFUSE_BASE_URL`        | いいえ | Langfuse の送り先。既定は日本リージョン（`https://jp.cloud.langfuse.com`）                                                                                                 |
| `NODE_ENV`                 | いいえ | Next.js が入れる値（`development`・`production`）。Langfuse で本番と手元の記録を分けるのに使う。自分では設定しない                                                         |

本番ビルドでソースマップを Sentry に送るときだけ、ビルドの環境に次を置く（Sentry のビルドプラグインが読む。アプリのコードでは読まない。無ければ送らない）：

- `SENTRY_AUTH_TOKEN`：Sentry の Organization Token。秘密。`.env*` にもコミットしない
- `SENTRY_ORG`・`SENTRY_PROJECT`：Sentry の組織とプロジェクトの slug
