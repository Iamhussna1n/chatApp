# All runtime credentials live in Secrets Manager, encrypted with the KMS key
# from iam.tf. Values are generated here unless the matching sensitive variable
# overrides them; no credential is ever written into Terraform state in plain
# text beyond what the override itself is, user data, compose files or logs.

resource "random_password" "token_secret" {
  count   = var.token_secret == null ? 1 : 0
  length  = 64
  special = false
}

resource "random_password" "internal_api_key" {
  count   = var.internal_api_key == null ? 1 : 0
  length  = 64
  special = false
}

resource "random_password" "auth_db_password" {
  count   = var.auth_db_password == null ? 1 : 0
  length  = 32
  special = false
}

resource "random_password" "messages_db_password" {
  count   = var.messages_db_password == null ? 1 : 0
  length  = 32
  special = false
}

resource "random_password" "resend_api_key" {
  count   = var.resend_api_key == null ? 1 : 0
  length  = 32
  special = false
}

resource "aws_secretsmanager_secret" "shared" {
  name       = "${var.project_name}/shared"
  kms_key_id = aws_kms_key.secrets.arn

  tags = var.default_tags
}

resource "aws_secretsmanager_secret_version" "shared" {
  secret_id = aws_secretsmanager_secret.shared.id
  secret_string = jsonencode({
    token_secret     = var.token_secret != null ? var.token_secret : random_password.token_secret[0].result
    internal_api_key = var.internal_api_key != null ? var.internal_api_key : random_password.internal_api_key[0].result
  })
}

resource "aws_secretsmanager_secret" "auth_db" {
  name       = "${var.project_name}/auth-db"
  kms_key_id = aws_kms_key.secrets.arn

  tags = var.default_tags
}

resource "aws_secretsmanager_secret_version" "auth_db" {
  secret_id = aws_secretsmanager_secret.auth_db.id
  secret_string = jsonencode({
    postgres_user     = "authuser"
    postgres_password = var.auth_db_password != null ? var.auth_db_password : random_password.auth_db_password[0].result
    postgres_db       = "auth_db"
  })
}

resource "aws_secretsmanager_secret" "messages_db" {
  name       = "${var.project_name}/messages-db"
  kms_key_id = aws_kms_key.secrets.arn

  tags = var.default_tags
}

resource "aws_secretsmanager_secret_version" "messages_db" {
  secret_id = aws_secretsmanager_secret.messages_db.id
  secret_string = jsonencode({
    postgres_user     = "msguser"
    postgres_password = var.messages_db_password != null ? var.messages_db_password : random_password.messages_db_password[0].result
    postgres_db       = "messages_db"
  })
}

resource "aws_secretsmanager_secret" "resend" {
  name       = "${var.project_name}/resend"
  kms_key_id = aws_kms_key.secrets.arn

  tags = var.default_tags
}

resource "aws_secretsmanager_secret_version" "resend" {
  secret_id = aws_secretsmanager_secret.resend.id
  secret_string = jsonencode({
    resend_api_key    = var.resend_api_key != null ? var.resend_api_key : random_password.resend_api_key[0].result
    resend_from_email = var.resend_from_email
  })
}
