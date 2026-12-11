# レビュー観点

エージェントが commit 前に自分の差分を見直すときに使う。main へのマージ前の `/code-review` をいつ行うかは WORKFLOW.md の「コードレビュー」を見る。
lint・型・テストの失敗はツールが見るので、ここでは**ツールでは見つからない問題**を扱う。

## セキュリティ

- Supabase・Gemini（Vertex AI）・Stripe・Sentry・Langfuse 以外の外部 API が紛れ込んでいないか。キーを `src/env.ts` 以外で読んでいないか、`NEXT_PUBLIC_` を付けていないか（例外は `src/env.public.ts` の Sentry の DSN だけ）（docs/decisions/0003-supabase-conversation-history.md、docs/decisions/0006-gemini-chat-model.md、docs/decisions/0013-vertex-ai.md、docs/decisions/0009-stripe-plans-daily-quota.md、docs/decisions/0010-sentry-error-monitoring.md）。
- Sentry に個人情報（質問・回答・メールアドレス・Cookie）が送られないか。catch したエラーを `reportError` で残しているか（docs/decisions/0010-sentry-error-monitoring.md）。
- Langfuse に送る中身が増えていないか（付けるのはユーザーと会話の id だけ。メールアドレスは `src/lib/langfuse/mask.ts` で消す）。ai-sdk の呼び出しを足したら、その入出力が Langfuse に送られてよいものか（docs/decisions/0016-langfuse-llm-observability.md）。
- プランを Webhook 以外（戻ってきた URL・クライアントの値）で切り替えていないか。Webhook の署名を確かめているか。
- Supabase をクライアントのコードから import していないか。テーブルを変えたなら、マイグレーション・docs/DATA_MODEL.md・`src/lib/database.types.ts` がそろっているか。
- エラーの中身（キー・API の応答本文）がレスポンスや画面に出ていないか。
- ユーザー入力を `dangerouslySetInnerHTML` で表示していないか。
- 秘密情報（API キー、`.env*`）をコミットしていないか。

## Next.js・React

- `"use client"` が必要以上に上位のコンポーネントに付いていないか。
- タイマー・イベントリスナーをアンマウント時に片付けているか。
- 日本語入力（IME）の変換中の Enter で誤送信しないか。

## モバイル・アクセシビリティ

- 375px 幅で崩れないか。キーボードが出ても入力欄が見えるか。safe-area を避けているか。
- 操作要素にラベルがあり、キーボードで操作できるか。タップ領域は 44px 以上か。
- ダークモードで読めるか。

## 品質

- 変えた振る舞いにテストがあるか。バグ修正なら再発を防ぐテストがあるか。
- 新しいライブラリ・規約・構成の変更に合わせて AGENTS.md・docs・ADR が更新されているか。

## 指摘の書き方

- 重大度を付ける：**重大**（セキュリティ・データ破損）/ **要修正**（バグ・ルール違反）/ **提案**（より良い書き方）。
- 問題・理由・直し方を1セットで書く。確信が持てないものは「確認してください」と書き、断定しない。
