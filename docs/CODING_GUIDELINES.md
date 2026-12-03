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
- 外部の API やキーを使う処理を足さない（Lv.2 で ADR を書いてから）
- コメントアウトしたコードを残さない
- テストを削除・skip して通さない

## コミット

- main に直接コミットしない。作業ごとにブランチ（`feat/` `fix/` などの接頭辞＋内容）を切り、終わったら main に `--no-ff` でマージする
- Conventional Commits：`feat:` `fix:` `docs:` `refactor:` `test:` `chore:` `perf:`（commitlint が確認する）
- 1コミット1目的
- docs の更新は、それを必要にしたコードの変更と同じコミットに入れる
