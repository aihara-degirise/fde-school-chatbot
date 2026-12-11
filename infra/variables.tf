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
