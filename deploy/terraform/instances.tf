# The AMI is resolved through the public SSM parameter so no AMI id is
# hardcoded; the value tracks the latest Amazon Linux 2023 x86_64 image.
data "aws_ssm_parameter" "al2023_ami" {
  name = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64"
}

locals {
  bootstrap_common = {
    repo_url        = var.repo_url
    source_ref      = var.source_ref
    compose_version = var.compose_version
    docker_registry = var.docker_registry
    image_tag       = var.image_tag
  }
}

resource "aws_instance" "frontend" {
  ami                         = data.aws_ssm_parameter.al2023_ami.value
  instance_type               = var.instance_type
  subnet_id                   = aws_subnet.public[local.azs[0]].id
  vpc_security_group_ids      = [aws_security_group.frontend.id]
  iam_instance_profile        = aws_iam_instance_profile.instance.name
  associate_public_ip_address = false

  metadata_options {
    http_endpoint = "enabled"
    http_tokens   = "required"
  }

  root_block_device {
    volume_size = 8
    volume_type = "gp3"
    encrypted   = true
  }

  user_data = templatefile("${path.module}/templates/bootstrap.sh.tftpl", merge(local.bootstrap_common, {
    deploy_dir = "ec2-1-frontend"
    env_lines = [
      "AUTH_SERVICE_HOST=${aws_instance.auth.private_ip}",
      "AUTH_SERVICE_PORT=4001",
      "MESSAGES_SERVICE_HOST=${aws_instance.messages.private_ip}",
      "MESSAGES_SERVICE_PORT=4002",
    ]
  }))
  user_data_replace_on_change = true

  tags = merge(var.default_tags, { Name = "${var.project_name}-frontend" })
}

resource "aws_eip" "frontend" {
  domain = "vpc"

  tags = merge(var.default_tags, { Name = "${var.project_name}-frontend" })
}

resource "aws_eip_association" "frontend" {
  instance_id   = aws_instance.frontend.id
  allocation_id = aws_eip.frontend.id
}

resource "aws_instance" "auth" {
  ami                    = data.aws_ssm_parameter.al2023_ami.value
  instance_type          = var.instance_type
  subnet_id              = aws_subnet.app[local.azs[0]].id
  vpc_security_group_ids = [aws_security_group.auth.id]
  iam_instance_profile   = aws_iam_instance_profile.instance.name

  metadata_options {
    http_endpoint = "enabled"
    http_tokens   = "required"
  }

  root_block_device {
    volume_size = 8
    volume_type = "gp3"
    encrypted   = true
  }

  user_data = templatefile("${path.module}/templates/bootstrap.sh.tftpl", merge(local.bootstrap_common, {
    deploy_dir = "ec2-2-auth"
    env_lines = [
      "POSTGRES_USER=$(secret_value '${aws_secretsmanager_secret.auth_db.arn}' 'postgres_user')",
      "POSTGRES_PASSWORD=$(secret_value '${aws_secretsmanager_secret.auth_db.arn}' 'postgres_password')",
      "POSTGRES_DB=$(secret_value '${aws_secretsmanager_secret.auth_db.arn}' 'postgres_db')",
      "TOKEN_SECRET=$(secret_value '${aws_secretsmanager_secret.shared.arn}' 'token_secret')",
      "INTERNAL_API_KEY=$(secret_value '${aws_secretsmanager_secret.shared.arn}' 'internal_api_key')",
    ]
  }))
  user_data_replace_on_change = true

  tags = merge(var.default_tags, { Name = "${var.project_name}-auth" })
}

resource "aws_instance" "messages" {
  ami                    = data.aws_ssm_parameter.al2023_ami.value
  instance_type          = var.instance_type
  subnet_id              = aws_subnet.app[local.azs[1]].id
  vpc_security_group_ids = [aws_security_group.messages.id]
  iam_instance_profile   = aws_iam_instance_profile.instance.name

  metadata_options {
    http_endpoint = "enabled"
    http_tokens   = "required"
  }

  root_block_device {
    volume_size = 8
    volume_type = "gp3"
    encrypted   = true
  }

  user_data = templatefile("${path.module}/templates/bootstrap.sh.tftpl", merge(local.bootstrap_common, {
    deploy_dir = "ec2-3-messages"
    env_lines = [
      "POSTGRES_USER=$(secret_value '${aws_secretsmanager_secret.messages_db.arn}' 'postgres_user')",
      "POSTGRES_PASSWORD=$(secret_value '${aws_secretsmanager_secret.messages_db.arn}' 'postgres_password')",
      "POSTGRES_DB=$(secret_value '${aws_secretsmanager_secret.messages_db.arn}' 'postgres_db')",
      "TOKEN_SECRET=$(secret_value '${aws_secretsmanager_secret.shared.arn}' 'token_secret')",
      "INTERNAL_API_KEY=$(secret_value '${aws_secretsmanager_secret.shared.arn}' 'internal_api_key')",
      "AUTH_SERVICE_HOST=${aws_instance.auth.private_ip}",
      "AUTH_SERVICE_PORT=4001",
      "RESEND_API_KEY=$(secret_value '${aws_secretsmanager_secret.resend.arn}' 'resend_api_key')",
      "RESEND_FROM_EMAIL=$(secret_value '${aws_secretsmanager_secret.resend.arn}' 'resend_from_email')",
    ]
  }))
  user_data_replace_on_change = true

  tags = merge(var.default_tags, { Name = "${var.project_name}-messages" })
}
