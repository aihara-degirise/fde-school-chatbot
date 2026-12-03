# 作業ログ・引き継ぎ

> セッションをまたいでも文脈が切れないよう、**作業の終わりに毎回更新する**。
> 「現在の状況」は常に最新に書き換える。ログは新しいものを上に足し、200行を超えたら古いログを要約して短くする。

## 現在の状況（常に最新に保つ）

- 今やっていること：なし（Lv.1 のチャット画面が完成）
- 次にやること：docs/TASKS.md の「未着手」の先頭（Lv.2：AI につなぐ）
- 詰まっていること：なし

## 既知の問題・注意点

- Vitest の fake timers 中に user-event がハングしないよう、vitest.setup.ts で `jest.advanceTimersByTime` の口を用意している。消さない。
- `pnpm typecheck` は `next typegen` で `LayoutProps` などの型を生成してから `tsc` を実行する。
- public/ に create-next-app の未使用 SVG が残っている（Biome の対象外にしている）。不要なら削除してよい。

---

## ログ

### 2026-12-03

- やったこと：create-next-app の雛形を pnpm に移し、ESLint を Biome に置き換え、`src/` 構成にした。Vitest + Testing Library、lefthook（Biome・型・secretlint・関連テスト・check-perf・check-docs・commitlint）を導入。Lv.1 のチャット画面（src/features/chat/）とテストを作成。
- 決めたこと：Lv.1 はフロントだけで、DB・認証・Sentry などのバックエンド系は入れない（[ADR-0001](decisions/0001-frontend-only-lv1.md)）。
- 残課題：E2E（Playwright）は未導入。
