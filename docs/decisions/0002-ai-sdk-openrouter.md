# ADR-0002: Lv.2 の AI 呼び出しは ai-sdk + OpenRouter にし、Mastra は必要になるまで入れない

- 日付：2026-12-03
- 状態：一部廃止（OpenRouter を使う部分は ADR-0006 で Gemini に置き換えた。ai-sdk を使うこと・Mastra を入れないことは有効）

## 背景

Lv.2 で、見本の返事を AI の応答に置き換える。ユーザーの指定は次のとおり。

- ai-sdk と Mastra を使う。ai-sdk だけで足りるなら ai-sdk で作り、Mastra は必要になったときに使う
- OpenRouter の API を使い、キーは `process.env.OPENROUTER_API_KEY` から読む（`NEXT_PUBLIC_` は使わない）
- 返事はストリーミングで、届いた分から吹き出しに足していく
- 401・429・通信エラーは日本語で案内し、エラーの中身は画面に出さない

## 決定

- サーバー：Route Handler `src/app/api/chat/route.ts` で `ai` の `streamText` を呼び、`@openrouter/ai-sdk-provider` で OpenRouter につなぐ。`toUIMessageStream` + `createUIMessageStreamResponse` で UI メッセージストリームとして返す。
- クライアント：`@ai-sdk/react` の `useChat` を `src/features/chat/use-chat.ts` で包み、画面側には `messages` / `isReplying` / `isWaiting` / `errorMessage` / `send` だけを渡す。
- モデル：既定は無料モデルのルーター `openrouter/free`。`OPENROUTER_MODEL` で差し替えられる。
- 環境変数は `src/env.ts`（zod）でだけ読む。呼び出し時に読むので、キーが無くてもビルドは通る。
- システムプロンプトは `src/features/chat/prompt.ts` にまとめる。チャット機能でしか使わないので、`src/features/<機能>/` にまとめる規約に従う（lib フォルダは複数の機能で使う汎用コード用）。サーバー（route.ts）からだけ import する。
- エラー：サーバーでエラーを `unauthorized` / `rate_limit` / `network` / `unknown` のコードに変えて返し（`src/features/chat/error-code.ts`）、画面はコードを日本語の案内（`CHAT_ERROR_MESSAGES`）に置き換える。知らない文字列は通信エラーとして扱う。エラーの中身はサーバーのログにだけ出す。
- Mastra は入れない。

## 検討した選択肢

- 案A：ai-sdk だけ（採用）
- 案B：Mastra の Agent をサーバーで動かし、ai-sdk の UI（useChat）とつなぐ
- 案C：OpenRouter の API を fetch で直接呼び、ストリーム（SSE）を自分で読む

## 理由・トレードオフ

いまの要件は「システムプロンプト付きで 1 回の応答をストリーミングで返す」だけで、ツール呼び出し・複数ステップのワークフロー・会話の記憶・RAG は無い。これは ai-sdk の `streamText` と `useChat` だけで実現できるので、ユーザーの指定どおり Mastra は入れない（案B は依存と設定が増えるだけ）。
案C は SSE の解析・再試行・中断・エラーの扱いを自作することになり、「汎用的な機能は自作しない」に反する。

無料モデルは混みやすく 429 が出やすい。`streamText` の再試行（既定 2 回）のあとでも失敗したら、上限の案内を出す。

## 影響

- 次のどれかが必要になったら Mastra の導入を検討し、新しい ADR を書く：社内規程の検索（RAG）、ツール呼び出し（申請状況の照会など）、複数ステップのワークフロー、会話をまたぐ長期記憶。会話の永続化は Mastra を使わず Supabase で行った（ADR-0003）。
- `OPENROUTER_API_KEY` は `.env.local` に置き、コミットしない。`NEXT_PUBLIC_` を付けない（ブラウザに出てしまうため）。
- `src/env.ts` と `src/app/api/chat/route.ts` はサーバー専用。クライアントのコードから import しない。
- テストでは `fetch` をモックし、OpenRouter を呼ばない（docs/TESTING.md）。
- 回答はプレーンテキストとして表示する（Markdown の表示は将来 `react-markdown` で検討する）。
