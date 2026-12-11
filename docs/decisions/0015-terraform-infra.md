# ADR-0015: Google Cloud の土台を Terraform で持つ（infra/）

- 日付：2026-12-11
- 状態：承認

## 背景

Cloud Run・Secret Manager・Artifact Registry・サービスアカウントと権限・Workload Identity Federation（ADR-0012〜0014）を、すべて手で `gcloud` を打って作っていた。作り直しの手順は RUNBOOK の「最初に作ったもの」に文章で残していたが、権限の組み合わせを間違えやすく、誰がいつ何を変えたかを追えない。設定を差分でレビューし、作り直せるようにしたい。

## 決定

- **Terraform**（`hashicorp/google` プロバイダ `~> 8.12`、Terraform 1.17 以上）で `infra/` に書く。
- **Terraform で持つもの**：
  - 使う API の有効化（`disable_on_destroy = false`）
  - Artifact Registry の `app`
  - サービスアカウント `helpchat-run`・`github-deploy` と、その権限のすべて（シークレットを読む、Vertex AI、WIF、push、デプロイ、actAs）
  - Workload Identity のプール `github`・プロバイダ `github-oidc`
  - Secret Manager のシークレットの**入れ物**（4 つ）
  - Cloud Run の `helpchat` の設定（台数・CPU・メモリ・環境変数・シークレットの渡し方・サービスアカウント）と、誰でも開ける権限（`allUsers` の `run.invoker`）
- **Terraform で持たないもの**：
  - **シークレットの値（版）**。tfstate に平文で残るため。今までどおり `gcloud secrets versions add` で入れる（docs/RUNBOOK.md の「キーを替える」）。
  - **Cloud Run で動かすイメージ**。GitHub Actions が毎回差し替える（ADR-0014）。`lifecycle.ignore_changes` でイメージと `template.labels`（`commit-sha`・`managed-by`）を無視する。
  - tfstate を置く GCS バケット `fde-school-517206-tfstate`（鶏と卵になるので `gcloud` で作った。非公開・版管理あり）。
  - Supabase・Stripe・Sentry 側の設定（それぞれの管理画面のまま）。
- **tfstate**：GCS バケット `fde-school-517206-tfstate` の `helpchat/`。値（シークレット）を持たせないので、tfstate に秘密は入らない。
- **公開リポジトリに載せない値**：`SUPABASE_URL`・`ALLOWED_EMAIL_DOMAINS`・`STRIPE_PRICE_ID` は秘密ではないが、`infra/terraform.tfvars`（コミットしない）に書く。例は `infra/terraform.tfvars.example`。
- **apply は手元からだけ**行う（プロジェクトの権限があるアカウントの ADC で）。GitHub Actions からは実行しない（デプロイ用のサービスアカウントに権限の変更をさせないため）。
- 既存のものは作り直さず `infra/imports.tf` の `import` ブロックで取り込んだ（取り込みの plan は 27 件の import、変更 0 件）。

## 検討した選択肢

- 案A：今までどおり手で `gcloud`。この規模なら回るが、権限の変更が追えず、作り直しは文章の手順頼み。
- 案B（採用）：Terraform。設定を PR の差分で見られ、`plan` で変更を確かめてから入れられる。情報が多く、教材としても一般的。
- 案C：OpenTofu。Terraform とほぼ同じだが、このマシンで手に入れやすく情報の多い Terraform にした。
- 案D：Pulumi（TypeScript）。アプリと同じ言語で書けるが、道具が重く、Google Cloud の例が Terraform より少ない。
- シークレットの値も Terraform に持たせる案：tfstate に平文で残る。採用しない。
- Cloud Run のイメージも Terraform で持つ案：GitHub Actions のデプロイのたびに Terraform と食い違う。採用しない。

## 理由・トレードオフ

- 道具が 1 つ増え、Terraform の読み書きと tfstate の扱いを覚える必要がある。その代わり、権限の付け外しが差分として残る。
- `gcloud` で直接設定を変えると、次の `terraform plan` で差分（戻す変更）として出る。**Terraform で持つものは `gcloud` で変えない**。
- Cloud Run の設定（環境変数など）を Terraform で変えると新しいリビジョンが出る。そのときのイメージは、いま動いているもの（ignore_changes のため）。

## 影響

- Cloud Run の環境変数・シークレットの渡し方・台数などを変えるときは `infra/cloud_run.tf`（値は `terraform.tfvars`）を直し、`terraform plan` → `terraform apply` で入れる。`gcloud run services update --update-env-vars` は使わない。
- 新しいシークレットは `infra/locals.tf` の `secret_names` に足して apply（入れ物・読む権限・環境変数が一緒にできる）し、その後 `gcloud secrets versions add` で値を入れて、もう一度新しいリビジョンを出す。
- 権限・サービスアカウント・API を足すときも `infra/` に書く。
- `infra/.terraform.lock.hcl` はコミットする（プロバイダの版を固定する）。`infra/terraform.tfvars`・`.terraform/`・`*.tfplan` はコミットしない。
- 古いシークレット `GEMINI_API_KEY`（ADR-0013 で不要になった）は Terraform で持たない。消すかどうかは別に決める。
