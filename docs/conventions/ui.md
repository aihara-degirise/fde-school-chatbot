# UI

## ルール

- 色はデザイントークン（src/app/globals.css の CSS 変数 → `@theme`。`bg-brand`、`text-muted`、`border-line` など）を使う。任意の色（`text-[#123456]`）を増やさない。ダークモードは CSS 変数の切り替えで対応する。
- クラス名の条件付き結合は `clsx` を使う。
- アイコンは lucide-react だけを使う。装飾のアイコンには `aria-hidden="true"` を付ける。
- アニメーションは CSS（Tailwind）で足りる範囲にし、`motion-reduce:` で `prefers-reduced-motion` を尊重する。
- アクセシビリティ：操作要素には label（見えないなら `sr-only` か `aria-label`）を付け、キーボードで操作できることを確認する。会話の一覧は `role="log"` で読み上げさせる。
- タップ領域は 44px 以上（`size-11` / `min-h-11`）。
- 文字入力欄の文字サイズは 16px（`text-base`）以上にする（iOS Safari の自動ズーム防止）。
- 画面の高さは `h-dvh` を使い、`100vh` を使わない（モバイルのアドレスバーで高さがずれるため）。
- 画像は `next/image`、フォントは `next/font`。日本語はシステムフォントを使っている（ダウンロード不要で速い）。
