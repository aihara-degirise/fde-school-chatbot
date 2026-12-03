# 表示速度

目標は Core Web Vitals「良好」：LCP 2.5秒・INP 200ms・CLS 0.1 以内。
`[自動]` は scripts/check-perf.mjs と Biome が検出するもの。それ以外はレビュー（docs/conventions/review.md）で見る。

## ルール

- `"use client"` は操作が必要な末端だけに付け、クライアントに送る JS を増やさない。
- `[自動]` 画像は `next/image`（`<img>` は Biome が禁止）。public/ に大きな画像を置かない。
- フォントはシステムフォントを使う。Web フォントを足すなら `next/font` で読み込む。
- 重いライブラリ（Markdown 表示・シンタックスハイライトなど）を Client Component で使うときは `next/dynamic` で遅延読み込みする。
- 後から出る要素で画面がずれない（CLS）。入力欄は画面下に固定し、会話エリアだけをスクロールさせる。
- 入力のたびに重い処理をしない（INP）。React Compiler が自動でメモ化するので、`useMemo` / `useCallback` を手で増やさない。
