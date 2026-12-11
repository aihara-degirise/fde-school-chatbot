# Google Cloud の土台を Terraform で持つ（ADR-0015）。apply は手元からだけ行い、GitHub Actions からは実行しない
terraform {
  required_version = ">= 1.17"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 8.12"
    }
  }

  # tfstate は非公開・版管理ありの GCS バケットに置く（バケット自体は gcloud で作った。docs/RUNBOOK.md）
  backend "gcs" {
    bucket = "fde-school-517206-tfstate"
    prefix = "helpchat"
  }
}

provider "google" {
  project = local.project_id
  region  = local.region
}
