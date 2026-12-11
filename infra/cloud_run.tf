# 本番のサービス（ADR-0012）。動かすイメージは GitHub Actions が差し替えるので Terraform は見ない（ignore_changes）
locals {
  plain_env = merge(
    {
      SUPABASE_URL           = var.supabase_url
      ALLOWED_EMAIL_DOMAINS  = var.allowed_email_domains
      STRIPE_PRICE_ID        = var.stripe_price_id
      GOOGLE_VERTEX_PROJECT  = local.project_id
      GOOGLE_VERTEX_LOCATION = "global"
    },
    # 公開キーが空なら Langfuse に何も送らない（ADR-0016）。送り先は既定の日本リージョン
    var.langfuse_public_key == "" ? {} : { LANGFUSE_PUBLIC_KEY = var.langfuse_public_key },
  )

  # Cloud Run に渡すシークレット。LANGFUSE_SECRET_KEY は、公開キーを設定したときだけ渡す
  # （値の入っていないシークレットを参照すると、新しいリビジョンが起動できない。
  #   入れ物を作る → 値を入れる → 公開キーを設定する、の順に進める。docs/RUNBOOK.md）
  mounted_secret_names = (
    var.langfuse_public_key == ""
    ? setsubtract(local.secret_names, ["LANGFUSE_SECRET_KEY"])
    : local.secret_names
  )
}

resource "google_cloud_run_v2_service" "helpchat" {
  name                = local.service_name
  location            = local.region
  ingress             = "INGRESS_TRAFFIC_ALL"
  deletion_protection = true

  template {
    service_account                  = google_service_account.helpchat_run.email
    timeout                          = "300s"
    max_instance_request_concurrency = 80

    scaling {
      min_instance_count = 0
      max_instance_count = 2
    }

    containers {
      # 最初の作成のときだけ使う。以後は GitHub Actions が出したイメージのまま
      image = "${local.region}-docker.pkg.dev/${local.project_id}/app/helpchat:latest"

      ports {
        name           = "http1"
        container_port = 8080
      }

      resources {
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
        cpu_idle          = true
        startup_cpu_boost = true
      }

      dynamic "env" {
        for_each = local.plain_env
        content {
          name  = env.key
          value = env.value
        }
      }

      dynamic "env" {
        for_each = local.mounted_secret_names
        content {
          name = env.value
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.app[env.value].secret_id
              version = "latest"
            }
          }
        }
      }
    }
  }

  lifecycle {
    ignore_changes = [
      template[0].containers[0].image,
      template[0].labels, # commit-sha・managed-by は GitHub Actions が付ける
      traffic,            # 障害のときの切り戻し（gcloud run services update-traffic）を apply で戻さない
      client,
      client_version,
    ]
  }

  depends_on = [google_secret_manager_secret_iam_member.helpchat_run]
}

# 誰でも URL を開ける。社員かどうかはアプリの Google ログインで確かめる（ADR-0008・ADR-0012）
resource "google_cloud_run_v2_service_iam_member" "public_invoker" {
  location = google_cloud_run_v2_service.helpchat.location
  name     = google_cloud_run_v2_service.helpchat.name
  role     = "roles/run.invoker"
  member   = "allUsers"
}

output "service_url" {
  value = google_cloud_run_v2_service.helpchat.uri
}
