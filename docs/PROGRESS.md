# 作業ログ・引き継ぎ

> セッションをまたいでも文脈が切れないよう、**作業の終わりに毎回更新する**。
> 「現在の状況」は常に最新に書き換える。ログは新しいものを上に足し、200行を超えたら古いログを要約して短くする。

## 現在の状況（常に最新に保つ）

- 今やっていること：なし（Langfuse の導入は ①チャットの記録・②評価の結果の送信とも実装済み。ADR-0016）
- 次にやること：Langfuse の Experiments で naive と ontology の実行を画面で見比べる（送信は済み）、Sentry のプロジェクト作成、Stripe のマイグレーション 20261208000000 の適用と実際の決済での確認（本番の URL で）。その後「未着手」の E2E
- 詰まっていること：なし

## 既知の問題・注意点

- Langfuse（ADR-0016）は `LANGFUSE_PUBLIC_KEY` と `LANGFUSE_SECRET_KEY` がそろったときだけ送る。サーバーで ai-sdk を呼ぶ所を足すと、その入出力も送られる（v7 の telemetry は登録すると既定で有効）。Langfuse の `mask` は ai-sdk の入出力（`gen_ai.*`）に効かないので、自前の `mask.ts` で消している。本番は、シークレットに値を入れてから `langfuse_public_key` を設定する（逆だと新しいリビジョンが起動できない）。本番（リビジョン helpchat-00007-p6m）で有効にしてあり、質問 1 回が 1 本のトレース（6 件、id あり・メールアドレスなし）として届くことを確かめた。
- Google Cloud の権限・Cloud Run の設定・シークレットの入れ物は Terraform（`infra/`、ADR-0015）。`gcloud` で直接変えると次の plan で戻る差分になる。シークレットの値とイメージは Terraform の外。`infra/terraform.tfvars` はコミットしない（公開リポジトリ）。
- main に入るとすぐ本番に出る（ADR-0014）。マイグレーションと新しい環境変数は**マージの前に**手で入れる。ワークフローの Action は commit の SHA で固定する。
- 本番は Cloud Run（ADR-0012）。キーを Secret Manager で替えても、新しいリビジョンを出すまで反映されない。イメージは linux/amd64 で作る（OrbStack の `docker` で `--platform` が通らないときは `docker-buildx build` を直接使う）。standalone では `request.url` のホストが 0.0.0.0:8080 になるので、自分の URL を組み立てない（リダイレクトは相対パス）。
- Sentry は `NEXT_PUBLIC_SENTRY_DSN` が無ければ何も送らない。描画のエラーは、サーバーとブラウザの両方で起きると 2 件になる（onRequestError とブラウザ）。署名の違う Stripe の Webhook は誰でも送れるので、ログにだけ残し Sentry には送らない。
- Vitest の fake timers 中に user-event がハングしないよう、vitest.setup.ts で `jest.advanceTimersByTime` の口を用意している。消さない。
- `pnpm typecheck` は `next typegen` で `LayoutProps` などの型を生成してから `tsc` を実行する。
- 回答のモデルは Gemini の `gemini-4-hydrogen`（thinkingLevel low。`GEMINI_CHAT_MODEL` で差し替え）。回答も埋め込みも Vertex AI の `global` から呼ぶ（東京には 2 つのモデルが無い。ADR-0013）。キーは無く、Cloud Run は `helpchat-run`、手元は ADC（`gcloud auth application-default login` を**プロジェクトの権限があるアカウント**で。別のアカウントだと set-quota-project が権限不足で失敗する）で認証する。
- `.gitignore` は `.env*` を除外し、`.env.example` だけ例外にしている。
- ログインは Supabase Auth の Google（ADR-0008）。`SUPABASE_PUBLISHABLE_KEY` と `ALLOWED_EMAIL_DOMAINS` が無いと誰もログインできない（全画面がログイン画面になり、サーバーのログに `[proxy] SupabaseNotConfiguredError` が出る）。
- 許可していないドメインの人も Google でのログイン自体はでき、Supabase の auth.users に行が残る（callback ですぐにログアウトさせ、何も読み書きできない）。気になるなら Auth Hook で断る（ADR-0008）。
- ログインを入れる前の会話は `user_id` が null で DB に残っている（誰にも見えない）。消すなら docs/DATA_MODEL.md の「アクセス制御」。
- Supabase CLI の DB を触るコマンド（`db push`・`gen types` など）は既定でローカルの Docker に向く。本番には `--remote` を付ける。
- knowledge/ を直したら `pnpm rag:ingest` を実行する（DB の写しは自動では更新されない）。オントロジーも `pnpm rag:ontology` で作り直してコミットする（組織規程・職務権限規程の表を直したら knowledge/ontology/*.json も手で直す。ADR-0007）。
- RAG の基準は eval/results/2026-12-04-naive-v2.md（59 問、回答・AI 採点とも gemini-4-hydrogen）。比べるときは回答と採点のモデルをそろえる。それより前の結果（naive・naive-gemini）は 33 問のときのもので、Q009 の扱いも違うので直接は比べない。
- knowledge/archive/ の旧版（OLD-HR-001）は DB に取り込む。チャットは `retrieveWithOntology` で、旧版の条を今の版の同じ条に差し替える（`retrieveKnowledge` の既定でも除く）。評価の素朴な RAG だけが `includeSuperseded: true` で混ぜる（版を見分けられるかを測る罠）。消さない。
- オントロジーの評価の結果は、問いを作った後で、落ちた問いの傾向を見てから組織・決裁権限の表を書き起こしたもの。表はすべての行を写し、問いに合わせて選んではいないが、新しい問いで確かめるまでは上限の目安として扱う。
- 質問回数は受け付けた時点で数える（AI のエラー・保存の失敗でも 1 回減る。ADR-0009）。回数を数えられない（DB が止まっている）ときは送信を断る（`storage`）。
- 入力欄の下の「今日あと○回」は、ページを開いたときの値に送った回数を足した表示。別のタブで送った分は読み込み直すまで反映されない。
- プランは Webhook でだけ切り替わる。Stripe の Webhook が届かない（`STRIPE_WEBHOOK_SECRET` が無い・送り先の URL の誤り）と、支払っても無料プランのまま。
- `next dev` は Server Component の `console.error` をブラウザのコンソールにも転送する（開発時だけ）。本番では画面・コンソールに出ない。
- public/ に create-next-app の未使用 SVG が残っている（Biome の対象外にしている）。不要なら削除してよい。

---

## ログ

### 2026-12-11（Langfuse ②）

- push したらデプロイがイメージのビルドで落ちた：`scripts/rag-eval.mts` が `eval/rag/` のコードを読むようになったのに、`.dockerignore` が `eval` を丸ごと外していた（手元の `pnpm build` は `eval/` があるので通る）。外すのを `eval/results` だけにした。`scripts/` から読むファイルを足すときは `.dockerignore` も見る
- `pnpm eval:rag --langfuse` を足した。質問集を Langfuse のデータセット `rag-questions` に写し、評価の 1 回を実行として、指標をスコアとして送る（`src/lib/langfuse/experiment.ts`・`eval/rag/langfuse.ts`）。付けないときの動きと `eval/results/` の出力は変わらない。一部の問いだけ試す `--only` も足した
- 2 問で試したあと、naive と ontology を 59 問ずつ流した（`eval/results/2026-12-11-naive`・`-ontology`）。AI 採点の正解は naive 73%（43/59）、ontology 93%（55/59）。Langfuse の側は、データセット 59 件・実行ごとにトレース 59 本・スコア 293 件で、指標ごとの件数と AI 採点の合計が結果のファイルと一致した（API で確認。画面での見比べはまだ。TASKS の「ユーザーの対応待ち」）。実行の件数は、送ってから数十秒遅れて反映される
- 分かったこと：SDK の実験の機能はグローバルの TracerProvider だけを見て「設定されていない」と警告し、実行の URL を返さない（記録は届く。URL は自分で作る）。Langfuse Cloud は 2026-11-16 に古い読み出しの API を止めている（ADR-0016 に新しい API を書いた）

### 2026-12-11（Langfuse ①）

- 本番で質問を送り、Langfuse に届くことを確かめた（トレース 1 本・6 件、環境は `production`、取り出した条 8 件、回答のトークン数と費用あり。埋め込みの費用は単価が登録されていないので空）
- main に入れて本番に出した。Terraform で `LANGFUSE_SECRET_KEY` の入れ物を作り、値を入れてから `langfuse_public_key` を設定して apply した（入れたキーで Langfuse の API に認証できることは確認済み。公開キーは `pk-lf-` ではなくプロジェクトの id の形）
- チャットの検索と回答を Langfuse（クラウド版・日本リージョン）に記録するようにした（ADR-0016）。`src/lib/langfuse/`（Sentry とは別の TracerProvider、`withChatTrace` で質問 1 回を 1 本のトレースに、メールアドレスのマスク）。`infra/` に `LANGFUSE_SECRET_KEY` の入れ物と `langfuse_public_key` を足した（apply はまだ）
- 分かったこと：Langfuse の `mask` は ai-sdk v7 の入出力（`gen_ai.input.messages` など）に効かない。`propagateAttributes` を観測の外で呼ぶと、動いている Sentry の span に id が付く。どちらもテストで押さえた
- 手元では、Sentry と同じプロセスで出口が分かれること、ローカルの受け口に届く中身（認証つきの POST、id あり・メールアドレスなし）、キーなしで何も送らないことを確かめた。実際の Langfuse と、ログインしてのチャットでの確認はキー待ち

### 2026-12-11（Terraform）

- `infra/` に Terraform を足し、手で作った Google Cloud のもの（API・Artifact Registry・SA と権限・WIF・シークレットの入れ物・Cloud Run の設定）を import で取り込んだ（27 件、変更 0）。tfstate は `gs://fde-school-517206-tfstate`（ADR-0015）

### 2026-12-11（GitHub Actions）

- `.github/workflows/deploy.yml` を足した：main への push で check（biome ci・typecheck・test）→ linux/amd64 のイメージを `helpchat:<SHA>` で push → `deploy-cloudrun` でイメージだけを替える → `/login` を確かめる（ADR-0014）
- Google Cloud に Workload Identity のプール `github`・プロバイダ `github-oidc`（リポジトリ ID と main で絞る）と、権限を絞ったサービスアカウント `github-deploy` を作った。JSON のキーは作っていない

### 2026-12-11（Vertex AI）

- 回答と埋め込みを社内のキー中継から Vertex AI（`@ai-sdk/google-vertex`、`global`）に移した（ADR-0013）。`GOOGLE_VERTEX_PROJECT`・`GOOGLE_VERTEX_LOCATION` を使い、`GEMINI_API_KEY`・`GOOGLE_GEMINI_BASE_URL` は使わない。`helpchat-run` に `roles/aiplatform.user` を付け、Vertex AI の API を有効にした
- 東京は 404 で `global` だけ通った。埋め込みは中継と Vertex でコサイン類似度 0.995〜1.000 だったので取り込み直さない
- `pnpm add` が公開から日の浅い版を `minimumReleaseAgeExclude` に自動で足したので戻し、待機期間を満たす版（5.0.155）を入れた。`@ai-sdk/google` は型だけに使い、版を 4.0.133 にそろえた
- RAG の評価は途中で止めた（結果は ADR-0013 の「影響」）。RUNBOOK の費用に Vertex AI の単価を入れた（Gemini 約 9,000 円/月）

### 2026-12-09（Cloud Run ＋ Secret Manager）

- プロジェクト fde-school-517206 に請求先を紐付けた（請求先アカウントは 5 件が上限で、使っていない gen-lang-client-0772960571（直近 30 日の利用 0 件）の紐付けを外した）。Cloud Run・Secret Manager・Artifact Registry・IAM を有効にした
- Artifact Registry（asia-northeast1/app）、専用のサービスアカウント helpchat-run（シークレットを読む権限だけ）、シークレット 5 つを作り、Cloud Run `helpchat` に公開した（ADR-0012、手順と作ったものは docs/RUNBOOK.md）
- 直したもの：standalone では `request.url` が `https://0.0.0.0:8080/...` になり、Google ログインの後に 0.0.0.0 へ戻されていた。/auth/callback の戻り先を相対パスにし、テストを足した（proxy.ts のリダイレクトは Next.js が相対パスに直すので問題なし）
- Stripe（サンドボックス）に本番の URL への Webhook を作り、署名の秘密を Secret Manager に入れた。署名つきのダミーのイベントで 200、署名違いで 400 を確かめた
- 本番の URL でユーザーがログイン → 質問 → 履歴を確かめた（/api/chat は 200。社内のキー中継に Cloud Run から届く）
- つまずき：OrbStack の `docker` が buildx プラグインを見つけられず `--platform` が通らない（`docker-buildx` を直接呼んだ）

### 2026-12-09（Docker のイメージ）

- Google Cloud への移行の 1 歩目。`next.config.ts` に `output: "standalone"` を足し、`Dockerfile`（deps → builder → runner の 3 段、node:26-slim、`node` ユーザー、ポート 8080）と `.dockerignore` を作った（ADR-0011）
- 手元（OrbStack）で `docker buildx build` → `docker run --env-file .env.local` し、/login が 200・/ が /login へ 307・未ログインの /api/chat が 401・CSS が 200 を確かめた。イメージは約 440MB
- つまずき：Node 26 のイメージには corepack が無い（`npm install -g pnpm@<版>` にした）。`--mount` を使うので旧ビルダー（`docker build` で buildx が無い環境）では通らない
- 未確認：コンテナでの Google ログインとチャット（Supabase の Redirect URLs に `http://localhost:8080/auth/callback` が要る）

### 2026-12-09（運用手順書）

- docs/RUNBOOK.md を作った：体制、目標（稼働率 月 99.5%・平日 9〜18 時、障害の重さ S1〜S3 と初動）、依存サービスと止まったときの症状、監視（Sentry のアラート・Uptime Monitor）、障害対応の手順と症状ごとの切り分け、リリースの手順、定期の作業、案内文・障害の記録のひな形、月の費用の見積もり
- 未決定：本番の置き場所（Vercel を前提に書いた。決めたら ADR）、担当と通知先（`（未定）` の欄）、社内のキー中継の単価。死活監視は `/login` で代用しており、DB と中継まで見る `/api/health` は無い

### 2026-12-09（Sentry でエラーの監視）

- PRD のスコープ外（外部サービス）に Sentry を加えた（ユーザーと合意。サーバー＋ブラウザ、エラー＋トレース 10%、リプレイなし。ADR-0010）
- `@sentry/nextjs` 11.24：`src/instrumentation.ts`（Node・Edge と onRequestError）、`src/instrumentation-client.ts`（ブラウザ。`tunnel: true`）、`src/lib/sentry/`（共通の設定・個人情報の消去・`serveTunnelIntegration`）、`app/global-error.tsx`
- v11 の変更点：`withSentryConfig` は `@sentry/nextjs/config` から import する。`sendDefaultPii` は無く `dataCollection` で項目ごとに決める。トレースは span ごとに送られ、`beforeSendTransaction` は呼ばれない（`beforeSendSpan` を使う）。tunnel は `tunnelRoute` ではなく、ブラウザの `tunnel: true` とサーバーの `serveTunnelIntegration()`
- DSN だけは `NEXT_PUBLIC_SENTRY_DSN`（`src/env.public.ts` で読む。唯一の例外）。`console.error` していた所は `reportError(<場所>, error)` に置き換えた
- 手元の偽の受け口に DSN を向けて確認：ログインしていなくても tunnel が届く（proxy.ts より前で受ける）、Cookie は転送されない、ブラウザ・サーバー・描画のエラーが届き、メールアドレス・本文・Cookie は消えている。**本物の Sentry での確認はまだ**（DSN が要る）

### 2026-12-09（Stripe の設定スクリプト）

- `pnpm stripe:setup`（Stripe CLI でテストモードに Price・Customer Portal を作り、.env.local に `STRIPE_PRICE_ID`・`STRIPE_WEBHOOK_SECRET` を書く。何度実行しても増やさない。live のキーなら止まる）と `pnpm stripe:listen` を足した
- 新しい Stripe CLI（1.56）は `stripe listen` に `--events` が必須だった。`stripe:listen` と `stripe:setup`（`--print-secret`）に、Webhook で扱うイベント（`STRIPE_WEBHOOK_EVENTS`）を渡すようにした
- 単体テストは純粋関数（キーの判定・金額・.env の書き換え）だけ。**スクリプトを実際の Stripe で実行するのはまだ**（Stripe CLI にログインしていない。ユーザーが実行する）

### 2026-12-08（Lv.6 プランと質問回数）

- PRD に Lv.6 を足した（Stripe はスコープ外だったので、ユーザーと合意してから。ADR-0009）。月額・日本時間 0 時で区切る・受け付けた時点で数える、をユーザーと決めた
- マイグレーション 20261208000000：`subscriptions`・`daily_usage` と関数 `usage_today`・`consume_question`（確認と加算を 1 つの文で）・`get_question_usage`
- `src/features/billing/`：プランの判定・回数（billing-store）・Checkout と Customer Portal の Server Action・Webhook の処理、`/plan` の画面と入力欄の下の「今日あと○回」
- `/api/chat` は回数を数えてから発言を保存する（上限なら 429 `quota_exceeded`）。`/api/stripe/webhook` は署名を確かめ、顧客の契約を Stripe から読み直して写す。proxy.ts は Webhook だけ通す
- テストを足した（404 件が通る）。実際の Stripe・DB での確認はまだ（キーとマイグレーションの適用が要る）

### 2026-12-07（Google ログイン）

- やったこと：Supabase Auth の Google ログインを入れた（`@supabase/ssr`）。proxy.ts がセッションを確かめ・更新し、未ログインを /login（API は 401 `unauthenticated`）に振り分ける。ログインの開始は Server Action、戻りは /auth/callback で、どちらもサーバーだけで扱う（`NEXT_PUBLIC_` は使わない）。`ALLOWED_EMAIL_DOMAINS` のドメインだけを通す（callback・proxy・`getCurrentUser` の 3 か所）。`conversations.user_id` を足し、chat-store の読み書き・一覧を本人で絞り、`save_message` は持ち主の違う会話への書き込みを DB で断る。別の人の会話は 404。ヘッダーにログアウト。
- 決めたこと：[ADR-0008](decisions/0008-google-login-supabase-auth.md)。会話はユーザーごと、許可するドメインだけ、既存の会話は残して非表示、`@supabase/ssr` の追加（どれもユーザーの判断）。DB は今までどおり secret key ＋ サーバーでの絞り込みで、RLS ポリシーは作らない。
- 注意：`getCurrentUser` の `catch` で `cookies()` の事前描画の中断まで握りつぶすと、ビルドでエラーのログが出た。`unstable_rethrow` で Next.js 自身のエラーを投げ直して直した。
- 確認：単体テスト（ドメインの判定・callback・proxy・route の 401 と 404・chat-store の絞り込み）。画面（モバイル幅）で、未ログインで / を開くと /login に移る、/api/chat は 401、ボタンを押すと（キーが無いので）「ログインできませんでした」の案内、/auth/callback?error=... も同じ案内、?error=domain の案内、知らない error の値は無視。**実際の Google でのログインと、ログイン後の画面は未確認**（Supabase の設定とキーが無いため。TASKS の「ユーザーの対応待ち」）。

### 2026-12-04（オントロジーで検索を広げる）

- やったこと：オントロジーを作り（src/features/ontology/、knowledge/ontology/）、ベクトル検索の上位 5 件をグラフで広げる `retrieveWithOntology` を足して、チャット（/api/chat）をそれに替えた。条の参照・用語の定義・版・適用範囲は資料から機械的に取り出し、組織規程・職務権限規程の表は JSON に書き起こした（`pnpm rag:ontology` で graph.generated.json に）。グラフは旧版の差し替え、用語の定義・適用範囲・代理の決まり・参照先の条の追加（最大 5 件）、所属長・兼務・職位・担当役員・承認者の段階と格上げを解いた事実（最大 15 行）に使う。評価に `--retriever` と `--count` を足した。
- 決めたこと：[ADR-0007](decisions/0007-ontology-graph-expansion.md)。作り方はルール＋確認済み JSON、使い方はグラフで検索を広げる（AI の呼び出しは 1 回のまま）。どちらもユーザーの判断。
- 結果（AI 採点の正解。回答・採点とも gemini-4-hydrogen）：
  - ontology（eval/results/2026-12-04-ontology.md。レビューの修正後に測り直したもの）：難しい問い 26/26、元の問い 28/33、全体 54/59（不正解は 0、残りはすべて一部正解）。プロンプトの資料は平均 2,472 文字。修正前の実行では元の問いが 30/33 で、元の問いの差（Q016・Q018・Q032 など）は実行ごとの揺れの範囲
  - 対照の naive-k10（上位 10 件。2026-12-04-naive-k10.md）：難しい問い 21/26、元の問い 31/33、全体 52/59。平均 3,577 文字
  - 基準の naive-v2：難しい問い 18/26、元の問い 27/33、全体 45/59
  - 「検索：根拠をすべて」は ontology では事実の根拠の条も数えるので、素朴な RAG と同じものとして比べない（eval/README.md）
  - 文脈を増やすだけでも Q007・Q030・Q039・Q040・Q045 は解けた。オントロジーでだけ解けたのは、兼務・課の無い部・氏名をたどる multi_hop（Q035・Q036・Q037）と、帰省先の Wi-Fi の条件（Q048）。残る一部正解（Q012・Q022・Q028）は、検索で根拠は取れているが回答が条件を書き漏らすもの
- レビュー（`/code-review medium`）の指摘を直した：課のある部で課が分からないのに所属長を部長として格上げしていた、「人事部長」の中の部署名を質問した人の所属にしていた、旧版と重なるとチャットに入る条が 5 件未満になっていた（多めに取って今の版にそろえる）、部の長の段階の格上げ、「〇〇規程の第N条」の参照、グラフの読み込みを初回に遅らせた（壊れていても資料なしで答える）。
- 確認：画面（モバイル幅）で「営業推進課の社員が15万円の経費を出したら誰が承認する？」→ 所属長は橋本 和也、部長の段階は格上げして担当役員の遠藤 康弘、根拠に組織規程 第4条・第5条・第8条と職務権限規程 第3条・第6条。サーバーのエラーなし。

### 2026-12-04（評価を難しくする）

- やったこと：規程を4本（組織規程・職務権限規程・給与規程・情報セキュリティ規程）と、就業規則の旧版（3.1版、knowledge/archive/）を足した（131 チャンク）。質問集に関係をたどる問いを 26 問（Q034〜Q059、6 分類：multi_hop・role_resolution・version_conflict・aggregation・conditional_chain・conflict_detection）足した。給与規程が入ったので Q009 は答えられる問い（cross_document）に変えた。評価スクリプトに AI 採点（正解・一部正解・不正解と理由、thinkingLevel medium、`--judge-model`・`--no-judge`）と、元の問い・難しい問いの集計行を足した。引用の判定に使う文書名は knowledge/ から作るようにした。
- 決めたこと：AI 採点は回答と同じ中継の Gemini で行い、語句の一致も残す（eval/README.md）。採点の基準は「結論と、それに欠かせない値・条件」。途中の説明や補足が無いことは減点しない（最初の実行で、正しい答えが説明不足で一部正解にされたため直した）。
- 結果（eval/results/2026-12-04-naive-v2.md）：難しい問いは、根拠をすべて検索できたのが 13/26（元の問いは 29/31）、AI 採点の正解が 18/26（元の問いは 27/33）。弱いのは、役職者の表や兼務までたどれない multi_hop（2/5）、役職を職位に変換できない role_resolution（3/5）、旧版の値を「施行日による」と並べてしまう version_conflict（3/5。元の問いの Q015 も旧版の 15時を併記した）。aggregation は検索で根拠を集めきれない（すべて取れたのは 1/3）。同じ設定でも実行ごとに 1〜2 問は判定が揺れる（Q039 が一部正解と不正解の間で変わった）。
- レビュー（`/code-review medium`）の指摘を直した：Q051 の想定回答が frontmatter にしか無い事実を求めていた、在宅勤務の上限超えの承認者が規程どうしで食い違っていた、旧版の引用名が今の版と同じだった（旧版の題名を「就業規則 3.1版」に）。旧版が本番のチャットの回答にも混ざる点は、ユーザーの判断でチャットの検索から除いた（評価には残す）。
- 確認：画面（モバイル幅）で「在宅勤務が3日だけ」→ 給与規程 第9条を根拠に「支給されない」と回答。

### 2026-12-04（回答を Gemini に）

- やったこと：回答のモデルを OpenRouter から Gemini（`gemini-4-hydrogen`、thinkingLevel low、埋め込みと同じ社内のキー中継）に替え、`@openrouter/ai-sdk-provider` と `OPENROUTER_*` を外した。プロバイダは src/lib/gemini.ts、回答のモデルと設定は src/features/chat/model.ts（チャットと評価で共用）。
- 決めたこと：[ADR-0006](decisions/0006-gemini-chat-model.md)。ADR-0002 の OpenRouter の部分を置き換えた。
- 結果（eval/results/2026-12-04-naive-gemini.md）：検索は前と同じ 29/31。回答の語句一致は 28/32（Nemotron では 25/32）。目で見ると誤りは検索で落ちた Q007・Q030 だけで、Q013・Q024・Q026 は言い換えによる ×（正しい）。
- 確認：画面（モバイル幅）で「経費の締め日」→ 第5条・第6条の根拠付きで回答。

### 2026-12-04（Lv.4 素朴な RAG）

- やったこと：knowledge/ を見出しごとに 63 チャンクに分け、Gemini Embedding 2（社内のキー中継経由、1536 次元）で埋め込んで Supabase pgvector（knowledge_chunks）に入れた（`pnpm rag:ingest`）。/api/chat は最新の発言で上位 5 件を検索し、引用名付きでプロンプトに入れる。検索の失敗・5 秒超えは資料なしで答える。評価スクリプト `pnpm eval:rag` を作った。マイグレーションは本番に適用済み。
- 決めたこと：[ADR-0005](decisions/0005-naive-rag-gemini-pgvector.md)。tsx と `@ai-sdk/google` を追加。
- 結果（eval/results/2026-12-04-naive.md）：検索は根拠をすべて取れたのが 29/31。落ちたのは定義を別の文書にたどる Q007 と、対象外の人の Q030 で、どちらも意味の近さだけでは届かない（オントロジーで試す対象）。回答の語句一致は 25/32。目で見ると Q008・Q026 は言い換えによる ×（正しい）で、実際の誤りは Q001（申請期限を書かない）・Q016（公衆Wi-Fi に触れない）・Q018（レシートの例外を書かない）・Q007・Q030。
- レビュー（`/code-review medium`）の指摘 6 件を直した：検索の時間切れ、評価の検索のやり直し、同じ日の結果の上書き、引用の判定に文書名を含める、CRLF、docs のずれ。
- 確認：画面（モバイル幅）で「3月の経費の締め切り」→ 第6条の特例と根拠付きで回答、「健康診断」→ 資料に無いことと問い合わせ先を案内。

### 2026-12-04（RAG の評価用の質問集）

- やったこと：eval/rag/questions.json に評価用の質問を 33 問（10 分類：単純・条件・例外・文書またぎ・定義・古い前提・資料に無い・対象外の人・あいまい・関係ない）作った。各問に想定回答・採点用の語句・根拠の条・案内先を持たせた。eval/rag/questions.test.ts で形式と根拠の実在を確かめる（AI は呼ばない）。
- 決めたこと：評価用データはアプリと社内資料から分けて eval/ に置く（RAG の取り込み対象に入れない）。採点は RAG の実装と一緒に作る（eval/README.md）。

### 2026-12-04（RAG の準備）

- やったこと：RAG で参照する架空の社内資料を作った。knowledge/policies/就業規則.md（勤務時間・在宅勤務・休暇）、knowledge/policies/経費規程.md（締め日・上限額・領収書）、knowledge/faq/社内FAQ.md（パスワード・社内Wi-Fi・会議室）。書き方の決まりとオントロジーの叩き台は knowledge/README.md。
- 決めたこと：資料は docs/ ではなく knowledge/ に Markdown + frontmatter で置き、見出しの条番号・FAQ番号をチャンクと引用の単位にする（[ADR-0004](decisions/0004-knowledge-source-format.md)）。
- 注意：システムプロンプトはまだ「社内規程の実際の内容を知らない」前提のまま。RAG を入れるときに直す。

### 2026-12-04（Lv.3）

- やったこと：会話の履歴を Supabase に保存するようにした。`conversations` / `messages` テーブル（supabase/migrations、docs/DATA_MODEL.md）、サーバー専用のクライアント（src/lib/supabase.ts）と保存・読み込み（src/features/chat/chat-store.ts）。/ は会話 ID を採番して /c/[id] へ移り、/c/[id] は保存した会話を続きから表示し、/conversations は一覧を出す。クライアントは新しい発言 1 件だけを送り、サーバーが過去の発言を DB から読む。保存の失敗は `storage` の案内を出す。
- 決めたこと：Supabase にはサーバーから secret key でだけアクセスし、RLS は有効・ポリシーなし。ログインが無いので全員共通。Mastra は入れない（[ADR-0003](decisions/0003-supabase-conversation-history.md)）。
- レビュー（`/code-review medium`）の指摘を直した：題名の切り詰めで絵文字を壊さない、発言の主キーを `(conversation_id, id)` に、文字だけ・2000 文字以内の発言だけを受け付ける、保存済みの発言は 1 件ずつ検証、AI に渡す直近分だけを読む、会話と発言を `save_message` で 1 トランザクションに、一覧の先読みを止める、nav の名前の重複、store のテスト。
- 確認：単体テスト（route は MockLanguageModelV4 と store のモック、store は Supabase クライアントのモック）。画面は PostgREST をまねた使い捨てのサーバーと実際の OpenRouter で、送信 → リロードで復元 → 続きの質問で前の会話を踏まえる → 一覧 → 新しい会話（毎回別の ID）をモバイル幅で確認した。

### 2026-12-03（運用）

- 決めたこと：main にマージする直前に、変更の種類に応じて `/code-review` を行う（docs/WORKFLOW.md の「コードレビュー」）。
- 残課題：Lv.2（AI 接続）はレビューせずに main に入り push 済み。後から `/code-review` をかけて、指摘は修正用ブランチで直す。

### 2026-12-03（Lv.2）

- やったこと：ai-sdk（`ai`・`@ai-sdk/react`）と `@openrouter/ai-sdk-provider` で /api/chat を作り、返事をストリーミングで表示するようにした。返事の途中は送信できない。401・429・通信エラーは日本語の案内を出し、エラーの中身は出さない。システムプロンプトは src/features/chat/prompt.ts（当初は lib フォルダに置いたが、チャット専用なので機能フォルダへ移した）、環境変数は src/env.ts。
- 決めたこと：Mastra は入れず ai-sdk だけで作る。RAG・ツール・ワークフロー・記憶が必要になったら検討する（[ADR-0002](decisions/0002-ai-sdk-openrouter.md)）。
- 確認：ダミーのキーで OpenRouter の実際の 401 が日本語の案内になり、レスポンスにエラーの中身が出ないことを画面で確認した（モバイル幅）。

### 2026-12-03

- やったこと：create-next-app の雛形を pnpm に移し、ESLint を Biome に置き換え、`src/` 構成にした。Vitest + Testing Library、lefthook（Biome・型・secretlint・関連テスト・check-perf・check-docs・commitlint）を導入。Lv.1 のチャット画面（src/features/chat/）とテストを作成。
- 決めたこと：Lv.1 はフロントだけで、DB・認証・Sentry などのバックエンド系は入れない（[ADR-0001](decisions/0001-frontend-only-lv1.md)）。
- 残課題：E2E（Playwright）は未導入。
