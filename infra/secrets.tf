# シークレットの入れ物と、helpchat-run が読む権限（ADR-0012）。値（版）は Terraform で扱わない
resource "google_secret_manager_secret" "app" {
  for_each = local.secret_names

  secret_id = each.value
  replication {
    auto {}
  }
}

resource "google_secret_manager_secret_iam_member" "helpchat_run" {
  for_each = local.secret_names

  secret_id = google_secret_manager_secret.app[each.value].id
  role      = "roles/secretmanager.secretAccessor"
  member    = google_service_account.helpchat_run.member
}
