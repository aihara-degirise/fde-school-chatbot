# アーキテクチャ

## 構成

Next.js（App Router）。サーバー側の処理は AI を呼ぶ Route Handler（`/api/chat`）だけで、DB・認証は無い（[ADR-0001](decisions/0001-frontend-only-lv1.md)、[ADR-0002](decisions/0002-ai-sdk-openrouter.md)）。

```
src/
├── env.ts                # サーバー専用の環境変数（zod）。process.env はここでだけ読む
├── app/
│   ├── layout.tsx        # <html lang="ja">、metadata、viewport（モバイル設定）
│   ├── page.tsx          # Server Component。ヘッダー + <Chat />
│   ├── globals.css       # Tailwind v4 とデザイントークン（CSS 変数 → @theme）
│   └── api/chat/route.ts # OpenRouter を呼び、UI メッセージストリームで返す
└── features/
    └── chat/             # チャット機能。機能ごとにフォルダを分ける
        ├── constants.ts  # エラーの案内文・会話の上限・よくある質問
        ├── error-code.ts # エラー → 画面に出してよいコード（unauthorized など）
        ├── prompt.ts     # システムプロンプト（サーバー専用。route.ts からだけ import する）
        ├── types.ts
        ├── use-chat.ts   # @ai-sdk/react の useChat を包み、画面用の形にする
        └── components/   # chat.tsx（Client の境界）, chat-input.tsx, message-bubble.tsx, faq-buttons.tsx
```

## データの流れ

```
入力欄 / FAQ ボタン ──send(text)──▶ useChat（返事の途中は受け付けない）
                                    └─ POST /api/chat（会話の UIMessage[]）
route.ts ── 検証・user/assistant だけ・直近 20 件 ──▶ streamText（OpenRouter、instructions = SYSTEM_PROMPT）
         ◀── UI メッセージストリーム（SSE）。エラーはコードだけ（onError → toChatErrorCode）
useChat ── 届いた分から messages を更新 ──▶ <Chat> が吹き出しに足していき、一番下までスクロール
error.message（コード） ──▶ CHAT_ERROR_MESSAGES の日本語の案内（知らない文字列は通信エラー）
```

## 設計上の制約

- `"use client"` は `features/chat/components/chat.tsx` 以下（と `use-chat.ts`）だけ。ヘッダーを含む page.tsx は Server Component のまま。
- 画面側のコンポーネントは `use-chat.ts` の戻り値（`messages` / `isReplying` / `isWaiting` / `errorMessage` / `send`）だけに依存させる。ai-sdk の型を画面に持ち込まない。
- `src/env.ts` と `api/chat/route.ts` はサーバー専用。クライアントから import しない。
- エラーの中身はサーバーのログ（`console.error`）にだけ出す。レスポンスにはエラーコードだけを入れる。
- モバイル：高さは `h-dvh`、viewport は `interactiveWidget: "resizes-content"`（キーボードで入力欄が隠れない）と `viewportFit: "cover"` + `env(safe-area-inset-*)`。入力欄の文字は 16px 以上（iOS の自動ズーム防止）。

## 環境変数

`.env.local` に置く（`.env.example` を写す）。`NEXT_PUBLIC_` は付けない。

| 変数                 | 必須   | 意味                                                                       |
| -------------------- | ------ | -------------------------------------------------------------------------- |
| `OPENROUTER_API_KEY` | はい   | OpenRouter の API キー。無いと画面に「キーが正しくありません」の案内が出る |
| `OPENROUTER_MODEL`   | いいえ | 使うモデル。既定は無料モデルのルーター `openrouter/free`                   |
