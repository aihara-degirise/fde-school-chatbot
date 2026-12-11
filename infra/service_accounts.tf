# Cloud Run を動かすサービスアカウント（ADR-0012・ADR-0013）
resource "google_service_account" "helpchat_run" {
  account_id   = "helpchat-run"
  display_name = "社内ヘルプチャット（Cloud Run 実行用）"
}

# Vertex AI を呼ぶ（ADR-0013）
resource "google_project_iam_member" "helpchat_run_aiplatform" {
  project = local.project_id
  role    = "roles/aiplatform.user"
  member  = google_service_account.helpchat_run.member
}

# GitHub Actions がデプロイに使うサービスアカウント（ADR-0014）
resource "google_service_account" "github_deploy" {
  account_id   = "github-deploy"
  display_name = "GitHub Actions deploy"
}
