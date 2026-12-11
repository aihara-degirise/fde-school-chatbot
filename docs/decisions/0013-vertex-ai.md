# ADR-0013: 回答と埋め込みを社内のキー中継から Vertex AI に移す

- 日付：2026-12-09
- 状態：承認（ADR-0006 と ADR-0005 のうち、社内のキー中継を使う部分を置き換える。モデル（`gemini-4-hydrogen`・`gemini-embedding-2`、1536 次元）と ai-sdk を使うことはそのまま）

## 背景

本番を Cloud Run に置いた（ADR-0012）。AI は社内のキー中継を `GEMINI_API_KEY` で呼んでいて、キーを Secret Manager で管理し、期限切れ・取り消しに備える必要があった。Cloud Run は専用のサービスアカウント（`helpchat-run`）で動くので、同じプロジェクトの Vertex AI ならキー無しで呼べる。

## 決定

- 回答と埋め込みを Vertex AI（プロジェクト `fde-school-517206`）から呼ぶ。`@ai-sdk/google-vertex` の `createVertex` を使い、作るのは今までどおり `src/lib/gemini.ts` の `createGeminiProvider` だけ。
- **ロケーションは `global`**（`GOOGLE_VERTEX_LOCATION`。既定も `global`）。2026-12-09 に試した結果、`gemini-4-hydrogen` と `gemini-embedding-2` は `asia-northeast1`（東京）では 404 で、`global` では動いた。
- **認証は Application Default Credentials（ADC）**。キーは持たない。
  - Cloud Run：実行するサービスアカウント `helpchat-run` に `roles/aiplatform.user`（プロジェクト）を付けた。
  - 手元（`pnpm dev`・`pnpm rag:ingest`・`pnpm eval:rag`）：`gcloud auth application-default login` と `gcloud auth application-default set-quota-project fde-school-517206`。自分のアカウントに Vertex AI を使う権限が要る。
- 環境変数は `GOOGLE_VERTEX_PROJECT`（必須）と `GOOGLE_VERTEX_LOCATION`（任意）。どちらも秘密ではないので、本番は `--set-env-vars` で渡す。`GOOGLE_GEMINI_BASE_URL`・`GEMINI_API_KEY` は使わない（Secret Manager の `GEMINI_API_KEY` も消す）。
- プロバイダの設定（`thinkingConfig`・`outputDimensionality`・`taskType`）は `providerOptions.vertex` で渡す。
- 社内のキー中継に戻す切り替えの仕組みは持たない。

## 検討した選択肢

- 案A：中継のまま（キーを Secret Manager で管理）。コードは変えずに済むが、キーの更新と中継の担当への依存が残り、請求も別になる。
- 案B：中継と Vertex を環境変数で切り替えられるようにする。戻せる安心はあるが、プロバイダの作り方・オプションの名前・テストが二重になる。戻すときは git で戻せば足りる。
- 案C（採用）：Vertex に一本化する。
- ロケーションの案：東京（`asia-northeast1`）。処理の場所を国内に固定できるが、上のとおり 2 つのモデルが無かった。`us`・`eu` のマルチリージョンは、東京からの距離に見合う理由が無い。

## 理由・トレードオフ

- キーが 1 つ減り、Secret Manager で管理する秘密も 1 つ減る。権限は IAM でサービスアカウントに付けるだけになる。
- `global` は、どこのリージョンで処理されるかを選べない（データの置き場所の要件があるなら合わない）。社内の手続きの質問と社内資料なので、今は許容する。東京で使えるようになったら `GOOGLE_VERTEX_LOCATION=asia-northeast1` に替えるだけで移れる。
- 埋め込みは中継と Vertex でほぼ同じ値だった（同じ文を 2 つの経路で埋め込んだコサイン類似度 0.995〜1.000）。DB の埋め込みは作り直さない。
- 費用は中継の請求から Google Cloud のプロジェクトの請求（Vertex AI の従量課金）に移る。
- 手元で動かすには ADC のログインが要る（キーを .env.local に貼る代わり）。ADC が無いと Google の認証ライブラリのエラーになり、画面は「返事を作れませんでした」の案内になる。

## 影響

- 移した後の RAG の評価は途中（2026-12-11）で止めたので、結果のファイルは残していない。止めるまでの問いを前回と同じ問いどうしで比べると、AI 採点の正解はオントロジーで 46/52（前回 47/52）、素朴な RAG で 27/38（前回 29/38）。違ったのは 1 段階（正解⇔一部正解）の揺れが中心で、素朴な RAG の Q009（旧版の罠）だけ正解→不正解だった。回答の揺れの範囲とみて移した。全問を測り直すときは `pnpm eval:rag --retriever ontology` で 2026-12-04-ontology と比べる。
- Cloud Run の公開では `GOOGLE_VERTEX_PROJECT`・`GOOGLE_VERTEX_LOCATION` を普通の環境変数で渡し、`--set-secrets` から `GEMINI_API_KEY` を外す（docs/RUNBOOK.md）。
- Vertex AI の上限（429）は `rate_limit`、権限の誤り（401・403）は `unauthorized` の案内になる。上限はプロジェクトの割り当て（Quotas）で見る。
- テストは `@ai-sdk/google-vertex` の `createVertex` をモックし、Vertex を呼ばない。
