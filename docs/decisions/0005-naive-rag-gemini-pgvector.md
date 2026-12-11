# ADR-0005: 素朴な RAG を Gemini Embedding 2 と Supabase pgvector で作る

- 日付：2026-12-04
- 状態：承認

## 背景

knowledge/ の社内資料（ADR-0004）を参照して答えるため、RAG を入れる。最終的にはオントロジー（条・手続き・部署などの関係）を使った検索と比べたいので、まず比較の基準になる「一番素朴な RAG」を作り、評価用の質問集（eval/rag/questions.json）で測る。

## 決定

- **埋め込み**：Gemini Embedding 2（`gemini-embedding-2`、1536 次元）。社内のキー中継（`GOOGLE_GEMINI_BASE_URL`、`…/v1beta` を足して使う）経由で、`@ai-sdk/google` から呼ぶ。キーは `GEMINI_API_KEY`（→ ADR-0013 で Vertex AI に移した）。資料は `RETRIEVAL_DOCUMENT`、質問は `RETRIEVAL_QUERY` で埋め込む
- **保存と検索**：Supabase の pgvector（`knowledge_chunks` テーブルと `match_knowledge_chunks` 関数）。コサイン類似度の上位 5 件。件数が少ないので索引は作らない
- **素朴の範囲**：チャンクは見出し 1 つ（条・FAQ項目・本文のある節）。検索は最新の発言だけで行い、上位 5 件をそのままシステムプロンプトに入れる。リランク・ハイブリッド検索・質問の書き換え・関係のたどりはしない
- **回答**：資料だけを根拠に答え、最後に引用名（例：経費規程 第5条（締め日と申請期限））を書く。検索に失敗したら資料なしで答え、担当部署を案内させる（画面のエラーにはしない）
- **取り込みと評価**：`pnpm rag:ingest`（チャンクを丸ごと入れ替え）と `pnpm eval:rag`（質問集で測り、eval/results/ に書く）。スクリプトは `tsx` で動かす（`@/` の別名と TypeScript をそのまま使える）
- Supabase を呼ぶのは `chat-store.ts` と `knowledge-store.ts` だけにする

## 検討した選択肢

- 埋め込みを OpenRouter 経由（`baai/bge-m3` など）にする — 外部サービスは増えないが、ユーザーの判断で、品質と社内のキー中継の利用を優先して Gemini Embedding 2 にした
- 埋め込みをローカルの JSON に置き、メモリで比べる — 最速だが、後でオントロジー（nodes / edges）と SQL で組み合わせたいので pgvector にした
- 評価を Vitest の仕組みで動かす — ライブラリは増えないが、テストでないものをテストの仕組みで動かすことになるので tsx にした
- Mastra を入れる — 素朴な RAG は ai-sdk の `embed` / `embedMany` と Supabase の関数で足りる。今回も入れない（ADR-0002）

## 理由・トレードオフ

- 素朴な形を先に測ると、オントロジーで何が良くなったかを数字で示せる
- 中継の URL とキーは環境変数で受け取り、コードに書かない。中継が止まっても、チャットは資料なしで答え続ける
- 1536 次元に縮めると精度はわずかに落ちるが、pgvector の索引（HNSW は 2000 次元まで）を後で張れる

## 影響

- 外部サービスは OpenRouter・Supabase・Gemini（社内のキー中継経由。埋め込みだけ）の 3 つになる（その後 ADR-0006 で OpenRouter をやめた）。どれもサーバーから呼ぶ
- knowledge/ を直したら `pnpm rag:ingest` で取り込み直す（自動では反映されない）
- 埋め込みのモデルや次元を変えたら、マイグレーションの `vector(1536)` と `EMBEDDING_DIMENSIONS` を合わせ、取り込み直して評価し直す
- 廃止した旧版（knowledge/archive/、文書ID が `OLD-`）も取り込むが、チャットの検索では除く。評価の素朴な RAG だけが旧版も混ぜて検索する（2026-12-04 追記）
- 評価の回答は本番と同じモデルで作る（当初は OpenRouter の無料モデル。ADR-0006 で Gemini に替えた）
- チャットの検索は、オントロジーで広げる `retrieveWithOntology` に替えた（ADR-0007）。素朴な RAG（`retrieveKnowledge`）は評価の基準として残す
