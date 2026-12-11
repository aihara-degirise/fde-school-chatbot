# ADR-0006: チャットの回答を OpenRouter から Gemini（社内のキー中継経由）に替える

- 日付：2026-12-04
- 状態：承認（ADR-0002 のうち OpenRouter を使う部分を置き換える。ai-sdk を使うこと・Mastra を入れないことは ADR-0002 のまま）。社内のキー中継を使う部分は ADR-0013（Vertex AI）で置き換え

## 背景

Lv.2 から回答は OpenRouter の無料モデル（`openrouter/free`）で作ってきた。RAG の評価（ADR-0005）をしたところ、無料モデルは混雑で 429 になりやすく（`google/gemma-4-31b-it:free` はほぼ使えなかった）、ルーターはモデルが毎回変わるので評価の再現性も低い。埋め込みにはすでに社内のキー中継経由の Gemini を使っていて、同じ URL とキーで回答用のモデルも使える。

## 決定

- 回答のモデルは Gemini の `gemini-4-hydrogen`（`GEMINI_CHAT_MODEL` で差し替えられる）。考える量は `thinkingLevel: "low"`
- 埋め込みと同じ社内のキー中継（`GOOGLE_GEMINI_BASE_URL`・`GEMINI_API_KEY`）を `@ai-sdk/google` から使う。プロバイダの作成は `src/lib/gemini.ts` の `createGeminiProvider` にまとめ、回答のモデルと設定は `src/features/chat/model.ts` の `getChatModel` にまとめる（チャットと評価スクリプトが同じものを使う）
- OpenRouter（`@openrouter/ai-sdk-provider`・`OPENROUTER_API_KEY`・`OPENROUTER_MODEL`）は使わない。依存からも外す
- 中継の URL かキーが無いときは、これまでのキーが無いときと同じく `unauthorized` の案内を出す

## 検討した選択肢

- OpenRouter のまま有料モデルに固定する — 混雑は避けられるが、キーと請求先が 2 つ（OpenRouter と中継）に分かれる
- OpenRouter の無料モデルのまま — 費用は無いが、429 と回答の揺れで評価の比べ合いができない

## 理由・トレードオフ

- 外部サービスが 1 つ減る（OpenRouter・Supabase・Gemini → Supabase・Gemini）。キーも中継の 1 つで済む
- `thinkingLevel: "low"`：社内手続きの質問は渡した資料を読めば答えられるものが多く、深く考えるより返事の速さを優先する。条件の組み合わせなどで誤りが目立つなら `medium` を試す
- モデルを替えると回答の質が変わるので、RAG の基準（eval/results/）は Gemini で測り直す

## 影響

- `.env.local` から `OPENROUTER_*` は不要になる（残っていても読まない）
- 回答と埋め込みが同じ中継に依存する。中継が止まると回答もできない（`unauthorized`・通信エラーの案内になる）
- テストは `@ai-sdk/google` の `createGoogleGenerativeAI` をモックし、中継を呼ばない
