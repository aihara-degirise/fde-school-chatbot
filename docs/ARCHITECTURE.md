# アーキテクチャ

## 構成

Next.js（App Router）だけのフロントエンド。サーバー側の処理・DB・外部 API は無い（[ADR-0001](decisions/0001-frontend-only-lv1.md)）。

```
src/
├── app/
│   ├── layout.tsx        # <html lang="ja">、metadata、viewport（モバイル設定）
│   ├── page.tsx          # Server Component。ヘッダー + <Chat />
│   └── globals.css       # Tailwind v4 とデザイントークン（CSS 変数 → @theme）
└── features/
    └── chat/             # チャット機能。機能ごとにフォルダを分ける
        ├── constants.ts  # 見本の返事・待ち時間・よくある質問
        ├── types.ts
        ├── use-chat.ts   # 会話の状態と送信処理（クライアントのメモリだけ）
        └── components/   # chat.tsx（Client の境界）, chat-input.tsx, message-bubble.tsx, faq-buttons.tsx
```

## データの流れ

```
入力欄 / FAQ ボタン ──send(text)──▶ useChat
                                    ├─ 自分の発言を messages に追加
                                    └─ 500ms 後に見本の返事を追加（setTimeout）
messages ──▶ <Chat> が吹き出しとして表示し、一番下までスクロール
```

## 設計上の制約

- `"use client"` は `features/chat/components/chat.tsx` 以下（と `use-chat.ts`）だけ。ヘッダーを含む page.tsx は Server Component のまま。
- Lv.2 で AI につなぐときは `useChat` の `send` の中身を差し替える。画面側のコンポーネントは `messages` / `isReplying` / `send` だけに依存させておく。
- モバイル：高さは `h-dvh`、viewport は `interactiveWidget: "resizes-content"`（キーボードで入力欄が隠れない）と `viewportFit: "cover"` + `env(safe-area-inset-*)`。入力欄の文字は 16px 以上（iOS の自動ズーム防止）。

## 環境変数

なし（外部の API やキーは使わない）。
