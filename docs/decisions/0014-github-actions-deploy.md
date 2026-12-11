# ADR-0014: main に入ったら GitHub Actions で Cloud Run に出す（Workload Identity Federation）

- 日付：2026-12-11
- 状態：承認

## 背景

本番（Cloud Run、ADR-0012）には手で `docker buildx build` → `docker push` → `gcloud run deploy` で出していた。手順を飛ばす・手元の未コミットの変更が入る・Apple シリコンで `--platform` を忘れる、といった誤りが起きうる。main に入ったものだけが、決まった手順で本番に出るようにしたい。GitHub のリポジトリは公開（public）なので、Google Cloud への入り方には特に気を付ける。

## 決定

- **ワークフロー**：`.github/workflows/deploy.yml`。main への push（マージ）と手動実行（workflow_dispatch）で動く。
  1. `check`：`pnpm install --frozen-lockfile --ignore-scripts` → `biome ci .` → `pnpm typecheck` → `pnpm test`
  2. `deploy`（`check` が通ったら）：linux/amd64 のイメージを作り、`asia-northeast1-docker.pkg.dev/fde-school-517206/app/helpchat:<commit の SHA>` に push → `deploy-cloudrun` で `helpchat` のイメージだけを替える → `/login` が 200 を返すかを確かめる
  - `concurrency: deploy-production` で、デプロイを重ねて走らせない（キャンセルもしない）。
  - イメージを作るときのキャッシュは GitHub Actions のキャッシュ（`type=gha`）。
- **Google Cloud への入り方**：Workload Identity Federation。JSON のキーは作らず、GitHub の Secrets にも置かない。
  - プール `github`・プロバイダ `github-oidc`（発行元 `https://token.actions.githubusercontent.com`）。
  - 条件：`assertion.repository_id == '1481466063' && assertion.ref == 'refs/heads/main'`。リポジトリ名ではなく ID で絞る（名前を変えた・消した後に同じ名前のリポジトリを作られても入れない）。フォークの PR・他のブランチからは入れない。
  - デプロイ専用のサービスアカウント `github-deploy@fde-school-517206.iam.gserviceaccount.com`。権限は必要な所だけに付ける：
    - Artifact Registry の `app` リポジトリの `roles/artifactregistry.writer`
    - Cloud Run の `helpchat` サービスの `roles/run.developer`
    - `helpchat-run` サービスアカウントの `roles/iam.serviceAccountUser`（`helpchat-run` として動くリビジョンを出すため）
    - プール（リポジトリ ID）から `github-deploy` への `roles/iam.workloadIdentityUser`
  - シークレット（Secret Manager）を読む権限は付けない。値はリビジョンの設定として `helpchat-run` が読む。
- **Action は commit の SHA で固定する**（横のコメントにタグ）。公開リポジトリで、タグの付け替えによる差し替えを防ぐため。上げるときは SHA とコメントを一緒に替える。
- **ビルド時の値**：`NEXT_PUBLIC_SENTRY_DSN` は GitHub のリポジトリの Variables から渡す（秘密ではない。ADR-0010）。Sentry へのソースマップの送信（`SENTRY_AUTH_TOKEN`）はまだ入れない。
- **自動にしないもの**：
  - マイグレーション（`pnpm supabase db push --remote`）。コードとの順番を間違えると壊れるので、**main にマージする前に**手で適用する（docs/RUNBOOK.md の「リリースの手順」）。
  - 環境変数・シークレットを足す・替えること。デプロイはイメージだけを替え、設定は前のリビジョンから引き継ぐ。Google Cloud 側の設定と権限は Terraform（ADR-0015）で手元から変える。

## 検討した選択肢

- 案A：サービスアカウントの JSON キーを GitHub の Secrets に置く。手軽だが、期限の無いキーが外に出る。漏れたら気づきにくい。採用しない。
- 案B（採用）：Workload Identity Federation。GitHub が発行する短命の OIDC トークンを交換して入る。キーの管理と替える作業が要らない。
- 案C：Cloud Build のトリガー（GitHub アプリの連携）。Google Cloud の中で完結するが、チェック（Biome・型・テスト）と公開が別の場所に分かれ、GitHub の画面で結果を追いにくい。採用しない。
- デプロイの前にチェックを走らせない案：lefthook が push の前にテストを走らせるが、`--no-verify` や GitHub の画面でのマージでは走らない。本番に出る前の最後の関門として残す。

## 理由・トレードオフ

- main に入ると数分で本番に出る。止めたいときは、マージの前に止めるか、出た後に一つ前のリビジョンに通信を戻す（docs/RUNBOOK.md の「暫定の対処で止血する」）。
- `run.developer` をサービス単位で付けたので、新しい Cloud Run のサービスを作るときは権限を足す必要がある。
- GitHub の environment `production` を使う。今は保護のルール（承認者・待ち時間）を付けていない。マージの後に人の承認を挟みたくなったら、GitHub の設定で environment に承認者を足す（ワークフローは変えなくてよい）。

## 影響

- リリースは「main にマージして push する」だけになる。手で出す手順は、Actions が使えないときの予備として docs/RUNBOOK.md に残す。
- マイグレーションを含む変更は、マージの前に `db push --remote` を済ませる。
- 新しい環境変数を足す変更は、マージの前に Cloud Run に入れておく（入れ忘れると、新しいリビジョンが起動しても機能が動かない）。
- ワークフローを変えるときも、Action は SHA で固定する。`permissions` は既定で `contents: read`、`id-token: write` は `deploy` のジョブだけに付ける。
