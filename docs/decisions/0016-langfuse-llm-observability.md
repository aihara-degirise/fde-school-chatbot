# ADR-0016: AI の呼び出しの記録と評価の見比べに Langfuse を使う

- 日付：2026-12-11
- 状態：承認

## 背景

RAG の評価は自前のスクリプト（`pnpm eval:rag`、eval/README.md）で、質問集・条番号での検索の当たり判定・AI 採点までそろっている。足りないのは次の 3 つ。

- 本番で、実際の質問にどの条を取り出してどう答えたか、待ち時間やトークン数がどうだったかを後から見られない。Sentry はエラーとトレースの 10% だけで、質問・回答は送らない（ADR-0010）。
- 本番の回答に採点（AI 採点・人の評価）を付ける場所が無い。
- 評価の結果（naive と ontology など）を問いごとに並べて見る画面が無く、JSON を読んでいる。

外部サービスは Supabase・Gemini・Stripe・Sentry だけと決めているので（PRD）、足すには判断が要る。

## 決定

- **Langfuse のクラウド版（日本リージョン `https://jp.cloud.langfuse.com`、無料の Hobby プラン）**を使う。セルフホストはしない。
- 送るのは **AI の呼び出しの記録（トレース）**：回答（`streamText`）と検索の埋め込み（`embed`）、その入力（質問・プロンプトに入れた社内資料）と出力（回答）、モデル・トークン数・待ち時間。**すべての質問を送る**（Sentry の 10% とは別に決める）。
- 誰の・どの会話かは **id だけ**を付ける（`userId` は Supabase のユーザー id、`sessionId` は会話の id）。メールアドレス・名前・Cookie は付けない。本文の中のメールアドレスは、Langfuse に渡す前に自前の SpanProcessor（`src/lib/langfuse/mask.ts`）で、文字の属性すべてから消す。Langfuse の `mask` は使わない（自分の属性 `langfuse.*` にしか効かず、ai-sdk が付ける入出力 `gen_ai.input.messages` などを素通しする）。
- つなぎ方は ai-sdk v7 の telemetry：`registerTelemetry(new LangfuseVercelAiSdkIntegration({ tracer }))`（`@langfuse/vercel-ai-sdk`）と `LangfuseSpanProcessor`（`@langfuse/otel`）。Mastra などのフレームワークは足さない。
- 質問 1 回（検索 → 回答）を 1 本のトレースにまとめる（`withChatTrace`）。受け付けなかった質問（未ログイン・形の誤り・回数の上限）は記録しない。
- **Sentry とは OpenTelemetry の TracerProvider を分ける**。Sentry の設定はそのままにし、Langfuse 用の `NodeTracerProvider` をグローバルに登録せず、`setLangfuseTracerProvider` と ai-sdk の連携の `tracer` で渡す（Langfuse の docs の「isolated TracerProvider」）。ユーザーと会話の id は、Langfuse の観測を始めてから付ける（`propagateAttributes` は、その時点で動いている span にも id を書くので、外側で呼ぶと Sentry の span に付く）。Sentry の 10% のサンプリングと個人情報の設定（`genAI` の入出力を送らない）に影響させない。
- キーは `LANGFUSE_PUBLIC_KEY`・`LANGFUSE_SECRET_KEY`・`LANGFUSE_BASE_URL`。`src/env.ts` でだけ読み、SDK には引数で渡す（SDK に `process.env` を直接読ませない）。本番は `LANGFUSE_SECRET_KEY` を Secret Manager、残りを Cloud Run の環境変数で渡す（`infra/` の Terraform）。**キーが無ければ何も送らない**（ローカル・テスト・CI は既定で送らない）。
- Langfuse に送るコードは `src/lib/langfuse/` に置き、`src/instrumentation.ts`（Node のときだけ）から始める。
- オフラインの評価は `pnpm eval:rag` を残す。質問集・採点の決まりはこのリポジトリが正で、基準にする結果は今までどおり `eval/results/` にコミットする。Langfuse には、同じ結果を「データセットの実行」として送って見比べるだけにする（第 2 段階。`--langfuse` を付けたときだけ送る）。

## 検討した選択肢

- 案A：何も足さず、自前の評価だけを続ける。本番の様子が見えないまま。
- 案B：Sentry に AI の入出力も送る（`dataCollection.genAI` を有効にする）。新しいサービスは増えないが、エラーの監視に質問・回答が混ざり、ADR-0010 の「個人情報を送らない」を崩す。評価（データセット・実験）の機能も無い。
- 案C（採用）：Langfuse のクラウド版。
- 案D：Langfuse をセルフホストする。Postgres（Supabase で足りる）のほかに ClickHouse・Redis・オブジェクトストレージ・コンテナ 2 つが要り、学習用には重い。
- 案E：promptfoo / Evalite。オフラインの評価だけで、自前のスクリプトと役割が重なる。本番の記録は無い。
- 案F：Braintrust / LangSmith。機能は近いが SaaS だけで、LangSmith は LangChain 寄り。
- 案G：Vertex AI の評価サービス。新しい外部サービスは増えないが、本番のトレースを見る画面が弱い。

## 理由・トレードオフ

- ai-sdk の telemetry（OpenTelemetry）をそのまま受け取れるので、アプリの側の変更が小さい。トレース・データセット・実験・AI 採点が 1 つにまとまっている。
- 質問・回答を新しい外部サービスに送ることは、ユーザーが了承した（2026-12-11）。日本リージョンを選び、付けるのは id だけにする。
- 無料の Hobby プランは月 5 万ユニット（トレース・その中の各ステップ・スコアを 1 つずつ数える）、見られるのは直近 30 日、2 人まで（2026-12-11 時点の料金ページ）。学習用の量なら足りる。古い実験の結果は見られなくなるので、基準は `eval/results/` に残す。上限を超えたときの動きは料金ページに無い。
- TracerProvider を分けると、Sentry のトレースと Langfuse のトレースは 1 本につながらない。エラーは Sentry、AI の中身は Langfuse と役割を分けるので困らない。
- Sentry と同じ TracerProvider に相乗りすると（Langfuse の docs の「shared」）、Sentry の 10% のサンプリングが Langfuse にも効き、設定の順番も壊れやすい。採らない。

## 影響

- PRD の外部サービスに Langfuse を加える（Supabase・Gemini・Stripe・Sentry・Langfuse 以外はスコープ外）。AGENTS.md の技術スタックの表とルールも直す。
- 足すパッケージ：`@langfuse/otel`・`@langfuse/tracing`・`@langfuse/vercel-ai-sdk`・`@opentelemetry/sdk-trace-node`・`@opentelemetry/api`・`@opentelemetry/context-async-hooks`・`@langfuse/client`（評価の実行を送る。スクリプトからだけ）。`@langfuse/vercel-ai-sdk` は Node.js 22 以上が要る（今は 26）。
- Langfuse に送る中身を増やす（メールアドレス・名前を付ける、マスクを外す）ときは、この ADR を見直す。マスクを変えるときはテストも直す。
- Sentry には今までどおり質問・回答を送らない（ADR-0010 は変えない）。
- Cloud Run は応答を返し終えると CPU を止める（`cpu_idle = true`）。記録を送り切る前に止まらないよう、span はためずにすぐ送り（`exportMode: "immediate"`）、応答を閉じる前に送り切るのを待つ（上限 2 秒）。Langfuse が落ちている・遅いときにチャットの返事を止めない（回答の文面はもう画面に届いていて、応答を閉じるのが最大 2 秒遅れるだけ。失敗は `reportError` で残す）。送り切れなかった後の 1 分間は、待つのも知らせるのも休む（Langfuse が止まっている間、質問のたびに 2 秒遅らせない・同じエラーを Sentry に送り続けない）。初期化の失敗でもサーバーの起動は止めない（記録なしで続ける）。AI の呼び出しが失敗した質問は、トレースに ERROR の印を付ける。
- ai-sdk の呼び出しは、登録した時点ですべて記録される（v7 の telemetry は既定で有効）。サーバーで ai-sdk を呼ぶ所を足すと、その入出力も Langfuse に送られる。送りたくない呼び出しには `telemetry: { isEnabled: false }` を付ける。スクリプト（`pnpm rag:ingest`・`--langfuse` を付けない `pnpm eval:rag`）は Langfuse を始めないので送らない。
- 本番で有効にする順番：シークレットの入れ物を作る → 値を入れる → Terraform の `langfuse_public_key` を設定する（公開キーが空の間は `LANGFUSE_SECRET_KEY` を Cloud Run に渡さない。値の入っていないシークレットを渡すと新しいリビジョンが起動できない。docs/RUNBOOK.md）。
- 新しい環境変数は、マージの前に Secret Manager と Terraform に入れる（ADR-0012・ADR-0014・ADR-0015）。
- 実装で確かめたこと（Langfuse の docs に書かれていない。2026-12-11、`@sentry/nextjs` 11.24・`ai` 7.0・`@langfuse/*` 6.2）：
  - ai-sdk の span（埋め込み・回答）は Langfuse 用の出口にだけ出て、グローバルの TracerProvider は変わらない。
  - Sentry は自分の AI の計測で `gen_ai` の span を元から作っている（Langfuse とは関係なく、入出力は `dataCollection.genAI` で送らない）。Langfuse を足しても Sentry に送る中身は変わらない（質問・回答・Langfuse の属性は入らない）。
  - Sentry が無効（DSN なし）でも親子がつながる（コンテキストの管理は、Sentry が用意していなければ自分で登録する）。
  - 応答を閉じる所（UI ストリームの `onEnd`）では、ai-sdk の span はもう閉じている。利用者が途中で止めた・接続が切れたときも `onEnd` は呼ばれ、記録は閉じる。
  - 送信は span 1 つにつき 1 回の POST（`/api/public/otel/v1/traces`）。質問 1 回で 6 回ほど。
- 本番で確かめたこと（2026-12-11）：質問 1 回が 1 本のトレース（6 件）として届き、すべてにユーザーと会話の id が付き、メールアドレスは無い。Cloud Run の上でも、応答を閉じる前に 6 件とも送られている。途中で止めた回答と AI のエラーのときの記録は、本番ではまだ見ていない（テストでは確かめた）。
- 評価の実行（`pnpm eval:rag --langfuse`。`src/lib/langfuse/experiment.ts`）：
  - 質問集（eval/rag/questions.json）を Langfuse のデータセット `rag-questions` に写してから（変わった問いだけ書く。質問集から消えた問いは消さずにしまう）、1 問ずつ実行し、検索 → 回答 → AI 採点を 1 本のトレースにして、指標をスコアとして付ける。正はリポジトリの質問集と `eval/results/` で、Langfuse は見比べるための写し。
  - 対象外・測れなかった指標はスコアを付けない（0 にすると平均が下がる）。AI 採点は正解 1・一部正解 0.5・不正解 0。
  - データセットは API で直接送るので、トレースのマスクを通らない。同じ `maskEmails` を通してから送る。
  - 評価の記録の環境は、SDK が付ける `sdk-experiment`（本番の `production`・手元の `development` と混ざらない）。
  - SDK は実行のたびに「OpenTelemetry has not been set up」と警告し、実行の URL も返さない（グローバルの TracerProvider だけを見るため）。グローバルに登録していないのは Sentry と分けるためで、トレースは届く。URL は `getExperimentUrl` で自分で作る。
  - Langfuse Cloud は 2026-11-16 に古い API（`/api/public/traces`・`/api/public/datasets/*/runs`・`/api/public/v2/scores`）を止めた。確かめるときは `/api/public/v2/observations`・`/api/public/experiments`・`/api/public/v3/scores` を使う。
