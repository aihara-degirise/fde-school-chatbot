locals {
  project_id     = "fde-school-517206"
  project_number = "363066933195"
  region         = "asia-northeast1"
  service_name   = "helpchat"

  # GitHub のリポジトリ（aihara-degirise/fde-school-chatbot）の ID。名前ではなく ID で絞る（ADR-0014）
  github_repository_id = "1481466063"

  # Secret Manager の入れ物。値は Terraform に持たせない（tfstate に平文で残るため。gcloud secrets versions add で入れる）
  secret_names = toset([
    "SUPABASE_SECRET_KEY",
    "SUPABASE_PUBLISHABLE_KEY",
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
    "LANGFUSE_SECRET_KEY",
  ])
}
