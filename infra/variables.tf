# 秘密ではないが、公開リポジトリに載せたくない値。infra/terraform.tfvars（コミットしない）に書く
# 例は infra/terraform.tfvars.example

variable "supabase_url" {
  description = "Supabase のプロジェクトの URL"
  type        = string
}

variable "allowed_email_domains" {
  description = "ログインを許すメールのドメイン（カンマ区切り）"
  type        = string
}

variable "stripe_price_id" {
  description = "有料プランの Stripe の Price の ID"
  type        = string
}

variable "langfuse_public_key" {
  description = "Langfuse の公開キー（Settings → API Keys の Public Key。プロジェクトの id の形）。空なら Langfuse に送らず、LANGFUSE_SECRET_KEY も Cloud Run に渡さない（ADR-0016）"
  type        = string
  default     = ""
}
