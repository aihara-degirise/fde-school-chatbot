# イメージの置き場（ADR-0012）
resource "google_artifact_registry_repository" "app" {
  location      = local.region
  repository_id = "app"
  description   = "社内ヘルプチャットのイメージ"
  format        = "DOCKER"
}
