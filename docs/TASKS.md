# タスク一覧

> エージェントは「進行中」を優先し、次に「未着手」を上から順に着手する。着手・完了したら状態を更新する。
> 各タスクには完了条件を書く。大きいタスクは分割する。完了したものは月ごとに PROGRESS.md のログへ要約して消してよい。

## 進行中

- なし

## 未着手（優先度順）

- [ ] RAG：オントロジーを設計し、素朴な RAG と比べる — 完了条件：計画をユーザーと合意してから着手する。`pnpm eval:rag --label ontology` を素朴な RAG（eval/results/2026-12-04-naive-v2.md）と同じモデル・同じ採点モデルで測り、難しい問い（Q034〜。特に multi_hop・aggregation・version_conflict）と Q007・Q030 が改善したかを示す
- [ ] E2E テスト（Playwright）を入れる — 完了条件：送信→AI の返事（/api/chat をモック）、FAQ ボタン、エラーの案内、会話の一覧・続きの表示、モバイル幅の表示を E2E で確認できる

## ユーザーの対応待ち

- [ ] Supabase のプロジェクトを作り、`SUPABASE_URL` と `SUPABASE_SECRET_KEY` を `.env.local` に入れ、`pnpm supabase link` → `pnpm supabase db push --remote` でテーブルを作る（docs/DATA_MODEL.md の「運用」）。その後、送信 → リロード → 履歴の一覧を実際の DB で確認する

## 完了

- [x] 開発環境の整備（pnpm・Biome・Vitest・lefthook・AGENTS.md / docs）（2026-12-03）
- [x] Lv.1 チャット画面（フロントのみ）（2026-12-03）
- [x] Lv.2：OpenRouter の AI につなぐ（ai-sdk、ストリーミング、エラーの案内）（2026-12-03）
- [x] Lv.3：会話の履歴を Supabase に保存する（複数の会話・一覧・全員共通）（2026-12-04）
- [x] RAG の準備：社内資料（就業規則・経費規程・社内FAQ）を knowledge/ に作成（2026-12-04）
- [x] RAG の準備：評価用の質問集（33問・10分類）と整合テストを eval/ に作成（2026-12-04）
- [x] Lv.4：素朴な RAG（Gemini Embedding 2 + pgvector）をチャットにつなぎ、ベースラインを測った（2026-12-04）
- [x] 回答のモデルを OpenRouter から Gemini（gemini-4-hydrogen）に替えた（2026-12-04）
- [x] 評価を難しくした：規程を4本と旧版を1本足し、関係をたどる問い（Q034〜Q059）と AI 採点を加えて基準を測り直した（2026-12-04）
