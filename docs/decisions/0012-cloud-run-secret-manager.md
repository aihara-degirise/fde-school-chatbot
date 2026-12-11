# ADR-0012: 本番は Google Cloud の Cloud Run に置き、キーは Secret Manager から渡す

- 日付：2026-12-09
- 状態：承認（Cloud Run の設定とシークレットの入れ物を `gcloud` で作る部分は、ADR-0015 で Terraform に移した）

## 背景

本番の置き場所を決めていなかった（RUNBOOK は Vercel を仮の前提にしていた）。Google Cloud に寄せて、この後に AI を Vertex AI に移し（サービスアカウントで動かしてキーを無くす）、GitHub Actions から自動で公開する計画にした。コンテナの作り方は ADR-0011 で決めた。この ADR は置き場所とキーの渡し方を決める。

## 決定

- **置き場所**：Cloud Run（プロジェクト `fde-school-517206`、リージョン `asia-northeast1`（東京）、サービス名 `helpchat`）。
  - 誰でも URL を開ける（`--allow-unauthenticated`）。社員かどうかはアプリの Google ログインと許可するドメインで確かめる（ADR-0008）。
  - インスタンスは最小 0・最大 2、CPU 1・メモリ 512Mi。リクエストの間だけ CPU を割り当てる（既定）。
- **イメージの置き場**：Artifact Registry の `asia-northeast1-docker.pkg.dev/fde-school-517206/app/helpchat:<commit の短い hash>`。
- **実行するサービスアカウント**：専用の `helpchat-run@fde-school-517206.iam.gserviceaccount.com`。権限は下のシークレットそれぞれの `roles/secretmanager.secretAccessor` だけ（プロジェクト全体の権限は付けない）。既定の Compute のサービスアカウント（編集者の権限を持つ）は使わない。
- **キーの渡し方**：秘密の値は Secret Manager に置き、`gcloud run deploy --set-secrets` で環境変数として渡す。アプリは今までどおり `src/env.ts` で環境変数を読むので、コードは変えない。
  - シークレット（Secret Manager）：`SUPABASE_SECRET_KEY`・`SUPABASE_PUBLISHABLE_KEY`・`GEMINI_API_KEY`（ADR-0013 で不要になり消した）・`STRIPE_SECRET_KEY`・`STRIPE_WEBHOOK_SECRET`。シークレットの名前は環境変数の名前とそろえる。
  - 普通の環境変数（秘密ではない）：`SUPABASE_URL`・`ALLOWED_EMAIL_DOMAINS`・`GOOGLE_GEMINI_BASE_URL`（ADR-0013 で `GOOGLE_VERTEX_PROJECT`・`GOOGLE_VERTEX_LOCATION` に替えた）・`GEMINI_CHAT_MODEL`・`STRIPE_PRICE_ID`。
  - 版は `latest` を指す。Cloud Run はインスタンスの起動時に値を読むので、値を替えたら新しいリビジョンを出す（下の「影響」）。
- **イメージは linux/amd64 で作る**。Cloud Run は arm64 のイメージを動かせない。Apple シリコンの Mac で作るときは `--platform linux/amd64` を付ける。

## 検討した選択肢

- 案A：Vercel。Next.js との相性は最もよいが、Vertex AI をサービスアカウントで使う・Secret Manager でキーをまとめる、という Google Cloud に寄せる計画と合わない。
- 案B（採用）：Cloud Run。コンテナをそのまま動かせ、使った分だけの課金で、使われない時間は 0 台にできる。Secret Manager・Vertex AI・Artifact Registry と同じプロジェクトの権限で扱える。
- 案C：GKE・Compute Engine。社内のヘルプチャットの規模には運用の手間が大きすぎる。
- キーの渡し方の案：`--set-env-vars` で値を直に渡す。手軽だが、Cloud Run の設定画面と `gcloud run services describe` に平文で出る。採用しない。
- シークレットをファイルとしてマウントする案：アプリの読み方（環境変数）を変えることになる。採用しない。

## 理由・トレードオフ

- 最小 0 台なので、しばらく使われないと最初のリクエストでコンテナの起動を待つ（数秒）。社内の利用で困るなら最小 1 台にする（その分の費用がかかる）。
- `latest` を指すと、値を替えるだけでは動いているインスタンスに反映されない。その代わり、どの版で動いているかをリビジョンで追える。
- 専用のサービスアカウントにすると、Vertex AI に移るとき（ステップ③）に `roles/aiplatform.user` を足すだけで済む。

## 影響

- 公開の手順・シークレットを替える手順は docs/RUNBOOK.md の「リリースの手順」と「キーを替える」。main への push で GitHub Actions が出す（ADR-0014。手で出す手順は予備として残す）。
- シークレットの値を替えたら `gcloud secrets versions add <名前> --data-file=-` の後、新しいリビジョンを出す。設定が同じだとリビジョンが出ないことがあるので、`--update-labels rotated=<日時>` などで必ず設定を変える（docs/RUNBOOK.md の「キーを替える」）。
- 環境変数を足したら、秘密かどうかで `--set-secrets`（Secret Manager にも作り、サービスアカウントに読む権限を付ける）か `--set-env-vars` かを決める。`NEXT_PUBLIC_` の値はビルドの引数（ADR-0011）。
- Cloud Run の URL を、Supabase Auth の Redirect URLs（`<URL>/auth/callback`）と Stripe の Webhook の送り先（`<URL>/api/stripe/webhook`）に登録する。Stripe の Webhook は送り先ごとに作り（今はサンドボックスに Stripe CLI の `stripe webhook_endpoints create` で作った。ダッシュボードでもよい）、その署名の秘密を `STRIPE_WEBHOOK_SECRET` に入れる（`stripe listen` の値はローカル専用）。ライブモードに移るときは、`STRIPE_SECRET_KEY`・`STRIPE_PRICE_ID` と一緒に、ライブモードの Webhook と署名の秘密を作り直して新しいリビジョンを出す（サンドボックスの秘密のままだと Webhook がすべて 400 になる）。
- アプリの中で自分の URL を組み立てるときは `request.url` に頼らない。standalone では `HOSTNAME=0.0.0.0` で動くので、`request.url` がブラウザから見た URL にならない。
