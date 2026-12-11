# コーディング規約

Biome で機械的に直るもの（整形、import の順番など）はここに書かない。

## 命名

- 変数・関数：camelCase。真偽値は `is` / `has` / `can` で始める
- コンポーネント・型：PascalCase
- ファイル名：kebab-case（`chat-input.tsx`）。Next.js の規約ファイル（`page.tsx` など）はそのまま
- フック：`use-xxx.ts` に `useXxx` を置く

## 書き方

- 機能のコードは `src/features/<機能>/` にまとめる。バレルファイル（`index.ts` で再 export）は作らない（Biome が禁止）
- 1関数1責務。コンポーネントが長くなったら分割する
- `any` を使わない
- 文言・待ち時間などの定数は `constants.ts` に置き、テストからも同じ値を参照する
- ユーザーの入力は React の通常の描画（テキスト）で表示する。`dangerouslySetInnerHTML` を使わない
- コメントは「なぜ」を書く。「何をしているか」はコードで分かるようにする

## 禁止事項

- 新しいライブラリを無断で追加しない（conventions/libraries.md に無いものは確認し、採用したら ADR に書く）
- Supabase・Gemini（Vertex AI。ADR-0013）・Stripe・Sentry・Langfuse（ADR-0016）以外の外部 API を足さない（足すなら ADR を書いてから）。Langfuse は `src/lib/langfuse/` からだけ呼ぶ。Supabase の DB は `src/features/chat/chat-store.ts`・`src/features/knowledge/knowledge-store.ts`・`src/features/billing/billing-store.ts` から、Supabase Auth は `src/features/auth/` から、Stripe は `src/features/billing/` と `src/app/api/stripe/webhook/route.ts` からだけ呼ぶ。`process.env` は `src/env.ts` でだけ読む（ブラウザに出してよい Sentry の DSN だけは `src/env.public.ts`。Next.js が実行環境を知らせる `NEXT_RUNTIME` は `src/instrumentation.ts` で読む。ADR-0010）。catch したエラーは `console.error` ではなく `reportError(<場所>, error)` で残す
- コメントアウトしたコードを残さない
- テストを削除・skip して通さない

## コミット

- ブランチの切り方・マージ方法は WORKFLOW.md（main に直接コミットしない）
- Conventional Commits：`feat:` `fix:` `docs:` `refactor:` `test:` `chore:` `perf:`（commitlint が確認する）
- 1コミット1目的
- docs の更新は、それを必要にしたコードの変更と同じコミットに入れる
