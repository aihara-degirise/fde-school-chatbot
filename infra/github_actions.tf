# GitHub Actions からキーなしで入る（Workload Identity Federation。ADR-0014）
resource "google_iam_workload_identity_pool" "github" {
  workload_identity_pool_id = "github"
  display_name              = "GitHub Actions"
}

resource "google_iam_workload_identity_pool_provider" "github_oidc" {
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "github-oidc"

  attribute_mapping = {
    "google.subject"          = "assertion.sub"
    "attribute.repository"    = "assertion.repository"
    "attribute.repository_id" = "assertion.repository_id"
    "attribute.ref"           = "assertion.ref"
  }
  # このリポジトリの main だけ（フォーク・他のブランチからは入れない）
  attribute_condition = "assertion.repository_id == '${local.github_repository_id}' && assertion.ref == 'refs/heads/main'"

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
}

# プール（このリポジトリ）から github-deploy になれる
resource "google_service_account_iam_member" "github_deploy_wif" {
  service_account_id = google_service_account.github_deploy.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repository_id/${local.github_repository_id}"
}

# イメージを push する（app リポジトリだけ）
resource "google_artifact_registry_repository_iam_member" "github_deploy_writer" {
  location   = google_artifact_registry_repository.app.location
  repository = google_artifact_registry_repository.app.name
  role       = "roles/artifactregistry.writer"
  member     = google_service_account.github_deploy.member
}

# helpchat に新しいリビジョンを出す（このサービスだけ）
resource "google_cloud_run_v2_service_iam_member" "github_deploy_developer" {
  location = google_cloud_run_v2_service.helpchat.location
  name     = google_cloud_run_v2_service.helpchat.name
  role     = "roles/run.developer"
  member   = google_service_account.github_deploy.member
}

# helpchat-run として動くリビジョンを出す
resource "google_service_account_iam_member" "github_deploy_act_as_run" {
  service_account_id = google_service_account.helpchat_run.name
  role               = "roles/iam.serviceAccountUser"
  member             = google_service_account.github_deploy.member
}
