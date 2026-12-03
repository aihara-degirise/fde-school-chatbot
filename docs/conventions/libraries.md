# 自作せずに使うライブラリ

下の用途のコードを書くときは、自作せずにこの表のライブラリを使う。境界ケース・アクセシビリティ・セキュリティで穴が生まれやすいところだから。

- 「状態」が **導入済み** のものはそのまま使う。**必要時** のものは、その機能を作るときに `pnpm add` で入れる。
- 表に無い用途で新しいライブラリが必要になったら、ユーザーに確認し、採用したらこの表に1行足して ADR を書く。
- 似た用途の別ライブラリは Biome の `noRestrictedImports` で禁止している（biome.json）。

| 用途                                       | パッケージ                                                                                              | 状態     |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------- | -------- |
| アイコン                                   | `lucide-react`                                                                                          | 導入済み |
| クラス名の結合                             | `clsx`                                                                                                  | 導入済み |
| React の自動メモ化                         | `babel-plugin-react-compiler`（next.config.ts の `reactCompiler`）                                      | 導入済み |
| 単体テスト                                 | `vitest`、`@testing-library/react`、`@testing-library/user-event`、`@testing-library/jest-dom`、`jsdom` | 導入済み |
| Lint / Format                              | `@biomejs/biome`                                                                                        | 導入済み |
| Git hooks・コミット規約・秘密情報の検出    | `lefthook`、`@commitlint/cli`、`@commitlint/config-conventional`、`secretlint`                          | 導入済み |
| 入力バリデーション                         | `zod`                                                                                                   | 必要時   |
| フォーム                                   | `react-hook-form`、`@hookform/resolvers`                                                                | 必要時   |
| UI 部品                                    | shadcn/ui（`pnpm dlx shadcn@latest add <name>`）                                                        | 必要時   |
| アニメーション                             | `motion`（`motion/react`）                                                                              | 必要時   |
| トースト                                   | `sonner`                                                                                                | 必要時   |
| クライアントの UI 状態（画面をまたぐもの） | `zustand`                                                                                               | 必要時   |
| 日付                                       | `date-fns`                                                                                              | 必要時   |
| Markdown の表示（AI の回答など）           | `react-markdown`                                                                                        | 必要時   |
| ★HTML のサニタイズ                         | `isomorphic-dompurify`                                                                                  | 必要時   |
| AI の呼び出し（Lv.2）                      | ADR で決める                                                                                            | 未定     |
| E2E テスト                                 | `@playwright/test`                                                                                      | 必要時   |
