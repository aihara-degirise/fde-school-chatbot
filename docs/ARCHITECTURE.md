# アーキテクチャ

## 構成

Next.js（App Router）。サーバー側の処理は、AI を呼ぶ Route Handler（`/api/chat`）と、会話を読む Server Component。会話の履歴は Supabase に保存し、認証は無い（[ADR-0002](decisions/0002-ai-sdk-openrouter.md)、[ADR-0003](decisions/0003-supabase-conversation-history.md)）。テーブルは [DATA_MODEL.md](DATA_MODEL.md)。

```
knowledge/                    # RAG で参照する社内資料（Markdown + frontmatter。書き方は knowledge/README.md、ADR-0004）
├── policies/                 # 規程（就業規則・経費規程）
└── faq/                      # 社内FAQ
eval/                         # 評価用データ（アプリからは読まない。eval/README.md）
└── rag/questions.json        # RAG の評価用の質問集（正しい答えと根拠の条）
supabase/
├── config.jsonc              # Supabase CLI の設定（supabase init が作成）
└── migrations/               # テーブルの定義（正）。pnpm supabase db push --remote で適用
src/
├── env.ts                    # サーバー専用の環境変数（zod）。process.env はここでだけ読む
├── lib/
│   ├── supabase.ts           # サーバー専用の Supabase クライアント（secret key）
│   └── database.types.ts     # テーブルの型（supabase gen types と同じ形）
├── app/
│   ├── layout.tsx            # <html lang="ja">、metadata、viewport（モバイル設定）
│   ├── page.tsx              # /：会話 ID を採番して /c/[id] へ移る
│   ├── c/[id]/page.tsx       # 会話：DB から発言を読み、<Chat> に渡す
│   ├── conversations/page.tsx # 会話の一覧（新しい順）
│   ├── globals.css           # Tailwind v4 とデザイントークン（CSS 変数 → @theme）
│   └── api/chat/route.ts     # 発言を保存し、OpenRouter を呼び、UI メッセージストリームで返す
└── features/
    └── chat/                 # チャット機能。機能ごとにフォルダを分ける
        ├── chat-store.ts     # 会話の保存・読み込み（Supabase を呼ぶのはここだけ。サーバー専用）
        ├── constants.ts      # エラーの案内文・会話の上限・よくある質問
        ├── error-code.ts     # エラー → 画面に出してよいコード（unauthorized・storage など）
        ├── prompt.ts         # システムプロンプト（サーバー専用。route.ts からだけ import する）
        ├── types.ts
        ├── use-chat.ts       # @ai-sdk/react の useChat を包み、画面用の形にする
        └── components/       # app-shell.tsx（ヘッダー）, chat.tsx（Client の境界）, chat-input.tsx,
                              # message-bubble.tsx, faq-buttons.tsx, conversation-list.tsx, storage-error-notice.tsx
```

## データの流れ

```
/ ──connection() → crypto.randomUUID()──▶ redirect /c/[id]
/c/[id]（Server）── loadMessages(id) ──▶ <Chat conversationId initialMessages>（空なら最初の画面）

入力欄 / FAQ ボタン ──send(text)──▶ useChat（返事の途中は受け付けない）
                                    └─ POST /api/chat { id, message }（新しい発言 1 件だけ）
route.ts ── 検証（UUID・ユーザーの発言だけ）
         ── 文字だけ・2000 文字以内のユーザーの発言か（MAX_MESSAGE_LENGTH）
         ── loadMessages(id, 直近 20 件) を 1 件ずつ検証（形のおかしいものは飛ばす）+ 新しい発言
         ── saveMessage(ユーザーの発言)（rpc save_message。会話が無ければ作る）。失敗したら storage を返して AI は呼ばない
         ── streamText（OpenRouter、instructions = SYSTEM_PROMPT、直近 20 件）
         ◀── UI メッセージストリーム（SSE）。返事の ID はサーバーが採番。エラーはコードだけ（toChatErrorCode）
         ── onEnd：本文があれば saveMessage(返事)。失敗はログだけ
useChat ── 届いた分から messages を更新 ──▶ <Chat> が吹き出しに足していき、一番下までスクロール
error.message（コード） ──▶ CHAT_ERROR_MESSAGES の日本語の案内（知らない文字列は通信エラー）

/conversations（Server）── listConversations() ──▶ <ConversationList>（/c/[id] へのリンク）
```

## 設計上の制約

- `"use client"` は `features/chat/components/chat.tsx` 以下（と `use-chat.ts`）だけ。ヘッダー（app-shell.tsx）・一覧・ページは Server Component のまま。
- 画面側のコンポーネントは `use-chat.ts` の戻り値（`messages` / `isReplying` / `isWaiting` / `errorMessage` / `send`）だけに依存させる。ai-sdk の型（`UIMessage`）は、ページから `<Chat>` に保存済みの発言を渡すところだけで使う。
- `src/env.ts`・`src/lib/supabase.ts`・`features/chat/chat-store.ts`・`api/chat/route.ts` はサーバー専用。クライアントから import しない。Supabase を呼ぶのは `chat-store.ts` だけ。
- `cacheComponents` が有効なので、DB を読む部分・`params` を使う部分は `<Suspense>` の中に置く（外側のヘッダーは静的に配信される）。
- エラーの中身はサーバーのログ（`console.error`）にだけ出す。レスポンス・画面にはエラーコード・日本語の案内だけを出す。
- 「新しい会話」のリンクは `prefetch={false}`（開くたびに新しい ID を採番するため、先読みの結果を使い回さない）。一覧の会話へのリンクも `prefetch={false}`（全件の先読みで DB を読みに行かない。開くときに最新を読む）。
- モバイル：高さは `h-dvh`、viewport は `interactiveWidget: "resizes-content"`（キーボードで入力欄が隠れない）と `viewportFit: "cover"` + `env(safe-area-inset-*)`。入力欄の文字は 16px 以上（iOS の自動ズーム防止）。

## 環境変数

`.env.local` に置く（`.env.example` を写す）。`NEXT_PUBLIC_` は付けない。

| 変数                  | 必須   | 意味                                                                       |
| --------------------- | ------ | -------------------------------------------------------------------------- |
| `OPENROUTER_API_KEY`  | はい   | OpenRouter の API キー。無いと画面に「キーが正しくありません」の案内が出る |
| `OPENROUTER_MODEL`    | いいえ | 使うモデル。既定は無料モデルのルーター `openrouter/free`                   |
| `SUPABASE_URL`        | はい   | Supabase のプロジェクトの URL。無いと履歴の保存・読み込みで案内が出る      |
| `SUPABASE_SECRET_KEY` | はい   | Supabase の secret key（`sb_secret_...`）。サーバー専用                    |
