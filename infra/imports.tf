# 手で gcloud で作ったものを取り込む（作り直さない）。取り込みが済んだら消してよいが、作り直しの控えとして残す
import {
  to = google_project_service.this["run.googleapis.com"]
  id = "fde-school-517206/run.googleapis.com"
}

import {
  to = google_project_service.this["secretmanager.googleapis.com"]
  id = "fde-school-517206/secretmanager.googleapis.com"
}

import {
  to = google_project_service.this["artifactregistry.googleapis.com"]
  id = "fde-school-517206/artifactregistry.googleapis.com"
}

import {
  to = google_project_service.this["iam.googleapis.com"]
  id = "fde-school-517206/iam.googleapis.com"
}

import {
  to = google_project_service.this["iamcredentials.googleapis.com"]
  id = "fde-school-517206/iamcredentials.googleapis.com"
}

import {
  to = google_project_service.this["sts.googleapis.com"]
  id = "fde-school-517206/sts.googleapis.com"
}

import {
  to = google_project_service.this["aiplatform.googleapis.com"]
  id = "fde-school-517206/aiplatform.googleapis.com"
}

import {
  to = google_artifact_registry_repository.app
  id = "projects/fde-school-517206/locations/asia-northeast1/repositories/app"
}

import {
  to = google_service_account.helpchat_run
  id = "projects/fde-school-517206/serviceAccounts/helpchat-run@fde-school-517206.iam.gserviceaccount.com"
}

import {
  to = google_service_account.github_deploy
  id = "projects/fde-school-517206/serviceAccounts/github-deploy@fde-school-517206.iam.gserviceaccount.com"
}

import {
  to = google_project_iam_member.helpchat_run_aiplatform
  id = "fde-school-517206 roles/aiplatform.user serviceAccount:helpchat-run@fde-school-517206.iam.gserviceaccount.com"
}

import {
  to = google_secret_manager_secret.app["SUPABASE_SECRET_KEY"]
  id = "projects/fde-school-517206/secrets/SUPABASE_SECRET_KEY"
}

import {
  to = google_secret_manager_secret_iam_member.helpchat_run["SUPABASE_SECRET_KEY"]
  id = "projects/fde-school-517206/secrets/SUPABASE_SECRET_KEY roles/secretmanager.secretAccessor serviceAccount:helpchat-run@fde-school-517206.iam.gserviceaccount.com"
}

import {
  to = google_secret_manager_secret.app["SUPABASE_PUBLISHABLE_KEY"]
  id = "projects/fde-school-517206/secrets/SUPABASE_PUBLISHABLE_KEY"
}

import {
  to = google_secret_manager_secret_iam_member.helpchat_run["SUPABASE_PUBLISHABLE_KEY"]
  id = "projects/fde-school-517206/secrets/SUPABASE_PUBLISHABLE_KEY roles/secretmanager.secretAccessor serviceAccount:helpchat-run@fde-school-517206.iam.gserviceaccount.com"
}

import {
  to = google_secret_manager_secret.app["STRIPE_SECRET_KEY"]
  id = "projects/fde-school-517206/secrets/STRIPE_SECRET_KEY"
}

import {
  to = google_secret_manager_secret_iam_member.helpchat_run["STRIPE_SECRET_KEY"]
  id = "projects/fde-school-517206/secrets/STRIPE_SECRET_KEY roles/secretmanager.secretAccessor serviceAccount:helpchat-run@fde-school-517206.iam.gserviceaccount.com"
}

import {
  to = google_secret_manager_secret.app["STRIPE_WEBHOOK_SECRET"]
  id = "projects/fde-school-517206/secrets/STRIPE_WEBHOOK_SECRET"
}

import {
  to = google_secret_manager_secret_iam_member.helpchat_run["STRIPE_WEBHOOK_SECRET"]
  id = "projects/fde-school-517206/secrets/STRIPE_WEBHOOK_SECRET roles/secretmanager.secretAccessor serviceAccount:helpchat-run@fde-school-517206.iam.gserviceaccount.com"
}

import {
  to = google_iam_workload_identity_pool.github
  id = "projects/fde-school-517206/locations/global/workloadIdentityPools/github"
}

import {
  to = google_iam_workload_identity_pool_provider.github_oidc
  id = "projects/fde-school-517206/locations/global/workloadIdentityPools/github/providers/github-oidc"
}

import {
  to = google_service_account_iam_member.github_deploy_wif
  id = "projects/fde-school-517206/serviceAccounts/github-deploy@fde-school-517206.iam.gserviceaccount.com roles/iam.workloadIdentityUser principalSet://iam.googleapis.com/projects/363066933195/locations/global/workloadIdentityPools/github/attribute.repository_id/1481466063"
}

import {
  to = google_artifact_registry_repository_iam_member.github_deploy_writer
  id = "projects/fde-school-517206/locations/asia-northeast1/repositories/app roles/artifactregistry.writer serviceAccount:github-deploy@fde-school-517206.iam.gserviceaccount.com"
}

import {
  to = google_cloud_run_v2_service.helpchat
  id = "projects/fde-school-517206/locations/asia-northeast1/services/helpchat"
}

import {
  to = google_cloud_run_v2_service_iam_member.github_deploy_developer
  id = "projects/fde-school-517206/locations/asia-northeast1/services/helpchat roles/run.developer serviceAccount:github-deploy@fde-school-517206.iam.gserviceaccount.com"
}

import {
  to = google_cloud_run_v2_service_iam_member.public_invoker
  id = "projects/fde-school-517206/locations/asia-northeast1/services/helpchat roles/run.invoker allUsers"
}

import {
  to = google_service_account_iam_member.github_deploy_act_as_run
  id = "projects/fde-school-517206/serviceAccounts/helpchat-run@fde-school-517206.iam.gserviceaccount.com roles/iam.serviceAccountUser serviceAccount:github-deploy@fde-school-517206.iam.gserviceaccount.com"
}
